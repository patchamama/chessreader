# play-tutor-board
Objective: turn the Play page's tutor into a visual, Socratic help board. Branch `feat/play-tutor-board` (from main v0.148.0); delivery: ask-on-risk.
Test runner: `npx vitest run` in `apps/web`; types `npx tsc --noEmit`. Prototype: https://claude.ai/artifact/KpgMBEoDTWFzvhrHAVMRbj

## Specs
- S1 Layers on the board: "información de amenazas de mejor forma quizás más visual". Dangers (my pieces attacked, pinned, mate threats), Attack, Traps, Plan; one or several at once, remembered.
- S2 Candidate cards: "que mostrar las opciones [...] más como se muestran los comentarios"; kinds trap, classic, active, solid, with idea, risk, evaluation and replayable line; "mantenga la idea de explotar opciones de celadas si se selecciona": choosing a trap follows it move by move.
- S3 Socratic coach: a question answered by touching the board; aids question, zone, arrow, move, "que se pueda seleccionar activar entre las 4 o las 4 en el tablero". Cards stay hidden until answered or asked for.
- S4 A move that is a blunder is held once, with the reply it allows; the player may go on.
- S5 "si se menciona alguna jugada o captura, que encima de esta si pongo el mouse que muestre la miniatura con la jugada en sí, igual con la secuencia de jugadas que se han hecho".
- S6 "si dice: f7 sigue con un solo densor: el rey, que muestre en el tablero lo que dice": hovering a comment line or a square draws it.
- S7 History: "opción de que aparezca en una sola línea o [...] cada numero de jugada una línea"; remembered.
- S8 "en lichess [...] deseo mantenerlo también": every aid works in the Lichess modes. Two people at one board (human mode): no coach, as the ideas today.
- S9 At the end of the game: the player's (up to) 3 key moments.
- S10 en/es/de texts; existing options and tests of the page keep working.
- S11 (2026-12-25) "si hay un plan que lleva varios pasos, poner si es posible con número el orden de las jugadas y flechas": the plan layer and the open line of a card.

## Tasks
- [x] T1 S1 S3 pure position logic (layers, question) — inline
- [x] T2 S2 candidates from engine lines, traps and openings — inline
- [x] T3 S5 S6 hoverable tutor text and game history (S7) — inline
- [x] T4 S1–S4 S8–S10 page integration, version, tag — inline
- [x] T5 S11 numbered steps — inline

## Log
- L1 2026-12-25 "sí, hazlo" (to: commit, tag, push and deploy the skin, and go on with the new Play screen in the app).
- L2 2026-12-25 RED seen for every task (missing modules; 10 of 11 page tests; the pattern line). GREEN: web suite 334 files, 2122 tests; tsc and eslint clean.
- L3 2026-12-25 Browser check with the real engine: a six-move game, question answered on the board, held blunder, trap followed, thumbnails, key moments, 390 px width. The header menu overflows at 390 px on every page: it was so before and is out of scope.
- L4 2026-12-25 `opportunities` is slow (about 0.1-0.3 s): cached by position for the coach, and the page no longer repeats it on every render.
- L5 2026-12-25 "en el tutor si hay un plan que lleva varios pasos, poner si es posible con número el orden de las jugadas y flechas." Then: "si, has commit + push origin main". RED: 6 failing tests; delivered as v0.150.0.
Risk: item 4 (async engine answers per position; late ones are dropped and covered by tests).
