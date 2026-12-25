import { mkdtempSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkStandardised } from './check-standardised.mjs'
import { moveMismatches, readableMoves } from './moveCheck.mjs'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')
const es = (original, text, move = '10.a3') => moveMismatches(original, text, { lang: 'es', move })

describe('readableMoves', () => {
  it('turns Cyrillic look-alikes of a scan into Latin letters', () => {
    expect(readableMoves('23 ехf5? 24 Nхе4 с6', 'es')).toBe('23 exf5? 24 Nxe4 c6')
  })
  it('turns the piece letters only the language has into figurines', () => {
    expect(readableMoves('el ataque Ch5 y Txd4+, Da5, Axb7', 'es')).toBe('el ataque ♘h5 y ♖xd4+, ♕a5, ♗xb7')
  })
  it('leaves words and the letters shared with English alone', () => {
    expect(readableMoves('Con R y Rd1, casa A4', 'es')).toBe('Con R y Rd1, casa A4')
    expect(readableMoves('Ch5', 'en')).toBe('Ch5')
  })
})

describe('moveMismatches', () => {
  it('accepts the same moves in another notation, and moves left out', () => {
    expect(es('16…Nc5 17 Rxe5+ Cfd7 O-O', '16...♘c5 y ♖xe5, ♘fd7')).toEqual([])
  })
  it('refuses another piece going to the same square', () => {
    expect(es('del eventual ataque Ch5', 'del eventual ataque ♕h5')).toHaveLength(1)
    expect(es('Después de 11…Re8', 'Después de 11…♘e8')).toHaveLength(1)
  })
  it('refuses a square the original does not mention', () => {
    expect(es('Mejor es 9 b3', 'Mejor es 9 b4')).toHaveLength(1)
    expect(es('Mejor es 9 b3', 'Mejor es O-O')).toHaveLength(1)
  })
  it('refuses the other knight', () => {
    expect(es('Nbd7', '♘fd7')).toHaveLength(1)
    expect(es('Nd7', '♘fd7')).toEqual([])
  })
  it('refuses another move number or the other side to move', () => {
    expect(es('15…g5', '12…g5')).toHaveLength(1)
    expect(es('12 Nf6', '12…♘f6')).toHaveLength(1)
    expect(es('seguido de Nf6', '12…♘f6')).toEqual([])
    expect(es('Si 1 1...fxe2', 'Si 11...fxe2')).toEqual([])
  })
  it('lets the text name the commented move, only with its own piece and number', () => {
    expect(es('Una imprecisión.', '9.Bg5 es una imprecisión.', '9.Bg5')).toEqual([])
    expect(es('Una imprecisión.', '♗g5 es una imprecisión.', '9.Bg5')).toEqual([])
    expect(es('Una imprecisión.', '9.♘g5 es una imprecisión.', '9.Bg5')).toHaveLength(1)
    expect(es('Una imprecisión.', '8.♗g5 es una imprecisión.', '9.Bg5')).toHaveLength(1)
  })
  it('reads a translation in the letters of its own language', () => {
    expect(moveMismatches('Mejor 12 Nf3', 'Besser 12 Sf3', { lang: 'es', textLang: 'de', move: '11.a3' })).toEqual([])
    expect(moveMismatches('Mejor 12 Nf3', 'Besser 12 Lf3', { lang: 'es', textLang: 'de', move: '11.a3' })).toHaveLength(1)
  })
})

describe('checkStandardised', () => {
  const make = () => {
    const path = join(mkdtempSync(join(tmpdir(), 'moves-')), 'c.sqlite')
    const db = new DatabaseSync(path)
    db.exec(`CREATE TABLE position_comments (id INTEGER PRIMARY KEY, ply INTEGER, san TEXT, lang TEXT, text TEXT, move_number INTEGER);
      CREATE TABLE comment_translations (comment_id INTEGER, lang TEXT, text TEXT, PRIMARY KEY (comment_id, lang));
      INSERT INTO position_comments VALUES (1, 19, 'a3', 'es', 'Evita Ch5.', 10), (2, 19, 'a3', 'es', 'Evita Ch5.', 10), (3, 19, 'a3', 'es', 'Tabla.', 10), (4, 19, 'a3', 'es', 'Evita Ch5.', 10);
      INSERT INTO comment_translations VALUES (1, 'es', 'Evita ♕h5.'), (1, 'en', 'Avoids ♕h5.'), (2, 'es', 'Evita ♘h5.'), (2, 'en', 'Avoids ♗h5.'), (3, 'es', ''), (4, 'es', 'Evita ♘h5.')`)
    db.close()
    return path
  }
  const rows = (path) => {
    const db = new DatabaseSync(path)
    const r = db.prepare('SELECT comment_id || lang k FROM comment_translations ORDER BY 1').all().map((x) => x.k)
    db.close()
    return r
  }
  it('reports the texts whose moves are not in the original and writes nothing', () => {
    const path = make()
    const result = checkStandardised({ db: path })
    expect(result.checked).toBe(5)
    expect(result.bad.map((b) => `${b.id}${b.lang}`)).toEqual(['1en', '1es', '2en'])
    expect(rows(path)).toHaveLength(6)
  })
  it('with fix removes them, and the translations of a wrong standardised text, to be written again', () => {
    const path = make()
    checkStandardised({ db: path, fix: true })
    expect(rows(path)).toEqual(['2es', '3es', '4es'])
    expect(checkStandardised({ db: path }).bad).toEqual([])
  })
  it('with fix writes the moves with figurines', () => {
    const path = make()
    const db = new DatabaseSync(path)
    db.exec("UPDATE comment_translations SET text = 'Evita Nh5.' WHERE comment_id = 4")
    checkStandardised({ db: path, fix: true })
    expect(db.prepare('SELECT text FROM comment_translations WHERE comment_id = 4').get().text).toBe('Evita ♘h5.')
    db.close()
  })
})
