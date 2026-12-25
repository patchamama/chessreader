import { describe, expect, it } from 'vitest'
import { boardWords, falseClaims, moveEffects } from '../../teaching/boardFacts.js'

const QUEENS_INDIAN = 'r2q1rk1/pbpnbppp/1p2pn2/3p4/2PP4/1PN1PN2/PB2BPPP/R2Q1RK1 w - - 0 10'

describe('boardWords', () => {
  it('names every piece of both sides', () => {
    expect(boardWords('4k3/p7/8/8/8/8/8/R3K2R w KQ - 0 1')).toBe('White: king e1, rooks a1 h1. Black: king e8, pawn a7.')
  })
})

describe('moveEffects', () => {
  it('tells what the moved piece attacks and defends', () => {
    const effects = moveEffects(QUEENS_INDIAN, 'Ne5')
    expect(effects).toContain('The knight on e5 attacks: knight d7, pawn f7.')
    expect(effects).toContain('The knight on e5 defends: pawn c4.')
  })

  it('tells the line a move opens for the piece behind it', () => {
    // The knight leaves e4: the rook on e1 now looks at the queen on e7.
    expect(moveEffects('4k3/4q3/8/8/4N3/8/8/4R1K1 w - - 0 1', 'Nc5').join(' ')).toContain('the rook on e1, which now attacks: queen e7')
  })

  it('tells what the move leaves without defence', () => {
    expect(moveEffects('4k3/8/8/8/3P4/5N2/8/6K1 w - - 0 1', 'Nh4').join(' ')).toContain('It leaves without defence: pawn d4.')
  })
})

describe('falseClaims', () => {
  const pin = '3qk3/4n3/8/6B1/8/8/8/6K1 w - - 0 1'
  it('keeps quiet about what is true on the board', () => {
    expect(falseClaims([QUEENS_INDIAN], [
      { kind: 'attacks', a: 'f3', b: 'e5' }, { kind: 'defends', a: 'e7', b: 'f6' }, { kind: 'controls', a: 'f3', b: 'g5' }, { kind: 'undefended', a: 'b7' },
    ])).toEqual([])
    expect(falseClaims([pin], [{ kind: 'pinned', a: 'e7', b: 'd8' }, { kind: 'open-file', a: 'e' }])).toEqual([])
  })
  it('returns what is false on every board given', () => {
    const wrong = [
      { kind: 'attacks' as const, a: 'e2', b: 'h7' }, { kind: 'pinned' as const, a: 'f6', b: 'd8' }, { kind: 'open-file' as const, a: 'c' }, { kind: 'undefended' as const, a: 'f6' },
    ]
    expect(falseClaims([QUEENS_INDIAN], wrong)).toEqual(wrong)
  })
  it('accepts a claim that holds on one of the boards, and skips one it cannot read', () => {
    expect(falseClaims([QUEENS_INDIAN, pin], [{ kind: 'pinned', a: 'e7', b: 'd8' }, { kind: 'attacks', a: 'the knight' }])).toEqual([])
  })
})
