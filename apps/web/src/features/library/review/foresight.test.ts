import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { PlyInput, Score } from '@chess-ebook/chess-shared'
import { foresight } from './foresight'

/** The plies of a game; `cps` are White's scores after each ply, `best` the engine's line before a ply. */
function game(sans: string[], cps: number[] = [], best: Record<number, string[]> = {}): PlyInput[] {
  const chess = new Chess()
  const score = (i: number): Score => ({ cp: cps[i] ?? 20 })
  return sans.map((san, i) => {
    const fenBefore = chess.fen()
    const m = chess.move(san)
    return {
      nodeId: `n${i}`, san: m.san, color: m.color === 'w' ? 'white' : 'black', moveNumber: Math.floor(i / 2) + 1, from: m.from, to: m.to,
      fenBefore, fenAfter: chess.fen(), before: score(i - 1), after: score(i), ...(best[i] ? { best: { san: best[i][0], line: best[i] } } : {}),
    } as PlyInput
  })
}
/** The facts without the way to the move, which every one but the first has. */
const ahead = async (...args: Parameters<typeof foresight>) => (await foresight(...args)).facts.filter((f) => !f.startsWith('The moves that led here'))
const SANS = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Na5', 'Bb5+', 'c6']

describe('foresight', () => {
  it('tells how the game went on, quiet moves included, and how it then stood', async () => {
    const plies = game(SANS, SANS.map(() => 200))
    const { lines } = await foresight(plies, 2, 4)
    expect(await ahead(plies, 2, 4)).toEqual(['How the game went on: 2... Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Na5 6. Bb5+; then White is clearly better.'])
    expect(lines[1].moves).toHaveLength(8)
  })

  it('says whether the best answer was found, missed or as good as the one played', async () => {
    const at = async (best: string[], cps: number[] = []) => (await ahead(game(SANS, cps, { 5: best }), 4, 4))[0]
    expect(await at(['Nf6', 'd3'])).toBe('The best answer, 3... Nf6 4. d3, was found.')
    expect(await at(['Bc5', 'c3'])).toBe("The engine's answer is 3... Bc5 4. c3; Nf6, as played, is as good.")
    expect(await at(['Bc5', 'c3'], [20, 20, 20, 20, 20, 250])).toBe('The best answer was 3... Bc5 4. c3; Black played Nf6 instead and missed it: after that White is clearly better.')
  })

  it('finds the threat by letting the opponent pass, only when it gains something', async () => {
    const asked: string[] = []
    const engine = (scoreCp: number) => async (fen: string) => { asked.push(fen); return [{ idx: 1, depth: 1, scoreCp, pv: ['g5f7', 'f6e4'] }] }
    const plies = game(SANS.slice(0, 7))
    expect((await ahead(plies, 6, 4, engine(400)))[0]).toBe('Threat: if Black did nothing, White would play 5. Nxf7 Nxe4.')
    expect(asked[0].split(' ')[1]).toBe('w')
    expect(await ahead(plies, 6, 4, engine(30))).toEqual([])
  })

  it('does not look for a threat behind a check', async () => {
    const check = game(SANS.slice(0, 11))
    expect(await ahead(check, 10, 4, async () => { throw new Error('asked') })).toEqual([])
  })

  it('names the moves of the plan that the game brought later', async () => {
    const plies = game(SANS, [], { 2: ['Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3'] })
    expect((await foresight(plies, 2, 4)).facts.at(-1)).toBe('Of the plan behind the move, the game later brought 3. Bc4.')
  })

  it('tells the way to the move, and nothing else at the last one', async () => {
    const { facts, lines } = await foresight(game(SANS), SANS.length - 1, 4)
    expect(facts).toEqual(['The moves that led here: 3... Nf6 4. Ng5 d5 5. exd5 Na5 6. Bb5+.'])
    expect(new Chess(lines[0].fen).moves()).toContain('Nf6')
    expect(await foresight(game(['e4']), 0, 4)).toEqual({ facts: [], lines: [] })
  })

  it('marks the move that decides the game and the win let slip, and no other', async () => {
    const turn = async (cps: number[], at: number) => (await ahead(game(SANS, cps), at, 4))[0]
    const lost = [20, 20, 20, 20, 20, 400, 420, 400, 420, 400, 420, 450]
    expect(await turn(lost, 5)).toBe('This is the move that decides the game: Black was still in it, and never recovers.')
    expect(await turn(lost, 7)).toContain('How the game went on')
    // Black comes back later: it was not decisive.
    expect(await turn([...lost.slice(0, 9), 0, 0, 0], 5)).toContain('How the game went on')
    expect(await turn([20, 20, 20, 400, 20, 20, 20, 20, 20, 20, 20, 20], 4)).toBe('White had a winning position before this move and lets it slip.')
  })
})
