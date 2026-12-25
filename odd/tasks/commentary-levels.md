# Commentary for every level, learned from the annotated books

Objective: the game commentator explains uncommented games well, for people under 2000 first and for FM, IM and GM too.
Branch: `feat/commentary-levels` (from `main` v0.151.0). Delivery: ask-on-risk; push, tag and release only when the user says so.
Tests: Vitest (`--minWorkers=1 --maxWorkers=N`), `node --test` for the scripts, `tsc --noEmit` in both packages.

## Specs

- S1. "analices algunas partidas comentadas, sobretodo de los libros de kasparov "Mis geniales predecesores" y el de "El ajedrez de torneo", todas las que puedas", stopping at the positions with Stockfish, "sobretodo también lo que pasa después en cada partida".
- S2. "quitar todos los comentarios de una partida e intentar comentarlas desde cero y después comparar los comentarios nuevos con los existentes".
- S3. Comment "a largo plazo o tambien enfocado en la posición actual": "las debilidades de la posición, posibilidades estratégicas, tácticas, jugadas trampas difíciles de ver".
- S4. "niveles de menos de 2000 que expliquen bien las ideas pero también [...] maestro internacional, maestro fide, gran maestro"; "debe de permitirse adaptarse el comentario a diferentes niveles"; comments "humanos y asequibles para personas normales".
- S5. "Revisa si encuentras recursos buenos en internet de bases de datos que se puedan acceder por api, finales, aperturas, comentarios de partidas".
- S6. "busques las partidas originales [...] para poder sugerir correcciones de bugs de las partidas"; a book game may "erróneamente hacer referencia a una partida diferente".
- S7. "Si necesitas una base de datos especiales como un RAG [...] se puede hacer y de nan existen recursos".
- S8. "Agrega al informe un apartado de preguntas y respuestas en que recojas las respuetas de las preguntas que te voy haciendo".
- S9. "Este informe debe de ser permanente, por ello crea un show_inform.bat y .sh que permita en cualquier momento abrirlo junto con la app."
- S10. Answer: "dime si tienes acceso a la base de datos de partidas"; "si lichess es opensource y se puede acceder a su código?"

Constraints: book text is copyrighted, so excerpts stay out of git and of any public page. The key of localhost:4000 is for that server only.

- S11 (2026-12-25) "revises los comentarios anonimizados o estandarizados de la base de datos, si se pueden mejorar, pues se hizo anteriormente con modelos no tan buenos y me gustaría que uses deepseek-v4-flash para ello o glm5.3-flash evaluando cuál lo hace mejor."
- S12 (2026-12-25) "También prueba estos dos modelos para comentador."
- S13 (2026-12-25) Improve the content of `chessreader-resources`: "te autorizo a acceder a chessreader-resources y acceder a los comentarios estandarizados y demás info que hay ahí pues me interesa que mejores cosas ahí". Local branch only (assumption: publishing waits for the user).
- S14 (2026-12-25) Last test of the standardised comments: "hacer al final un test de que las jugadas que se  comentan o encuentran en las normalizaciones aparezcan también en los comentarios originales, sino coinciden, hay que volver a generar la normalización." Assumption: the commented move itself may be named.
- S15 (2026-12-25) "tambien volver a repetir todas las que coinciden el original del resultado de la normalizacion"

## Tasks

- [x] T1 (S1) Stockfish analysis of the Kasparov and Bronstein games; what the authors comment and when. Inline. Evidence: 682 games; momentPicker weights.
- [x] T2 (S2) Blind exercise: strip, comment, compare with the author; before and after. Inline. Evidence: 30/38 and 18/38 remarks agree at least partly with the author (judges gemma4, qwen3.6); 9 remarks before, 107 now.
- [x] T3 (S3, S4) Commentator: audience levels, long-term facts, hard-to-see moves. Inline. Evidence: adb6d9e and the later fix(commentary) commits.
- [x] T4 (S7) RAG: measure it, keep it only if it helps. Inline. Evidence: measured, not kept: 27 and 16 of 38 against 30 and 18 without it; false claims 16% against 12%.
- [x] T5 (S5, S10) External resources, checked against the live services. Inline. Evidence: report, section Recursos; services answered 2026-12-25.
- [x] T6 (S6) Original games against book games; suggested corrections. Inline. Evidence: 48e7db9; 24 sure and 92 to check, none applied.
- [x] T7 (S8, S9, S10) Permanent report with questions and answers, `show_inform.sh` / `.bat`. Inline. Evidence: docs/inform, show_inform.sh tested; show_inform.bat written but not run (no Windows here).
- [x] T8 (S11) Standardised comments: compare models, redo them in a copy of the database. Inline. Evidence: 21,086 texts, 1,523 dropped, 109 without a text (64 refused, 45 empty answers); 40 read by eye.
- [x] T9 (S12) The same models as commentator, in the blind exercise. Inline. Evidence: glm5.3-flash 31/34 and 20/34, deepseek-v4-flash 30/38 and 18/38, 12% false claims both.
- [x] T10 (S13) Resources repository, local branch `feat/rebuilt-comments` (6bff4af, 306df08). Inline. Evidence: originals identical, validate --deep 0 errors, 1 warning (53 MB epub, already there). Pushed to its `main` on 2026-12-25 with the user's word.
- [x] T11 (S14, S15) `check-standardised.mjs`, stricter move check while writing, `--again-same`. Inline. Evidence: aa80eb0 and the next fix; 21,086 texts checked, 0 with a move outside the original; 7,913 asked again, 2,266 still equal (median 16 words).

## Log

- L1 (2026-12-25), the user's request, verbatim:

