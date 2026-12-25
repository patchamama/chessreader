import { Chess } from 'chess.js'
import { coachGame, motifText, reviewGame, spokenMotifs, type GameReview, type PlyInput } from '@chess-ebook/chess-shared'
import type { LlmRequest, LlmResult } from '../../../shared/llm'
import { langName, moveKeys } from '../../comments/commentPrompts'
import {
  describeEnding, describePattern, materialByPly, momentFacts, moverScoreText, verdictWords,
  type MomentFacts, type PlayedStep,
} from './momentFacts'
import { commentedGameText, type CommentOptions } from './recommentGame'
import { analyseGame } from './reviewEngine'
import { reviewEngine } from './reviewStore'

/**
 * AI commentary of the key moments of a game (S5). The engine finds the
 * moments (as in the template commentary); the model only words each one from
 * the facts of `momentFacts`: material, evaluations, engine lines, what the
 * game did next and the detected pattern. A failed or flagged answer leaves
 * the template remark of that moment.
 */

const PIECE_LETTERS: Record<string, string> = {
  en: 'K, Q, R, B, N (English SAN)',
  es: 'R (rey), D (dama), T (torre), A (alfil), C (caballo)',
  de: 'K (König), D (Dame), T (Turm), L (Läufer), S (Springer)',
  fr: 'R (roi), D (dame), T (tour), F (fou), C (cavalier)',
}

const LENGTH: Record<1 | 2 | 3, string> = {
  1: 'Write one short sentence.',
  2: 'Write at most two sentences: what the move does and why.',
  3: 'Write at most three sentences: the idea of the move, the reason seen on the board (which piece, which square, which weakness), and, when the moment teaches one, a rule to take away for other games.',
}

/** Longest comment accepted (characters). */
const MAX_COMMENT = 600

export const MOMENT_COMMENT_SYSTEM = [
  'You are a chess teacher going through a game with a club player. You write one short remark about a key moment of it, for a chess book.',
  'You are given the position, the move played, the engine evaluations and lines, what was actually played next with the material count, and the pattern detected (sacrifice, blunder, capture sequence, mating attack).',
  'Say what the move means: when a piece is sacrificed, say what it buys; when it is a blunder, say what it gives away; when material is won, how.',
  'A sacrifice is judged over the whole exchange sequence that the key move opens (the group of plies given), comparing the material and the evaluation at its start with those at its end, never over one move: a piece may be offered with a quiet move and taken at once, and the result shows only some plies later.',
  'Terms, to be used only when the facts name them: a forced move is a reply with no real choice (the only legal move, or the only way out of a check); a forcing move is a check, a capture or a threat that limits the replies; zugzwang is a position where every move worsens the position of the side to move; sacrificing the exchange is giving a rook for a minor piece; a queen sacrifice gives the queen for less.',
  'Speak as a person at the board, in plain and lively words. Explain the cause, not the result: name the piece that does the work, the weak square or the undefended piece that makes the move possible, and why the natural reply does not help. After an error, say what the player probably wanted and what they overlooked. When there is something to take away, end with a short rule that serves in other games, tied to this position, not a generality.',
  'Never write engine figures (+1.5, −9 points, mate in 1 as a score) nor speak of "the evaluation", "the engine", "the material count" or "the facts": say who stands better in words. The side that moved is the one named in "Side to move": do not swap the colours.',
  'The verified findings were checked against the board: build on the one that explains the moment best and leave out the rest.',
  'Use only the facts given. Never invent moves, evaluations, material figures or variations that are not in the facts.',
  'Answer with JSON only, exactly {"comment": "<the remark>"}, and nothing else.',
].join('\n')

const SCHEMA = {
  type: 'object',
  properties: { comment: { type: 'string' } },
  required: ['comment'],
  additionalProperties: false,
}

const sideName = (c: 'white' | 'black') => (c === 'white' ? 'White' : 'Black')
const PIECE = { p: 'a pawn', n: 'a knight', b: 'a bishop', r: 'a rook', q: 'a queen' }

