import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { checkConditions, commentCard, conditionsOf, movesAround, namesLastMove, pgnLines, writeConditions } from './comment-conditions.mjs'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')
const PGN = '[Event "Invented"]\n\n1. e4 e5 {king pawns} 2. Nf3 (2. Bc4 Nf6 (2... Bc5 3. Qh5) 3. d3) 2... Nc6 3. Bb5 $1 a6 4. Bxc6 dxc6 5. O-O f6 *'
// After 3. Bb5
const RUY = { position: 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq -', ply: 5, san: 'Bb5', moveNumber: 3 }
const ruy = (text = 'x') => ({ ...RUY, text, ...movesAround(RUY, pgnLines(PGN)) })

describe('the moves around a comment', () => {
  it('reads every line of the PGN with the moves before it', () => {
    const lines = pgnLines(PGN).map((l) => l.join(' '))
    expect(lines).toEqual(['e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6', 'e4 e5 Bc4 Nf6 d3', 'e4 e5 Bc4 Bc5 Qh5'])
  })
  it('reads pieces written as figures', () => {
    expect(pgnLines('1. ♘f3 d5 2. ♝xd5')).toEqual([['Nf3', 'd5', 'Bxd5']])
  })
  it('finds the line that reaches the position, on the main line or in a variation', () => {
    expect(ruy()).toMatchObject({ before: ['e5', 'Nf3', 'Nc6', 'Bb5'], next: ['a6', 'Bxc6', 'dxc6', 'O-O', 'f6'] })
    const bishop = { position: 'rnbqk1nr/pppp1ppp/8/2b1p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq -', ply: 4, san: 'Bc5' }
    expect(movesAround(bishop, pgnLines(PGN))).toEqual({ before: ['e4', 'e5', 'Bc4', 'Bc5'], next: ['Qh5'] })
  })
  it('knows nothing of a line the PGN lacks', () => {
    expect(movesAround({ ...RUY, san: 'Bc4' }, pgnLines(PGN))).toEqual({ before: [], next: [] })
  })
  it('writes the moves with their numbers for the model', () => {
    expect(commentCard(ruy('Pins.'))).toContain('Moves before: 1...e5 2.Nf3 2...Nc6\nLast move: 3.Bb5\nReal continuation of its game: 3...a6 4.Bxc6 4...dxc6 5.O-O 5...f6\nComment: Pins.')
  })
})

describe('conditionsOf', () => {
  it('a text that writes the move, or another one with its number, speaks of it', () => {
    expect(namesLastMove(ruy('3.♗b5 es la española.'))).toBe(true)
    expect(namesLastMove(ruy('Better was 3 Bc4.'))).toBe(true)
    expect(namesLastMove(ruy('Black may play 3...a6 or 4...Nf6.'))).toBe(false)
  })
  it('keeps the moves really played after the position, by their side and in order', () => {
    expect(conditionsOf(ruy(), { needs: true, moves: ['4.Bxc6', '3...a6', '4...dxc6'] })).toEqual({ next: [{ by: 'white', san: 'Bxc6' }, { by: 'black', san: 'dxc6' }] })
  })
  it('a statement no played move stands for is for its own game only', () => {
    expect(conditionsOf(ruy(), { needs: true, moves: ['Bb5', 'Nf6'] })).toEqual({ own: true })
    expect(conditionsOf(ruy(), { needs: true })).toEqual({ own: true })
  })
  it('one that leans on what came before asks for those moves and the last one', () => {
    expect(conditionsOf(ruy(), { earlier: true })).toEqual({ last: true, before: ['e5', 'Nf3', 'Nc6'] })
    expect(conditionsOf(ruy(), {})).toEqual({})
  })
})

describe('writeConditions', () => {
  let dir
  let path
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'applies-'))
    path = join(dir, 'c.sqlite')
    const db = new DatabaseSync(path)
    db.exec(`CREATE TABLE comment_games (id TEXT PRIMARY KEY, pgn TEXT);
      CREATE TABLE position_comments (id INTEGER PRIMARY KEY, position TEXT, game_id TEXT, ply INTEGER, san TEXT, lang TEXT, text TEXT, move_number INTEGER);
      CREATE TABLE comment_translations (comment_id INTEGER, lang TEXT, text TEXT);`)
    db.prepare('INSERT INTO comment_games VALUES (?, ?)').run('g', PGN)
    const add = db.prepare("INSERT INTO position_comments VALUES (?, ?, 'g', 5, 'Bb5', 'en', ?, 3)")
    add.run(1, RUY.position, 'The knight on c6 is pinned to nothing yet.')
    add.run(2, RUY.position, 'A bold move.')
    add.run(3, RUY.position, 'White now gives up the bishop pair.')
    add.run(4, RUY.position, 'Dropped.')
    db.exec("INSERT INTO comment_translations VALUES (4, 'en', '')")
    db.close()
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))
  const applies = () => {
    const db = new DatabaseSync(path)
    const rows = db.prepare('SELECT id, applies FROM position_comments ORDER BY id').all().map((r) => r.applies)
    db.close()
    return rows
  }
  const run = async () => {
    const calls = []
    const summary = await writeConditions({ db: path, baseUrl: 'http://llm.test/v1', model: 'tiny' }, {
      sleep: async () => {}, log: () => {},
      fetchImpl: async (_, init) => {
        const { messages: [system, user] } = JSON.parse(init.body)
        calls.push(user.content)
        const many = [1, 2, 3].map((n) => ({ n, last: n === 2, earlier: false, later: n === 3, quote: n === 3 ? 'now gives up' : '' }))
        const value = system.content.includes('"needs"') ? { needs: true, moves: ['4.Bxc6'] } : { answers: many }
        return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(value) } }] }) }
      },
    })
    return { calls, summary }
  }
  it('stores what each comment needs, skips the dropped ones and does not ask twice', async () => {
    const { calls, summary } = await run()
    expect(applies()).toEqual(['{}', '{"last":true}', '{"next":[{"by":"white","san":"Bxc6"}]}', null])
    expect(summary).toMatchObject({ comments: 3, failed: 0, counts: { position: 1, last: 1, next: 1 } })
    expect(calls).toHaveLength(3)
    expect(calls[2]).toContain('Passage: now gives up')
    expect((await run()).calls).toHaveLength(0)
  })
  it('--check finds a condition its own game does not meet', async () => {
    await run()
    expect(checkConditions({ db: path })).toEqual({ checked: 3, counts: { position: 1, last: 1, before: 0, next: 1, own: 0 }, bad: [] })
    const db = new DatabaseSync(path)
    db.exec(`UPDATE position_comments SET applies = '{"next":[{"by":"black","san":"Nf6"}]}' WHERE id = 1; UPDATE position_comments SET applies = 'broken' WHERE id = 2`)
    db.close()
    expect(checkConditions({ db: path }).bad).toEqual([1, 2])
  })
})
