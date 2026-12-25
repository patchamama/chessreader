import type { Lang } from './concepts.js';
import { winPercent, type PlyInput } from './gameReview.js';

/**
 * The long view of a move: what in the position will matter later, checked
 * against what the rest of the game did. Masters comment a game this way: they
 * point at the pawn that will fall, the square a knight will settle on, the
 * piece that never gets out, long before it happens. Every fact here is read
 * off the boards of the game, so a remark built on it cannot be invented.
 * Pure geometry: no engine beyond the evaluations already in the plies.
 */

type Side = 'white' | 'black';
type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
interface Piece { type: PieceType; side: Side }
type Board = Map<string, Piece>;

export type LongFactKind =
  | 'weak-pawn' | 'hole' | 'file' | 'passed-pawn' | 'king' | 'idle-piece' | 'route' | 'pawn-march' | 'opposite-bishops' | 'turning-point';

export interface LongFact {
  kind: LongFactKind;
  /** The side it is good for; for `turning-point`, the side that comes out better. */
  side: Side;
  /** The squares it is about, the main one first (a route: its stops in order). */
  squares: string[];
  piece?: PieceType;
  /** `weak-pawn`: why it is weak. */
  why?: 'isolated' | 'backward' | 'doubled';
  /** The move of the game where it shows, 1-based ply and "31...Nxc4". */
  later?: { ply: number; label: string };
  /** The higher, the more it is worth saying. */
  weight: number;
}

/** How far ahead a master looks back from: twenty full moves. */
const HORIZON = 40;
/** The opening is over: idle pieces are only idle from here on. */
const OPENING_PLIES = 20;
/** A rook in its corner is normal for longer. */
const ROOK_IDLE_PLIES = 36;
/** A pawn taken or moved sooner than this was only passing through. */
const STAYS = 6;
const SETTLED = 12;
const FILES = 'abcdefgh';
const other = (s: Side): Side => (s === 'white' ? 'black' : 'white');
const file = (sq: string) => FILES.indexOf(sq[0]);
const rank = (sq: string) => Number(sq[1]);
/** The rank as `side` counts it: 1 is its own back rank. */
const ownRank = (sq: string, side: Side) => (side === 'white' ? rank(sq) : 9 - rank(sq));
const square = (f: number, r: number) => `${FILES[f]}${r}`;
const label = (p: PlyInput) => `${p.moveNumber}${p.color === 'white' ? '.' : '...'}${p.san}`;

function boardOf(fen: string): Board {
  const board: Board = new Map();
  fen.split(' ')[0].split('/').forEach((row, i) => {
    let f = 0;
    for (const c of row) {
      if (/\d/.test(c)) { f += Number(c); continue; }
      board.set(square(f, 8 - i), { type: c.toLowerCase() as PieceType, side: c === c.toLowerCase() ? 'black' : 'white' });
      f++;
    }
  });
  return board;
}

const pawnsOf = (board: Board, side: Side) => [...board].filter(([, p]) => p.type === 'p' && p.side === side).map(([sq]) => sq);

/** Can a pawn of `side` ever guard `sq`? (one on a neighbouring file that still stands behind it) */
const pawnCanGuard = (pawns: string[], side: Side, sq: string) =>
  pawns.some((p) => Math.abs(file(p) - file(sq)) === 1 && ownRank(p, side) < ownRank(sq, side));

function weakness(board: Board, sq: string): 'isolated' | 'backward' | 'doubled' | null {
  const side = board.get(sq)!.side;
  const own = pawnsOf(board, side);
  const neighbours = own.filter((p) => Math.abs(file(p) - file(sq)) === 1);
  if (!neighbours.length) return 'isolated';
  if (own.some((p) => p !== sq && file(p) === file(sq))) return 'doubled';
  // Left behind by its neighbours, with an enemy pawn holding the square in front of it.
  const front = side === 'white' ? rank(sq) + 1 : rank(sq) - 1;
  // On its first ranks it is no target yet, and an enemy pawn on the file shields it.
  if (ownRank(sq, side) < 3 || pawnsOf(board, other(side)).some((p) => file(p) === file(sq))) return null;
  const held = pawnsOf(board, other(side)).some((p) => Math.abs(file(p) - file(sq)) === 1 && rank(p) === (side === 'white' ? front + 1 : front - 1));
  return held && neighbours.every((p) => ownRank(p, side) > ownRank(sq, side)) ? 'backward' : null;
}

