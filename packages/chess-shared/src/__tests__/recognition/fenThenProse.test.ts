import { describe, expect, it } from 'vitest';
import { recognizeGames } from '../../index.js';

/** Lichess studies start many chapters at a position, with a remark before "1.". */
describe('a game from a FEN with a remark before its first move', () => {
  const FEN = '8/8/8/2N5/8/2K5/2B5/k7 w - - 0 1';
  const MOVES = '1. Nb3+ Ka2 2. Bh7 Ka3';

  it.each([
    'The king is trapped on the a file.',
    'Black goes back and forth between a1 and a2.',
    'After Ka2 it looks lost.',
  ])('keeps the position when the remark says: %s', (remark) => {
    const games = recognizeGames(`${FEN}\n\n${remark}\n\n${MOVES}`);
    expect(games).toHaveLength(1);
    expect(games[0].tree.startFen).toBe(FEN);
    expect(games[0].tree.mainline).toHaveLength(4);
  });

  it('still starts a new game at the next "1." once moves were played', () => {
    const games = recognizeGames(`${FEN}\n\n${MOVES}\n\n1. e4 e5 2. Nf3 Nc6`);
    expect(games.map((g) => g.tree.mainline.length)).toEqual([4, 4]);
  });
});
