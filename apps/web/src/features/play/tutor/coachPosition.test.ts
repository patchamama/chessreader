import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { positionHash } from '@chess-ebook/chess-shared'
import type { Trap } from '../../training/traps'
import { coachQuestion, layersFor } from './coachPosition'

const after = (line: string) => { const c = new Chess(); line.split(' ').forEach((m) => c.move(m)); return c.fen() }
const trapOf = (side: 'white' | 'black', line: string, trapMove: number): Trap => {
  const c = new Chess(); const keys = [positionHash(c.fen())]
  const sans = line.split(' ').map((m) => { const r = c.move(m); keys.push(positionHash(c.fen())); return r.san })
  return { id: 't', title: "Légal's mate", titleEs: 'Mate de Légal', category: '', opening: '', side, trapMove, setup: 3, fall: 3, tactic: 2, themes: [], intro: '', sans, keys, source: { title: '', author: null } }
}
const LEGAL = 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#'
const PINNED = after('e4 e5 Nf3 d6 Bc4 Bg4')
const arrows = (l?: { cue: { arrows: { from: string; to: string }[] } }) => l?.cue.arrows.map((a) => a.from + a.to)

describe('board layers (S1)', () => {
  it('dangers: a knight pinned to the queen, with the pinning line', () => {
    const { danger } = layersFor({ fen: PINNED, me: 'white', lang: 'es', traps: [] })
    expect(arrows(danger)).toEqual(['g4d1'])
    expect(danger!.text).toMatch(/^El alfil de g4 clava tu caballo de f3: .*la dama de d1/)
  })
  it('dangers: a piece the opponent can win, before pins', () => {
    const { danger } = layersFor({ fen: '4k3/8/8/4p3/3Q4/8/8/4K3 w - - 0 1', me: 'white', lang: 'en', traps: [] })
    expect(arrows(danger)).toEqual(['e5d4'])
    expect(danger!.text).toMatch(/queen on d4/)
  })
  it('dangers: the opponent threatens mate', () => {
    const { danger } = layersFor({ fen: '6k1/8/8/8/8/8/r4PPP/6K1 w - - 0 1', me: 'white', lang: 'en', traps: [] })
    expect(arrows(danger)).toEqual(['a2a1'])
    expect(danger!.text).toMatch(/mate/i)
  })
  it('attack: f7 defended only by the king, with its attacker and its defender', () => {
    const { attack } = layersFor({ fen: PINNED, me: 'white', lang: 'es', traps: [] })
    expect(attack!.text).toMatch(/f7.*rey/)
    expect(arrows(attack)).toEqual(['c4f7', 'e8f7'])
  })
  it('attack: a free piece comes first', () => {
    const { attack } = layersFor({ fen: '4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1', me: 'white', lang: 'en', traps: [] })
    expect(arrows(attack)).toEqual(['e4d5'])
  })
  it('traps: the move that keeps mine on the board', () => {
    const { trap } = layersFor({ fen: PINNED, me: 'white', lang: 'es', traps: [trapOf('white', LEGAL, 5)] })
    expect(arrows(trap)).toEqual(['b1c3'])
    expect(trap!.text).toMatch(/Cc3.*Mate de Légal/)
  })
  it("traps: warns of the opponent's trap when it is near, not from the first move", () => {
    const traps = [trapOf('white', LEGAL, 5)]
    const near = layersFor({ fen: after('e4 e5 Nf3 d6 Bc4 Bg4 Nc3'), me: 'black', lang: 'en', traps })
    expect(near.trap!.text).toMatch(/Careful.*Légal's mate/)
    expect(arrows(near.trap)).toEqual(['g7g6'])
    expect(layersFor({ fen: after('e4'), me: 'black', lang: 'en', traps }).trap).toBeUndefined()
  })
  it('plan: castling when it is possible, else bringing out a piece', () => {
    expect(arrows(layersFor({ fen: PINNED, me: 'white', lang: 'en', traps: [] }).plan)).toEqual(['e1g1', 'b1c3'])
    expect(layersFor({ fen: after('e4 e5'), me: 'white', lang: 'en', traps: [] }).plan!.text).toMatch(/knight|bishop/)
  })
  it('a plan of several moves keeps their order, each from the position the one before leaves (S11)', () => {
    const { plan } = layersFor({ fen: after('e4 e5'), me: 'white', lang: 'en', traps: [] })
    const steps = plan!.steps!
    expect(steps.map((s) => s.san)).toEqual(['Nf3', 'Nc3', 'Bc4'])
    expect(plan!.cue.arrows.map((a) => a.from + a.to)).toEqual(steps.map((s) => s.from + s.to))
    expect(new Set(steps.map((s) => s.from)).size).toBe(3)
    for (const s of steps) expect(() => new Chess(s.fen)).not.toThrow()
  })
  it('works for Black too, and a plan of one move has no order to show (S11)', () => {
    expect(layersFor({ fen: after('e4 e5 Nf3'), me: 'black', lang: 'en', traps: [] }).plan!.steps!.length).toBeGreaterThan(1)
    const one = layersFor({ fen: '4k3/pppppppp/8/8/8/8/PPPPPPPP/4K2R w K - 0 1', me: 'white', lang: 'en', traps: [] }).plan!
    expect(one.cue.arrows).toHaveLength(1)
    expect(one.steps).toBeUndefined()
  })
  it('nothing to say of a position that cannot be read', () => {
    expect(layersFor({ fen: 'nonsense', me: 'white', lang: 'en', traps: [] })).toEqual({})
  })
})

describe('the question of the coach (S3)', () => {
  it('asks for the pinned piece, and takes it as the answer', () => {
    const q = coachQuestion({ fen: PINNED, me: 'white', lang: 'es' })!
    expect(q.answers).toEqual(['f3'])
    expect(q.zone).toEqual(expect.arrayContaining(['g4', 'f3', 'e2', 'd1']))
    expect(q.text).not.toMatch(/f3/)
  })
  it('my own mate comes before anything else', () => {
    const q = coachQuestion({ fen: after('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7'), me: 'white', lang: 'en' })!
    expect(q.text).toMatch(/mate/)
    expect(q.answers).toEqual(['c3'])
  })
  it('does not ask the same question twice in a row: it goes on to the good moves', () => {
    const first = coachQuestion({ fen: PINNED, me: 'white', lang: 'en' })!
    const next = coachQuestion({ fen: PINNED, me: 'white', lang: 'en', skip: first.key, good: ['h2h3', 'd2d4'] })!
    expect(next.key).not.toBe(first.key)
    expect(next.answers).toEqual(['h2', 'd2'])
    expect(next.arrow).toEqual({ from: 'h2', to: 'h3' })
  })
  it('has no question while nothing is known', () => {
    expect(coachQuestion({ fen: after('e4 e5'), me: 'white', lang: 'en' })).toBeNull()
  })
  it('exists in the three languages', () => {
    const texts = (['en', 'es', 'de'] as const).map((lang) => coachQuestion({ fen: PINNED, me: 'white', lang })!.text)
    expect(new Set(texts).size).toBe(3)
  })
})
