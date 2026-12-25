import type { Lang } from '@chess-ebook/chess-shared'
import type { CandidateKind } from './candidates'
import type { LayerId } from './coachPosition'

type QuestionKind = 'mate' | 'mateThreat' | 'hanging' | 'pin' | 'win' | 'check' | 'move'
interface Texts {
  piece: (type: string, square: string) => string
  inCheck: (king: string) => string
  mateThreat: (piece: string, to: string) => string
  hanging: (piece: string, by: string) => string
  pinned: (piece: string, by: string, behind: string) => string
  forkThreat: (piece: string, to: string) => string
  weak: (piece: string, king: string, square: string) => string
  trapMine: (san: string, trap: string) => string
  trapAgainst: (san: string, trap: string) => string
  plan: Record<'castle' | 'develop' | 'file', (piece: string, to: string) => string>
  ask: Record<QuestionKind, { text: string; hint: string; wrong: string }>
  goodPiece: string
  layers: Record<LayerId, string>
  kinds: Record<CandidateKind, string>
  idea: { opening: (name: string) => string; trap: (name: string) => string; castle: string; active: string; solid: string }
  risk: { best: string; close: string; cost: (pawns: string) => string; trap: (pawns: string) => string }
  ui: {
    invite: string; inviteStart: string; off: string; turnOn: string
    coach: string; yourTurn: string; waiting: string; thinking: string; aids: string; aid: Record<'question' | 'zone' | 'arrow' | 'move', string>; all: string
    layersLabel: string; ifAllowed: string; cards: string; hidden: string; show: string; play: (san: string) => string; follow: string; line: string; hideLine: string; theMove: string
    brakeTitle: string; brakeText: (san: string, reply: string) => string; brakeBack: string; brakeGo: string; brakeOption: string
    trapOn: (name: string) => string; trapOff: (name: string) => string; trapDone: (name: string) => string
    history: string; inline: string; rows: string; review: string; better: string; more: string
  }
}

const names = (map: Record<string, string>, on: string) => (type: string, square: string) => `${map[type]} ${on} ${square}`
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** "el alfil de g4" → "tu alfil de g4". */
const tu = (s: string) => s.replace(/^(el|la) /, 'tu ')
/** "der Läufer auf g4" → "dein Läufer auf g4". */
const dein = (s: string) => s.replace(/^der /, 'dein ').replace(/^die /, 'deine ')

