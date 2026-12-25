import { TypedEventEmitter } from './EventEmitter.js';
import { boardsEqual, emptyBoard } from './boardState.js';
import { detectMove } from './moveDetection.js';
import type {
  BoardAdapterEvents,
  BoardState,
  ConnectionStatus,
  LedState,
  TransportType,
} from './types.js';

/**
 * Common contract every physical-board adapter implements.
 *
 * Concrete adapters extend {@link BaseBoardAdapter}, which handles the event
 * plumbing and move detection so subclasses only decode their protocol and
 * call {@link BaseBoardAdapter.pushBoardState} with each fresh snapshot.
 */
/** Options for {@link BoardAdapter.connect}. */
export interface ConnectOptions {
  /**
   * For Bluetooth adapters: the id of a previously-paired device to reconnect
   * to without showing the picker (one-click reconnect after a refresh).
   */
  deviceId?: string;
  /** Full FEN to start from, on boards that track the position. Default: start position. */
  fen?: string;
  /** Which side the app plays, on boards that need to know. See {@link RemoteSide}. */
  remoteSide?: RemoteSide;
}

/** Side whose moves come from the app; `none` lets both sides be played on the board. */
export type RemoteSide = 'w' | 'b' | 'none';

export interface BoardAdapter {
  readonly id: string;
  readonly name: string;
  readonly transportType: TransportType;
  readonly status: ConnectionStatus;

  connect(opts?: ConnectOptions): Promise<void>;
  disconnect(): Promise<void>;

  /** Id of the connected Bluetooth device (for persistence), if any. */
  readonly deviceId?: string;
  /** Name of the connected Bluetooth device, if any. */
  readonly deviceName?: string;

  /** Latest known board snapshot (a8..h1 order). */
  getState(): BoardState;

  /** Light up squares, where supported. No-op on boards without LEDs. */
  setLeds?(leds: LedState[]): Promise<void>;

  /**
   * Show a move made in the app (UCI) so the player can play it on the board,
   * lit by the board itself. `moveCompleted` fires once it is physically played.
   */
  showMove?(uci: string): Promise<void>;

  /** Replace the position tracked by the board (undo, new game, loaded FEN). */
  setPosition?(fen: string): Promise<void>;

  /** Change which side the app plays. */
  setRemoteSide?(side: RemoteSide): Promise<void>;

  on<K extends keyof BoardAdapterEvents>(
    event: K,
    listener: (payload: BoardAdapterEvents[K]) => void,
  ): () => void;
}

export abstract class BaseBoardAdapter
  extends TypedEventEmitter<BoardAdapterEvents>
  implements BoardAdapter
{
  abstract readonly id: string;
  abstract readonly name: string;
  abstract readonly transportType: TransportType;

  protected _status: ConnectionStatus = 'disconnected';
  protected _state: BoardState = emptyBoard();

  get status(): ConnectionStatus {
    return this._status;
  }

  getState(): BoardState {
    return this._state;
  }

  /** Overridden by Bluetooth adapters that expose a device id. */
  get deviceId(): string | undefined {
    return undefined;
  }

  get deviceName(): string | undefined {
    return undefined;
  }

  abstract connect(opts?: ConnectOptions): Promise<void>;
  abstract disconnect(): Promise<void>;

  protected setStatus(status: ConnectionStatus): void {
    if (this._status === status) return;
    this._status = status;
    this.emit('status', status);
  }

  /**
   * Feed a freshly decoded snapshot into the adapter. Emits `boardState` when
   * the board changed and a `move` when the diff resolves to a single move.
   *
   * @param beforeFen optional full FEN of the position before this snapshot,
   *   used to validate/annotate the detected move (SAN, promotion).
   */
  protected pushBoardState(next: BoardState, beforeFen?: string): void {
    const prev = this._state;
    if (boardsEqual(prev, next)) return;

    const move = detectMove(prev, next, { beforeFen });
    this._state = next;
    this.emit('boardState', next);
    if (move) this.emit('move', move);
  }

  protected reportError(error: Error): void {
    this.emit('error', error);
  }

  /** Emit a raw I/O event (bytes sent to / received from the board). */
  protected reportIo(direction: 'sent' | 'received', bytes: Uint8Array, operationId?: string): void {
    this.emit('io', { direction, bytes, ...(operationId ? { operationId } : {}) });
  }
}
