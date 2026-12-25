/**
 * Algorithm 2 — two-pass, number-authoritative GameTree builder.
 *
 * The key invariant the single-pass builder kept violating: the move NUMBER
 * written in the source is law. A move "N. san" belongs at ply N, full stop.
 *
 * Pass 1 — MAINLINE ONLY:
 *   Walk the tokens. Track the expected next ply of the mainline. A move is a
 *   mainline move iff its written (number,color) equals that expected ply AND it
 *   is legal there. Everything else (prose alternatives, parenthesised lines,
 *   restated earlier plies) is skipped in this pass. Parentheses are skipped
 *   wholesale: their content never enters the mainline.
 *
 * Pass 2 — VARIATIONS:
 *   With the clean mainline built, walk the tokens again. Any run of moves that
 *   did NOT go to the mainline is a variation; it anchors onto the mainline node
 *   whose ply is the PREDECESSOR of the run's first move number (number-anchored),
 *   validated with chess.js. Nested parentheses open sub-lines under the current
 *   variation node.
 */

import { Chess } from 'chess.js';
import { type SanToken } from '../notation/sanTokenizer.js';
import {
  type GameTree,
  type GameNode,
  type IsolatedMove,
  createGameTree,
  type RecognitionError,
} from '../model/gameTree.js';
import { resetNodeCounter } from './pgnToTree.js';
import { findMoveRepair } from './moveRepair.js';
import { findVariationRepair } from './variationRepair.js';

