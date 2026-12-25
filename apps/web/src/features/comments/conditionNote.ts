import type { AppLanguage } from '../../shared/settings/settingsStore'
import type { HumanComment } from '../library/commentdb/commentLookup'

const FIGURES: Record<string, string> = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' }
const moves = (sans: string[]) => sans.map((san) => san.replace(/^[KQRBN]/, (p) => FIGURES[p])).join(' ')

const T: Record<AppLanguage, { after: (m: string) => string; next: (m: string) => string; own: string }> = {
  en: { after: (m) => `after ${m}`, next: (m) => `if ${m} follows`, own: 'about its own game' },
  es: { after: (m) => `tras ${m}`, next: (m) => `si después sigue ${m}`, own: 'sobre su propia partida' },
  de: { after: (m) => `nach ${m}`, next: (m) => `wenn danach ${m} folgt`, own: 'über ihre eigene Partie' },
}

/** In which games a comment holds, in a few words (moves as figurines); empty when it is true of the position alone. */
export function conditionNote(c: Pick<HumanComment, 'san' | 'when'>, lang: AppLanguage): string {
  if (!c.when) return ''
  const t = T[lang] ?? T.en
  const { last, before, next, own } = c.when
  const led = [...(before ?? []), ...(last || before ? [c.san] : [])]
  return [led.length ? t.after(moves(led)) : '', next ? t.next(moves(next.map((m) => m.san))) : '', own ? t.own : ''].filter(Boolean).join(', ')
}
