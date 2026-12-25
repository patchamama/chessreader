// Says in which other games each comment of a commentary database is true, and
// stores it in position_comments.applies (see src/teaching/commentConditions.ts):
//   last    it speaks of the last move, so the game must have come by the same one
//   before  it leans on the moves before that one
//   next    it tells what follows, so those moves must be played
//   own     it tells the fate of its own game and no move stands for it
// A comment that is true of the position alone gets '{}'.
//
// Usage (build the package first: npm run build):
//   node scripts/comment-conditions.mjs <comments.sqlite> --model <name> [--base-url …] [--key …]
//     [--reasoning none] [--concurrency 6] [--limit <comments>]
//   node scripts/comment-conditions.mjs <comments.sqlite> --check
// LLM_BASE_URL, LLM_MODEL and LLM_API_KEY stand in for the flags.
//
// The model reads the comment next to how its own game really went on. What it
// answers is then checked on that game: a move that was not played is no
// condition. Resumable: a comment with a value is skipped. Work on a copy.
//
// --check  verifies that every stored condition holds in the comment's own game; exits 1 when one does not.
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { complete, parseAiJson } from './translate-comments.mjs'

const { appliesTo, conceptOf, parseCommentWhen, NEXT_PLIES } = await import('../dist/index.js')
const { Chess } = createRequire(import.meta.url)('chess.js')
/** How many moves before the last one a comment on the way there asks for. */
const BEFORE = 3
/** Comments in one question. */
const BATCH = 5

