import { Chess } from 'chess.js'
import { conceptOf, numberLine, winPercent, type PlyInput, type Score } from '@chess-ebook/chess-shared'
import { verdictWords } from './momentFacts'
import { uciLineToSan, type AnalysePosition } from './reviewEngine'

/** A line from a position, in SAN. */
export interface Line { fen: string; moves: string[] }

/** How the game came to the move, what was coming when it was played, and what became of it. */
export interface Foresight {
  /** Sentences for the model. */
  facts: string[]
  /** The lines those sentences speak of, to look up what a remark says of them. */
  lines: Line[]
}

/** Plies of the game told after the move. */
const GAME_PLIES = 8
/** How far ahead a move of the plan is looked for in the game. */
const PLAN_PLIES = 16
/** Winning chances (0–100) a second move in a row must add to be a threat. */
const THREAT_GAIN = 15
/** Plies before the move told as the way to it. */
const PAST_PLIES = 6
/** Winning chances a reply must give away to be told as a missed one. */
const REPLY_LOSS = 8

const bare = (san: string) => san.replace(/[+#!?]+$/, '')
const other = (color: 'white' | 'black') => (color === 'white' ? 'black' : 'white')
const name = (color: 'white' | 'black') => (color === 'white' ? 'White' : 'Black')

/** What the mover would do with another move: the threat, found by letting the opponent pass. */
async function threatAfter(ply: PlyInput, analyse: AnalysePosition, depth: number, max: number): Promise<Line | undefined> {
  const [board, turn, castling] = ply.fenAfter.split(' ')
  const fen = `${board} ${turn === 'w' ? 'b' : 'w'} ${castling} - 0 ${ply.moveNumber}`
  try {
    const now = new Chess(ply.fenAfter)
    if (now.inCheck() || now.isGameOver() || new Chess(fen).isGameOver()) return undefined
  } catch { return undefined }
  const [line] = await analyse(fen, depth, 1)
  if (!line?.pv.length) return undefined
  const flip = ply.color === 'white' ? 1 : -1
  const score: Score = line.mate !== undefined ? { mate: flip * line.mate } : { cp: flip * (line.scoreCp ?? 0) }
  const gain = flip * (winPercent(score) - winPercent(ply.after))
  const moves = uciLineToSan(fen, line.pv, max)
  return gain >= THREAT_GAIN && moves.length ? { fen, moves } : undefined
}

/** Moves of the mover's own plan (the engine's line after the move) that the game really brought later. */
function carriedOut(plies: PlyInput[], index: number): string[] {
  const { color, best, san } = plies[index]
  const answer = plies[index + 1]?.best?.line ?? []
  const own = best && bare(best.san) === bare(san) ? best.line.slice(1) : answer
  const plan = own.filter((_, i) => i % 2 === 1).map(conceptOf)
  return plies.slice(index + 1, index + 1 + PLAN_PLIES)
    .filter((p) => p.color === color && plan.includes(conceptOf(p.san)))
    .slice(0, 2).map((p) => numberLine([p.san], p.moveNumber, p.color))
}

/** What the move means for the result, read off the evaluations of the whole game: only the last chance and a win let slip. */
function turningPoint(plies: PlyInput[], index: number): string | undefined {
  const { color, before, after } = plies[index]
  const chances = (score: Score) => (color === 'white' ? winPercent(score) : 100 - winPercent(score))
  const later = Math.max(...plies.slice(index).map((p) => chances(p.after)))
  if (chances(before) >= 40 && later < 30) return `This is the move that decides the game: ${name(color)} was still in it, and never recovers.`
  if (chances(before) >= 75 && chances(after) < 60) return `${name(color)} had a winning position before this move and lets it slip.`
  return undefined
}

/**
 * What surrounds the move at `index`: how the game came to it, whether it decides the result, the threat it makes, the best answer
 * and whether it was given, how the game went on, and which moves of the plan
 * were carried out. The lines are the engine's; what came true is the game's.
 */
export async function foresight(plies: PlyInput[], index: number, linePlies: number, analyse?: AnalysePosition, depth = 14): Promise<Foresight> {
  const ply = plies[index]
  const next = plies[index + 1]
  const facts: string[] = []
  const lines: Line[] = []
  const past = plies.slice(Math.max(0, index - PAST_PLIES), index)
  if (past.length) {
    lines.push({ fen: past[0].fenBefore, moves: past.map((p) => p.san) })
    facts.push(`The moves that led here: ${numberLine(past.map((p) => p.san), past[0].moveNumber, past[0].color)}.`)
  }
  const turn = turningPoint(plies, index)
  if (turn) facts.push(turn)
  const threat = analyse ? await threatAfter(ply, analyse, depth, Math.min(3, linePlies)).catch(() => undefined) : undefined
  if (threat) {
    lines.push(threat)
    facts.push(`Threat: if ${name(other(ply.color))} did nothing, ${name(ply.color)} would play ${numberLine(threat.moves, ply.moveNumber + 1, ply.color)}.`)
  }
  if (next?.best) {
    const line = next.best.line.slice(0, linePlies)
    const text = numberLine(line, next.moveNumber, next.color)
    const loss = (next.color === 'white' ? 1 : -1) * (winPercent(next.before) - winPercent(next.after))
    lines.push({ fen: ply.fenAfter, moves: line })
    if (bare(next.best.san) === bare(next.san)) facts.push(`The best answer, ${text}, was found.`)
    else if (loss >= REPLY_LOSS) facts.push(`The best answer was ${text}; ${name(next.color)} played ${next.san} instead and missed it: after that ${verdictWords(next.after)}.`)
    else facts.push(`The engine's answer is ${text}; ${next.san}, as played, is as good.`)
  }
  const game = plies.slice(index + 1, index + 1 + GAME_PLIES)
  if (game.length) {
    lines.push({ fen: ply.fenAfter, moves: game.map((p) => p.san) })
    facts.push(`How the game went on: ${numberLine(game.map((p) => p.san), game[0].moveNumber, game[0].color)}; then ${verdictWords(game[game.length - 1].after)}.`)
  }
  const done = carriedOut(plies, index)
  if (done.length) facts.push(`Of the plan behind the move, the game later brought ${done.join(' and ')}.`)
  return { facts, lines }
}
