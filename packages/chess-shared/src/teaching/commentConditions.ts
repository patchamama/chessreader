/**
 * When a comment of the database may be shown in another game that reaches its
 * position. Many are true of the position alone; others judge the move that led
 * to it, lean on the moves before, or tell what followed in their own game.
 */
export interface CommentWhen {
  /** It speaks of the last move: the game must have come by the same one. */
  last?: true
  /** It speaks of how the game got there: these moves (SAN), just before the last one. */
  before?: string[]
  /** It tells what follows: these moves must come, in this order, within NEXT_PLIES. */
  next?: Array<{ by: 'white' | 'black'; san: string }>
  /** It tells what became of its own game and no move can stand for it: never shown in another. */
  own?: true
}

/** The moves around a position in the game being looked at. */
export interface GameLine {
  /** The moves played to reach the position, the last one included; [] when they are not known. */
  before: string[]
  /** The moves after it; absent when nothing is known of them. */
  next?: string[]
  /** Nothing more will be played after `next`. */
  over?: boolean
}

export type Applies = 'yes' | 'no' | 'unknown'

/** How far ahead a move told by a comment is looked for. */
export const NEXT_PLIES = 24

/** A move as an idea: the piece and its square, whatever the origin, the capture or the check. */
export function conceptOf(san: string): string {
  const bare = san.replace(/[+#!?]/g, '').replace(/0/g, 'O')
  if (bare.startsWith('O-O')) return bare
  const m = /^([KQRBN]?)[a-h]?[1-8]?x?([a-h][1-8])(=[QRBN])?$/.exec(bare)
  return m ? `${m[1]}${m[2]}${m[3] ?? ''}` : bare
}

const same = (a: string, b: string) => conceptOf(a) === conceptOf(b)

function lastFits(san: string, line: GameLine): Applies {
  const last = line.before[line.before.length - 1]
  return last === undefined ? 'unknown' : same(last, san) ? 'yes' : 'no'
}

function beforeFits(moves: string[], line: GameLine): Applies {
  const played = line.before.slice(0, -1)
  for (let i = 1; i <= moves.length; i++) {
    const move = played[played.length - i]
    if (move === undefined) return 'unknown'
    if (!same(move, moves[moves.length - i])) return 'no'
  }
  return 'yes'
}

function nextFits(moves: NonNullable<CommentWhen['next']>, toMove: 'white' | 'black', line: GameLine): Applies {
  const other = toMove === 'white' ? 'black' : 'white'
  const next = (line.next ?? []).slice(0, NEXT_PLIES)
  let wanted = 0
  next.forEach((san, i) => {
    const move = moves[wanted]
    if (move && move.by === (i % 2 ? other : toMove) && same(san, move.san)) wanted++
  })
  if (wanted === moves.length) return 'yes'
  return line.over || next.length >= NEXT_PLIES ? 'no' : 'unknown'
}

/**
 * Whether a comment holds in a game at the position it stands on: `of` is the
 * commented move and the side to move after it. 'unknown' when the game is not
 * known far enough to tell.
 */
export function appliesTo(when: CommentWhen | undefined, of: { san: string; toMove: 'white' | 'black' }, line: GameLine): Applies {
  if (when?.own) return 'no'
  const checks: Applies[] = []
  if (when?.last) checks.push(lastFits(of.san, line))
  if (when?.before?.length) checks.push(beforeFits(when.before, line))
  if (when?.next?.length) checks.push(nextFits(when.next, of.toMove, line))
  return checks.includes('no') ? 'no' : checks.includes('unknown') ? 'unknown' : 'yes'
}

/** The conditions as stored (JSON text or its value); undefined when there are none or they cannot be read. */
export function parseCommentWhen(value: unknown): CommentWhen | undefined {
  let v = value
  if (typeof v === 'string') { try { v = JSON.parse(v) } catch { return undefined } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const { last, before, next, own } = v as Record<string, unknown>
  const out: CommentWhen = {}
  if (last === true) out.last = true
  if (own === true) out.own = true
  if (Array.isArray(before) && before.length && before.every((m) => typeof m === 'string')) out.before = before
  if (Array.isArray(next) && next.length && next.every((m) => m && typeof m === 'object' && typeof m.san === 'string' && (m.by === 'white' || m.by === 'black'))) {
    out.next = next.map(({ by, san }) => ({ by, san }))
  }
  return Object.keys(out).length ? out : undefined
}