const isPassed = (board: Board, sq: string) => {
  const side = board.get(sq)!.side;
  return !pawnsOf(board, other(side)).some((p) => Math.abs(file(p) - file(sq)) <= 1 && ownRank(p, side) > ownRank(sq, side));
};

const STEPS: Record<string, Array<[number, number]>> = {
  n: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]],
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
};

/** Squares a knight, bishop or rook can go to without being taken by a pawn there. */
function freedom(board: Board, sq: string): number {
  const p = board.get(sq)!;
  let n = 0;
  for (const [df, dr] of STEPS[p.type] ?? []) {
    for (let f = file(sq) + df, r = rank(sq) + dr; f >= 0 && f < 8 && r >= 1 && r <= 8; f += df, r += dr) {
      const to = square(f, r);
      const there = board.get(to);
      if (there?.side === p.side) break;
      const ahead = p.side === 'white' ? r + 1 : r - 1;
      const chased = [f - 1, f + 1].some((x) => { const q = board.get(square(x, ahead)); return q?.type === 'p' && q.side !== p.side; });
      if (!chased) n++;
      if (there || p.type === 'n') break;
    }
  }
  return n;
}

const isMinor = (t: PieceType) => t === 'n' || t === 'b';

/**
 * What the move at `index` (0-based) means for the rest of the game, the most
 * telling first. `limit` caps how many come back.
 */
