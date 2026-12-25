import { describe, expect, it } from 'vitest'
import { cleanBookComment, isCredit } from './commentText.mjs'

describe('cleanBookComment', () => {
  it('cuts the number of the next move left at the end', () => {
    expect(cleanBookComment('El alfil es más fuerte que el caballo. 24')).toBe('El alfil es más fuerte que el caballo.')
    expect(cleanBookComment('“Una jugada muy precipitada” (Steinitz). 27…')).toBe('“Una jugada muy precipitada” (Steinitz).')
    expect(cleanBookComment('White is better. 12...')).toBe('White is better.')
  })
  it('keeps a number that belongs to the sentence', () => {
    expect(cleanBookComment('Lo jugó Tal en 1960')).toBe('Lo jugó Tal en 1960')
    expect(cleanBookComment('La partida duró hasta la jugada 40')).toBe('La partida duró hasta la jugada 40')
    expect(cleanBookComment('Se jugó en Riga, 1959.')).toBe('Se jugó en Riga, 1959.')
  })
  it('cuts the engine line pasted into the book and keeps the author', () => {
    expect(cleanBookComment('Stockfish 14 eval: [+0.06] 12 ♕g3 g6 13 Bh6 Las blancas presionan en g7. 14')).toBe('Las blancas presionan en g7.')
  })
})

describe('cleanBookComment: the edges', () => {
  it('cuts a number after an ellipsis, and the comma of the move before', () => {
    expect(cleanBookComment('Réti no lo consiguió… 6')).toBe('Réti no lo consiguió…')
    expect(cleanBookComment(', y las negras tienen dificultades.')).toBe('y las negras tienen dificultades.')
    expect(cleanBookComment('...pero no 12 h3, que pierde.')).toBe('...pero no 12 h3, que pierde.')
  })
})

describe('isCredit', () => {
  it('knows a line that only says who wrote the notes or how it ended', () => {
    expect(isCredit('Annotated by GM Renier Castellanos - https://lichess.org/@/RenierChess')).toBe(true)
    expect(isCredit('1/2-1/2 The game is a draw.')).toBe(true)
  })
  it('keeps a remark about the position', () => {
    expect(isCredit('The game is a draw because Black holds the fortress on the dark squares.')).toBe(false)
    expect(isCredit('White has a clear plan: h4-h5 and an attack on the king.')).toBe(false)
  })
})