/** Everything the coach says, in the languages of the app. */
export const COACH_TEXT: Record<Lang, Texts> = {
  en: {
    piece: names({ p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }, 'on'),
    inCheck: (k) => `You are in check: look at your ${k}.`,
    mateThreat: (p, to) => `The opponent threatens mate: the ${p} goes to ${to}.`,
    hanging: (p, by) => `Your ${p} is in danger: the ${by} can take it.`,
    pinned: (p, by, b) => `Your ${p} is pinned by the ${by}: behind it stands your ${b}.`,
    forkThreat: (p, to) => `Double attack in the air: the ${p} can go to ${to}.`,
    weak: (p, k) => `The ${p} has a single defender: the ${k}.`,
    trapMine: (m, n) => `${m} keeps a trap on the board: ${n}.`,
    trapAgainst: (m, n) => `Careful: ${m} follows a trap of the opponent, ${n}.`,
    plan: {
      castle: () => 'Castle: the king to safety and the rook into play.',
      develop: (p, to) => `Bring out the ${p}: ${to} is a good square.`,
      file: (p, to) => `Take the open file: the ${p} to ${to}.`,
    },
    ask: {
      mate: { text: 'You have mate in one. Which piece gives it?', hint: 'Look for the checks first.', wrong: 'Not that one. Which checks do you have, and where can the king go?' },
      mateThreat: { text: 'The opponent threatens mate. On which square?', hint: 'Imagine it were their move.', wrong: 'Not there. Look at the squares around your king.' },
      hanging: { text: 'One of your pieces is in danger. Which one?', hint: 'Follow the lines of the last piece that moved.', wrong: 'That one is safe. Look at what each enemy piece attacks.' },
      pin: { text: 'One of your pieces cannot move freely. Which one?', hint: 'Look for a bishop, a rook or a queen aiming through it.', wrong: 'That one can move. Follow the long lines of the enemy pieces to the end.' },
      win: { text: 'You can win material. Which enemy piece is badly defended?', hint: 'Count attackers and defenders.', wrong: 'That one holds. Look for a piece you attack and nobody defends.' },
      check: { text: 'You are in check. Which piece answers it best?', hint: 'Capture, block or step aside.', wrong: 'There is something better. Capture, block or step aside?' },
      move: { text: 'Which piece would you move here?', hint: 'Which piece of yours does the least?', wrong: 'It can be played, but another piece needs it more.' },
    },
    goodPiece: 'Good choice. Now find its best square.',
    layers: { danger: 'Dangers', attack: 'Attack', trap: 'Traps', plan: 'Plan' },
    kinds: { trap: 'Trap', classic: 'Classic', active: 'Active', solid: 'Solid' },
    idea: { opening: (n) => `Leads to a known opening: ${n}.`, trap: (n) => `Sets up ${n}.`, castle: 'The king to safety and the rook into play.', active: 'Takes the initiative.', solid: 'Improves the position without weakening it.' },
    risk: { best: 'Risk: none. The best move for the engine.', close: 'Risk: low. Almost as good as the best move.', cost: (p) => `Risk: gives up ${p} pawns against the best move.`, trap: (p) => `Risk: if the opponent answers well, you give up ${p} pawns.` },
    ui: {
      invite: 'A coach that asks you before it tells you. During the game it shows dangers, attacks, traps and a plan on the board, and holds your blunders.', inviteStart: 'Play with the coach', off: 'The coach is off in this game.', turnOn: 'Turn the coach on',
      coach: 'Coach', yourTurn: 'Your turn', waiting: 'The opponent is thinking. What would you play in their place?', thinking: 'Looking for moves worth considering…',
      aids: 'Help on the board: one, several or all four', aid: { question: 'Question', zone: 'Area', arrow: 'Arrow', move: 'Move' }, all: 'All 4',
      layersLabel: 'Board layers', ifAllowed: 'if the opponent allows it', cards: 'Moves to consider', hidden: 'They appear when you answer, so that you think first.', show: 'Show them now', play: (m) => `Play ${m}`, follow: 'Follow this plan', line: 'See the line', hideLine: 'Hide the line', theMove: 'The move:',
      brakeTitle: 'Wait. Did you see what this move allows?', brakeText: (m, r) => `After ${m} the opponent has ${r}, and you lose a lot.`, brakeBack: 'Take it back', brakeGo: 'Play it anyway', brakeOption: 'Warn me before a blunder',
      trapOn: (n) => `Following the trap: ${n}`, trapOff: (n) => `The game left the trap ${n}. New plan, no regrets.`, trapDone: (n) => `Trap complete: ${n}`,
      history: 'Moves', inline: 'In line', rows: 'By move', review: 'Your key moments', better: 'Better was', more: 'More about the position',
    },
  },
  es: {
    piece: names({ p: 'el peón', n: 'el caballo', b: 'el alfil', r: 'la torre', q: 'la dama', k: 'el rey' }, 'de'),
    inCheck: (k) => `Estás en jaque: mira ${tu(k)}.`,
    mateThreat: (p, to) => `El rival amenaza mate: ${p} va a ${to}.`,
    hanging: (p, by) => `${cap(tu(p))} está en peligro ante ${by}.`,
    pinned: (p, by, b) => `${cap(by)} clava ${tu(p)}: detrás está ${b}.`,
    forkThreat: (p, to) => `Posible ataque doble del rival: ${p} a ${to}.`,
    weak: (p, k) => `${cap(p)} tiene un solo defensor: ${k}.`,
    trapMine: (m, n) => `${m} mantiene una celada en el tablero: ${n}.`,
    trapAgainst: (m, n) => `Cuidado: ${m} sigue una celada del rival, ${n}.`,
    plan: {
      castle: () => 'Enrocar: el rey a salvo y la torre en juego.',
      develop: (p, to) => `Desarrollar ${p}: ${to} es una buena casilla.`,
      file: (p, to) => `Ocupar la columna abierta: ${p} a ${to}.`,
    },
    ask: {
      mate: { text: 'Tienes mate en una. ¿Qué pieza lo da?', hint: 'Busca primero los jaques.', wrong: 'Esa no. ¿Qué jaques tienes y adónde puede ir el rey?' },
      mateThreat: { text: 'El rival amenaza mate. ¿En qué casilla?', hint: 'Imagina que le toca jugar.', wrong: 'Ahí no. Mira las casillas alrededor de tu rey.' },
      hanging: { text: 'Una de tus piezas está en peligro. ¿Cuál?', hint: 'Sigue las líneas de la última pieza que se movió.', wrong: 'Esa está segura. Mira qué ataca cada pieza rival.' },
      pin: { text: 'Una de tus piezas no puede moverse con tranquilidad. ¿Cuál?', hint: 'Busca un alfil, una torre o una dama que apunte a través de ella.', wrong: 'Esa se mueve sin problema. Sigue hasta el final las líneas largas del rival.' },
      win: { text: 'Puedes ganar material. ¿Qué pieza rival está mal defendida?', hint: 'Cuenta atacantes y defensores.', wrong: 'Esa aguanta. Busca una pieza que ataques y nadie defienda.' },
      check: { text: 'Estás en jaque. ¿Qué pieza responde mejor?', hint: 'Capturar, tapar o apartarse.', wrong: 'Hay algo mejor. ¿Capturar, tapar o apartarse?' },
      move: { text: '¿Qué pieza moverías aquí?', hint: '¿Cuál de tus piezas trabaja menos?', wrong: 'Se puede jugar, pero otra pieza lo necesita más.' },
    },
    goodPiece: 'Buena elección. Ahora busca su mejor casilla.',
    layers: { danger: 'Peligros', attack: 'Ataque', trap: 'Celadas', plan: 'Plan' },
    kinds: { trap: 'Celada', classic: 'Clásica', active: 'Activa', solid: 'Sólida' },
    idea: { opening: (n) => `Entra en una apertura conocida: ${n}.`, trap: (n) => `Prepara ${n}.`, castle: 'El rey a salvo y la torre en juego.', active: 'Toma la iniciativa.', solid: 'Mejora la posición sin debilitarla.' },
    risk: { best: 'Riesgo: ninguno. La mejor según el motor.', close: 'Riesgo: bajo. Casi tan buena como la mejor.', cost: (p) => `Riesgo: cede ${p} peones frente a la mejor.`, trap: (p) => `Riesgo: si el rival responde bien, cedes ${p} peones.` },
    ui: {
      invite: 'Un entrenador que pregunta antes de decirte la jugada. Durante la partida muestra peligros, ataques, celadas y un plan en el tablero, y te frena antes de un error grave.', inviteStart: 'Jugar con el entrenador', off: 'El entrenador está apagado en esta partida.', turnOn: 'Encender el entrenador',
      coach: 'Entrenador', yourTurn: 'Tu turno', waiting: 'El rival está pensando. ¿Qué jugarías en su lugar?', thinking: 'Buscando jugadas para considerar…',
      aids: 'Ayudas en el tablero: activa una, varias o las cuatro', aid: { question: 'Pregunta', zone: 'Zona', arrow: 'Flecha', move: 'Jugada' }, all: 'Las 4',
      layersLabel: 'Capas del tablero', ifAllowed: 'si el rival lo permite', cards: 'Jugadas para considerar', hidden: 'Aparecen cuando respondas. Así primero piensas tú.', show: 'Mostrarlas ya', play: (m) => `Jugar ${m}`, follow: 'Seguir este plan', line: 'Ver línea', hideLine: 'Ocultar línea', theMove: 'La jugada:',
      brakeTitle: 'Espera. ¿Viste qué deja esta jugada?', brakeText: (m, r) => `Tras ${m} el rival tiene ${r} y pierdes mucho.`, brakeBack: 'Rehacer la jugada', brakeGo: 'Jugarla igual', brakeOption: 'Avisarme antes de un error grave',
      trapOn: (n) => `Siguiendo la celada: ${n}`, trapOff: (n) => `La partida salió de la celada ${n}. Cambia de plan sin apego.`, trapDone: (n) => `Celada completa: ${n}`,
      history: 'Jugadas', inline: 'En línea', rows: 'Por jugada', review: 'Tus momentos clave', better: 'Mejor era', more: 'Más sobre la posición',
    },
  },
  de: {
    piece: names({ p: 'der Bauer', n: 'der Springer', b: 'der Läufer', r: 'der Turm', q: 'die Dame', k: 'der König' }, 'auf'),
    inCheck: (k) => `Du stehst im Schach: ${dein(k)} ist angegriffen.`,
    mateThreat: (p, to) => `Der Gegner droht matt: ${p} zieht nach ${to}.`,
    hanging: (p, by) => `${cap(dein(p))} ist in Gefahr: ${by} kann schlagen.`,
    pinned: (p, by, b) => `${cap(dein(p))} ist gefesselt: ${by} greift an, und dahinter steht ${b}.`,
    forkThreat: (p, to) => `Möglicher Doppelangriff des Gegners: ${p} nach ${to}.`,
    weak: (_p, k, s) => `Schwacher Punkt: nur ${k} deckt ${s}.`,
    trapMine: (m, n) => `${m} hält eine Falle auf dem Brett: ${n}.`,
    trapAgainst: (m, n) => `Vorsicht: ${m} folgt einer Falle des Gegners, ${n}.`,
    plan: {
      castle: () => 'Rochieren: der König in Sicherheit, der Turm im Spiel.',
      develop: (p, to) => `Entwickeln: ${p} nach ${to}.`,
      file: (p, to) => `Die offene Linie besetzen: ${p} nach ${to}.`,
    },
    ask: {
      mate: { text: 'Du hast Matt in einem Zug. Welche Figur gibt es?', hint: 'Suche zuerst die Schachgebote.', wrong: 'Diese nicht. Welche Schachs hast du, und wohin kann der König?' },
      mateThreat: { text: 'Der Gegner droht matt. Auf welchem Feld?', hint: 'Stell dir vor, er wäre am Zug.', wrong: 'Dort nicht. Sieh dir die Felder um deinen König an.' },
      hanging: { text: 'Eine deiner Figuren ist in Gefahr. Welche?', hint: 'Folge den Linien der zuletzt gezogenen Figur.', wrong: 'Diese ist sicher. Was greift jede gegnerische Figur an?' },
      pin: { text: 'Eine deiner Figuren kann nicht frei ziehen. Welche?', hint: 'Suche einen Läufer, Turm oder eine Dame, die durch sie hindurch zielt.', wrong: 'Diese kann ziehen. Verfolge die langen Linien des Gegners bis zum Ende.' },
      win: { text: 'Du kannst Material gewinnen. Welche gegnerische Figur ist schlecht gedeckt?', hint: 'Zähle Angreifer und Verteidiger.', wrong: 'Diese hält. Suche eine angegriffene Figur, die niemand deckt.' },
      check: { text: 'Du stehst im Schach. Welche Figur antwortet am besten?', hint: 'Schlagen, dazwischenziehen oder ausweichen.', wrong: 'Es gibt Besseres. Schlagen, dazwischenziehen oder ausweichen?' },
      move: { text: 'Welche Figur würdest du hier ziehen?', hint: 'Welche deiner Figuren arbeitet am wenigsten?', wrong: 'Spielbar, aber eine andere Figur braucht es mehr.' },
    },
    goodPiece: 'Gute Wahl. Finde jetzt ihr bestes Feld.',
    layers: { danger: 'Gefahren', attack: 'Angriff', trap: 'Fallen', plan: 'Plan' },
    kinds: { trap: 'Falle', classic: 'Klassisch', active: 'Aktiv', solid: 'Solide' },
    idea: { opening: (n) => `Führt in eine bekannte Eröffnung: ${n}.`, trap: (n) => `Bereitet ${n} vor.`, castle: 'Der König in Sicherheit, der Turm im Spiel.', active: 'Ergreift die Initiative.', solid: 'Verbessert die Stellung, ohne sie zu schwächen.' },
    risk: { best: 'Risiko: keines. Der beste Zug der Engine.', close: 'Risiko: gering. Fast so gut wie der beste Zug.', cost: (p) => `Risiko: gibt ${p} Bauern gegenüber dem besten Zug ab.`, trap: (p) => `Risiko: antwortet der Gegner gut, gibst du ${p} Bauern ab.` },
    ui: {
      invite: 'Ein Coach, der fragt, bevor er dir den Zug verrät. Während der Partie zeigt er Gefahren, Angriffe, Fallen und einen Plan auf dem Brett und hält dich vor groben Fehlern auf.', inviteStart: 'Mit dem Coach spielen', off: 'Der Coach ist in dieser Partie aus.', turnOn: 'Coach einschalten',
      coach: 'Coach', yourTurn: 'Du bist am Zug', waiting: 'Der Gegner denkt. Was würdest du an seiner Stelle spielen?', thinking: 'Suche interessante Züge…',
      aids: 'Hilfen auf dem Brett: eine, mehrere oder alle vier', aid: { question: 'Frage', zone: 'Bereich', arrow: 'Pfeil', move: 'Zug' }, all: 'Alle 4',
      layersLabel: 'Ebenen des Bretts', ifAllowed: 'wenn der Gegner es zulässt', cards: 'Züge zum Abwägen', hidden: 'Sie erscheinen, wenn du antwortest. So denkst du zuerst.', show: 'Jetzt zeigen', play: (m) => `${m} spielen`, follow: 'Diesem Plan folgen', line: 'Variante zeigen', hideLine: 'Variante ausblenden', theMove: 'Der Zug:',
      brakeTitle: 'Warte. Hast du gesehen, was dieser Zug zulässt?', brakeText: (m, r) => `Nach ${m} hat der Gegner ${r}, und du verlierst viel.`, brakeBack: 'Zug zurücknehmen', brakeGo: 'Trotzdem spielen', brakeOption: 'Vor einem groben Fehler warnen',
      trapOn: (n) => `Du folgst der Falle: ${n}`, trapOff: (n) => `Die Partie hat die Falle ${n} verlassen. Neuer Plan.`, trapDone: (n) => `Falle vollendet: ${n}`,
      history: 'Züge', inline: 'In einer Zeile', rows: 'Pro Zug', review: 'Deine Schlüsselmomente', better: 'Besser war', more: 'Mehr zur Stellung',
    },
  },
}
