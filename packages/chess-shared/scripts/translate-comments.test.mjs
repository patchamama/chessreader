// scripts/translate-comments.mjs against a small comments.sqlite and a mocked
// OpenAI-compatible endpoint (no network).
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { leftovers, moveKeys, translateComments, validateRewrite } from './translate-comments.mjs'

// Vite 5 cannot resolve the node:sqlite builtin, so it is loaded with require.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')
const SCHEMA = new URL('../../../apps/api/migrations/005_position_comments.sql', import.meta.url)

const BOOK_TEXT = 'Morphy played 9.Bg5 and Black was lost after 10...b5.'
const STUDY_TEXT = 'After 12...Nb6 the knight eyes c4 and d5.'

let dir
let dbPath
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'translate-'))
  dbPath = join(dir, 'comments.sqlite')
  const db = new DatabaseSync(dbPath)
  db.exec(readFileSync(SCHEMA, 'utf8'))
  db.exec('ALTER TABLE position_comments ADD COLUMN move_number INTEGER')
  db.exec(`INSERT INTO comment_sources VALUES (1, 'book', 'Invented book', 'An Author', 'en', 1), (2, 'lichess', 'Invented study', 'coach', 'en', 2);
    INSERT INTO comment_games VALUES ('1-1', 1, 'Morphy', 'Duke', NULL, '1. e4 *'), ('2-1', 2, NULL, NULL, NULL, '1. d4 *');
    INSERT INTO position_comments (id, hash, position, game_id, ply, san, lang, text, move_number) VALUES
      (1, 'aa', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -', '1-1', 17, 'Bg5', 'en', '${BOOK_TEXT}', 9),
      (2, 'bb', 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -', '2-1', 24, 'Nb6', 'en', '${STUDY_TEXT}', 12);`)
  db.close()
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const rows = () => {
  const db = new DatabaseSync(dbPath)
  const all = db.prepare('SELECT comment_id, lang, text FROM comment_translations ORDER BY comment_id, lang').all().map((r) => ({ ...r }))
  db.close()
  return all
}

