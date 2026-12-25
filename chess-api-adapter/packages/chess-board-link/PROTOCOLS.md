# Board protocols (reverse-engineered)

Constants below were extracted from the official **ChessConnect** Chrome
extension (`background.js`, v6.0.3) and corroborated with open-source projects.
Boards marked ✅ are implemented in this library; ⏳ are documented but not yet
ported (their byte-level decode still needs verification against real hardware
or further extraction).

## Board enum (from the extension)

```
CHESSNUT=1, MILLENNIUM=2, TABUTRONIC=3, STAUNTON=4, DGT=5, DGT_PEGASUS=6,
ICHESSONE=7, YIZHI=8, CHESSUP=9, DGT_REVELATION_II=10, TABUTRONIC_SPECTRUM=11,
SENSEROBOT=12, PHANTOM=13, GOCHESS=14, MANYACYNUS=15
```

## ✅ ChessUp (Nordic UART, BLE)

- Service `6e400001-b5a3-f393-e0a9-e50e24dcca9e`, write `6e400002-…`, notify `6e400003-…`, plus battery service.
- Device filter: `namePrefix: "ChessUp"`.
> **Note:** verified against ChessConnect **v5.9.1** (what shipping boards run),
> which is simpler than v6.0.3. There is **no** bit-7 framing or message-size
> bytes: the first byte is the opcode directly.

- **Messages are RAW bytes — no parity.** Confirmed live against a real board:
  both outgoing and inbound are `[opcode, …data]` with the opcode as the raw
  first byte (e.g. `163`). An earlier version XOR-parity-encoded the writes
  (`computeXParity`) and the board rejected them with `error 0x26/38`; sending
  raw bytes lit the squares and produced a clean move report. (The extension's
  `computeXParity` path applies to a different transport/board, not ChessUp BLE.)
- **Connect handshake** (`startGame`), in order — **verified byte-for-byte from
  real boards on both lichess and chess.com**:
  1. `RESET` `[100]` (0x64).
  2. `SEND_FEN` `[102, len, …payload]` (0x66). Captured exactly:
     `66 38 72 6e … 20 2d 20 00 00 01`. Here `len = 0x38 = 56 = payload length`.
     The payload is the first 4 FEN fields joined by spaces **plus a trailing
     space** (`"rnbqkbnr/… w KQkq - "`, 53 chars), then 3 bytes:
     halfmove, fullmove-hi, fullmove-lo (`00 00 01`).
  3. `GAME_SETTINGS` `[185, 2,0,1,1,0,1,1,0,0,1,0]` (0xB9) — app-vs-board settings.
  The extension waits for `177` after the FEN and `36` after the settings.
  **Verified live:** `36` arrives within about 10ms. `177` arrives only once the
  physical pieces match the FEN, so the adapter continues after 300ms and asks for
  the pieces to be arranged (`placement` event). (An earlier 6.0.3-based guess sent different bytes and dropped the board
  into firmware-update mode, "update ready, plug in the charging cable".)
- **Reading moves:** the board reports moves by itself; the host answers each one
  with the ACK `21` (33). ChessConnect, bluecheese and chessupdriver send that byte
  only as an ACK. Earlier versions of this adapter also sent it twice a second as a
  poll, which was a misreading of the ChessConnect log.
- **Move (inbound, opcode `163`):** `[163, 53, fromCol, fromRow, toCol, toRow]`
  — `from = W(e[3], e[2])`, `to = W(e[5], e[4])`, `W(row, col)` (row 0..7 = rank
  1..8, col 0..7 = a..h). Castling king→rook, normalised to UCI king-target.
  Host ACKs with `[33]` (raw). **Verified live:** the board reported e2e4 as
  `a3 35 04 01 04 03` (= 163, 53, col4 row1 = e2, col4 row3 = e4).
