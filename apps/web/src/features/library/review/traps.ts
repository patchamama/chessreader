import { Chess } from 'chess.js'
import { temptingMoves, winPercent, type PlyInput, type Score } from '@chess-ebook/chess-shared'
import { verdictWords, type MomentFacts } from './momentFacts'
import { uciLineToSan, type AnalysePosition } from './reviewEngine'

/** Winning chances (0–100) a natural move must give away to be a trap. */
const TRAP_LOSS = 15

/**
 * The natural move that fails in the position before `ply`: it takes something
 * and looks good, but the engine refutes it. Undefined when there is none, or
 * when it is the move played (that one is told as an error).
 */
export async function findTrap(ply: PlyInput, analyse: AnalysePosition, depth: number, linePlies: number): Promise<MomentFacts['trap']> {
  const white = ply.color === 'white'
  const known = [ply.san, ply.best?.san].flatMap((san) => {
    try { return san ? [new Chess(ply.fenBefore).move(san.replace(/[!?]+$/, '')).lan] : [] } catch { return [] }
  })
  const best = winPercent(ply.before)
  for (const lan of temptingMoves(ply.fenBefore, known)) {
    const chess = new Chess(ply.fenBefore)
    const { san } = chess.move({ from: lan.slice(0, 2), to: lan.slice(2, 4), promotion: lan[4] })
    if (chess.isGameOver()) continue
    const [reply] = await analyse(chess.fen(), depth, 1)
    if (!reply?.pv.length) continue
    // The engine speaks for the side that answers; the facts for White.
    const flip = white ? -1 : 1
    const after: Score = reply.mate !== undefined ? { mate: flip * reply.mate } : { cp: flip * (reply.scoreCp ?? 0) }
    const loss = (white ? 1 : -1) * (best - winPercent(after))
    if (loss >= TRAP_LOSS) return { san, line: uciLineToSan(chess.fen(), reply.pv, Math.max(1, linePlies - 1)), verdict: verdictWords(after) }
  }
  return undefined
}