function stepText(step: PlayedStep): string {
  const taken = [step.captured ? `takes ${PIECE[step.captured]}` : '', step.forced ? `forced: ${step.forced}` : ''].filter(Boolean).join(', ')
  const promo = step.promotion ? `promotes to ${PIECE[step.promotion].slice(2)}` : ''
  const note = [taken, promo].filter(Boolean).join(', ')
  const lead = step.lead > 0 ? `+${step.lead}` : step.lead < 0 ? `−${-step.lead}` : '0'
  return `${step.label}${note ? ` (${note})` : ''} → lead ${lead}`
}

/** The facts of a moment as the text the model reads (English; the answer is in the chosen language). */
export function momentFactsText(f: MomentFacts): string {
  const who = sideName(f.color)
  const label = `${f.moveNumber}${f.color === 'white' ? '.' : '...'}${f.san}`
  const lines = [
    `Position before the move (FEN): ${f.fen}`,
    `Side to move: ${who}`,
    `Move played: ${label}`,
    `Verdict in words: before the move ${verdictWords(f.evalBefore)}; after it ${verdictWords(f.evalAfter)}.`,
    `Engine evaluation for ${who} (the side that moved): before the move ${f.evalBeforeText}, after it ${f.evalAfterText}.`,
    `Material before the move: White ${f.materialBefore.white}, Black ${f.materialBefore.black} (${who} lead: ${f.leadBefore >= 0 ? '+' : '−'}${Math.abs(f.leadBefore)}); after it: White ${f.materialAfter.white}, Black ${f.materialAfter.black}.`,
  ]
  const g = f.group
  const lead = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')
  lines.push(
    `Exchange sequence opened by the move (${g.plies} ${g.plies === 1 ? 'ply' : 'plies'}, until the captures and checks stop): material at the start White ${g.materialStart.white}, Black ${g.materialStart.black}; at the end White ${g.materialEnd.white}, Black ${g.materialEnd.black}; lead of ${who} ${lead(g.leadStart)} → ${lead(g.leadEnd)}; evaluation for ${who} ${g.evalStartText} → ${g.evalEndText}.`,
  )
  const played = f.san.replace(/[+#!?]+$/, '')
  if (f.best) {
    lines.push(f.best.san.replace(/[+#!?]+$/, '') === played
      ? `Engine's best line (the move played is the engine's choice): ${f.best.line.join(' ')}`
      : `Engine's best move was ${f.best.san}; its line: ${f.best.line.join(' ')}`)
  }
  if (f.second) lines.push(`Engine's second choice: ${f.second.line.join(' ')} (evaluation for White ${moverScoreText(f.second.score, 'white')}).`)
  const steps = f.played.map(stepText)
  lines.push(`Played in the game (material lead of ${who} after each ply): ${steps.join('; ')}.`)
  lines.push(`Outcome: ${describeEnding(f.ending)}.`)
  lines.push(f.patterns.length ? `Detected pattern: ${f.patterns.map(describePattern).join(' ')}` : 'Detected pattern: none (a key move of the game by evaluation).')
  if (f.insights?.length) lines.push(`Verified findings: ${f.insights.join(' ')}`)
  return lines.join('\n')
}

export interface MomentPromptOptions {
  /** The language of the answer (es, en, de, fr). */
  lang: string
  level: 1 | 2 | 3
  /** The remarks already written for this game. */
  said?: string[]
}

/** The request for the remark of one key moment. */
export function momentCommentPrompt(facts: MomentFacts, options: MomentPromptOptions): LlmRequest {
  const letters = PIECE_LETTERS[options.lang] ?? PIECE_LETTERS.en
  return {
    system: [
      MOMENT_COMMENT_SYSTEM,
      `Write the remark in ${langName(options.lang)}. ${LENGTH[options.level]}`,
      `Write every move you mention in the piece letters of ${langName(options.lang)}: ${letters}. Outside a move, write the name of the piece, never its letter. Mention only moves listed in the facts.`,
    ].join('\n'),
    messages: [{
      role: 'user',
      text: momentFactsText(facts) + (options.said?.length ? `\nAlready said in this game (do not repeat it): ${options.said.map((s) => `"${s}"`).join(' ')}` : ''),
    }],
    json: { schema: SCHEMA },
    maxTokens: 600,
  }
}

/** The remark of an {"comment": …} answer (a code fence around it is allowed). */
export function parseMomentComment(answer: string): string {
  const body = answer.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  let value: unknown
  try { value = JSON.parse(body) } catch { throw new Error('The model did not answer with JSON.') }
  const comment = value && typeof value === 'object' ? (value as { comment?: unknown }).comment : undefined
  if (typeof comment !== 'string' || !comment.trim()) throw new Error('The model gave an empty comment.')
  return comment.trim()
}

const MOVE_PIECE = 'KQRBNSLTDACF♔♕♖♗♘♙♚♛♜♝♞♟'
const MOVE_TEXT = new RegExp(`(?<![\\p{L}\\d])(?:[O0]-[O0](?:-[O0])?|[${MOVE_PIECE}]?[a-h]?[1-8]?[x:×]?[a-h][1-8](?:=?[${MOVE_PIECE}])?)[+#]?(?![\\p{L}\\d])`, 'gu')
/** An evaluation or a material count as an engine writes it: "+1.5", "−9". */
const FIGURE = /(?<![\p{L}\d])[+−-]\d+(?:[.,]\d+)?(?![\d.]*\p{L})/gu
/** "the knight on f6", "el caballo de f6", "der Springer auf f6", "le cavalier en f6". */
const PIECE_WORDS: Record<string, string> = {
  knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k', pawn: 'p',
  caballo: 'n', alfil: 'b', torre: 'r', dama: 'q', rey: 'k', peón: 'p',
  springer: 'n', läufer: 'b', turm: 'r', dame: 'q', könig: 'k', bauer: 'p',
  cavalier: 'n', fou: 'b', tour: 'r', roi: 'k', pion: 'p',
}
/** "el C de f7", "die D": a piece named by its letter outside a move. */
const LONE_LETTER = /(?<!\p{L})(?:[Ee]l|[Ll]a|[Ll]os|[Ll]as|del|al|[Uu]na?|[Dd]er|[Dd]ie|[Dd]as|[Dd]en|dem|[Ll]es?|du|au) ([KQRBNSLTDACF])(?![\p{L}\d])/gu
const PIECE_NAME: Record<string, string> = { n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king', p: 'pawn' }
const PLACED = new RegExp(`(?<!\\p{L})(${Object.keys(PIECE_WORDS).join('|')}) (?:on|de|en|auf) ([a-h][1-8])(?!\\p{L})`, 'giu')

/** Every "piece on a square" of the position and of the lines given ("nf6"). */
function placedPieces(f: MomentFacts): Set<string> {
  const out = new Set<string>()
  const add = (chess: Chess) => {
    for (const row of chess.board()) for (const sq of row) if (sq) out.add(sq.type + sq.square)
  }
  const lines = [f.played.map((s) => s.label.replace(/^\d+\.+/, '')), f.best?.line ?? [], f.second?.line ?? []]
  for (const line of lines) {
    const chess = new Chess(f.fen)
    add(chess)
    for (const san of line) {
      try { chess.move(san.replace(/[!?]+$/, '')) } catch { break }
      add(chess)
    }
  }
  return out
}

/**
 * The problems of a remark; [] when it may be used: it is not empty or long,
 * mentions only moves of the facts (in any language's letters), gives no engine
 * figure and names pieces only where they stand in the position or the lines.
 */
export function validateMomentComment(facts: MomentFacts, comment: string, lang = 'en'): string[] {
  const text = comment.trim()
  if (!text) return ['the comment is empty']
  const problems: string[] = []
  if (text.length > MAX_COMMENT) problems.push(`the comment is too long (${text.length} characters)`)

  const factsText = momentFactsText(facts)
  const allowed = new Set(moveKeys(factsText))
  for (const m of text.matchAll(MOVE_TEXT)) {
    const key = moveKeys(m[0])[0]
    if (!key || allowed.has(key)) continue
    // A bare square ("the f7 pawn", "the bishop on c4") is a place, not a move, unless it is numbered.
    if (/^p[a-h][1-8]$/.test(key) && !/\d\s*(?:\.+|…)\s*$/.test(text.slice(0, m.index))) continue
    problems.push(`move not in the facts: ${m[0]}`)
  }
  for (const [n] of text.matchAll(FIGURE)) problems.push(`engine figure: ${n} (say it in words)`)
  if (lang !== 'en') {
    for (const [, letter] of text.matchAll(LONE_LETTER)) problems.push(`a piece written as a lone letter: ${letter} (write its name)`)
    const english = /\b(?:White|Black)(?:'s)?\b/.exec(text)
    if (english) problems.push(`English word in the remark: ${english[0]}`)
  }
  const placed = placedPieces(facts)
  for (const [, word, square] of text.matchAll(PLACED)) {
    const piece = PIECE_WORDS[word.toLowerCase()]
    if (!placed.has(piece + square.toLowerCase())) problems.push(`no ${PIECE_NAME[piece]} on ${square} in the position or the lines`)
  }
  return problems
}

/** What the app's own analysis says of a move (English): its verdict and what the better move did, then the ideas detected. */
export function momentInsights(plies: PlyInput[], review: GameReview, coach: Record<number, string>, index: number): string[] {
  const ideas = spokenMotifs(review.moves[index].motifs)
    .filter((m) => m.kind !== 'capture' && m.kind !== 'check')
    .map((m) => motifText(m, plies[index].fenAfter, 'en'))
  const said = coach[index + 1]
  return [...new Set([...(said ? [said] : []), ...ideas.filter((t) => t && !said?.includes(t))])].slice(0, 5)
}

/** The remark of one moment: asked for, checked, and asked for once more naming what was wrong. Null when neither will do. */
export async function writeMomentComment(
  facts: MomentFacts, options: MomentPromptOptions, complete: (request: LlmRequest) => Promise<LlmResult>,
): Promise<string | null> {
  const request = momentCommentPrompt(facts, options)
  let answer = await complete(request)
  for (let attempt = 0; ; attempt++) {
    let comment = ''
    let problems: string[]
    try {
      comment = parseMomentComment(answer.text)
      problems = validateMomentComment(facts, comment, options.lang)
    } catch (error) {
      problems = [(error as Error).message]
    }
    if (problems.length === 0) return comment
    if (attempt > 0) return null
    answer = await complete({
      ...request,
      messages: [
        ...request.messages,
        { role: 'assistant', text: answer.text },
        { role: 'user', text: `That remark cannot be used: ${problems.join('; ')}. Write it again without those problems, with the same JSON.` },
      ],
    })
  }
}

export interface CommentGameWithAiArgs {
  games: Parameters<typeof commentedGameText>[1]
  gameIndex: number
  text: string
  /** The model: the shared LLM client (injected in tests). */
  complete: (request: LlmRequest) => Promise<LlmResult>
  options: CommentOptions
  /** Steps done of in all: the positions analysed, then the key moments commented. */
  onProgress?: (done: number, total: number) => void
  signal?: AbortSignal
}

const aborted = () => new Error('aborted')

/**
 * The game commented again like `recommentGame` (engine analysis, key moments,
 * diagrams, layout), with the remark of each key moment written by the model
 * from the facts of the moment; where the model fails, the template remark.
 */
export async function commentGameWithAi(args: CommentGameWithAiArgs): Promise<string> {
  const { games, gameIndex, text, options, complete, onProgress, signal } = args
  const plies = await analyseGame(games[gameIndex].tree, reviewEngine(options.sfUrl), { depth: options.depth, onProgress, signal })
  const review = reviewGame(plies)
  const keyIds = new Set(review.keyMoments.map((k) => k.nodeId))
  const moments = plies.map((p, i) => ({ p, i })).filter(({ p }) => keyIds.has(p.nodeId) || p.san.includes('#'))
  const materials = materialByPly(plies)
  const positions = plies.length + 1
  const total = positions + moments.length
  const coach = coachGame(plies, review, { focus: 'both', level: 3, lang: 'en' }).remarks
  const remarks: Record<number, string> = {}
  let done = 0
  for (const { i } of moments) {
    if (signal?.aborted) throw aborted()
    const facts = { ...momentFacts(plies, i, { materials }), insights: momentInsights(plies, review, coach, i) }
    try {
      const comment = await writeMomentComment(facts, { lang: options.lang, level: options.level, said: Object.values(remarks).slice(-4) }, complete)
      if (comment) remarks[i + 1] = comment
    } catch {
      // The template remark stays; only a stop ends the run.
      if (signal?.aborted) throw aborted()
    }
    onProgress?.(positions + ++done, total)
  }
  if (signal?.aborted) throw aborted()
  return commentedGameText({ plies, review }, games, gameIndex, text, options, remarks)
}
