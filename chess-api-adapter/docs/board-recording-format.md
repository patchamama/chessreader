# Board laboratory recording format (v1)

The frontend lab and isolated ChessConnect capture export the same JSON envelope. A recording contains the complete events observed through its declared API hooks, not radio traffic or a claim of firmware coverage. Keep exports local: device identity and game data may be sensitive.

## Envelope

```json
{
  "format": "chess-board-recording",
  "version": 1,
  "runId": "example-run",
  "startedAt": "2026-10-18T00:00:00.000Z",
  "coverage": ["adapter events; tracked state, not live sensor queries"],
  "events": []
}
```

`coverage` states actual observation boundaries and known gaps. Events are append-only within a run. Export includes all events and payload bytes, independently of any grouped or truncated screen log. Starting a new run or clearing one requires an explicit user action; tab changes and removal never erase it. No silent sampling or ring-buffer truncation.

## Event fields

| Field | Contract |
| --- | --- |
| `source` | `adapter`, `chessconnect`, or `human` |
| `runId` | Matches the envelope |
| `sessionId` | Adapter lifetime or captured connection-context identity; not just board type |
| `realm` | App, page, worker, or content-script identity; distinguish contexts |
| `seq` | Increasing positive integer assigned by the exporter, across the run |
| `timestamp` | ISO timestamp when observed; not firmware time |
| `kind` | `io`, `connection`, `snapshot`, `confirmation`, or `error` |
| `phase` | `attempt`, `fulfilled`, `rejected`, or `observed` |
| `operation` | Human-readable API operation, such as `write`, `read`, `connect`, `setLeds` |
| `operationId` | Optional correlation identity; scope it to session/realm |
| `direction` | For I/O only: `sent` or `received` |
| `bytes` | For I/O payloads: complete copied array of integers 0–255; no display truncation |
| `details` | Optional structured context: board/device identity, state, errors, or confirmation fields |

Example I/O attempt:

```json
{"source":"adapter","runId":"example-run","sessionId":"chessup-1","realm":"app","seq":1,"timestamp":"2026-10-18T00:00:00.000Z","kind":"io","phase":"attempt","operation":"write","operationId":"chessup-1:write-1","direction":"sent","bytes":[33]}
```

A completed browser write is `fulfilled`, never firmware acceptance. A rejected operation records an error in `details` and remains associated with the attempt. For APIs without outcome telemetry, record the attempt only and state the gap in `coverage`; never fabricate completion. Received notifications are `observed`; reads may produce payloads when fulfilled.

## Human verification

A confirmation uses `source: human`, `kind: confirmation`, `phase: observed`, `operation: verify`. Its `details` contains separately labeled `expected` and `observed` strings plus `verdict: correct | incorrect | uncertain`. A button click is human-reported evidence, not an automated assertion or sensor measurement. Retain confirmations in the same export as the events they concern.

## Compatibility and safety

- Existing adapter `io` event counts and meaning must not change. Additive write-outcome observation must use a separate event and may add optional correlation metadata to the existing attempt; legacy listeners still receive one attempt per write.
- Recorders subscribe to existing adapter instances before connect and remain attached through teardown; they never pair or connect independently.
- ChessUp square state is tracked/inferred from the adapter game, not a fresh square query or LED readback. The safe command surface remains the existing public adapter API; no raw writes, inferred opcodes or parity experiments.
- Generated extension copies, browser downloads/profiles and captures stay under ignored project-local `temp/`. Do not overwrite originals, reuse personal profiles, upload captures or publish proprietary bundles.
- Library attempts/outcomes and extension wrapper operations may differ in detail; identical envelope shape does not imply identical observation coverage.
