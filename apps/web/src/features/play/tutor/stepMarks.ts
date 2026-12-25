import type { StepMark } from '../../../shared/chess/ChessBoard'
import type { LinePosition } from '../../../shared/chess/playLine'
import type { CueBoard } from '../../library/narration/cueStyles'

/** What the tutor draws: squares and arrows, and the order of the moves when they are a plan. */
export type TutorBoard = CueBoard & { steps?: StepMark[] }

/** The order of a plan on the squares its moves go to; a square used twice shows both numbers. One move has no order. */
export function stepMarks(steps: Pick<LinePosition, 'to'>[], color: string): StepMark[] {
  if (steps.length < 2) return []
  const labels = new Map<string, string[]>()
  steps.forEach(({ to }, i) => labels.set(to, [...(labels.get(to) ?? []), String(i + 1)]))
  return [...labels].map(([square, n]) => ({ square, label: n.join('·'), color }))
}
