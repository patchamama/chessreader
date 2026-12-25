import { describe, it, expect, beforeEach, vi } from 'vitest'
import { usePlayStore, setPlayRuntime, setPlaySpeaker } from './playStore'
import { useSettingsStore } from '../../shared/settings/settingsStore'
import { clearOpeningBook } from './openingBook'

const flush = () => new Promise((r) => setTimeout(r, 0))
async function settle(until: () => boolean) { for (let i = 0; i < 100 && !until(); i++) await flush() }

beforeEach(() => {
  clearOpeningBook()
  setPlayRuntime({ analyse: vi.fn(async () => [{ idx: 1, pv: ['e7e5'], scoreCp: 0, depth: 1 }]) as never })
  usePlayStore.getState().reset()
})

describe('playing with a tutor (S27)', () => {
  it('against the engine: my move, the engine answers, the tutor comments both', async () => {
    const s = usePlayStore.getState()
    s.start({ mode: 'engine', color: 'white', strength: 3, lang: 'en' })
    expect(usePlayStore.getState().status).toBe('playing')
    expect(s.move('e2', 'e4')).toBe(true)
    await settle(() => usePlayStore.getState().sans.length === 2)
    expect(usePlayStore.getState().sans).toEqual(['e4', 'e5'])
    expect(usePlayStore.getState().status).toBe('playing')
  })

  it('refuses a move out of turn or illegal', () => {
    const s = usePlayStore.getState()
    s.start({ mode: 'engine', color: 'black', strength: 3, lang: 'en' })
    expect(s.move('e7', 'e5')).toBe(false)
  })

  it('warns when my move leaves something to the opponent, and points out my chances', async () => {
    setPlayRuntime({ analyse: vi.fn(async () => [{ idx: 1, pv: ['g8f6'], scoreCp: 0, depth: 1 }]) as never })
    const s = usePlayStore.getState()
    s.start({ mode: 'human', color: 'white', strength: 3, lang: 'en' })
    s.move('e2', 'e4'); s.move('e7', 'e5'); s.move('g1', 'f3'); s.move('b8', 'c6'); s.move('f3', 'g5'); s.move('d8', 'g5')
    // After 3...Qxg5 (two players on one board) — let's check a simpler free piece:
    const log = usePlayStore.getState().log.map((l) => l.text).join(' | ')
    expect(log).toMatch(/A free piece: Qxg5 wins the knight on g5/)
  })
  it('against the Lichess AI: the challenge starts the game, its moves arrive by the stream, mine are sent', async () => {
    const calls: string[] = []
    const enc = new TextEncoder()
    let push: (line: string) => void = () => {}
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      if (url.endsWith('/challenge/ai')) return { ok: true, status: 201, json: async () => ({ id: 'g1' }) }
      if (url.includes('/board/game/stream/')) {
        return { ok: true, status: 200, body: new ReadableStream({ start(c) { c.enqueue(enc.encode('{"type":"gameFull","state":{"moves":"","status":"started"}}\n')); push = (l) => c.enqueue(enc.encode(l)) } }) }
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) }
    }))
    const s = usePlayStore.getState()
    s.start({ mode: 'lichess-ai', color: 'white', strength: 2, lang: 'en', token: 'tok', clock: { minutes: 10, increment: 5 } })
    await settle(() => usePlayStore.getState().lichess?.gameId === 'g1')
    expect(usePlayStore.getState().move('e2', 'e4')).toBe(true)
    push('{"type":"gameState","moves":"e2e4 c7c5","status":"started"}\n')
    await settle(() => usePlayStore.getState().sans.length === 2)
    expect(usePlayStore.getState().sans).toEqual(['e4', 'c5'])
    expect(calls).toContain('POST https://lichess.org/api/board/game/g1/move/e2e4')
    vi.unstubAllGlobals()
  })

  it('keeps the Lichess players, ratings and clocks from the game stream (S13)', async () => {
    const enc = new TextEncoder()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.endsWith('/challenge/ai')) return { ok: true, status: 201, json: async () => ({ id: 'g2' }) }
      if (url.includes('/board/game/stream/')) {
        const full = { type: 'gameFull', id: 'g2', speed: 'rapid', rated: false,
          white: { id: 'me', name: 'Mandy', rating: 1650, title: null }, black: { aiLevel: 3 },
          state: { moves: '', wtime: 600000, btime: 600000, winc: 5000, binc: 5000, status: 'started' } }
        return { ok: true, status: 200, body: new ReadableStream({ start(c) { c.enqueue(enc.encode(JSON.stringify(full) + '\n')) } }) }
      }
      return { ok: true, status: 200, json: async () => ({}) }
    }))
    usePlayStore.getState().start({ mode: 'lichess-ai', color: 'white', strength: 3, lang: 'en', token: 'tok', clock: { minutes: 10, increment: 5 } })
    await settle(() => usePlayStore.getState().players !== null)
    const s = usePlayStore.getState()
    expect(s.players).toEqual({ white: { name: 'Mandy', rating: 1650 }, black: { name: 'Lichess AI level 3' } })
    expect(s.clocks).toMatchObject({ white: 600000, black: 600000, increment: 5000 })
    expect(s.gameInfo).toEqual({ speed: 'rapid', rated: false, url: 'https://lichess.org/g2' })
    vi.unstubAllGlobals()
  })

  it('challenges a Maia bot on Lichess and follows the game when it starts (S13)', async () => {
    const calls: string[] = []
    const enc = new TextEncoder()
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url} ${init?.body ?? ''}`.trim())
      if (url.endsWith('/stream/event')) {
        return { ok: true, status: 200, body: new ReadableStream({ start(c) { c.enqueue(enc.encode('{"type":"gameStart","game":{"gameId":"m1","color":"black"}}\n')) } }) }
      }
      if (url.includes('/board/game/stream/')) return { ok: true, status: 200, body: new ReadableStream({ start() {} }) }
      return { ok: true, status: 200, json: async () => ({ id: 'c1' }) }
    }))
    usePlayStore.getState().start({ mode: 'lichess-bot', bot: 'maia5', color: 'black', strength: 3, lang: 'en', token: 'tok', clock: { minutes: 10, increment: 5 } })
    await settle(() => usePlayStore.getState().lichess?.gameId === 'm1')
    expect(calls).toContain('POST https://lichess.org/api/challenge/maia5 rated=false&clock.limit=600&clock.increment=5&color=black')
    expect(usePlayStore.getState().color).toBe('black')
    vi.unstubAllGlobals()
  })
})

describe('move status (S12)', () => {
  it('a move of a named opening is a book move', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -': ['B00', "King's Pawn Game"] }), { status: 200 })))
    usePlayStore.getState().start({ mode: 'human', color: 'white', strength: 3, lang: 'en' })
    usePlayStore.getState().move('e2', 'e4')
    await settle(() => usePlayStore.getState().judgement !== null)
    expect(usePlayStore.getState().judgement).toMatchObject({ san: 'e4', kind: 'book', opening: "King's Pawn Game (B00)" })
    vi.unstubAllGlobals()
  })

  it('out of the book, the engine rates the move: a move that drops the queen is a blunder', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))
    // After 2. Qg4?? the queen hangs to ...d5/...Nf6: +9 for Black (the side to move).
    setPlayRuntime({ analyse: vi.fn(async (fen: string) => (fen.startsWith('rnbqkbnr/pppp1ppp/8/4p3/4P1Q1')
      ? [{ idx: 1, pv: ['d7d5'], scoreCp: 900, depth: 10 }]
      : [{ idx: 1, pv: ['g1f3'], scoreCp: 40, depth: 10 }])) as never })
    usePlayStore.getState().start({ mode: 'human', color: 'white', strength: 3, lang: 'en' })
    usePlayStore.getState().move('e2', 'e4')
    usePlayStore.getState().move('e7', 'e5')
    usePlayStore.getState().move('d1', 'g4')
    await settle(() => usePlayStore.getState().judgement?.san === 'Qg4')
    expect(usePlayStore.getState().judgement).toMatchObject({ san: 'Qg4', kind: 'blunder' })
    vi.unstubAllGlobals()
  })
})

describe('a Lichess game stays the one on Lichess', () => {
  const line = (o: unknown) => new Response(`${JSON.stringify(o)}\n`)
  type Push = (o: unknown) => void
  /** A stream the test writes to while the game goes on. */
  const live = () => {
    let push: Push = () => {}
    const body = new ReadableStream<Uint8Array>({ start: (c) => { push = (o) => c.enqueue(new TextEncoder().encode(`${JSON.stringify(o)}\n`)) } })
    return { response: new Response(body), push: (o: unknown) => push(o) }
  }
  const state = (moves: string) => ({ type: 'gameState', moves, status: 'started' })

  it('does not take a game that was already being played for the new one', async () => {
    const events = live()
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      if (url.includes('account/playing')) return line({ nowPlaying: [{ gameId: 'old1' }] })
      if (url.endsWith('stream/event')) return events.response
      if (url.includes('game/stream/')) return line({ type: 'gameFull', id: 'new1', white: {}, black: {}, state: state('') })
      return line({})
    }))
    usePlayStore.getState().start({ mode: 'lichess', color: 'white', strength: 3, lang: 'en', token: 'tok', clock: { minutes: 10, increment: 5 } })
    await settle(() => calls.some((c) => c.endsWith('stream/event')))
    events.push({ type: 'gameStart', game: { gameId: 'old1', color: 'black' } })
    await flush()
    expect(usePlayStore.getState().lichess).toBeNull()
    events.push({ type: 'gameStart', game: { gameId: 'new1', color: 'white' } })
    await settle(() => usePlayStore.getState().lichess !== null)
    expect(usePlayStore.getState().lichess?.gameId).toBe('new1')
    vi.unstubAllGlobals()
  })

  const playing = async (refuse = false) => {
    const game = live()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.endsWith('challenge/ai')) return line({ id: 'g9' })
      if (url.includes('game/stream/')) return game.response
      if (url.includes('/move/') && refuse) return new Response('{}', { status: 400 })
      return line({})
    }))
    usePlayStore.getState().start({ mode: 'lichess-ai', color: 'white', strength: 2, lang: 'en', token: 'tok', clock: { minutes: 10, increment: 5 } })
    await settle(() => usePlayStore.getState().lichess?.gameId === 'g9')
    return game
  }

  it('takes back a move Lichess refuses', async () => {
    await playing(true)
    usePlayStore.getState().move('e2', 'e4')
    await settle(() => usePlayStore.getState().error !== null)
    expect(usePlayStore.getState()).toMatchObject({ sans: [], status: 'playing', lastMove: null })
    expect(usePlayStore.getState().fen).toContain('PPPPPPPP/RNBQKBNR w')
    vi.unstubAllGlobals()
  })

  it('follows a takeback, but not a state older than my move', async () => {
    const game = await playing()
    game.push(state('e2e4 e7e5'))
    await settle(() => usePlayStore.getState().sans.length === 2)
    usePlayStore.getState().move('g1', 'f3')
    game.push(state('e2e4 e7e5'))
    await flush(); await flush()
    expect(usePlayStore.getState().sans).toEqual(['e4', 'e5', 'Nf3'])
    game.push(state('e2e4 e7e5 g1f3'))
    await flush(); await flush()
    game.push(state('e2e4'))
    await settle(() => usePlayStore.getState().sans.length === 1)
    expect(usePlayStore.getState()).toMatchObject({ sans: ['e4'], lastMove: { from: 'e2', to: 'e4' } })
    vi.unstubAllGlobals()
  })

  it('understands castling written as king to rook', async () => {
    const game = await playing()
    game.push(state('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1h1'))
    await settle(() => usePlayStore.getState().sans.length === 7)
    expect(usePlayStore.getState().sans.at(-1)).toBe('O-O')
    vi.unstubAllGlobals()
  })
})

describe('voice (S13)', () => {
  it('says only the opponent\'s moves when the voice is set to the opponent', async () => {
    const said: string[] = []
    setPlaySpeaker((text) => { said.push(text) })
    useSettingsStore.setState({ playVoice: 'opponent' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))
    usePlayStore.getState().start({ mode: 'engine', color: 'white', strength: 3, lang: 'en' })
    usePlayStore.getState().move('e2', 'e4')
    await settle(() => usePlayStore.getState().sans.length === 2)
    expect(said).toEqual(['pawn to e 5'])
    useSettingsStore.setState({ playVoice: 'none' })
    vi.unstubAllGlobals()
  })

  it('against an engine on the server: its moves come from the server (S23)', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => { calls.push(url); return new Response(JSON.stringify(url.includes('/api/engine/play') ? { move: 'e7e5' } : {}), { status: 200 }) }))
    usePlayStore.getState().start({ mode: 'server', serverEngine: 'maia-1500', color: 'white', strength: 3, lang: 'en' })
    usePlayStore.getState().move('e2', 'e4')
    await settle(() => usePlayStore.getState().sans.length === 2)
    expect(usePlayStore.getState().sans).toEqual(['e4', 'e5'])
    expect(calls.some((u) => u.startsWith('/api/engine/play?engine=maia-1500&fen='))).toBe(true)
    expect(usePlayStore.getState().players?.black.name).toBe('maia-1500')
    vi.unstubAllGlobals()
  })
})

describe('study tools while playing (S14)', () => {
  it('a repeated consecutive tutor comment is counted on the same line (S14.5)', () => {
    usePlayStore.getState().start({ mode: 'human', color: 'white', strength: 3, lang: 'en' })
    usePlayStore.getState().addNote('tutor', 'Chance: Nd5.')
    usePlayStore.getState().addNote('tutor', 'Chance: Nd5.')
    expect(usePlayStore.getState().log).toEqual([expect.objectContaining({ text: 'Chance: Nd5.', count: 2 })])
  })
  it('counts the thinking time of both players in an untimed game (S14.6)', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000)
    usePlayStore.getState().start({ mode: 'human', color: 'white', strength: 3, lang: 'en' })
    now.mockReturnValue(6000)
    usePlayStore.getState().move('e2', 'e4')
    now.mockReturnValue(9000)
    usePlayStore.getState().move('e7', 'e5')
    expect(usePlayStore.getState().think).toMatchObject({ white: 5000, black: 3000, turn: 'white', since: 9000 })
    now.mockRestore()
  })
  it('each note keeps its position, so its moves and squares can be shown on the board (S14.3)', () => {
    usePlayStore.getState().start({ mode: 'human', color: 'white', strength: 3, lang: 'en' })
    const s = usePlayStore.getState()
    s.move('e2', 'e4'); s.move('e7', 'e5'); s.move('g1', 'f3'); s.move('b8', 'c6'); s.move('f1', 'c4')
    const note = usePlayStore.getState().log.filter((n) => n.who === 'you').pop()!
    // The idea of a move is about the position before it.
    expect(note.fen).toBe('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3')
  })
  it('says the tutor ideas aloud when the voice is on (S14.3)', () => {
    const said: string[] = []
    setPlaySpeaker((text) => { said.push(text) })
    useSettingsStore.setState({ playVoice: 'both' })
    const s = usePlayStore.getState()
    s.start({ mode: 'human', color: 'white', strength: 3, lang: 'en' })
    s.move('e2', 'e4'); s.move('e7', 'e5'); s.move('g1', 'f3'); s.move('b8', 'c6'); s.move('f3', 'g5')
    expect(said.some((t) => /A free piece: Qxg5 wins the knight on g5/.test(t))).toBe(true)
    useSettingsStore.setState({ playVoice: 'none' })
  })
})
