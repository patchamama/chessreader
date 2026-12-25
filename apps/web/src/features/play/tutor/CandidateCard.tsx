import type { Lang } from '@chess-ebook/chess-shared'
import { LinePlayer } from '../../../shared/chess/LinePlayer'
import { playLine } from '../../../shared/chess/playLine'
import type { CueBoard } from '../../library/narration/cueStyles'
import { formatScore, localSan } from '../pieceAnalysis'
import type { Candidate, CandidateKind } from './candidates'
import { COACH_TEXT } from './coachText'
import { HoverMove } from './HoverMove'
import { TutorText } from './TutorText'

const KIND_STYLE: Record<CandidateKind, string> = {
  trap: 'bg-[#6d34d6]', classic: 'bg-[#0d6b63]', active: 'bg-[#a34f00]', solid: 'bg-[#0f62b8]',
}

/** A move to consider: what it is for, what it risks, how it goes on (S2). */
export function CandidateCard({ card, fen, lang, orientation, onCue, onPlay, line, onLine }: {
  card: Candidate; fen: string; lang: Lang; orientation: 'white' | 'black'; onCue: (cue: CueBoard | null) => void; onPlay: () => void
  /** The line is open (its moves are drawn on the board). */
  line: boolean; onLine: () => void
}) {
  const t = COACH_TEXT[lang]
  const san = localSan(card.san, lang)
  const position = playLine(fen, [card.san]).positions[0]
  return (
    <li data-testid="candidate" data-san={card.san} className="rounded-xl bg-white p-3 text-sm text-slate-800">
      <div className="flex items-center gap-2">
        <strong className="text-lg leading-none">{position ? <HoverMove position={position} orientation={orientation}>{san}</HoverMove> : san}</strong>
        <span className={`rounded-md px-1.5 py-0.5 text-xs font-semibold text-white ${KIND_STYLE[card.kind]}`}>{t.kinds[card.kind]}</span>
        <span className="ml-auto font-semibold tabular-nums text-slate-600">{formatScore(card, lang)}</span>
      </div>
      <p className="mt-1.5"><TutorText text={card.idea} fen={fen} lang={lang} orientation={orientation} onCue={onCue} /></p>
      <p className="mt-1 text-xs text-slate-600">{card.risk}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={onPlay} className="rounded-lg bg-[#ffd23d] px-3 py-1 font-semibold text-[#14292c] hover:bg-[#ffc400]">
          {card.trap ? t.ui.follow : t.ui.play(san)}
        </button>
        {card.line.length > 1 && (
          <button type="button" aria-expanded={line} onClick={onLine} className="rounded-lg border border-[#d2dedb] px-3 py-1 font-semibold text-[#113a40] hover:bg-slate-50">
            {line ? t.ui.hideLine : t.ui.line}
          </button>
        )}
      </div>
      {line && <LinePlayer fen={fen} moves={card.line} orientation={orientation} className="mt-2" />}
    </li>
  )
}