export function longView(plies: PlyInput[], index: number, limit = 4): LongFact[] {
  const now = boardOf(plies[index].fenAfter);
  const before = boardOf(plies[index].fenBefore);
  const end = Math.min(plies.length - 1, index + HORIZON);
  const later = plies.slice(index + 1, end + 1);
  const boards = later.map((p) => boardOf(p.fenAfter));
  const at = (k: number) => ({ ply: index + 2 + k, label: label(later[k]) });
  const mover = plies[index].color;
  const facts: LongFact[] = [];

  // In the first moves pawns are traded and kings wait to castle: nothing there is a lasting weakness.
  const settled = index >= SETTLED;
  for (const [sq, piece] of now) {
    const foe = other(piece.side);
    if (piece.type === 'p') {
      const passed = isPassed(now, sq);
      const why = passed || !settled ? null : weakness(now, sq);
      // The pawn stays where it is until something happens to it.
      const gone = later.findIndex((p) => p.to === sq || p.from === sq);
      const falls = gone >= 0 && later[gone].to === sq && later[gone].color === foe;
      if (why && falls && gone >= 2) {
        const taken = later[gone + 1]?.to === sq; // taken back: an exchange, not a pawn lost
        if (!taken) facts.push({ kind: 'weak-pawn', side: foe, squares: [sq], piece: 'p', why, later: at(gone), weight: 6 });
      } else if (why && why !== 'doubled' && (gone < 0 || gone >= STAYS) && (!before.get(sq) || weakness(before, sq) !== why)) {
        facts.push({ kind: 'weak-pawn', side: foe, squares: [sq], piece: 'p', why, weight: 2 });
      }
      if (passed && ownRank(sq, piece.side) >= 4) {
        // Follow the pawn itself up the board.
        let here = sq;
        let arrives = -1;
        for (let k = 0; k < later.length; k++) {
          if (later[k].from === here && later[k].color === piece.side) {
            here = later[k].to;
            if (ownRank(here, piece.side) >= 7) { arrives = k; break; }
          } else if (later[k].to === here) break;
        }
        const fresh = !before.get(sq) || before.get(sq)!.type !== 'p' || !isPassed(before, sq);
        if (arrives >= 0) facts.push({ kind: 'passed-pawn', side: piece.side, squares: [sq, here], piece: 'p', later: at(arrives), weight: 6 });
        else if (fresh && (gone < 0 || gone >= STAYS)) facts.push({ kind: 'passed-pawn', side: piece.side, squares: [sq], piece: 'p', weight: 2 });
      }
      continue;
    }
    if (index >= (piece.type === 'r' ? ROOK_IDLE_PLIES : OPENING_PLIES) && (isMinor(piece.type) || piece.type === 'r') && freedom(now, sq) <= 1) {
      const moves = later.findIndex((p) => p.from === sq || p.to === sq);
      const still = moves < 0 ? later.length : moves;
      // Castling moves a rook without naming its square: the piece must still be there.
      if (still >= 14 && boards[13].get(sq)?.type === piece.type && freedom(boards[13], sq) <= 2) {
        facts.push({ kind: 'idle-piece', side: foe, squares: [sq], piece: piece.type, ...(moves >= 0 ? { later: at(moves) } : {}), weight: 5 });
      }
    }
  }

  // A square no pawn can defend any more, and the piece that settles on it.
  for (const side of ['white', 'black'] as const) {
    const foe = other(side);
    const pawns = pawnsOf(now, side);
    let best: LongFact | null = null;
    for (let f = 1; f <= 6; f++) for (const r of [3, 4]) {
      const sq = square(f, side === 'white' ? r : 9 - r);
      if (now.get(sq)?.side === foe || pawnCanGuard(pawns, side, sq)) continue;
      const comes = later.findIndex((p, k) => {
        const t = boards[k].get(sq)?.type;
        return p.to === sq && p.color === foe && !!t && (isMinor(t) || t === 'r');
      });
      if (comes < 1 || !later.slice(comes + 1, comes + 6).every((p) => p.to !== sq && p.from !== sq) || later.length < comes + 6) continue;
      // Backed by a pawn, the piece is there to stay.
      const t = boards[comes].get(sq)!.type;
      const backed = pawnsOf(boards[comes], foe).some((p) => Math.abs(file(p) - f) === 1 && ownRank(p, foe) === ownRank(sq, foe) - 1);
      const weight = (backed ? 6 : 4) - (comes > 16 ? 1 : 0) - (t === 'r' ? 1 : 0);
      if (!best || weight > best.weight) best = { kind: 'hole', side: foe, squares: [sq], piece: t, later: at(comes), weight };
    }
    if (best) facts.push(best);
  }

  // The open file and the rook that comes in along it.
  for (const f of FILES) {
    if ([...now].some(([sq, p]) => p.type === 'p' && sq[0] === f)) continue;
    const enters = later.findIndex((p, k) => p.from[0] === f && p.to[0] === f && 'rq'.includes(boards[k].get(p.to)?.type ?? '-') && ownRank(p.to, p.color) >= 7);
    if (enters >= 1 && enters <= 20) facts.push({ kind: 'file', side: later[enters].color, squares: [later[enters].to], piece: boards[enters].get(later[enters].to)!.type, later: at(enters), weight: 5 });
  }

  // A king with holes in front of it, and the attack that arrives.
  for (const side of ['white', 'black'] as const) {
    const king = [...now].find(([, p]) => p.type === 'k' && p.side === side)?.[0];
    if (!settled || !king || ![...now].some(([, p]) => p.type === 'q' && p.side !== side)) continue;
    const shield = pawnsOf(now, side).filter((p) => Math.abs(file(p) - file(king)) <= 1 && ownRank(p, side) - ownRank(king, side) >= 1 && ownRank(p, side) - ownRank(king, side) <= 2).length;
    if (shield >= 3) continue;
    const checks = later.map((p, k) => ({ p, k })).filter(({ p }) => p.color !== side && /[+#]/.test(p.san));
    const mate = checks.find(({ p }) => p.san.includes('#'));
    // Three checks close together are an attack; one now and then is not.
    const storm = checks.find((c, n) => checks[n + 2] && checks[n + 2].k - c.k <= 12);
    const hit = storm ?? mate;
    if (hit && hit.k >= 1) facts.push({ kind: 'king', side: other(side), squares: [king], piece: 'k', later: at(hit.k), weight: (mate ? 7 : 5) - (hit.k > 20 ? 2 : 0) });
  }

  // The piece just moved sets out on a journey.
  const moved = now.get(plies[index].to);
  if (moved && isMinor(moved.type) && index >= 12 && !/[x+]/.test(plies[index].san)) {
    const stops = [plies[index].from, plies[index].to];
    let last = -1;
    let own = 0;
    for (let k = 0; k < later.length && own < 5; k++) {
      if (later[k].to === stops[stops.length - 1] && later[k].color !== mover) break;
      if (later[k].color !== mover) continue;
      own++;
      if (later[k].from !== stops[stops.length - 1]) continue;
      if (/[x+]/.test(later[k].san)) break;
      stops.push(later[k].to);
      last = k;
    }
    if (stops.length >= 4 && new Set(stops).size === stops.length) facts.push({ kind: 'route', side: mover, squares: stops, piece: moved.type, later: at(last), weight: 6 });
  }
  if (moved?.type === 'p' && !/x/.test(plies[index].san)) {
    const stops = [plies[index].from, plies[index].to];
    let last = -1;
    for (let k = 0; k < Math.min(later.length, 16); k++) {
      if (later[k].from === stops[stops.length - 1] && later[k].color === mover && !/x/.test(later[k].san)) { stops.push(later[k].to); last = k; } else if (later[k].to === stops[stops.length - 1] || later[k].from === stops[stops.length - 1]) break;
    }
    if (stops.length >= 4) facts.push({ kind: 'pawn-march', side: mover, squares: stops, piece: 'p', later: at(last), weight: 5 });
  }

  // Bishops that will never meet.
  const minors = (b: Board, side: Side) => [...b].filter(([, p]) => p.side === side && isMinor(p.type));
  const opposite = (b: Board) => {
    const w = minors(b, 'white');
    const k = minors(b, 'black');
    const shade = (sq: string) => (file(sq) + rank(sq)) % 2;
    return w.length === 1 && k.length === 1 && w[0][1].type === 'b' && k[0][1].type === 'b' && shade(w[0][0]) !== shade(k[0][0]) ? [w[0][0], k[0][0]] : null;
  };
  const pair = opposite(now);
  if (pair && !opposite(before)) facts.push({ kind: 'opposite-bishops', side: mover, squares: pair, piece: 'b', weight: 5 });

  // Where the game is decided from here, when it is still open now.
  const open = winPercent(plies[index].after);
  if (open > 30 && open < 70) {
    let worst = 0;
    let where = -1;
    later.slice(0, 16).forEach((p, k) => {
      const loss = (p.color === 'white' ? 1 : -1) * (winPercent(p.before) - winPercent(p.after));
      if (loss > worst) { worst = loss; where = k; }
    });
    if (where >= 1 && worst >= 20) facts.push({ kind: 'turning-point', side: other(later[where].color), squares: [later[where].to], later: at(where), weight: 3 });
  }

  // One fact of each kind: a remark names one weak pawn, not all of them.
  const seen = new Set<string>();
  return facts.sort((a, b) => b.weight - a.weight || (a.later?.ply ?? 999) - (b.later?.ply ?? 999))
    .filter((f) => { const k = `${f.kind}${f.side}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, limit);
}

const SIDE = {
  en: { white: 'White', black: 'Black' }, es: { white: 'las blancas', black: 'las negras' }, de: { white: 'Weiß', black: 'Schwarz' },
};
const NAMES = {
  en: { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' },
  es: { p: 'peón', n: 'caballo', b: 'alfil', r: 'torre', q: 'dama', k: 'rey' },
  de: { p: 'Bauer', n: 'Springer', b: 'Läufer', r: 'Turm', q: 'Dame', k: 'König' },
};
const WHY = {
  en: { isolated: 'isolated', backward: 'backward', doubled: 'doubled' },
  es: { isolated: 'aislado', backward: 'retrasado', doubled: 'doblado' },
  de: { isolated: 'isolierte', backward: 'rückständige', doubled: 'verdoppelte' },
};
const LETTERS: Partial<Record<Lang, Record<string, string>>> = {
  es: { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' }, de: { K: 'K', Q: 'D', R: 'T', B: 'L', N: 'S' },
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A fact as one sentence for the reader; it says what will happen, as a teacher who knows the game. */
export function longFactText(f: LongFact, lang: Lang): string {
  const map = LETTERS[lang];
  const move = f.later ? f.later.label.replace(/(\.+)([KQRBN])/, (_m, d: string, c: string) => `${d}${map?.[c] ?? c}`).replace(/=([QRBN])/, (_m, c: string) => `=${map?.[c] ?? c}`) : '';
  const [a, b] = f.squares;
  const good = SIDE[lang][f.side];
  const bad = SIDE[lang][other(f.side)];
  const piece = f.piece ? NAMES[lang][f.piece] : '';
  const the = lang === 'es' ? (f.piece === 'r' || f.piece === 'q' ? 'la' : 'el') : '';
  const route = f.squares.join('–');
  const es = {
    'weak-pawn': move ? `El peón ${WHY.es[f.why ?? 'isolated']} de ${a} es la debilidad que hay que recordar: caerá con ${move}.` : `El peón de ${a} queda ${WHY.es[f.why ?? 'isolated']}: ningún otro peón lo defiende y será un objetivo.`,
    hole: `La casilla ${a} ya no la puede defender ningún peón de ${bad}; ${the} ${piece} se instala allí con ${move}.`,
    file: `La columna ${a[0]} abierta es el camino de entrada: ${the} ${piece} penetra con ${move}.`,
    'passed-pawn': move ? `El peón pasado de ${a} es la carta a largo plazo: llega a ${b} con ${move}.` : `El peón de ${a} queda pasado: cuantas menos piezas haya, más vale.`,
    king: `El rey de ${a} tiene poca cobertura de peones: el ataque llega con ${move}.`,
    'idle-piece': `${cap(the)} ${piece} de ${a} está fuera de juego${move ? ` hasta ${move}` : ' el resto de la partida'}: en la práctica ${good} juegan con una pieza más.`,
    route: `Empieza un viaje: ${the} ${piece} busca su mejor casilla por ${route}.`,
    'pawn-march': `El peón se pone en marcha: ${route}.`,
    'opposite-bishops': 'Quedan alfiles de distinto color: con pocas piezas acercan las tablas; con las damas en el tablero favorecen al que ataca.',
    'turning-point': `La partida sigue abierta; se decidirá con ${move}.`,
  };
  const en = {
    'weak-pawn': move ? `The ${WHY.en[f.why ?? 'isolated']} pawn on ${a} is the weakness to remember: it falls to ${move}.` : `The pawn on ${a} is left ${WHY.en[f.why ?? 'isolated']}: no other pawn defends it and it will be a target.`,
    hole: `No pawn of ${bad} can defend ${a} any more; the ${piece} settles there with ${move}.`,
    file: `The open ${a[0]}-file is the way in: the ${piece} enters with ${move}.`,
    'passed-pawn': move ? `The passed pawn on ${a} is the long-term trump: it reaches ${b} with ${move}.` : `The pawn on ${a} is now passed: the fewer pieces are left, the more it is worth.`,
    king: `The king on ${a} has little pawn cover: the attack arrives with ${move}.`,
    'idle-piece': `The ${piece} on ${a} is out of play ${move ? `until ${move}` : 'for the rest of the game'}: in practice ${good} plays with an extra piece.`,
    route: `A journey begins: the ${piece} looks for its best square by ${route}.`,
    'pawn-march': `The pawn sets off: ${route}.`,
    'opposite-bishops': 'Opposite-coloured bishops remain: with few pieces they point to a draw; with queens on they help the side that attacks.',
    'turning-point': `The game is still open; it will be decided by ${move}.`,
  };
  const de = {
    'weak-pawn': move ? `Der ${WHY.de[f.why ?? 'isolated']} Bauer auf ${a} ist die Schwäche, die man sich merken muss: Er fällt nach ${move}.` : `Der Bauer auf ${a} ist jetzt schwach: Kein anderer Bauer deckt ihn, er wird zum Ziel.`,
    hole: `Kein Bauer von ${bad} kann ${a} noch decken; der Gegner besetzt das Feld mit ${move}.`,
    file: `Die offene ${a[0]}-Linie ist der Weg hinein: ${good} dringt mit ${move} ein.`,
    'passed-pawn': move ? `Der Freibauer auf ${a} ist der langfristige Trumpf: Er erreicht ${b} mit ${move}.` : `Der Bauer auf ${a} ist jetzt ein Freibauer: Je weniger Figuren, desto wertvoller wird er.`,
    king: `Der König auf ${a} hat wenig Bauernschutz: Der Angriff kommt mit ${move}.`,
    'idle-piece': `Die Figur auf ${a} (${piece}) ist ${move ? `bis ${move}` : 'für den Rest der Partie'} aus dem Spiel: Praktisch spielt ${good} mit einer Figur mehr.`,
    route: `Eine Reise beginnt: Die Figur (${piece}) sucht über ${route} ihr bestes Feld.`,
    'pawn-march': `Der Bauer marschiert los: ${route}.`,
    'opposite-bishops': 'Es bleiben ungleichfarbige Läufer: Mit wenigen Figuren riecht es nach Remis, mit Damen helfen sie dem Angreifer.',
    'turning-point': `Die Partie ist noch offen; entschieden wird sie durch ${move}.`,
  };
  return cap({ es, en, de }[lang][f.kind]);
}
