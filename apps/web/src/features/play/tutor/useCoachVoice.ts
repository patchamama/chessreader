import { useEffect } from 'react'
import type { Lang } from '@chess-ebook/chess-shared'
import { sayInPlay, type TutorNote } from '../playStore'
import type { Coach } from './useCoach'

/**
 * The coach aloud: its question, then what the answer deserves. When the
 * position has nothing to ask, what the tutor noted about it is said instead.
 */
export function useCoachVoice(coach: Coach, on: boolean, fen: string, log: TutorNote[], lang: Lang) {
  const { question, answer, asking, open } = coach
  const note = !question && open ? [...log].reverse().find((n) => n.who === 'tutor' && n.fen === fen)?.text : undefined
  const text = !on ? undefined
    : !question ? note
      : answer === 'right' ? question.right
        : answer === 'wrong' ? question.wrong
          : asking ? question.text : undefined
  useEffect(() => { if (text) sayInPlay(text, lang) }, [text, fen, lang])
}
