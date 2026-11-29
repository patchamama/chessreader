# Inspect board audio, motion and Bluetooth together

The local laboratory groups original recordings, Whisper transcripts, motion snapshots and Bluetooth observations under a labeled analysis entry, such as `e2e4` or `Back / restore reference`. It observes evidence; it does not control the board or automatically infer BLE command meanings.

## Start locally on your Mac

From `chess-api-adapter`, using the existing Node/pnpm workspace:

```bash
# Once: isolated native toolchain/model, no global installation or device activation.
bash tools/multimodal-lab/setup-whisper.sh

# Terminal 1: private loopback backend. Adjust ADB_BIN to your SDK if needed.
ADB_BIN="$HOME/Library/Android/sdk/platform-tools/adb" node tools/multimodal-lab/api/server.mjs

# Terminal 2: opt-in frontend configuration; existing app scripts/config stay unchanged.
pnpm --filter @chess-board-link/web-test exec vite --config vite.multimodal.config.ts
```

Open **http://127.0.0.1:5180/multimodal.html** in Chrome/Edge. The API is on **127.0.0.1:5190**. These ports must be free; do not stop someone else's server to take them. Keep both terminals running, then stop your own processes with Ctrl-C. This local API is not included in GitHub Pages or another static deployment.

Whisper runs **in the Mac backend**, not in the browser. The setup uses native Metal-enabled whisper.cpp and a multilingual base model; the browser neither downloads an ASR model nor uploads speech to a cloud transcription service. Missing tools, unavailable models, denied permissions and failed saves are reported explicitly. See [native setup](../tools/multimodal-lab/README.md) and [API limits](../tools/multimodal-lab/api/README.md).

## Run one controlled observation

1. Click **Check backend / FFmpeg / Whisper / model**. Availability is not proof of a completed transcription; inspect the later result too.
2. Explicitly probe ADB. USB debugging must already be owner-authorized. The diagnostic lists named devices and actual models, including any emulator; it does not establish Galaxy identity from `available:true` alone. Use a dedicated session with only the intended phone attached/available. No logcat or bugreport is collected.
3. Create an analysis entry. Captures, delayed audio completion and failed-save retries remain pinned to that entry.
4. List browser-offered devices. If labels are hidden, the separate permission buttons disclose brief default-source activation and immediately stop it. Select your camera; an iPhone works only if macOS offers it as a webcam. No camera/mic starts on page load.
5. Start preview, place the camera steadily over the board, then start motion. The baseline and changed-frame snapshots save with timestamps and sampling settings. Tune the change threshold under stable lighting. A hand, shadow, exposure change or moved camera can count as motion; this is not a piece/square recognition system.
6. Select a microphone and explicitly record the phone's audible narration, or import an audio file. Browser microphone audio is not Android internal-output capture. Stop recording, await the save receipt, then transcribe retained audio with `es`, `en` or `auto`.
7. Import the matching Bluetooth JSON below, inspect original bytes/dates and compare with images/audio. Refresh/reopen the entry to confirm retained evidence. Resolve visible unsaved items before closing the page; memory-only failed uploads are not crash-durable.

## Import the Bluetooth logs already obtained

The JSON import supports:

- Existing **`chess-board-recording` v1** exports, with original run/session/operation/sequence, dates, directions, bytes and coverage retained.
- The **filtered ChessUp UART array** produced in the prior scoped HCI analysis: fields `handle`, `epoch`, `direction`, `snoop_timestamp`, `record_index`, `after_prior_file`, `ATT_opcode`, `attribute_handle`, `value`. Direction is `host_to_board` or `board_to_host`; value is hexadecimal. This is an import adapter for already filtered observations, **not a parser of arbitrary raw HCI traffic**.

Use the prior Bluetooth-only `learning-new-nus-frames.json` for the Opera lesson observations; its raw parent captures remain private under ignored `temp/chessup-android/captures/`. No new full phone report is needed to import an existing filtered file. Other/raw binary log formats can be retained as opaque originals without claiming to decode them. Do not import or publish an entire private bugreport as if it were Bluetooth-only evidence.

