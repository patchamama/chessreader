import { highlightMove, type BoardAdapter, type BoardAdapterEvents } from 'chess-board-link';

type OptionalEvent = 'writeOutcome' | 'moveCompleted' | 'placement';
type Handlers = { [K in Exclude<keyof BoardAdapterEvents, OptionalEvent>]: (value: BoardAdapterEvents[K]) => void }
  & { [K in OptionalEvent]?: (value: BoardAdapterEvents[K]) => void };

/** One subscription set per active adapter; cleanup also prevents stale game writes. */
export function subscribeBoard(board: BoardAdapter, handlers: Handlers): () => void {
  const off = [
    board.on('status', handlers.status), board.on('boardState', handlers.boardState),
    board.on('move', handlers.move), board.on('io', handlers.io), board.on('error', handlers.error),
  ];
  if (handlers.writeOutcome) off.push(board.on('writeOutcome', handlers.writeOutcome));
  if (handlers.moveCompleted) off.push(board.on('moveCompleted', handlers.moveCompleted));
  if (handlers.placement) off.push(board.on('placement', handlers.placement));
  return () => off.forEach(unsubscribe => unsubscribe());
}

/** Show a move made in the app on the physical board. `currentFen` reads the live game. */
export async function mirrorMove(board: BoardAdapter, uci: string, currentFen: () => string): Promise<void> {
  if (board.status !== 'connected') return;
  if (!board.showMove) return highlightMove(board, uci);
  try {
    await board.showMove(uci);
  } catch (error) {
    // The board and the game disagree: the game wins, and the caller reports it.
    await syncPosition(board, currentFen());
    throw error;
  }
}

/** Make the physical board track the game's position, where supported. */
export async function syncPosition(board: BoardAdapter, fen: string): Promise<void> {
  if (board.status === 'connected') await board.setPosition?.(fen);
}

/** Send a complete LED selection; omitted squares are off, not unchanged. */
export async function illuminateSquares(board: BoardAdapter, text: string): Promise<void> {
  if (board.status !== 'connected') throw new Error('Connect the board first');
  if (!board.setLeds) throw new Error('This board has no LED support');
  const squares = [...new Set(text.toLowerCase().trim().split(/[\s,]+/))];
  if (squares.some(square => !/^[a-h][1-8]$/.test(square))) {
    throw new Error('Use squares a1–h8 separated by spaces or commas');
  }
  await board.setLeds(squares.map(square => ({ square, on: true })));
}
