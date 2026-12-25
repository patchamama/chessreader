import { Chessboard } from 'react-chessboard'
import type { Arrow } from 'react-chessboard'
import type { CSSProperties } from 'react'
import { useSettingsStore, BOARD_THEMES } from '../settings/settingsStore'
import { getPieceSet } from './pieces'

export interface LastMove {
  from: string
  to: string
}

/** The order of a move in a plan, written on the square it goes to. */
export interface StepMark { square: string; label: string; color: string }

interface ChessBoardProps {
  fen: string
  orientation: 'white' | 'black'
  lastMove?: LastMove | null
  /** Drawn arrows (controlled). */
  arrows?: Arrow[]
  /** Allow the user to drag-draw arrows on the board. */
  allowDrawingArrows?: boolean
  /** Colour of the arrows the user draws (Shift: green, Ctrl: red, as on Lichess). */
  arrowColor?: string
  /** Fired when the user adds/removes an arrow. */
  onArrowsChange?: (arrows: Arrow[]) => void
  /** Extra square styles (e.g. annotation highlights), merged AFTER lastMove. */
  customSquareStyles?: Record<string, CSSProperties>
  /** Fired when a square is clicked (used by highlight/eraser tools AND click-to-move). */
  onSquareClick?: (square: string) => void
  /** Enable drag-to-move. */
  allowDragging?: boolean
  /** Drag completion handler; return true to accept the move. */
  onPieceDrop?: (from: string, to: string) => boolean
  /** The selected source square (click-to-move) to highlight. */
  selectedSquare?: string | null
  /** Legal destination squares to highlight as move dots. */
  legalTargets?: string[]
  /** Force-hide coordinate labels regardless of the global setting (thumbnails). */
  hideLabels?: boolean
  /** Draw a small disc in the bottom-right corner for the side to move (default: on for thumbnails). */
  showTurn?: boolean
  /** Numbers over the squares: the order of the moves of a plan. */
  steps?: StepMark[]
}

/** react-chessboard's arrow look, with our colour for the arrows the user draws. */
const ARROW_OPTIONS = {
  secondaryColor: '#16a34a', tertiaryColor: '#dc2626',
  arrowLengthReducerDenominator: 8, sameTargetArrowLengthReducerDenominator: 4, arrowWidthDenominator: 5,
  activeArrowWidthMultiplier: 0.9, opacity: 0.8, activeOpacity: 0.5, arrowStartOffset: 0,
}

const HIGHLIGHT_STYLE: CSSProperties = {
  backgroundColor: 'rgba(255, 214, 10, 0.5)',
}

// Subtle corner-dot highlight used when "full square highlight" is OFF.
const DOT_HIGHLIGHT_STYLE: CSSProperties = {
  background:
    'radial-gradient(circle at 50% 50%, rgba(255,214,10,0.85) 12%, transparent 16%)',
}

const SELECTED_STYLE: CSSProperties = {
  backgroundColor: 'rgba(56, 142, 255, 0.45)',
}

// A small centred dot marking a legal destination.
const TARGET_STYLE: CSSProperties = {
  background:
    'radial-gradient(circle, rgba(56,142,255,0.55) 22%, transparent 24%)',
}

export default function ChessBoard({
  fen,
  orientation,
  lastMove,
  arrows,
  allowDrawingArrows,
  arrowColor,
  onArrowsChange,
  customSquareStyles,
  onSquareClick,
  allowDragging,
  onPieceDrop,
  selectedSquare,
  legalTargets,
  hideLabels,
  showTurn,
  steps,
}: ChessBoardProps) {
  const boardTheme = useSettingsStore((s) => s.boardTheme)
  const pieceTheme = useSettingsStore((s) => s.pieceTheme)
  const showBoardLabels = useSettingsStore((s) => s.showBoardLabels) && !hideLabels
  const fullSquareHighlight = useSettingsStore((s) => s.fullSquareHighlight)
  const theme = BOARD_THEMES[boardTheme]
  const pieces = getPieceSet(pieceTheme)

  const lastMoveStyle = fullSquareHighlight ? HIGHLIGHT_STYLE : DOT_HIGHLIGHT_STYLE

  const squareStyles: Record<string, CSSProperties> = {}
  if (lastMove) {
    squareStyles[lastMove.from] = lastMoveStyle
    squareStyles[lastMove.to]   = lastMoveStyle
  }
  if (customSquareStyles) {
    for (const [sq, style] of Object.entries(customSquareStyles)) {
      squareStyles[sq] = { ...squareStyles[sq], ...style }
    }
  }
  // Click-to-move overlays (drawn on top of last-move / annotations).
  if (selectedSquare) {
    squareStyles[selectedSquare] = { ...squareStyles[selectedSquare], ...SELECTED_STYLE }
  }
  if (legalTargets) {
    for (const sq of legalTargets) {
      squareStyles[sq] = { ...squareStyles[sq], ...TARGET_STYLE }
    }
  }

  const side = fen.split(' ')[1]
  const turn = (showTurn ?? !!hideLabels) && (side === 'w' || side === 'b') ? side : null

  const board = (
    <Chessboard
      options={{
        position: fen,
        boardOrientation: orientation,
        squareStyles,
        allowDragging: allowDragging ?? false,
        showAnimations: false,
        allowDrawingArrows: allowDrawingArrows ?? false,
        ...(arrowColor ? { arrowOptions: { ...ARROW_OPTIONS, color: arrowColor } } : {}),
        ...(arrows ? { arrows } : {}),
        ...(onArrowsChange ? { onArrowsChange: ({ arrows }) => onArrowsChange(arrows) } : {}),
        ...(onSquareClick ? { onSquareClick: ({ square }) => onSquareClick(square) } : {}),
        ...(onPieceDrop
          ? {
              onPieceDrop: ({ sourceSquare, targetSquare }) =>
                targetSquare ? onPieceDrop(sourceSquare, targetSquare) : false,
            }
          : {}),
        lightSquareStyle: { backgroundColor: theme.light },
        darkSquareStyle:  { backgroundColor: theme.dark },
        showNotation: showBoardLabels,
        ...(pieces ? { pieces } : {}),
      }}
    />
  )
  if (!turn && !steps?.length) return board
  // Who is to move: a small disc on the bottom-right corner, ringed in the opposite colour.
  return (
    <div className="relative">
      {board}
      {steps?.map(({ square, label, color }) => {
        const file = square.charCodeAt(0) - 97
        const rank = Number(square[1]) - 1
        const [col, row] = orientation === 'white' ? [file, 7 - rank] : [7 - file, rank]
        return (
          <span key={`${square}-${label}`} data-testid="step-mark" className="pointer-events-none absolute z-30 flex h-[12.5%] w-[12.5%] items-start justify-end p-[0.4%]"
            style={{ left: `${col * 12.5}%`, top: `${row * 12.5}%` }}>
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white px-0.5 text-xs font-bold leading-none text-white shadow" style={{ background: color }}>{label}</span>
          </span>
        )
      })}
      {turn && <span
        data-testid="turn-marker"
        data-turn={turn}
        title={turn === 'w' ? 'White to move' : 'Black to move'}
        className={`pointer-events-none absolute bottom-0.5 right-0.5 h-2.5 w-2.5 rounded-full border ${
          turn === 'w' ? 'border-black bg-white' : 'border-white bg-black'
        }`}
      />}
    </div>
  )
}
