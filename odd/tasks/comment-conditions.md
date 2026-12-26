# Comments that know when they apply, and a commentator that looks ahead

Objective: a borrowed comment is shown only where it is true (any game with the position, or only when certain moves were or will be played), and the generated commentary is measured and improved with the annotated games and Stockfish.
Branch: `feat/comment-conditions` (from `feat/commentary-levels`, v0.152.0, not released). Delivery: ask-on-risk; push, tag, release and the resources repository only when the user says so.
Tests: Vitest, `tsc --noEmit` in both packages, PHPUnit in `apps/api`.

## Specs

- S1. "chequear poner condiciones a algunos comentarios": tell apart comments that "se aplican a configuraciones de partidas o fen independiente mente de lo que suceda después y esas se pueden aplicar en cualquer juego con ese fen" from those that "dependen de jugadas o líneas de juegos que se siguen en el futuro y se deben de aplicar solo en esas circunstancias".
- S2. "poner algunas referencias de jugadas que pasan después conceptualmente y que se comentan en un comentario para que se pueda aplicar ese comentario a esa configuración de jugada".
- S3. Check against the source game "si después sucede lo que se comenta en la partida".
- S4. "testea y optimiza mejor la generación de comentarios de partidas basándote en los comentarios existentes y también en la evaluación de stockfish analizando las posibles jugadas en el futuro".
- S5. "entrenándote con los ejemplos de partidas comentadas tomándolas como referencias": measured on games not used for the tuning.
- S6. "Revisa e de nuevo los comentarios de las partidas".

Assumption: a comment that judges the last move also needs that move, since a position can be reached by another one.
Constraints: book text is copyrighted: no excerpts in git or public pages. The key of localhost:4000 is for that server only. At most 9 requests at once.

## Tasks

- [x] T1 (S1, S3, S6) Measure: how many comments depend on the last move or on what follows; a hand-labelled sample. Inline.
- [x] T2 (S1, S2, S3) Script that writes the conditions, checked against the source game; choose the model on the sample. Inline.
- [x] T3 (S1, S2) Database, API and static files carry the conditions; the app applies them. Inline. Risk: item 3 (format others read, only an optional field).
- [x] T4 (S4, S5) Generation: baseline on held-out games, foresight facts from Stockfish and the real continuation, lessons from the annotated games, second measure. Inline.
- [x] T5 (S1) Run over the whole database in a copy, check, rebuild on a local branch of the resources repository. Inline.
- [x] T6 Report, docs, version, final checks. Inline.

## Log

- L1 (2026-12-25), the user's request, verbatim:

> Revisa e de nuevo los comentarios de las partidas y testea y optimiza mejor la generación de comentarios de partidas basándote en los comentarios existentes y también en la evaluación de stockfish analizando las posibles jugadas en el futuro y entrenándote con los ejemplos de partidas comentadas tomándolas como referencias pero teniendo en cuenta si después sucede lo que se comenta en la partida y quizás se pueden poner algunas referencias de jugadas que pasan después conceptualmente y que se comentan en un comentario para que se pueda aplicar ese comentario a esa configuración de jugada, hay otros comentarios más generales que se aplican a configuraciones de partidas o fen independiente mente de lo que suceda después y esas se pueden aplicar en cualquer juego con ese fen pero otros fen dependen de jugadas o líneas de juegos que se siguen en el futuro y se deben de aplicar solo en esas circunstancias por lo que hay que chequear poner condiciones a algunos comentarios en dependencia de esto. Revisa y entrena bien esto

- L2 (2026-12-25) Measure on 90 comments labelled by hand (hit / extra / missed). Five comments per request with deepseek-v4-flash: last move 68/5/1, earlier moves 6/1/2, in an eighth of the time of one by one. What follows is missed by that question (5/0/7), so it has its own: one that proposes passages (12/15/0) and a check of each passage against the real continuation (9/2/0). The prompt of the check was adjusted on this same sample, so its figure is optimistic; 90 other comments were read by eye and looked right, without a count. A first measure was void: the server was failing and over a third of the answers were missing.
- L3 Rule: `last`, `before` (3 moves), `next` (moves really played, by piece and square, within 24 plies), `own` (the fate of its own game, no move stands for it: never shown elsewhere). A condition that fails in the comment's own game stops the comment. 1,887 comments stand on lines their game's PGN lacks: only `last` or nothing can be known of them.
- L4 No migration: `applies` is an optional column, as `actions` is. Shown: borrowed remarks and play need a certain yes; the analysis board leaves out what does not hold and writes the condition of what may still come.
- L5 (2026-12-25) Generation, tuned on 12 games; blind pairs against the version of 0.152.0, both orders, two judges (gemma4 / qwen3.6), share won by the new one. Facts of what surrounds the move plus lessons from the annotated games: 52 % / 65 %. More rules in the prompt: 47 % / 57 %, against the round before a tie. Two drafts and an editor who holds them against the facts: 56 % / 69 %; on the moves the author also comments 46 % / 62 %, so the judges do not agree there. Cost of the editor: 798 requests against 300 for 12 games, about three times as long, and 206 remarks against 221.
- L6 PENDING for T4: the measure on the 16 held-out games (positions 12-28 of the list; their baseline is already written) has not been made, so the gain is only known on the games used for tuning. Decide then whether the editor is worth its cost or becomes an option.
- L7 PENDING for T5: `conditions/run.sqlite` (outside the repository) is being filled; it can be stopped and run again. Then `--check`, rebuild on the local branch of the resources repository, validate, and ask before pushing. T6 has not been started: report, CHANGELOG, version 0.153.0.
- L8 (2026-12-26) T4 measured on the 16 held-out games, same judges (gemma4 / qwen3.6), share won by the first. Facts and lessons without the editor against 0.152.0: 51 % / 63 %, and on the moves the author also comments 59 % / 63 %. With the editor against 0.152.0: 58 % / 69 %, author's moves 61 % / 64 %. With the editor against without it: 45 % / 60 %, author's moves 46 % / 62 %: the judges contradict each other. Requests: 1,091 with it, 395 without. Decision: the editor is removed (it stays in b9a4a5e). The gain that is kept is modest: one judge sees almost none over all remarks. L6 is closed.
- L9 (2026-12-26) T5, the pass is complete: 21,194 comments read, 0 conditions fail in their own game (`--check`). True of the position alone 3,584; last move 17,420; earlier moves 2,943; what follows 1,501; own game only 517 (a comment may have several). 1,524 have no condition: 943, refused three times because its condition fails in its own game, and 1,523 not counted by the pass, presumably the hidden ones (to confirm). Web suite: 2,176 passed (4 workers, 20 s per test).
- L10 PENDING for T5: read a sample of `conditions/run.sqlite`; rebuild on the local branch `feat/comment-conditions` of the resources repository keeping translations and conditions; `scripts/validate.py`; commit there; ask before pushing. PENDING for T6: look at the report in a browser (sections and tables of 0.153.0 are written, not seen), update the artifact. The release of 0.153.0 waits for the user.
- L11 (2026-12-26) The 1,523 without conditions are the comments with an empty standard text; the app does not show them. 943, refused three times, was set by hand to its own game only. Sample read: 40 comments marked true of the position alone, two or three doubtful (a "Draw." left in the text, a plan the player chose). Rebuilt database: 22,718 comments, 17,611 with conditions, 0 fail in their own game, nothing but `when` differs from the published one; validate.py 0 errors. Local commit fc57a73 of the resources repository, not pushed. Report seen at 1280 and 390 px. The artifact of the report belongs to another account and could not be updated.
- L12 Waiting for the user: push of the resources database, release of 0.153.0.
