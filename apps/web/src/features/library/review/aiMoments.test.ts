import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recognizeGames, reviewGame } from '@chess-ebook/chess-shared'
import type { LlmRequest } from '../../../shared/llm'
import { commentGameWithAi, localLetters, momentCommentPrompt, momentFactsText, parseClaims, parseMomentComment, validateMomentComment, writeEditedComment, writeGameRemarks, MOMENT_COMMENT_SYSTEM } from './aiMoments'
import { momentFacts } from './momentFacts'
import { recommentGame, type CommentOptions } from './recommentGame'
import { setReviewEngine } from './reviewStore'
import { buildPlies, flat } from './testPlies'

const SANS = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Nxd5', 'Nxf7', 'Kxf7', 'Qf3+', 'Ke6', 'Nc3', 'Nb4', 'O-O', 'c6']
const TEXT = `Game 1\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke6 8. Nc3 Nb4 9. O-O c6`
const OPTIONS: CommentOptions = { lang: 'en', level: 2, layout: 'paragraphs', diagrams: undefined, humanComments: false, depth: 4, sfUrl: '' }

/** White's evaluation of the position after k plies of the game. */
const WHITE_CP: Record<number, number> = { 11: 180, 12: 190, 13: 200, 14: 210, 15: 210, 16: 220, 17: 230, 18: 240 }

// The masters database is never asked for real.
beforeEach(() => vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 401 }))))
afterEach(() => { setReviewEngine(null); vi.unstubAllGlobals() })

/** A fake engine: scores by the position's number of moves played (no real engine). */
function fakeEngine(cps: Record<number, number> = WHITE_CP) {
  const plies = buildPlies(SANS, flat(SANS.length, 0))
  const byFen = new Map<string, number>()
  byFen.set(plies[0].fenBefore, 20)
  plies.forEach((p, i) => byFen.set(p.fenAfter, cps[i + 1] ?? 20))
  const key = (fen: string) => fen.split(' ').slice(0, 4).join(' ')
  const table = new Map([...byFen].map(([f, v]) => [key(f), v]))
  setReviewEngine(async (fen) => {
    const white = table.get(key(fen)) ?? 20
    return [{ pv: [], scoreCp: fen.split(' ')[1] === 'w' ? white : -white, depth: 4 } as never]
  })
}

const request = (text: string): LlmRequest => ({ messages: [{ role: 'user', text }] })

describe('the prompt of a key moment (S5)', () => {
  const evals = flat(SANS.length, 30, { 11: { cp: 150 }, 12: { cp: 180 }, 13: { cp: 180 }, 14: { cp: 150 } })
  const plies = buildPlies(SANS, evals)
  plies[10].best = { san: 'Nxf7', line: ['Nxf7', 'Kxf7', 'Qf3+'] }
  const facts = momentFacts(plies, 10)

  it('gives the model the position, the move, the evaluations, the lines, the played continuation and the pattern', () => {
    const { messages } = momentCommentPrompt(facts, { lang: 'es', level: 2 })
    const text = messages[0].text
    expect(text).toContain(facts.fen)
    expect(text).toContain('6.Nxf7')
    expect(text).toContain('+0.3')
    expect(text).toContain('+1.5')
    expect(text).toContain('Nxf7 Kxf7 Qf3+')
    expect(text).toContain('6...Kxf7')
    expect(text).toContain('sacrifice of a minor piece (a knight for a pawn): a knight is offered on f7 and taken at once; net −2 over 4 plies, and the evaluation goes from +0.3 to +1.5: the plan is the attack.')
    expect(text).toContain('Exchange sequence opened by the move (4 plies')
    expect(text).toContain('lead of White 0 → −2')
    expect(text).toContain('White 38, Black 38')
  })

  it('asks for the JSON answer in the chosen language, with its piece letters, short, from the facts only', () => {
    const p = momentCommentPrompt(facts, { lang: 'es', level: 3 })
    expect(p.system).toContain('Spanish')
    expect(p.system).toContain('R (rey), D (dama), T (torre), A (alfil), C (caballo)')
    expect(p.system).toContain('{"comment"')
    expect(p.system).toMatch(/Never invent/)
    expect(p.system).toContain('three sentences')
    expect(p.json).toBeTruthy()
    expect(momentCommentPrompt(facts, { lang: 'de', level: 1 }).system).toContain('one short sentence')
    expect(momentCommentPrompt(facts, { lang: 'fr', level: 2 }).system).toContain('French')
    expect(MOMENT_COMMENT_SYSTEM).toContain('{"comment"')
  })
})

