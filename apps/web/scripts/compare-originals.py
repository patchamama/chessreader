#!/usr/bin/env python3
"""Looks for the original of every game of the books in a collection of PGN
files and says how they differ: the same game, a misprint (with the move the
original has), a game the reader cuts short, or a heading that names other
players.

  python3 -I scripts/compare-originals.py <pgn-dir> <book-games-dir> <out.json>

<pgn-dir>: .pgn and .zip files (PGN Mentor, Lumbra's Gigabase, TWIC...).
<book-games-dir>: the output of scripts/book-games.ts, one JSON per book.
Games are matched by their moves, never by their names, so a wrong heading does
not hide the right game. A correction is proposed only when the moves around it
agree with the original.
"""
import difflib, glob, json, os, re, sys, unicodedata, zipfile
from collections import Counter, defaultdict

WINDOW = 6        # plies of an indexed run of moves
FROM, TO = 10, 90 # plies indexed: before them many games share the opening

def norm(san):
    """A move as compared: no marks, captures or promotion signs ("dxe5" and "de5" are one)."""
    return re.sub(r'[+#!?x=]', '', san).replace('0', 'O') if san[0] in '0O' else re.sub(r'[+#!?x=]', '', san)

TAG = re.compile(r'\[(\w+) "([^"]*)"\]')

def pgn_games(text, source):
    for block in re.split(r'\n(?=\[Event )', text.replace('\r', '')):
        tags = dict(TAG.findall(block))
        if not tags or 'FEN' in tags: continue
        body = re.sub(r'\{[^}]*\}|\$\d+|;[^\n]*', ' ', block[block.rfind(']\n') + 1:])
        while re.search(r'\([^()]*\)', body): body = re.sub(r'\([^()]*\)', ' ', body)
        body = re.sub(r'\d+\.+', ' ', body)
        moves = [m for m in body.split() if not re.match(r'^(1-0|0-1|1/2-1/2|\*)$', m)]
        if len(moves) >= FROM + WINDOW:
            yield {'white': tags.get('White', ''), 'black': tags.get('Black', ''), 'date': tags.get('Date', ''), 'event': tags.get('Event', ''),
                   'site': tags.get('Site', ''), 'result': tags.get('Result', ''), 'source': source, 'sans': [re.sub(r'[!?]+$', '', m) for m in moves], 'moves': [norm(m) for m in moves]}

def read_originals(folder):
    seen = {}
    for path in sorted(glob.glob(folder + '/*')):
        try:
            if path.endswith('.zip'):
                with zipfile.ZipFile(path) as z:
                    texts = [z.read(n).decode('latin-1') for n in z.namelist() if n.endswith('.pgn')]
            elif path.endswith('.pgn'): texts = [open(path, 'rb').read().decode('latin-1')]
            else: continue
        except (zipfile.BadZipFile, OSError) as e:
            print('skipped', path, e, file=sys.stderr); continue
        for text in texts:
            for g in pgn_games(text, os.path.basename(path)): seen.setdefault(tuple(g['moves']), g)
    return list(seen.values())

def surname(name):
    plain = unicodedata.normalize('NFKD', (name or '').split(',')[0]).encode('ascii', 'ignore').decode().lower()
    words = re.findall(r'[a-z]+', plain)
    return max(words, key=len) if words else ''

def sounds(s):
    """Spellings of one name come together: Korchnoi, Kortschnoj; Bogoljubov, Bogoljubow."""
    for a, b in (('tsch', 'c'), ('sch', 's'), ('sh', 's'), ('ch', 'c'), ('kh', 'j'), ('ie', 'e'), ('ue', 'u'), ('oe', 'o'), ('ks', 'x'), ('w', 'v'), ('y', 'i'), ('j', 'i'), ('k', 'c'), ('ts', 'c'), ('tz', 'c'), ('z', 's')): s = s.replace(a, b)
    return re.sub(r'(.)\1+', r'\1', s)

def same_name(a, b):
    a, b = sounds(surname(a)), sounds(surname(b))
    return not a or not b or a in b or b in a or difflib.SequenceMatcher(None, a, b).ratio() >= 0.6

LETTERS = {'K': 'R', 'Q': 'D', 'R': 'T', 'B': 'A', 'N': 'C'}
def spanish(san): return LETTERS.get(san[0], san[0]) + san[1:] if san[0] in LETTERS else san

FIGURINES = dict(zip('♔♕♖♗♘♚♛♜♝♞', 'KQRBNKQRBN'))
ENGLISH = {v: k for k, v in LETTERS.items()}
def reads_as(printed, san):
    """The print says this move, in English, Spanish or figurines, whatever the reader made of it."""
    p = norm(''.join(FIGURINES.get(c, c) for c in re.sub(r'\s', '', printed or '-')) or '-')
    return norm(san) in (p, ENGLISH.get(p[:1], p[:1]) + p[1:])

