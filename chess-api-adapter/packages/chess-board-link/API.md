# Build apps with chess-board-link

Use the existing **TypeScript/ESM library API**, not ChessConnect's internal messages. There is no new HTTP server. Public exports are defined in [`src/index.ts`](src/index.ts); wire formats and evidence live in [PROTOCOLS.md](PROTOCOLS.md) and [the REA analysis](../../docs/chessconnect-analysis.md).

## Minimal working integration (no hardware)

Build the workspace library with `pnpm build`. In your app, install `chess-board-link` and `chess.js` (or use the local workspace package). The game owns legality, turn, castling rights and history; the adapter owns observed physical positions.

```ts
import { Chess } from 'chess.js';
import { MockAdapter, fenToBoard } from 'chess-board-link';

const board = new MockAdapter();
const game = new Chess();
const unsubscribe = board.on('move', ({ uci }) => {
  try {
    const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' });
    console.log(move.san, game.fen()); // render your app here
  } catch {
    console.warn('Physical move rejected by the current game', uci);
  }
});
await board.connect();
const simulated = new Chess();
for (const san of ['e4', 'e5', 'Nf3']) {
  simulated.move(san);
  board.applyBoardState(fenToBoard(simulated.fen()));
}
// game.history() === ['e4', 'e5', 'Nf3']; no network or Bluetooth used.
unsubscribe();
await board.disconnect();
```

In the existing app: `pnpm dev`, open `http://localhost:5180`, **+ add board → Mock → Connect → Run demo**. Run demo resets both positions, disables bot play and feeds the same three moves through adapter events; it can be repeated. It is disabled while disconnected. Mock does not depend on the Stockfish CDN. This verifies local play, not online-platform or physical-board compatibility.

## Board contract

Evidence: [`BoardAdapter.ts`](src/core/BoardAdapter.ts) (`BoardAdapter`, `BaseBoardAdapter`) and [`types.ts`](src/core/types.ts) (`BoardAdapterEvents`).

| Member | Contract |
|---|---|
| `id`, `name`, `transportType` | Read-only identity; transport is `'bluetooth'` or `'serial'` (Mock uses the Bluetooth label without hardware) |
| `status` | `'disconnected' \| 'connecting' \| 'connected' \| 'error'` |
| `connect(options?: {deviceId?: string}): Promise<void>` | Connect; Bluetooth adapters can reuse a previously paired device ID; unsupported/unavailable device or API may reject |
| `disconnect(): Promise<void>` | Release the adapter's connection; catch errors in application teardown |
| `deviceId?`, `deviceName?` | Optional paired Bluetooth identity; not credentials and not a guarantee of future reconnection |
| `getState(): BoardState` | Latest snapshot; treat it as read-only (not a defensive copy) |
| `on(event, listener): () => void` | Subscribe; call the returned function on teardown, before rebinding or switching the active game |
| `setLeds?(states: LedState[]): Promise<void>` | Optional `{square, on}` commands; check capability first |

| Event | Payload / responsibility |
|---|---|
| `status` | ConnectionStatus; render status changes |
| `boardState` | `BoardState`; render observed placement, not assumed full game state |
| `move` | `{from,to,uci,promotion?,san?}`; validate against your application's game before accepting |
| `error` | `Error`; report it; not every rejected promise is also emitted here |
| `io` | `{direction:'sent'\|'received',bytes:Uint8Array}`; diagnostic raw bytes, not a stable application message protocol |

`BoardState` is 64 FEN-letter pieces or `null`, indexed **a8..h1**. UCI uses `e2e4`, `e7e8q`, king-destination castling. SAN is optional. `fenToBoard(fen)` reads only piece placement; `boardToFen(state)` returns only placement, **not a full FEN**. `detectMove(before,after,{beforeFen?})` returns a move or null; without `beforeFen`, detection is best-effort, not legality validation. See [`boardState.ts`](src/core/boardState.ts) and [`moveDetection.ts`](src/core/moveDetection.ts).

## ChessUp Android-backed guidance

`ChessUpAdapter.sendMove(move: string): Promise<void>` sends one coordinate-guidance packet recovered from Android 3.1.21, for example `await board.sendMove('e7e5')`. It is ChessUp-specific, not a member of the generic `BoardAdapter`. It does not advance the game or assert physical completion. Pass exactly four lowercase coordinate characters; promotions, malformed input and same-square moves reject before I/O. Callers own legality and replay pacing.