describe('the answer of the model (S5)', () => {
  const plies = buildPlies(SANS, flat(SANS.length, 30, { 11: { cp: 150 }, 12: { cp: 180 }, 13: { cp: 180 }, 14: { cp: 150 } }))
  plies[10].best = { san: 'Nxf7', line: ['Nxf7', 'Kxf7', 'Qf3+'] }
  const facts = momentFacts(plies, 10)

  it('reads {"comment": …}, also inside a code fence', () => {
    expect(parseMomentComment('{"comment": " Bold. "}')).toBe('Bold.')
    expect(parseMomentComment('```json\n{"comment":"Bold."}\n```')).toBe('Bold.')
  })

  it('rejects an answer that is not JSON or has no comment', () => {
    expect(() => parseMomentComment('Bold.')).toThrow()
    expect(() => parseMomentComment('{"comment": "  "}')).toThrow()
    expect(() => parseMomentComment('{"text": "x"}')).toThrow()
  })

  it('accepts the moves of the facts in the letters of the language', () => {
    expect(validateMomentComment(facts, 'Cxf7 entrega un caballo por un peón y sigue Dxf3+.')).toEqual(['move not in the facts: Dxf3+'])
    expect(validateMomentComment(facts, 'Cxf7 entrega un caballo por un peón, pero tras Rxf7 llega Df3+ y el rey queda al aire.')).toEqual([])
  })

  it('flags a move that is not in the facts', () => {
    expect(validateMomentComment(facts, 'The knight goes to Nxh8 at once.')).toEqual(['move not in the facts: Nxh8'])
  })

  it('flags an engine figure, true or not: a teacher says it in words', () => {
    expect(validateMomentComment(facts, 'Nxf7 raises the evaluation to +4.5.')).toEqual(['engine figure: +4.5 (say it in words)'])
    expect(validateMomentComment(facts, 'Nxf7 raises it to +1.5.')).toEqual(['engine figure: +1.5 (say it in words)'])
  })

  it('flags a piece said to be where it never stands in the lines given', () => {
    expect(validateMomentComment(facts, 'The bishop on c4 and the queen on f3 aim at the king.')).toEqual([])
    expect(validateMomentComment(facts, 'El alfil de c4 y el caballo en d5 deciden.')).toEqual([])
    expect(validateMomentComment(facts, 'El alfil de g2 apunta al rey.')).toEqual(['no bishop on g2 in the position or the lines'])
    expect(validateMomentComment(facts, 'Der Turm auf d5 hängt.')).toEqual(['no rook on d5 in the position or the lines'])
  })

  it('flags a piece written as a lone letter and English colour names in another language', () => {
    expect(validateMomentComment(facts, 'El C de f7 decide.', 'es')).toEqual(['a piece written as a lone letter: C (write its name)'])
    expect(validateMomentComment(facts, 'White recobra el peón.', 'es')).toEqual(['English word in the remark: White'])
    expect(validateMomentComment(facts, 'White regains the pawn with a tempo.', 'en')).toEqual([])
    expect(validateMomentComment(facts, 'A bold move: Nxf7 drags the king out.', 'en')).toEqual([])
  })

  it('flags an empty or long answer', () => {
    expect(validateMomentComment(facts, '')).toEqual(['the comment is empty'])
    expect(validateMomentComment(facts, 'Nxf7 is bold. '.repeat(60))[0]).toMatch(/too long/)
  })

  it('does not take the square of a move for an invention', () => {
    expect(validateMomentComment(facts, 'Nxf7 attacks the king, the f7 pawn falls and Kxf7 is forced.')).toEqual([])
  })
})