/** An endpoint answering from a function of the request body; records every call. */
function endpoint(answer) {
  const calls = []
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body)
    calls.push({ url: String(url), headers: init.headers, body })
    const content = answer(body)
    return { ok: true, status: 200, json: async () => ({ model: body.model, choices: [{ message: { content } }] }) }
  }
  return { calls, fetchImpl }
}
const userText = (body) => body.messages.find((m) => m.role === 'user').content
const run = (opts, fetchImpl) => translateComments(
  { db: dbPath, baseUrl: 'http://llm.test/v1', model: 'tiny', langs: ['es', 'de'], review: join(dir, 'review.jsonl'), ...opts },
  { fetchImpl, sleep: async () => {}, log: () => {} },
)
const review = () => readFileSync(join(dir, 'review.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))

describe('move keys', () => {
  it('see the same move in any piece letters and flag a lost one', () => {
    expect(moveKeys('12...Nb6')).toEqual(moveKeys('12...Cb6'))
    expect(moveKeys('Sb6 dxe5 O-O')).toEqual(['Pb6', 'pxe5', 'O-O'])
    expect(validateRewrite('After 12...Nb6 and 13.Bxe6', 'Tras 12...Cb6')).toEqual(['moves missing from the proposal: Bxe6'])
    expect(validateRewrite('After 12...Nb6', 'Tras 12...Cb6 el caballo')).toEqual([])
  })

  it('flag a move the proposal adds (the model must not invent moves)', () => {
    expect(validateRewrite('After 12...Nb6', 'Tras 6.Ae3 y 12...Cb6')).toEqual(['moves added to the proposal: Ae3'])
  })
})

describe('translateComments', () => {
  it('translates into each language with that language\'s letters, writes rows and a review line per proposal', async () => {
    const { calls, fetchImpl } = endpoint((b) => {
      const es = b.messages[0].content.includes('Spanish')
      const text = userText(b).includes('Nb6') ? (es ? 'Tras 12...Cb6 el caballo mira c4 y d5.' : 'Nach 12...Sb6 zielt der Springer auf c4 und d5.')
        : (es ? 'Morphy jugó 9.Ag5 y tras 10...b5 las negras estaban perdidas.' : 'Morphy spielte 9.Lg5.') // German drops 10...b5
      return JSON.stringify({ text })
    })
    const summary = await run({}, fetchImpl)

    expect(calls).toHaveLength(4)
    expect(calls[0].url).toBe('http://llm.test/v1/chat/completions')
    expect(calls[0].body.model).toBe('tiny')
    expect(calls[0].headers.Authorization).toBeUndefined()
    expect(rows()).toEqual([
      { comment_id: 1, lang: 'es', text: 'Morphy jugó 9.Ag5 y tras 10...b5 las negras estaban perdidas.' },
      { comment_id: 2, lang: 'de', text: 'Nach 12...Sb6 zielt der Springer auf c4 und d5.' },
      { comment_id: 2, lang: 'es', text: 'Tras 12...Cb6 el caballo mira c4 y d5.' },
    ])
    expect(summary).toMatchObject({ written: 3, rejected: 1 })
    const rejected = review().find((r) => r.status === 'rejected')
    expect(rejected).toMatchObject({ id: 1, lang: 'de', action: 'translate', original: BOOK_TEXT, problems: ['moves missing from the proposal: b5'] })
  })

  it('is resumable: an existing translation is not asked again', async () => {
    const db = new DatabaseSync(dbPath)
    db.exec("INSERT INTO comment_translations VALUES (1, 'es', 'ya hecho'), (1, 'de', 'schon da')")
    db.close()
    const { calls, fetchImpl } = endpoint(() => JSON.stringify({ text: 'Tras 12...Cb6 x' }))
    await run({ langs: ['es'] }, fetchImpl)
    expect(calls).toHaveLength(1)
    expect(userText(calls[0].body)).toContain(STUDY_TEXT)
  })

  it('universalises first (row in the comment\'s own language) and translates the universal text; sends the key', async () => {
    const universal = 'After 12...Nb6 the knight eyes the c4 and d5 squares.'
    const { calls, fetchImpl } = endpoint((b) =>
      JSON.stringify({ text: b.messages[0].content.includes('any game') ? universal : 'Tras 12...Cb6 el caballo apunta a c4 y d5.' }))
    await run({ universal: true, langs: ['es'], sourceKind: 'lichess', key: 'sk-test' }, fetchImpl)

    expect(calls).toHaveLength(2)
    expect(calls[0].headers.Authorization).toBe('Bearer sk-test')
    expect(calls[0].body.messages[0].content).toMatch(/no player names/i)
    expect(userText(calls[1].body)).toContain(universal)
    expect(rows()).toEqual([
      { comment_id: 2, lang: 'en', text: universal },
      { comment_id: 2, lang: 'es', text: 'Tras 12...Cb6 el caballo apunta a c4 y d5.' },
    ])
  })

  it('dry run: asks the model and writes the review, never the database; limit counts comments', async () => {
    const { calls, fetchImpl } = endpoint(() => JSON.stringify({ text: 'Morphy jugó 9.Ag5 y tras 10...b5 todo acabó.' }))
    const summary = await run({ dryRun: true, limit: 1, langs: ['es'] }, fetchImpl)
    expect(calls).toHaveLength(1)
    expect(rows()).toEqual([])
    expect(summary).toMatchObject({ written: 0, accepted: 1 })
    expect(review()).toEqual([expect.objectContaining({ id: 1, lang: 'es', status: 'accepted', dryRun: true })])
  })

  it('records an answer that is not JSON as failed and goes on', async () => {
    const { fetchImpl } = endpoint((b) => (userText(b).includes('Nb6') ? 'sorry, no' : JSON.stringify({ text: 'Morphy jugó 9.Ag5 y 10...b5.' })))
    const summary = await run({ langs: ['es'] }, fetchImpl)
    expect(summary).toMatchObject({ written: 1, failed: 1 })
    expect(review().find((r) => r.id === 2)).toMatchObject({ status: 'failed', problems: ['The model did not answer with JSON.'] })
  })
})

/** Ollama's native /api/chat answering from a function of the request body. */
function ollama(answer) {
  const calls = []
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body)
    calls.push({ url: String(url), body })
    if (String(url).endsWith('/api/generate')) return { ok: true, status: 200, json: async () => ({}) }
    return { ok: true, status: 200, json: async () => ({ model: body.model, message: { content: answer(body) } }) }
  }
  return { calls, fetchImpl }
}
const v2 = (opts, fetchImpl) => translateComments({ db: dbPath, model: 'gpt-oss:20b', translateModel: 'translategemma:27b', ollama: true, v2: true, universal: true, langs: ['es'], delayMs: 0, review: join(dir, 'review.jsonl'), ...opts }, { fetchImpl, sleep: async () => {}, log: () => {} })

