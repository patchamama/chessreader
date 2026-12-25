import { describe, it, expect } from 'vitest';
import { recognizeGames, DIAGRAM_MARK } from './recognizeGames.js';

const main = (text: string, k = 0) => {
  const g = recognizeGames(text)[k];
  return g.tree.mainline.map((id) => g.tree.nodes.get(id)!.san).join(' ');
};

describe('a game goes on to its last commented move', () => {
  it('a "1 e4" named in a remark does not start another game', () => {
    const text = [
      '1 e4 e6',
      'La réplica favorita de Korchnoi a 1 e4, hacia la cual aún hoy conserva su devoción.',
      '2 d4 d5 3 Nc3 Bb4',
      'Mejor que 3…Nf6.',
      '4 e5 c5',
    ].join('\n');
    const games = recognizeGames(text);
    expect(games).toHaveLength(1);
    expect(main(text)).toBe('e4 e6 d4 d5 Nc3 Bb4 e5 c5');
    expect(games[0].charEnd).toBe(text.length);
  });

  it('a short line quoted from move 1 in a remark does not start another game', () => {
    const text = '1.d4 Nf6 2.c4 e6\nTras 1.f3 e5 2.g4 Qh4# se pierde al instante.\n3.Nc3 Bb4 4.e3 O-O';
    expect(recognizeGames(text)).toHaveLength(1);
    expect(main(text)).toBe('d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O');
  });

  it('a new game written inside a paragraph still starts a game', () => {
    const text = '1.d4 Nf6 2.c4 e6 3.Nc3\nSmith – Jones, London 1.e4 e5 2.Nf3 Nc6\n3.Bb5 a6 4.Ba4';
    const games = recognizeGames(text);
    expect(games).toHaveLength(2);
    expect(main(text, 1)).toBe('e4 e5 Nf3 Nc6 Bb5 a6 Ba4');
  });

  it('the move after a diagram that follows the text before it stays in the game', () => {
    // The main line is lost at move 3 (a gap the book has); the text still goes on.
    const text = [
      '1 e4 e5 2 Nf3 Nc6',
      '4 Ba4 Nf6 5 O-O Be7',
      DIAGRAM_MARK,
      '6 Re1 b5 7 Bb3',
      'Sigue la partida.',
      '7…d6 8 c3',
    ].join('\n');
    const games = recognizeGames(text);
    expect(games).toHaveLength(1);
    expect(games[0].charEnd).toBe(text.length);
  });

  it('a fragment of another game after a diagram is still set apart', () => {
    const text = ['1 e4 e5 2 Nf3 Nc6', DIAGRAM_MARK, '23 Rxe5 Qd7 24 Re1', 'Fin.'].join('\n');
    const games = recognizeGames(text);
    expect(games[0].source).not.toContain('Rxe5');
  });
});
