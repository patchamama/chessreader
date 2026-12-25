import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { TutorText } from './TutorText'
import { GameHistory } from './GameHistory'
import { useSettingsStore } from '../../../shared/settings/settingsStore'

vi.mock('../../../shared/chess/ChessBoard', () => ({ default: ({ fen, lastMove }: { fen: string; lastMove?: { from: string; to: string } }) => <div data-testid="thumb">{fen} {lastMove?.from}{lastMove?.to}</div> }))
const PIN = 'rn1qkbnr/ppp2ppp/3p4/4p3/2B1P1b1/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 4'
afterEach(() => useSettingsStore.getState().reset())

describe('tutor text (S5, S6)', () => {
  it('a move shows its thumbnail and its arrow on the board', () => {
    const onCue = vi.fn()
    render(<TutorText text="Axf7+ entrega el alfil." fen={PIN} lang="es" onCue={onCue} />)
    fireEvent.mouseEnter(screen.getByText('Axf7+'))
    expect(screen.getByTestId('thumb')).toHaveTextContent('c4f7')
    expect(onCue.mock.lastCall![0].arrows[0]).toMatchObject({ startSquare: 'c4', endSquare: 'f7' })
    fireEvent.mouseLeave(screen.getByText('Axf7+'))
    expect(screen.queryByTestId('thumb')).toBeNull()
  })
  it('a move that answers the one before shows the position after both', () => {
    render(<TutorText text="Axf7+ Rxf7 y nada." fen={PIN} lang="es" onCue={() => {}} />)
    fireEvent.mouseEnter(screen.getByText('Rxf7'))
    expect(screen.getByTestId('thumb')).toHaveTextContent(/ppp2kpp.*e8f7/)
  })
  it('the whole line draws everything it names; leaving it clears the board', () => {
    const onCue = vi.fn()
    render(<TutorText text="f7 solo tiene un defensor: el rey de e8." fen={PIN} lang="es" onCue={onCue} testId="line" />)
    fireEvent.mouseEnter(screen.getByTestId('line'))
    expect(Object.keys(onCue.mock.lastCall![0].squareStyles)).toEqual(expect.arrayContaining(['f7', 'e8']))
    fireEvent.mouseLeave(screen.getByTestId('line'))
    expect(onCue).toHaveBeenLastCalledWith(null)
  })
  it('no thumbnails when they are off in Settings', () => {
    useSettingsStore.setState({ diagramEvalThumbs: false })
    render(<TutorText text="Axf7+ entrega." fen={PIN} lang="es" onCue={() => {}} />)
    fireEvent.mouseEnter(screen.getByText('Axf7+'))
    expect(screen.queryByTestId('thumb')).toBeNull()
  })
})

describe('game history (S7)', () => {
  const props = { sans: ['e4', 'e5', 'Nf3'], kinds: new Map(), lang: 'es' as const, orientation: 'white' as const }
  it('in one line, or a row for each move number; each move with its thumbnail', () => {
    const onRows = vi.fn()
    const { rerender } = render(<GameHistory {...props} rows={false} onRows={onRows} />)
    expect(screen.getByTestId('game-history')).toHaveTextContent('1. e4 e5 2. Cf3')
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Por jugada' }))
    expect(onRows).toHaveBeenCalledWith(true)
    rerender(<GameHistory {...props} rows onRows={onRows} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    fireEvent.mouseEnter(screen.getByText('Cf3'))
    expect(screen.getByTestId('thumb')).toHaveTextContent('g1f3')
  })
  it('is not shown before the first move', () => {
    render(<GameHistory {...props} sans={[]} rows={false} onRows={() => {}} />)
    expect(screen.queryByTestId('game-history')).toBeNull()
  })
})
