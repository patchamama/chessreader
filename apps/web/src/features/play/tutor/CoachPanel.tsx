import type { Lang } from '@chess-ebook/chess-shared'
import { Chess } from 'chess.js'
import type { CueBoard } from '../../library/narration/cueStyles'
import { playLine } from '../../../shared/chess/playLine'
import { localSan } from '../pieceAnalysis'
import { AIDS, usePlayPrefs } from '../playPrefs'
import { CandidateCard } from './CandidateCard'
import { COACH_TEXT } from './coachText'
import { HoverMove } from './HoverMove'
import { TutorText } from './TutorText'
import type { Coach, FollowedTrap } from './useCoach'

type Side = 'white' | 'black'
const START = new Chess().fen()
const PRIMARY = 'rounded-lg bg-[#ffd23d] px-3 py-1.5 text-sm font-semibold text-[#14292c] hover:bg-[#ffc400]'
const SECONDARY = 'rounded-lg border border-white/40 px-3 py-1.5 text-sm font-semibold text-white hover:bg-white/10'

/** The trap being followed: the moves made so far; those to come stay hidden. */
function TrapTrack({ follow, lang, orientation }: { follow: FollowedTrap; lang: Lang; orientation: Side }) {
  const t = COACH_TEXT[lang].ui
  const { trap, ply, state } = follow
  const name = lang === 'es' && trap.titleEs ? trap.titleEs : trap.title
  const { positions } = playLine(START, trap.sans)
  return (
    <div className="mt-3 rounded-lg bg-white/10 p-2.5 text-sm">
      <p className="font-semibold">{state === 'done' ? t.trapDone(name) : state === 'off' ? t.trapOff(name) : t.trapOn(name)}</p>
      {state !== 'off' && ply >= 0 && (
        <ol className="mt-1.5 flex flex-wrap gap-1 text-xs">
          {trap.sans.map((san, i) => (
            <li key={i} className={`rounded px-1.5 py-0.5 ${i < ply ? 'bg-white text-[#113a40]' : 'border border-dashed border-white/50'}`}>
              {i < ply && positions[i] ? <HoverMove position={positions[i]} orientation={orientation}>{localSan(san, lang)}</HoverMove> : '?'}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

/** The Socratic coach: it asks first, helps as much as it is allowed to, and then offers moves (S2–S4). */
export function CoachPanel({ coach, fen, lang, orientation, myTurn, onCue, onPlay }: {
  coach: Coach; fen: string; lang: Lang; orientation: Side; myTurn: boolean
  onCue: (cue: CueBoard | null) => void; onPlay: (from: string, to: string, promotion?: string) => void
}) {
  const { aids, brake, set } = usePlayPrefs()
  const t = COACH_TEXT[lang].ui
  const { question, answer, asking, held, cards, best } = coach
  const said = (text: string) => <TutorText text={text} fen={fen} lang={lang} orientation={orientation} onCue={onCue} />
  const aidButton = (on: boolean) => `rounded-lg px-2.5 py-1 text-xs font-semibold ${on ? 'bg-white text-[#113a40]' : 'border border-white/40 text-white hover:bg-white/10'}`
  return (
    <section aria-label={t.coach} className="rounded-2xl bg-[#113a40] p-4 text-white">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">{t.coach}</h2>
        {myTurn && <span className="text-sm text-white/80">{t.yourTurn}</span>}
      </div>

      <div aria-live="polite" className="mt-2">
        {held ? (
          <div className="rounded-lg bg-white p-3 text-slate-900">
            <p className="font-bold text-[#b3202f]">{t.brakeTitle}</p>
            <p className="mt-1 text-sm">{said(t.brakeText(localSan(held.san, lang), localSan(held.reply, lang)))}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={PRIMARY} onClick={coach.release}>{t.brakeBack}</button>
              <button type="button" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold hover:bg-slate-50"
                onClick={() => { coach.release(); onPlay(held.from, held.to, held.promotion) }}>{t.brakeGo}</button>
            </div>
          </div>
        ) : !myTurn ? <p className="text-sm text-white/90">{t.waiting}</p>
          : question && aids.includes('question') ? (
            <>
              <p className="text-base font-semibold leading-snug">{question.text}</p>
              {answer === 'right' ? <p className="mt-1.5 text-sm text-[#ffe27a]">{said(question.right)}</p>
                : <p className="mt-1.5 text-sm text-white/85">{answer === 'wrong' ? question.wrong : question.hint}</p>}
            </>
          ) : !cards && <p className="text-sm text-white/90">{t.thinking}</p>}
        {myTurn && !held && aids.includes('move') && best && <p className="mt-2 text-sm">{t.theMove} {said(localSan(best.san, lang))}</p>}
      </div>

      {coach.following && <TrapTrack follow={coach.following} lang={lang} orientation={orientation} />}

      <div role="group" aria-label={t.aids} className="mt-3 border-t border-white/20 pt-3">
        <p className="mb-1.5 text-xs text-white/80">{t.aids}</p>
        <div className="flex flex-wrap gap-1.5">
          {AIDS.map((id) => {
            const on = aids.includes(id)
            return <button key={id} type="button" aria-pressed={on} className={aidButton(on)} onClick={() => set({ aids: on ? aids.filter((x) => x !== id) : AIDS.filter((x) => x === id || aids.includes(x)) })}>{t.aid[id]}</button>
          })}
          <button type="button" aria-pressed={coach.allAids} className={aidButton(coach.allAids)} onClick={() => set({ aids: coach.allAids ? ['question'] : [...AIDS] })}>{t.all}</button>
        </div>
        <label className="mt-2 flex items-center gap-1.5 text-xs text-white/90">
          <input type="checkbox" checked={brake} onChange={(e) => { coach.release(); set({ brake: e.target.checked }) }} />{t.brakeOption}
        </label>
      </div>

      {myTurn && !held && (
        <div className="mt-3 border-t border-white/20 pt-3">
          <h3 className="text-sm font-semibold">{t.cards}</h3>
          {asking ? (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-white/85">
              <p>{t.hidden}</p>
              <button type="button" className={SECONDARY} onClick={coach.show}>{t.show}</button>
            </div>
          ) : cards ? (
            <ul className="mt-2 flex flex-col gap-2">
              {cards.map((card) => (
                <CandidateCard key={`${fen}-${card.san}`} card={card} fen={fen} lang={lang} orientation={orientation} onCue={onCue}
                  line={coach.openLine === card.san} onLine={() => coach.toggleLine(card.san)}
                  onPlay={() => { if (card.trap) coach.followTrap(card.trap); onPlay(card.uci.slice(0, 2), card.uci.slice(2, 4), card.uci[4]) }} />
              ))}
            </ul>
          ) : <p className="mt-1 text-sm text-white/85">{t.thinking}</p>}
        </div>
      )}
    </section>
  )
}
