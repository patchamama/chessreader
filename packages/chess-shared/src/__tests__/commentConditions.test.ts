import { describe, expect, it } from 'vitest'
import { appliesTo, conceptOf, parseCommentWhen, type CommentWhen } from '../teaching/commentConditions'

const after = (san: string, next?: string[], over = false) => ({ before: ['d4', 'Nf6', san], next, over })
const is = (when: CommentWhen | undefined, line: Parameters<typeof appliesTo>[2], san = 'Bg5') => appliesTo(when, { san, toMove: 'black' }, line)

describe('conceptOf', () => {
  it('keeps the piece and where it goes: check, capture and origin do not matter', () => {
    expect(['Qxb1+', 'Q1b1', 'Qb1#', 'Qb1!'].map(conceptOf)).toEqual(['Qb1', 'Qb1', 'Qb1', 'Qb1'])
    expect(['O-O', '0-0-0', 'exd5', 'd5', 'bxc8=Q+'].map(conceptOf)).toEqual(['O-O', 'O-O-O', 'd5', 'd5', 'c8=Q'])
  })
})

describe('appliesTo', () => {
  it('a comment without conditions is true in any game with the position', () => {
    expect(is(undefined, after('Bf4'))).toBe('yes')
    expect(is({}, { before: [] })).toBe('yes')
  })
  it('a comment on the last move needs that move', () => {
    expect(is({ last: true }, after('Bg5'))).toBe('yes')
    expect(is({ last: true }, after('Bxg5+'))).toBe('yes')
    expect(is({ last: true }, after('Bf4'))).toBe('no')
    expect(is({ last: true }, { before: [] })).toBe('unknown')
  })
  it('a comment on the way there needs the moves before', () => {
    const when = { before: ['d4', 'Nf6'] }
    expect(is(when, after('Bg5'))).toBe('yes')
    expect(is(when, { before: ['Nf6', 'd4', 'Bg5'] })).toBe('no')
    expect(is(when, { before: ['Bg5'] })).toBe('unknown')
  })
  const when: CommentWhen = { next: [{ by: 'black', san: 'h6' }, { by: 'white', san: 'Bxf6' }] }
  it('a comment on what follows needs those moves, in order, by the same side', () => {
    expect(is(when, after('Bg5', ['h6', 'Bxf6', 'exf6']))).toBe('yes')
    expect(is(when, after('Bg5', ['e6', 'e3', 'h6', 'Bf6']))).toBe('yes')
    expect(is(when, after('Bg5', ['e6', 'Bxf6', 'h6', 'e3'], true))).toBe('no')
    expect(is(when, after('Bg5', ['e6', 'h6', 'a6', 'Bxf6'], true))).toBe('no')
  })
  it('does not know while the game goes on, and says no once the moves are too far', () => {
    expect(is(when, after('Bg5'))).toBe('unknown')
    expect(is(when, after('Bg5', ['h6']))).toBe('unknown')
    expect(is(when, after('Bg5', ['h6'], true))).toBe('no')
    expect(is(when, after('Bg5', [...Array(24).fill('a6'), 'h6', 'Bxf6']))).toBe('no')
  })
  it('a comment on the fate of its own game is for no other', () => {
    expect(is({ own: true }, after('Bg5', ['h6']))).toBe('no')
    expect(parseCommentWhen('{"own":true}')).toEqual({ own: true })
  })
  it('one condition that fails is enough; one unknown leaves it unknown', () => {
    expect(is({ last: true, ...when }, after('Bf4'))).toBe('no')
    expect(is({ last: true, ...when }, after('Bg5'))).toBe('unknown')
  })
})

describe('parseCommentWhen', () => {
  it('reads what the database holds and refuses anything else', () => {
    expect(parseCommentWhen('{"last":true,"next":[{"by":"black","san":"h6"}]}')).toEqual({ last: true, next: [{ by: 'black', san: 'h6' }] })
    expect(parseCommentWhen({ before: ['d4'] })).toEqual({ before: ['d4'] })
    for (const bad of [null, '', 'x', '[]', '{}', '{"last":false}', { next: [] }, { next: ['h6'] }, { before: [3] }]) expect(parseCommentWhen(bad)).toBeUndefined()
  })
})
