// Turns the differences found by scripts/compare-originals.py into suggested
// errata, in the format the app applies (errataFormat.ts). A correction is
// "sure" when the printed move is illegal in the position, or takes the game
// where its own next moves are illegal; it is "to check" when both moves can
// be played, because then the collection may be the one that is wrong. Only
// the sure ones become errata files; nothing is applied to any book.
// Usage (from apps/web):
//   node ../../node_modules/.pnpm/node_modules/vite-node/vite-node.mjs scripts/suggest-errata.ts <report.json> <book-games-dir> <out-dir>
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Chess } from 'chess.js'
import { figurineToAscii, spanishToEnglish } from '@chess-ebook/chess-shared'
import { buildErrataEntry, coreMove, errataPath, validateErrata } from '../src/features/library/errata/errataFormat'

interface Fix { ply: number; printed: string; correct: string; at: number | null }
interface Row {
  book: string; chapter: number; gameIndex: number; label: string; kind: string; white: string | null; black: string | null; names?: string
  original?: { white: string; black: string; date: string; event: string; site: string; source: string }; fixes?: Fix[]
}
interface Game { chapter: number; gameIndex: number; startFen: string | null; heading: string; moves: { san: string; printed?: string }[] }

const [reportFile, booksDir, outDir] = process.argv.slice(2)
if (!outDir) { console.error('Usage: suggest-errata.ts <report.json> <book-games-dir> <out-dir>'); process.exit(1) }
const report = JSON.parse(readFileSync(reportFile, 'utf8')) as Row[]
const books = new Map(readdirSync(booksDir).filter((f) => f.endsWith('.json')).map((f) => {
  const b = JSON.parse(readFileSync(join(booksDir, f), 'utf8')) as { title: string; games: Game[] }
  return [b.title, b.games] as const
}))

/** The printed move as English SAN candidates: English as it is, and read as Spanish. */
const readings = (printed: string) => {
  const ascii = coreMove(figurineToAscii(printed)).replace(/^\d+[.…]+/, '')
  return [...new Set([spanishToEnglish(`1.d4 Cf6 2.${ascii}`).split('2.')[1], ascii])]
}
const plays = (fen: string, sans: string[]) => {
  const chess = new Chess(fen)
  let n = 0
  for (const s of sans) { try { chess.move(s); n++ } catch { break } }
  return n
}

/** Does the text where the line stops try to be this move ("20.B", a scan of "20.f3"), or is it prose or a later move? */
const isMove = (printed: string, ply: number) => {
  const number = /^(\d+)[.…]/.exec(printed)
  if (number) return Number(number[1]) === Math.ceil(ply / 2)
  return /\d|^O-O|^0-0/.test(printed)
}

const list = []
for (const row of report) {
  if (!row.fixes?.length || !row.original) continue
  const game = books.get(row.book)?.find((g) => g.chapter === row.chapter && g.gameIndex === row.gameIndex)
  if (!game) continue
  // The original's moves up to each fix, on the reader's moves elsewhere.
  const line = game.moves.map((m, i) => row.fixes!.find((f) => f.ply === i + 1)?.correct ?? m.san)
  for (const f of row.fixes) {
    const chess = new Chess(game.startFen ?? undefined)
    try { line.slice(0, f.ply - 1).forEach((s) => chess.move(s)) } catch { continue }
    const fen = chess.fen()
    const next = line.slice(f.ply, f.ply + 6)
    const legal = readings(f.printed).filter((s) => plays(fen, [s]) === 1)
    const follows = Math.max(0, ...legal.map((s) => plays(fen, [s, ...next]) - 1))
    const originalFollows = plays(fen, [f.correct, ...next]) - 1
    if (originalFollows < Math.min(2, next.length)) continue
    list.push({
      book: row.book, chapter: row.chapter, gameIndex: row.gameIndex, label: row.label, ply: f.ply,
      move: `${Math.ceil(f.ply / 2)}${f.ply % 2 ? '.' : '...'}`, printed: f.printed, correct: f.correct, fen, original: row.original, names: row.names,
      ...(isMove(f.printed, f.ply) ? {} : { missing: true }),
      grade: !isMove(f.printed, f.ply) ? 'to check' : !legal.length || follows < originalFollows ? 'sure' : 'to check',
      why: !isMove(f.printed, f.ply) ? 'the move is missing where the line stops' : !legal.length ? 'the printed move is illegal here' : follows < originalFollows ? 'after the printed move the next moves of the book are illegal' : 'both moves are legal',
    })
  }
}

let files = 0
const now = new Date()
for (const key of new Set(list.filter((x) => x.grade === 'sure').map((x) => `${x.book}|${x.chapter}|${x.gameIndex}`))) {
  const own = list.filter((x) => x.grade === 'sure' && `${x.book}|${x.chapter}|${x.gameIndex}` === key)
  const { book, chapter, gameIndex, label, original: o } = own[0]
  const game = books.get(book)!.find((g) => g.chapter === chapter && g.gameIndex === gameIndex)!
  if (own.some((x) => x.ply > game.moves.length)) continue // the line stops there: nothing printed to replace yet
  const entry = buildErrataEntry({
    book: { title: book }, chapter, gameIndex, game: { label: label.slice(0, 300) || `${o.white} - ${o.black}`, white: o.white, black: o.black },
    // The print is what differs, whatever the reader made of it.
    original: game.moves.map((m, i) => ({ written: m.printed ?? m.san, san: own.some((x) => x.ply === i + 1) ? `?${m.printed ?? m.san}` : m.san })),
    corrected: game.moves.map((m, i) => {
      const fix = own.find((x) => x.ply === i + 1)
      return fix ? { san: fix.correct, origin: 'online' as const, evidence: `${o.white} - ${o.black}, ${o.event} ${o.date} (${o.source}): ${fix.why}` } : { san: m.san }
    }),
    text: game.heading.slice(0, 500), now, appVersion: 'compare-originals',
  })
  const problems = validateErrata(entry)
  if (problems.length) { console.error(book, chapter, gameIndex, problems.join('; ')); continue }
  const path = join(outDir, 'errata', errataPath(entry))
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(entry, null, 2))
  files++
}
mkdirSync(outDir, { recursive: true })
writeFileSync(join(outDir, 'corrections.json'), JSON.stringify(list, null, 1))
const count = (g: string) => list.filter((x) => x.grade === g).length
console.log(`${list.length} corrections: ${count('sure')} sure, ${count('to check')} to check; ${files} errata files`)
