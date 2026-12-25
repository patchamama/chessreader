import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import { PIECE_VALUE, openingName, opportunities, type BoardCue, type CueRole, type Lang } from '@chess-ebook/chess-shared'
import { trapContinuations, trapsAt, type Trap } from '../../training/traps'
import { playLine, type LinePosition } from '../../../shared/chess/playLine'
import { localSan } from '../pieceAnalysis'
import { COACH_TEXT } from './coachText'

/** The layers the player can lay over the board, alone or together. */
export const LAYERS = ['danger', 'attack', 'trap', 'plan'] as const
export type LayerId = (typeof LAYERS)[number]

export interface LayerInfo {
  text: string
  cue: BoardCue
  /** The moves of a plan of more than one step, in their order. */
  steps?: LinePosition[]
}
type Side = 'white' | 'black'
interface Move { from: string; to: string }

const FILES = 'abcdefgh'
const code = (s: Side): Color => (s === 'white' ? 'w' : 'b')
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')

function cue(label: string, arrows: [string, string, CueRole][], squares: [string, CueRole][] = []): BoardCue {
  return {
    kind: 'relation', label, start: 0, end: 0,
    arrows: arrows.map(([from, to, role]) => ({ from, to, role })),
    squares: squares.map(([square, role]) => ({ square, role })),
  }
}

const read = (fen: string): Chess | null => { try { return new Chess(fen) } catch { return null } }
/** The same position with the other side to move: what the opponent would do now. */
const flipped = (fen: string) => { const p = fen.split(' '); p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-'; return p.join(' ') }

interface Tactic extends Move { kind: 'mate' | 'capture' | 'fork' | 'check-win'; san: string; text: string }
/** The last positions looked at: layers and question ask for the same ones, and the search is slow. */
const seen = new Map<string, Tactic[]>()
function tactics(fen: string, lang: Lang): Tactic[] {
  const key = `${lang}|${fen}`
  const known = seen.get(key)
  if (known) return known
  let found: Tactic[] = []
  try {
    found = opportunities(fen, lang).map((o) => { const m = new Chess(fen).move(o.san); return { ...o, from: m.from, to: m.to } })
  } catch { /* the side to move is not the one that can be: nothing to say */ }
  seen.set(key, found)
  if (seen.size > 8) seen.delete(seen.keys().next().value as string)
  return found
}

interface Pin { by: string; square: string; behind: string; line: string[] }
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]]
/** My pieces that shield something worth more (the king, or a piece worth more than the attacker). */
function pins(chess: Chess, me: Color): Pin[] {
  const out: Pin[] = []
  for (const p of chess.board().flat()) {
    if (!p || p.color === me || !'brq'.includes(p.type)) continue
    for (const [df, dr] of p.type === 'b' ? DIAGONAL : p.type === 'r' ? STRAIGHT : [...DIAGONAL, ...STRAIGHT]) {
      const line: string[] = [p.square]
      const mine: { square: string; type: PieceSymbol }[] = []
      for (let f = FILES.indexOf(p.square[0]) + df, r = Number(p.square[1]) + dr; f >= 0 && f < 8 && r >= 1 && r <= 8; f += df, r += dr) {
        const square = `${FILES[f]}${r}`
        line.push(square)
        const at = chess.get(square as Square)
        if (!at) continue
        if (at.color !== me) break
        mine.push({ square, type: at.type })
        if (mine.length === 2) break
      }
      if (mine.length < 2 || mine[0].type === 'p') continue
      const [front, back] = mine
      if (PIECE_VALUE[back.type] > PIECE_VALUE[front.type] && PIECE_VALUE[back.type] > PIECE_VALUE[p.type]) {
        out.push({ by: p.square, square: front.square, behind: back.square, line })
      }
    }
  }
  return out.sort((a, b) => PIECE_VALUE[chess.get(b.behind as Square)!.type] - PIECE_VALUE[chess.get(a.behind as Square)!.type])
}

/** An opponent's piece next to their king that I attack and only the king defends. */
function weakPoint(chess: Chess, me: Color): { square: string; by: string; king: string } | null {
  const foe = other(me)
  const all = chess.board().flat().filter((p) => p !== null)
  const king = all.find((p) => p.type === 'k' && p.color === foe)
  if (!king) return null
  for (const p of all) {
    if (p.color !== foe || p.type === 'k') continue
    const defenders = chess.attackers(p.square, foe)
    const attackers = chess.attackers(p.square, me)
    if (attackers.length && defenders.length === 1 && defenders[0] === king.square) return { square: p.square, by: attackers[0], king: king.square }
  }
  return null
}

