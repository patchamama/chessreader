import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { Chess } from 'chess.js'
import { positionHash } from '@chess-ebook/chess-shared'
import PlayPage from './PlayPage'
import { setPlayRuntime, setPlaySpeaker, usePlayStore, type PlayMode } from './playStore'
import { usePlayPrefs } from './playPrefs'
import { clearPieceAnalysis } from './pieceAnalysis'
import { useSettingsStore } from '../../shared/settings/settingsStore'

vi.mock('../../shared/api/serverSession', () => ({ hasServerSession: () => false }))
vi.mock('../library/review/useMoveHints', () => ({ useMoveHints: () => ({}) }))
vi.mock('../library/commentdb/commentLookup', async (orig) => ({
  ...(await orig<typeof import('../library/commentdb/commentLookup')>()), lookupPositionComments: vi.fn(async () => []),
}))
const SEEN = ['f3', 'c4', 'f7', 'a2', 'h2', 'h3']
vi.mock('../../shared/chess/ChessBoard', () => ({
  default: ({ fen, onSquareClick, arrows, customSquareStyles, hideLabels, steps }: { steps?: { square: string; label: string }[]; fen: string; onSquareClick?: (s: string) => void; arrows?: { startSquare: string; endSquare: string }[]; customSquareStyles?: object; hideLabels?: boolean }) => hideLabels
    ? <div data-testid="thumb">{fen}</div>
    : (
      <div data-testid="board">
        {SEEN.map((s) => <button key={s} onClick={() => onSquareClick?.(s)}>sq-{s}</button>)}
        <span data-testid="board-arrows">{(arrows ?? []).map((a) => `${a.startSquare}${a.endSquare}`).join(',')}</span>
        <span data-testid="board-steps">{(steps ?? []).map((s) => `${s.label}${s.square}`).join(',')}</span>
        <span data-testid="board-squares">{Object.keys(customSquareStyles ?? {}).sort().join(',')}</span>
      </div>
    ),
}))

// 1. e4 e5 2. Nf3 d6 3. Bc4 Bg4: the knight on f3 is pinned; Légal's trap can be set.
const LEGAL = 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#'.split(' ')
const at = (n: number) => { const c = new Chess(); LEGAL.slice(0, n).forEach((m) => c.move(m)); return c }
const PIN = at(6).fen()
const keys = LEGAL.map((_, i) => positionHash(at(i).fen())).concat(positionHash(at(13).fen()))
const TRAP = { id: 'legal', title: "Légal's mate", category: '', opening: '', side: 'white', trapMove: 5, setup: 3, fall: 3, tactic: 2, themes: [], intro: 'The pin is false.', sans: LEGAL, keys, source: { title: '', author: null } }

const SCORES: Record<string, number> = { h2h3: 81, d2d4: 78, e1g1: 51, b1c3: 57, c4f7: -262 }
const analyse = vi.fn(async (fen: string, _depth: number, count: number) => {
  if (fen === PIN) return [['h2h3', 'g4h5'], ['d2d4', 'b8d7'], ['e1g1', 'g8f6']].slice(0, count).map((pv, i) => ({ idx: i + 1, pv, scoreCp: SCORES[pv[0]], depth: 12 }))
  // After one of my moves from the pin: its score for the opponent.
  for (const m of new Chess(PIN).moves({ verbose: true })) if (m.after === fen) return [{ idx: 1, pv: [m.san === 'Bxf7+' ? 'e8f7' : 'g8f6'], scoreCp: -(SCORES[m.from + m.to] ?? 40), depth: 6 }]
  return []
})
const flush = async () => { for (let i = 0; i < 12; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)) }) }
const open = async (mode: PlayMode = 'engine') => {
  render(<PlayPage />)
  await flush()
  act(() => usePlayStore.setState({ gameId: 7, status: 'playing', mode, color: 'white', fen: PIN, sans: LEGAL.slice(0, 6), lastMove: { from: 'c8', to: 'g4' } }))
  await flush()
}
const sq = (s: string) => fireEvent.click(screen.getByRole('button', { name: `sq-${s}` }))
const coach = () => screen.getByRole('region', { name: 'Coach' })

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('traps') ? new Response(JSON.stringify([TRAP])) : new Response('[]', { status: 404 })))
  useSettingsStore.getState().reset()
  useSettingsStore.setState({ language: 'en', playIdeas: true })
  setPlayRuntime({ analyse: analyse as never })
  usePlayStore.getState().reset()
  usePlayPrefs.getState().reset()
  clearPieceAnalysis()
})
afterEach(() => vi.unstubAllGlobals())

