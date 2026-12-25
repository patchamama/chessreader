# chess-shared scripts

Offline tools that build ChessReader's data. Each script documents its options
in its header comment; this page covers the commentary pipeline.

## Commentary from Lichess: harvest → build → translate → rebuild

Four steps turn public, human-annotated Lichess games into the commentary
database (`comments.sqlite`, `p/`, `g/`, `comments-index/`) that a resources
repository such as `chessreader-resources-sample` publishes.

```sh
cd packages/chess-shared
pnpm build                                   # build-comment-db.mjs imports ../dist

# 1. Harvest: public studies/broadcasts → filtered PGN + attribution + manifest
cp scripts/lichess-sources.example.json /path/to/work/lichess-sources.json   # edit it
node scripts/harvest-lichess.mjs /path/to/work/lichess-sources.json /path/to/work/harvest

# 2. Build the commentary database from the harvested PGN
node scripts/build-comment-db.mjs /path/to/work/harvest/lichess/manifest.json /path/to/work/db

# 3. Universalise and translate with an OpenAI-compatible model (here a local Ollama)
node scripts/translate-comments.mjs /path/to/work/db/comments.sqlite \
  --base-url http://localhost:11434/v1 --model <model> \
  --universal --langs es,en,de,fr --source-kind lichess --dry-run --limit 3
# check /path/to/work/db/comments.sqlite.review.jsonl, then run again without --dry-run

# 4. Rebuild: the translations of db/comments.sqlite are kept and written to the static files
node scripts/build-comment-db.mjs /path/to/work/harvest/lichess/manifest.json /path/to/work/db
```

### 1. `harvest-lichess.mjs`

- **Config** (`lichess-sources.example.json`): `studies` (8-character ids),
  `users` (every public study of a user), `broadcasts` (tournament ids); each
  entry is an id or `{ "id", "lang", "title" }`. Thresholds: `minComments`,
  `minCommentChars`, `minPlies`, `maxGames`; `lang` and `delayMs`.
- **Endpoints** (no token, public data only):
  `GET /api/study/{id}.pgn`, `GET /api/study/by/{username}/export.pgn`,
  `GET /api/broadcast/{id}.pgn`, all with `clocks=false&comments=true&variations=true`
  and `Accept: application/x-chess-pgn`.
- **Politeness**: one request at a time, `delayMs` between requests, at least
  60 s wait after HTTP 429 (as the Lichess API asks), backoff on 5xx, the
  `User-Agent` `chessreader-harvest (sample data tool)`.
- **Quality filter** per game: human comments only; `[%clk]`, `[%eval]`,
  arrows and Lichess's engine annotations ("Mistake. Nf1 was best.") are
  removed and not counted. A game is kept with at least `minComments` comments
  of `minCommentChars` characters and `minPlies` main-line half-moves.
- **Output** under `<out>/lichess/`: `<source>.pgn`, `harvest.json` (every kept
  game with study/chapter URL and author, every dropped game with its reason)
  and `manifest.json` (`kind: "lichess"` entries for `build-comment-db.mjs`).

Lichess studies are their authors' work. Keep `harvest.json` with the data,
credit the study URL and author wherever the comments are published, and drop a
source whose author asks for it.

### 2. `build-comment-db.mjs`

Reads the manifest and writes the database and its static files.

- **PGN sources** (`.pgn`, `kind: "lichess"`) are read straight from the moves
  (`pgnComments.mjs`, chess.js): every human comment of the main line and the
  variations lands on the position after the move it follows, with its `ply`,
  full move number (`move`), `san`, game and source. A comment before the first
  move of the game is on the start position (`ply` 0, `move` 0, `san` ""); one
  before the first move of a variation on the position the variation branches
  from. Comments are cleaned as the harvest cleans them (no `[%clk]`, `[%eval]`,
  `[%cal]`, `[%csl]`, no engine-only notes), shorter than 20 characters are
  skipped, longer than 700 are cut at a sentence end. A game needs 10 main-line
  half-moves; a line stops at an illegal move. `g/<id>.json` holds the game's
  PGN with its comments.
- **Books** (`.txt`) are read with the game recogniser. What the book leaves around
  a remark is taken off (`commentText.mjs`): pasted engine lines, the number of the
  next move, the comma of the move before. A line that only credits the annotator
  or gives the result is no comment.
