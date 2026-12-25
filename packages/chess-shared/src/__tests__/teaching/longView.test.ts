import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { PlyInput } from '../../teaching/gameReview.js'
import { reviewGame } from '../../teaching/gameReview.js'
import { longFactText, longView } from '../../teaching/longView.js'
import { pickMoments } from '../../teaching/momentPicker.js'

/** Plies of a line, all at the same evaluation unless told. */
function plies(sans: string, fen?: string, cp: Record<number, number> = {}): PlyInput[] {
  const chess = fen ? new Chess(fen) : new Chess()
  let last = cp[0] ?? 0
  return sans.split(' ').map((s, i) => {
    const before = { cp: last }
    const fenBefore = chess.fen()
    const m = chess.move(s)
    last = cp[i + 1] ?? last
    return { nodeId: String(i), san: m.san, color: m.color === 'w' ? 'white' : 'black', moveNumber: Number(fenBefore.split(' ')[5]), from: m.from, to: m.to, fenBefore, fenAfter: chess.fen(), before, after: { cp: last } } as PlyInput
  })
}

describe('longView', () => {
  it('sees a passed pawn that will run, with the move where it shows', () => {
    const line = plies('Kd2 Kf7 b5 Ke7 b6 Kd7 b7 Kc7 b8=Q+', '6k1/8/8/8/1P6/8/8/3K4 w - - 0 1')
    const fact = longView(line, 0).find((f) => f.kind === 'passed-pawn')
    expect(fact?.side).toBe('white')
    expect(fact?.squares[0]).toBe('b4')
    for (const lang of ['en', 'es', 'de'] as const) expect(longFactText(fact!, lang)).toContain('b4')
  })

  it('says nothing lasting about the first moves', () => {
    const line = plies('e4 e5 Nf3 Nc6 Bb5 a6')
    expect(longView(line, 0).filter((f) => f.kind === 'weak-pawn' || f.kind === 'king')).toEqual([])
  })

  it('gives at most the number asked for, on every move of a game', () => {
    const line = plies('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3 Nb4 O-O c6 d4 Kd7')
    line.forEach((_, i) => expect(longView(line, i, 2).length).toBeLessThanOrEqual(2))
  })
})

describe('pickMoments', () => {
  const line = plies('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3 Nb4 O-O c6 d4 Kd7', undefined, { 10: 200 })
  const review = reviewGame(line)
  it('gives the share asked for, in order, and always the key moments', () => {
    const picked = pickMoments(line, review, { share: 0.25 })
    expect(picked).toHaveLength(5)
    expect(picked).toEqual([...picked].sort((a, b) => a - b))
    const all = pickMoments(line, review, { share: 0 })
    review.keyMoments.forEach((k) => expect(all.map((i) => line[i].nodeId)).toContain(k.nodeId))
  })
  it('stops at the end of the game when asked for every move', () => {
    expect(pickMoments(line, review, { share: 1 })).toHaveLength(line.length)
  })
})
