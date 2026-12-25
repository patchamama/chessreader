import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess, type Square } from 'chess.js'
import { positionHash, winPercent, type BoardCue, type CueRole, type Lang } from '@chess-ebook/chess-shared'
import { playLine } from '../../../shared/chess/playLine'
import { CUE_COLORS, cuesToBoard } from '../../library/narration/cueStyles'
import type { Trap } from '../../training/traps'
import type { PieceMove } from '../pieceAnalysis'
import { AIDS, usePlayPrefs } from '../playPrefs'
import { playAnalyse, usePlayStore } from '../playStore'
import { findCandidates, type Candidate } from './candidates'
import { coachQuestion, layersFor, LAYERS } from './coachPosition'
import { stepMarks, type TutorBoard } from './stepMarks'

/** Winning chances (0–100) a move must throw away to be held: a mistake or worse. */
const BRAKE_LOSS = 20
/** Moves of mine drawn from a card's line: more would cover the board. */
const LINE_STEPS = 4

export interface HeldMove { fen: string; from: string; to: string; promotion?: string; san: string; reply: string }
export interface FollowedTrap { trap: Trap; ply: number; state: 'on' | 'off' | 'done' }

const cueOf = (label: string, arrows: [string, string, CueRole][], squares: [string, CueRole][] = []): BoardCue => ({
  kind: 'relation', label, start: 0, end: 0,
  arrows: arrows.map(([from, to, role]) => ({ from, to, role })),
  squares: squares.map(([square, role]) => ({ square, role })),
})

const win = (cp: number) => winPercent({ cp })
type Owner = 'mine' | 'theirs' | 'empty'

/**
 * The coach during a game: its question and whether it was answered, the cards,
 * the layers and helps drawn on the board, the trap being followed and the
 * blunder held before it is played. `scores` are the moves already analysed.
 */