describe('the tutor board of the Play page', () => {
  it('shows the coach before the first game, and starts one with it', async () => {
    useSettingsStore.setState({ playIdeas: false })
    render(<PlayPage />)
    await flush()
    expect(coach()).toHaveTextContent('asks you before it tells you')
    fireEvent.click(within(coach()).getByRole('button', { name: 'All 4' }))
    expect(usePlayPrefs.getState().aids).toEqual(['question', 'zone', 'arrow', 'move'])
    fireEvent.click(within(coach()).getByRole('button', { name: 'Play with the coach' }))
    await flush()
    expect(usePlayStore.getState().status).not.toBe('idle')
    expect(useSettingsStore.getState().playIdeas).toBe(true)
    expect(coach()).toHaveTextContent('Moves to consider')
  })

  it('offers to bring the coach back when the ideas are off during a game', async () => {
    useSettingsStore.setState({ playIdeas: false })
    await open()
    expect(coach()).not.toHaveTextContent('Moves to consider')
    fireEvent.click(within(coach()).getByRole('button', { name: 'Turn the coach on' }))
    await flush()
    expect(coach()).toHaveTextContent('Moves to consider')
  })

  it('has no coach between two people at one board', async () => {
    await open('human')
    expect(screen.queryByRole('region', { name: 'Coach' })).toBeNull()
  })

  it('asks a question; the cards wait for the answer, given by touching the board (S3)', async () => {
    await open()
    expect(coach()).toHaveTextContent('cannot move freely')
    // The pattern of the last move ("Pin") would tell the answer.
    expect(screen.queryByTestId('move-themes')).toBeNull()
    expect(screen.queryAllByTestId('candidate')).toHaveLength(0)
    sq('a2')
    expect(coach()).toHaveTextContent('That one can move.')
    expect(screen.queryAllByTestId('candidate')).toHaveLength(0)
    sq('f3')
    expect(coach()).toHaveTextContent('pinned by the bishop on g4')
    expect(screen.getByTestId('move-themes')).toBeInTheDocument()
    expect(screen.getAllByTestId('candidate').map((c) => c.dataset.san)).toEqual(['Nc3', 'h3', 'd4', 'O-O'])
  })
  it('says the question aloud, then what answers it, and never the answer before (S3)', async () => {
    const said: string[] = []
    setPlaySpeaker((text) => { said.push(text) })
    useSettingsStore.setState({ playVoice: 'both' })
    await open()
    act(() => usePlayStore.getState().addNote('tutor', 'The pin on f3 costs a pawn.', PIN))
    await flush()
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('cannot move freely')
    sq('a2')
    expect(said[1]).toContain('That one can move.')
    sq('f3')
    expect(said[2]).toContain('pinned by the bishop on g4')
    expect(said).toHaveLength(3)
  })
  it('the cards can be asked for without answering, and come at once with the question off', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Show them now' }))
    expect(screen.getAllByTestId('candidate')).toHaveLength(4)
  })
  it('the four helps work one by one or all together, and are remembered (S3)', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }))
    expect(screen.getByTestId('board-arrows')).toHaveTextContent('')
    fireEvent.click(screen.getByRole('button', { name: 'Area' }))
    expect(screen.getByTestId('board-squares')).toHaveTextContent('d1,e2,f3,g4')
    fireEvent.click(screen.getByRole('button', { name: 'Arrow' }))
    expect(screen.getByTestId('board-arrows')).toHaveTextContent('g4d1')
    fireEvent.click(screen.getByRole('button', { name: 'All 4' }))
    expect(usePlayPrefs.getState().aids).toEqual(['question', 'zone', 'arrow', 'move'])
    expect(screen.getByTestId('board-arrows')).toHaveTextContent('g4d1,h2h3')
    fireEvent.click(screen.getByRole('button', { name: 'All 4' }))
    expect(usePlayPrefs.getState().aids).toEqual(['question'])
  })
  it('layers add up on the board, each with its line; hovering a line shows only it (S1, S6)', async () => {
    await open()
    expect(screen.getByTestId('board-arrows')).toHaveTextContent('e1g1')
    fireEvent.click(screen.getByRole('button', { name: 'Dangers' }))
    fireEvent.click(screen.getByRole('button', { name: 'Attack' }))
    fireEvent.click(screen.getByRole('button', { name: 'Traps' }))
    const drawn = screen.getByTestId('board-arrows').textContent!.split(',')
    expect(drawn).toEqual(expect.arrayContaining(['g4d1', 'c4f7', 'e8f7', 'b1c3', 'e1g1']))
    fireEvent.mouseEnter(screen.getByTestId('layer-attack'))
    expect(screen.getByTestId('board-arrows')).toHaveTextContent(/^c4f7,e8f7$/)
    fireEvent.mouseLeave(screen.getByTestId('layer-attack'))
    expect(screen.getByTestId('board-arrows').textContent!.split(',')).toHaveLength(5)
  })
  it('a plan of several moves is numbered on the board and in its line (S11)', async () => {
    await open()
    expect(screen.getByTestId('board-steps')).toHaveTextContent('1g1,2c3')
    expect(screen.getByTestId('steps-plan')).toHaveTextContent('1. O-O2. Nc3')
    fireEvent.click(screen.getByRole('button', { name: 'Plan' }))
    expect(screen.getByTestId('board-steps')).toBeEmptyDOMElement()
  })
  it('seeing the line of a card draws my moves of it in order, one card at a time (S11)', async () => {
    await open()
    sq('f3')
    const [trap, h3] = screen.getAllByTestId('candidate')
    fireEvent.click(within(trap).getByRole('button', { name: 'See the line' }))
    expect(screen.getByTestId('board-steps')).toHaveTextContent('1c3,2e5,3f7,4d5')
    expect(screen.getByTestId('board-arrows')).toHaveTextContent('b1c3,f3e5,c4f7,c3d5')
    fireEvent.click(within(h3).getByRole('button', { name: 'See the line' }))
    // One move of mine only: an arrow without a number.
    expect(screen.getByTestId('board-arrows')).toHaveTextContent(/^h2h3$/)
    expect(screen.getByTestId('board-steps')).toBeEmptyDOMElement()
    expect(within(trap).getByRole('button', { name: 'See the line' })).toBeInTheDocument()
    fireEvent.click(within(h3).getByRole('button', { name: 'Hide the line' }))
    expect(screen.getByTestId('board-steps')).toHaveTextContent('1g1,2c3')
  })
  it('choosing the trap plays its move and follows it; leaving the line says so (S2)', async () => {
    await open()
    sq('f3')
    const move = vi.spyOn(usePlayStore.getState(), 'move').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Follow this plan' }))
    expect(move).toHaveBeenCalledWith('b1', 'c3', undefined)
    act(() => usePlayStore.setState({ fen: at(8).fen(), sans: LEGAL.slice(0, 8) }))
    await flush()
    expect(coach()).toHaveTextContent("Following the trap: Légal's mate")
    const c = at(7); c.move('Nf6')
    act(() => usePlayStore.setState({ fen: c.fen(), sans: [...LEGAL.slice(0, 7), 'Nf6'] }))
    await flush()
    expect(coach()).toHaveTextContent("The game left the trap Légal's mate")
    move.mockRestore()
  })
  it('holds a blunder once with the reply it allows; it can be taken back or played (S4)', async () => {
    await open()
    const move = vi.spyOn(usePlayStore.getState(), 'move').mockReturnValue(true)
    sq('c4'); sq('f7')
    expect(move).not.toHaveBeenCalled()
    expect(coach()).toHaveTextContent('Did you see what this move allows?')
    expect(coach()).toHaveTextContent('Kxf7')
    fireEvent.click(screen.getByRole('button', { name: 'Take it back' }))
    expect(coach()).not.toHaveTextContent('Did you see')
    sq('c4'); sq('f7')
    fireEvent.click(screen.getByRole('button', { name: 'Play it anyway' }))
    expect(move).toHaveBeenCalledWith('c4', 'f7', undefined)
    move.mockClear()
    fireEvent.click(screen.getByLabelText('Warn me before a blunder'))
    sq('c4'); sq('f7')
    expect(move).toHaveBeenCalledWith('c4', 'f7', undefined)
    move.mockRestore()
  })
  it('a sound move is never held', async () => {
    await open()
    const move = vi.spyOn(usePlayStore.getState(), 'move').mockReturnValue(true)
    sq('h2'); sq('h3')
    expect(move).toHaveBeenCalledWith('h2', 'h3', undefined)
    move.mockRestore()
  })
  it('works in the Lichess modes, and not between two people at one board (S8)', async () => {
    await open('lichess')
    expect(coach()).toHaveTextContent('cannot move freely')
    act(() => usePlayStore.setState({ mode: 'human' }))
    await flush()
    expect(screen.queryByRole('region', { name: 'Coach' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Board layers' })).toBeNull()
  })
  it('switching the ideas off rests the coach', async () => {
    useSettingsStore.setState({ playIdeas: false })
    await open()
    expect(coach()).toHaveTextContent('The coach is off in this game.')
  })
  it('the moves played: in line or by move, remembered (S7)', async () => {
    await open()
    const history = screen.getByTestId('game-history')
    fireEvent.click(within(history).getByRole('button', { name: 'By move' }))
    expect(usePlayPrefs.getState().historyRows).toBe(true)
    expect(within(history).getAllByRole('listitem')).toHaveLength(3)
  })
  it('at the end, up to three key moments: my worst moves, not the opponent\'s (S9)', async () => {
    await open()
    act(() => usePlayStore.setState({ status: 'over', result: 'Checkmate.', judgements: [
      { ply: 1, san: 'e4', kind: 'book', loss: 0 }, { ply: 3, san: 'Nf3', kind: 'mistake', loss: 22 }, { ply: 5, san: 'Bc4', kind: 'blunder', loss: 40 }, { ply: 6, san: 'Bg4', kind: 'blunder', loss: 60 },
    ] }))
    const review = screen.getByTestId('key-moments')
    expect(review.textContent).toMatch(/Bc4.*Nf3/)
    expect(review).not.toHaveTextContent('Bg4')
    expect(review).not.toHaveTextContent('e4')
  })
})
