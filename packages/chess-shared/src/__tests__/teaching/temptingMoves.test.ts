import { describe, expect, it } from 'vitest'
import { temptingMoves } from '../../teaching/temptingMoves.js'

describe('temptingMoves', () => {
  const fen = 'r1bqkbnr/pppp1ppp/8/4N3/2BnP3/8/PPPP1PPP/RNBQK2R b KQkq - 0 4'
  it('gives captures that win something, never a losing one', () => {
    // A bishop for a pawn; then a pawn guarded by another.
    expect(temptingMoves('4k3/8/8/3b4/4P3/8/8/4K3 w - - 0 1')).toEqual(['e4d5'])
    expect(temptingMoves('4k3/2p5/3p4/8/8/8/3Q4/4K3 w - - 0 1')).toEqual([])
  })
  it('leaves out the moves already known', () => {
    expect(temptingMoves('4k3/8/8/3b4/4P3/8/8/4K3 w - - 0 1', ['e4d5'])).toEqual([])
  })
  it('gives at most the number asked for', () => {
    expect(temptingMoves(fen, [], 1).length).toBeLessThanOrEqual(1)
  })
})
