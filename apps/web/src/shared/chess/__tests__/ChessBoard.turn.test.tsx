import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import ChessBoard from '../ChessBoard'

const WHITE = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1'
const BLACK = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'

describe('ChessBoard thumbnails: side to move', () => {
  it('shows a small white disc in the bottom-right corner when White is to move', () => {
    render(<ChessBoard fen={WHITE} orientation="white" hideLabels />)
    const m = screen.getByTestId('turn-marker')
    expect(m).toHaveAttribute('data-turn', 'w')
    expect(m.className).toContain('bottom-')
    expect(m.className).toContain('right-')
  })

  it('shows a black disc when Black is to move', () => {
    render(<ChessBoard fen={BLACK} orientation="black" hideLabels />)
    expect(screen.getByTestId('turn-marker')).toHaveAttribute('data-turn', 'b')
  })

  it('can be asked for on a full board and is not drawn there by default', () => {
    const { rerender } = render(<ChessBoard fen={WHITE} orientation="white" />)
    expect(screen.queryByTestId('turn-marker')).toBeNull()
    rerender(<ChessBoard fen={WHITE} orientation="white" showTurn />)
    expect(screen.getByTestId('turn-marker')).toBeInTheDocument()
  })

  it('is left out when the FEN has no side-to-move field', () => {
    render(<ChessBoard fen="8/8/8/8/8/8/8/K6k" orientation="white" hideLabels />)
    expect(screen.queryByTestId('turn-marker')).toBeNull()
  })
})