Selected JSON is sent as its original bytes, without browser parse/stringify. Btsnoop microsecond integers exceed JavaScript's safe integer range; exact decimal strings and the original JSON are retained. Displayed HCI ISO dates use the format's epoch conversion at millisecond precision; original microseconds remain in details. **No Samsung/OEM two-hour correction or cross-device alignment is applied.** A timestamp conversion is not proof that the HCI clock agrees with the microphone/camera clock.

## Read the evidence correctly

| Field/source | Interpretation |
|---|---|
| Browser camera/audio occurrence + relative time | Browser session wall and monotonic observations; shared domain only within that browser session |
| Server receipt | When the backend retained the record, separate from capture/phone time |
| Imported audio | Absolute capture time unknown unless independently established; file modification time is not used |
| Whisper segments | Audio-relative offsets; raw recognized text and native JSON retained, even when recognition is wrong |
| UART send/receive | Original filtered values plus uncorrected source clock; transport traffic does not prove move completion |
| Motion | Sampled RGB changes and original snapshots, not piece identities, FEN, RGB protocol semantics or exhaustive video |
| Analysis entry | A human-defined grouping, not proof of causal alignment between events |

Originals and journals live under ignored **`temp/multimodal-lab/data/`**. There is no deletion/overwrite API, remote hosting, automatic model download during transcription, second board connection or raw board-command endpoint. Local loopback/origin checks do not protect against other software running as your user; use a trusted browser environment and keep private media out of Git.

## Verification and observed limits

Deterministic HTTP/media tests distinguish mocks from hardware. A real UI/API/FFmpeg/Whisper roundtrip with a saved synthetic audio file and synthetic Chromium camera verified original-byte retention, baseline/change images, sent/received observations, retained transcript display after reload and exact data after server restart. It did **not** certify a physical camera, iPhone continuity, live microphone quality or Galaxy connectivity.

The initial cold native process took 13.627 s; one warm backend conversion/transcription measured 620 ms for a 3.928 s synthetic English clip. Neither is a browser comparison. The model confused “pawn” with “pond” and “Now” with “nor”; retain/review ambiguous speech rather than converting it into commands.

```bash
node --test tools/multimodal-lab/setup-whisper.test.mjs tools/multimodal-lab/api/*.test.mjs
pnpm --filter @chess-board-link/web-test test
pnpm --filter @chess-board-link/web-test exec tsc --noEmit
node tools/multimodal-lab/frontend-smoke.mjs
```

For the full native/UI probe, first provision Whisper and a saved synthetic fixture without using a microphone:

```bash
mkdir -p temp/multimodal-lab/verification
test ! -e temp/multimodal-lab/verification/synthetic-en.aiff && say -o temp/multimodal-lab/verification/synthetic-en.aiff 'Move the pawn from e two to e four. Now return the pawn to e two.'
ffmpeg -n -i temp/multimodal-lab/verification/synthetic-en.aiff -ar 16000 -ac 1 -c:a pcm_s16le temp/multimodal-lab/verification/synthetic-en.wav
node tools/multimodal-lab/integration-smoke.mjs
```

Do not overwrite an existing fixture blindly; `ffmpeg -n` refuses it. The probe needs ports 5180/5190 free, starts/stops its own isolated servers/browser, and retains only synthetic artifacts in a unique ignored verification directory. It never probes a real phone or activates physical AV. Build both frontend entries separately from the normal application output:

```bash
pnpm build:lib
pnpm --filter @chess-board-link/web-test exec vite build --config vite.multimodal.config.ts
```

Output is in ignored `temp/multimodal-lab/web-dist/`. See the [frontend guide](../apps/web-test/src/multimodal/README.md), [API contract](../tools/multimodal-lab/api/README.md), and [authorized task/evidence log](../odd/tasks/multimodal-board-lab.md).