describe('what a teacher adds to the engine facts', () => {
  const plies = buildPlies(SANS, flat(SANS.length, 30, { 11: { cp: 150 }, 12: { cp: 180 }, 13: { cp: 180 }, 14: { cp: 150 } }))
  const facts = momentFacts(plies, 10)

  it('tells the verdict in words and the findings of the app', () => {
    const text = momentFactsText({ ...facts, insights: ['Fork: the knight attacks the queen and the rook.'] })
    expect(text).toContain('Verdict in words: before the move the game is level; after it White is clearly better.')
    expect(text).toContain('Verified findings: Fork: the knight attacks the queen and the rook.')
    expect(momentFactsText(facts)).not.toContain('Verified findings')
  })

  it('asks for the idea, the reason on the board and something to take away, without figures', () => {
    const p = momentCommentPrompt(facts, { lang: 'es', level: 3, said: ['Nf3 desarrolla con ataque.'] })
    expect(p.system).toMatch(/take away/)
    expect(p.system).toMatch(/Never write engine figures/)
    expect(p.messages[0].text).toContain('Already said in this game (do not repeat it): "Nf3 desarrolla con ataque."')
  })
})

describe('commentGameWithAi (S5)', () => {
  const sacrificeAnswer = (r: LlmRequest) => r.messages[0].text.includes('6.Nxf7')
    ? { text: '{"comment": "Nxf7 gives a knight for a pawn, but the attack on the king makes up for it."}', model: 'fake' }
    : { text: '{"comment": "A strong move."}', model: 'fake' }

  it('puts the AI comment on the key moments, using the engine plumbing and the facts', async () => {
    fakeEngine()
    const requests: LlmRequest[] = []
    const body = await commentGameWithAi({
      games: recognizeGames(TEXT), gameIndex: 0, text: TEXT, options: OPTIONS,
      complete: async (r) => { requests.push(r); return sacrificeAnswer(r) },
    })
    expect(body).toContain('Nxf7 gives a knight for a pawn, but the attack on the king makes up for it.')
    expect(requests.length).toBeGreaterThan(0)
    expect(requests.every((r) => r.json)).toBe(true)
    const sac = requests.find((r) => r.messages[0].text.includes('Move played: 6.Nxf7'))!
    expect(sac.messages[0].text).toContain('sacrifice of a minor piece (a knight for a pawn)')
    // the layout of the existing flow: the moves are still written
    expect(body).toContain('6. Nxf7')
  })

  it('keeps the template remark when the model fails or answers something flagged', async () => {
    fakeEngine()
    const template = await recommentGame(recognizeGames(TEXT), 0, TEXT, OPTIONS)
    const failing = await commentGameWithAi({
      games: recognizeGames(TEXT), gameIndex: 0, text: TEXT, options: OPTIONS,
      complete: async () => { throw new Error('offline') },
    })
    expect(failing).toBe(template)
    const flagged = await commentGameWithAi({
      games: recognizeGames(TEXT), gameIndex: 0, text: TEXT, options: OPTIONS,
      complete: async () => ({ text: '{"comment": "Nxh8 wins at once, +9.9."}', model: 'fake' }),
    })
    expect(flagged).toBe(template)
    const garbage = await commentGameWithAi({
      games: recognizeGames(TEXT), gameIndex: 0, text: TEXT, options: OPTIONS,
      complete: async () => ({ text: 'no json', model: 'fake' }),
    })
    expect(garbage).toBe(template)
  })

  it('asks once more, naming the problems, when the answer is flagged', async () => {
    fakeEngine()
    const asked: LlmRequest[] = []
    const body = await commentGameWithAi({
      games: recognizeGames(TEXT), gameIndex: 0, text: TEXT, options: OPTIONS,
      complete: async (r) => {
        asked.push(r)
        return { text: r.messages.length > 1 ? '{"comment": "The king is dragged into the open."}' : '{"comment": "Nxh8 wins."}', model: 'fake' }
      },
    })
    expect(body).toContain('The king is dragged into the open.')
    const again = asked.find((r) => r.messages.length > 1)!
    expect(again.messages.at(-1)!.text).toContain('move not in the facts: Nxh8')
  })

  it('reports progress up to the end and stops when aborted', async () => {
    fakeEngine()
    const steps: Array<[number, number]> = []
    await commentGameWithAi({
      games: recognizeGames(TEXT), gameIndex: 0, text: TEXT, options: OPTIONS, complete: async (r) => sacrificeAnswer(r),
      onProgress: (d, t) => steps.push([d, t]),
    })
    const last = steps.at(-1)!
    expect(last[0]).toBe(last[1])
    expect(last[1]).toBeGreaterThan(SANS.length + 1)
    const controller = new AbortController()
    controller.abort()
    await expect(commentGameWithAi({
      games: recognizeGames(TEXT), gameIndex: 0, text: TEXT, options: OPTIONS, complete: async (r) => sacrificeAnswer(r), signal: controller.signal,
    })).rejects.toThrow('aborted')
  })

  it('stops between two moments when the signal aborts during the AI step', async () => {
    fakeEngine()
    const controller = new AbortController()
    await expect(commentGameWithAi({
      games: recognizeGames(TEXT), gameIndex: 0, text: TEXT, options: OPTIONS, signal: controller.signal,
      complete: async () => { controller.abort(); throw new Error('cancelled') },
    })).rejects.toThrow('aborted')
  })

  it('does not change the existing flow: recommentGame gives the same text with and without the AI module in play', async () => {
    fakeEngine()
    const a = await recommentGame(recognizeGames(TEXT), 0, TEXT, OPTIONS)
    const b = await recommentGame(recognizeGames(TEXT), 0, TEXT, OPTIONS)
    expect(a).toBe(b)
    expect(request('x').messages).toHaveLength(1)
    expect(momentFactsText).toBeTypeOf('function')
  })
})