describe('v2: Ollama native, figurines, skipped comments, two models', () => {
  it('keeps the models loaded, sends moves as figurines and uses one model to universalise and another to translate', async () => {
    const { calls, fetchImpl } = ollama((b) => JSON.stringify({ text: b.model === 'gpt-oss:20b' ? 'After 12...♘b6 the knight eyes c4 and d5.' : 'Tras 12...♘b6 el caballo apunta a c4 y d5.' }))
    await v2({ sourceKind: 'lichess' }, fetchImpl)
    const chats = calls.filter((c) => c.url.endsWith('/api/chat'))
    expect(calls.filter((c) => c.url.endsWith('/api/generate')).map((c) => [c.body.model, c.body.keep_alive])).toEqual([['gpt-oss:20b', -1], ['translategemma:27b', -1]])
    expect(chats.map((c) => c.body.model)).toEqual(['gpt-oss:20b', 'translategemma:27b'])
    expect(chats.every((c) => c.body.keep_alive === -1)).toBe(true)
    expect(chats[0].body.messages[1].content).toContain('12...♘b6')
    expect(rows()).toEqual([
      { comment_id: 2, lang: 'en', text: 'After 12...♘b6 the knight eyes c4 and d5.' },
      { comment_id: 2, lang: 'es', text: 'Tras 12...♘b6 el caballo apunta a c4 y d5.' },
    ])
  })

  it('a comment with no chess content left is dropped: an empty row in its own language, no translations, never asked again', async () => {
    const { calls, fetchImpl } = ollama(() => JSON.stringify({ text: '', skip: true }))
    const summary = await v2({ sourceKind: 'lichess' }, fetchImpl)
    expect(calls.filter((c) => c.url.endsWith('/api/chat'))).toHaveLength(1)
    expect(rows()).toEqual([{ comment_id: 2, lang: 'en', text: '' }])
    expect(summary).toMatchObject({ dropped: 1, written: 1 })
    const again = ollama(() => JSON.stringify({ text: 'x' }))
    await v2({ sourceKind: 'lichess' }, again.fetchImpl)
    expect(again.calls.filter((c) => c.url.endsWith('/api/chat'))).toHaveLength(0)
  })

  it('a universal rewrite that is rejected is not translated: the original names its players', async () => {
    const { calls, fetchImpl } = ollama(() => JSON.stringify({ text: 'Nothing like the original, but ♗h6 wins.' }))
    const summary = await v2({ sourceKind: 'lichess' }, fetchImpl)
    expect(calls.filter((c) => c.url.endsWith('/api/chat'))).toHaveLength(1)
    expect(summary).toMatchObject({ rejected: 1, written: 0 })
    expect(rows()).toEqual([])
  })

  it('phase normalize only standardises (no translation); phase translate only translates what is already standardised', async () => {
    const answer = (b) => JSON.stringify({ text: b.messages[1].content.includes('♘b6') ? 'After 12...♘b6 the knight eyes c4 and d5.' : 'The ♗g5 and ...b5 are strong.' })
    const first = ollama(answer)
    await v2({ phase: 'normalize' }, first.fetchImpl)
    expect(first.calls.filter((c) => c.url.endsWith('/api/chat'))).toHaveLength(2)
    expect(rows().map((r) => `${r.comment_id}:${r.lang}`)).toEqual(['1:en', '2:en'])
    const second = ollama(answer)
    await v2({ phase: 'translate' }, second.fetchImpl)
    expect(second.calls.filter((c) => c.url.endsWith('/api/chat')).map((c) => c.body.model)).toEqual(['translategemma:27b', 'translategemma:27b'])
    expect(rows().map((r) => `${r.comment_id}:${r.lang}`)).toEqual(['1:en', '1:es', '2:en', '2:es'])
  })

  it('phase translate leaves a comment that was never standardised alone', async () => {
    const { calls, fetchImpl } = ollama(() => JSON.stringify({ text: 'x' }))
    await v2({ phase: 'translate' }, fetchImpl)
    expect(calls.filter((c) => c.url.endsWith('/api/chat'))).toHaveLength(0)
  })

  it('only-lang works on the comments written in that language', async () => {
    const { calls, fetchImpl } = ollama(() => JSON.stringify({ text: 'x' }))
    await v2({ phase: 'normalize', onlyLang: 'es' }, fetchImpl)
    expect(calls.filter((c) => c.url.endsWith('/api/chat'))).toHaveLength(0)
  })

  it('works on several comments at once and gets through all of them', async () => {
    const { calls, fetchImpl } = ollama((b) => JSON.stringify({ text: b.messages[1].content.includes('♘b6') ? 'After 12...♘b6 the knight eyes c4 and d5.' : 'The ♗g5 and ...b5 are strong.' }))
    const summary = await v2({ concurrency: 2 }, fetchImpl)
    expect(summary.comments).toBe(2)
    expect(calls.filter((c) => c.url.endsWith('/api/chat'))).toHaveLength(4)
    expect(rows().map((r) => `${r.comment_id}:${r.lang}`)).toEqual(['1:en', '1:es', '2:en', '2:es'])
  })
})

