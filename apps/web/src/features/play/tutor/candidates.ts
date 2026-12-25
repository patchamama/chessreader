import { Chess } from 'chess.js'
import { explainMove, moveMotifs, positionHash, winPercent, type Lang, type MotifKind } from '@chess-ebook/chess-shared'
import { uciLineToSan, type AnalysePosition } from '../../library/review/reviewEngine'
import { trapContinuations, type Trap } from '../../training/traps'
import { analyseSans, scoreOf } from '../pieceAnalysis'
import { openingReached } from './coachPosition'
import { COACH_TEXT } from './coachText'

export type CandidateKind = 'trap' | 'classic' | 'active' | 'solid'

/** A move worth considering, as a card: what it is for, what it risks, how it goes on. */
export interface Candidate {
  kind: CandidateKind
  san: string
  uci: string
  /** Centipawns for the player (a mate is a very large number). */
  cp: number
  mate?: number
  best: boolean
  idea: string
  risk: string
  /** The move and what may follow, in SAN. */
  line: string[]
  trap?: Trap
}

export const CANDIDATE_DEPTH = 12
const COUNT = 4
/** Winning chances (0–100) a card may cost against the best move. */
const MAX_LOSS = 12
const ACTIVE = new Set<MotifKind>(['threat', 'fork', 'check', 'capture', 'attack-undefended', 'pin', 'skewer', 'discovered-attack', 'joint-attack', 'mate-threat', 'wins-material', 'mate'])
const win = (cp: number) => winPercent({ cp })

/** Up to four moves of different character: a trap that can still be set, a known opening, an active and a solid one. */
export async function findCandidates({ analyse, fen, sans, me, lang, traps }: {
  analyse: AnalysePosition; fen: string; sans: string[]; me: 'white' | 'black'; lang: Lang; traps: Trap[]
}): Promise<Candidate[]> {
  const t = COACH_TEXT[lang]
  const lines = (await analyse(fen, CANDIDATE_DEPTH, COUNT))
    .map((l) => ({ ...scoreOf(l), uci: l.pv[0], line: uciLineToSan(fen, l.pv, 6) }))
    .filter((l) => l.line.length > 0)
    .sort((a, b) => b.cp - a.cp)
  if (!lines.length) return []
  const top = lines[0].cp

  const risk = (cp: number, best: boolean, trap: boolean) => {
    const pawns = Math.max(0, top - cp) / 100
    if (best) return t.risk.best
    if (pawns < 0.15) return t.risk.close
    return (trap ? t.risk.trap : t.risk.cost)(pawns.toFixed(1))
  }
  const out: Candidate[] = []

  const step = trapContinuations(fen, traps.filter((x) => x.side === me))[0]
  if (step) {
    const known = lines.find((l) => l.line[0] === step.san)
    const scored = known ?? (await analyseSans(analyse, fen, [step.san]))[step.san]
    if (scored && win(top) - win(scored.cp) <= MAX_LOSS) {
      const trap = step.traps[0]
      const after = new Chess(fen)
      after.move(step.san)
      const ply = trap.keys.indexOf(positionHash(after.fen()))
      const intro = lang === 'es' && trap.introEs ? trap.introEs : trap.intro
      const best = known === lines[0]
      out.push({
        kind: 'trap', san: step.san, uci: `${step.from}${step.to}`, cp: scored.cp, ...(scored.mate !== undefined ? { mate: scored.mate } : {}), best, trap,
        idea: [t.idea.trap(lang === 'es' && trap.titleEs ? trap.titleEs : trap.title), intro].filter(Boolean).join(' '),
        risk: risk(scored.cp, best, true), line: [step.san, ...trap.sans.slice(ply)],
      })
    }
  }

  for (const l of lines) {
    if (out.length >= COUNT) break
    const san = l.line[0]
    if (out.some((c) => c.san === san) || win(top) - win(l.cp) > MAX_LOSS) continue
    const opening = openingReached(sans, san, lang)
    const active = moveMotifs(fen, san).some((m) => ACTIVE.has(m.kind))
    const kind: CandidateKind = opening && !out.some((c) => c.kind === 'classic') ? 'classic' : active ? 'active' : 'solid'
    const why = explainMove(fen, san, lang).slice(0, 2).join(' ')
    const best = l === lines[0]
    out.push({
      kind, san, uci: l.uci, cp: l.cp, ...(l.mate !== undefined ? { mate: l.mate } : {}), best, line: l.line, risk: risk(l.cp, best, false),
      idea: kind === 'classic' ? t.idea.opening(opening!) : san.startsWith('O-O') ? t.idea.castle : why || t.idea[active ? 'active' : 'solid'],
    })
  }
  return out
}
