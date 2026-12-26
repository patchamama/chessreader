# Changelog

Every version of ChessReader, newest first: the date of its tag and the commits it brought (from the git history; versions follow `apps/web/src/version.ts`).

## v0.153.0 — 2026-12-26

- feat(comments): comments of the database say in which other games they hold, and are shown only there
- feat(scripts): comment-conditions reads each comment next to its own game and checks the result on it
- feat(commentary): AI remarks know how the game came to the move, what it threatens and what came of it

## v0.152.0 — 2026-12-25

- feat(commentary): write AI commentary for a chosen reader, with the long view, traps and board-checked claims
- feat(comments): v3 standardising: cut engine lines, look for leftovers, ask again, redo old texts
- feat(comments): build the database without engine lines, hanging numbers or credits, and name its games
- feat(scripts): compare book games with their originals and suggest errata
- feat(report): show_inform opens the project report together with the app
- fix(recognition): an opening or a match in a heading is not a pair of players
- fix(commentary): tell a trap that lasts several moves only once
- fix(commentary): refuse pieces that are not on the board and figures with the wrong sign
- feat(comments): refuse a rewrite that changes sides or adds material
- fix(comments): wait for a model server that stops answering
- feat(comments): check that every move of a standardised comment is in its original, and ask again for those left unchanged

## v0.151.0 — 2026-12-25

- fix(recognition): games of a book no longer end early
- feat(commentary): AI remarks teach instead of quoting the engine
- feat(voice): live voice from a local OpenAI-compatible server
- fix(recognition): a remark naming a square no longer loses the game's position
- fix(studies): show PGN annotation codes as signs instead of $14
- fix(play): Lichess games follow what happens on Lichess
- fix(eval): evaluations always speak from White's side
- fix(reader): books are readable on small screens
- fix(app): say when the server is not answering
- fix(recognition): a scanned letter no longer stops a game
- fix(reader): going to a move no longer shifts the whole page
- fix(recognition): a word after a move is not a scanned square
- feat(play): the coach is there before the game starts

## v0.150.0 — 2026-12-25

- feat(play): number the moves of a plan on the board and in its text

## v0.149.0 — 2026-12-25

- feat(play): read layers, questions and candidate moves from the position
- feat(play): show named moves in thumbnails and the history in line or by move
- feat(play): coach with questions, board layers, candidate cards and a blunder brake

## v0.148.0 — 2026-12-25

- feat(settings): add the Petrol skin as a board theme and an app theme

## v0.147.0 — 2026-11-29

- feat: show the side to move on thumbnails and diagrams with a small disc in the bottom-right corner

## v0.146.2 — 2026-11-24

- fix(test): give the Worker stub add/removeEventListener so CI exits clean

## v0.146.1 — 2026-11-24

- feat(ai): judge sacrifices over the whole exchange group, with offered piece, exchange kind and forced moves

## v0.146.0 — 2026-11-24

- feat(ai): narration guides with debug chips, paragraph-by-paragraph generation, AI key-moment commentary and a catalog of all AI prompts

## v0.145.1 — 2026-11-24

- feat(analysis): every game or study opened from outside gets its own analysis tab; PGN button in the reader

## v0.145.0 — 2026-11-24

- feat: study to EPUB library book, generated PGN area, narration actions and Spanish prose moves

## v0.144.1 — 2026-11-24

- fix(pgn): join consecutive comments, drop parentheses of remarks, no move number before the result; feat(board): captured pieces on the study board

## v0.144.0 — 2026-11-22

- feat(comments): keep the comment before a game's first move as an intro comment; fix: game frame stops at the next heading

## v0.143.1 — 2026-11-22

- feat(reader): a game kept translated in the database shows translated by itself

## v0.143.0 — 2026-11-22

- feat(reader): translate the comments of a chapter with AI and keep the game in both languages in the comments database

## v0.142.5 — 2026-11-22

- fix(reader): rewritten games of an external book no longer leak into the next opened book

## v0.142.4 — 2026-11-22

- fix(reader): braces layout keeps study game text, chapter list follows the current chapter, study board scrolls into view

## v0.142.3 — 2026-11-22

- feat(reader): FEN button above the diagram, click a diagram with a FEN to show it on the analysis board, text-only study chapters

## v0.142.2 — 2026-11-22

- feat: line after every closing variation; comments follow the same source game

## v0.142.1 — 2026-11-22

- fix(studies): paragraph layout with variations inline, FEN as diagram, no stray move numbers

## v0.142.0 — 2026-11-22

