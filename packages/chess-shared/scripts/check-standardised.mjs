// The last check of the standardised comments: every move they mention must be in
// the original comment (or be the commented move itself).
//
// Usage:
//   node scripts/check-standardised.mjs <comments.sqlite> [--fix]
//
// Lists the texts with a wrong move and exits with 1 when there is any.
// --fix  removes them (and the translations made from them), so that the next run
//        of translate-comments.mjs writes them again, and writes the moves of the
//        others with figurines.
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { toFigurines } from './figurines.mjs'
import { moveMismatches } from './moveCheck.mjs'

export function checkStandardised({ db: path, fix = false }) {
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')
  const db = new DatabaseSync(path, { readOnly: !fix })
  try {
    db.exec('PRAGMA busy_timeout = 30000')
    const rows = db.prepare(`SELECT c.id, c.lang own, c.text original, c.ply, c.san, c.move_number, t.lang, t.text
      FROM comment_translations t JOIN position_comments c ON c.id = t.comment_id WHERE t.text <> '' ORDER BY c.id, t.lang`).all()
    const bad = []
    for (const r of rows) {
      const move = `${r.move_number ?? Math.ceil(r.ply / 2)}${r.ply % 2 ? '.' : '...'}${r.san}`
      const problems = moveMismatches(r.original, r.text, { lang: r.own, textLang: r.lang, move })
      if (problems.length) bad.push({ id: r.id, lang: r.lang, problems, original: r.original, text: r.text, own: r.own })
    }
    if (fix) {
      const all = db.prepare('DELETE FROM comment_translations WHERE comment_id = ?')
      const one = db.prepare('DELETE FROM comment_translations WHERE comment_id = ? AND lang = ?')
      const wrong = new Set(bad.map((b) => `${b.id} ${b.lang}`))
      const rewrite = db.prepare('UPDATE comment_translations SET text = ? WHERE comment_id = ? AND lang = ?')
      for (const r of rows) {
        // Only the standardised text: it was written from a source in figurines, so a letter left is the English one of the label.
        const text = r.lang === r.own ? toFigurines(r.text, 'en') : r.text
        if (text !== r.text && !wrong.has(`${r.id} ${r.lang}`)) rewrite.run(text, r.id, r.lang)
      }
      for (const b of bad) b.lang === b.own ? all.run(b.id) : one.run(b.id, b.lang)
    }
    return { checked: rows.length, bad }
  } finally {
    db.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const db = args.find((a) => !a.startsWith('--'))
  const unknown = args.find((a) => a.startsWith('--') && a !== '--fix')
  if (!db || unknown) {
    console.error(unknown ? `unknown option: ${unknown}` : 'usage: node scripts/check-standardised.mjs <comments.sqlite> [--fix]')
    process.exit(2)
  }
  const fix = args.includes('--fix')
  const { checked, bad } = checkStandardised({ db, fix })
  for (const b of bad) console.log(`#${b.id} ${b.lang}: ${b.problems.join('; ')}`)
  console.log(`${checked} texts checked, ${bad.length} with moves that are not in the original${fix && bad.length ? ' (removed: run translate-comments.mjs again)' : ''}`)
  if (bad.length && !fix) process.exit(1)
}