const FIGURES = { '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', '♙': '', '♚': 'K', '♛': 'Q', '♜': 'R', '♝': 'B', '♞': 'N', '♟': '' }
const bare = (san) => san.replace(/[+#!?=]/g, '')

/** Every line of a PGN as its moves from the start, the main line first; a variation carries the moves before it. */
export function pgnLines(pgn) {
  const text = pgn.replace(/^\s*\[\w+ "[^"]*"\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\$\d+/g, ' ')
    .replace(/([()])/g, ' $1 ').replace(/\d+\.(?:\.\.)?/g, ' ')
  const lines = [[]]
  const open = []
  let line = lines[0]
  for (const word of text.split(/\s+/)) {
    if (!word || /^(?:1-0|0-1|1\/2-1\/2|½-½|\*|…|\.+)$/.test(word)) continue
    if (word === '(') { open.push(line); line = line.slice(0, -1); lines.push(line) }
    else if (word === ')') line = open.pop() ?? line
    else line.push(word.replace(/[!?]+$/, '').replace(/[♔-♟]/g, (f) => FIGURES[f]))
  }
  return lines
}

/** The moves around a comment in its own game: { before (the last one included), next }; both empty when its line is not in the PGN. */
export function movesAround(comment, lines) {
  let best = { before: [], next: [], score: -1 }
  const seen = new Set()
  for (const line of lines) {
    if (best.score >= 1) break
    if (comment.ply > 0 && bare(line[comment.ply - 1] ?? '') !== bare(comment.san)) continue
    const rest = line.slice(comment.ply, comment.ply + NEXT_PLIES)
    const id = rest.join(' ')
    if (seen.has(id)) continue
    seen.add(id)
    const game = new Chess(`${comment.position} 0 1`)
    const next = []
    for (const san of rest) { try { next.push(game.move(san).san) } catch { break } }
    const score = rest.length ? next.length / rest.length : 0.5
    if (score > best.score) best = { before: line.slice(Math.max(0, comment.ply - 1 - BEFORE), comment.ply), next, score }
  }
  return { before: best.before, next: best.next }
}

const toMove = (c) => (c.position.split(' ')[1] === 'w' ? 'white' : 'black')

/** Whether the text writes a move with the number and side of the commented one: then it speaks of that move or of what could replace it. */
export function namesLastMove(c) {
  const white = toMove(c) === 'black'
  return [...c.text.matchAll(/(?<![\p{L}\d.])(\d+)\s*(\.{3}|…|\.)?\s*(?=[♔♕♖♗♘KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]|O-O)/gu)]
    .some((m) => Number(m[1]) === c.moveNumber && (m[2] === '...' || m[2] === '…') !== white)
}

const numbered = (moves, ply) => moves.map((san, i) => `${Math.floor((ply + i) / 2) + 1}${(ply + i) % 2 ? '...' : '.'}${san}`).join(' ')
/** A comment with the moves around it, as the model reads it. */
export function commentCard(c) {
  const ply = (c.moveNumber - 1) * 2 + (toMove(c) === 'black' ? 0 : 1) // of the last move, from 0
  return [
    `Position (FEN): ${c.position}`,
    `Moves before: ${numbered(c.before.slice(0, -1), ply - c.before.length + 1) || '(unknown)'}`,
    `Last move: ${numbered([c.san], ply)}`,
    `Real continuation of its game: ${numbered(c.next.slice(0, 16), ply + 1) || '(the game ends or is unknown)'}`,
    `Comment: ${c.text}`,
  ].join('\n')
}

const MANY = 'You get several comments, numbered; judge each on its own. JSON only: {"answers": [...]}, one answer for every comment, in order.'

export const ABOUT_SYSTEM = [
  'You file chess comments of books so that each can be shown again in OTHER games that reach the same position. A comment stands on a position; the last move led to it. Answer only from what the comment itself says:',
  '"last": is the comment about the last move? True when it judges it ("a mistake", "the most principled", "a typical way", "is possible"), says what it does, wants, prevents, prepares, starts or allows, calls it "this" or by its number, or names what should have been played instead. The move is often not named: "A clever retreat", "Aims to trade the knight", "Forces the rook to e8" speak of it. False only when every word is about the position itself (who stands better, a weakness, a threat on the board, what may be played now) and would read the same whatever the last move was. When in doubt, true.',
  '"earlier": does it lean on moves or events before the last move (a manoeuvre just completed, a plan begun some moves ago, "again", "returns to", "the previous move", a piece given up earlier)? The last move alone does not count.',
  MANY,
  'Each answer: {"n": <number>, "last": true|false, "earlier": true|false}',
].join('\n')

export const LATER_SYSTEM = [
  'You check chess comments of books that will be shown again in OTHER games reaching the same position. In its own game the author knew how play went on, and sometimes tells it. In another game that would be false. Find in each comment the words that TELL what is played or happens after the position, compared with the real continuation given:',
  '- an event told as done or under way: "now White gives up the exchange", "Black soon equalises", "but they do not reach their goal", "the plan is refuted by a queen manoeuvre", "a pair of knights leaves the board", "Black sacrifices a pawn and lets White trade rooks", "do not judge the weaknesses well", "see how Black manoeuvres";',
  '- a description of a combination or manoeuvre that begins now, as it went.',
  'Do NOT count: threats, wishes, plans, purposes ("in order to", "aims at", "prepares"), advice, general evaluations ("is lost", "will be decisive"), lines with "if", "after 15 Bd3 ..." or "better was", nor what the last move itself does.',
  MANY,
  'Each answer: {"n": <number>, "quote": "<the exact words, or empty>", "later": true|false}',
].join('\n')

export const NEEDS_SYSTEM = [
  'A chess comment from a book is going to be shown in ANOTHER game that reached the same position by the same last move. There the players go on with quite different moves. You get the comment, the position, how its own game went on, and a passage of the comment. Decide whether the passage would then be false or tell something that did not happen.',
  '"needs": false when the passage is an evaluation, a threat, a forced consequence of the position (true whatever is chosen), a plan or aim, or speaks of the last move itself. "needs": true when it reports what was actually played or what became of the game, also when it judges how a side went on playing ("Black does not see the danger", "they simply give up the exchange and are relieved", "see how Black manoeuvres"), or tells a manoeuvre as it went. When in doubt between the two, true.',
  'When true, give in "moves" the fewest moves of the real continuation, copied from the list, without which the passage would be false (1 or 2, in order: only the very moves the passage is about, never the moves played in between nor replies it does not speak of). Give [] when it tells something general that no single move shows.',
  'JSON only: {"why": "<at most 15 words>", "needs": true|false, "moves": ["..."]}',
].join('\n')

/** The moves the model named, as conditions: only those really played after the position, in their order. */
export function playedAfter(c, moves) {
  const side = toMove(c)
  const other = side === 'white' ? 'black' : 'white'
  const found = []
  let from = 0
  for (const move of moves) {
    const wanted = conceptOf(String(move).replace(/^\s*\d+\s*(?:\.+|…)?\s*/, ''))
    const at = c.next.findIndex((san, i) => i >= from && conceptOf(san) === wanted)
    if (at < 0) continue
    found.push({ by: at % 2 ? other : side, san: c.next[at].replace(/[+#]+$/, '') })
    from = at + 1
  }
  return found
}

/** The conditions of a comment from the model's answers, kept only as far as they hold in its own game. */
export function conditionsOf(c, { last, earlier, needs, moves = [] }) {
  const when = {}
  if (last || namesLastMove(c)) when.last = true
  const before = c.before.slice(0, -1)
  if (earlier && before.length) { when.before = before; when.last = true }
  if (needs) {
    const next = playedAfter(c, moves)
    if (next.length) when.next = next
    else when.own = true
  }
  return when
}

/** Whether the conditions of a comment hold where it was written, as far as the moves of that game are known. */
export function holdsAtHome(c, when) {
  const { own, ...rest } = when
  return appliesTo(rest, { san: c.san, toMove: toMove(c) }, { before: c.before, next: c.next, over: true }) !== 'no'
}

function readComments(db, where) {
  const games = new Map(db.prepare('SELECT id, pgn FROM comment_games').all().map((g) => [g.id, g.pgn]))
  const lines = new Map()
  const rows = db.prepare(`SELECT c.id, c.game_id, c.position, c.ply, c.san, c.move_number, c.text AS original, c.applies, t.text AS standard
    FROM position_comments c LEFT JOIN comment_translations t ON t.comment_id = c.id AND t.lang = c.lang WHERE ${where} ORDER BY c.ply, c.id`).all()
  // The lines of a game are read when its first comment comes, not all at once.
  return rows.filter((r) => r.standard !== '').map((r) => ({
    id: r.id, position: r.position, ply: r.ply, san: r.san, moveNumber: r.move_number ?? Math.ceil(r.ply / 2), text: r.standard ?? r.original, applies: r.applies,
    around() {
      if (!lines.has(r.game_id)) lines.set(r.game_id, pgnLines(games.get(r.game_id) ?? ''))
      return Object.assign(this, movesAround(r, lines.get(r.game_id)))
    },
  }))
}

const openDb = (path, readOnly) => {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')
  const db = new DatabaseSync(path, { readOnly })
  db.exec('PRAGMA busy_timeout = 30000')
  return db
}
const hasApplies = (db) => db.prepare('PRAGMA table_info(position_comments)').all().some((c) => c.name === 'applies')

export function checkConditions({ db: path }) {
  const db = openDb(path, true)
  try {
    if (!hasApplies(db)) return { checked: 0, counts: {}, bad: [] }
    const counts = { position: 0, last: 0, before: 0, next: 0, own: 0 }
    const bad = []
    const comments = readComments(db, 'c.applies IS NOT NULL')
    for (const c of comments) {
      const when = parseCommentWhen(c.applies)
      if (!when) { counts.position++; if (c.applies !== '{}') bad.push(c.id); continue }
      for (const k of Object.keys(when)) counts[k]++
      if ((when.next || when.before) && !holdsAtHome(c.around(), when)) bad.push(c.id)
    }
    return { checked: comments.length, counts, bad }
  } finally {
    db.close()
  }
}

/** Runs the pass; returns { comments, failed, counts }. */
export async function writeConditions(opts, { fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.log } = {}) {
  if (!opts.model) throw new Error('a model is needed (--model or LLM_MODEL)')
  const llm = { baseUrl: opts.baseUrl ?? 'http://localhost:11434/v1', model: opts.model, key: opts.key, fetchImpl, sleep, reasoning: opts.reasoning }
  const db = openDb(opts.db, false)
  try {
    if (!hasApplies(db)) db.exec('ALTER TABLE position_comments ADD COLUMN applies TEXT')
    const save = db.prepare('UPDATE position_comments SET applies = ? WHERE id = ?')
    const todo = readComments(db, 'c.applies IS NULL').slice(0, opts.limit ?? Infinity)
    const batches = []
    for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH))
    const summary = { comments: 0, failed: 0, counts: { position: 0, last: 0, before: 0, next: 0, own: 0 } }

    const askMany = async (system, group) => {
      const { content } = await complete({ system, user: group.map((c, i) => `### ${i + 1}\n${commentCard(c)}`).join('\n\n') }, llm)
      const answers = new Map((parseAiJson(content).answers ?? []).map((a) => [a?.n, a]))
      return group.map((_, i) => answers.get(i + 1))
    }
    const handle = async (group) => {
      group.forEach((c) => c.around())
      const [about, later] = await Promise.all([askMany(ABOUT_SYSTEM, group), askMany(LATER_SYSTEM, group)])
      await Promise.all(group.map(async (c, i) => {
        if (!about[i] || !later[i]) { summary.failed++; return }
        let answer = { last: about[i].last === true, earlier: about[i].earlier === true, needs: false }
        if (later[i].later === true) {
          const { content } = await complete({ system: NEEDS_SYSTEM, user: `${commentCard(c)}\nPassage: ${later[i].quote ?? ''}` }, llm)
          const checked = parseAiJson(content)
          answer = { ...answer, needs: checked.needs === true, moves: Array.isArray(checked.moves) ? checked.moves : [] }
        }
        const when = conditionsOf(c, answer)
        // The game is the judge: a condition that fails where the comment was written is not one.
        if (!holdsAtHome(c, when)) throw new Error(`the conditions of ${c.id} do not hold in its own game`)
        save.run(JSON.stringify(when), c.id)
        summary.comments++
        if (!Object.keys(when).length) summary.counts.position++
        for (const k of Object.keys(when)) summary.counts[k]++
      }))
    }
    let next = 0
    let shown = 0
    const lane = async () => {
      while (next < batches.length) {
        const group = batches[next++]
        try { await handle(group) } catch (e) { summary.failed += group.length; log(`failed (${e.message}): ${group.map((c) => c.id).join(', ')}`) }
        if (++shown % 20 === 0) log(`${summary.comments} of ${todo.length}, ${summary.failed} failed: ${JSON.stringify(summary.counts)}`)
      }
    }
    await Promise.all(Array.from({ length: Math.max(1, opts.concurrency ?? 1) }, lane))
    log(`${summary.comments} comments of ${todo.length}, ${summary.failed} failed: ${JSON.stringify(summary.counts)}`)
    return summary
  } finally {
    db.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const flags = { model: process.env.LLM_MODEL, baseUrl: process.env.LLM_BASE_URL, key: process.env.LLM_API_KEY }
  const names = { '--model': 'model', '--base-url': 'baseUrl', '--key': 'key', '--reasoning': 'reasoning', '--concurrency': 'concurrency', '--limit': 'limit' }
  const args = process.argv.slice(2)
  try {
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--check') flags.check = true
      else if (names[args[i]]) {
        const name = names[args[i]]
        const value = args[++i]
        if (value === undefined) throw new Error(`${args[i - 1]} needs a value`)
        flags[name] = name === 'concurrency' || name === 'limit' ? Number(value) : value
      } else if (args[i].startsWith('--') || flags.db) throw new Error(`unknown option: ${args[i]}`)
      else flags.db = args[i]
    }
    if (!flags.db) throw new Error('usage: node scripts/comment-conditions.mjs <comments.sqlite> --model <name> [--base-url …] [--key …] [--reasoning none] [--concurrency n] [--limit n] | --check')
    if (flags.check) {
      const { checked, counts, bad } = checkConditions(flags)
      console.log(`${checked} comments with conditions read: ${JSON.stringify(counts)}; ${bad.length} do not hold in their own game${bad.length ? `: ${bad.slice(0, 50).join(', ')}` : ''}`)
      if (bad.length) process.exit(1)
    } else await writeConditions(flags)
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
