# Inspect and record a ChessUp session

The web test app's **Board laboratory** uses the same adapter and connection as the existing board controls. It records full payloads and human observations without changing the game FEN or exposing raw protocol writes. No hardware compatibility or physical LED behavior is certified by the automated tests.

## Quick path

1. Select **ChessUp**. Use the existing **Connect** button and the human-owned Bluetooth picker; **Reconnect** uses an already-granted device. Do not open another competing connection.
2. Enter a square such as `e4` and select **Inspect square**. The result is **cached/tracked game state, not a fresh sensor query**. ChessUp does not expose LED readback here.
3. Highlight UCI `e2e4` (on boards with `setLeds`, also illuminate `e2 e4` or clear LEDs). Check the actual board yourself. These commands do not move pieces or change the on-screen game.
4. Fill in **Expected result** and **Observed result**, then choose **Correct**, **Incorrect** or **Uncertain**. This appends human-reported evidence, not an automated assertion.
5. Select a recording and **Export recording** before reload/closing. Keep exports local: they can contain device identity and game data.

## What is safe to send?

| Control | Validation and boundary |
| --- | --- |
| Existing Connect / Reconnect / Disconnect | Existing `BoardConnections` lifecycle and browser capability/granted-device checks; no separate lab pairing |
| Inspect square | Exactly one square `a1`–`h8`, case-insensitive; reads `getState()`, never firmware sensors |
| Illuminate squares | Nonempty space/comma-separated square list; duplicates removed; sends a complete LED selection |
| Highlight UCI | UCI-shaped `from/to` with optional `q/r/b/n` promotion suffix; lights endpoints only, not legality validation or a game move |
| Clear lab LEDs | Existing public `clearLeds` helper |

LED controls require a connected adapter with `setLeds`. **ChessUp has none**: only **Highlight UCI** is enabled there. It uses `showMove`, so the move must be legal, the firmware lights it, and the board then expects it to be played. Invalid input is rejected before writes or recording counters change. No raw bytes, guessed opcodes, handshake tuning, parity controls, transport controls or firmware commands are available in the lab.

## Recording and export boundaries

- One recorder subscribes when each session-owned adapter is created, **before connect**. Tab switches do not rebind it. Inactive tabs, handshake, notifications and ACKs remain observed.
- Pending-connect/removal coordination is unchanged. A failed teardown retains the adapter and observer. After successful removal, new ordinary events are ignored, but already-observed writes keep their outcome listener until settlement; this can retain memory indefinitely if a write never settles. Their correlated outcomes remain recordable even after starting another run. Only then is the observer fully detached. All previous events remain available, and a recreated adapter gets a distinct session identity.
- Exports use the [shared v1 envelope](board-recording-format.md). Each event has its run/session identity, app realm, increasing sequence and observation timestamp. Bytes and state are copied immediately. There is **no event cap, sampling or display truncation**.
- The existing grouped EventLog is unchanged and is not recorder storage. Full export includes payloads longer than its 16-byte preview and events beyond its 120-row display limit.
- **New recording archives the old run**, never erases it. Select an archived run to export it. The current run starts with snapshots of attached adapters. In-flight API attempts can begin in one run and settle in the next; their correlation identity is preserved. Export both runs when investigating an operation spanning that boundary.
- Each download contains exactly the selected run across all its adapter lifetimes. Confirmations always append to the current run, not the selected archived export. A confirmation identifies the current adapter lifetime but is not automatically tied to a particular command; describe that context in expected/observed text.
- Recording is memory-only and unlimited: long sessions consume memory. Export periodically and before reload/closing; creating a new run does not free previous runs. There is deliberately no silent clear or ring buffer.

## Attempt versus outcome

| Evidence | Meaning |
| --- | --- |
| `io`, `phase: attempt`, `direction: sent` | Adapter is about to call transport write; not evidence it completed |
| ChessUp `writeOutcome`, exported as fulfilled/rejected I/O | Transport API settled, correlated to the attempt; includes handshake, move and ACK failures |
| Public lab command fulfilled/rejected | Public helper promise settled; distinct from low-level write settlement |
| Received notification | Observed through adapter hook, not a complete radio trace |
| Human confirmation | Someone reports physical behavior; not a sensor measurement |

**Fulfilled never means firmware accepted the command.** Existing I/O event counts, ordering and meaning remain unchanged: outcomes are a separate additive event. ChessUp ACK callers still swallow rejections, but the recorder now sees their outcomes. Other adapters have explicit coverage gaps: their sent events are attempts only, with no fabricated write success. API helper fulfillment on such an adapter is not low-level write telemetry.

## Review and validation map

| Concern | Focused evidence |
| --- | --- |
| Full immutable recording, archives, parameter rejection | `apps/web-test/src/boards/lab/recorder.test.ts` |
| Adapter ownership, pending removal, failed teardown, reconnect | `apps/web-test/src/boards/lab/sessions.test.tsx` |
| Real ChessUp source-to-recorder seam and run boundaries | `apps/web-test/src/boards/lab/chessupSeam.test.ts` |
| Public controls/warnings/capability gating | `apps/web-test/src/components/BoardLab.test.tsx` (server-rendered markup) |
| Existing I/O plus additive write outcomes | `packages/chess-board-link/src/adapters/chessup/writeOutcomes.test.ts` |

The parent owns final built-App/browser validation after both implementation units finish. Automated tests use in-memory fixtures, mocked transport APIs and fake timers; they do not pair hardware. Physical ChessUp verification remains human-assisted. Isolated ChessConnect capture is a separate implementation unit and does not share or replace this adapter connection.