export function useCoach({ on, myTurn, lang, traps, scores }: {
  on: boolean; myTurn: boolean; lang: Lang; traps: Trap[]; scores: Record<string, PieceMove[]>
}) {
  const { fen, color: me, gameId } = usePlayStore()
  const { layers: activeLayers, aids, brake } = usePlayPrefs()
  const active = on && myTurn

  const [found, setFound] = useState<{ fen: string; cards: Candidate[] } | null>(null)
  useEffect(() => {
    if (!active) return
    let live = true
    void findCandidates({ analyse: playAnalyse, fen, sans: usePlayStore.getState().sans, me, lang, traps })
      .then((cards) => { if (live) setFound({ fen, cards }) }, () => undefined)
    return () => { live = false }
  }, [active, fen, me, lang, traps])
  const cards = useMemo(() => (active && found?.fen === fen ? found.cards : null), [active, found, fen])
  const best = useMemo(() => (cards ? [...cards].sort((a, b) => b.cp - a.cp) : []), [cards])

  const layers = useMemo(() => (active ? layersFor({ fen, me, lang, traps }) : {}), [active, fen, me, lang, traps])

  // The question asked on my previous turn is not asked again on this one.
  const asked = useRef<{ fen: string; key: string; before?: string } | null>(null)
  const question = useMemo(() => {
    if (!active) return null
    const last = asked.current
    return coachQuestion({ fen, me, lang, good: best.map((c) => c.uci), skip: last?.fen === fen ? last.before : last?.key })
  }, [active, fen, me, lang, best])
  useEffect(() => {
    if (!question) return
    const last = asked.current
    asked.current = { fen, key: question.key, before: last?.fen === fen ? last.before : last?.key }
  }, [question, fen])

  const [reply, setReply] = useState<{ fen: string; right: boolean } | null>(null)
  const [shown, setShown] = useState<string | null>(null)
  const [lineOf, setLineOf] = useState<{ fen: string; san: string } | null>(null)
  const [held, setHeld] = useState<HeldMove | null>(null)
  const [follow, setFollow] = useState<{ trap: Trap; from: string; off?: string } | null>(null)
  useEffect(() => { asked.current = null; setReply(null); setShown(null); setLineOf(null); setHeld(null); setFollow(null) }, [gameId])

  const answer = reply?.fen === fen ? (reply.right ? 'right' : 'wrong') : null
  const asking = aids.includes('question') && !!question && answer !== 'right' && shown !== fen
  // Without an answer yet, a position whose question is still being looked for keeps its cards hidden too.
  const open = active && !asking && (question !== null || cards !== null)

  /** A touched square may answer the question; a piece picked just to move it does not. */
  const touch = (square: string) => {
    if (!asking || !question) return
    if (question.answers.includes(square)) { setReply({ fen, right: true }); return }
    const chess = new Chess(fen)
    const owner = (s: string): Owner => {
      const p = chess.get(s as Square)
      return !p ? 'empty' : p.color === (me === 'white' ? 'w' : 'b') ? 'mine' : 'theirs'
    }
    if (question.key.startsWith('mateThreat') || question.answers.some((s) => owner(s) === owner(square))) setReply({ fen, right: false })
  }

  /** True when the move is a blunder that was held; the same move is not judged twice. */
  const hold = (from: string, to: string, promotion?: string): boolean => {
    if (!active || !brake) return false
    const move = scores[from]?.find((m) => m.to === to)
    if (!move || !move.reply) return false
    const top = Math.max(...Object.values(scores).flat().map((m) => m.cp))
    if (win(top) - win(move.cp) < BRAKE_LOSS) return false
    setHeld({ fen, from, to, promotion, san: move.san, reply: move.reply })
    return true
  }
  const heldNow = active && held?.fen === fen ? held : null

  const plyIn = (trap: Trap) => trap.keys.indexOf(positionHash(fen))
  useEffect(() => {
    if (!follow || fen === follow.from) return
    if (follow.off) { if (follow.off !== fen) setFollow(null) }
    else if (follow.trap.keys.indexOf(positionHash(fen)) < 0) setFollow({ ...follow, off: fen })
  }, [fen, follow])
  let following: FollowedTrap | null = null
  if (follow && on) {
    const ply = plyIn(follow.trap)
    following = { trap: follow.trap, ply, state: ply === follow.trap.sans.length ? 'done' : ply < 0 && fen !== follow.from ? 'off' : 'on' }
  }

  const board = useMemo((): TutorBoard => {
    const cues: BoardCue[] = LAYERS.filter((id) => activeLayers.includes(id)).flatMap((id) => (layers[id] ? [layers[id].cue] : []))
    if (active && question) {
      if (aids.includes('zone')) cues.push(cueOf('zone', [], question.zone.map((s) => [s, 'mention'])))
      if (aids.includes('arrow') && question.arrow) cues.push(cueOf('arrow', [[question.arrow.from, question.arrow.to, 'target']]))
    }
    if (active && aids.includes('move') && best[0]) {
      const { uci } = best[0]
      cues.push(cueOf('move', [[uci.slice(0, 2), uci.slice(2, 4), 'good']], [[uci.slice(2, 4), 'good']]))
    }
    const plan = activeLayers.includes('plan') ? layers.plan?.steps : undefined
    return { ...cuesToBoard(cues), steps: stepMarks(plan ?? [], CUE_COLORS.mention) }
  }, [active, activeLayers, layers, aids, question, best])

  /** The answer to a held blunder, on the position after it. */
  const heldBoard = useMemo((): TutorBoard | null => {
    if (!heldNow) return null
    const after = new Chess(heldNow.fen)
    after.move({ from: heldNow.from, to: heldNow.to, promotion: heldNow.promotion ?? 'q' })
    const r = after.move(heldNow.reply)
    return cuesToBoard([cueOf('held', [[heldNow.from, heldNow.to, 'mention'], [r.from, r.to, 'bad']], [[r.to, 'bad']])])
  }, [heldNow])

  const openLine = open && lineOf?.fen === fen ? lineOf.san : null
  /** My moves of the line of the open card, numbered: the plan of that card. */
  const lineBoard = useMemo((): TutorBoard | null => {
    const card = openLine ? cards?.find((c) => c.san === openLine) : undefined
    if (!card) return null
    const mine = playLine(fen, card.line).positions.filter((_, i) => i % 2 === 0).slice(0, LINE_STEPS)
    const role: CueRole = card.trap ? 'pawn' : 'good'
    return { ...cuesToBoard([cueOf('line', mine.map((m) => [m.from, m.to, role]), mine.map((m) => [m.to, role]))]), steps: stepMarks(mine, CUE_COLORS[role]) }
  }, [openLine, cards, fen])

  return {
    question, answer, asking, open, cards, best: best[0] ?? null, layers, board: heldBoard ?? lineBoard ?? board, openLine, held: heldNow, following,
    touch, hold,
    release: () => setHeld(null),
    show: () => setShown(fen),
    toggleLine: (san: string) => setLineOf(openLine === san ? null : { fen, san }),
    followTrap: (trap: Trap) => setFollow({ trap, from: fen }),
    allAids: AIDS.every((a) => aids.includes(a)),
  }
}
export type Coach = ReturnType<typeof useCoach>
