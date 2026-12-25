import { clearLeds, highlightMove, squareToIndex, type BoardAdapter } from 'chess-board-link';
import { illuminateSquares } from '../boardIntegration.js';
import type { LabRecorder } from './recorder.js';

export function inspectSquare(recorder: LabRecorder, board: BoardAdapter, input: string) {
  const square = input.trim().toLowerCase();
  if (!/^[a-h][1-8]$/.test(square)) throw new Error('Use one square a1–h8');
  const piece = board.getState()[squareToIndex(square)] ?? null;
  recorder.inspect(board, square, piece);
  return piece;
}

/** Closed, validated public API surface. No raw or inferred protocol commands. */
export async function runLabCommand(recorder: LabRecorder, board: BoardAdapter,
  command: { type: string; value?: string }): Promise<void> {
  if (!['leds', 'highlight', 'clear'].includes(command.type)) throw new Error('Unsupported lab command');
  const value = command.value?.trim().toLowerCase() ?? '';
  if (command.type === 'leds' && value.split(/[\s,]+/).some(square => !/^[a-h][1-8]$/.test(square))) {
    throw new Error('Use squares a1–h8 separated by spaces or commas');
  }
  if (command.type === 'highlight' && !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(value)) {
    throw new Error('Use a UCI move such as e2e4 or e7e8q');
  }
  if (board.status !== 'connected') throw new Error('Connect the board first');
  const showMove = command.type === 'highlight' && !board.setLeds ? board.showMove?.bind(board) : undefined;
  if (!board.setLeds && !showMove) throw new Error('This board has no LED support');
  const invoke = command.type === 'leds' ? () => illuminateSquares(board, value)
    : command.type === 'highlight' ? () => showMove ? showMove(value) : highlightMove(board, value) : () => clearLeds(board);
  const parameters = command.type === 'leds' ? { squares: value } : command.type === 'highlight' ? { uci: value } : {};
  await recorder.command(board, command.type === 'leds' ? 'setLeds' : command.type === 'highlight' ? (showMove ? 'showMove' : 'highlightMove') : 'clearLeds', invoke, parameters);
}
