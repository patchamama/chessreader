import { useEffect, useMemo, useState } from 'react'
import type { Lang } from '@chess-ebook/chess-shared'
import { Chess } from 'chess.js'
import { playLine } from '../../../shared/chess/playLine'
import { uciLineToSan } from '../../library/review/reviewEngine'
import { MOVE_KIND_COLORS, type MoveKind } from '../moveJudge'
import { localSan } from '../pieceAnalysis'
import { playAnalyse, type Judged } from '../playStore'
import { COACH_TEXT } from './coachText'
import { HoverMove } from './HoverMove'

const START = new Chess().fen()
/** Winning chances (0–100) a move must lose to be worth a second look. */
const MIN_LOSS = 10

/** After the game: the player's costliest moves (up to three), each with the better one (S9). */
export function KeyMoments({ sans, judgements, me, lang, kinds }: {
  sans: string[]; judgements: Judged[]; me: 'white' | 'black'; lang: Lang; kinds: Record<MoveKind, string>
}) {
  const worst = useMemo(() => judgements
    .filter((j) => (j.ply % 2 === 1) === (me === 'white') && j.loss >= MIN_LOSS)
    .sort((a, b) => b.loss - a.loss).slice(0, 3), [judgements, me])
  const positions = useMemo(() => playLine(START, sans).positions, [sans])
  const [better, setBetter] = useState<Record<number, string>>({})
  useEffect(() => {
    let live = true
    for (const { ply, san } of worst) {
      const before = ply > 1 ? positions[ply - 2]?.fen : START
      if (!before) continue
      void playAnalyse(before, 12, 1).then((lines) => {
        const found = lines[0] && uciLineToSan(before, lines[0].pv, 1)[0]
        if (live && found && found !== san) setBetter((b) => ({ ...b, [ply]: found }))
      }, () => undefined)
    }
    return () => { live = false }
  }, [worst, positions])
  if (!worst.length) return null
  const t = COACH_TEXT[lang].ui
  return (
    <section data-testid="key-moments" aria-label={t.review} className="rounded-2xl bg-[#113a40] p-4 text-white">
      <h2 className="text-lg font-bold">{t.review}</h2>
      <ul className="mt-2 flex flex-col gap-2 text-sm">
        {worst.map(({ ply, san, kind, loss }) => {
          const before = ply > 1 ? positions[ply - 2]?.fen : START
          const instead = better[ply] && before ? playLine(before, [better[ply]]).positions[0] : undefined
          return (
            <li key={ply} className="rounded-xl bg-white p-3 text-slate-800">
              <span className="text-slate-500">{Math.ceil(ply / 2)}{ply % 2 ? '.' : '…'} </span>
              <strong>{positions[ply - 1] ? <HoverMove position={positions[ply - 1]} orientation={me}>{localSan(san, lang)}</HoverMove> : localSan(san, lang)}</strong>
              <span style={{ color: MOVE_KIND_COLORS[kind] }} className="font-semibold"> {kinds[kind]}</span> (−{Math.round(loss)}%)
              {instead && <> {t.better} <strong><HoverMove position={instead} orientation={me}>{localSan(better[ply], lang)}</HoverMove></strong></>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
