import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { MockAdapter, fenToBoard } from 'chess-board-link';
import { runMockDemo } from './mockDemo.js';

describe('Mock connection/game demo', () => {
  it('plays e4 e5 Nf3 through real adapter events and can run again', async () => {
    const board = new MockAdapter();
    const game = new Chess();
    const moves: string[] = [];
    const snapshots: unknown[] = [];
    board.on('boardState', (state) => snapshots.push(state));
    board.on('move', ({ uci }) => { moves.push(uci); game.move(uci); });
    await board.connect();
    for (let run = 0; run < 2; run++) {
      await runMockDemo(board, () => game.reset());
      expect(game.history()).toEqual(['e4', 'e5', 'Nf3']);
      expect(board.getState()).toEqual(fenToBoard(game.fen()));
      expect(board.status).toBe('connected');
    }
    expect(moves).toEqual(['e2e4', 'e7e5', 'g1f3', 'e2e4', 'e7e5', 'g1f3']);
    expect(snapshots).toHaveLength(9); // initial connect + two (reset + 3 moves)
    await board.disconnect();
    expect(board.status).toBe('disconnected');
  });

  it('rejects a disconnected board without resetting game or emitting events', async () => {
    const board = new MockAdapter();
    const before = [...board.getState()];
    let effects = 0;
    board.on('move', () => effects++);
    board.on('boardState', () => effects++);
    board.on('status', () => effects++);
    await expect(runMockDemo(board, () => effects++)).rejects.toThrow('Connect the Mock board first');
    expect(effects).toBe(0);
    expect(board.status).toBe('disconnected');
    expect(board.getState()).toEqual(before);
  });
});