`ChessUpProtocol.encodeChessUpMove(move)` exposes the same validated packet constructor. `ChessUpProtocol.frameChessUpLiveLights(payload)` only prefixes opaque lesson bytes with `0x8D`; it does not encode RGB or transmit anything. Existing `setLeds` and tracked-state behavior are unchanged. See [the integration guide](../../docs/chessup-android-integration.md) for examples, errors and limitations, and [the analysis record](../../docs/chessup-android-analysis.md) for provenance and partial-decompilation diagnostics.

## Discover boards and extend the library

`createDefaultRegistry()` returns registrations for `chessnut`, `dgt`, `chessup`, `ichessone`, `mock`. `list()` supplies picker metadata; `get(id)` can return undefined; `create(id)` returns a fresh adapter or throws `unknown board "<id>"`. Reuse an instance per connection and avoid duplicate listeners. `register(registration)` rejects duplicate IDs. Evidence: [`BoardRegistry.ts`](src/core/BoardRegistry.ts).

For real hardware, call `connect()` directly from a user click in Chromium on **HTTPS or localhost**; do not await unrelated work before opening a browser device picker. Bluetooth/Serial availability and OS support vary. `highlightMove(board,uci)` and `clearLeds(board)` resolve without action if LEDs are unsupported; they do not prove the physical pieces moved. See [`ledHelpers.ts`](src/core/ledHelpers.ts).

To add a driver, extend `BaseBoardAdapter`, implement identity/connect/disconnect and decode transport frames. Call protected `pushBoardState(snapshot,beforeFen?)`, `setStatus`, `reportError`, `reportIo`; register its factory. `pushBoardState` emits changed snapshots and candidate moves; it does not maintain a complete game. Protocol namespaces (`ChessnutProtocol`, `DgtProtocol`, `ChessUpProtocol`, `IChessOneProtocol`) and transports are exported for driver authors, not substitutes for frame validation/tests.

## Online integration boundary

Evidence: [`PlatformAdapter.ts`](src/platforms/PlatformAdapter.ts), [`LichessPlatform.ts`](src/platforms/LichessPlatform.ts), [`ChessComPlatform.ts`](src/platforms/ChessComPlatform.ts). These describe the current implementation, not newly verified external-service guarantees.

- `PlatformAdapter`: `pushMove(uci): Promise<void>`, `onRemoteMove(listener): () => void`, `close(): Promise<void>`. Notifications are `{uci,fen?}`; `connect` is **not** part of this shared interface.
- `new LichessPlatform({token,gameId,baseUrl?})`: additionally exposes `connect()`, opening `/api/board/game/stream/{gameId}`; `pushMove` POSTs `/api/board/game/{gameId}/move/{uci}`. Non-OK requests reject. The implementation consumes NDJSON and emits all newly encountered moves, including historical and own moves, not just the opponent's. Avoid echoing them back. `close()` aborts and clears listeners; stream failures are currently swallowed, so applications need their own recovery policy. No authenticated run was performed here.
- Treat tokens as secrets: do not put them in source, URLs, diagnostic output or persisted board-session objects. The existing library README describes the expected `board:play` scope; verify platform requirements before shipping.
- `new ChessComPlatform({boardElement?,flipped?,clickHoldMs?})` uses DOM pointer-event automation, **not an HTTP move API**. It needs access to the actual target DOM; a standalone app at another origin cannot provide that. It is fragile, carries terms/account risks, and is not an authenticated-play feature of the current web app. Use only with authorization. See the [existing warning](README.md#chesscom-dom-automation--read-this).

## Verification and remaining limits

`pnpm test` runs protocol/core tests; `pnpm --filter @chess-board-link/web-test test` includes the Mock end-to-end event-flow tests. `pnpm typecheck`, `pnpm build`, `pnpm build:app` check types and production artifacts.

The web app persists `cbl.sessions.v1` (board configuration, device identity, FEN/PGN) and `cbl.active.v1` in localStorage, not in Chrome extension storage. Source: [`boardStorage.ts`](../../apps/web-test/src/boards/boardStorage.ts). Restoring FEN does not restore move history/repetition state. Existing general reconnect/tab-switch behavior and Stockfish availability are not certified by the Mock demo tests. Hardware reports in older protocol notes were not repeated during this work.