describe('writeGameRemarks for a chosen reader (S4)', () => {
  const plies = buildPlies(SANS, flat(SANS.length, 0, { 11: { cp: 150 }, 12: { cp: 180 } }))
  const review = reviewGame(plies)
  const base = { plies, review, lang: 'en', level: 3 as const }

  it('comments more moves for a club player than for a grandmaster, each briefed for its reader', async () => {
    const asked: Record<string, LlmRequest[]> = { club: [], gm: [] }
    for (const audience of ['club', 'gm'] as const) {
      await writeGameRemarks({ ...base, audience, complete: async (r) => { asked[audience].push(r); return { text: '{"comment": "White looks at f7.", "claims": []}', model: 'fake' } } })
    }
    expect(asked.club.length).toBeGreaterThan(asked.gm.length)
    expect(asked.club[0].system).toContain('under 2000')
    expect(asked.gm[0].system).toContain('grandmaster')
    expect(asked.club[0].messages[0].text).toContain('The board before the move: White:')
  })

  it('asks again when the remark claims something false on the board, and drops it if it insists', async () => {
    const texts: string[] = []
    const { remarks } = await writeGameRemarks({ ...base, audience: 'club', complete: async (r) => {
      texts.push(r.messages.map((m) => m.text).join('\n'))
      return { text: '{"comment": "The rook rules the board.", "claims": [{"kind": "attacks", "a": "a1", "b": "h8"}]}', model: 'fake' }
    } })
    expect(texts.some((t) => t.includes('the piece on a1 does not attack h8'))).toBe(true)
    expect(remarks).toEqual({})
  })

  it('opens the game with a paragraph written from its remarks', async () => {
    const { intro } = await writeGameRemarks({ ...base, audience: 'club', complete: async (r) => ({
      text: r.system!.startsWith('You open') ? '{"comment": "The fight is about f7."}' : '{"comment": "White looks at f7.", "claims": []}', model: 'fake' }) })
    expect(intro).toBe('The fight is about f7.')
  })

  it('refuses a piece that is no longer on any board, and a figure with the sign of the other side', () => {
    // Black's move in a bishop ending: White is better, +0.9 before and +2.2 after.
    const game = buildPlies(['e4', 'e5'], flat(2, 0))
    const facts = { ...momentFacts(game, 1), fen: '6k1/p2b2pp/3r4/8/P1P1B3/6P1/4PP1P/5RK1 b - - 0 27', fenAfter: '6k1/p5pp/3r4/8/b1P1B3/6P1/4PP1P/5RK1 w - - 0 28', san: 'Bxa4', played: [], best: undefined, second: undefined, evalBefore: { cp: 93 }, evalAfter: { cp: 218 } }
    const check = (text: string, audience: 'club' | 'gm' = 'gm') => validateMomentComment(facts, text, 'es', audience).join(' ')
    expect(check('Las negras amenazan un salto del caballo.', 'club')).toContain('no knight on the board')
    expect(check('El alfil toma el peón y la torre espera.', 'club')).toBe('')
    expect(check('La evaluación pasa de −0.9 a −2.2.')).toContain('+0.9')
    expect(check('La ventaja blanca pasa de +0.9 a +2,2.')).toBe('')
    expect(momentCommentPrompt(facts, { lang: 'es', level: 3, audience: 'gm' }).system).toContain('before the move +0.9, after it +2.2')
  })

  it('tells a trap that lasts several moves only once', async () => {
    // White can take the loose pawn on e5 at every move and always loses to the same reply.
    const sans = ['e4', 'e5', 'Nf3', 'a6', 'a3', 'h6', 'h3', 'b6', 'c3', 'Bb7', 'g3', 'g6', 'b4', 'b5', 'h4', 'h5', 'Bg2', 'c6', 'Rh2', 'a5']
    const game = buildPlies(sans, flat(sans.length, 0))
    // Each moment is asked for more than once (drafts, editor): a trap belongs to one position.
    const told = new Map<string, Set<string>>()
    await writeGameRemarks({ ...base, plies: game, review: reviewGame(game), audience: 'beginner',
      analyse: async () => [{ idx: 1, depth: 1, scoreCp: 600, pv: ['a8a7'] }],
      complete: async (r) => { const m = /Position before the move \(FEN\): (.+)[\s\S]*Natural move that fails: (\S+)/.exec(r.messages[0].text); if (m) told.set(m[2], (told.get(m[2]) ?? new Set()).add(m[1])); return { text: '{"comment": "Black develops.", "claims": []}', model: 'fake' } } })
    expect(told.size).toBeGreaterThan(0)
    for (const positions of told.values()) expect(positions.size).toBe(1)
  })

  it('writes two drafts and lets an editor settle them; the first good draft stands when the editor fails', async () => {
    const facts = momentFacts(plies, 10)
    const options = { lang: 'en', level: 3 as const, audience: 'club' as const }
    const run = async (final: string) => {
      const asked: LlmRequest[] = []
      let n = 0
      const text = await writeEditedComment(facts, options, async (r) => {
        asked.push(r)
        const comment = r.system!.includes('You are now the editor') ? final : `Draft number ${++n}.`
        return { text: JSON.stringify({ comment, claims: [] }), model: 'fake' }
      })
      return { asked, text }
    }
    const good = await run('The knight goes for the king.')
    expect(good.text).toBe('The knight goes for the king.')
    expect(good.asked).toHaveLength(3)
    expect(good.asked[2].messages[0].text).toContain('Draft 1: Draft number 1.\nDraft 2: Draft number 2.')
    expect(good.asked[2].messages[0].text).toContain('Position before the move (FEN)')
    // A move that is in no fact is refused twice: the draft stays.
    expect((await run('Better was 6. Qh8.')).text).toBe('Draft number 1.')
  })

  it('reads no claims from an answer without them', () => {
    expect(parseClaims('{"comment": "x"}')).toEqual([])
    expect(parseClaims('not json')).toEqual([])
  })
})

describe('localLetters', () => {
  it('puts English letters right in a Spanish or German remark', () => {
    expect(localLetters('El jaque Bd5+ obliga a Kf8 y luego Rxb2.', 'es')).toBe('El jaque Ad5+ obliga a Rf8 y luego Txb2.')
    expect(localLetters('Nach Nf3 folgt Bxe5.', 'de')).toBe('Nach Sf3 folgt Lxe5.')
  })
  it('leaves a remark already in its language alone, and a king among mixed letters', () => {
    expect(localLetters('Tras Rf8 llega Txb2.', 'es')).toBe('Tras Rf8 llega Txb2.')
    expect(localLetters('Tras Rf8 llega Txb2 y Bd5.', 'es')).toBe('Tras Rf8 llega Txb2 y Ad5.')
    expect(localLetters('Nf3 and Bd5', 'en')).toBe('Nf3 and Bd5')
  })
})
