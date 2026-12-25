# ChessUp 2: Opera lesson HCI observation

The original app sent lesson setup, move guidance and zero-filled live-light frames during “La partida de la ópera.” **This capture does not establish arbitrary RGB control.** It does distinguish app-supplied lesson positions from board reports and records the undo-related ambiguity without inventing a valid move sequence.

> **Update 2026-12-25:** the payload of the `0x8D` frames was later decoded on a physical board. See [Lights on any square](../packages/chess-board-link/PROTOCOLS.md#lights-on-any-square-chessup-2). The text below keeps what this capture alone could establish.

## Context and privacy

- Session: `a70-learning-20261019T133521Z`, original ChessUp app 3.1.21 / code 123 on Galaxy A70 / Android 11.
- Same owner-reported ChessUp 2 firmware: Main 5.1.9 / Touch 0.1.1 / BB 1.1.0; no firmware or APK changes by the agent.
- The owner separately authorized one local full bugreport after this short lesson. Collection exited 0; only the Bluetooth archive member was extracted/analyzed. Original reports and raw traffic remain ignored and local, not published.
- Full report: 25,477,373 bytes; SHA-256 `6448d78c16a9e161c505c0fe29905c8d43488f4eef81add88752bb61edbf340c`.
- Extracted `FS/data/log/bt/btsnoop_hci.log`: 275,510 bytes; SHA-256 `679f96fc4ccacfd82b11a713ce1a10f601da099c25f42db64f66ccd8b8cd3818`.

The HCI file contains the [first capture](chessup2-hci-observations.md) as an **exact 80,392-byte prefix**. The new messages below exclude that prefix, rather than attributing the earlier AI-game packets to the lesson.

## Owner observations, not assumed packet semantics

| Stage | Owner report |
|---|---|
| Lesson start | Narration begins; board screen says “Lección en curso, Sigue la lección con la aplicación Chessup” |
| First stable pattern | e4 red, e5 dark blue, e6 light blue; e-pawn on e4, other pieces described as initially arranged; narration waiting |
| Later stable pattern | Instruction `e7e5`; only e7 violet and e5 green |
| Physical-action ambiguity | Initially described as accidental `e4e5`, then clarified as an unsuccessful undo attempt/return to the first step; actual event timestamps not supplied |

The planned touch-without-movement probe did not happen as specified. Do not treat this as a clean one-variable color experiment. The later current-state confirmation does not establish its precise time inside the report snapshot. No black `e7e5` execution was reported by the owner.

## Transport and public-library checks

- BTSNOOP signature/version/H4 datalink, ZIP member CRC and record lengths passed: 3,908 records, zero included/original-length truncations and zero reported drops.
- ACL/L2CAP parsing recovered 169 complete ATT PDUs with no observed reassembly errors or unfinished streams, plus two L2CAP signaling packets.
- Nordic UART discovery remained on the same observed connection epoch. Attributes `0x0010` / `0x0012` are session-specific write/notify handles, not reusable protocol constants.
- Total UART traffic: 88 messages. **New portion: 40 messages — 15 app writes and 25 board notifications.** This includes setup before lesson start; not every new message is a color command.
- The existing built library's public encoder/parser reproduced the guidance values and parsed the captured move reports. Its pure live-light framer also reproduced each zero-filled message byte-for-byte. Checks exited 0; no library source change or new build was required.

The Samsung HCI clock still has the previously noted suspected local-time offset. Preserve raw timestamps; do not assign exact wall times to narrated actions from this file alone.

## Lesson mode: static names matched to the capture

The recovered enum `pa.b` names `LESSON_MODE` as Java byte `-117`, which is raw unsigned **`0x8B`**. The outbound constructor `va.a.a()`, case 3, returns exactly that one byte. The decoder dispatch also classifies that opcode as `LESSON_MODE`. In the new capture, the app writes `8b` and receives `8b` before lesson setup and guidance. This is evidence for selecting lesson mode, not a complete tested standalone lesson API.

| Stage | Direction / message | Evidence and limit |
|---|---|---|
| Select lesson mode | App → board `8b`; board → app `8b` | Static name/constructor and captured exchange agree |
| Set lesson reference | App → board `6a <length> <placement payload>` | Four captured writes; this is not a sensor read |
| Guide one move | App → board `99 <from> <to>` | Exact encoder matches `e2e4` / `e7e5` |
| Confirm the guide | Board → app `22` | Enum names it `BOARD_CONFIRMS_MOVE`; not proof of physical completion or pedagogical correctness |
| Report a move | Board → app `a3 35 …` | Existing parser decodes `e2e4` / `e4e2` in this trace |
| Acknowledge the report | App → board `21` | Observed after move reports; existing ACK/poll byte |
| Report lesson board state | Board → app `6c …` | Enum names it `LESSON_BOARD_STATE`; candidate mask discussed below |

The recovered `LearnViewModel` contains comparisons between expected and received moves, `MoveError` diagnostics, and comparisons of expected versus received bitboard data for placement steps. **Its coroutine methods carry decompilation warnings**, so this is evidence of app-side validation, not proof of every branch or that the firmware performs no validation. No universal “lesson move correct/incorrect” packet was isolated by this session.

The enum also names `GAME_MODE` as `0x8A`, and the paired outbound constructor returns it. That is static evidence only here: switching back, mode idempotency, timeouts and recovery were not tested independently. Do not send `0x8A` or replay the whole sequence as an assumed safe integration recipe without those checks.

Local static evidence references: `source-pass3/pa/b.java` (enum), `source-pass3/va/a.java` (cases 3–4), `source-pass8/c1/i.java` (dispatch), and `source-pass6/.../LearnViewModel.java` (move/placement comparisons), under the ignored analysis directory. Recovered proprietary source remains uncommitted.

## What the new messages establish

### Guided moves and the undo-related reports

| Direction | UART value | Existing public protocol interpretation |
|---|---|---|
| App → board | `99 0c 1c` | Guide `e2e4` |
| Board → app | `a3 35 04 01 04 03` | Report `e2e4` |
| App → board | `99 34 24` | Guide `e7e5` |
| Board → app | `a3 35 04 03 04 01` | Report `e4e2` |

The return report is consistent with an undo attempt. It is not a reason to rewrite the owner's earlier description as a precise verified action history. The captured new portion contains no `e7e5` completed-move notification. The guide command carries only source/destination coordinates, not explicit violet/green fields.

### Live-light framing, not an RGB palette

Three identical app writes have exactly **68 bytes: `8d` followed by 67 zero bytes**. They precede the captured guidance sequence. This is actual hardware evidence for the previously recovered opaque framing, but it does not reveal which fields select a color, how squares are ordered, or whether the sample clears a prior pattern. Do not promote the observed payload length into a general format constraint.

There are no nonzero per-square live-light values in these three messages to match to the reported colors. Firmware-selected guide/touch/error colors remain a possible explanation. No new arbitrary-color API or speculative board write was added.

### App positions are not physical sensor reads

Four app-to-board messages start with `0x6A`. Their declared payload lengths match their bodies. The ASCII placement prefixes describe an initial setup, white e4 and later a lesson position containing black e5, followed by three zero counter bytes.

These are **app-supplied lesson positions**. Direction and content must not be confused with a board-to-app sensor query response or proof that the black pawn physically moved to e5.

### Candidate occupancy notifications

Board notifications with shape `6c 01` plus eight bytes change around the move reports. One candidate interpretation uses rank-8-to-rank-1 bytes and file-a-as-low-bit occupancy:

| Notification | Candidate occupied-square interpretation |
|---|---|
| `6c 01 ff ff 00 00 00 00 ff ff` | Initial occupancy mask |
| `6c 01 ff ff 00 00 00 00 ef ff` | Initial mask without e2 |
| `6c 01 ff ff 00 00 10 00 ef ff` | e2 empty, e4 occupied |

This mapping is consistent with the move/return reports; other transient masks also occur. It is **not yet an implemented or fully validated physical-position decoder**. Occupancy alone cannot identify pieces, whose turn it is, castling rights or a complete FEN. An autonomous full-position query and behavior outside lesson mode remain unproven.

## Remaining evidence

A useful next color experiment needs a known app action that changes a visible square/color without merely requesting another guided move, with actual timestamps and no undo ambiguity. Identify such a lesson/control before recording again; do not guess a palette or send raw bytes to discover it. Any additional full-device report requires another specific privacy authorization.

For sensor support, validate the candidate mask with controlled, independently observed squares and mode boundaries before adding a public decoder. Automatic replay still requires pacing and actual matching completion reports, not a timer over successful writes.

Disable HCI logging when the experiment is finished and restore earlier Autofill logging settings if changed. See [capture preparation](chessup2-android-capture.md) and [integration limits](chessup-android-integration.md).
