import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { positionIdeas } from './positionIdeas.js';

/**
 * The board in words, and a check of what is said about it. A language model
 * reads a FEN badly: told which piece stands where and what a move attacks,
 * guards, opens and gives up, it explains instead of guessing. What it then
 * claims (this attacks that, this one is pinned) is looked up on the board.
 */

const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const sideOf = (c: Color) => (c === 'w' ? 'White' : 'Black');
const foe = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const all = (chess: Chess) => chess.board().flat().filter((p) => p !== null);
const list = (items: string[]) => items.join(', ');

/** "White: king g1, queen c2, rooks a1 f1, pawns a3 b4. Black: …" */
export function boardWords(fen: string): string {
  const pieces = all(new Chess(fen));
  return (['w', 'b'] as const).map((c) => {
    const groups = (['k', 'q', 'r', 'b', 'n', 'p'] as const).flatMap((t) => {
      const squares = pieces.filter((p) => p.color === c && p.type === t).map((p) => p.square);
      return squares.length ? [`${NAME[t]}${squares.length > 1 ? 's' : ''} ${squares.join(' ')}`] : [];
    });
    return `${sideOf(c)}: ${list(groups)}.`;
  }).join(' ');
}

/** Occupied squares a piece attacks (enemy pieces) or guards (its own). */
function reach(chess: Chess, from: Square): { hits: Square[]; guards: Square[] } {
  const p = chess.get(from)!;
  const on = all(chess).filter((x) => x.square !== from && chess.attackers(x.square, p.color).includes(from));
  return { hits: on.filter((x) => x.color !== p.color).map((x) => x.square), guards: on.filter((x) => x.color === p.color && x.type !== 'k').map((x) => x.square) };
}

/** What a move does on the board, as short true sentences. */
export function moveEffects(fenBefore: string, san: string): string[] {
  const before = new Chess(fenBefore);
  const after = new Chess(fenBefore);
  const move = after.move(san.replace(/[!?]+$/, ''));
  const me = move.color;
  const it = `${NAME[move.promotion ?? move.piece]} on ${move.to}`;
  const at = (chess: Chess, s: Square) => `${NAME[chess.get(s)!.type]} ${s}`;
  const out: string[] = [];
  const was = reach(before, move.from);
  const now = reach(after, move.to);
  if (move.captured) out.push(`It takes the ${NAME[move.captured]} on ${move.to}.`);
  if (now.hits.length) out.push(`The ${it} attacks: ${list(now.hits.map((s) => at(after, s)))}.`);
  if (now.guards.length) out.push(`The ${it} defends: ${list(now.guards.map((s) => at(after, s)))}.`);
  if (move.piece !== 'p' && move.piece !== 'k') {
    const free = (chess: Chess, s: Square) => {
      const t = chess.fen().split(' ');
      t[1] = me; t[3] = '-';
      try { return new Chess(t.join(' ')).moves({ square: s }).length; } catch { return null; }
    };
    const a = free(before, move.from);
    const b = free(after, move.to);
    if (a !== null && b !== null) out.push(`It had ${a} squares to go to and now has ${b}.`);
  }
  const left = was.guards.filter((s) => after.get(s)?.color === me && !after.attackers(s, me).length);
  if (left.length) out.push(`It leaves without defence: ${list(left.map((s) => at(after, s)))}.`);
  // Lines the move opens for the pieces behind it.
  for (const p of all(after)) {
    if (p.color !== me || p.square === move.to || !'bqr'.includes(p.type) || before.get(p.square)?.type !== p.type) continue;
    const old = new Set(reach(before, p.square).hits);
    const fresh = reach(after, p.square).hits.filter((s) => !old.has(s));
    if (fresh.length) out.push(`It opens the line of the ${NAME[p.type]} on ${p.square}, which now attacks: ${list(fresh.map((s) => at(after, s)))}.`);
  }
  const ideas = positionIdeas(after.fen());
  const them = foe(me) === 'w' ? 'white' : 'black';
  const mine = me === 'w' ? 'white' : 'black';
  const hanging = (c: string) => ideas.hanging.filter((h) => h.color === c).map((h) => `${NAME[h.piece]} ${h.square}`);
  if (hanging(them).length) out.push(`${sideOf(foe(me))}'s pieces that can be won: ${list(hanging(them))}.`);
  if (hanging(mine).length) out.push(`${sideOf(me)}'s own pieces in danger: ${list(hanging(mine))}.`);
  if (ideas.pinned.length) out.push(`Pinned to the king: ${list(ideas.pinned.map((p) => `${NAME[p.piece]} ${p.square} by ${p.by}`))}.`);
  if (ideas.openFiles.length) out.push(`Open files: ${ideas.openFiles.join(', ')}.`);
  const half = (c: string) => ideas.halfOpenFiles.filter((h) => h.for === c).map((h) => h.file);
  if (half('white').length) out.push(`Half-open for White: ${half('white').join(', ')}.`);
  if (half('black').length) out.push(`Half-open for Black: ${half('black').join(', ')}.`);
  return out;
}

/** Something a remark says about the board, in a form that can be looked up. */
export interface BoardClaim {
  kind: 'attacks' | 'defends' | 'pinned' | 'undefended' | 'open-file' | 'controls';
  /** The piece that acts, or the piece or square spoken of. */
  a: string;
  /** What it acts on; for a pin, the piece behind. */
  b?: string;
}
export const CLAIM_KINDS: BoardClaim['kind'][] = ['attacks', 'defends', 'pinned', 'undefended', 'open-file', 'controls'];

const SQUARE = /^[a-h][1-8]$/;

/** Is the claim true on this board? A claim that cannot be read is not held against the remark. */
function holds(chess: Chess, c: BoardClaim): boolean {
  if (c.kind === 'open-file') {
    const file = c.a[0];
    const pawns = all(chess).filter((p) => p.type === 'p' && p.square[0] === file);
    return new Set(pawns.map((p) => p.color)).size < 2;
  }
  const a = c.a as Square;
  const p = chess.get(a);
  if (c.kind === 'undefended') return !!p && !chess.attackers(a, p.color).length;
  if (!p || !SQUARE.test(c.b ?? '')) return false;
  const b = c.b as Square;
  const target = chess.get(b);
  if (c.kind === 'pinned') {
    // Something of the other side looks through `a` at `b`.
    if (!target || target.color !== p.color) return false;
    const seen = new Set(chess.attackers(b, foe(p.color)));
    const without = new Chess(chess.fen(), { skipValidation: true });
    without.remove(a);
    return without.attackers(b, foe(p.color)).some((s) => !seen.has(s));
  }
  if (!chess.attackers(b, p.color).includes(a)) return false;
  if (c.kind === 'attacks') return !target || target.color !== p.color;
  if (c.kind === 'defends') return !target || target.color === p.color;
  return true;
}

/** The claims that are true on none of the boards the remark may speak of. */
export function falseClaims(fens: string[], claims: BoardClaim[]): BoardClaim[] {
  const boards = fens.map((f) => new Chess(f, { skipValidation: true }));
  return claims.filter((c) => {
    if (!CLAIM_KINDS.includes(c.kind) || typeof c.a !== 'string') return false;
    if (!(c.kind === 'open-file' ? /^[a-h]/.test(c.a) : SQUARE.test(c.a))) return false;
    return !boards.some((b) => holds(b, c));
  });
}
