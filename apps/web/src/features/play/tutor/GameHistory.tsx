import type { Lang } from '@chess-ebook/chess-shared'
import { Chess } from 'chess.js'
import { playLine } from '../../../shared/chess/playLine'
import { MOVE_KIND_COLORS, type MoveKind } from '../moveJudge'
import { localSan } from '../pieceAnalysis'
import { COACH_TEXT } from './coachText'
import { HoverMove } from './HoverMove'

const START = new Chess().fen()

/** The moves played, coloured by how good they were: one running line, or a row for each move number (S7). */
export function GameHistory({ sans, kinds, lang, orientation, rows, onRows }: {
  sans: string[]; kinds: Map<number, MoveKind>; lang: Lang; orientation: 'white' | 'black'; rows: boolean; onRows: (rows: boolean) => void
}) {
  if (!sans.length) return null
  const t = COACH_TEXT[lang].ui
  const { positions } = playLine(START, sans)
  const move = (i: number) => {
    const san = sans[i]
    if (!san) return null
    const kind = kinds.get(i + 1)
    const style = kind ? { color: MOVE_KIND_COLORS[kind] } : undefined
    const label = localSan(san, lang)
    return positions[i]
      ? <HoverMove position={positions[i]} orientation={orientation} style={style} className="font-semibold">{label}</HoverMove>
      : <span style={style}>{label}</span>
  }
  const pairs = Array.from({ length: Math.ceil(sans.length / 2) }, (_, i) => i)
  const tab = (on: boolean) => `px-2.5 py-1 text-xs font-semibold ${on ? 'bg-[#113a40] text-white' : 'bg-white text-slate-700 hover:bg-slate-100'}`
  return (
    <section data-testid="game-history" aria-label={t.history} className="mt-3 rounded-xl border border-[#d2dedb] bg-white p-3 text-sm text-slate-800">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t.history}</h2>
        <div role="group" aria-label={t.history} className="flex overflow-hidden rounded-lg border border-[#d2dedb]">
          <button type="button" aria-pressed={!rows} className={tab(!rows)} onClick={() => onRows(false)}>{t.inline}</button>
          <button type="button" aria-pressed={rows} className={tab(rows)} onClick={() => onRows(true)}>{t.rows}</button>
        </div>
      </div>
      {rows ? (
        <ol className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
          {pairs.map((i) => (
            <li key={i} className="grid grid-cols-[2.5rem_6rem_6rem] py-1">
              <span className="text-slate-500">{i + 1}.</span><span>{move(2 * i)}</span><span>{move(2 * i + 1)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="leading-7">
          {pairs.map((i) => <span key={i}><span className="text-slate-500">{i + 1}. </span>{move(2 * i)} {move(2 * i + 1)} </span>)}
        </p>
      )}
    </section>
  )
}
