import { Chess, type Move } from 'chess.js';
import { BaseBoardAdapter, type ConnectOptions, type RemoteSide } from '../../core/BoardAdapter.js';
import { boardToFen, fenToBoard } from '../../core/boardState.js';
import type { BoardState, DetectedMove, Square, TransportType } from '../../core/types.js';
import { indexToSquare } from '../../utils/squares.js';
import { WebBluetoothTransport } from '../../transports/WebBluetoothTransport.js';
import {
  CHESSUP_ACK,
  CHESSUP_NAME_PREFIX,
  CHESSUP_NOTIFY_UUID,
  CHESSUP_SERVICE_UUID,
  CHESSUP_WRITE_UUID,
  ChessUpCommand,
  ChessUpInbound,
  encodeChessUpFen,
  encodeChessUpMove,
  encodeChessUpPromotion,
  encodeChessUpSettings,
  parseChessUpMove,
  parseChessUpOccupancy,
  parseChessUpPromotion,
} from './protocol.js';

const FULL_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** How long to wait for the board's reply to a command. */
const REPLY_TIMEOUT_MS = 1000;

type Reply = 'ok' | 'error' | 'timeout';

/**
 * Adapter for ChessUp boards over Web Bluetooth (Nordic UART).
 *
 * Protocol verified against ChessConnect **v5.9.1** (what shipping boards run).
 * Messages are NOT bit-7 framed: the first byte is the opcode directly. Outgoing
 * BLE bytes and incoming bytes are both raw (no parity).
 *
 * Connect (the extension's `startGame`):
 *   1. RESET `[100]`
 *   2. SEND_FEN `[102, len, …fenBytes]` — board replies opcode 177
 *   3. GAME_SETTINGS `[185, 2,0,1,1,0,1,1,0, …]` — board replies opcode 36
 *
 * The board then reports completed moves as `[163, 53, fromRow, fromCol, toRow,
 * toCol]`; the host ACKs with `[33]`.
 *
 * App moves are shown with `[153, from, to]`: the firmware lights them, replies
 * 34, and later reports the same move as 163 once it is physically played. There
 * is no command to light arbitrary squares, so `setLeds` is not implemented. (No reset variant other than 100; an
 * earlier 6.0.3-based guess used different bytes and put the board into
 * firmware-update mode.)
 */
export class ChessUpAdapter extends BaseBoardAdapter {
  readonly id = 'chessup';
  readonly name = 'ChessUp';
  readonly transportType: TransportType = 'bluetooth';