- feat: request the comments of a library book (app button, queue and console view)

## v0.141.2 — 2026-11-22

- fix(studies): treat Lichess 406 as private; record the import

## v0.141.1 — 2026-11-22

- feat(studies): per-request Lichess token, import timeouts and escaped study names

## v0.141.0 — 2026-11-22

- feat: studies library, diagram learning bank, unplaced variation moves, books to commentary tab, promotion and Cyrillic fixes

## v0.140.0 — 2026-11-21

- feat: book language filter, text zoom, spaced-ellipsis notation and title-offset fix

## v0.139.0 — 2026-11-21

- feat(llm-console): settings tab with key tests and model choice; Lichess get studies

## v0.138.0 — 2026-11-21

- feat(llm-console): lazy loading, move highlighting and FEN thumbnails; quotations kept with their author

## v0.137.0 — 2026-11-21

- feat(llm-console): local console skeleton with status tab, GPU header, EN/ES and launchers
- feat(llm-console): queue, results, benchmark, lichess and publish tabs; strict/moderate move removal

## v0.136.2 — 2026-11-21

- fix(comments): saving in the details editor writes the text into the database

## v0.136.1 — 2026-11-21

- fix(library): match a book to its comment source by short title

## v0.136.0 — 2026-11-21

- feat(library): book comments from the database, stored stats shown at once, bishop locator, remark panel

## v0.135.0 — 2026-11-21

- feat(library): book details with games, moves, variations, comments and errors

## v0.134.0 — 2026-11-21

- feat(comments): cycle other book remarks (1/3), open source game, link urls

## v0.133.0 — 2026-11-21

- feat: ranking of the 50 most commented positions with sources, samples, diagrams and engine evaluation

## v0.132.0 — 2026-11-21

- feat: hide comments instead of deleting them, finder board shares one line with the text and the suggestions

## v0.131.0 — 2026-11-20

- feat: finder board numbering, move counts and comment map, delete comments, prose reference animation and language, low-confidence variation repairs

## v0.130.0 — 2026-11-20

- feat: list labels no longer break the main line, wrong piece letters repaired in variations, prose references (ideas, plans, files, advances) shown on the board

## v0.129.1 — 2026-11-20

- fix(chess-shared): a parenthesis left open by the book no longer swallows the main line that goes on in the next paragraph

## v0.129.0 — 2026-11-20

- feat(web): books open as full readers inside tabs of the analysis board

## v0.128.0 — 2026-11-20

- feat: tolerant PGN finder with board and suggestions, comments per position in analysis and play, analysis tabs for opened games, universal text keeps quotations

## v0.127.0 — 2026-11-20

- feat: standardise before translating; normalized comments first, normalize while commenting with a non-local LLM

## v0.126.0 — 2026-11-20

- feat(scripts): v2 comment pipeline - Ollama kept loaded, figurine moves, dropped comments, two models, concurrency
- feat(web): comments tab batch over the whole database, position finder, comment modal, GPU models in the footer, translations in the server lists
- feat(web): comment source priority and on-the-fly translation settings; universal text and notation in borrowed comments

## v0.125.0 — 2026-11-20

- docs(odd): llm-assistant-round progress
- feat: the public sample repository is the default resources source in the deploy

## v0.124.3 — 2026-11-20

- feat: borrowed book comments use their translation into the reader's language

## v0.124.2 — 2026-11-20

- feat: find the wrong moves of a whole book from the Errors page, preview and save them

## v0.124.1 — 2026-11-20

- docs(odd): llm-assistant-round edit mode
- feat: PGN comments land on their positions in the comment DB and translations reach the static shards

## v0.124.0 — 2026-11-20

- docs(odd): llm-assistant-round progress
- feat: reader edit mode to insert text, diagrams, HTML or Markdown and images, and to suggest paragraph corrections

## v0.123.1 — 2026-11-20

- feat: Lichess annotated studies harvest and comment translation scripts

## v0.123.0 — 2026-11-20

- feat: AI actions on book images and finding a diagram's position from the image and the moves that follow

## v0.122.0 — 2026-11-20

- feat: review suggestions in Errors and apply them to the EPUB with a verified backup and undo; EPUB download and covers; tests no longer write into the library's stored books

## v0.121.1 — 2026-11-20

- feat: find the wrong move that stops a game, preview and save it, optionally ranked by the AI

## v0.121.0 — 2026-11-20

- docs(odd): llm-assistant-round wave 2
- feat: database comments tab with thumbnails, sources and AI universal rewrite and translation saved as suggestions

## v0.120.0 — 2026-11-20

