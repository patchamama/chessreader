import { describe, it, expect } from 'vitest';
import { recognizeGames } from './recognizeGames.js';

const game = (text: string) => recognizeGames(text)[0];
const main = (text: string) => {
  const g = game(text);
  return g.tree.mainline.map((id) => g.tree.nodes.get(id)!.san).join(' ');
};

describe('a numbered list of analysis lines', () => {
  const text = [
    '1 e4 e5 2 Nf3 Nc6 3 Bb5',
    'Las negras tienen dos caminos:',
    '1) 3…Nf6 4 O-O Nxe4 5 d4 Nd6, con igualdad.',
    '2) 3…Bc5 4 c3 Nf6 5 d4, y las blancas están mejor.',
    '3…a6 4 Ba4 Nf6 5 O-O Be7',
  ].join('\n');

  it('never becomes the main line', () => {
    expect(main(text)).toBe('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7');
  });

  it('is read as variations, with no error', () => {
    const g = game(text);
    expect(g.tree.errors).toEqual([]);
    const sans = [...g.tree.nodes.values()].map((n) => n.san);
    expect(sans).toEqual(expect.arrayContaining(['Nxe4', 'Nd6', 'Bc5', 'c3']));
  });
});

describe('a line that branches from the analysis before it', () => {
  it('hangs from that analysis when the main line has no place for it', () => {
    const text = [
      '1 e4 e5 2 Nf3 Nc6 3 Bb5 a6',
      'Tras 3…Nf6 4 O-O Nxe4 5 d4 Nd6 6 Bxc6 dxc6 la lucha sigue (6 Qxh7 no vale); 6 Qxh7 tampoco. En caso de 5 Re1 lo correcto es 5…Nd6 6 Nxe5.',
      '4 Ba4 Nf6',
    ].join('\n');
    const g = game(text);
    expect(g.tree.errors.filter((e) => e.san.startsWith('Re1'))).toEqual([]);
    const byId = g.tree.nodes;
    const re1 = [...byId.values()].find((n) => n.san === 'Re1')!;
    expect(byId.get(re1.parentId!)!.san).toBe('Nxe4');
    expect(main(text)).toBe('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6');
  });
});

describe('a move number misprinted by the book', () => {
  it('does not end the game: the next numbers tell the right one', () => {
    const text = [
      '1.d4 Nf6 2.Nf3 e6 3.c4 d5 4.g3',
      'Una jugada hábil y fuerte.',
      '3...dxc4 5.Bg2 Bb4+',
      'Un comentario.',
      '6.Bd2 Bxd2+',
    ].join('\n');
    expect(main(text)).toBe('d4 Nf6 Nf3 e6 c4 d5 g3 dxc4 Bg2 Bb4+ Bd2 Bxd2+');
    const errors = game(text).tree.errors;
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ kind: 'wrong-number', san: 'dxc4', moveNumber: 3, color: 'black' });
    expect(errors[0].message).toContain('4...');
  });

  it('an alternative to an earlier move keeps its own number', () => {
    const text = ['1.e4 e5 2.Nf3 Nc6 3.Bb5', '2...d6 3.d4 exd4', '3...a6 4.Ba4'].join('\n');
    expect(main(text)).toBe('e4 e5 Nf3 Nc6 Bb5 a6 Ba4');
    expect(game(text).tree.errors).toEqual([]);
  });
});

describe('a numbered move that jumps back to the main line', () => {
  it('hangs from its own number, not from the end of the line before it', () => {
    const text = [
      '1 e4 e5 2 Nf3 Nc6 3 Bc4 Bc5 4 c3 Nf6 5 d3 d6 6 O-O O-O',
      'Tras 3 Bb5 a6 4 Ba4 Nf6 la lucha es otra, y 6 h3 a5 no cambia nada.',
      '7 Re1',
    ].join('\n');
    const g = recognizeGames(text)[0];
    expect(g.tree.errors).toEqual([]);
    const h3 = [...g.tree.nodes.values()].find((n) => n.san === 'h3')!;
    expect(g.tree.nodes.get(h3.parentId!)!.san).toBe('d6');
  });
});