- **Send move to board (light the opponent's move), opcode `153`:**
  `[153, fromIndex, toIndex]`, index = `row*8 + col` (`fieldToIndex`). Verified:
  `99 34 24` for e7e5 (e7 = 6*8+4 = 52 = 0x34, e5 = 4*8+4 = 36 = 0x24).
- Other inbound opcodes: `151` promotion, `184` piece-touched, `38` error,
  `0x6c`/108 spontaneous status frames.
- **Lights:** the board lights a `153` move by itself. Any other square can be lit in
  lesson mode; see [Lights on any square](#lights-on-any-square-chessup-2). The 8-byte
  bitmap (`encodeLedStateSimple`) and 247-byte RGB frame previously listed here are
  not ChessUp messages: they belong to ChessConnect's Certabo/Tabutronic driver.
- **Replies:** `34` (0x22) accepts a `153` move, `177` (0xB1) a FEN, `36` (0x24)
  the settings, `35` (0x23) a promotion, `38` (0x26) is an error. `34` is not
  physical completion: that arrives later as a normal `163` report of the same move.
- **Promotion (both directions):** `[151, piece]` after the pawn move, with
  1 rook, 2 knight, 3 bishop, 4 queen. The receiver answers `[35]`.
- **Arranging pieces:** while the pieces do not match a FEN, the board lights the
  misplaced squares and may send `108` (0x6C): `[108, 1, 8 bytes]`, occupied squares
  with one byte per rank from 8 to 1, lowest bit = file a. After an undo of g1f3 the
  hardware sent `6c 01 ff ef 00 10 10 20 ef bf` (knight on f3), and `b1` 10s later,
  when the knight was back on g1.
- **Settings after every FEN:** in a live session, the board reported no moves after
  a mid-game FEN and flagged every move as wrong until it received the settings
  again. The adapter therefore sends them after each `177`.
- **Rejected move:** `99 34 24` was answered with `26 00 02 99 03 34 24 00` when the
  pawn had already been moved by hand from e7 to e5.
- **Settings tail:** the last three bytes are white-is-remote, black-is-remote,
  player color. The first payload byte is the play mode; the Android app uses 1 for
  Stockfish, 2 for a remote game and 5 for over the board (`PLAY_OTB`), and
  bluecheese and chessupdriver agree. ChessConnect sends mode 2 with `0, 0` for
  analysis boards, but on the hardware that left Black unplayable, so the adapter
  sends mode 5 when neither side is remote.
  **Verified live in mode 5:** moves of both colors, king-side castling
  (`a3 35 04 00 06 00`), a `153` move lit and then played, and play after an undo.
  **Verified live in mode 2** (a full game against the bot, without polling): captures
  in both directions, queen-side castling sent as `99 3c 3a`, and a promotion on the
  board (`a3 35 06 06 06 07`, then `97 04` once the player chose the queen).
  Not yet verified on hardware: a promotion sent by the app.
- **Independent implementations:** [bluecheese](https://github.com/atomice1/bluecheese)
  (GPL-3.0, C++) and [chessupdriver](https://github.com/mono424/chessupdriver)
  (MIT, Dart) agree on the move, reply and settings opcodes. They were read as
  protocol references; no code was copied. Both also document `0x67` as a board
  position request. It is not implemented here because it has not been checked on a ChessUp 2.
- Source (v5.9.1 beautified): `startGame()` →
  `sendDataToBoard(Uint8Array.from([100]))`,
  `sendDataToBoard(new Uint8Array([102, i.length, ...i]))` (FEN, wait `e[0]===177`),
  `sendGameSettings()` = `[185, 2,0,1,1,0,1,1,0, …]` (wait `e[0]===36`);
  `onMoveFromBoard` reads `W(e[3],e[2])`/`W(e[5],e[4])`;
  `sendMoveToBoard` = `[153, fieldToIndex(from), fieldToIndex(to)]`;
  `fieldToIndex(e){return e.row*8+e.col}`.

### Lights on any square (ChessUp 2)

Verified on a physical ChessUp 2 on 2026-12-25, by sending patterns and noting which
squares lit up. ChessConnect does not use these messages; the official app sends them
during its lessons.

1. Enter lesson mode: write `8b`. The board answers `8b` and its screen shows
   "Lesson in progress".
2. Write `8d` followed by exactly 67 bytes. The board does not reply.

| Payload bytes | Content |
|---|---|
| 0–2 | Header, see below |
| 3–34 | Steady layer, 32 bytes |
| 35–66 | Second layer, 32 bytes, can blink |

Each layer holds **4 bits per square** in FEN order, a8 to h1. The high half of a byte
is the left square of the pair (files a, c, e, g) and the low half the right one
(b, d, f, h). A square's byte is `(8 - rank) * 4 + floor(file / 2)`, with file a = 0.

| Value | Color |
|---|---|
| 0 | Off |
| 1 | Blue |
| 2 | Green |
| 3 | Red |
| 4 | Violet |
| 5–15 | Off |

Colors look darker on dark squares.

| Header | Observed effect |
|---|---|
| `00 00 00` | Steady layer only |
| `00 80 80` | Steady layer, and the second layer blinks in its own colors |
| `00 00 80` | Steady layer, and the second layer is steady too |
| `00 80 00` | The second layer blinks **red**, whatever its value |
| `80 00 00` | Nothing lit; the new steady layer is not applied |
| `80 80 80` | The second layer blinks; the previous steady layer stays |

Only `00` and `80` were tried in the header, so the meaning of each byte is not known.

Example, the diagonal e2, d3, c4, b5, a6 in green:

```text
8d 00 00 00  00 00 00 00  00 00 00 00  20 00 00 00  02 00 00 00
   00 20 00 00  00 02 00 00  00 00 20 00  00 00 00 00  (then 32 zero bytes)
```

**Playing with lights on:** in lesson mode the board still reports moves (`163`), and
both colors could be played (e2e4, e7e5). **Each move clears the lights**, so they must
be sent again.

**Not known yet:** how long the second layer blinks (it stopped by itself once), how to
leave lesson mode (`8a`, `GAME_MODE` in the Android app, had no effect), whether `8d`
works outside lesson mode, and whether captures, castling, promotion, undo and `153`
moves behave the same in lesson mode.

### Android 3.1.21 cross-check

Static analysis of `com.bryghtlabs.chessup` 3.1.21 confirms the `0x99` coordinate move constructor (`a1=0`, `h8=63`) and existing `0x66` FEN serialization. `ChessUpAdapter.sendMove` now exposes opt-in guidance without advancing the local game. The app also has a `0x8D` lesson-light constructor, whose payload is described [above](#lights-on-any-square-chessup-2); `ChessUpProtocol.frameChessUpLiveLights` only adds the opcode. The `0x65` touch-lesson palette is a different message.

See [Android evidence and failures](../../docs/chessup-android-analysis.md) and [integration/validation examples](../../docs/chessup-android-integration.md). This run did not repeat hardware verification, recover a complete physical-position decoder, or validate automatic replay completion.

## ✅ Chessnut Air / Pro (BLE)

- Service `1b7e8262-…`, notify(board) `1b7e8273-…`, write `1b7e8272-…`, confirm
  `1b7e8271-…`, notify-service `1b7e8261-…`.
- Device filter: `namePrefix: "Chessnut"`.
- Enable real-time: write `0x21 0x01 0x00`. LED: `Uint8Array([65,1,12])` /
  `([65,1,11])`. Battery query: `([41,1,0])`.
- Board state: notification bytes `[2,34)` = 32 bytes → 64 nibbles. For byte `i`:
  `r = 7 - floor(i/4)`, `c = 7 - (i%4)*2`; low nibble → field `(r, c)`, high
  nibble → `(r, c-1)`; internal field index `8*r + c`.
- Piece LUT (nibble → piece): `["_","q","k","b","p","n","R","P","r","B","N","Q","K"]`.
- Source: `for(let i=0;i<32;i++){const n=e[t+i],a=15&n,o=n>>>4,r=7-Math.floor(i/4),c=7-i%4*2;dt.setField(s,r,c,a),dt.setField(s,r,c-1,o)}` and `setField(e,t,s,i){this.board[8*t+s]=…}`.

## ✅ DGT e-Board (USB serial)

- Serial `9600,N,8,1`. USB vendor id `11648` (0x2D80).
- Commands: `SEND_RESET 0x40`, `SEND_BRD 0x42`, `SEND_UPDATE 0x43`,
  `SEND_UPDATE_BRD 0x44`, `SEND_UPDATE_NICE 0x4b`.
- Messages: `BOARD_DUMP 0x06`, `FIELD_UPDATE 0x0e`; 3-byte header
  `[id|0x80, lenMSB(7b), lenLSB(7b)]`, length is total incl. header.
- Piece codes 0–12, squares a8..h1. (From DGT's published header.)
- DGT Pegasus is the BLE variant (`CPIRQ` / `RB` string commands).

## ✅ iChessOne (BLE)

- Nordic UART (`6e400001-…` / `6e400002-…` / `6e400003-…`), device name `"iChessOne"`.
- **ASCII protocol**: a position dump is a frame whose first char is `'s'` (total
  length 67) followed by 64 board chars. For rank `s` (0..7) and file `i` (0..7)
  the char is at index `7 - i + 1 + 8*s`; FEN-style letters (uppercase = white,
  lowercase = black, `.` = empty). Command-length map by first char:
  `s→67, l→3, x→3, v→7, w→7, r→7, i→100`.
- Source: `boardFromPositionData(e){…7-i+1+8*s…}` and the `lengthOfCommand`
  switch `case"s":return 67;…`.

## ⏳ GoChess (BLE)

- Nordic UART (`6e400001-…` etc). Init writes `Uint8Array([53])`; LED writes a
  13-byte frame starting `50,…` with `16*(row+1)+(col+1)` per lit square. Max
  message size 512, min 25 ms between sends.
- Position frame opcode `3`: payload is `e.slice(1)`, then **array-reversed and
  each byte bit-reversed** via `Vs = e => (170&(e=(204&(e=(240&e)>>4|(15&e)<<4))>>2|(51&e)<<2))>>1|(85&e)<<1`,
  then read as a packed bitstream (`be` reader) by `getBoardFromBinaryPosition`.
  Battery frame: `e[0]==42 && e[2]==57`. Not yet ported — the packed-bitstream
  square mapping still needs verifying against hardware.

## ⏳ Millennium (USB serial + BLE)

- Serial `9600,N,8,1`. BLE `namePrefix: "MILLENNIUM CHESS"`. USB vendor id `2341`.
- ASCII command protocol; decode not yet ported.

## ⏳ Certabo / Tabutronic / Sentio, Staunton, Yizhi, SenseRobot, Phantom, ManyaCynus

- Mix of BLE and USB serial (`9600,N,8,1`). Notable filters: SenseRobot
  `namePrefix: "sense-robot"`, ManyaCynus `namePrefix: "CYNUS"`, Certabo app
  name `"HOSBoard"`.
- Listed for completeness; not yet ported.

## chess.com move injection

chess.com has no move API. The extension plays moves by simulating pointer
events on the board element, computing each square center from
`getBoundingClientRect()` with small random jitter and orientation handling:

```
centerOfField(el, field, flipped){
  const r=el.getBoundingClientRect(), s=r.width/8, o=r.height/8;
  const a=s*(Math.random()-.5)*.9, b=o*(Math.random()-.5)*.9;
  return flipped
    ? {x:r.left+s*field.col+s/2+a,           y:r.top+r.height-o*field.row-o/2+b}
    : {x:r.left+r.width-s*field.col-s/2+a,    y:r.top+o*field.row+o/2+b};
}
```

Click = `pointerdown` → wait 100ms → `pointerup` → `click`. Ported in
`ChessComPlatform` (see its doc comment and the ToS warning).