describe('the universal prompt keeps quotations and who said them', () => {
  it('does not ask to remove quoted authors and tells to keep the quote with its author', async () => {
    const { universalPromptV2 } = await import('./translate-comments.mjs')
    const { system } = universalPromptV2({ fen: 'x', move: 'e4', text: 't', lang: 'en' })
    expect(system).not.toMatch(/quoted author/i)
    expect(system).toMatch(/keep every quotation/i)
    expect(system).toMatch(/who said it/i)
  })
})

describe('the universal prompt drops what the game played afterwards', () => {
  it('tells to remove categorical references to later moves, or to skip a comment that is only that', async () => {
    const { universalPromptV2 } = await import('./translate-comments.mjs')
    const { system } = universalPromptV2({ fen: 'x', move: 'e4', text: 't', lang: 'en' })
    expect(system).toMatch(/played AFTER this position/)
    expect(system).toMatch(/remove those parts/i)
    expect(system).toMatch(/nothing useful remains.*skip/is)
    // The move just played and hypothetical lines stay allowed.
    expect(system).toMatch(/hypothetical/i)
  })
})

describe('validateRewrite: strict and moderate removal of moves', () => {
  const original = 'The knight eyes c4. Then White played 13 ♘xe5 ♗xe5 14 ♕h5.'
  const shorter = 'The knight eyes c4.'

  it('strict (the default) rejects any move that is not in the proposal', async () => {
    const { validateRewrite } = await import('./translate-comments.mjs')
    expect(validateRewrite(original, shorter)[0]).toMatch(/moves missing/)
    expect(validateRewrite(original, shorter, { removal: 'strict', move: '12...♘b6' })[0]).toMatch(/moves missing/)
  })

  it('moderate lets moves go when the comment speaks of later play: a "then/later" cue or a later move number', async () => {
    const { validateRewrite } = await import('./translate-comments.mjs')
    expect(validateRewrite(original, shorter, { removal: 'moderate', move: '12...♘b6' })).toEqual([])
    // A move number after the commented move, with no word cue at all.
    expect(validateRewrite('Strong knight. 13 ♘xe5 ♗xe5 14 ♕h5 wins.', 'Strong knight.', { removal: 'moderate', move: '12...♘b6' })).toEqual([])
    // Spanish and German cues.
    expect(validateRewrite('El caballo es fuerte. Después jugó ♘xe5.', 'El caballo es fuerte.', { removal: 'moderate', move: '12...♘b6' })).toEqual([])
    expect(validateRewrite('Der Springer ist stark. Danach folgte ♘xe5.', 'Der Springer ist stark.', { removal: 'moderate', move: '12...♘b6' })).toEqual([])
  })

  it('moderate still rejects a move dropped without any allusion to later play, and one that is earlier or the same', async () => {
    const { validateRewrite } = await import('./translate-comments.mjs')
    expect(validateRewrite('The knight on ♘b6 eyes c4 and d5.', 'The knight eyes c4 and d5.', { removal: 'moderate', move: '12...♘b6' })[0]).toMatch(/moves missing/)
    expect(validateRewrite('Strong. 10 ♘xe5 ♗xe5 was the idea.', 'Strong.', { removal: 'moderate', move: '12...♘b6' })[0]).toMatch(/moves missing/)
  })

  it('never lets a proposal add a move, in either mode', async () => {
    const { validateRewrite } = await import('./translate-comments.mjs')
    expect(validateRewrite(original, 'The knight eyes c4 and ♗g5.', { removal: 'moderate', move: '12...♘b6' })[0]).toMatch(/moves added/)
  })

  it('the batch rejects a universal text that dropped the commented move itself, whatever the mode', async () => {
    for (const removal of ['moderate', 'strict']) {
      const { fetchImpl } = ollama(() => JSON.stringify({ text: 'The knight eyes c4 and d5.' }))
      await v2({ sourceKind: 'lichess', removal, phase: 'normalize' }, fetchImpl)
      expect(rows().find((r) => r.lang === 'en')).toBeUndefined()
    }
  })

  it('a translation is always strict', async () => {
    const { validateRewrite } = await import('./translate-comments.mjs')
    expect(validateRewrite('Then ♘xe5 wins.', 'Luego gana.', { removal: 'strict' })[0]).toMatch(/moves missing/)
  })
})

