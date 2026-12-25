// Writes the games of an EPUB as the reader recognises them: heading, main line
// (SAN), and the errors of the main line with the text around them. Input of
// scripts/compare-originals.py, which looks for the original of each game.
// Usage (from apps/web):
//   node ../../node_modules/.pnpm/node_modules/vite-node/vite-node.mjs scripts/book-games.ts <out.json> <book.epub>
import { readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { JSDOM } from 'jsdom'

const { window } = new JSDOM('', { url: 'http://localhost/' })
Object.assign(globalThis, { window, document: window.document, DOMParser: window.DOMParser, Node: window.Node, localStorage: window.localStorage })
const { parseEpub } = await import('../src/shared/epub/epubBook')
const { chapterGames, gameLabel } = await import('../src/features/errors/bookErrors')
const { extractPlayers } = await import('@chess-ebook/chess-shared')

const [out, file] = process.argv.slice(2)
if (!out || !file) { console.error('Usage: book-games.ts <out.json> <book.epub>'); process.exit(1) }

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const book = parseEpub(new Uint8Array(readFileSync(file)), { imageUrl: (_b, _t, path) => `epub:${path}` })
const games = book.chapters.flatMap((c, i) => {
  const { text, games: found } = chapterGames(c.html)
  return found.map((g, k) => {
    const head = text.slice(k > 0 ? found[k - 1].charEnd : 0, g.charEnd)
    return {
      chapter: i + 1, chapterTitle: c.title, gameIndex: k, label: gameLabel(text, g), players: extractPlayers(head),
      heading: text.slice(Math.max(k > 0 ? found[k - 1].charEnd : 0, g.charStart - 200), g.charStart),
      startFen: g.tree.startFen === START ? null : g.tree.startFen,
      moves: g.tree.mainline.map((id) => { const n = g.tree.nodes.get(id)!; return { san: n.san, at: n.charStart, printed: n.charStart === undefined ? undefined : text.slice(n.charStart, n.charEnd), invalid: n.invalid || undefined } }),
      // What is printed after the last main-line move: a misprint stops the line, the game goes on.
      after: ((end) => (end === undefined ? '' : text.slice(end, end + 500)))(g.tree.nodes.get(g.tree.mainline[g.tree.mainline.length - 1])?.charEnd),
      errors: g.tree.errors.map((e) => ({ kind: e.kind, san: e.san, at: e.charStart, context: e.charStart === undefined ? '' : text.slice(Math.max(0, e.charStart - 60), e.charStart + 60) })),
    }
  })
})
writeFileSync(out, JSON.stringify({ file: basename(file), title: book.title, games }))
console.log(`${basename(file)}: ${games.length} games`)
