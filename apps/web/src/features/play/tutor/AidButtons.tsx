import type { Lang } from '@chess-ebook/chess-shared'
import { AIDS, usePlayPrefs } from '../playPrefs'
import { COACH_TEXT } from './coachText'

const look = (on: boolean) => `rounded-lg px-2.5 py-1 text-xs font-semibold ${on ? 'bg-white text-[#113a40]' : 'border border-white/40 text-white hover:bg-white/10'}`

/** The helps the coach may give on the board: one, several or all four. */
export function AidButtons({ lang }: { lang: Lang }) {
  const { aids, set } = usePlayPrefs()
  const t = COACH_TEXT[lang].ui
  const all = AIDS.every((id) => aids.includes(id))
  return (
    <div role="group" aria-label={t.aids}>
      <p className="mb-1.5 text-xs text-white/80">{t.aids}</p>
      <div className="flex flex-wrap gap-1.5">
        {AIDS.map((id) => {
          const on = aids.includes(id)
          return <button key={id} type="button" aria-pressed={on} className={look(on)} onClick={() => set({ aids: on ? aids.filter((x) => x !== id) : AIDS.filter((x) => x === id || aids.includes(x)) })}>{t.aid[id]}</button>
        })}
        <button type="button" aria-pressed={all} className={look(all)} onClick={() => set({ aids: all ? ['question'] : [...AIDS] })}>{t.all}</button>
      </div>
    </div>
  )
}