describe('translations are made from the normalization', () => {
  it('refuses to translate without the normalized text (v2 without --universal)', async () => {
    const { fetchImpl } = ollama(() => JSON.stringify({ text: 'x' }))
    await expect(v2({ universal: false, phase: 'translate' }, fetchImpl)).rejects.toThrow(/normalized text/)
    await expect(v2({ universal: false }, fetchImpl)).rejects.toThrow(/normalized text/)
  })
  it('normalizing alone does not need it', async () => {
    const { fetchImpl } = ollama(() => JSON.stringify({ text: 'The ♗g5 and ...b5 are strong.' }))
    await expect(v2({ universal: false, phase: 'normalize' }, fetchImpl)).resolves.toBeTruthy()
  })
})

describe('quotations keep their author in both prompts, and the translation translates the quote', () => {
  it('the normalization keeps the quotation and its author together', async () => {
    const { universalPromptV2 } = await import('./translate-comments.mjs')
    const { system } = universalPromptV2({ fen: 'x', move: 'e4', text: 't', lang: 'en' })
    expect(system).toMatch(/quotation together with (its author|who said it)/i)
  })
  it('the translation keeps the author in the quotation, translates the quoted words and leaves the name as it is', async () => {
    const { translatePromptV2 } = await import('./translate-comments.mjs')
    const { system } = translatePromptV2({ text: 'Tarrasch said: "Chess, like love, is infectious."', lang: 'en' }, 'es')
    expect(system).toMatch(/quotation/i)
    expect(system).toMatch(/author/i)
    expect(system).toMatch(/translate the quoted (words|text)/i)
    expect(system).toMatch(/name\b.*\bas (it is|written)/i)
  })
})

