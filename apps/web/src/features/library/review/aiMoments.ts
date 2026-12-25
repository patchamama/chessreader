import { Chess } from 'chess.js'
import {
  boardWords, coachGame, falseClaims, longFactText, longView, motifText, moveEffects, numberLine, openingName, pickMoments, reviewGame, spokenMotifs,
  type BoardClaim, type GameReview, type LongFact, type PlyInput,
} from '@chess-ebook/chess-shared'
import type { LlmRequest, LlmResult } from '../../../shared/llm'
import { langName, moveKeys } from '../../comments/commentPrompts'
import {
  describeEnding, describePattern, lineOutcome, materialByPly, momentFacts, moverScoreText, verdictWords,
  type MomentFacts, type PlayedStep,
} from './momentFacts'
import { commentedGameText, playersOf, type CommentOptions } from './recommentGame'
import { openingPractice } from './openingPractice'
import { analyseGame, type AnalysePosition } from './reviewEngine'
import { reviewEngine } from './reviewStore'
import { CLAIM_KINDS } from '@chess-ebook/chess-shared'
import { AUDIENCE_STYLE, DEFAULT_AUDIENCE, type Audience } from './audience'
import { foresight, type Line } from './foresight'
import { findTrap } from './traps'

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

/** The same for a chosen audience: stronger readers get room for a line and its evaluation. */
const AUDIENCE_LENGTH: Record<Audience, string> = {
  beginner: 'Write one or two short sentences.',
  club: 'Write two sentences, three at most: the judgement or the idea, and what follows from it.',
  fm: 'Write two or three dense sentences.',
  im: 'Write two to four dense sentences.',
  gm: 'Write one to four sentences, no more than the point needs.',
}

/** Longest comment accepted (characters). */
const MAX_COMMENT = 600

const NO_FIGURES = 'Never write engine figures (+1.5, −9 points, mate in 1 as a score) nor speak of "the evaluation", "the engine", "the material count" or "the facts": say who stands better in words.'

const JSON_ONLY = 'Answer with JSON only, exactly {"comment": "<the remark>"}, and nothing else.'
const TAKE_AWAY = ' When there is something to take away, end with a short rule that serves in other games, tied to this position, not a generality.'

export const MOMENT_COMMENT_SYSTEM = [
  'You are a chess teacher going through a game with a club player. You write one short remark about a key moment of it, for a chess book.',
  'You are given the position, the move played, the engine evaluations and lines, what was actually played next with the material count, and the pattern detected (sacrifice, blunder, capture sequence, mating attack).',
  'Say what the move means: when a piece is sacrificed, say what it buys; when it is a blunder, say what it gives away; when material is won, how.',
  'A sacrifice is judged over the whole exchange sequence that the key move opens (the group of plies given), comparing the material and the evaluation at its start with those at its end, never over one move: a piece may be offered with a quiet move and taken at once, and the result shows only some plies later.',
  'Terms, to be used only when the facts name them: a forced move is a reply with no real choice (the only legal move, or the only way out of a check); a forcing move is a check, a capture or a threat that limits the replies; zugzwang is a position where every move worsens the position of the side to move; sacrificing the exchange is giving a rook for a minor piece; a queen sacrifice gives the queen for less.',
  'Speak as a person at the board, in plain and lively words. Explain the cause, not the result: name the piece that does the work, the weak square or the undefended piece that makes the move possible, and why the natural reply does not help. After an error, say what the player probably wanted and what they overlooked.' + TAKE_AWAY,
  NO_FIGURES + ' The side that moved is the one named in "Side to move": do not swap the colours.',
  'The verified findings were checked against the board: build on the one that explains the moment best and leave out the rest.',
  'When a long view is given it is true of the rest of this game: use it as a master who knows how the game went ("remember this pawn", "this square will decide"), naming the move only when it helps. When a natural move that fails is given, warn of it and show the refutation. Write about the one thing asked for; do not list everything.',
  'Use only the facts given. Never invent moves, evaluations, material figures or variations that are not in the facts.',
  JSON_ONLY,
].join('\n')

const SCHEMA = {
  type: 'object',
  properties: { comment: { type: 'string' } },
  required: ['comment'],
  additionalProperties: false,
}

