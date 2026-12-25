import type { PlyInput } from '@chess-ebook/chess-shared'

/** Fewer master games than this say nothing about a move. */
const MIN_GAMES = 20
const cache = new Map<string, Promise<string | undefined>>()

interface Explorer {
  white: number; draws: number; black: number
  moves: { san: string; white: number; draws: number; black: number }[]
  opening?: { name: string } | null
}

/**
 * What masters play in the position before the move at `index`, as one
 * sentence of facts for the commentary, from the Lichess masters database.
 * Undefined when the position is rare or the database does not answer: the
 * commentary goes on without it. Lichess sometimes asks for a token (401).
 */
export function openingPractice(token?: string): (plies: PlyInput[], index: number) => Promise<string | undefined> {
  let closed = false
  return (plies, index) => {
    const { fenBefore, san, color } = plies[index]
    if (closed) return Promise.resolve(undefined)
    const key = `${fenBefore}|${san}`
    const known = cache.get(key)
    if (known) return known
    const asked = (async () => {
      const res = await fetch(`https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fenBefore)}&moves=5&topGames=0`,
        token ? { headers: { Authorization: `Bearer ${token}` } } : undefined)
      // Refused or too many questions: leave the server alone for the rest of the game.
      if (!res.ok) { closed = true; return undefined }
      return practiceText(await res.json() as Explorer, san, color)
    })().catch(() => { closed = true; return undefined })
    cache.set(key, asked)
    void asked.then((text) => { if (text === undefined) cache.delete(key) })
    return asked
  }
}

/** "Master games from here: 1,204. Most played: Nf3 (48%), … The move played, a4, is their second choice…" */
export function practiceText(data: Explorer, san: string, color: 'white' | 'black'): string | undefined {
  const total = data.white + data.draws + data.black
  if (total < MIN_GAMES) return undefined
  const games = (m: Explorer['moves'][number]) => m.white + m.draws + m.black
  const share = (n: number) => `${Math.round((100 * n) / total)}%`
  const plain = (s: string) => s.replace(/[+#!?]+$/, '')
  const rank = data.moves.findIndex((m) => plain(m.san) === plain(san))
  const top = data.moves.slice(0, 3).map((m) => `${m.san} (${share(games(m))})`).join(', ')
  const own = rank >= 0 ? data.moves[rank] : undefined
  const won = own ? Math.round((100 * ((color === 'white' ? own.white : own.black) + own.draws / 2)) / games(own)) : 0
  return [
    data.opening?.name ? `${data.opening.name}.` : '',
    `${total} master games reached this position; most played: ${top}.`,
    own ? `The move played, ${plain(san)}, is number ${rank + 1} by frequency (${share(games(own))}) and scores ${won}% for ${color === 'white' ? 'White' : 'Black'}.`
      : `The move played, ${plain(san)}, is rare among masters.`,
  ].filter(Boolean).join(' ')
}
