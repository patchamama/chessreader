import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { EngineLinesState } from '../../../shared/stockfish/useEngineLines'
import { EngineEvalPanel } from './EngineEvalPanel'
import { useSettingsStore } from '../../../shared/settings/settingsStore'

let mockState: EngineLinesState

const FEN_WHITE = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('EngineEvalPanel', () => {
  beforeEach(() => {
    useSettingsStore.setState({ language: 'en', notationStyle: 'figurine' })
    mockState = {
      lines: [
        {
          idx: 1,
          pv: ['e2e4', 'e7e5', 'g1f3'],
          scoreCp: 1211,
          depth: 19,
          nodes: 57289,
          nps: 526000,
          time: 109,
        },
      ],
      loading: false,
      depth: 19,
      nodes: 57289,
      nps: 526000,
      time: 109,
      bestMove: 'e2e4',
    }
  })

  it('renders the engine label and the formatted info line', () => {
    render(<EngineEvalPanel fen={FEN_WHITE} onPlayLine={vi.fn()} engine={mockState} />)
    expect(screen.getByText(/Stockfish 18 lite:/i)).toBeInTheDocument()
    // Score, depth, nodes, nps, time tokens all present.
    expect(screen.getByText(/\(12\.11\)/)).toBeInTheDocument()
    expect(screen.getByText(/d=19/)).toBeInTheDocument()
    expect(screen.getByText(/n=57289/)).toBeInTheDocument()
    expect(screen.getByText(/nps=526K/)).toBeInTheDocument()
    expect(screen.getByText(/time:0s/)).toBeInTheDocument()
  })

  it('renders the PV with figurine glyphs as clickable buttons', () => {
    render(<EngineEvalPanel fen={FEN_WHITE} onPlayLine={vi.fn()} engine={mockState} />)
    // First white move e4, then black e5, then white Nf3 → figurine knight.
    expect(screen.getByRole('button', { name: '1. e4' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /♞f3/ })).toBeInTheDocument()
  })

  it('plays the line up to the clicked move, not that move alone', () => {
    const onPlayLine = vi.fn()
    render(<EngineEvalPanel fen={FEN_WHITE} onPlayLine={onPlayLine} engine={mockState} />)
    fireEvent.click(screen.getByRole('button', { name: '1. e4' }))
    expect(onPlayLine).toHaveBeenCalledWith(['e2e4'])
    fireEvent.click(screen.getByRole('button', { name: /♞f3/ }))
    expect(onPlayLine).toHaveBeenLastCalledWith(['e2e4', 'e7e5', 'g1f3'])
  })

  it('gives the score from White\'s side when Black is to move', () => {
    mockState = { ...mockState, lines: [{ idx: 1, pv: ['e7e5'], scoreCp: -24, depth: 19 }] }
    render(<EngineEvalPanel fen="rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1" onPlayLine={vi.fn()} engine={mockState} />)
    expect(screen.getByText('(0.24)')).toBeInTheDocument()
  })

  it('shows a loading hint and nothing else while analysing with no lines yet', () => {
    mockState = { lines: [], loading: true, depth: 0 }
    render(<EngineEvalPanel fen={FEN_WHITE} onPlayLine={vi.fn()} engine={mockState} />)
    expect(screen.getByText(/Stockfish 18 lite:/i)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('writes the PV with the letters of the language when letters are chosen (S12)', () => {
    useSettingsStore.setState({ language: 'es', notationStyle: 'letters' })
    render(<EngineEvalPanel fen={FEN_WHITE} onPlayLine={vi.fn()} engine={mockState} />)
    expect(screen.getByRole('button', { name: '2. Cf3' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /♞/ })).toBeNull()
  })
})
