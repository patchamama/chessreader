import { Chess } from 'chess.js';

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * The moves a player reaches for first (UCI): take something worth more than
 * it costs, or give a check that takes. Which of them fail is for the engine
 * to say; a natural move that fails is a trap.
 */
export function temptingMoves(fen: string, exclude: string[] = [], limit = 2): string[] {
  const chess = new Chess(fen);
  const foe = chess.turn() === 'w' ? 'b' : 'w';
  return chess.moves({ verbose: true })
    .filter((m) => m.captured && !exclude.includes(m.lan))
    .map((m) => {
      const cost = chess.attackers(m.to, foe).length ? VALUE[m.piece] : 0;
      return { m, gain: VALUE[m.captured!] - cost + (m.san.includes('+') ? 0.5 : 0) };
    })
    .filter((x) => x.gain >= 1)
    .sort((a, b) => b.gain - a.gain)
    .slice(0, limit)
    .map((x) => x.m.lan);
}
