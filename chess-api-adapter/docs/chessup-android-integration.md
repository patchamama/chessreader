# Use recovered ChessUp move guidance safely

> For applications, prefer `showMove`, `setPosition` and the `moveCompleted` event described in [the library API](../packages/chess-board-link/API.md#chessup-two-way-moves). This page covers the low-level `sendMove` command.

The library now exposes an opt-in ChessUp move-guidance command recovered from Android 3.1.21. It does not move pieces mechanically, simulate physical completion, or add arbitrary RGB control. See [the analysis record](chessup-android-analysis.md) for artifact hashes, tools, static evidence and decompiler failures.

## Guide a move

```ts
import { ChessUpAdapter } from 'chess-board-link';

const board = new ChessUpAdapter();
board.on('move', move => {
  // Validate the board report against the application's own game.
  console.log('Physical board reported:', move.uci);
});

// Call connect directly from a user gesture in HTTPS/localhost Chromium.
await board.connect();
await board.sendMove('e7e5'); // writes raw [0x99, 0x34, 0x24]
// Wait for actual physical completion; a fulfilled write is NOT a board ACK.
```

`sendMove(move: string): Promise<void>` belongs to `ChessUpAdapter`, not the generic `BoardAdapter` contract. It accepts exactly four lowercase coordinate characters with distinct valid squares. Malformed input, uppercase, same-square moves and promotion suffixes reject with:

```text
Expected distinct lowercase source and target squares (for example e2e4)
```

Validation happens before I/O. This validates coordinates, not chess legality. Transport errors propagate to the caller. An `io.sent` event is a write attempt; promise fulfillment means browser transport settlement only, not firmware acceptance.

The method does not change `getState()`, the adapter's tracked game, or emit `move`/`boardState`. Existing board reports drive those events. For replay, the caller owns legality, ordering and physical pacing: send one guidance move and wait for the matching board report before the next. A timed loop of successful writes is not verified replay. Castling/promotion workflows and automatic replay completion were not tested on hardware in this run.

## Protocol helpers

```ts
import { ChessUpProtocol } from 'chess-board-link';

const move = ChessUpProtocol.encodeChessUpMove('e2e4');
// Uint8Array [0x99, 12, 28], with a1=0 and h8=63.
```

`frameChessUpLiveLights(payload: Uint8Array): Uint8Array` reproduces only the recovered `[0x8D, ...payload]` constructor. It returns a new array and does not modify its input. It adds no length field or parity. Empty input produces `[0x8D]`, exactly as the constructor would; **this is not a recommendation to transmit an empty message**.

This helper does not send to the board or build the payload. The payload format, palette and square order were later established on hardware: see [Lights on any square](../packages/chess-board-link/PROTOCOLS.md#lights-on-any-square-chessup-2). There is no high-level `setRgbColors` API and no change to the existing `setLeds([{square,on}])` bitmap path. The separate touch-lesson palette must not be assigned to live-light bytes by analogy.

## What reading the board means today

ChessUp's existing adapter emits completed moves and derives its tracked chess position from them. `getState()` is that tracked state, **not a fresh sensor scan** and not proof of arbitrary piece placement. This change does not add a physical-position query, touch/release events or position reconciliation. Android reply types and opcodes were inventoried, but their Java decoder contains reconstruction warnings; no unverified decoder was added.

The existing handshake, polling, ACK, FEN serialization and parity helper exports kept their previous runtime behavior in that change. The bitmap LED path was later removed from the adapter: it was never a ChessUp message (see [PROTOCOLS.md](../packages/chess-board-link/PROTOCOLS.md)). Misleading parity comments were corrected: ChessUp BLE writes remain raw.

## Verification

- Functional RED: 12 new tests failed because the APIs did not exist (exit 1). An earlier runner-path mistake exited 127 and is not counted as RED.
- GREEN: all 12 new tests pass, including exact bytes, validation without I/O/state effects and transport rejection.
- Working-tree library suite: 55 tests in 9 files pass, including pre-existing uncommitted handshake/poll/ACK telemetry tests and LED behavior.
- Isolated staged library: 53 tests in 8 files pass without those unrelated uncommitted changes. New tests depend only on the canonical I/O/state interface, so the integration commit stands alone.
- Library TypeScript check: exit 0 in both working and isolated staged trees; library production build exits 0.
- Differential check: pre-change committed protocol and changed protocol ran in an isolated scratch directory; existing exported functions/constants produced identical stdout, stderr and exit code. The committed tests never read Git history.
- The original static/integration checks did **not** run hardware, native color interpretation, physical-position scans or authenticated services. A subsequent original-app capture on ChessUp 2 provides the bounded hardware evidence described below; it does not replace those missing semantic checks.

Raw logs and one-off analysis/differential tooling are retained under ignored `temp/chessup-android/analysis/`. No proprietary decompiled app source is included in the library.

## Next evidence needed

The [first official-app HCI observation](chessup2-hci-observations.md) captured `99 34 2c` for AI guidance `e7e6` and board move reports parsed by the existing library as `e2e4` / `e7e6`. It used the owner's ChessUp 2 (Main 5.1.9 / Touch 0.1.1 / BB 1.1.0), Galaxy A70 and original app 3.1.21. No APK modification was needed. Colors and arbitrary physical-position reads remain unproven; no `0x8D` write occurred in that session.

The separately consented [Opera lesson capture](chessup2-learning-hci.md) matched `0x8B` to the APK's `LESSON_MODE` selector and observed the request/response before setup. It also observed `e2e4` / `e7e5` guidance, `e2e4` / `e4e2` board reports, and three `0x8D` messages with 67 zero payload bytes. The existing pure framer matches those messages, but they reveal no nonzero color palette. `0x6A` messages are app-supplied lesson placements, not board sensor reads; `0x6C` notifications provide a candidate occupancy mask that is not yet a public physical-position decoder.

For another controlled session, follow the [official-app HCI capture guide](chessup2-android-capture.md), including its privacy and cleanup rules. Each full bugreport requires its own scoped authorization; neither completed session authorizes additional reports.

Use a board-model/firmware-specific capture that pairs an official-app action with actual BLE writes and notifications: one named color on a known square, one guided move followed by physical completion, and one position request after moving a piece outside a legal turn. This needs a real board or an existing authorized capture; an emulator alone does not prove physical Bluetooth behavior. Do not collect account tokens or run firmware-update commands.
