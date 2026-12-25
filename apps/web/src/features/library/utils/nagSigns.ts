/** The sign a book prints for each PGN annotation code (NAG). */
const ON_MOVE: Record<string, string> = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!' }
const AFTER_MOVE: Record<string, string> = {
  7: '□', 10: '=', 11: '=', 12: '=', 13: '∞', 14: '⩲', 15: '⩱', 16: '±', 17: '∓', 18: '+−', 19: '−+', 20: '+−', 21: '−+',
  22: '⨀', 23: '⨀', 32: '⟳', 33: '⟳', 36: '↑', 37: '↑', 40: '→', 41: '→', 44: '=∞', 45: '=∞', 132: '⇆', 133: '⇆', 138: '⊕', 139: '⊕', 140: '∆', 146: 'N',
}

/**
 * A PGN movetext with its annotation codes written as signs: "Bg4 $6 $14" →
 * "Bg4?! ⩲". Codes without a sign are dropped; comments are left as written.
 */
export function nagSigns(movetext: string): string {
  return movetext.replace(/\{[^}]*\}|\s*\$(\d+)/g, (all, code?: string) => {
    if (code === undefined) return all
    if (ON_MOVE[code]) return ON_MOVE[code]
    return AFTER_MOVE[code] ? ` ${AFTER_MOVE[code]}` : ''
  })
}
