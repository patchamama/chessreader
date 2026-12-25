// Audits the import of annotated PGN (Lichess studies): the chapters the reader
// shows are recognised again and compared, position by position, with the tree
// the PGN itself describes. A PGN is legal by construction, so every difference
// is an error of ours.
// Usage (from apps/web):
//   node ../../node_modules/.pnpm/node_modules/vite-node/vite-node.mjs scripts/audit-pgn.ts <out.json> <study.pgn>…
import { readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { JSDOM } from 'jsdom'
import { Chess } from 'chess.js'

const { window } = new JSDOM('', { url: 'http://localhost/' })
Object.assign(globalThis, { window, document: window.document, DOMParser: window.DOMParser, Node: window.Node, localStorage: window.localStorage })
const { pgnToChapters } = await import('../src/features/gamesearch/pgnChapters')
const { chapterGames } = await import('../src/features/errors/bookErrors')

const [out, ...files] = process.argv.slice(2)
if (!out || !files.length) { console.error('Usage: audit-pgn.ts <out.json> <study.pgn>…'); process.exit(1) }

const key = (fen: string) => fen.split(' ').slice(0, 3).join(' ')

/** Main line and every position of a movetext, read strictly. */
function truth(movetext: string, fen?: string) {
  const tokens = movetext.match(/\{[^}]*\}|;[^\n]*|\(|\)|\$\d+|[^\s(){}]+/g) ?? []
  const main: string[] = []
  const all: { key: string; san: string }[] = []
  let line: string[] = []
  const stack: string[][] = []
  let chess = new Chess(fen)
  const replay = (sans: string[]) => { chess = new Chess(fen); sans.forEach((s) => chess.move(s)) }
  for (const t of tokens) {
    if (t.startsWith('{') || t.startsWith(';') || t.startsWith('$')) continue
    if (t === '(') { stack.push(line); line = line.slice(0, -1); replay(line); continue }
    if (t === ')') { line = stack.pop()!; replay(line); continue }
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)) continue
    const san = t.replace(/^\d+\.+/, '').replace(/[!?]+$/, '')
    if (!san) continue
    chess.move(san)
    line = [...line, san]
    all.push({ key: key(chess.fen()), san })
    if (!stack.length) main.push(key(chess.fen()))
  }
  return { main, all }
}

const report = []
for (const file of files) {
  const games = readFileSync(file, 'utf8').replace(/\r/g, '').split(/\n\n(?=\[)/).filter((g) => /^\[Event /.test(g.trim()))
  for (const pgn of games) {
    const { chapters } = pgnToChapters(pgn, { fromPosition: true })
    const fen = /\[FEN "([^"]+)"\]/.exec(pgn)?.[1]
    let expected
    try { expected = truth(pgn.slice(pgn.indexOf('\n\n') + 2), fen) } catch (e) { report.push({ file: basename(file), title: '', unreadable: String(e) }); continue }
    if (!chapters.length || !expected.main.length) continue
    const { text, games: found } = chapterGames(chapters[0].html)
    const seen = new Set(found.flatMap((g) => [...g.tree.nodes.values()].map((n) => key(n.fen))))
    const main = found[0]?.tree.mainline.map((id) => key(found[0].tree.nodes.get(id)!.fen)) ?? []
    let same = 0
    while (same < expected.main.length && main[same] === expected.main[same]) same++
    report.push({
      file: basename(file), title: chapters[0].title, fromPosition: !!fen, games: found.length,
      main: expected.main.length, mainRight: same, mainFound: main.length, positions: expected.all.length,
      missing: expected.all.filter((p) => !seen.has(p.key)).map((p) => p.san),
      errors: found.flatMap((g) => g.tree.errors.map((e) => ({ kind: e.kind, message: e.message, context: e.charStart === undefined ? '' : text.slice(Math.max(0, e.charStart - 110), e.charStart + 60) }))),
    })
  }
}
writeFileSync(out, JSON.stringify(report))
const ok = report.filter((r) => 'main' in r) as Exclude<(typeof report)[number], { unreadable: string }>[]
const sum = (f: (r: (typeof ok)[number]) => number) => ok.reduce((n, r) => n + f(r), 0)
console.log(`${ok.length} games, ${ok.filter((r) => r.mainRight === r.main && r.mainFound === r.main).length} main lines exact, ${sum((r) => r.positions)} positions, ${sum((r) => r.missing.length)} missing, ${sum((r) => r.errors.length)} errors, ${ok.filter((r) => r.games > 1).length} split, ${report.length - ok.length} unreadable`)
