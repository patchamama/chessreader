import { afterEach, describe, expect, it, vi } from 'vitest'
import { openingPractice, practiceText } from './openingPractice'
import { buildPlies, flat } from './testPlies'

const DATA = { white: 60, draws: 100, black: 40, opening: { name: 'Italian Game' }, moves: [{ san: 'Bc4', white: 40, draws: 60, black: 20 }, { san: 'Bb5', white: 20, draws: 40, black: 20 }] }
const PLIES = buildPlies(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'], flat(5, 0))
afterEach(() => vi.unstubAllGlobals())

describe('practiceText', () => {
  it('ranks the move played and scores it for its side', () => {
    expect(practiceText(DATA, 'Bb5', 'white')).toBe('Italian Game. 200 master games reached this position; most played: Bc4 (60%), Bb5 (40%). The move played, Bb5, is number 2 by frequency (40%) and scores 50% for White.')
    expect(practiceText(DATA, 'h4', 'white')).toContain('h4, is rare among masters')
  })
  it('says nothing of a position with few games', () => {
    expect(practiceText({ ...DATA, white: 1, draws: 2, black: 3 }, 'Bc4', 'white')).toBeUndefined()
  })
})

describe('openingPractice', () => {
  it('asks no more once the database refuses', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)
    const ask = openingPractice()
    expect(await ask(PLIES, 4)).toBeUndefined()
    expect(await ask(PLIES, 2)).toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('remembers an answer', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(DATA)))
    vi.stubGlobal('fetch', fetchMock)
    const first = await openingPractice()(PLIES, 4)
    expect(first).toContain('number 1 by frequency')
    expect(await openingPractice()(PLIES, 4)).toBe(first)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
