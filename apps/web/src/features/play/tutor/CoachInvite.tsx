import type { Lang } from '@chess-ebook/chess-shared'
import { AidButtons } from './AidButtons'
import { PRIMARY } from './coachStyles'
import { COACH_TEXT } from './coachText'

/** The coach while it is not at work: before a game it says what it does, in one without it, how to bring it back. */
export function CoachInvite({ lang, playing, disabled, onStart }: { lang: Lang; playing: boolean; disabled?: boolean; onStart: () => void }) {
  const t = COACH_TEXT[lang].ui
  return (
    <section aria-label={t.coach} className="rounded-2xl bg-[#113a40] p-4 text-white">
      <h2 className="text-lg font-bold">{t.coach}</h2>
      <p className="mb-3 mt-1 text-sm text-white/90">{playing ? t.off : t.invite}</p>
      {!playing && <AidButtons lang={lang} />}
      <button type="button" className={`mt-3 disabled:opacity-50 ${PRIMARY}`} disabled={disabled} onClick={onStart}>{playing ? t.turnOn : t.inviteStart}</button>
    </section>
  )
}
