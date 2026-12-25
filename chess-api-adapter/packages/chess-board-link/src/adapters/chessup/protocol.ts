import type { RemoteSide } from '../../core/BoardAdapter.js';
import type { BoardState, DetectedMove, LedState } from '../../core/types.js';
import { squareToIndex } from '../../utils/squares.js';

/**
 * ChessUp BLE protocol.
 *
 * Reverse-engineered from the official ChessConnect Chrome extension
 * (`background.js`, v6.0.3). ChessUp speaks the Nordic UART service and, unlike
 * Chessnut/DGT, reports *moves* directly (it computes them on-device) rather
 * than streaming a 64-square occupancy map.
 */

export const CHESSUP_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
export const CHESSUP_WRITE_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
export const CHESSUP_NOTIFY_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';
export const CHESSUP_NAME_PREFIX = 'ChessUp';

/** Raw ACK the host writes after receiving a move. */
export const CHESSUP_ACK = new Uint8Array([33]);

/**
 * ChessUp BLE parity encoding. Every byte sent to the board over Bluetooth is
 * passed through this (the extension's `computeXParity` / `addParityBit`):
 * set bit 7, then for each of the low 7 bits that is set, flip bit 7. The
 * result matches that extension helper. The ChessUp BLE adapter does NOT use
 * this encoding: its hardware-verified writes are raw bytes.
 */
export function addParityBit(byte: number): number {
  let e = byte | 0x80;
  for (let i = 0; i < 7; i++) {
    if (e & (1 << i)) e ^= 0x80;
  }
  return e & 0xff;
}

/** Apply {@link addParityBit} to every byte of a buffer (returns a new array). */
export function applyParity(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = addParityBit(bytes[i]!);
  return out;
}

/**
 * 8-byte LED bitmap: byte `7 - rank` has bit `1 << file` set per lit square.
 *
 * @deprecated Not a ChessUp message. The extension's `encodeLedStateSimple` is
 * part of its Certabo/Tabutronic driver; its ChessUp driver sends no LED state.
 * Never send this to a ChessUp: the first byte would be read as an opcode
 * (c8+f8+g8 is 0x64, RESET). Kept only for API compatibility.
 */
export function encodeChessUpLeds(leds: LedState[]): Uint8Array {
  const out = new Uint8Array(8);
  for (const { square, on } of leds) {
    if (!on) continue;
    const index = squareToIndex(square); // a8..h1 order
    const rank = 7 - Math.floor(index / 8); // 0 = rank 1 (white side)
    const file = index % 8; // 0 = a
    out[7 - rank]! |= 1 << file;
  }
  return out;
}

/**
 * ChessUp protocol (verified against ChessConnect v5.9.1, which is what shipping
 * boards run). Messages are **not** bit-7 framed: the first byte is the opcode
 * directly, followed by its data. Both directions use raw bytes. The exported
 * parity helpers are retained for compatibility but are not part of this path.
 */

/** Outgoing raw opcodes. */
export const ChessUpCommand = {
  RESET: 100, // 0x64 — reset the board (startGame step 1)
  SEND_FEN: 102, // 0x66 — [102, len, ...fenBytes]; board replies opcode 177
  GAME_SETTINGS: 185, // 0xB9 — [185, 2,0,1,1,0,1,1,0, ...]; board replies opcode 36
  PROMOTION: 151, // 0x97 — [151, piece] piece of a promotion sent with SEND_MOVE
  PROMOTION_ACK: 35, // 0x23 — acknowledge a promotion choice made on the board
  SEND_MOVE: 153, // 0x99 — [153, fromIndex, toIndex] (light a move on the board)
  ACK: 33, // 0x21 — acknowledge a received move
  /** @deprecated The board reports moves without being polled; this byte is the ACK. */
  POLL: 33,
} as const;

/**
 * Move guidance recovered from Android 3.1.21 va.i.a / pa.c and a.a.t.
 * This is a coordinate command, not a physical completion or promotion report.
 */
export function encodeChessUpMove(move: string): Uint8Array {
  if (!/^[a-h][1-8][a-h][1-8]$/.test(move) || move.slice(0, 2) === move.slice(2)) {
    throw new Error('Expected distinct lowercase source and target squares (for example e2e4)');
  }
  const index = (offset: number) =>
    (Number(move[offset + 1]) - 1) * 8 + move.charCodeAt(offset) - 97;
  return Uint8Array.from([ChessUpCommand.SEND_MOVE, index(0), index(2)]);
}

/**
 * Pure framing recovered from Android va.h.a: [0x8D, ...opaque lesson bytes].
 * Does not encode colors, validate board modes/MTU, or send to a board. The
 * payload format and palette must be established separately before transmission.
 */
export function frameChessUpLiveLights(payload: Uint8Array): Uint8Array {
  const framed = new Uint8Array(payload.length + 1);
  framed[0] = 0x8d;
  framed.set(payload, 1);
  return framed;
}

