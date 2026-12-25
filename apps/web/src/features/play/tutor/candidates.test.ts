import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Chess } from 'chess.js'
import { positionHash } from '@chess-ebook/chess-shared'
import type { Trap } from '../../training/traps'
import { clearPieceAnalysis } from '../pieceAnalysis'
import { findCandidates } from './candidates'

beforeEach(() => clearPieceAnalysis())

const START = new Chess().fen()
const line = (scoreCp: number, ...pv: string[]) => ({ idx: 1, depth: 12, scoreCp, pv })
const PIN = 'rn1qkbnr/ppp2ppp/3p4/4p3/2B1P1b1/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 4'
const LEGAL = 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#'
const legal: Trap = (() => {
  const c = new Chess(); const keys = [positionHash(c.fen())]
  const sans = LEGAL.split(' ').map((m) => { const r = c.move(m); keys.push(positionHash(c.fen())); return r.san })
  return { id: 'legal', title: "Légal's mate", category: '', opening: '', side: 'white', trapMove: 5, setup: 3, fall: 3, tactic: 2, themes: [], intro: 'The pin is false.', sans, keys, source: { title: '', author: null } } as Trap
})()

describe('candidate moves (S2)', () => {
  it('a trap, the best move and other sound ones: each move once, best score known', async () => {
    const analyse = vi.fn(async (fen: string) => fen === PIN
      ? [line(81, 'h2h3', 'g4h5'), line(78, 'd2d4', 'b8d7'), line(51, 'e1g1', 'g8f6'), line(-262, 'c4f7', 'e8f7')]
      : [line(-57, 'g8f6')])
    const cards = await findCandidates({ analyse, fen: PIN, sans: LEGAL.split(' ').slice(0, 6), me: 'white', lang: 'en', traps: [legal] })
    expect(cards[0]).toMatchObject({ kind: 'trap', san: 'Nc3', cp: 57 })
    expect(cards[0].line).toEqual(legal.sans.slice(6))
    expect(cards[0].trap?.id).toBe('legal')
    expect(cards.map((c) => c.san)).toEqual(expect.arrayContaining(['h3', 'd4', 'O-O']))
    expect(new Set(cards.map((c) => c.san)).size).toBe(cards.length)
    expect(cards.find((c) => c.san === 'h3')).toMatchObject({ best: true, line: ['h3', 'Bh5'] })
    // The move that loses a piece is not proposed.
    expect(cards.map((c) => c.san)).not.toContain('Bxf7+')
    expect(cards.length).toBeLessThanOrEqual(4)
  })
  it('a trap that costs too much is left out', async () => {
    const analyse = vi.fn(async (fen: string) => (fen === PIN ? [line(81, 'h2h3')] : [line(400, 'g8f6')]))
    const cards = await findCandidates({ analyse, fen: PIN, sans: [], me: 'white', lang: 'en', traps: [legal] })
    expect(cards.map((c) => c.san)).toEqual(['h3'])
  })
  it('a move of a named opening is the classic one', async () => {
    const cards = await findCandidates({ analyse: async () => [line(30, 'f1b5', 'a7a6'), line(20, 'a2a3')], fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', sans: ['e4', 'e5', 'Nf3', 'Nc6'], me: 'white', lang: 'en', traps: [] })
    expect(cards.find((c) => c.san === 'Bb5')).toMatchObject({ kind: 'classic', idea: expect.stringContaining('Ruy Lopez') })
  })
  it('an engine without an answer gives no cards', async () => {
    expect(await findCandidates({ analyse: async () => [], fen: START, sans: [], me: 'white', lang: 'en', traps: [] })).toEqual([])
    // An answer for another position (illegal here) is ignored.
    expect(await findCandidates({ analyse: async () => [line(0, 'e7e5')], fen: START, sans: [], me: 'white', lang: 'en', traps: [] })).toEqual([])
  })
})