def follows(text, sans, need=2):
    """The next moves of the original are printed after the misprint, in either language."""
    plain = re.sub(r'\s+', '', text).replace('0-0', 'O-O').replace('x', '')
    here = 0
    for san in sans[:need]:
        m = re.sub(r'[+#x]', '', san)
        at = min([i for i in (plain.find(m, here), plain.find(spanish(m), here)) if i >= 0], default=-1)
        if at < 0: return False
        here = at + len(m)
    return True

def compare(game, original):
    mine, theirs = [norm(m['san']) for m in game['moves']], original['moves']
    # A move the print gives as the original does is no difference: the reader changed it to make the game legal.
    differ = [i for i, (a, b) in enumerate(zip(mine, theirs)) if a != b and not reads_as(game['moves'][i].get('printed'), original['sans'][i])]
    changed = [i for i, (a, b) in enumerate(zip(mine, theirs)) if a != b and i not in differ]
    agree = 1 - len(differ) / max(1, min(len(mine), len(theirs)))
    fixes = []
    for i in differ:
        # A misprint is one move; the same moves in another order are the book's own choice.
        around = [j for j in (i - 2, i - 1, i + 1, i + 2) if 0 <= j < min(len(mine), len(theirs))]
        if len(around) >= 3 and all(j not in differ for j in around):
            fixes.append({'ply': i + 1, 'printed': game['moves'][i].get('printed') or game['moves'][i]['san'], 'correct': original['sans'][i], 'at': game['moves'][i].get('at'), 'why': 'the moves around it agree'})
    if not differ and len(mine) < len(theirs):
        rest = original['sans'][len(mine):]
        kind = 'cut short' if len(rest) >= 3 and (follows(game.get('after', ''), rest[1:4]) or follows(game.get('after', ''), rest[:3])) else 'ends earlier'
        if kind == 'cut short' and not follows(game['after'], rest[:1], 1):
            fixes.append({'ply': len(mine) + 1, 'printed': re.split(r'(?<=\S)\s', game['after'].strip())[0][:24], 'correct': rest[0], 'at': None, 'why': 'the game goes on in print as in the original'})
    elif not differ: kind = 'same' if len(mine) == len(theirs) else 'longer'
    elif agree < 0.6: kind = 'another game'
    elif fixes and len(fixes) == len(differ): kind = 'misprint'
    else: kind = 'differs'
    return kind, differ, fixes, changed

def main(pgn_dir, books_dir, out):
    originals = read_originals(pgn_dir)
    print(len(originals), 'original games')
    index = defaultdict(list)
    for i, g in enumerate(originals):
        for p in range(FROM, min(len(g['moves']) - WINDOW, TO), 2): index[(p, tuple(g['moves'][p:p + WINDOW]))].append(i)
    report = []
    for path in sorted(glob.glob(books_dir + '/*.json')):
        book = json.load(open(path)); count = Counter()
        for g in book['games']:
            mine = [norm(m['san']) for m in g['moves']]
            if g['startFen']: count['from a position'] += 1; continue
            if len(mine) < FROM + WINDOW: count['too short'] += 1; continue
            votes = Counter()
            for p in range(FROM, min(len(mine) - WINDOW, TO) + 1, 2):
                found = index.get((p, tuple(mine[p:p + WINDOW])), ())
                if len(found) < 400: votes.update(found)
            row = {'book': book['title'], 'chapter': g['chapter'], 'gameIndex': g['gameIndex'], 'label': g['label'], 'white': g['players']['white'], 'black': g['players']['black'], 'plies': len(mine)}
            def fit(i):
                o = originals[i]
                named = same_name(row['white'], o['white']) + same_name(row['black'], o['black'])
                return (sum(a == b for a, b in zip(mine, o['moves'])) + 3 * named, -abs(len(o['moves']) - len(mine)))
            if votes:
                best = originals[max((i for i, _ in votes.most_common(60)), key=fit)]
                kind, differ, fixes, changed = compare(g, best)
            else: kind = 'not found'
            if kind not in ('not found', 'another game'):
                named = bool(row['white'] and row['black'])
                right = not named or (same_name(row['white'], best['white']) and same_name(row['black'], best['black']))
                row.update(original={k: best[k] for k in ('white', 'black', 'date', 'event', 'site', 'result', 'source')}, originalPlies=len(best['moves']), fixes=fixes, names='none' if not named else 'agree' if right else 'differ',
                           differs=[[i + 1, g['moves'][i]['san'], best['sans'][i]] for i in differ[:12]])
                if changed: row['readerChanged'] = [i + 1 for i in changed]
                if kind == 'cut short': row['rest'] = best['sans'][len(mine):]
            row['kind'] = kind; count[kind] += 1; report.append(row)
        print(book['title'][:48], dict(count))
    json.dump(report, open(out, 'w'), ensure_ascii=False, indent=1)
    print('fixes', sum(len(r.get('fixes', [])) for r in report), 'names differ', sum(r.get('names') == 'differ' for r in report))

if __name__ == '__main__':
    if len(sys.argv) != 4: sys.exit(__doc__)
    main(*sys.argv[1:])
