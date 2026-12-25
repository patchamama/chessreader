import { winPercent, type GameReview, type PlyInput } from './gameReview.js';

/**
 * Which moves of a game deserve a remark. The engine's key moments are not
 * enough: masters stop at one move in four, and most of those moves are no
 * mistake at all (a pawn break, a manoeuvre, a decision while the game is still
 * open). The weights were learned from where Kasparov and Bronstein stop in
 * 682 games of their books (which moves they comment, not what they write), and
 * tested on games kept apart.
 */
const WEIGHT = {
  loss: 1.02, quality: 0.26, open: 0.64, pawnBreak: 0.37, quietPiece: 0.18,
  opening: -1.26, lateOpening: -0.06, middlegame: 0.3, endgame: -0.39, onlyMove: -0.35, recapture: -0.4, check: -0.14, castle: -0.23,
};
/** A moment next to one already chosen says little new. */
const CROWDED = 0.8;

export interface PickOptions {
  /** Share of the moves to comment (0–1); the key moments of the review always count. */
  share: number;
}

/** How much the move at `i` asks for a remark. */
export function momentScore(plies: PlyInput[], review: GameReview, i: number): number {
  const p = plies[i];
  const m = review.moves[i];
  const before = winPercent(p.before);
  const gap = p.second ? Math.abs(before - winPercent(p.second.score)) : 0;
  const capture = p.san.includes('x');
  const pieces = (p.fenAfter.split(' ')[0].match(/[qrbn]/gi) ?? []).length;
  let s = (WEIGHT.loss * Math.min(m.loss, 30)) / 10;
  if (m.quality) s += WEIGHT.quality;
  if (Math.abs(before - 50) < 20) s += WEIGHT.open;
  if (!capture && /^[a-h]/.test(p.san)) s += WEIGHT.pawnBreak;
  if (!capture && /^[QRBN]/.test(p.san)) s += WEIGHT.quietPiece;
  if (i < 8) s += WEIGHT.opening; else if (i < 20) s += WEIGHT.lateOpening; else if (i < 34) s += WEIGHT.middlegame;
  if (pieces <= 6) s += WEIGHT.endgame;
  if (gap >= 10) s += WEIGHT.onlyMove;
  if (capture && i > 0 && plies[i - 1].to === p.to) s += WEIGHT.recapture;
  if (/[+#]/.test(p.san)) s += WEIGHT.check;
  if (/^O-O/.test(p.san)) s += WEIGHT.castle;
  return s;
}

/** The plies (0-based, in order) to comment. */
export function pickMoments(plies: PlyInput[], review: GameReview, options: PickOptions): number[] {
  const key = new Set(review.keyMoments.map((k) => k.nodeId));
  const chosen = new Set(plies.flatMap((p, i) => (key.has(p.nodeId) || p.san.includes('#') ? [i] : [])));
  const scores = plies.map((_, i) => momentScore(plies, review, i));
  const target = Math.round(plies.length * options.share);
  while (chosen.size < target) {
    let best = -1;
    let top = -Infinity;
    scores.forEach((score, i) => {
      if (chosen.has(i)) return;
      const s = score - (chosen.has(i - 1) || chosen.has(i + 1) ? CROWDED : 0);
      if (s > top) { top = s; best = i; }
    });
    if (best < 0) break;
    chosen.add(best);
  }
  return [...chosen].sort((a, b) => a - b);
}
