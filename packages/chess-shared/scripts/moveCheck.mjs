// Are the moves of a rewritten comment the ones of its original? Pieces, squares,
// move numbers and sides are compared whatever letters each text is written in.
const PIECES = {
  en: { K: 'K', Q: 'Q', R: 'R', B: 'B', N: 'N' },
  es: { R: 'K', D: 'Q', T: 'R', A: 'B', C: 'N' },
  de: { K: 'K', D: 'Q', T: 'R', L: 'B', S: 'N' },
  fr: { R: 'K', D: 'Q', T: 'R', F: 'B', C: 'N' },
}
const FIGURINES = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' }
const FIGURINE_PIECES = { '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', '♙': '', '♚': 'K', '♛': 'Q', '♜': 'R', '♝': 'B', '♞': 'N', '♟': '' }
const LOOKALIKES = { а: 'a', с: 'c', е: 'e', х: 'x', о: 'o', А: 'A', В: 'B', С: 'C', Е: 'E', К: 'K', О: 'O', Т: 'T', Х: 'x' }

/**
 * The text with its moves in a notation a model or a check can read: Cyrillic
 * look-alikes left by a scan become Latin letters, and the piece letters that
 * only this language has become figurines ("Ch5" in Spanish → "♘h5"). A letter
 * shared with English (the Spanish R) stays: the books mix both.
 */
export function readableMoves(text, lang) {
  const latin = text.replace(/[асехоАВСЕКОТХ]/g, (c) => LOOKALIKES[c])
  const own = Object.keys(PIECES[lang] ?? {}).filter((l) => !(l in PIECES.en))
  if (!own.length) return latin
  return latin.replace(new RegExp(`(?<![\\p{L}\\d])([${own.join('')}])(?=[a-h]?[1-8]?[x:×]?[a-h][1-8](?![\\p{L}\\d]))`, 'gu'), (_, l) => FIGURINES[PIECES[lang][l]])
}

const LETTER = 'KQRBNSLTDACF♔♕♖♗♘♙♚♛♜♝♞♟'
const MOVE = new RegExp(`(?<![\\p{L}\\d])(?:(\\d{1,3})\\s*(\\.{3}|…|\\.)?\\s*)?(?:([O0]-[O0]-[O0])|([O0]-[O0])|([${LETTER}])?([a-h]?[1-8]?)[x:×]?([a-h][1-8])(?:=?[${LETTER}])?)(?![\\p{L}\\d])`, 'gu')

function readMoves(text, lang) {
  // A scan may split a number: "1 1...fxe2".
  const joined = readableMoves(text, lang).replace(/(?<![\p{L}\d])(\d) (\d)(?=\.{1,3}\s?[\p{L}♔-♟])/gu, '$1$2')
  return [...joined.matchAll(MOVE)].map((m) => ({
    raw: m[0],
    number: m[1] ? Number(m[1]) : null,
    black: !!m[2] && m[2] !== '.',
    square: m[3] ? 'O-O-O' : m[4] ? 'O-O' : m[7],
    // A letter may be read in the language of the text or in English.
    pieces: !m[5] ? [''] : m[5] in FIGURINE_PIECES ? [FIGURINE_PIECES[m[5]]] : [PIECES[lang]?.[m[5]], PIECES.en[m[5]]].filter(Boolean),
    origin: m[6] ?? '',
  }))
}

const sameMove = (a, b) => a.square === b.square && a.pieces.some((p) => b.pieces.includes(p)) && (!a.origin || !b.origin || a.origin === b.origin)
const sameNumber = (a, b) => a.number === null || b.number === null || (a.number === b.number && a.black === b.black)

/**
 * The moves of `text` that its original does not have, as problems; [] when all
 * are there. The commented `move` ("16...♘c5") may be named even when the
 * original does not: it is the one on the board.
 */
export function moveMismatches(original, text, { lang, textLang = lang, move } = {}) {
  const known = [...readMoves(original, lang), ...(move ? readMoves(move, 'en') : [])]
  const problems = new Set()
  for (const m of readMoves(text, textLang)) {
    const same = known.filter((k) => sameMove(k, m))
    if (!same.length) problems.add(`the original does not have the move ${m.raw}`)
    else if (!same.some((k) => sameNumber(k, m))) problems.add(`the original has ${m.raw} with another number: ${[...new Set(same.map((k) => k.raw))].join(', ')}`)
  }
  return [...problems]
}
