# Full audit: books, reader, commentary, voice, Lichess
Objective: audit the app with real books and models; fix evident bugs, show the rest as proposals in a report app.
Branch `audit/books-comments-lichess`; delivery ask-on-risk; tests `pnpm vitest run` in each package.

## Specs
- S1 "pruebes varios libros y testees por qué salen errores en jugadas, si son errores de los libros o errores del parse" / "prueba varios libros de inicio a fin".
- S2 "partes de partidas del libro que se marca el fin del reconocimiento del libro antes de tiempo y el libro termina de comentarse después".
- S3 "usa playwright para ver cosas que se pueden mejorar en el visor o renderizado de los libros".
- S4 "analiza la parte de comentar partidas y revisa bien que se puede mejorar para hacerlo lo más como un humano posible y sobretodo instructivo para aprender".
- S5 "usa para generar los comentarios con audios los modelos que están en localhost:4000/v1 [...] sobretodo el de tts que permite generar audios y ser usado en el play".
- S6 "usa modelos de análisis de los ahí mostrado (prueba varios) para comentar y testea cómo mejorar los comentarios [...] junto con las evaluaciones de stockfish y los aprendizajes".
- S7 "prueba juegos comentados que aparecen de la base de datos de lichess y las funcionalidades relacionadas con lichess".
- S8 "hagas un refactoring si ves errores y cosas que no se han implementado bien".
- S9 "lo muy evidente que sea un bug corríjelo y lo otro dejalo como pendiente para revisarlo juntos mostrando los problemas".
- S10 "crear una app que muestre en el resumen de todo lo encontrado, lo corregido que muestre el problema de lo que había antes y lo corregido y como se ve después, también en las propuestas que se muestre en el informe como se verían las mejorías".

Constraints: the API key is never written to a file or shown; books are the user's own files, never committed, only short excerpts in the report.

## Tasks
- T1 (S1) inline: `scripts/audit-books.ts`, whole-book baseline and error classes.
- T2 (S2, S9) inline: game cut early.
- T3 (S1, S9) inline: other evident parser errors.
- T4 (S3, S9) inline: reader with playwright.
- T5 (S4, S6) inline: commentary models with Stockfish facts.
- T6 (S5) inline: voice of the local TTS in Play.
- T7 (S7) inline: Lichess functions.
- T8 (S8) inline: refactoring found necessary.
- T9 (S10) inline: report app.

## Log
- L1 (2026-12-25, verbatim): "me gustaría que revises todo el proyecto y hagas un refactoring si ves errores y cosas que no se han implementado bien, también deseo que pruebes varios libros y testees por qué salen errores en jugadas, si son errores de los libros o errores del parse, también usa playwright para ver cosas que se pueden mejorar en el visor o renderizado de los libros, analiza la parte de comentar partidas y revisa bien que se puede mejorar para hacerlo lo más como un humano posible y sobretodo instructivo para aprender, prueba varios libros de inicio a fin detectando posibles errores y al final lo muy evidente que sea un bug corríjelo y lo otro dejalo como pendiente para revisarlo juntos mostrando los problemas, pero para ello crear una app que muestre en el resumen de todo lo encontrado, lo corregido que muestre el problema de lo que había antes y lo corregido y como se ve después, también en las propuestas que se muestre en el informe como se verían las mejorías, hay problemas tambien con partes de partidas del libro que se marca el fin del reconocimiento del libro antes de tiempo y el libro termina de comentarse después. También usa para generar los comentarios con audios los modelos que están en localhost:4000/v1 con la api-key [redacted] y accede a los modelos que hay ahí sobretodo el de tts que permite generar audios y ser usado en el play, también usa modelos de análisis de los ahí mostrado (prueba varios) para comentar y testea cómo mejorar los comentarios con lo implementado en relación al uso de los modelos junto con las evaluaciones de stockfish y los aprendizajes, esta parte es muy importante en la app. También prueba juegos comentados que aparecen de la base de datos de lichess y las funcionalidades relacionadas con lichess."
- Baseline (v0.150.0, 18 books, 3257 games): "Mis 60 memorables" 0 games in 638 chapters; hundreds of games followed by moves no game owns. Root causes of S2: (a) a "1 e4" named in prose starts a new game; (b) after a diagram, the next move is set apart when the number-only reading had stalled.
- 2026-12-25 user, verbatim: "agrega también varias propuestas de visualización moderna de libros" (report, S9/S10).
- 2026-12-25 (user): "abre un visor y vete mostrando en la web lo que vas viendo en vivo como una tv". Done with a local page (scratch, port 5210), not part of the app.
- Reader: small screens, page shift, White-POV evaluations, engine line clicks, server-unreachable message. Recogniser: scanned rank digits (Reí, CxdS).
- Final audit, 17 books: main line plies 134,284 -> 140,339; nodes 338,241 -> 370,960; errors 5,978 -> 5,035; moves without a board 131,198 -> 98,405; games cut short 548 -> 326.
- Report: https://claude.ai/artifact/92FpPsDrZEaPpkgYi3iYNQ (private). T1-T9 done; proposals wait for the user's decisions. Push, tag and release of v0.151.0 wait for the user's OK.
- 2026-12-25 (user): "en el play de gh de la app deployada no veo los nuevos cambios aunque aparece la version v0.150.0". The deploy was right; the coach only showed during a game with the ideas on. It now shows before the game too.