describe('v3: what still ties a text to its game', () => {
  it('cuts the engine lines pasted into a book, not the prose after them', async () => {
    const { withoutEngineDump } = await import('./translate-comments.mjs')
    expect(withoutEngineDump('Stockfish 14 eval: [+0.06] 12 ♕g3 g6 13 ♕e3 ♕a5 14 e5 dxe5 15 fxe5 ♘d5 16 ♘xd5 ♕xd5 Ahora, tras 12 ♕g3, llega 12…g6.')).toBe('Ahora, tras 12 ♕g3, llega 12…g6.')
    expect(withoutEngineDump('Stockfish 14.1 eval: [-0.67] 20…♗c5 21 ♕xb6 Buena jugada.')).toBe('Buena jugada.')
    expect(withoutEngineDump('Una jugada normal: 12 ♕g3.')).toBe('Una jugada normal: 12 ♕g3.')
  })

  it('cuts a move number left hanging at the end', async () => {
    const { withoutHangingNumber } = await import('./translate-comments.mjs')
    expect(withoutHangingNumber('La columna se abre. 15…')).toBe('La columna se abre.')
    expect(withoutHangingNumber('Ganaba 15 ♕g3')).toBe('Ganaba 15 ♕g3')
    expect(withoutHangingNumber('Tiene un peón más en la jugada 40.')).toBe('Tiene un peón más en la jugada 40.')
  })

  it('finds names, references and English sides, and leaves the author of an opinion', async () => {
    const { leftovers } = await import('./translate-comments.mjs')
    const of = (text, players = ['Taimanov, Mark', 'Euwe, Max'], lang = 'es') => leftovers(text, { lang, players })
    expect(of('Taimanov comienza a jugar sin precisión.')[0]).toContain('Taimanov')
    expect(of('Según Euwe, las blancas están mejor.')).toEqual([])
    expect(of('Las blancas están mejor (Euwe).')).toEqual([])
    expect(of('Black ha jugado bien.')[0]).toContain('las negras')
    expect(of('Black has played well.', [], 'en')).toEqual([])
    expect(of('Ya se vio (tomo I, partida núm. 18).')[0]).toContain('tomo I')
    expect(of('The file opens; see the next note.', [], 'en').length).toBe(1)
    expect(of('Las blancas ganan un peón.')).toEqual([])
  })
})

