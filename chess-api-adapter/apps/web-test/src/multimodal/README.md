# Inspect a private multimodal analysis entry

Use the opt-in configuration `pnpm --filter @chess-board-link/web-test exec vite --config vite.multimodal.config.ts` and open `/multimodal.html`. Start the API separately; see the [integrated local guide](../../../../docs/multimodal-board-lab.md). This standalone page retains camera motion snapshots, audio, native-backend transcripts and original Bluetooth observations under an analysis entry. Existing play/lab pages are unchanged. The parent integration owns Vite routing/proxy and backend startup; `/api/multimodal` must reach the local API on port 5190.

## Quick path

1. **Check backend / FFmpeg / Whisper / model**, then explicitly **Probe local Galaxy / ADB status**. Read the returned status; tests do not establish physical readiness. No model is downloaded by this page.
2. Load or create an entry with a move/observation label. All captured artifacts pin this entry, including delayed recorder stop callbacks and failed-upload retries.
3. List browser-offered devices. If IDs/labels are hidden, the separate permission buttons explicitly request brief default-source activation, immediately stop its tracks without retaining media, and refresh the list. Select the actual camera/microphone before capture. An iPhone is selectable only if the OS/browser offers it as a webcam.
4. Start camera preview and verify the live image. Start motion separately to retain its baseline; stop/restart motion to change threshold/sampling interval. Inspect saved images and metrics below the controls.
5. Explicitly record a selected microphone and stop to retain its original audio, or import an audio file. Use **Transcribe retained audio on backend**; choose `es`, `en` or `auto`. Missing native tools/model must fail visibly, never return invented text.
6. Import an existing recording-v1 JSON or the previously extracted filtered ChessUp UART array, or retain unsupported phone/raw-HCI logs through the opaque import. Files are sent as original bytes, never browser parse/stringified; large microsecond timestamps stay exact. Filter retained events by source and original text (direction, bytes or dates). Download originals when needed.

## What the evidence means

| Evidence | Meaning / limit |
|---|---|
| Camera preview | Current browser camera source; not phone readiness or chess recognition |
| Motion baseline/change | Mean absolute RGB pixel difference, normalized 0–1, compared with the last retained snapshot; alpha ignored |
| Sampling | 320px-wide analysis frames; configured interval is a minimum gap after frame encoding. Serial sampling avoids overlap but can miss changes between samples. No continuous/full-resolution coverage claim |
| Microphone | Explicit browser audio source, potentially hearing the phone speaker; no access to Android internal audio is implied |
| Transcript | Native-backend speech annotation with relative segment offsets, not a completed move or BLE instruction |
| Browser times | Wall-clock source occurrence plus monotonic `performance.now()` relative to the browser time origin; a random browser-session clock domain prevents accidental cross-session alignment |
| Imported media | Absolute capture time remains unknown. File modification date is not treated as capture date |
| Server receipt | Separate from source occurrence/capture; never used as a replacement capture date |
| BLE events | Original recording-v1 or filtered-UART observations, sent/received bytes/dates shown in details; transport settlement is not firmware success |
| Unknown clock/HCI | No guessed clock offsets or invented decoding; unrelated clocks are grouped and explicitly not aligned |

## Privacy, cleanup and save failures

- Loading/rendering this page does not enumerate/request devices, probe ADB, start recording or fetch a model. Every source/probe requires its labeled button.
- Capture and permission requests lock entry selection. Tracks, sampling timers and local preview object URLs are released on stop or component cleanup. Preview video/audio is never routed to a different selected entry.
- Each local artifact is uploaded automatically to its pinned entry. Failed bytes or timing events remain visible with retry controls; partial receipt IDs prevent re-uploading bytes when only a timing event failed. A successful save is not undone by a later refresh error.
- Failed artifacts offer local download and retry. In-memory failures are **not durable** across reload/closing; a before-unload warning covers active captures, pending saves/events and foreground operations. Stop, await confirmation and download unsaved work before leaving. A browser crash or forced navigation cannot be made durable by this page.
- Network failures after server commit are ambiguous: the API has no idempotency key. Refresh the entry before retrying an uncertain response to avoid duplicate append-only observations.
- Device serials, recordings and private logs remain local. Do not commit them. JSON validation errors remain visible; unsupported input is not silently reinterpreted as decoded BLE data.

## Verification and review slices

From the project directory:

```sh
pnpm --filter @chess-board-link/web-test exec vitest run src/multimodal
pnpm --filter @chess-board-link/web-test exec tsc --noEmit
node tools/multimodal-lab/frontend-smoke.mjs
```

The public-UI smoke probe launches its own ephemeral loopback Vite server and a fresh project-local Chrome profile with **synthetic** camera input and **mocked** HTTP. It verifies no automatic media enumeration/capture, explicit preview/stop cleanup, and navigation warnings while source timestamps are still saving after capture stops. Chrome must already be installed; the probe installs nothing and never touches a personal browser profile or physical media source.

Tests use fake HTTP, fake media/recorders, deterministic RGBA data and React static rendering. They do not request real permissions, enumerate hardware, record speech or establish native-ASR/browser/physical readiness. Interactive browser proof, actual backend seam/build checks and synthetic-file native ASR belong to parent integration.

Suggested cohesive review slices (keep tests with each behavior; ~400 lines is advisory):

1. HTTP contract and failed-artifact receipt/retry semantics (`api`, `artifacts`, their tests).
2. Explicit media ownership/timing, pixel motion and lifecycle (`capture`, `motion`, `media`, their tests; Risk item 2).
3. Standalone entry and explicit control UI (`CapturePanel`, `Lab`, `EntryView`, static UI tests, HTML/CSS and this guide; Risk item 2). This UI is a cohesive larger slice rather than compressed code to meet a line count.

Review source permission/cancellation races and late recorder callbacks first. No behavior here claims browser execution or real Galaxy/iPhone/Whisper availability merely because fake tests pass.
