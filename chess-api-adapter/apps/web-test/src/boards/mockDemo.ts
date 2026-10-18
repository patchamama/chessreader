import { Chess } from 'chess.js';
import { fenToBoard, type MockAdapter } from 'chess-board-link';

/** Reset both positions, then feed snapshots through the normal move pipeline. */
export async function runMockDemo(board: MockAdapter, resetGame: () => void): Promise<void> {
  if (board.status !== 'connected') throw new Error('Connect the Mock board first');
  resetGame();
  await board.connect(); // reset the adapter baseline without emitting a reverse move
  const game = new Chess();
  for (const san of ['e4', 'e5', 'Nf3']) {
    game.move(san);
    board.applyBoardState(fenToBoard(game.fen()));
  }
}