/** Inbound opcodes (the raw first byte of a notification). */
export const ChessUpInbound = {
  MOVE: 163, // 0xA3 — a completed move: [163, 53, fromRow, fromCol, toRow, toCol]
  PROMOTION: 151, // 0x97 — [151, piece] after a pawn MOVE to the last rank
  MOVE_OK: 34, // 0x22 — reply to SEND_MOVE; accepted, not physically played
  PROMOTION_OK: 35, // 0x23 — reply to PROMOTION
  PIECE_TOUCHED: 184,
  ERROR: 38,
  FEN_OK: 177, // reply to SEND_FEN, sent only once the physical pieces match it
  OCCUPANCY: 108, // 0x6C — [108, 1, 8 bytes]: occupied squares, while arranging pieces
  SETTINGS_OK: 36, // reply to GAME_SETTINGS
} as const;

/**
 * GAME_SETTINGS payload (the `b9 02 ...` in the logs). The trailing bytes encode
 * which side the app plays; the extension's default app-vs-board values are used.
 */
export const CHESSUP_GAME_SETTINGS: number[] = [2, 0, 1, 1, 0, 1, 1, 0, 0, 1, 0];

/**
 * GAME_SETTINGS payload for the side played by the app: the last three bytes are
 * white-is-remote, black-is-remote and the player's color. The first byte is the
 * play mode: 2 is a remote game, where only one color can be moved on the board
 * even with both flags at 0; 5 is over the board, where both can.
 */
export function encodeChessUpSettings(remote: RemoteSide): number[] {
  return [
    remote === 'none' ? 5 : 2,
    ...CHESSUP_GAME_SETTINGS.slice(1, 8),
    remote === 'w' ? 1 : 0,
    remote === 'b' ? 1 : 0,
    remote === 'w' ? 1 : 0,
  ];
}

/** Promotion pieces on the wire, both directions: 1 rook, 2 knight, 3 bishop, 4 queen. */
const PROMOTION_PIECES = ['r', 'n', 'b', 'q'] as const;
type PromotionPiece = (typeof PROMOTION_PIECES)[number];

export function encodeChessUpPromotion(piece: PromotionPiece): Uint8Array {
  return Uint8Array.from([ChessUpCommand.PROMOTION, PROMOTION_PIECES.indexOf(piece) + 1]);
}

export function parseChessUpPromotion(data: Uint8Array): PromotionPiece | null {
  return data[0] === ChessUpInbound.PROMOTION ? (PROMOTION_PIECES[data[1]! - 1] ?? null) : null;
}

/** Occupied squares, a8..h1: one byte per rank from 8 to 1, lowest bit = file a. */
export function parseChessUpOccupancy(data: Uint8Array): boolean[] | null {
  if (data[0] !== ChessUpInbound.OCCUPANCY || data[1] !== 1 || data.length < 10) return null;
  return Array.from({ length: 64 }, (_, i) => ((data[2 + (i >> 3)]! >> (i % 8)) & 1) === 1);
}

/** Convert a field {row,col} (row 0..7 = rank 1..8, col 0..7 = a..h) to an index. */
export function fieldToIndex(row: number, col: number): number {
  return row * 8 + col;
}

const MOVE_FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
/** Square name from (row, col) — row 0 = rank 1, col 0 = file a. */
function squareName(row: number, col: number): string {
  return `${MOVE_FILES[col] ?? '?'}${row + 1}`;
}

/**
 * Parse an inbound MOVE notification into a UCI move. Layout (raw, no framing):
 * `[163, 53, fromRow, fromCol, toRow, toCol]` — the extension reads
 * `from = W(e[3], e[2])` and `to = W(e[5], e[4])` where `W(row, col)`. So
 * fromRow=e[3], fromCol=e[2], toRow=e[5], toCol=e[4]. Castling is reported
 * king→rook and normalised to UCI king-target form. Pass the position before the
 * move so other pieces going from e1/e8 to a corner are not taken for castling.
 */
export function parseChessUpMove(data: Uint8Array, before?: BoardState): DetectedMove | null {
  if (data.length < 6 || data[0] !== ChessUpInbound.MOVE || data[1] !== 53) {
    return null;
  }
  const from = squareName(data[3]!, data[2]!);
  let to = squareName(data[5]!, data[4]!);
  const castle: Record<string, string> = {
    e1h1: 'g1', e1a1: 'c1', e8h8: 'g8', e8a8: 'c8',
  };
  const target = castle[`${from}${to}`];
  const piece = before?.[squareToIndex(from)];
  if (target && (!before || piece?.toLowerCase() === 'k')) to = target;
  return { from, to, uci: `${from}${to}` };
}

/**
 * Encode a FEN into the SEND_FEN message data, i.e. `[len, ...payload]` so the
 * full BLE message becomes `[102, len, ...payload]` (the `66 38 …` in the logs).
 *
 * Verified byte-for-byte against a real board: payload = the first four FEN
 * fields joined by spaces **plus a trailing space** (e.g.
 * `"rnbqkbnr/… w KQkq - "`), then 3 bytes: halfmove, fullmove-hi, fullmove-lo.
 * `len = payload.length` (= ASCII length + 3).
 */
export function encodeChessUpFen(fen: string): number[] {
  const parts = fen.trim().split(/\s+/);
  const head = parts.slice(0, 4).join(' ') + ' '; // note the trailing space
  const halfmove = Number(parts[4] ?? 0) || 0;
  const fullmove = Number(parts[5] ?? 1) || 1;
  const payload = Array.from(head, (c) => c.charCodeAt(0));
  payload.push(halfmove & 0xff, (fullmove >> 8) & 0xff, fullmove & 0xff);
  return [payload.length, ...payload]; // [len, ...payload]
}