- feat: AI assistant settings for Anthropic, OpenAI, Ollama or any OpenAI-compatible API, with model list, test and a backend proxy

## v0.119.0 — 2026-11-20

- feat: suggestions backbone saved in the backend database or the resources repo, applied to chapters once accepted

## v0.118.4 — 2026-11-20

- feat: try-a-trap names open the trap in a modal to replay and read

## v0.118.3 — 2026-11-20

- feat: diagram position solver from the following moves and wrong-move finder

## v0.118.2 — 2026-11-20

- feat: move thumbnails show the piece a capture took

## v0.118.1 — 2026-11-20

- docs(odd): reader-analysis-round progress
- fix: a diagram is evaluated after the last move written before it, asking main line or variation, showing the move while it works

## v0.118.0 — 2026-11-19

- feat: footer progress bar for long actions, move colouring by evaluation per chapter or whole book, marks for moves without a position

## v0.117.4 — 2026-11-19

- fix: database and resources chapter numbers skip the empty cover, so games open at their chapter of the book

## v0.117.3 — 2026-11-19

- feat: database games carry their reference and source with a link to the book; opened games and books are marked

## v0.117.2 — 2026-11-19

- feat: play eval bar beside a square board with a chosen position, resizable tutor and foldable settings

## v0.117.1 — 2026-11-19

- feat: positions described in prose start book fragments; book comments read their moves in any notation against the main line

## v0.117.0 — 2026-11-19

- feat: analysis board with free play move list, editable text with FEN, book tools, downloads and new-board tabs

## v0.116.5 — 2026-11-19

- feat: resources books open from their EPUB in the browser with styles, images and headings, read again after a refresh

## v0.116.4 — 2026-11-19

- fix: a chapter opens at its beginning, not at its first move; top bar names the open book

## v0.116.3 — 2026-11-19

- fix: training and pattern boards keep their square shape whatever the height of the side column
- feat: the evaluation bar stands beside the training board; moves written in the trap notes and opening summaries (e.g. "1. e4 e5 2. Nf3 Nc6 3. Bc4") are clickable with thumbnails and show the position on the board

## v0.116.2 — 2026-11-19

- feat: book parts with no title of their own are named after the chapter they continue ("Capítulo I - CELADAS CON CEBO (2)") instead of "Chapter N"

## v0.116.1 — 2026-11-19

- feat: Play's ideas list the moves that lead into a position of one of your traps, whatever the move order

## v0.116.0 — 2026-11-19

- feat: traps are found by position, whatever the move order (transpositions included); Try a trap shows a proposed move on the board on hover, lets you go back or jump to any played move to try another branch, and shows in green the trap moves of a clicked piece; training boards can flip and show the engine evaluation bar with its line; analysis boards can flip

## v0.115.0 — 2026-11-19

- feat: Play — moves the book games played from the position (with players, results and engine score), live book comments for both or one side, tutor ideas shown on the board (arrows, squares, hover, voice), the chosen piece's move colours precomputed in the background, repeated tutor notes counted (2x) and blinking, thinking time for both players in every game, a scrolling tutor panel, and the engine's view of moving a touched piece

## v0.114.0 — 2026-11-19

- feat: "Analysis board" tab after Library — the current study board, live, and one closable tab per extra board named after its book
- feat: pieces in notation as figurines or as the letters of the selected language, with a toggle on the boards and a Settings option (letters by default)

## v0.113.1 — 2026-11-19

- feat: each trap of Lococo's book knows its chapter and opens the book there

## v0.113.0 — 2026-11-19

- feat: Training works offline (bundled level-test puzzles; trap data cached); trap practice shows the expected move with an arrow and squares, has a step-by-step learning mode, a first-move filter, clickable and highlighted idea text in the selected notation, legal-move dots, captured pieces, a link to read book traps on the analysis board, and a "Try a trap" game that lists the traps still reachable
- fix: "About this trap" no longer opens a second board

## v0.112.1 — 2026-11-18

- feat: the diagram tools (regenerate and download diagrams and evaluations) are in the reader's side panel; a broken book image shows the generated board of its position

## v0.112.0 — 2026-11-18

- feat: the reader fills the window with the status bar always at the bottom; each game sits in its own container that keeps its place on screen and flashes after a layout switch or a new commentary (with a spinner); changing the reading width keeps the first visible line; the study tools (save line to the trainer, guess the moves, position trainer) are icons in the top bar and the "Study board" label is gone
- fix: the position trainer's review could not be graded; Guess the Move keeps promotions and shows the book move in notation