/** A quiet plan from the board alone: castle, bring out a piece, take an open file. */
function quietPlan(chess: Chess, me: Color): (Move & { kind: 'castle' | 'develop' | 'file' }) | null {
  const moves = chess.moves({ verbose: true })
  const castle = moves.find((m) => m.san.startsWith('O-O') && m.san.replace(/[+#]/, '') === 'O-O') ?? moves.find((m) => m.san.startsWith('O-O'))
  if (castle) return { kind: 'castle', from: castle.from, to: castle.to }
  const home = me === 'w' ? '1' : '8'
  const safe = (to: string) => chess.attackers(to as Square, other(me)).length === 0
  // Coming forward counts more than the file: a knight goes to f3 rather than e2.
  const central = (to: string) => Math.abs(FILES.indexOf(to[0]) - 3.5) + 1.5 * Math.abs(Number(to[1]) - 4.5)
  const develop = moves
    .filter((m) => 'nb'.includes(m.piece) && m.from[1] === home && m.to[1] !== home && !m.captured && safe(m.to))
    .sort((a, b) => Number(b.piece === 'n') - Number(a.piece === 'n') || central(a.to) - central(b.to)
      // The king's side first: castling comes sooner.
      || Number(b.from[0] > 'd') - Number(a.from[0] > 'd'))[0]
  if (develop) return { kind: 'develop', from: develop.from, to: develop.to }
  const pawnFiles = new Set(chess.board().flat().filter((p) => p?.type === 'p').map((p) => p!.square[0]))
  const file = moves.find((m) => m.piece === 'r' && !pawnFiles.has(m.to[0]) && pawnFiles.has(m.from[0]) && !m.captured && safe(m.to))
  return file ? { kind: 'file', from: file.from, to: file.to } : null
}

/** The quiet plan move by move, as if the opponent let it happen: what I would play next, and after that. */
function quietSteps(chess: Chess, me: Color, max = 3): { kind: 'castle' | 'develop' | 'file'; step: LinePosition }[] {
  const out: { kind: 'castle' | 'develop' | 'file'; step: LinePosition }[] = []
  let now: Chess | null = chess
  while (now && out.length < max) {
    const next = quietPlan(now, me)
    // The same piece moving again is not a new step of the plan.
    if (!next || out.some(({ step }) => step.to === next.from)) break
    const step: LinePosition | undefined = playLine(now.fen(), [`${next.from}${next.to}`]).positions[0]
    if (!step) break
    out.push({ kind: next.kind, step })
    // After a check the opponent has to answer: the plan cannot just go on.
    now = new Chess(step.fen).isCheck() ? null : read(flipped(step.fen))
  }
  return out
}

const title = (t: Trap, lang: Lang) => (lang === 'es' && t.titleEs ? t.titleEs : t.title)
/** How many half moves before its key move a trap of the opponent is worth a warning. */
const TRAP_NEAR = 3

/** What each layer shows on the player's turn; a layer with nothing to say is left out. */
export function layersFor({ fen, me, lang, traps }: { fen: string; me: Side; lang: Lang; traps: Trap[] }): Partial<Record<LayerId, LayerInfo>> {
  const chess = read(fen)
  if (!chess) return {}
  const t = COACH_TEXT[lang]
  const mine = code(me)
  const name = (square: string) => t.piece(chess.get(square as Square)?.type ?? 'p', square)
  const out: Partial<Record<LayerId, LayerInfo>> = {}

  const inCheck = chess.isCheck()
  const threat = inCheck ? undefined : tactics(flipped(fen), lang)[0]
  const pin = pins(chess, mine)[0]
  if (inCheck) {
    const king = chess.board().flat().find((p) => p?.type === 'k' && p.color === mine)!.square
    out.danger = { text: t.inCheck(name(king)), cue: cue('check', chess.attackers(king, other(mine)).map((a) => [a, king, 'target']), [[king, 'check']]) }
  } else if (threat && threat.kind !== 'fork') {
    out.danger = {
      text: threat.kind === 'mate' ? t.mateThreat(name(threat.from), threat.to) : t.hanging(name(threat.to), name(threat.from)),
      cue: cue('threat', [[threat.from, threat.to, 'target']], [[threat.to, 'target']]),
    }
  } else if (pin) {
    out.danger = { text: t.pinned(name(pin.square), name(pin.by), name(pin.behind)), cue: cue('pin', [[pin.by, pin.behind, 'target']], [[pin.square, 'target']]) }
  } else if (threat) {
    out.danger = { text: t.forkThreat(name(threat.from), threat.to), cue: cue('fork', [[threat.from, threat.to, 'target']], [[threat.to, 'target']]) }
  }

  const chance = tactics(fen, lang)[0]
  const weak = weakPoint(chess, mine)
  if (chance) out.attack = { text: chance.text, cue: cue('chance', [[chance.from, chance.to, 'dubious']], [[chance.to, 'dubious']]) }
  else if (weak) {
    out.attack = {
      text: t.weak(name(weak.square), name(weak.king), weak.square),
      cue: cue('weak', [[weak.by, weak.square, 'dubious'], [weak.king, weak.square, 'defender']], [[weak.square, 'dubious'], [weak.king, 'defender']]),
    }
  }

  const step = trapContinuations(fen, traps.filter((x) => x.side === me))[0]
  const against = trapsAt(fen, traps.filter((x) => x.side !== me)).find(({ trap, ply }) => ply >= 2 * ((trap.trapMove ?? 1) - 1) - TRAP_NEAR)
  if (against) {
    const mv = new Chess(fen).move(against.trap.sans[against.ply])
    out.trap = { text: t.trapAgainst(localSan(mv.san, lang), title(against.trap, lang)), cue: cue('trap', [[mv.from, mv.to, 'bad']], [[mv.to, 'bad']]) }
  } else if (step) {
    out.trap = { text: t.trapMine(localSan(step.san, lang), title(step.traps[0], lang)), cue: cue('trap', [[step.from, step.to, 'pawn']], [[step.to, 'pawn']]) }
  }

  const plan = inCheck ? [] : quietSteps(chess, mine)
  if (plan.length) {
    const steps = plan.map((p) => p.step)
    out.plan = {
      text: t.plan[plan[0].kind](name(steps[0].from), steps[0].to),
      cue: cue('plan', steps.map((s) => [s.from, s.to, 'mention']), steps.map((s) => [s.to, 'mention'])),
      ...(steps.length > 1 ? { steps } : {}),
    }
  }
  return out
}

export interface CoachQuestion {
  /** Tells one question from another, so that it is not repeated on the next turn. */
  key: string
  text: string
  hint: string
  /** Squares that answer it. */
  answers: string[]
  /** The part of the board to look at. */
  zone: string[]
  arrow: Move | null
  right: string
  wrong: string
}

const uciMove = (uci: string): Move => ({ from: uci.slice(0, 2), to: uci.slice(2, 4) })

/**
 * The question for the player's turn, the most urgent first: my mate, the
 * opponent's mate, a piece in danger, a pin, material to win; else which piece
 * to move, once the engine's `good` moves (UCI) are known.
 */
export function coachQuestion({ fen, me, lang, good = [], skip }: { fen: string; me: Side; lang: Lang; good?: string[]; skip?: string }): CoachQuestion | null {
  const chess = read(fen)
  if (!chess) return null
  const t = COACH_TEXT[lang]
  const name = (square: string) => t.piece(chess.get(square as Square)?.type ?? 'p', square)
  const out: CoachQuestion[] = []
  const add = (kind: keyof typeof t.ask, answers: string[], zone: string[], arrow: Move | null, right: string) => {
    const unique = [...new Set(answers)]
    if (unique.length) out.push({ key: `${kind}:${unique.join()}`, text: t.ask[kind].text, hint: t.ask[kind].hint, wrong: t.ask[kind].wrong, answers: unique, zone: [...new Set(zone)], arrow, right })
  }
  const inCheck = chess.isCheck()
  const mine = tactics(fen, lang)
  const theirs = inCheck ? [] : tactics(flipped(fen), lang)
  const mates = mine.filter((x) => x.kind === 'mate')
  if (mates.length) add('mate', mates.map((x) => x.from), mates.flatMap((x) => [x.from, x.to]), mates[0], mates[0].text)
  const threats = theirs.filter((x) => x.kind === 'mate')
  if (threats.length) add('mateThreat', threats.map((x) => x.to), threats.flatMap((x) => [x.from, x.to]), threats[0], t.mateThreat(name(threats[0].from), threats[0].to))
  const hanging = theirs.filter((x) => x.kind === 'capture')
  if (hanging.length) add('hanging', hanging.map((x) => x.to), hanging.flatMap((x) => [x.from, x.to]), hanging[0], t.hanging(name(hanging[0].to), name(hanging[0].from)))
  const pinned = pins(chess, code(me))
  if (pinned.length) add('pin', pinned.map((x) => x.square), pinned[0].line, { from: pinned[0].by, to: pinned[0].behind }, t.pinned(name(pinned[0].square), name(pinned[0].by), name(pinned[0].behind)))
  const wins = mine.filter((x) => x.kind === 'capture')
  if (wins.length) add('win', wins.map((x) => x.to), wins.flatMap((x) => [x.from, x.to]), wins[0], wins[0].text)
  if (good.length) {
    const moves = good.map(uciMove)
    add(inCheck ? 'check' : 'move', moves.map((m) => m.from), moves.flatMap((m) => [m.from, m.to]), moves[0], t.goodPiece)
  }
  // Only a standing feature of the position gets old; danger and mate are asked every time.
  return out.find((q) => q.key !== skip || !/^(pin|win):/.test(q.key)) ?? null
}

/** The opening a move leads into, when the position gets a new name with it. */
export function openingReached(sans: string[], san: string, lang: Lang): string | null {
  if (sans.length > 24) return null
  const now = openingName([...sans, san], lang)
  return now && now !== openingName(sans, lang) ? now : null
}
