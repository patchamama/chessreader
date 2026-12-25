import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import ChessBoard from './ChessBoard'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const steps = [{ square: 'f3', label: '1', color: '#3b82f6' }, { square: 'c4', label: '2', color: '#3b82f6' }]

describe('ChessBoard step numbers', () => {
  it('puts each number on its square, on either side of the board, without catching clicks', () => {
    const { rerender } = render(<ChessBoard fen={START} orientation="white" steps={steps} />)
    const marks = screen.getAllByTestId('step-mark')
    expect(marks.map((m) => m.textContent)).toEqual(['1', '2'])
    expect(marks[0]).toHaveStyle({ left: '62.5%', top: '62.5%' })
    expect(marks[0].className).toContain('pointer-events-none')
    rerender(<ChessBoard fen={START} orientation="black" steps={steps} />)
    expect(screen.getAllByTestId('step-mark')[0]).toHaveStyle({ left: '25%', top: '25%' })
  })
  it('a board without steps has no marks', () => {
    render(<ChessBoard fen={START} orientation="white" />)
    expect(screen.queryByTestId('step-mark')).toBeNull()
  })
})