describe('v3: asking again and doing it over', () => {
  const V3 = { universal: true, v2: true, v3: true, phase: 'normalize', sourceKind: 'lichess', langs: [] }
  it('asks once more naming what is wrong, and sends the reasoning effort', async () => {
    const { calls, fetchImpl } = endpoint((b) => JSON.stringify({ text: b.messages.length > 2 ? 'After 12...♘b6 the knight eyes c4 and d5.' : 'After 12...♘b6 the knight eyes c4 and d5; see the next note.' }))
    const summary = await run({ ...V3, reasoning: 'none' }, fetchImpl)
    expect(calls).toHaveLength(2)
    expect(calls[0].body.reasoning_effort).toBe('none')
    expect(calls[1].body.messages.at(-1).content).toContain('next note')
    expect(summary).toMatchObject({ accepted: 1, rejected: 0 })
    expect(review()).toHaveLength(1)
    expect(calls[0].body.chat_template_kwargs).toBeUndefined()
  })

  it('asks again when a move changes its piece, and refuses it when it still does', async () => {
    const { calls, fetchImpl } = endpoint(() => JSON.stringify({ text: 'After 12...♗b6 Black eyes c4 and d5.' }))
    const summary = await run(V3, fetchImpl)
    expect(calls).toHaveLength(2)
    expect(calls[1].body.messages.at(-1).content).toContain('the original does not have the move 12...♗b6')
    expect(summary).toMatchObject({ accepted: 0, rejected: 1 })
    expect(rows()).toEqual([])
  })

  it('accepts a text that names the commented move although the original does not', async () => {
    const db = new DatabaseSync(dbPath)
    db.exec("UPDATE position_comments SET text = 'The knight eyes c4 and d5.' WHERE id = 2")
    db.close()
    const { fetchImpl } = endpoint(() => JSON.stringify({ text: '12...♘b6 eyes c4 and d5.' }))
    expect(await run(V3, fetchImpl)).toMatchObject({ accepted: 1, rejected: 0 })
  })

  it('stores figurines when the model copies the commented move with letters', async () => {
    const { calls, fetchImpl } = endpoint(() => JSON.stringify({ text: '12...Nb6 eyes c4 and d5.' }))
    await run(V3, fetchImpl)
    expect(userText(calls[0].body)).toContain('Last move: 12...♘b6')
    expect(rows()[0].text).toBe('12...♘b6 eyes c4 and d5.')
  })

  it('gives the model the moves of a scan in figurines and Latin letters', async () => {
    const db = new DatabaseSync(dbPath)
    db.exec("UPDATE position_comments SET lang = 'es', text = 'Evita Ch5 y 13 Nхе4.' WHERE id = 2")
    db.close()
    const { calls, fetchImpl } = endpoint(() => JSON.stringify({ text: 'Evita ♘h5 y 13 ♘xe4.' }))
    expect(await run(V3, fetchImpl)).toMatchObject({ accepted: 1 })
    expect(userText(calls[0].body)).toContain('Evita ♘h5 y 13 ♘xe4.')
  })

  describe('--again-same', () => {
    const SAME = 'After 12...♘b6 the knight eyes c4 and d5.'
    const store = (text) => {
      const db = new DatabaseSync(dbPath)
      db.exec(`DELETE FROM comment_translations; INSERT INTO comment_translations VALUES (2, 'en', '${text}'), (2, 'es', 'traducido')`)
      db.close()
    }
    it('asks again, for other words, a text that came back as the original, once', async () => {
      store(SAME)
      const { calls, fetchImpl } = endpoint(() => JSON.stringify({ text: 'With 12...♘b6 Black aims the knight at c4 and d5.' }))
      await run(V3, fetchImpl)
      expect(calls).toHaveLength(0)
      expect(await run({ ...V3, againSame: true }, fetchImpl)).toMatchObject({ accepted: 1 })
      expect(calls[0].body.messages[0].content).toContain('in your own words')
      expect(rows()).toEqual([{ comment_id: 2, lang: 'en', text: 'With 12...♘b6 Black aims the knight at c4 and d5.' }])
      store(SAME)
      await run({ ...V3, againSame: true }, fetchImpl)
      expect(calls).toHaveLength(1)
    })
    it('leaves a text that already differs from the original', async () => {
      store('12...♘b6 looks at c4 and d5.')
      const { calls, fetchImpl } = endpoint(() => '{}')
      await run({ ...V3, againSame: true }, fetchImpl)
      expect(calls).toHaveLength(0)
    })
    it.each([['a wrong move', { text: '12...♗b6 looks at c4 and d5.' }], ['nothing useful', { text: '', skip: true }]])('keeps the text it had when the second answer brings %s', async (_, answer) => {
      store(SAME)
      const { fetchImpl } = endpoint(() => JSON.stringify(answer))
      expect(await run({ ...V3, againSame: true }, fetchImpl)).toMatchObject({ accepted: 0, dropped: 0 })
      expect(rows().map((r) => r.text)).toEqual([SAME, 'traducido'])
    })
  })

  it('turns the thinking of GLM off with its own switch', async () => {
    const { calls, fetchImpl } = endpoint(() => JSON.stringify({ text: 'After 12...♘b6 the knight eyes c4 and d5.' }))
    await run({ ...V3, model: 'nan/glm5.3-flash', reasoning: 'none' }, fetchImpl)
    expect(calls[0].body.chat_template_kwargs).toEqual({ enable_thinking: false })
  })

  it('--redo writes the text again, drops its old translations and does not repeat a comment already redone', async () => {
    const db = new DatabaseSync(dbPath)
    db.exec("INSERT INTO comment_translations VALUES (2, 'en', 'old text'), (2, 'es', 'texto viejo'), (1, 'de', 'bleibt')")
    db.close()
    const { calls, fetchImpl } = endpoint(() => JSON.stringify({ text: 'After 12...♘b6 the knight eyes c4 and d5.' }))
    await run(V3, fetchImpl)
    expect(calls).toHaveLength(0)
    await run({ ...V3, redo: true }, fetchImpl)
    expect(calls).toHaveLength(1)
    expect(rows()).toEqual([{ comment_id: 1, lang: 'de', text: 'bleibt' }, { comment_id: 2, lang: 'en', text: 'After 12...♘b6 the knight eyes c4 and d5.' }])
    await run({ ...V3, redo: true }, fetchImpl)
    expect(calls).toHaveLength(1)
  })
})