/** With an audience the model also lists what it says about the board, so each point can be looked up. */
const CLAIMS_SCHEMA = {
  type: 'object',
  properties: {
    comment: { type: 'string' },
    claims: {
      type: 'array',
      items: {
        type: 'object',
        properties: { kind: { type: 'string', enum: CLAIM_KINDS }, a: { type: 'string' }, b: { type: 'string' } },
        required: ['kind', 'a', 'b'],
        additionalProperties: false,
      },
    },
  },
  required: ['comment', 'claims'],
  additionalProperties: false,
}
const CLAIMS_JSON = [
  'Answer with JSON only: {"comment": "<the remark>", "claims": [{"kind": "...", "a": "<square>", "b": "<square>"}]}.',
  'In claims list EVERY statement of the remark about the board: attacks (the piece on a attacks b), defends (the piece on a guards b), controls (the piece on a controls the empty square b), pinned (the piece on a is pinned to the piece on b), undefended (nothing guards the piece on a; b is ""), open-file (a is the file letter; b is ""). They are looked up on the board and a false one rejects the remark, so say only what the board and the effects given show.',
].join('\n')

/** How a book talks: said once for every audience. */
const VOICE = [
  'Speak as Kasparov or Bronstein do in their books: judge the move, say what it is for, look ahead to what it leads to, compare it with what else could be played. Do not describe what everyone can see.',
  'If the verdict hardly changes, the move is sound: never call it an error, a loss of time or a concession.',
  'Do not begin with the number of the move or by repeating its notation, and vary how the remarks begin. No headings or labels, no "Rule:" and no moral unless one is asked for.',
  'Do not explain why a player did something unless the board shows it.',
].join(' ')
/** What the annotated games of the books do and the first remarks of the model did not (measured on those games). */
const LESSONS = [
  'Tell the thread of the game, not the geometry of the piece. "From there it looks at b7 and covers d4" is not a comment: name at most one such relation, and only when the point rests on it.',
  'Begin with the judgement or the idea: whom the move really helps ("active in looks only: it is Black who gains room on the queenside"), what it prevents, which exchange it avoids or seeks and why, which plan it goes on with or gives up. The moves that led here show the plan of each side: say when a move continues it, and when a plan is pursued too long.',
  'Look ahead with what is known: the threat, the best answer, how the game went on. Say what the move sets in motion and whether the game bore it out; when the opponent missed the best answer, say what could have been. A move that comes later is told as coming later, never as if it were on the board. Do not recount the next moves ("the game went on with …"): name one of them only as the proof of an idea or of its failure.',
  'Give each moment its weight: say it when the move decides the game, or lets a win slip, or was the last chance to change course. When little happens, one sentence is enough. Who stands better is what the verdict says, not more; in the opening give the idea of the move, not percentages of games.',
  'Every reason must be checkable: the weakness, the square, the tempo or the line that makes the judgement true. A judgement without its reason ("gains space", "keeps the balance") is filler.',
].join(' ')
/** Colours as a book names them. */
const COLOURS: Record<string, string> = { es: 'Call the players "las blancas" and "las negras", never "el blanco" or "el negro".', de: 'Call the players "Weiß" and "Schwarz".' }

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
  if (f.board) lines.push(`The board before the move: ${f.board}`)
  if (f.effects?.length) lines.push(`What the move does: ${f.effects.join(' ')}`)
  if (f.theory) lines.push(`Opening practice: ${f.theory}`)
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
  const outcome = f.best && f.best.san.replace(/[+#!?]+$/, '') !== played ? lineOutcome(f.fen, f.best.line, f.color) : null
  if (outcome) lines.push(`What the better line achieves: ${outcome}.`)
  if (f.trap) {
    const refuted = numberLine([f.trap.san, ...f.trap.line], f.moveNumber, f.color)
    lines.push(`Natural move that fails: ${f.trap.san}. It looks good because it takes material, but: ${refuted}, and ${f.trap.verdict}.`)
  }
  if (f.ahead?.facts.length) lines.push(`The course of the game: ${f.ahead.facts.join(' ')}`)
  if (f.long?.length) lines.push(`Long view, true of the rest of this game: ${f.long.join(' ')}`)
  if (f.examples?.length) lines.push(`How annotators explained similar positions of other games (for the kind of idea only; their moves and pieces are not in this position): ${f.examples.map((e) => `"${e}"`).join(' ')}`)
  if (f.focus) lines.push(`Write about: ${f.focus}`)
  return lines.join('\n')
}

export interface MomentPromptOptions {
  /** The language of the answer (es, en, de, fr). */
  lang: string
  level: 1 | 2 | 3
  /** The remarks already written for this game. */
  said?: string[]
  /** Who it is written for; without it, the plain remark of the chosen level. */
  audience?: Audience
}

/** The evaluations of a moment from White's side: the only figures a remark may write. */
function whiteFigures(f: MomentFacts): string[] {
  return [
    `before the move ${moverScoreText(f.evalBefore, 'white')}`, `after it ${moverScoreText(f.evalAfter, 'white')}`,
    ...(f.second ? [`with the second choice ${moverScoreText(f.second.score, 'white')}`] : []),
  ]
}

/** The request for the remark of one key moment. */
export function momentCommentPrompt(facts: MomentFacts, options: MomentPromptOptions): LlmRequest {
  const letters = PIECE_LETTERS[options.lang] ?? PIECE_LETTERS.en
  const style = options.audience && AUDIENCE_STYLE[options.audience]
  return {
    system: [
      ...(style ? [
        MOMENT_COMMENT_SYSTEM.replace(JSON_ONLY, CLAIMS_JSON).replace(TAKE_AWAY, '')
          .replace(NO_FIGURES, style.figures ? `Engine figures may be written when they carry the point, always from White's side as books print them: ${whiteFigures(facts).join(', ')}. Copy them with their sign.` : NO_FIGURES),
        VOICE, LESSONS, ...(COLOURS[options.lang] ? [COLOURS[options.lang]] : []), style.brief,
      ] : [MOMENT_COMMENT_SYSTEM]),
      `Write the remark in ${langName(options.lang)}. ${options.audience && options.level > 1 ? AUDIENCE_LENGTH[options.audience] : LENGTH[options.level]}`,
      `Write every move you mention in the piece letters of ${langName(options.lang)}: ${letters}. Outside a move, write the name of the piece, never its letter. Mention only moves listed in the facts.`,
    ].join('\n'),
    messages: [{
      role: 'user',
      text: momentFactsText(facts) + (options.said?.length ? `\nAlready said in this game (do not repeat it): ${options.said.map((s) => `"${s}"`).join(' ')}` : ''),
    }],
    json: { schema: style ? CLAIMS_SCHEMA : SCHEMA },
    maxTokens: style ? 1000 : 600,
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

/** Piece letters of the target language, by English letter. */
const LOCAL: Record<string, Record<string, string>> = {
  es: { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' },
  de: { K: 'K', Q: 'D', R: 'T', B: 'L', N: 'S' },
}
const MOVE_TAIL = '(?=[a-h]?[1-8]?x?[a-h][1-8])'

/**
 * Models slip English letters into a Spanish or German remark ("Bd5+"). Q, B
 * and N are no piece there, so they are put right; a Spanish R is only taken
 * for a rook when every other move of the remark is written in English.
 */
export function localLetters(text: string, lang: string): string {
  const map = LOCAL[lang]
  const letters = [...text.matchAll(new RegExp(`(?<![A-Za-z])([A-Z])${MOVE_TAIL}`, 'g'))].map((m) => m[1])
  const own = map ? new Set(Object.values(map)) : new Set<string>()
  if (!map || !letters.some((l) => map[l] && !own.has(l))) return text
  const english = letters.every((l) => map[l])
  return text.replace(new RegExp(`(?<![A-Za-z])([KQRBN])${MOVE_TAIL}`, 'g'), (l) => (own.has(l) && !english ? l : map[l]))
}

/** The statements about the board that come with the remark; [] when there are none to read. */
export function parseClaims(answer: string): BoardClaim[] {
  try {
    const value = JSON.parse(answer.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')) as { claims?: unknown }
    return Array.isArray(value.claims) ? value.claims.filter((c): c is BoardClaim => !!c && typeof (c as BoardClaim).kind === 'string' && typeof (c as BoardClaim).a === 'string') : []
  } catch {
    return []
  }
}

/** The lines the facts speak of, each from its position. */
function linesOf(f: MomentFacts): Line[] {
  const own = [f.played.map((s) => s.label.replace(/^\d+\.+/, '')), f.best?.line ?? [], f.second?.line ?? [], f.trap ? [f.trap.san, ...f.trap.line] : []]
  return [...own.map((moves) => ({ fen: f.fen, moves })), ...(f.ahead?.lines ?? [])]
}

/** The boards a remark may speak of: before and after the move, and along the lines given. */
function boardsOf(f: MomentFacts): string[] {
  const out = new Set([f.fen, f.fenAfter])
  for (const { fen, moves } of linesOf(f)) {
    const chess = new Chess(fen)
    for (const san of moves) {
      try { chess.move(san.replace(/[!?]+$/, '')) } catch { break }
      out.add(chess.fen())
    }
  }
  return [...out]
}

const claimText = (c: BoardClaim) => {
  if (c.kind === 'open-file') return `the ${c.a[0]}-file is not open`
  if (c.kind === 'undefended') return `${c.a} is defended`
  if (c.kind === 'pinned') return `the piece on ${c.a} is not pinned to ${c.b}`
  return `the piece on ${c.a} does not ${c.kind.slice(0, -1)} ${c.b}`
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
/** A knight, bishop or rook named anywhere ("the queen's side" and the pawns speak of more than a piece). */
const MINOR_OR_ROOK = new RegExp(`(?<!\\p{L})(${Object.keys(PIECE_WORDS).filter((w) => 'nbr'.includes(PIECE_WORDS[w])).join('|')})(?!\\p{L})`, 'giu')
const PLACED = new RegExp(`(?<!\\p{L})(${Object.keys(PIECE_WORDS).join('|')}) (?:on|de|en|auf) ([a-h][1-8])(?!\\p{L})`, 'giu')

/** Every "piece on a square" of the position and of the lines given ("nf6"). */
function placedPieces(f: MomentFacts): Set<string> {
  const out = new Set<string>()
  const add = (chess: Chess) => {
    for (const row of chess.board()) for (const sq of row) if (sq) out.add(sq.type + sq.square)
  }
  for (const { fen, moves } of linesOf(f)) {
    const chess = new Chess(fen)
    add(chess)
    for (const san of moves) {
      try { chess.move(san.replace(/[!?]+$/, '')) } catch { break }
      add(chess)
    }
  }
  for (const place of f.longPlaces ?? []) out.add(place)
  return out
}

/**
 * The problems of a remark; [] when it may be used: it is not empty or long,
 * mentions only moves of the facts (in any language's letters), gives no engine
 * figure and names pieces only where they stand in the position or the lines.
 */
export function validateMomentComment(facts: MomentFacts, comment: string, lang = 'en', audience?: Audience): string[] {
  const style = audience && AUDIENCE_STYLE[audience]
  const text = comment.trim()
  if (!text) return ['the comment is empty']
  const problems: string[] = []
  if (text.length > (style?.maxChars ?? MAX_COMMENT)) problems.push(`the comment is too long (${text.length} characters)`)

  // The examples come from other games: their moves are not of this position.
  const factsText = momentFactsText({ ...facts, examples: undefined })
  const allowed = new Set(moveKeys(factsText))
  for (const m of text.matchAll(MOVE_TEXT)) {
    const key = moveKeys(m[0])[0]
    if (!key || allowed.has(key)) continue
    // A bare square ("the f7 pawn", "the bishop on c4") is a place, not a move, unless it is numbered.
    if (/^p[a-h][1-8]$/.test(key) && !/\d\s*(?:\.+|…)\s*$/.test(text.slice(0, m.index))) continue
    problems.push(`move not in the facts: ${m[0]}`)
  }
  if (!style?.figures) for (const [n] of text.matchAll(FIGURE)) problems.push(`engine figure: ${n} (say it in words)`)
  else {
    const known = whiteFigures(facts).join(' ')
    for (const [n] of text.matchAll(FIGURE)) {
      if (/[.,]/.test(n) && !known.includes(n.replace(',', '.').replace('-', '−'))) problems.push(`wrong figure: ${n} (from White's side: ${whiteFigures(facts).join(', ')})`)
    }
  }
  const boards = boardsOf(facts).map((fen) => fen.split(' ')[0].toLowerCase()).join('')
  for (const [, word] of text.matchAll(MINOR_OR_ROOK)) {
    const piece = PIECE_WORDS[word.toLowerCase()]
    if (!boards.includes(piece)) problems.push(`no ${PIECE_NAME[piece]} on the board in the position or the lines: ${word}`)
  }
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

/** What is wrong with an answer, and the remark it gives. */
function readRemark(facts: MomentFacts, options: MomentPromptOptions, answer: string): { comment: string; problems: string[] } {
  try {
    const comment = localLetters(parseMomentComment(answer), options.lang)
    const problems = validateMomentComment(facts, comment, options.lang, options.audience)
    if (options.audience) problems.push(...falseClaims(boardsOf(facts), parseClaims(answer)).map((c) => `false on the board: ${claimText(c)}`))
    return { comment, problems }
  } catch (error) {
    return { comment: '', problems: [(error as Error).message] }
  }
}

/** A request answered, checked, and asked for once more naming what was wrong. Null when neither will do. */
async function checkedRemark(
  request: LlmRequest, facts: MomentFacts, options: MomentPromptOptions, complete: (request: LlmRequest) => Promise<LlmResult>,
): Promise<string | null> {
  const answer = await complete(request)
  const first = readRemark(facts, options, answer.text)
  if (!first.problems.length) return first.comment
  const again = await complete({
    ...request,
    messages: [
      ...request.messages,
      { role: 'assistant', text: answer.text },
      { role: 'user', text: `That remark cannot be used: ${first.problems.join('; ')}. Write it again without those problems, with the same JSON.` },
    ],
  })
  const second = readRemark(facts, options, again.text)
  return second.problems.length ? null : second.comment
}

/** The remark of one moment: asked for, checked, and asked for once more naming what was wrong. Null when neither will do. */
export function writeMomentComment(
  facts: MomentFacts, options: MomentPromptOptions, complete: (request: LlmRequest) => Promise<LlmResult>,
): Promise<string | null> {
  return checkedRemark(momentCommentPrompt(facts, options), facts, options, complete)
}

/** The request for the final remark out of two drafts, for an editor who holds them against the facts. */
export function editorPrompt(facts: MomentFacts, options: MomentPromptOptions, drafts: string[]): LlmRequest {
  const request = momentCommentPrompt(facts, options)
  return {
    ...request,
    system: `${request.system}\n${[
      'You are now the editor: two drafts of the remark are given after the facts. First hold every statement of each draft against the facts, one by one: who attacks or defends what, who gains material, who stands better, whether a move wins or loses, whether something came true. Whatever the facts do not show is false for you.',
      'Then keep the draft whose point matters more and give its final version: without its false or empty statements, with a better reason of the other draft when it is true, and nothing new of your own. Do not make it longer, and do not mention the drafts.',
    ].join(' ')}`,
    messages: [{ role: 'user', text: `${request.messages[0].text}\n\n${drafts.map((d, i) => `Draft ${i + 1}: ${d}`).join('\n')}` }],
  }
}

/** The remark of a moment written twice and settled by an editor; the first good draft when the editor's will not do. */
export async function writeEditedComment(
  facts: MomentFacts, options: MomentPromptOptions, complete: (request: LlmRequest) => Promise<LlmResult>,
): Promise<string | null> {
  const write = () => writeMomentComment(facts, options, complete)
  const drafts = (await Promise.all([write(), write().catch(() => null)])).filter((d): d is string => !!d)
  if (!drafts.length) return null
  return (await checkedRemark(editorPrompt(facts, options, drafts), facts, options, complete).catch(() => null)) ?? drafts[0]
}

/** The one thing worth saying about the move: remarks that try to say everything say nothing. */
export function remarkFocus(f: MomentFacts, quality: string | null | undefined, long: LongFact[]): string {
  const sacrifice = f.patterns.find((p) => p.kind === 'sacrifice')
  if (sacrifice) return 'the sacrifice: what is given, what it buys, and why it cannot simply be declined or returned.'
  if (quality === 'blunder' || quality === 'mistake') return 'the error: what the player wanted, what they overlooked, and what the better move did. End with one short piece of advice for a player who meets a similar position.'
  if (f.patterns.some((p) => p.kind === 'mating-attack')) return 'the attack on the king: which pieces take part and why the defenders come too late.'
  if (f.trap) return 'the trap: the natural move that fails and why, and in one short sentence how to notice it in time.'
  if (quality === 'dubious') return 'the small concession: what it gives the opponent in the long run, and what was more useful.'
  const top = long[0]
  if (top?.kind === 'route' || top?.kind === 'pawn-march') return 'the plan: where the piece or pawn is heading and what it will do there.'
  if (top && top.weight >= 4) return 'the long term: the weakness, square, file or piece that will matter later, as it stands on the board now.'
  if (f.patterns.length) return 'the exchanges: what is traded, what stays on the board and whom that suits.'
  if (f.theory) return 'the opening: the idea of the move in this opening, and how usual it is among masters.'
  return 'the purpose of the move: the plan behind it and what the opponent would like to do about it.'
}

/** A fact about the same pawn, square or piece is told once in a game. */
const longKey = (f: LongFact) => `${f.kind}${f.side}${f.squares[0]}${f.later?.ply ?? ''}`

export interface GameRemarksArgs {
  plies: PlyInput[]
  review: GameReview
  complete: (request: LlmRequest) => Promise<LlmResult>
  lang: string
  level: 1 | 2 | 3
  audience?: Audience
  white?: string | null
  black?: string | null
  /** The engine, to check whether the natural moves fail; without it no traps are told. */
  analyse?: AnalysePosition
  depth?: number
  /** What masters play in the opening position before the move at `index`. */
  theory?: (plies: PlyInput[], index: number) => Promise<string | undefined>
  /** What annotators said of positions like this one. */
  similar?: (facts: MomentFacts) => Promise<string[]>
  onProgress?: (done: number, total: number) => void
  signal?: AbortSignal
}

/** Requests in flight at once: the remarks of a game come sooner, and a local server is not flooded. */
const LANES = 3
/** Opening practice is worth asking for up to here. */
const THEORY_PLIES = 24

/**
 * The remarks of a whole game: the moves worth stopping at, each told from its
 * own facts and about one thing, then a short opening paragraph.
 */
export async function writeGameRemarks(args: GameRemarksArgs): Promise<{ remarks: Record<number, string>; intro?: string }> {
  const { plies, review, complete, lang, level, signal, onProgress } = args
  const audience = args.audience ?? DEFAULT_AUDIENCE
  const style = AUDIENCE_STYLE[audience]
  const moments = pickMoments(plies, review, { share: style.share })
  const materials = materialByPly(plies)
  const coach = coachGame(plies, review, { focus: 'both', level: 3, lang: 'en' }).remarks
  const told = new Set<string>()
  const trapsTold = new Set<string>()
  // The long view is shared out first, in the order of the game: each fact at the first moment that shows it.
  const jobs = moments.map((i) => {
    const long = longView(plies, i, 8).filter((f) => !told.has(longKey(f))).slice(0, 2)
    long.forEach((f) => told.add(longKey(f)))
    return { i, long }
  })
  const remarks: Record<number, string> = {}
  let next = 0
  let done = 0
  const cut = (line?: { san: string; line: string[] }) => line && { ...line, line: line.line.slice(0, style.linePlies) }
  const lane = async () => {
    while (next < jobs.length) {
      const { i, long } = jobs[next++]
      if (signal?.aborted) throw aborted()
      const base = momentFacts(plies, i, { materials })
      try {
        const found = args.analyse ? await findTrap(plies[i], args.analyse, args.depth ?? 14, style.linePlies) : undefined
        // A trap that stays on the board for several moves is told once.
        const trapKey = found && `${plies[i].color} ${found.san} ${found.line[0] ?? ''}`
        const trap = trapKey && !trapsTold.has(trapKey) ? found : undefined
        if (trapKey) trapsTold.add(trapKey)
        const facts: MomentFacts = {
          ...base, best: cut(base.best), second: base.second && { ...base.second, line: base.second.line.slice(0, style.linePlies) },
          board: boardWords(base.fen), effects: moveEffects(base.fen, base.san),
          insights: momentInsights(plies, review, coach, i),
          long: long.map((f) => longFactText(f, 'en')),
          longPlaces: long.flatMap((f) => (f.piece ? f.squares.map((s) => `${f.piece}${s}`) : [])),
          ...(trap ? { trap } : {}),
        }
        if (args.theory && i < THEORY_PLIES) facts.theory = await args.theory(plies, i).catch(() => undefined)
        facts.ahead = await foresight(plies, i, style.linePlies, args.analyse, args.depth)
        facts.focus = remarkFocus(facts, review.moves[i].quality, long)
        if (args.similar) facts.examples = await args.similar(facts).catch(() => [])
        const said = Object.keys(remarks).map(Number).sort((a, b) => b - a).filter((p) => p <= i).slice(0, 4).map((p) => remarks[p])
        const comment = await writeEditedComment(facts, { lang, level, audience, said }, complete)
        if (comment) remarks[i + 1] = comment
      } catch {
        // The template remark stays; only a stop ends the run.
        if (signal?.aborted) throw aborted()
      }
      onProgress?.(++done, jobs.length + 1)
    }
  }
  await Promise.all(Array.from({ length: LANES }, lane))
  if (signal?.aborted) throw aborted()
  const intro = Object.keys(remarks).length ? await writeIntro(args, audience, remarks).catch(() => undefined) : undefined
  onProgress?.(jobs.length + 1, jobs.length + 1)
  return { remarks, ...(intro ? { intro } : {}) }
}

/** The request for the opening paragraph: the remarks already written are its only source. */
export function introPrompt(args: Pick<GameRemarksArgs, 'plies' | 'review' | 'lang' | 'white' | 'black'>, audience: Audience, remarks: Record<number, string>): LlmRequest {
  const { plies, review, lang } = args
  const last = plies[plies.length - 1]
  const opening = openingName(plies.map((p) => p.san), 'en')
  const label = (n: number) => `${plies[n - 1].moveNumber}${plies[n - 1].color === 'white' ? '.' : '...'}${plies[n - 1].san}`
  const facts = [
    `White: ${args.white ?? 'unknown'}; Black: ${args.black ?? 'unknown'}.`,
    opening ? `Opening: ${opening}.` : '',
    `The game has ${last.moveNumber} moves; at the end ${last.san.includes('#') ? `${last.color === 'white' ? 'White' : 'Black'} gives mate` : verdictWords(last.after)}.`,
    `Accuracy: White ${Math.round(review.white.accuracy)}%, Black ${Math.round(review.black.accuracy)}%.`,
    'The remarks of the game, in order:',
    ...Object.keys(remarks).map(Number).sort((a, b) => a - b).map((n) => `${label(n)}: ${remarks[n]}`),
  ].filter(Boolean).join('\n')
  return {
    system: [
      'You open the commentary of a chess game in a book: two or three sentences that tell what the fight is about and when it is decided, and one last sentence with the lesson to take away.',
      VOICE, ...(COLOURS[lang] ? [COLOURS[lang]] : []),
      'Use only what the remarks say. No engine figures, no players, dates or events that are not given. Name at most two moves.',
      AUDIENCE_STYLE[audience].brief,
      `Write in ${langName(lang)}, with its piece letters: ${PIECE_LETTERS[lang] ?? PIECE_LETTERS.en}. Never call a player by a piece letter.`,
      'Answer with JSON only, exactly {"comment": "<the paragraph>"}.',
    ].join('\n'),
    messages: [{ role: 'user', text: facts }],
    json: { schema: SCHEMA },
    maxTokens: 700,
  }
}

/** What the game is about and what it teaches, told before the first move. */
async function writeIntro(args: GameRemarksArgs, audience: Audience, remarks: Record<number, string>): Promise<string | undefined> {
  const { plies, lang } = args
  const answer = await args.complete(introPrompt(args, audience, remarks))
  const text = localLetters(parseMomentComment(answer.text), lang).replace(/[{}()[\]]/g, '')
  const known = new Set(moveKeys(`${plies.map((p) => p.san).join(' ')} ${Object.values(remarks).join(' ')}`))
  const invented = moveKeys(text).some((k) => !known.has(k) && !/^p[a-h][1-8]$/.test(k))
  return invented || text.length > 1200 ? undefined : text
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
  const positions = plies.length + 1
  const { white, black } = playersOf(games, gameIndex, text)
  const { remarks, intro } = await writeGameRemarks({
    plies, review, complete, lang: options.lang, level: options.level, audience: options.audience, white, black, signal,
    analyse: reviewEngine(options.sfUrl), depth: options.depth, theory: openingPractice(options.lichessToken || undefined),
    onProgress: (done, total) => onProgress?.(positions + done, positions + total),
  })
  if (signal?.aborted) throw aborted()
  return commentedGameText({ plies, review }, games, gameIndex, text, options, remarks, intro)
}
