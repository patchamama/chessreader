#!/usr/bin/env python3
"""Who played the games of a commentary database that the book leaves unnamed.

  python3 -I scripts/name_games.py <pgn-dir> <db-dir> <originals.json>

<pgn-dir>: .pgn and .zip files of original games (PGN Mentor, Lumbra's Gigabase...).
<db-dir>: the output of build-comment-db.mjs (its comments.sqlite is read).
<originals.json>: { "<main line>": { white, black, event, site, date, result } },
read by `build-comment-db.mjs --originals`.

A game is named only when its moves lead to one pair of players: at least
MIN_PLIES half-moves, no more than one move printed otherwise, and no game of other players that
fits as well.
"""
import json, os, re, sqlite3, sys
from collections import Counter, defaultdict
from importlib.util import module_from_spec, spec_from_file_location

MIN_PLIES = 24
WINDOW, FROM, TO = 6, 10, 90
FIGURINES = dict(zip('♔♕♖♗♘♚♛♜♝♞', 'KQRBNKQRBN'))

def main_line(pgn):
    """The SAN moves of a PGN's main line: no tags, comments, variations, numbers or marks."""
    text = re.sub(r'\[\w+ "[^"]*"\]', ' ', pgn)
    text = re.sub(r'\{[^}]*\}|\$\d+', ' ', text)
    depth, out = 0, []
    for ch in text:
        if ch == '(': depth += 1
        elif ch == ')': depth = max(0, depth - 1)
        elif depth == 0: out.append(ch)
    text = ''.join(FIGURINES.get(c, c) for c in out)
    words = re.sub(r'\d+\.+', ' ', text).split()
    return [re.sub(r'[!?]+$', '', w).replace('0-0-0', 'O-O-O').replace('0-0', 'O-O') for w in words if not re.match(r'^(1-0|0-1|1/2-1/2|½-½|\*|[!?]+)$', w)]

def same_players(a, b, sounds):
    return sounds(a['white']) == sounds(b['white']) and sounds(a['black']) == sounds(b['black'])

def find(moves, index, originals, sounds):
    """The one original these moves come from, or None."""
    votes = Counter()
    for p in range(FROM, min(len(moves) - WINDOW, TO) + 1, 2): votes.update(index.get((p, tuple(moves[p:p + WINDOW])), ()))
    scored = []
    for i in votes:
        theirs = originals[i]['moves']
        wrong = sum(a != b for a, b in zip(moves, theirs)) + max(0, len(moves) - len(theirs))
        if wrong <= 1: scored.append((wrong, i))
    if not scored: return None
    best = min(w for w, _ in scored)
    fits = [originals[i] for w, i in scored if w == best]
    return fits[0] if all(same_players(fits[0], g, sounds) for g in fits) else None

def main(pgn_dir, db_dir, out):
    here = os.path.dirname(os.path.abspath(__file__))
    spec = spec_from_file_location('compare_originals', os.path.join(here, '../../../apps/web/scripts/compare-originals.py'))
    C = module_from_spec(spec); spec.loader.exec_module(C)
    sounds = lambda n: C.sounds(C.surname(n))
    originals = C.read_originals(pgn_dir)
    index = defaultdict(list)
    for i, g in enumerate(originals):
        for p in range(FROM, min(len(g['moves']) - WINDOW, TO) + 1, 2): index[(p, tuple(g['moves'][p:p + WINDOW]))].append(i)
    db = sqlite3.connect(f'file:{os.path.abspath(db_dir)}/comments.sqlite?mode=ro', uri=True)
    found, asked, checked, agree = {}, 0, 0, 0
    for white, black, pgn in db.execute('SELECT g.white, g.black, g.pgn FROM comment_games g JOIN comment_sources s ON s.id = g.source_id WHERE s.kind = "book"'):
        if '[FEN ' in pgn: continue
        sans = main_line(pgn); moves = [C.norm(m) for m in sans]
        if len(moves) < MIN_PLIES: continue
        named = bool(white and black); asked += not named
        g = find(moves, index, originals, sounds)
        if not g: continue
        if named:
            # The games the book does name say how far this can be trusted.
            checked += 1; agree += C.same_name(white, g['white']) and C.same_name(black, g['black']); continue
        found[' '.join(sans)] = {k: g[k] for k in ('white', 'black', 'event', 'site', 'date', 'result')}
    json.dump(found, open(out, 'w'), ensure_ascii=False, indent=0, sort_keys=True)
    print(f'{asked} unnamed games, {len(found)} named; of {checked} games the books name, {agree} agree')

if __name__ == '__main__':
    if len(sys.argv) != 4: sys.exit(__doc__)
    main(*sys.argv[1:])