## v0.111.1 — 2026-11-18

- fix: list labels such as "a1)", "b2)", "c1)" at the start of a line are not read as moves; a FEN is never renumbered backwards
- feat: the comment database build applies the errata before extracting comments

## v0.111.0 — 2026-11-18

- feat: book-style diagrams (black and white, hatched dark squares) by default; a small refresh icon above each diagram regenerates it and one on each evaluation re-runs it; tools to regenerate and download all diagrams (same file names as in the book) and all evaluations (.txt named after the image); a broken book image is replaced by a generated board when its position is known
- fix: the API reads JSON request bodies (regenerate diagram and server evaluation answered "missing fen")

## v0.110.1 — 2026-11-18

- fix: a game commented again keeps the book heading (the summary line goes after the first line of moves)

## v0.110.0 — 2026-11-18

- fix: game headings are found after the previous game (its span no longer swallows the next heading); a FEN line starts a new game numbered from the first move that follows it; engine lines are no longer lost to a stray bracket; hyphenated surnames in headings

## v0.109.0 — 2026-11-18

- feat: the book's own stylesheet is applied to its chapters (italics, sub-headings, hidden FEN lines), sub-headings written as styled spans are shown as headings, multi-line chapter titles are joined with a separator chosen in Settings ("Capítulo dos - Emanuel II"), a FEN next to a diagram is hidden with a FEN symbol showing it and its board; a wide reading width also widens the page

## v0.108.0 — 2026-11-18

- feat: errata — corrected main-line moves of book games are saved (server storage/errata or the resources repo errata/) and applied when the chapter loads, with the printed move struck through in brackets; corrections from the engine, manual edits or a Lichess masters reference are filed as errata

## v0.107.0 — 2026-11-18

