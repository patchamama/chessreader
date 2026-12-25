// What a book (or a study) leaves around the author's words, taken off before a
// comment is stored or rewritten. Shared by build-comment-db and translate-comments.

/** A line of engine output pasted into the book ("Stockfish 14 eval: [+0.06] 12 ♕g3 g6 …") up to where the prose starts. */
const ENGINE_DUMP = /(?:Stockfish|Komodo|Lc0|Leela|Houdini|Fritz)\s*[\d.]*\s*eval:\s*\[[^\]]*\](?:\s*(?:\d+\s*(?:\.{1,3}|…)?|(?:[♔♕♖♗♘♚♛♜♝♞KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=?[♕♖♗♘QRBN])?|O-O(?:-O)?)[+#]?[!?]*(?=\s|$|[…\d])))*\s*/g

/** The comment without the engine lines somebody added to the book. */
export const withoutEngineDump = (text) => text.replace(ENGINE_DUMP, '').trim()

/** A move number left hanging at the end, whose move is the next one of the book ("… a peón de más. 32…"). */
export const withoutHangingNumber = (text) => text.replace(/([.!?:;,)”"»\]…])\s*\d{1,3}\s*(?:\.{1,3}|…)?\s*$/, '$1').trim()

/** A comment of a book as its author wrote it: no engine line, no number of the next move, no comma or stop that belonged to the move before. */
export const cleanBookComment = (text) => withoutHangingNumber(withoutEngineDump(text)).replace(/^(?:[,;:)\s]|\.(?!\.))+/, '')

/** True for a comment that says nothing about the position: who wrote the notes, or only the result. */
export const isCredit = (text) =>
  /^(?:Annotat(?:ed|ions?)|Comment(?:ed|ary|s)?|Notes?|Analysis) by [^.!?]{2,60}(?:https?:\/\/\S+)?\s*$/i.test(text.trim()) ||
  /^(?:1-0|0-1|1\/2-1\/2|½-½)?\s*(?:The game (?:is|was) (?:a draw|drawn)|(?:White|Black) (?:wins|won|resigns|resigned))\.?\s*$/i.test(text.trim())