- **Players** come from the heading of the game. `--originals <originals.json>`
  names the games a book leaves unnamed, by their moves; the file is made from a
  collection of PGN files:

  ```sh
  python3 -I scripts/name_games.py <pgn-dir> <db-dir> originals.json   # after a first build
  node scripts/build-comment-db.mjs manifest.json <db-dir> --originals originals.json
  ```

- **Translations** (`comment_translations`, written by `translate-comments.mjs`)
  survive a rebuild: the rows of `<out-dir>/comments.sqlite` (or of
  `--translations <comments.sqlite>`) are matched to the rebuilt comments by
  position and original text, stored again, and written to the static files,
  so a deploy without a backend can show the reader's language:

  ```json
  // p/<xx>.json and comments-index/<n>.json, only on comments that have some
  { "id": 12, "text": "The Spanish: …", "lang": "en", "translations": { "es": "La española: …", "de": "…" }, … }
  ```

  `index.json` then also counts them (`"translations": <rows>`).

### 3. `translate-comments.mjs`

- Reads `position_comments` of a `comments.sqlite`, writes
  `comment_translations (comment_id, lang, text)`.
- `--universal` first rewrites each comment for any game reaching the position
  (no player names, no book, game or tournament references) and stores it as
  the row in the comment's own language; translations are made from it.
- `--langs` targets (`es,en,de,fr`); moves are written with the piece letters
  of the target language.
- Every proposal is checked: not empty, at most 3 times longer, every move of
  the original kept, no move added. A failing proposal is not written.
- Every proposal goes to the review file (`--review`, default
  `<db>.review.jsonl`, appended) with its status and problems.
- Resumable: `(comment, language)` pairs that already have a row are skipped.
- `--delay-ms` between calls (default 1000), retries 429/5xx;
  `--dry-run` writes only the review file; `--limit` counts comments.
- `--base-url`, `--model`, `--key` or `LLM_BASE_URL`, `LLM_MODEL`,
  `LLM_API_KEY`. A local Ollama needs no key.

#### v2: the pipeline chosen after measuring local models

```sh
node scripts/translate-comments.mjs <comments.sqlite> --ollama --v2 --universal \
  --model gpt-oss:20b --translate-model translategemma:27b --langs es,en,de \
  --source-kind lichess --concurrency 3 --review <run.review.jsonl>
```

- `--ollama` uses Ollama's own API: each model is preloaded and kept in GPU
  memory (`keep_alive: -1`), thinking is turned off, and a model without JSON
  mode still answers.