/** Parse a bare (isolated) SAN token into a square + piece for board highlight. */
export function parseIsolatedMove(token: SanToken): IsolatedMove | null {
  const san = token.san!;
  const core = san.replace(/[+#!?]+$/g, '').replace(/=[QRBN]$/i, '');
  const dest = core.match(/([a-h][1-8])(?!.*[a-h][1-8])/);
  if (!dest) return null;
  const lead = core[0];
  const piece: IsolatedMove['piece'] =
    lead === 'N' ? 'n' : lead === 'B' ? 'b' : lead === 'R' ? 'r'
    : lead === 'Q' ? 'q' : lead === 'K' ? 'k' : 'p';
  return {
    square: dest[1],
    piece,
    san,
    ...(token.rawSan ? { rawSan: token.rawSan } : {}),
    ...(token.charStart !== undefined ? { charStart: token.charStart, charEnd: token.charEnd } : {}),
  };
}

const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

let _id = 0;
function nextId(): string {
  return `node-${++_id}`;
}

function plyIndex(moveNumber: number, color: 'white' | 'black'): number {
  return (moveNumber - 1) * 2 + (color === 'white' ? 1 : 2);
}

function isLegalFrom(fen: string, san: string): boolean {
  try {
    const c = new Chess(fen);
    c.move(san);
    return true;
  } catch {
    return false;
  }
}

/**
 * The wrong move as the book writes it. A Spanish "R1f3" (king) misprinted for a
 * rook reads exactly as its English correction: the piece it means is told too.
 */
function asWritten(token: SanToken, suggestion: string): string {
  const raw = token.rawSan ?? token.san!;
  return raw.replace(/[+#!?]+$/, '') === suggestion.replace(/[+#]+$/, '') ? `${raw} (${token.san})` : raw;
}

/** Make a node from a token, playing `san` on `chess` (already legal). */
function makeNode(
  token: SanToken,
  chess: Chess,
  parentId: string | null,
  moveNumber: number,
  color: 'white' | 'black',
  /** Play this SAN instead of the token's (a repaired wrong move). */
  sanOverride?: string,
): GameNode {
  const fenBefore = chess.fen();
  const res = chess.move(sanOverride ?? token.san!);
  return {
    id: nextId(),
    san: res?.san ?? token.san!,
    fen: chess.fen(),
    from: res?.from ?? '',
    to: res?.to ?? '',
    moveNumber,
    color,
    parentId,
    ...(token.rawSan ? { rawSan: token.rawSan } : {}),
    ...(token.charStart !== undefined
      ? { charStart: token.charStart, charEnd: token.charEnd }
      : {}),
    ...(fenBefore === chess.fen() ? { invalid: true } : {}),
    ...(sanOverride ? { correctedFrom: token.san!.replace(/[!?]+$/, '') } : {}),
  };
}

/**
 * The mainline moves the source writes AFTER token `from`, read by numbering
 * alone (no legality): top-level, chained moves whose written number is the
 * contiguous next ply, in paragraphs that open with such a move. This is the
 * continuation a repair must make legal.
 */
/** Only closing brackets between the token at `i` and the line break before it. */
function afterBreakIn(tokens: SanToken[], i: number): boolean {
  let k = i - 1;
  while (k >= 0 && tokens[k].type === 'variation-close') k--;
  return k >= 0 && tokens[k].type === 'paragraph-break' && tokens[i].raw === '';
}

function upcomingMainline(
  tokens: SanToken[],
  from: number,
  number: number,
  color: 'white' | 'black',
): string[] {
  const out: string[] = [];
  let expNumber = color === 'white' ? number : number + 1;
  let expColor: 'white' | 'black' = color === 'white' ? 'black' : 'white';
  let depth = 0;
  let inParagraph = true;
  let decided = true;
  for (let i = from + 1; i < tokens.length && out.length < 40; i++) {
    const t = tokens[i];
    if (t.type === 'paragraph-break') { if (depth === 0) { decided = false; inParagraph = false; } continue; }
    if (t.type === 'variation-open') { depth++; continue; }
    if (t.type === 'variation-close') {
      if (depth > 0) depth--;
      if (depth === 0 && afterBreakIn(tokens, i)) { decided = false; inParagraph = false; }
      continue;
    }
    if (depth > 0 || t.type !== 'move' || t.isolated || t.moveNumber === undefined || !t.color) continue;
    const fits = t.moveNumber === expNumber && t.color === expColor;
    if (!decided) { decided = true; inParagraph = !!t.atParagraphStart && fits; }
    if (!inParagraph) continue;
    if (!fits) { inParagraph = false; continue; }
    out.push(t.san!);
    if (expColor === 'white') expColor = 'black';
    else { expColor = 'white'; expNumber++; }
  }
  return out;
}

/**
 * The moves written after token `from` that carry on the SAME line: the next
 * plies in order, skipping nested brackets, up to the bracket that ends the line
 * (or the first move that does not continue it).
 */
function upcomingInLine(tokens: SanToken[], from: number, usedByMainline: Set<number>): string[] {
  const first = tokens[from];
  if (first.moveNumber === undefined || !first.color) return [];
  const out: string[] = [];
  let expected = plyIndex(first.moveNumber, first.color) + 1;
  let depth = 0;
  for (let j = from + 1; j < tokens.length && out.length < 12; j++) {
    const t = tokens[j];
    if (t.type === 'variation-open') { depth++; continue; }
    if (t.type === 'variation-close') {
      if (depth === 0) break;
      depth--;
      continue;
    }
    if (t.type === 'paragraph-break' || t.type === 'result' || t.type === 'diagram') { if (depth === 0) break; continue; }
    if (depth > 0 || t.type !== 'move') continue;
    if (t.isolated || usedByMainline.has(j) || t.moveNumber === undefined || !t.color) break;
    if (plyIndex(t.moveNumber, t.color) !== expected) break;
    out.push(t.san!);
    expected++;
  }
  return out;
}

/**
 * Is the number written at a paragraph's first move (token `from`) a misprint of
 * the expected ply? "8.Nb5 / 7...dxc4 9.N1c3": the moves are legal where the game
 * stands and the next number written at top level is the one that follows them
 * there, not the one that follows the number as printed.
 */
function isMisprintedNumber(tokens: SanToken[], from: number, fen: string, expected: number): boolean {
  const written = plyIndex(tokens[from].moveNumber!, tokens[from].color!);
  if (written === expected || (written - expected) % 2 !== 0 || Math.abs(written - expected) > 4) return false;
  const chess = new Chess(fen);
  let depth = 0;
  let played = 0;
  let sameLine = true;
  for (let i = from; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'variation-open') { depth++; continue; }
    if (t.type === 'variation-close') { depth = Math.max(0, depth - 1); continue; }
    if (depth > 0) continue;
    if (t.type === 'result' || t.type === 'fen') return false;
    if (t.type === 'paragraph-break') { sameLine = false; continue; }
    if (t.type === 'move-number' && played > 0) {
      if (!sameLine && !t.atParagraphStart) continue;
      const next = (t.moveNumber! - 1) * 2 + (t.isEllipsis ? 2 : 1);
      if (next === written + played) return false;
      return next === expected + played;
    }
    if (t.type !== 'move' || t.isolated || !sameLine) continue;
    try { chess.move(t.san!); } catch { return false; }
    played++;
  }
  return false;
}

export function buildGameTreeTwoPass(
  tokens: SanToken[],
  startFen: string = STANDARD_START_FEN,
  mainlineOnly = false,
): GameTree {
  resetNodeCounter();
  _id = 0;
  const tree = createGameTree(startFen);
  const errors: RecognitionError[] = tree.errors;

  // ── PASS 1: build the clean mainline ──────────────────────────────────────
  // expectedNext starts at 1.white.
  const chess = new Chess(startFen);
  let parentId: string | null = null;
  // A game may start from a position (a FEN in the text): its first move is
  // numbered as the FEN says. Plies of the main line count from there.
  const [, side = 'w', , , , fullmove = '1'] = startFen.split(' ');
  const startPly = (Math.max(1, Number(fullmove) || 1) - 1) * 2 + (side === 'b' ? 1 : 0);
  const numberAt = (index: number) => Math.floor((startPly + index) / 2) + 1;
  const colorAt = (index: number): 'white' | 'black' => ((startPly + index) % 2 === 0 ? 'white' : 'black');
  let expNumber = numberAt(0);
  let expColor: 'white' | 'black' = colorAt(0);
  // Which token indices were consumed by the mainline (so pass 2 skips them).
  const usedByMainline = new Set<number>();
  // Map "moveNumber:color" → mainline node id (anchor lookup for pass 2).
  const mainlineByPly = new Map<number, string>();
  // Token index of each mainline ply (to rebuild from an earlier wrong move).
  const mainTokenIndex: number[] = [];

  // The mainline only grows from paragraphs that START with the contiguous next
  // mainline ply (the user's rule). At each paragraph boundary we re-decide:
  // the paragraph's FIRST move must be the expected next ply AND legal; only then
  // does the paragraph feed the mainline. Otherwise the whole paragraph is prose
  // and is skipped by pass 1.
  let parenDepth = 0;
  let inMainlineParagraph = true;   // the first paragraph opens the game
  let shift = 0;                    // plies a misprinted number is off by
  let paragraphDecided = false;     // has this paragraph's first move been seen?
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'paragraph-break') {
      // A line break INSIDE an open bracket (a multi-line comment or variation)
      // is not a paragraph of the game text: the mainline resumes right after
      // the bracket closes, on the same footing as before it opened.
      if (parenDepth > 0) {
        // Unless the next paragraph goes on with the very next main-line ply, legal
        // from the main line: then the "(" was never closed by the book (a typo)
        // and must not swallow the rest of the game.
        let j = i + 1;
        while (j < tokens.length && tokens[j].type !== 'move') {
          if (tokens[j].type === 'paragraph-break' && j > i + 1) break;
          j++;
        }
        const next = tokens[j];
        const continues = next?.type === 'move' && !next.isolated && next.atParagraphStart
          && next.moveNumber === expNumber && next.color === expColor && !!next.san
          && isLegalFrom(chess.fen(), next.san);
        if (!continues) continue;
        parenDepth = 0;
      }
      // New paragraph: re-decide on its first move.
      paragraphDecided = false;
      inMainlineParagraph = false;
      continue;
    }
    if (t.type === 'variation-open') { parenDepth++; continue; }
    if (t.type === 'variation-close') {
      if (parenDepth > 0) parenDepth--;
      // Brackets left open by an earlier paragraph, closed at the head of this
      // one (see recognizeGames): this paragraph is decided afresh.
      if (parenDepth === 0 && afterBreakIn(tokens, i)) { paragraphDecided = false; inMainlineParagraph = false; }
      continue;
    }
    if (parenDepth > 0) continue; // skip everything inside parentheses in pass 1
    if (t.type === 'move-number') shift = 0;
    if (t.type !== 'move' || t.isolated) continue;
    if (t.moveNumber === undefined || !t.color) continue;

    // First move of this paragraph decides whether it feeds the mainline. It
    // qualifies only if the move LEADS the paragraph (no prose before it on the
    // line) AND is the contiguous next ply. A paragraph that opens with prose
    // ("Aquí las negras podían jugar 3...Nf6") is analysis, not the mainline —
    // its first move has atParagraphStart=false. Legality is checked below, so
    // a WRONG move at the head of a mainline paragraph can still be repaired.
    if (!paragraphDecided) {
      paragraphDecided = true;
      // The very first move of the text leads the game even without a preceding
      // newline; afterwards a paragraph qualifies only if its first move leads it.
      const leads = t.atParagraphStart || tree.mainline.length === 0;
      inMainlineParagraph = leads && t.moveNumber === expNumber && t.color === expColor;
      if (!inMainlineParagraph && leads && tree.mainline.length > 0
        && isMisprintedNumber(tokens, i, chess.fen(), plyIndex(expNumber, expColor))) {
        inMainlineParagraph = true;
        const dots = expColor === 'black' ? '...' : '.';
        errors.push({
          kind: 'wrong-number',
          san: t.san!,
          ...(t.rawSan ? { rawSan: t.rawSan } : {}),
          moveNumber: t.moveNumber,
          color: t.color,
          message: `El número ${t.moveNumber}${dots} es una errata: la jugada ${t.san} es ${expNumber}${dots} (las que siguen lo confirman).`,
          ...(t.charStart !== undefined ? { charStart: t.charStart, charEnd: t.charEnd } : {}),
        });
        // The moves written under the misprinted number, up to the next one.
        shift = plyIndex(expNumber, expColor) - plyIndex(t.moveNumber, t.color);
      }
    }
    if (!inMainlineParagraph) continue;

    const place = (tokenIndex: number, sanOverride?: string) => {
      const node = makeNode(tokens[tokenIndex], chess, parentId, expNumber, expColor, sanOverride);
      tree.nodes.set(node.id, node);
      tree.mainline.push(node.id);
      mainlineByPly.set(plyIndex(expNumber, expColor), node.id);
      usedByMainline.add(tokenIndex);
      mainTokenIndex.push(tokenIndex);
      parentId = node.id;
      if (expColor === 'white') { expColor = 'black'; }
      else { expColor = 'white'; expNumber++; }
      return node;
    };

    // Accept as the next mainline ply when it is legal there AND the written
    // number does not CONTRADICT the expected ply. The number is authoritative,
    // but a bare move with no explicit number (or one mis-carried across a closed
    // paren) must not block a legal contiguous continuation: we accept it on
    // legality and stamp it with the EXPECTED number (never renaming forward).
    const numberFits =
      t.moveNumber === expNumber ||           // exact ply match, or
      plyIndex(t.moveNumber!, t.color!) + shift >= plyIndex(expNumber, expColor); // not a regression
    if (numberFits && isLegalFrom(chess.fen(), t.san!)) {
      place(i);
      continue;
    }

    // The move sits exactly where the next mainline ply belongs but is illegal:
    // the source has a wrong move, here or a few plies back. Let the moves that
    // follow decide the correction.
    if (t.moveNumber === expNumber && t.color === expColor) {
      const repair = findMoveRepair({
        startFen,
        played: tree.mainline.map((id) => tree.nodes.get(id)!.san),
        written: t.san!,
        upcoming: upcomingMainline(tokens, i, expNumber, expColor),
      });
      if (repair) {
        const label = (ply: number) => `${numberAt(ply)}${colorAt(ply) === 'white' ? '.' : '...'}`;
        const wrongToken = repair.index === tree.mainline.length ? t : tokens[mainTokenIndex[repair.index]];
        if (repair.index < tree.mainline.length) {
          // An earlier mainline move was the wrong one: rebuild from it.
          const redo = mainTokenIndex.splice(repair.index);
          // Re-place them as they were placed (an earlier repair may have
          // changed a move from what its token says).
          const placedSans = tree.mainline.slice(repair.index).map((id) => { const n = tree.nodes.get(id)!; return n.correctedFrom ? n.san : undefined; });
          for (const id of tree.mainline.splice(repair.index)) {
            const n = tree.nodes.get(id)!;
            mainlineByPly.delete(plyIndex(n.moveNumber, n.color));
            tree.nodes.delete(id);
          }
          const prev = repair.index > 0 ? tree.nodes.get(tree.mainline[repair.index - 1])! : null;
          chess.load(prev ? prev.fen : startFen);
          parentId = prev ? prev.id : null;
          expNumber = numberAt(repair.index);
          expColor = colorAt(repair.index);
          redo.forEach((tokenIndex, k) => place(tokenIndex, k === 0 ? repair.san : placedSans[k]));
          place(i);
        } else {
          place(i, repair.san);
        }
        errors.push({
          kind: 'wrong-move',
          san: wrongToken.san!.replace(/[!?]+$/, ''),
          ...(wrongToken.rawSan ? { rawSan: wrongToken.rawSan } : {}),
          moveNumber: numberAt(repair.index),
          color: colorAt(repair.index),
          suggestion: repair.san,
          confidence: repair.confidence,
          ...(repair.alternatives.length > 0
            ? { alternatives: repair.alternatives.map((a) => `${label(a.index)} ${a.san}`) }
            : {}),
          message:
            `Jugada errónea ${label(repair.index)} ${asWritten(wrongToken, repair.san)}: ` +
            `probablemente es ${label(repair.index)} ${repair.san} ` +
            `(las ${repair.verifiedPlies} jugadas siguientes son legales con la corrección).`,
          ...(wrongToken.charStart !== undefined ? { charStart: wrongToken.charStart, charEnd: wrongToken.charEnd } : {}),
        });
        errors.sort((a, b) => (a.charStart ?? 0) - (b.charStart ?? 0));
        continue;
      }
    }

    // The move did not extend the mainline. If its written number SKIPS past
    // the expected ply (a forward gap) it means an earlier ply is missing in
    // the source — flag it. Then end the mainline paragraph.
    if (
      t.moveNumber !== undefined && t.color &&
      plyIndex(t.moveNumber, t.color) > plyIndex(expNumber, expColor)
    ) {
      errors.push({
        kind: 'missing-move',
        san: t.san!,
        ...(t.rawSan ? { rawSan: t.rawSan } : {}),
        moveNumber: t.moveNumber,
        color: t.color,
        message: `Falta una jugada antes de ${t.moveNumber}${t.color === 'black' ? '...' : '.'} ${t.san} (la línea principal esperaba ${expNumber}${expColor === 'black' ? '...' : '.'}).`,
        ...(t.charStart !== undefined ? { charStart: t.charStart, charEnd: t.charEnd } : {}),
      });
    }
    inMainlineParagraph = false;
  }

  // ── PASS 2: insert variations, anchored by NUMBER onto the mainline ───────
  // Skipped for algorithm 1 (mainline only). Walk again; group consecutive
  // non-mainline moves into variation runs.
  if (!mainlineOnly) {
    insertVariations(tokens, tree, mainlineByPly, usedByMainline, startFen, errors);
  }

  return tree;
}

interface VarFrame {
  /** chess state for this variation line */
  chess: Chess;
  /** parent node id the next move attaches to */
  parentId: string | null;
  /** the line array (node ids) collecting this variation */
  line: string[];
  /** the variations-map key this line lives under */
  anchorKey: string;
}

function insertVariations(
  tokens: SanToken[],
  tree: GameTree,
  mainlineByPly: Map<number, string>,
  usedByMainline: Set<number>,
  startFen: string,
  errors: RecognitionError[],
): void {
  // Anchor a new variation run by its first move's number: it continues right
  // after ply (number,color)-1 on the mainline (or replaces that ply).
  const anchorFor = (token: SanToken): { parentId: string | null; fen: string } | null => {
    if (token.moveNumber === undefined || !token.color) return null;
    const predPly = plyIndex(token.moveNumber, token.color) - 1;
    // Anchor AT the predecessor mainline node (the move continues after it).
    if (predPly >= 1) {
      const anchorId = mainlineByPly.get(predPly);
      if (anchorId) {
        const node = tree.nodes.get(anchorId)!;
        if (isLegalFrom(node.fen, token.san!)) return { parentId: anchorId, fen: node.fen };
      }
    }
    // Replace ply N: anchor at the PARENT of the mainline node with this ply.
    const samePly = plyIndex(token.moveNumber, token.color);
    const replaceId = mainlineByPly.get(samePly);
    if (replaceId) {
      const node = tree.nodes.get(replaceId)!;
      const pFen = node.parentId ? tree.nodes.get(node.parentId)!.fen : startFen;
      if (isLegalFrom(pFen, token.san!)) return { parentId: node.parentId, fen: pFen };
    }
    return null;
  };

  // Anchor a run that opens INSIDE another variation ("… 20. Bg5+ Ke6 (20... Rf6
  // 21. Re1) 21. Bc4#"): the nested line branches from the enclosing line, so
  // look for its anchor ply walking up from the enclosing line's last node
  // (through that line and then the moves it grew from). The number is still
  // authoritative: only the node at the predecessor ply — or the parent of the
  // node at the same ply — can be the anchor.
  const anchorInLine = (token: SanToken, lastId: string | null): { parentId: string | null; fen: string } | null => {
    if (token.moveNumber === undefined || !token.color) return null;
    const ply = plyIndex(token.moveNumber, token.color);
    for (let id = lastId; id; id = tree.nodes.get(id)?.parentId ?? null) {
      const node = tree.nodes.get(id);
      if (!node) return null;
      const nodePly = plyIndex(node.moveNumber, node.color);
      if (nodePly === ply - 1) {
        return isLegalFrom(node.fen, token.san!) ? { parentId: node.id, fen: node.fen } : null;
      }
      if (nodePly < ply - 1) return null;
    }
    // Reached the root: only a first-ply alternative anchors there.
    return ply === 1 && isLegalFrom(startFen, token.san!) ? { parentId: null, fen: startFen } : null;
  };

  const openLine = (parentId: string | null): string[] => {
    const key = parentId ?? 'root';
    if (!tree.variations.has(key)) tree.variations.set(key, []);
    const line: string[] = [];
    tree.variations.get(key)!.push(line);
    return line;
  };

  // Stack of variation frames for nested parentheses.
  const stack: VarFrame[] = [];
  let cur: VarFrame | null = null;
  // The last move placed in a variation since the main line spoke: a line the
  // main line has no place for may branch from the analysis just before it.
  let lastVariation: string | null = null;
  let firstUnreferencedReported = false;
  // One flag per open bracket: a move of that bracket was dropped, so the rest cannot be played.
  const broken: boolean[] = [];
  const noteUnplaced = (t: SanToken) => {
    if (broken.length === 0 || t.charStart === undefined || t.charEnd === undefined) return;
    const top = broken.length - 1;
    tree.unplacedVariationMoves.push({
      charStart: t.charStart,
      charEnd: t.charEnd,
      san: t.san!,
      ...(t.rawSan ? { rawSan: t.rawSan } : {}),
      reason: broken[top] ? 'after-illegal' : 'illegal',
    });
    broken[top] = true;
  };

  const closeRun = () => { cur = null; };

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];

    if (t.type === 'variation-open') {
      // A bracket right after a diagram (only line breaks between) — the engine
      // line a book prints under it — speaks of the main-line position the
      // diagram shows: it never nests inside the prose variation before it.
      let back = i - 1;
      while (back >= 0 && tokens[back].type === 'paragraph-break') back--;
      if (back >= 0 && tokens[back].type === 'diagram') {
        stack.push(null as unknown as VarFrame);
        broken.push(false);
        cur = null;
        continue;
      }
      // A '(' nests a sub-line under the current variation node (or, if no run is
      // active, under the last mainline-ish node — handled when its first move
      // anchors). Push current frame; start a fresh nested frame lazily.
      stack.push(cur as VarFrame);
      broken.push(false);
      cur = null;
      continue;
    }
    if (t.type === 'variation-close') {
      cur = stack.length > 0 ? stack.pop() ?? null : null;
      broken.pop();
      continue;
    }

    if (t.type !== 'move') {
      // move-number / result / etc.: a paragraph-leading mainline run resets cur.
      if (t.type === 'result') closeRun();
      continue;
    }
    if (usedByMainline.has(i)) { closeRun(); lastVariation = null; continue; } // mainline move → end any run
    if (t.isolated) {
      // Bare prose move (not chained to a number): board-only square highlight.
      const iso = parseIsolatedMove(t);
      if (iso) tree.isolatedMoves.push(iso);
      continue;
    }
    if (t.moveNumber === undefined || !t.color) {
      if (broken[broken.length - 1]) noteUnplaced(t);
      continue;
    }

    if (cur === null) {
      // Start a new variation run: anchor it by NUMBER on the mainline.
      // Inside a bracket opened within another variation, branch from that
      // enclosing line first; otherwise (or if it does not fit) from the mainline.
      const enclosing = stack.length > 0 ? stack[stack.length - 1] : null;
      const anchor = (enclosing ? anchorInLine(t, enclosing.parentId) : null) ?? anchorFor(t) ?? anchorInLine(t, lastVariation);
      if (!anchor) {
        // No legal anchor for this numbered move → unreferenced (report first).
        noteUnplaced(t);
        if (!firstUnreferencedReported) {
          firstUnreferencedReported = true;
          errors.push({
            kind: 'unreferenced',
            san: t.san!,
            ...(t.rawSan ? { rawSan: t.rawSan } : {}),
            moveNumber: t.moveNumber,
            color: t.color,
            message: `Jugada con número sin referencia válida: ${t.moveNumber}${t.color === 'black' ? '...' : '.'} ${t.san} (no ancla en ninguna posición de la partida).`,
            ...(t.charStart !== undefined ? { charStart: t.charStart, charEnd: t.charEnd } : {}),
          });
        }
        continue;
      }
      firstUnreferencedReported = false;
      const c = new Chess(anchor.fen);
      const line = openLine(anchor.parentId);
      cur = { chess: c, parentId: anchor.parentId, line, anchorKey: anchor.parentId ?? 'root' };
    }

    // A numbered move that does not continue the line ("…4.0-0 Cxe4, o 4.d3"):
    // a sibling branch from the same point of this line (or of what it grew from),
    // else a new line from the main line at that number.
    if (tokens[i - 1]?.type === 'move-number') {
      const [, side, , , , full] = cur.chess.fen().split(' ');
      const here: 'white' | 'black' = side === 'w' ? 'white' : 'black';
      if (parseInt(full, 10) !== t.moveNumber || here !== t.color) {
        const sibling: { parentId: string | null; fen: string } | null = anchorInLine(t, cur.parentId) ?? anchorFor(t);
        if (sibling) {
          cur = { chess: new Chess(sibling.fen), parentId: sibling.parentId, line: openLine(sibling.parentId), anchorKey: sibling.parentId ?? 'root' };
        }
      }
    }

    // Place the move in the current variation line if legal. An illegal one may
    // name the wrong piece ("28…Rf6" for "28…Qf6"): the moves that follow in the
    // line decide the correction. Otherwise the run stops here.
    let repairedSan: string | undefined;
    if (!isLegalFrom(cur.chess.fen(), t.san!)) {
      const repair = findVariationRepair({
        fen: cur.chess.fen(),
        written: t.san!,
        upcoming: upcomingInLine(tokens, i, usedByMainline),
      });
      if (!repair) {
        // Illegal continuation of this variation → stop the run here.
        noteUnplaced(t);
        cur = null;
        continue;
      }
      repairedSan = repair.san;
      const label = `${t.moveNumber}${t.color === 'white' ? '.' : '...'}`;
      errors.push({
        kind: 'wrong-move',
        san: t.san!.replace(/[!?]+$/, ''),
        ...(t.rawSan ? { rawSan: t.rawSan } : {}),
        moveNumber: t.moveNumber,
        color: t.color,
        suggestion: repair.san,
        confidence: repair.confidence,
        message:
          `Jugada errónea en una variante ${label} ${t.rawSan ?? t.san}: ` +
          `probablemente es ${label} ${repair.san} ` +
          (repair.verifiedPlies > 0
            ? `(las ${repair.verifiedPlies} jugadas siguientes son legales con la corrección).`
            : '(ninguna otra pieza puede jugar ahí; no hay jugadas siguientes que lo confirmen).'),
        ...(t.charStart !== undefined ? { charStart: t.charStart, charEnd: t.charEnd } : {}),
      });
      errors.sort((a, b) => (a.charStart ?? 0) - (b.charStart ?? 0));
    }
    // The written number must match the position the move occupies in the line
    // (derived from the FEN's fullmove + side). A mismatch is a wrong-number.
    const fenParts = cur.chess.fen().split(' ');
    if (fenParts.length >= 6) {
      const posColor: 'white' | 'black' = fenParts[1] === 'w' ? 'white' : 'black';
      const posNumber = parseInt(fenParts[5], 10);
      if (!Number.isNaN(posNumber) && (posNumber !== t.moveNumber || posColor !== t.color)) {
        errors.push({
          kind: 'wrong-number',
          san: t.san!,
          ...(t.rawSan ? { rawSan: t.rawSan } : {}),
          moveNumber: t.moveNumber,
          color: t.color,
          message: `El número ${t.moveNumber}${t.color === 'black' ? '...' : '.'} no corresponde a la posición de la variante (debería ser ${posNumber}${posColor === 'black' ? '...' : '.'}) para ${t.san}.`,
          ...(t.charStart !== undefined ? { charStart: t.charStart, charEnd: t.charEnd } : {}),
        });
      }
    }
    const node = makeNode(t, cur.chess, cur.parentId, t.moveNumber, t.color, repairedSan);
    tree.nodes.set(node.id, node);
    cur.line.push(node.id);
    cur.parentId = node.id;
    lastVariation = node.id;
  }
}
