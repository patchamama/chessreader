// Audits whole EPUB books with the code the reader runs (parseEpub, htmlToProseText,
// recognizeGames): every recognition error with its context, the moves no game
// could place, and the text written after the last move of each game.
// Usage (from apps/web):
//   node ../../node_modules/.pnpm/node_modules/vite-node/vite-node.mjs scripts/audit-books.ts <out.json> <book.epub>
import { readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { JSDOM } from 'jsdom'

const { window } = new JSDOM('', { url: 'http://localhost/' })
Object.assign(globalThis, { window, document: window.document, DOMParser: window.DOMParser, Node: window.Node, localStorage: window.localStorage })
const { parseEpub } = await import('../src/shared/epub/epubBook')
const { chapterGames, gameLabel } = await import('../src/features/errors/bookErrors')
const { describeGames } = await import('../src/features/library/utils/gameMarkers')
const { unanchoredMoves } = await import('@chess-ebook/chess-shared')

const [out, file] = process.argv.slice(2)
if (!out || !file) { console.error('Usage: audit-books.ts <out.json> <book.epub>'); process.exit(1) }

const book = parseEpub(new Uint8Array(readFileSync(file)), { imageUrl: (_b, _t, path) => `epub:${path}` })
const chapters = book.chapters.map((c, i) => {
  const t0 = performance.now()
  const { text, games } = chapterGames(c.html)
  const ms = Math.round(performance.now() - t0)
  const summaries = describeGames(text, games)
  return {
    chapter: i + 1, title: c.title, chars: text.length, ms,
    unplaced: unanchoredMoves(text, games).map((m) => ({ san: m.san, at: m.charStart, context: text.slice(Math.max(0, (m.charStart ?? 0) - 70), (m.charStart ?? 0) + 50) })),
    games: games.map((g, k) => {
      const until = games[k + 1] ? summaries[k + 1].headingStart : text.length
      return {
        label: gameLabel(text, g), title: summaries[k].title, start: g.charStart, end: g.charEnd, plies: g.tree.mainline.length, nodes: g.tree.nodes.size,
        errors: g.tree.errors.map((e) => ({ ...e, context: e.charStart === undefined ? '' : text.slice(Math.max(0, e.charStart - 160), e.charStart + 90) })),
        // What is written after the end marker and before the next game.
        after: text.slice(g.charEnd, Math.max(g.charEnd, until)).slice(0, 1500), afterChars: Math.max(0, until - g.charEnd),
      }
    }),
  }
})
writeFileSync(out, JSON.stringify({ file: basename(file), title: book.title, chapters }))
const games = chapters.flatMap((c) => c.games)
const kinds: Record<string, number> = {}
for (const g of games) for (const e of g.errors) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1
console.log(`${basename(file)}: ${chapters.length} ch, ${games.length} games, ${games.reduce((n, g) => n + g.plies, 0)} plies, ${JSON.stringify(kinds)}, unplaced ${chapters.reduce((n, c) => n + c.unplaced.length, 0)}, slowest ${Math.max(...chapters.map((c) => c.ms))} ms`)