- feat: comment one game again in place (main line only, with the panel's options) and restore the book's text with the same button; show/hide the book comments in the text (picking among several remarks at random when shown again); reading width control in the reader bar

## v0.106.6 — 2026-11-18

- fix: in the database, a game's book link opens the book at that game

## v0.106.5 — 2026-11-18

- fix: Stockfish no longer crashes ("RuntimeError: unreachable") when the position changes while it is thinking — the engine is stopped and its bestmove awaited before the next position; impossible positions are never sent

## v0.106.4 — 2026-11-18

- fix: book fragments in the game database (games that start from a position) keep their start position and open in the study from it

## v0.106.3 — 2026-11-18

- fix: in generated commentary ("Párrafo tras las jugadas") moves without a remark in a row stay on one line; only a commented move starts a new line, with its remark below

## v0.106.2 — 2026-11-18

- chore: remove the setting "A square named in the text is shown on Main board / Hover thumbnail" (always a hover thumbnail now; click shows it on the board)

## v0.106.1 — 2026-11-18

- fix: on localhost (login optional) the database, traps, comments and diagram evaluations are read from the server without logging in

## v0.106.0 — 2026-11-18

- feat: the game database keeps each game with the book's comments and variations, and its chapter and game in the book; game lists show the source book (or Lichess); "Open in the book" opens the book at that game; spinner while opening

## v0.105.1 — 2026-11-18

- fix: regenerated commentary is written with the chapter's piece letters, so the whole game is read again and its moves stay highlighted after the commentary

## v0.105.0 — 2026-11-18

- feat: moves in comments, variations and engine lines show a thumbnail on hover and open in a new analysis board on click; book comment sources open in a new tab or a new analysis board; hovering a square, diagonal or plan in a comment shows it on a thumbnail only (click applies it to the study board)
- fix: the braces ⇄ paragraphs switch reads the game's real layout and converts books that print moves without dots

## v0.104.1 — 2026-11-18

- fix: covers of the resources books in the library are shown whole (no cropping or stretching)

## v0.104.0 — 2026-11-18

- feat: generated commentary goes move by move — each move on its line with its comment below, no "Move N (White):" labels; variations, engine lines and moves in book comments are marked as playable lines; the evaluation has a button to send its line to an analysis board; book comments link to their source; spinner while opening or regenerating

## v0.103.0 — 2026-11-18

- feat: several analysis boards at once (open, switch, close) with replay and narration that plays and highlights what the comment says; a page to open a book comment's game in a new tab (/comment/:gameId)

## v0.102.0 — 2026-11-18

- feat: the main tabs keep their content when you leave and come back (inputs, results, scroll); a spinner shows while games, books and searches load

## v0.101.0 — 2026-11-18

- fix: the braces ⇄ paragraphs switch rewrites the game in place (it no longer replaces the book); the switch is in the top bar before the board toggle and one line before each game
- feat: games marked with start/end lines and highlighted headings (number, players, place, event, opening), anchors and a Games tab in the table of contents; a collapsible table of contents panel on desktop; previous/next chapter at the end; scroll position kept per chapter; book headings detected from the EPUB styles; small images and table images no longer become diagrams

## v0.100.0 — 2026-11-18

- feat: chapter titles from the EPUB's own table of contents (nav.xhtml / toc.ncx, several lines joined), also for books already in the library
- fix: chapter images load (the images route is public for image entries only, like covers); covers from the EPUB metadata, shown whole; EPUB tables styled

## v0.99.0 — 2026-11-18

- feat: database — sortable players ranking, statistics items link to their games, optional bar or pie chart per table, game lists show moves, result and how it ended, Elo, place and event; covers from the EPUB metadata shown whole; the game database reads the book headings (place, event, date, termination)

## v0.98.0 — 2026-11-18

- feat: the Errors page is filled from the start — precomputed errors of the resources books (books/errors.json, built by apps/web/scripts/build-errors.ts), remembered analyses of library books and background analysis of the missing ones

## v0.97.0 — 2026-11-18

- feat: Settings links to GitHub to create a read-only token for the resources repository
- feat(shared): parse the heading lines books print before a game

## v0.96.0 — 2026-11-18

- feat: Lichess games open in the study too — the game of a puzzle, Lichess tournaments, and the game played in Play

## v0.95.0 — 2026-11-18

- feat: answers in notation (puzzle and problem solutions, traps, Play ideas) with move thumbnails and a replay board; collapsible "About this…" sections that explain patterns, traps and openings in the selected language, with Wikipedia and Lichess links

## v0.94.0 — 2026-11-18

- feat: my games show only the years and months with games, with their counts, and an "All games" list

## v0.93.0 — 2026-11-18

- feat: the demo opens without login; example books can be hidden (✕) and shown again from Settings; the library lists the books of the resources repository; the study board has the braces ⇄ paragraphs switch for the current game

## v0.92.0 — 2026-11-18

- fix: resources repository URL defaults to github.com/patchamama/chessreader-resources and accepts github.com URLs (read through the contents API: fixes "Failed to fetch"); Settings checks the URL and token

## v0.91.0 — 2026-11-18

- feat: errors page in the deployed app reads every book of the private resources repository (GitHub token in Settings) and opens its games in the reader

## v0.90.1 — 2026-11-18

- fix: start.sh updates pnpm older than 9; GitHub token passed by environment, never in argv or .git/config; engines always killed after their move

## v0.90.0 — 2026-11-18

- feat: start scripts install engines, Maia and the private resources; diagram images to FEN; changelog

## v0.89.0 — 2026-11-18

- feat: play against other engines on the server — Stockfish, Maia nets, GNU Chess (v0.89.0)

## v0.88.0 — 2026-11-18

- feat: recognition errors page — books table, games ranked by errors, open in the reader (v0.88.0)

## v0.87.0 — 2026-11-18

- feat: level test with adaptive puzzles that sets the Maia hint level (v0.87.0)

## v0.86.0 — 2026-11-18

- feat: game database of the books — book cards, search, openings, engine ranking of players, statistics (v0.86.0)

## v0.85.0 — 2026-11-18

- feat: trap trainer (classic traps public, book traps private) with spaced repetition and traps in Play (v0.85.0)

## v0.84.0 — 2026-11-18

- feat: tactical pattern trainer from the Lichess puzzle database and pattern names in move hints (v0.84.0)

## v0.83.0 — 2026-11-18

- feat: Play random colour, ideas on my turn (opening, targets, chances) and pattern names (v0.83.0)

## v0.82.0 — 2026-11-18

- feat: accounts in Settings (one Lichess token, chess.com user) and your games by year and month (v0.82.0)

## v0.81.0 — 2026-11-18

- feat: page width setting and a status bar with position, evaluation, mode and time (v0.81.0)

## v0.80.0 — 2026-11-18

- feat: full-screen board with moves, evaluation and narration controls; thumbnails on engine lines under diagrams (v0.80.0)

## v0.79.1 — 2026-11-18

- feat: switch a game's comments between braces and paragraphs; PGN and FEN downloads always available (v0.79.1)

## v0.79.0 — 2026-11-18

- feat: board place survives refresh, hover preview restores, coloured arrows; fix blank regenerate and line highlights (v0.79.0)

## v0.78.0 — 2026-11-18

- feat: games that start from a FEN in the text; recognition choice without the legacy algorithm (v0.78.0)

## v0.77.1 — 2026-11-17

- fix: engine input guards, depth cap and token scope from the security review (v0.77.1)

## v0.77.0 — 2026-11-17

- feat: Maia human-move predictions on the server and in the Play tutor (v0.77.0)

## v0.76.0 — 2026-11-17

- feat: human commentary database by position, borrowed into annotated games (v0.76.0)

## v0.75.1 — 2026-11-17

- fix: unused import broke lint and the demo build (v0.75.1)

## v0.75.0 — 2026-11-17

- fix: read dashed square pairs as plans in prose or long-notation moves (v0.75.0)

## v0.74.0 — 2026-11-17

- feat: engine evaluations under book diagrams, refresh and evaluate-all (v0.74.0)

## v0.73.0 — 2026-11-17

- feat: Stockfish versions on the server and Stockfish 18 in the browser (v0.73.0)

## v0.72.0 — 2026-11-17

- feat: book-like diagrams, move hint evaluation and regenerate comments (v0.72.0)

## v0.71.0 — 2026-11-17

- feat: Play tutor options, move status, Lichess players and clocks, Maia bots (v0.71.0)

## v0.70.0 — 2026-11-17

- feat: Lichess puzzles, cloud eval source and analysis import (v0.70.0)

## v0.69.0 — 2026-11-17

- feat: remarks on moves not played, from the engine (v0.69.0)

## v0.68.1 — 2026-11-17

- fix: promotion written without "=" ("32 b8D!", "fxg8Q+") (v0.68.1)

## v0.68.0 — 2026-11-17

- fix: a bracket the book never closes no longer swallows the game (v0.68.0)

## v0.67.0 — 2026-11-17

- feat: download the annotated game as PDF, EPUB, Markdown or HTML (v0.67.0)

## v0.66.1 — 2026-11-17

- fix(api): illegal move kept off the mainline, as the golden fixture says (v0.66.1)

## v0.66.0 — 2026-11-17

- feat: pause after each move in the narration and the MP3 (v0.66.0)

## v0.65.0 — 2026-11-17

- feat: Lichess AI opponent, chosen clock, my Lichess games, prefilled token (v0.65.0)

## v0.64.0 — 2026-11-17

- feat: annotated games laid out like a book by default; Berlin remarks fixed (v0.64.0)

## v0.63.0 — 2026-11-17

- feat: read books with bare move numbers, "…" and engine lines (v0.63.0)

## v0.62.1 — 2026-11-17

- fix: download master games from explorer.lichess.ovh/masters/pgn (v0.62.1)

## v0.62.0 — 2026-11-17

- fix: commentary audit checks the overload of either side (v0.62.0)

## v0.61.0 — 2026-11-17

- feat: key squares per opening learnt from annotated games; README (v0.61.0)

## v0.60.0 — 2026-11-17

- fix: wording found in the end-to-end run; click-to-move on the play board (v0.60.0)

## v0.59.0 — 2026-11-17

- fix: a second numbered branch inside a prose variation branches from the same point (v0.59.0)

## v0.58.0 — 2026-11-17

- feat: positional sacrifices, ideas of the better move, overloaded defenders of either side; variation intro/return in the audio track (v0.58.0)

## v0.57.0 — 2026-11-17

- fix: German notation, unclosed braces, Lichess-style accuracy, narration backend limits and cleanup (v0.57.0)

## v0.56.0 — 2026-11-17

- feat: play against the engine, a person or Lichess with a live tutor (v0.56.0)

## v0.55.0 — 2026-11-17

- feat: coach review of a played game, commentary audit, Spanish moves glued to their number (v0.55.0)

## v0.54.0 — 2026-11-17

- feat: narration announces and closes variations; autoscroll option (v0.54.0)

## v0.53.0 — 2026-11-17

- feat: annotated games laid out like a book (split lines, paragraphs) with diagrams and their evaluation (v0.53.0)

## v0.52.0 — 2026-11-17

- feat: commentary drops wrong remarks and looks ahead: castling preparation, converging attack, overload, trapped pieces, combinations, mate escapes (v0.52.0)

## v0.51.0 — 2026-11-17

- feat: Lichess personal token for the masters explorer and offline copies of read games (v0.51.0)

## v0.50.0 — 2026-11-16

- feat: Claude as a commentary model through the official SDK (v0.50.0)

## v0.49.0 — 2026-11-16

- feat: commentary patterns learnt from annotated games, board ideas, model commentary, trilingual demos (v0.49.0)

## v0.48.0 — 2026-11-16

- fix: verifier findings in the recogniser and the narration backend; position ideas (v0.48.0)

## v0.47.0 — 2026-11-16

- feat(search): recommended games by category, openings by level, ranking and Lichess links (v0.47.0)

## v0.46.0 — 2026-11-16

- feat: narration as MP3 with a timed cue track, voice providers and trilingual demos (v0.46.0)

## v0.45.0 — 2026-11-16

- feat: correction workbench to edit, check and export a game (v0.45.0)

## v0.44.0 — 2026-11-16

- feat: problem mode at the key positions of a game (v0.44.0)

## v0.43.0 — 2026-11-16

- feat: engine review of each player, key moments, automatic commentary and move hints (v0.43.0)
- test: give the upload form tests a router

## v0.42.0 — 2026-11-16

- feat: paste text or PGN into the reader; fix errors on heavily annotated PGN (v0.42.0)

## v0.41.0 — 2026-11-16

- feat: narration in sync with the board, German, language setting and recogniser fixes (v0.41.0)

## v0.40.0 — 2026-11-16

- feat: search annotated and classic games on Lichess and chess.com (v0.40.0)

## v0.39.0 — 2026-11-16

- feat: narrate a game aloud with the board lighting up what is said (v0.39.0)

## v0.38.0 — 2026-11-16

- fix: restart the board on a new game and set apart fragments after a diagram (v0.38.0)

## v0.37.0 — 2026-11-16

- feat: detect wrong moves and propose the correction the game confirms (v0.37.0)

## v0.36.0 — 2026-11-16

- feat(demo): complete annotated classic games as demo library (v0.36.0)
- fix(ci): resolve lint errors that kept the CI workflow failing

## v0.35.0 — 2026-11-16

- fix: recognise parenthesised variations of real annotated games (v0.35.0)

## v0.34.0 — 2026-11-16

- fix: paint prose moves by source position instead of SAN matching (v0.34.0)

## v0.33.0 — 2026-06-16

- fix: number-authoritative move resolver in the reader + debug panel polish (v0.33.0)

## v0.32.0 — 2026-06-16

- feat: sync viewer with algorithm + richer recognition debug panel (v0.32.0)

## v0.31.1 — 2026-06-16

- fix: treeToPgn infinite recursion (stack overflow) on real variation trees (v0.31.1)

## v0.31.0 — 2026-06-16

- feat: two-pass number-authoritative recognition (algorithm 2) + debug panel (v0.31.0)

## v0.30.0 — 2026-06-15

- feat: bracket/brace variations, move-number contiguity, recognition error panel (v0.30.0)

## v0.29.0 — 2026-06-15

- fix: newline-aware move recognition — paragraph-start moves anchor the mainline (v0.29.0)

## v0.28.0 — 2026-06-15

- feat: per-book custom render config with admin editor (v0.28.0)

## v0.27.0 — 2026-06-15

- feat: Guess the Move practice + Position Trainer spaced repetition (v0.27.0)
- docs: update README for v0.26.0 — regenerable diagrams, notes, theming, test counts

## v0.26.0 — 2026-06-15

- feat: regenerable diagram images with Stockfish eval footer + manual-save notes (v0.26.0)
- refactor: align StudyBoard with showEngineArrow setting

## v0.25.0 — 2026-06-15

- feat: invert engine arrow toggle to 'Show engine move arrow' (on by default) + settings persist merge

## v0.24.0 — 2026-06-15

- feat: drag-resizable study panel; board always fills its width (v0.24.0)

## v0.23.0 — 2026-06-15

- fix: normalize inlined SVG piece size so leipzig (and any set) fills its square
- feat: add 5 lichess piece sets — leipzig, maestro, fantasy, cardinal, staunty (v0.23.0)

## v0.22.0 — 2026-06-15

- feat: full settings panel — app theme, piece sprites, board size, sound, autoplay (v0.22.0)
- chore(infra): idempotent migrations via schema_migrations + 128M upload limits
- feat: isolated prose moves (reproducibility rule) + board-square highlight

## v0.21.0 — 2026-06-15

- feat: Stockfish progressive eval panel + engine/premove arrows (v0.21.0)
- fix: prose opening-theory backtracked move-number anchors as variation

## v0.19.1 — 2026-06-14

- fix: variation chooser appears at the fork node, not the move before it (v0.19.1)

## v0.19.0 — 2026-06-14

- feat: playable study board + fix duplicate turn indicator (v0.19.0)

## v0.18.1 — 2026-06-14

- fix: highlight only the clicked move, not the same move in other games (v0.18.1)

## v0.18.0 — 2026-06-14

- feat: prose variation underline + click-to-choose + numbered highlight (v0.18.0)

## v0.17.0 — 2026-06-14

- feat: delete book + book cover on library card (v0.17.0)

## v0.16.0 — 2026-06-14

- feat: prose analysis variations + active-move sync (v0.16.0)

## v0.15.0 — 2026-06-14

- feat: figurine move recognition + interactive study board (v0.15.0)
- feat: add Notes panel with pending-task badge in header
- feat: serve EPUB images via ZIP endpoint, rewrite relative src in reader
- feat: EPUB layout settings, scoped CSS rendering, Stockfish eval fixed horizontal in study board
- fix: study board panel fixed — h-screen layout so aside never scrolls away
- feat: original HTML always shown, SAN spans clickable, study board with Stockfish eval, chessboard grid icon
- feat: reading progress on BookCard, click notation → study board, inline EPUB images as base64
- feat: reader nav bar, TOC drawer, split study board, last-chapter persistence
- fix: start chapter index at 1 to match EPUB ingestion order
- feat: drag & drop EPUB upload + fix Content-Type for multipart requests
- fix: disable MSW on localhost — demo mode only on GitHub Pages or VITE_DEMO=true

## v0.14.0 — 2026-06-12

- test: align admin and library tests with new mock data
- feat: bump version to 0.14.0
- test: add AdminPage, ActiveUsersTable, BlockedUsersTable, ResetPasswordPage, BookEditModal component tests (RED)
- test: add adminApi, authApi, libraryApi new hook tests (RED)
- test: add AdminController, AuthController, LibraryController functional tests for new endpoints (RED)
- test: add LoggingPasswordResetNotifier tests (RED)
- test: add application handler tests for login_count, ListUsersByStatus, GetUserBooks, SetUserPassword, RequestPasswordReset, ResetPassword, UpdateBook, SetLastReadBook (RED)
- test: add DbalUserRepository, DbalBookRepository, UserMetricsReadModel, DbalPasswordResetRepository tests (RED)
- test: add User domain tests for login_count, lastReadBookId, withPasswordHash (RED)
- test: add migration 003 schema acceptance tests (RED)
- ci: build chess-shared before typecheck so web resolves its dist types

## v0.13.0 — 2026-06-10

- fix: strict SAN detection prevents Spanish prose from mangling English moves
- feat: add Stockfish version selector in settings (SF9/10 cdnjs, SF10/16 jsDelivr)
- fix: exclude invalid nodes from mainline and fix Rook notation detection
- fix: engine lines format and move text hover preview
- fix: do not convert Re1 to Ke1 in English notation
- feat: redesign engine lines display and eval bar sizing
- fix: resolve all lint errors
- fix: load stockfish via fetch+blob to avoid importScripts CORS block
- fix: use base64url encoding for demo JWT payload
- feat: add settings panel, keyboard nav, and fix CI deploy
- feat: fix stockfish eval bar and add engine lines panel
- fix: save session after login and pre-fill demo credentials
- fix: resolve MSW service worker URL from import.meta.env.BASE_URL
- fix: build chess-shared before web in CI
- fix: allow msw build scripts in pnpm via .npmrc

## v0.12.0 — 2026-06-10

- feat: add MSW demo mode and GitHub Pages deploy v0.12.0
- docs: remove emojis from README headings
- docs: add README, install.sh, install.bat, start.bat

## v0.11.0 — 2026-06-09

- feat: add app layout with styled UI and optional localhost login v0.11.0
- chore: add start.sh dev launcher and vite api proxy

## v0.10.0 — 2026-06-09

- feat: add mv3 browser extension

## v0.9.0 — 2026-06-09

- feat: add webparser url viewer

## v0.8.0 — 2026-06-09

- feat: add local diagram regeneration

## v0.7.0 — 2026-06-09

- feat: add stockfish dual evaluation (EPIC-6) v0.7.0

## v0.6.0 — 2026-06-09

- feat: add interactive chess viewer (EPIC-5) v0.6.0

## v0.5.0 — 2026-06-09

- feat: add chess move recognition and game tree

## v0.4.0 — 2026-06-09

- feat: add epub and website ingestion

## v0.3.0 — 2026-06-09

- feat: add processed-books library

## v0.2.0 — 2026-06-09

- feat: add auth and admin approval

## v0.1.0 — 2026-06-09

- feat: add monorepo scaffolding architecture
