import { describe, expect, it } from 'vitest';
import { recognizeGames } from '../../index.js';

const sansOf = (text: string) => {
  const { tree } = recognizeGames(text)[0];
  return tree.mainline.map((id) => tree.nodes.get(id)!.san);
};

describe('a scanned rank digit read as a letter', () => {
  it('goes on with the game when "Re1" was scanned as "Reí"', () => {
    const text = '1.e4 e5 2.Re2 Ae7 3.Reí d6 4.Cf3 Cf6 5.Ad3 0-0';
    const sans = sansOf(text);
    expect(sans.slice(-2)).toEqual(['Bd3', 'O-O']);
    expect(sans[4]).toBe('Ke1');
  });

  it('reads l as 1 and S as 5 after a square file', () => {
    const sans = sansOf('1.e4 dS 2.exdS Dxd5 3.Cc3 Dd8 4.Tbl a6 5.Tal h6');
    expect(sans).toEqual(['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qd8', 'Rb1', 'a6', 'Ra1', 'h6']);
  });

  it('leaves names and words alone', () => {
    const sans = sansOf('1.e4 e5 2.Cf3 Cc6 3.Ab5 a6\n1. Tal 11 2. Keres 10. Del torneo de Bled');
    expect(sans).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
  });

  it.each(['el', 'del', 'al'])('does not read the word "%s" after a move as a square', (word) => {
    const { tree } = recognizeGames(`1.e4 e5 2.Cf3 Cc6. ${word} mejor plan 3.Ab5 a6 ${word} final`)[0];
    expect([...tree.nodes.values()].map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
    expect(tree.errors).toEqual([]);
  });
});