describe('leftovers: what a rewrite may not turn round or add', () => {
  const of = (original, text, lang = 'es') => leftovers(text, { lang, original })
  it('names a rewrite that speaks of the other side', () => {
    expect(of('Las blancas tienen una presión tangible en caso de obstinarse con 25…♖ae8.', 'Las negras tienen una presión tangible si se obstinan con 25…♖ae8.').join()).toContain('the other side')
    expect(of('White keeps the pressure.', 'Black keeps the pressure.', 'en').join()).toContain('the other side')
  })
  it('lets a player become a side, and both sides stay', () => {
    expect(of('Tal quiere atacar.', 'Las negras quieren atacar.')).toEqual([])
    expect(of('Las blancas atacan.', 'Las blancas atacan y las negras se defienden.')).toEqual([])
    expect(of('El alfil de casillas negras domina.', 'Las blancas dominan con el alfil.')).toEqual([])
  })
  it('names an extra pawn or piece that the original does not mention', () => {
    expect(of('Las negras se rinden.', 'Las negras se rinden: las blancas tienen un peón de más.').join()).toContain('material')
    expect(of('Las blancas tienen un peón de más.', 'Las blancas cuentan con un peón de más.')).toEqual([])
    expect(of('Con peón de ventaja, ganan las blancas.', 'Las blancas ganan con un peón de más.')).toEqual([])
  })
})

describe('a server that stops answering', () => {
  const down = () => { throw new TypeError('fetch failed') }
  it('waits for it and loses no comment', async () => {
    let n = 0
    const { fetchImpl } = endpoint((b) => JSON.stringify({ text: userText(b).split('Comment:\n').pop() }))
    const summary = await run({ v3: true, universal: true, phase: 'normalize' }, async (...a) => (++n <= 10 ? down() : fetchImpl(...a)))
    expect(summary.failed).toBe(0)
    expect(n).toBeGreaterThanOrEqual(12)
  })
  it('gives up in the end', async () => {
    const summary = await run({ v3: true, universal: true, phase: 'normalize' }, down)
    expect(summary.failed).toBe(2)
  })
})