  private readonly transport = new WebBluetoothTransport({
    serviceUuid: CHESSUP_SERVICE_UUID,
    notifyCharacteristicUuid: CHESSUP_NOTIFY_UUID,
    writeCharacteristicUuid: CHESSUP_WRITE_UUID,
    namePrefixes: [CHESSUP_NAME_PREFIX],
    preferWriteWithResponse: true, // as ChessConnect and the official app do
  });
  private readonly game = new Chess();
  private writeSequence = 0;
  private remoteSide: RemoteSide = 'b';
  /** Move shown on the board and not yet physically played. */
  private shown: Move | undefined;
  /** Position sent to the board whose pieces are not confirmed in place yet. */
  private target: BoardState | undefined;
  private misplaced: Square[] = [];
  /** Pawn move reported by the board, waiting for the promotion piece. */
  private promoting: { from: string; to: string } | undefined;
  private lastReported = '';
  private waiter: { opcode: number; settle: (reply: Reply) => void } | undefined;
  /** Tail of the command queue: commands that await a reply never overlap. */
  private commands: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
    this.transport.setDataHandler((data) => this.handleData(data));
    this.transport.setDisconnectHandler(() => {
      this.waiter?.settle('timeout');
      this.setStatus('disconnected');
    });
  }

  get deviceId(): string | undefined {
    return this.transport.deviceId;
  }

  get deviceName(): string | undefined {
    return this.transport.deviceName;
  }

  async connect(opts: ConnectOptions = {}): Promise<void> {
    const start = new Chess(opts.fen ?? FULL_START_FEN); // reject a bad FEN before connecting
    this.remoteSide = opts.remoteSide ?? 'b';
    this.setStatus('connecting');
    try {
      const device = opts.deviceId
        ? await WebBluetoothTransport.findKnownDevice(opts.deviceId)
        : undefined;
      await this.transport.connect({ device });
      this.track(start.fen());
      this.target = this._state;
      this.misplaced = [];

      // Handshake (the extension's startGame): RESET, FEN, GAME_SETTINGS. The
      // board confirms the FEN with 177 once its pieces match, which can take as
      // long as the player needs; then the settings are sent again.
      await this.send(ChessUpCommand.RESET);
      await delay(100);
      const reply = await this.request(fenCommand(start.fen()), ChessUpInbound.FEN_OK, 300);
      if (reply === 'ok') this.target = undefined;
      await this.sendSettings();

      this.setStatus('connected');
      this.emit('boardState', this._state);
      if (this.target) this.reportPlacement();
    } catch (error) {
      this.setStatus('error');
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    this.waiter?.settle('timeout');
    await this.transport.disconnect();
    this.setStatus('disconnected');
  }

  /**
   * Show a move made in the app: the firmware lights it for the player to play.
   * If the pieces do not match yet (an earlier move is unplayed, or this one was
   * already made by hand), the board gets the final position instead and lights
   * whatever is misplaced; see the `placement` event.
   */
  showMove(uci: string): Promise<void> {
    return this.enqueue(async () => {
      const move = tryMove(this.shown?.after ?? this.game.fen(), uci);
      if (!move) throw new Error(`${uci} is not legal in the board position`);
      if (this.shown || this.target) return this.syncPosition(move.after);

      this.shown = move;
      let reply = await this.request(
        encodeChessUpMove(move.from + move.to), ChessUpInbound.MOVE_OK);
      if (reply === 'ok' && move.promotion) {
        // The move is already lit; ChessConnect does not wait for this reply either.
        const piece = await this.request(
          encodeChessUpPromotion(move.promotion as 'q'), ChessUpInbound.PROMOTION_OK);
        if (piece === 'error') reply = piece;
      }
      // A completed move is no longer `shown`, whatever the reply was.
      if (reply === 'ok' || this.shown !== move) return;
      this.requireConnection();
      await this.syncPosition(move.after);
    });
  }

  /** Replace the board's position. Any move still shown is forgotten. */
  async setPosition(fen: string): Promise<void> {
    const valid = new Chess(fen).fen();
    return this.enqueue(() => this.syncPosition(valid));
  }

  setRemoteSide(side: RemoteSide): Promise<void> {
    return this.enqueue(async () => {
      this.remoteSide = side;
      await this.sendSettings();
    });
  }

  private async syncPosition(fen: string): Promise<void> {
    const target = fenToBoard(fen);
    this.target = target;
    const reply = await this.request(fenCommand(fen), ChessUpInbound.FEN_OK);
    if (reply === 'error') {
      this.target = undefined;
      throw new Error('ChessUp rejected the position');
    }
    this.track(fen);
    this.emit('boardState', this._state);
    if (reply === 'ok') await this.resumePlay(target);
    else this.reportPlacement();
  }

  /**
   * The pieces match the position. A new position takes the board out of play:
   * until it gets the settings again it flags every move as wrong.
   */
  private async resumePlay(target: BoardState): Promise<void> {
    if (this.target !== target) return; // replaced by a newer position
    this.target = undefined;
    this.misplaced = [];
    await this.request(
      Uint8Array.from([ChessUpCommand.GAME_SETTINGS, ...encodeChessUpSettings(this.remoteSide)]),
      ChessUpInbound.SETTINGS_OK);
    this.emit('placement', { arranged: true, misplaced: [] });
  }

  private reportPlacement(): void {
    this.emit('placement', { arranged: false, misplaced: this.misplaced });
  }

  /** Occupancy sent by the board while its pieces are being arranged. */
  private handleOccupancy(data: Uint8Array): void {
    const occupied = parseChessUpOccupancy(data);
    if (!occupied || !this.target) return;
    this.misplaced = this.target.flatMap((piece, i) =>
      (piece !== null) === occupied[i] ? [] : [indexToSquare(i)]);
    if (this.waiter?.opcode !== ChessUpInbound.FEN_OK) this.reportPlacement();
    else if (this.misplaced.length) this.waiter.settle('timeout'); // no need to wait it out
  }

  private sendSettings(): Promise<void> {
    return this.send(ChessUpCommand.GAME_SETTINGS, encodeChessUpSettings(this.remoteSide));
  }

  /** Start tracking a position, dropping everything tied to the previous one. */
  private track(fen: string): void {
    this.game.load(fen);
    this._state = fenToBoard(fen);
    this.shown = undefined;
    this.promoting = undefined;
    this.lastReported = '';
  }

  private requireConnection(): void {
    if (this.status !== 'connected') throw new Error('ChessUp is not connected');
  }

  private enqueue<T>(command: () => Promise<T>): Promise<T> {
    const result = this.commands.then(() => {
      this.requireConnection();
      return command();
    });
    this.commands = result.catch(() => {});
    return result;
  }

  /** Write a command and wait for its reply opcode, an error, or the timeout. */
  private async request(
    payload: Uint8Array, opcode: number, timeoutMs = REPLY_TIMEOUT_MS,
  ): Promise<Reply> {
    let settle!: (reply: Reply) => void;
    const reply = new Promise<Reply>((resolve) => { settle = resolve; });
    const waiter = { opcode, settle };
    this.waiter = waiter;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await this.write(payload);
      timer = setTimeout(() => settle('timeout'), timeoutMs);
      return await reply;
    } finally {
      clearTimeout(timer);
      if (this.waiter === waiter) this.waiter = undefined;
    }
  }

  /**
   * Low-level guidance: writes the [0x99, from, to] command and nothing else.
   * Prefer {@link showMove}, which waits for the board and tracks the move. Pass four
   * lowercase coordinate characters; promotions require a separate protocol and
   * are deliberately rejected. Does not advance the tracked game or emit a move:
   * only a physical board report establishes completion. Await each guidance
   * write; callers own replay pacing. Transport fulfillment is not a board ACK.
   */
  async sendMove(move: string): Promise<void> {
    await this.write(encodeChessUpMove(move));
  }

  /** Send `[command, ...data]` (raw opcode, no framing). */
  private async send(command: number, data?: number[]): Promise<void> {
    const payload =
      data && data.length
        ? Uint8Array.from([command, ...data])
        : Uint8Array.from([command]);
    await this.write(payload);
  }

  /**
   * Write a payload to the board. ChessUp BLE uses **raw bytes** (no parity):
   * confirmed live against hardware — the handshake (64 / 66 … / b9 …), the
   * ACK (33) are all sent raw, and the board lit its squares
   * and reported the move `a3 35 04 01 04 03` (= 163,53,e2,e4) only with raw
   * sends. (An earlier version parity-encoded these and the board rejected them
   * with error 0x26/38.)
   */
  private async write(payload: Uint8Array): Promise<void> {
    const operationId = `write-${++this.writeSequence}`;
    this.reportIo('sent', payload, operationId);
    try {
      await this.transport.write(payload);
    } catch (error) {
      this.emit('writeOutcome', {
        operationId, phase: 'rejected',
        error: error instanceof Error ? error : new Error(String(error)),
      });
      throw error;
    }
    this.emit('writeOutcome', { operationId, phase: 'fulfilled' });
  }

  private handleData(view: DataView): void {
    const data = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    this.reportIo('received', data);
    if (this.waiter && (data[0] === this.waiter.opcode || data[0] === ChessUpInbound.ERROR)) {
      this.waiter.settle(data[0] === ChessUpInbound.ERROR ? 'error' : 'ok');
      return;
    }
    try {
      switch (data[0]) {
        case ChessUpInbound.MOVE:
          void this.write(CHESSUP_ACK).catch(() => {}); // the board resends until ACKed
          this.handleMove(data);
          break;
        case ChessUpInbound.FEN_OK: {
          const target = this.target;
          if (target) this.enqueue(() => this.resumePlay(target)).catch((e: Error) => this.reportError(e));
          break;
        }
        case ChessUpInbound.OCCUPANCY:
          this.handleOccupancy(data);
          break;
        case ChessUpInbound.PROMOTION:
          void this.send(ChessUpCommand.PROMOTION_ACK).catch(() => {});
          this.handlePromotion(data);
          break;
        case ChessUpInbound.ERROR:
          this.reportError(new Error('ChessUp board reported an error (opcode 38)'));
          break;
        default: // touches, status frames and late replies are informational
          break;
      }
    } catch (error) {
      this.reportError(error as Error);
    }
  }

  /** Handle a completed physical move (opcode 163). */
  private handleMove(data: Uint8Array): void {
    let move = parseChessUpMove(data, this._state);
    if (!move) return;

    const shown = this.shown;
    if (shown) {
      if (move.from === shown.from && move.to === shown.to) {
        this.completeShown(shown);
        return;
      }
      // A legal reply to the shown move means it was played; anything else is a
      // different move than the one the app is waiting for.
      const reply = parseChessUpMove(data, fenToBoard(shown.after))!;
      if (!tryMove(shown.after, reply.uci)) {
        if (move.uci !== this.lastReported) {
          this.reportError(new Error(`Board reported ${move.uci} while waiting for ${shown.lan}`));
        }
        return;
      }
      this.completeShown(shown);
      move = reply;
    }

    const legal = tryMove(this.game.fen(), move.uci);
    if (legal?.promotion) {
      this.promoting = { from: move.from, to: move.to }; // piece follows in opcode 151
    } else if (legal) {
      this.applyMove(legal, 'move');
    } else if (move.uci !== this.lastReported) {
      this.emit('move', move); // does not fit the tracked position: let the app decide
    }
  }

  private handlePromotion(data: Uint8Array): void {
    const piece = parseChessUpPromotion(data);
    const pawn = this.promoting;
    if (!piece || !pawn) return; // also sent after a promotion shown by the app
    this.promoting = undefined;
    const move = tryMove(this.game.fen(), pawn.from + pawn.to + piece);
    if (move) this.applyMove(move, 'move');
  }

  private completeShown(move: Move): void {
    this.shown = undefined;
    this.applyMove(move, 'moveCompleted');
  }

  /** Advance the tracked game and announce the move. */
  private applyMove(move: Move, event: 'move' | 'moveCompleted'): void {
    this.game.load(move.after);
    this._state = fenToBoard(move.after);
    this.target = undefined; // it only reports moves while in play
    this.lastReported = move.from + move.to;
    this.emit('boardState', this._state);
    this.emit(event, {
      from: move.from,
      to: move.to,
      promotion: move.promotion as DetectedMove['promotion'],
      uci: move.lan,
      san: move.san,
    });
  }

  /** Current board as a FEN placement (used by tests/consumers). */
  getFenPlacement(): string {
    return boardToFen(this._state);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fenCommand(fen: string): Uint8Array {
  return Uint8Array.from([ChessUpCommand.SEND_FEN, ...encodeChessUpFen(fen)]);
}

/** The move if legal in `fen`, else null. A missing promotion piece means queen. */
function tryMove(fen: string, uci: string): Move | null {
  try {
    return new Chess(fen).move({
      from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q',
    });
  } catch {
    return null;
  }
}