- `--v2` stores the moves of a comment as figurines (`♘f3`), a notation that
  needs no translation (the app writes them in the reader's notation), uses
  the v2 prompts, and lets the model drop a comment with no chess content
  left (results, greetings): it gets an empty row in its own language and is
  never borrowed again. The original text always stays in `position_comments.text`;
  the standardised text is the row in the comment's own language.
- `--phase normalize|translate` runs only the standardising or only the translating (a comment not standardised yet is left for its turn), `--only-lang es` works on comments written in that language: the full run standardises Spanish books first, then the rest, and translates afterwards.
- `--translate-model` translates with another model than the one that rewrites.
- A rewrite that fails the checks is not translated (the original names players).
- `--concurrency` comments in flight at once.

Measured on 14 comments (8 Lichess, 6 books), Apple GPU, models kept loaded
(seconds per call, share of answers that kept every move):

| Model | Standardise | Translate | Notes |
|---|---|---|---|
| gpt-oss:20b | 3.0 s, 93 % | 2.2 s, 100 % | fast; weak German/Spanish terminology ("clavado", "Schlage") |
| qwen3.6:35b-a3b | 1.4 s, 93 % | 1.8 s, 85 % | fastest, but loses moves |
| qwen3.8:27b | 4.0 s, 100 % | 4.9 s, 100 % | translates "pin" as "clavo" |
| gemma4:31b | 5.3 s, 93 % | 4.8 s, 100 % | good, slower |
| translategemma:27b | – | 5–6.5 s, 100 % | best terminology ("clavada", "Fesselung"); chosen to translate |
| translategemma:12b | – | 4.6 s | rejected: gender and terminology errors |

Standardising with a local model uses gpt-oss with the v2 prompt (a prompt with
examples lost moves with it). Throughput is bound by the GPU: about 450 comments an hour.

#### v3: hosted models, and doing the old texts again

```sh
LLM_API_KEY=... node scripts/translate-comments.mjs <comments.sqlite> --v3 --redo --universal \
  --phase normalize --base-url http://localhost:4000/v1 --model nan/deepseek-v4-flash \
  --reasoning none --concurrency 8 --delay-ms 0
```

- `--v3` cuts the engine lines pasted into a book ("Stockfish 14 eval: …") and
  a move number left hanging at the end, asks for a text that is true for any
  reader of the position, and looks for what still ties it to its game: a
  player named other than as the author of an opinion, a reference to the book,
  "White" in a Spanish text. When something is left, or a move is lost or added,
  the model is asked once more, naming it.
- `--redo` rewrites comments that already have a universal text and removes their
  translations, made from the old one: run `--phase translate` afterwards. A
  stopped run goes on where it was (it reads the review file). Work on a copy
  of the database.
- A move must keep its piece, its number and its side; only the commented move
  may be named when the original does not. Cyrillic look-alikes of a scan and
  Spanish letters (`Ch5`) are made readable before asking.
- `--again-same` asks once more, for other words, for the texts that came back
  equal to their original. A refused answer leaves the text it had.
- When the server stops answering, the run waits for it, up to two hours.
- `--reasoning none` for models that think: they may spend the answer thinking.

Usable rewrites, measured in December 2026 on the same comments (40 used to
tune the prompt, then 60 fresh ones):

| Model | 40 | 60 fresh |
| --- | --- | --- |
| deepseek-v4-flash | 39 | 56 |
| gemma4 | 40 | |
| minimax-h3 | 39 | |
| glm5.3-flash | 38 | 56 |
| qwen3.6 | 37 | |
| qwen4-35b | 33 | |
| gpt-oss:20b with the v2 prompt | 17 | |

In a blind duel over 58 rewrites, counting only what a judge says in both
orders, deepseek-v4-flash beats glm5.3-flash 22 to 5 (judge gemma4) and 21 to 12
(judge minimax-h3): glm adds more that the original does not say.

A rewrite that speaks of the other side, or gives a side an extra pawn or piece
the original does not mention, is refused. A side guessed wrongly when the
original names none ("I was forced to...") is not caught.

The last check, on the finished database:

```sh
node scripts/check-standardised.mjs <comments.sqlite>        # lists wrong moves, exits 1
node scripts/check-standardised.mjs <comments.sqlite> --fix  # removes them; run the rewriting again
```

### Conditions: in which other games a comment holds

A position is reached by many games, but a comment may judge the move that led
to it, lean on the moves before, or tell what followed in its own game.
`comment-conditions.mjs` reads each comment next to the real continuation of its
game and stores what it needs in `position_comments.applies`; the build writes
it as `when` and the app shows the comment only where it is met.

```sh
npm run build
node scripts/comment-conditions.mjs <copy of comments.sqlite> --model <name> --base-url <url> [--key <key>] [--reasoning none] [--concurrency 4]
node scripts/comment-conditions.mjs <copy of comments.sqlite> --check   # every condition must hold in the comment's own game
```

It can be stopped and run again: a comment with a value is skipped. Each unit
of `--concurrency` makes two requests at once, now and then up to five.
Conditions survive a rebuild like the translations.

### Comparing the books with the original games

Three scripts of `apps/web/scripts`, run from `apps/web`: `book-games.ts` writes
the games of each EPUB, `compare-originals.py` finds their originals by their
moves in a folder of PGN files and says how they differ, and `suggest-errata.ts`
writes the sure corrections in the format of the app. Nothing is applied: a
collection may be the one that is wrong. Usage is at the top of each file.

### Publishing to the sample repository

Copy `comments.sqlite`, `p/`, `g/`, `comments-index/` and `index.json` from the
build output into the resources repository (see its `docs/FORMAT.md`), add the
attribution from `harvest.json`, check with its `scripts/validate.py`, and
review the commit before pushing.
