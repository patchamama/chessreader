import type { Lang } from '@chess-ebook/chess-shared'
import type { CueBoard } from '../../library/narration/cueStyles'
import type { TutorBoard } from './stepMarks'
import { ideaCues, ideaSegments } from '../ideaCues'
import { HoverMove } from './HoverMove'

const hasCue = (b: CueBoard) => b.arrows.length > 0 || Object.keys(b.squareStyles).length > 0

/**
 * What the tutor says, tied to the board: hovering the line draws all it names
 * (or `lineCue`, when given); hovering a square, a piece or a move draws just
 * that, and a move also shows its position in a thumbnail.
 */
export function TutorText({ text, fen, lang, onCue, lineCue, orientation, className, testId }: {
  text: string; fen: string; lang: Lang; onCue: (cue: TutorBoard | null) => void; lineCue?: TutorBoard
  orientation?: 'white' | 'black'; className?: string; testId?: string
}) {
  const whole = () => { const b = lineCue ?? ideaCues(text, fen, lang); onCue(hasCue(b) ? b : null) }
  return (
    <span data-testid={testId} className={className} onMouseEnter={whole} onMouseLeave={() => onCue(null)}>
      {ideaSegments(text, fen, lang).map((s, i) => {
        const enter = () => { if (s.board && hasCue(s.board)) onCue(s.board) }
        if (s.move) return <HoverMove key={i} position={s.move} orientation={orientation} className="font-semibold" onEnter={enter} onLeave={whole}>{s.text}</HoverMove>
        if (s.board) {
          return (
            <span key={i} tabIndex={0} className="cursor-help underline decoration-dotted underline-offset-2"
              onMouseEnter={enter} onMouseLeave={whole} onFocus={enter} onBlur={() => onCue(null)}>{s.text}</span>
          )
        }
        return <span key={i}>{s.text}</span>
      })}
    </span>
  )
}
