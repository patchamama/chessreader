/**
 * Who the commentary is for. The same facts are told differently to a club
 * player and to a grandmaster: how many moves are commented, how long the lines
 * are, whether figures help, and what the remark dwells on.
 */
export const AUDIENCES = ['beginner', 'club', 'fm', 'im', 'gm'] as const
export type Audience = (typeof AUDIENCES)[number]
export const DEFAULT_AUDIENCE: Audience = 'club'

export interface AudienceStyle {
  /** Share of the moves that get a remark. */
  share: number
  /** Plies of an engine line shown to the model, and so at most quoted. */
  linePlies: number
  /** Engine figures may be written. */
  figures: boolean
  /** Longest remark, in characters. */
  maxChars: number
  /** How to write, for the model. */
  brief: string
}

export const AUDIENCE_STYLE: Record<Audience, AudienceStyle> = {
  beginner: {
    share: 0.25, linePlies: 2, figures: false, maxChars: 420,
    brief: [
      'The reader is a beginner (under 1400).',
      'One idea per remark, in everyday words and short sentences. Explain any chess term the moment you use it ("a pin: the knight cannot move because the king is behind it").',
      'Say what the move attacks, defends or prepares, and what would happen if the opponent ignored it. Quote at most one move beyond the one played.',
    ].join(' '),
  },
  club: {
    share: 0.25, linePlies: 4, figures: false, maxChars: 600,
    brief: [
      'The reader is a club player under 2000 who knows the basic tactics but not why strong players choose their plans.',
      'Explain the reason on the board: which piece, which square, which weakness, and what the plan is over the next moves. When a natural move fails, name it and show the reply that refutes it.',
      'Quote at most three moves in a row; after a line, say in words what it achieves.',
    ].join(' '),
  },
  fm: {
    share: 0.2, linePlies: 8, figures: false, maxChars: 750,
    brief: [
      'The reader is of FIDE master strength. Do not explain basic tactics or terms.',
      'Compare the candidate moves, give the critical line, and name the positional factor that decides between them (structure, colour complex, activity, king safety).',
    ].join(' '),
  },
  im: {
    share: 0.18, linePlies: 10, figures: true, maxChars: 850,
    brief: [
      'The reader is of international master strength. Be dense and concrete.',
      'Give the critical line to its evaluation, say where the defence could improve and what a practical player should have feared. Comment on move order and on what is exchanged and what stays.',
    ].join(' '),
  },
  gm: {
    share: 0.15, linePlies: 12, figures: true, maxChars: 950,
    brief: [
      'The reader is a grandmaster. Skip everything obvious.',
      'Say only what is hard to see: the hidden resource, the refutation of the natural move, the moment the evaluation really changes and why, the long-term factor the engine line rests on. Figures and long lines are welcome when they carry the point.',
    ].join(' '),
  },
}

export const isAudience = (x: unknown): x is Audience => AUDIENCES.includes(x as Audience)