> me gustaría que analices algunas partidas comentadas, sobretodo de los libros de kasparov "Mis geniales predecesores" y el de "El ajedrez de torneo", todas las que puedas y mejores el aprendizaje del comentador de partidas deteniendote y analizando las posiciones con stockfish, sobretodo también lo que pasa después en cada partida haciendo como un match o alineación o lo que pudiera pasar, y como comentar mejor las partidas haciendo análisis a largo plazo o tambien enfocado en la posición actual de cada posicion del tablero, viendo las debilidades de la posición, posibilidades estratégicas, tácticas, jugadas trampas difíciles de ver? dime si tienes acceso a la base de datos de partidas que tienen todas las partidas comentadas de los libros y además de lichess pues en esta base de datos se puede obtener buenos análisis, ideas de los comentarios. Y me interesa mucho sobretodo que se comente para niveles de menos de 2000 que expliquen bien las ideas pero también que se pueda brindar análisis para diferentes niveles como para maestro internacional, maestro fide, gran maestro, con la ayuda del motor stockfish y la base de datos. Revisa si encuentras recursos buenos en internet de bases de datos que se puedan acceder por api, finales, aperturas, comentarios de partidas, tambien en la parte de errores de las partidas de los libros, me gustaría que busques las partidas originales, que no deben de diferir mucho de la de los libros sino pudiera erróneamente hacer referencia a una partida diferente, para poder sugerir correcciones de bugs de las partidas, esta app sobretodo está destinada al aprendizaje del ajedrez y mejoramiento del nivel, también a practicar, el entrenimiento repasando partidas comentadas, por eso me es muy importante que sea capaz de comentar partidas no comentadas y para ello para el aprendizaje se puede hacer el ejercicio con las partidas de los libros de kasparov de quitar todos los comentarios de una partida e intentar comentarlas desde cero y después comparar los comentarios nuevos con los existentes, con la tecnología de hoy y la ayuda de stockfish debe de mejorarse mucho los comentarios y hacerlos también humanos y asequibles para personas normales a diferentes niveles por lo que debe de permitirse adaptarse el comentario a diferentes niveles. Si necesitas una base de datos especiales como un RAG que pueda ayudar con esto, se puede hacer  y de nan existen recursos que pueden ayudar rápidamente con la indexación. Agrega al informe un apartado de preguntas y respuestas en que recojas las respuetas de las preguntas que te voy haciendo aquí para después poder repasarlas cuando quiera. Este informe debe de ser permanente, por ello crea un show_inform.bat y .sh que permita en cualquier momento abrirlo junto con la app. Me puedes decir también si lichess es opensource y se puede acceder a su código?
- L2 2026-12-25 user (verbatim): "me gustaría que revises los comentarios anonimizados o estandarizados de la base de datos, si se pueden mejorar, pues se hizo anteriormente con modelos no tan buenos y me gustaría que uses deepseek-v4-flash para ello o glm5.3-flash evaluando cuál lo hace mejor. También prueba estos dos modelos para comentador."
- 2026-12-25: glm5.3-flash answers 403 on localhost:4000 (not enabled for this key, not in /models). The standardised rows are not in the local comments.sqlite (comment_translations is empty); they live in the private repository chessreader-resources, which needs the user's word to be read.
- L3 2026-12-25 user (verbatim): "he habilitado glm5.3-flash"
- L4 2026-12-25 user (verbatim): "te autorizo a acceder a chessreader-resources y acceder a los comentarios estandarizados y demás info que hay ahí pues me interesa que mejores cosas ahí"
- 2026-12-25: blind duel over 58 rewrites, only verdicts equal in both orders: deepseek 22, glm 5 (judge gemma4); deepseek 21, glm 12 (judge minimax-h3). deepseek-v4-flash chosen for the full run.
- 2026-12-25: the full run started in `chess-ebook-webparser-worktrees/standardise` on a copy (`run.sh` goes on where it stopped). A trial of 24 found a rewrite that changed sides; such rewrites are now refused.
- 2026-12-25: checks after the last commentary changes: web 1053 + 1111 passed, chess-shared scripts 262 passed, tsc clean, eslint 0 errors, build ok.
- L5 2026-12-25 user (verbatim): "dame la url aquí para abrirla en otro ordenador de la misma red en que pueda ver en una barra de progreso lo que está sucediendo, ver el reporte, poder elegir que agente se pone visual en el visor,..." and "también informa lo que está haciendo cada agente, los agentes o tareas abiertas."
- 2026-12-25: live viewer in `chess-ebook-webparser-worktrees/standardise/visor` (`start.sh`), outside the repository; read-only, under a secret path.
- L6 2026-12-25 user (verbatim): "hacer al final un test de que las jugadas que se  comentan o encuentran en las normalizaciones aparezcan también en los comentarios originales, sino coinciden, hay que volver a generar la normalización." and "tambien volver a repetir todas las que coinciden el original del resultado de la normalizacion"
- 2026-12-25: the model server stopped at 15:13 and 20,027 comments failed; none written was lost, the script now waits and the run was resumed.
- 2026-12-25: first look at 13,544 texts: no invented square, 23 with another piece or number (the old check did not compare pieces). 5,651 of 13,602 equal to the original. Trial of the second look: 12 of 13 rewritten, 1 kept. `finish.sh` runs both after the first pass.
- 2026-12-25: rebuilding failed when two games share a comment on the same position; fixed with a test. Next: the user decides pushing the resources branch, v0.152.0 and the 24 sure errata.
- L7 2026-12-25 user (verbatim): "Si hazlo", to pushing the new database to `chessreader-resources`. Pushed 306df08 to main (fast-forward); a fresh clone validates with 0 errors.
