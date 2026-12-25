import { useState, type CSSProperties, type ReactNode, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import ChessBoardThemed from '../../../shared/chess/ChessBoard'
import { CapturedBadge } from '../../../shared/chess/CapturedBadge'
import type { LinePosition } from '../../../shared/chess/playLine'
import { useSettingsStore } from '../../../shared/settings/settingsStore'

const WIDTH = 184

/** A move in a text: hovering, focusing or tapping it shows the position after it (when thumbnails are on in Settings). */
export function HoverMove({ position, orientation = 'white', className = '', style, onEnter, onLeave, children }: {
  position: LinePosition; orientation?: 'white' | 'black'; className?: string; style?: CSSProperties
  onEnter?: () => void; onLeave?: () => void; children: ReactNode
}) {
  const thumbs = useSettingsStore((s) => s.diagramEvalThumbs)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)
  const show = (e: SyntheticEvent<HTMLElement>) => {
    onEnter?.()
    if (!thumbs) return
    const r = e.currentTarget.getBoundingClientRect()
    const left = Math.max(8, Math.min(window.innerWidth - WIDTH - 8, r.left + r.width / 2 - WIDTH / 2))
    setAt({ left, top: r.top > WIDTH + 12 ? r.top - WIDTH - 8 : r.bottom + 8 })
  }
  const hide = () => { setAt(null); onLeave?.() }
  return (
    <>
      <span tabIndex={0} data-move-thumb style={style} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}
        className={`cursor-help rounded underline decoration-dotted underline-offset-2 hover:bg-current/10 ${className}`}>{children}</span>
      {/* Outside the text: a board cannot live inside a paragraph, nor be cut by a scrolling panel. */}
      {at && createPortal(
        <span className="pointer-events-none fixed z-50 block overflow-hidden rounded-lg border border-slate-300 bg-white shadow-xl" style={{ ...at, width: WIDTH }}>
          <span className="relative block">
            <ChessBoardThemed fen={position.fen} orientation={orientation} lastMove={{ from: position.from, to: position.to }} hideLabels />
            <CapturedBadge piece={position.captured} />
          </span>
        </span>,
        document.body,
      )}
    </>
  )
}
