# Retain multimodal observations locally

This standalone, built-in Node API retains entries, original media/logs, Bluetooth observations and native Whisper transcripts. It does not connect to a board, activate a microphone/camera, collect bugreports/logcat, download models, or claim that transport fulfillment proves firmware acceptance.

## Quick path

From the `chess-api-adapter` project root, with a supported Node version:

```sh
node tools/multimodal-lab/api/server.mjs
```

The server binds **127.0.0.1:5190 only**, under `/api/multimodal`. Stop it with Ctrl-C. Run only one writer process per data root. No npm dependency or package changes are needed.

The parent-owned Vite server on port 5180 must proxy `/api/multimodal` to `http://127.0.0.1:5190` with **`changeOrigin: true`**. This preserves same-origin browser requests while presenting the expected backend Host. This API intentionally provides no permissive CORS configuration.

1. Create an entry with `POST /entries`, JSON `{"label":"e4 / observation"}`.
2. Send events or raw media to that entry; keep the returned opaque IDs.
3. Explicitly request phone diagnostics or transcription when needed.
4. Inspect `GET /entries/:id` and download original bytes from its asset URLs.

All paths below are relative to `/api/multimodal`. Errors are JSON `{"error":"reason"}`. Successful structured responses are JSON; asset downloads return original bytes with an attachment disposition and their original MIME.

## HTTP contract

| Method / path | Input | Success |
|---|---|---|
| GET `/health` | None | 200 `{backend:"ready",ffmpeg:{available,error?},whisper:{available,error?},model:{available,size?,error?}}` |
| GET `/entries` | None | 200 `{entries:[{id,label,createdAt}]}` |
| POST `/entries` | JSON `{label}` | 201 `{id,label,createdAt,assets:[],events:[]}` |
| GET `/entries/:id` | Server UUID | 200 entry with assets and append-order events |
| POST `/entries/:id/events` | JSON event below | 201 saved event including server `id` and `receivedAt` |
| POST `/entries/:id/assets?kind=…` | Raw bytes, Content-Type, optional `x-original-name` | 201 asset metadata |
| GET `/entries/:id/assets/:assetId` | Server UUIDs | 200 immutable original bytes |
| POST `/entries/:id/bluetooth` | Complete recording-v1 JSON or evidenced filtered UART array | 201 `{asset,imported}` |
| POST `/entries/:id/transcriptions` | JSON `{assetId,language:"es"|"en"|"auto"}` | 201 transcript below |
| POST `/diagnostics/phone` | JSON `{entryId?:UUID}` | 200 `{available,devices,checkedAt,error?}` |

Event input:

```json
{
  "source": "motion",
  "kind": "change",
  "occurredAt": null,
  "clockDomain": "camera-monotonic",
  "relativeMs": 1250,
  "uncertaintyMs": null,
  "details": {"difference": 0.18}
}
```

Allowed sources: `human`, `motion`, `audio`, `bluetooth`, `phone`, `transcript`. Details must be an object. Optional relative/uncertainty milliseconds are finite and nonnegative (uncertainty may also be null). Unknown fields on structured commands are rejected; details retain arbitrary JSON annotations. JSON commands and events are bounded to 1 MiB, except recording imports, which use the upload limit.

### Media and privacy

The raw upload route accepts `kind=audio|motion|phone-log`, optional `capturedAt` (ISO8601 with timezone) and `clockDomain` (defaults to `unknown`). A missing capture time stays **null**, never replaced with receipt time. `x-original-name` is descriptive only, never a filesystem path. Metadata includes `id,kind,mimeType,size,sha256,receivedAt,capturedAt,clockDomain`.

| Kind | MIME allowlist |
|---|---|
| audio | `audio/wav`, `audio/x-wav`, `audio/webm`, `audio/ogg`, `audio/mp4`, `audio/mpeg`, `audio/flac` |
| motion | `image/jpeg`, `image/png`, `image/webp` |
| phone-log | `text/plain`, `application/json`, `application/octet-stream` |

Uploads must be nonempty, at most **64 MiB**, and finish within **15 seconds**. Media magic bytes must match the claimed type; this is not full codec validation. FFmpeg failures remain visible. Phone logs, including binary HCI logs or unsupported filtered JSON, are retained as opaque originals with `parser:"unsupported"`. No decoded traffic, sensor state or clock alignment is invented. Imported HTML/SVG is not an allowed media type. Downloads are attachment-only, no-store and nosniff, with a restrictive CSP.

### Recording v1, filtered UART and timelines

The import route validates the existing `chess-board-recording` v1 envelope, source/kind/phase sets, increasing sequence, source dates, direction and complete integer byte arrays, matching the existing recorder's validation meaning. Shared recorder helpers are unchanged. The exact received JSON bytes (including whitespace) are retained. Each observation becomes a Bluetooth event with the unchanged observation and coverage in details; its clock domain is `recording:<runId>`.

The same import endpoint accepts the previously extracted filtered ChessUp UART array (not raw binary HCI). Its strict fields are `handle,epoch,direction,snoop_timestamp,record_index,after_prior_file,ATT_opcode,attribute_handle,value`. The parser validates directions/ATT pairing, increasing record indices, handles, nonempty hex values and timestamp bounds before one atomic append. Original JSON bytes are retained with parser `chessup-filtered-uart-v1`; original btsnoop and Unix microseconds stay decimal strings so numbers beyond 2^53 are never rounded. ISO display converts only the btsnoop epoch, at millisecond precision, in a file-specific `hci-uncorrected` domain. No OEM/timezone correction or full HCI decoding is applied. Unsupported raw logs still use opaque retention.

Source timestamps and receipt timestamps remain separate. Events are returned in **receipt append order, not causal or cross-device chronological order**. Phone clock probes are observations only. There is no inferred HCI offset, no synthesized capture date, and no claim that fulfillment proves firmware acceptance. Speech is an annotation, not a BLE opcode or completed move.

## Native processes: trusted operator configuration only

| Environment | Default |
|---|---|
| `ADB_BIN` | `adb` on the server PATH |
| `FFMPEG_BIN` | `ffmpeg` on the server PATH |
| `WHISPER_BIN` | `<project>/temp/multimodal-lab/toolchain/whisper.cpp/build/bin/whisper-cli` |
| `WHISPER_MODEL` | `<project>/temp/multimodal-lab/toolchain/ggml-base.bin` |

Provisioning the native toolchain/model is outside this API. Browser requests cannot supply executable paths, model paths, output paths, ADB commands or raw board writes. Health probes the actual executables and model file; `available` does not mean a model has loaded successfully or hardware has been verified. Tool/model failures return explicit 503, not mock text. Do not claim speed improvements without measurements.

**Phone diagnostics are POST-only, explicit action.** Allowed commands are `adb devices`, then `adb -s <validated serial> shell getprop ro.product.model`, `getprop ro.build.version.sdk`, and `date +%Y-%m-%dT%H:%M:%S%z`. Every per-device command names its device, never an implicit default/emulator. Unauthorized/offline/missing devices stay visible; no logcat/bugreport endpoint exists. At most eight listed devices, one active diagnostic, 5 seconds / 1 MiB output per child. A successful probe can report authorized non-Galaxy Android devices by their actual model; it does not fabricate a Galaxy identity. If entryId is supplied, the bounded result becomes a phone event with unknown occurrence time.

**Transcription uses stored audio only.** FFmpeg reads the original through stdin using an explicit demuxer and a pipe-only protocol allowlist (no media-driven network or filesystem reads), producing 16 kHz mono PCM. Some nonstreamable MP4 files may fail explicitly. Conversion is bounded to 60 seconds / 1 MiB child output and approximately 20 MiB decoded WAV (about eleven minutes). Reaching the decoded cap is rejected, not silently transcribed as a complete recording. Whisper runs `-m <trusted model> -f <generated WAV> -l <language> -oj -of <generated basename>` with 120 seconds / 4 MiB child output. All child invocations use `shell:false` and SIGKILL on timeout; there is one active transcription per server.

The result includes `id,assetId,jobId,language,text,segments:[{startMs,endMs,text}],createdAt,durationMs,originalAssetId,timing`. Native JSON is retained as a separate immutable transcript asset, and one transcript event attaches the normalized result. Native offsets are **audio-relative milliseconds**, not absolute clock proof. `timing.capturedAt` remains null when unknown. `durationMs` measures this conversion/transcription run, not a benchmark or speech duration. Failed conversion, malformed native output or unavailable tools leave entry assets/events unchanged.

## Storage and failure model

Default private root: `<project>/temp/multimodal-lab/data` (project-ignored). Each entry has a private, exclusive-created UUID `.jsonl` journal. Every append contains the complete logical change: original bytes encoded losslessly as base64, asset metadata, and associated events. This avoids split artifact/event transactions and preserves immutable originals without overwrite/delete endpoints. Files are fsynced before acknowledgement; new-entry directory metadata is also synced. Reads and writes share one serialization queue, so concurrent HTTP requests cannot lose events or read half an in-process append.

Root components and final files reject symlinks; files are opened no-follow, validated as regular files with one hard link, and never named from user paths. New directories/files use 0700/0600 permissions. The root must be operator-owned and not concurrently changed by other local processes; this is a local diagnostic tool, not an OS sandbox or multi-process database. Loopback plus strict Host/Origin/cross-site checks is not authentication against other programs running as the same user.

A crash during append may leave a torn tail: the API reports storage failure and does **not** silently discard observations or repair/overwrite the journal. Operator recovery is outside this API. Journals are read in memory and grow without automatic retention/deletion; keep experiments appropriately sized. Native job directories retain converted audio and partial output even after failure for local diagnosis; they are private and not served by arbitrary-path endpoints. No automatic deletion, model download, rotation or publication occurs.

## Verification and review slices

From project root:

```sh
node --test tools/multimodal-lab/api/*.test.mjs
```

Tests use isolated synthetic `.test-data-*` directories under this API directory (ignored; retained rather than destructively cleaned), ephemeral loopback ports, and injected fake native runners. They cover public status/bodies, rejected-data invariance, durable reopening, concurrent events/reads, exact originals and recording imports, symlink refusal, actual HTTP upload timeout, exact native argv/limits, failure/timeout/malformed output, unsafe serials and ASR concurrency. The runner tests also execute real synthetic Node children to check literal argv/stdin, SIGKILL timeout, output overflow and nonzero exit; these are process-boundary checks, not native ASR evidence. They do **not** prove real Galaxy connectivity, real model inference, physical AV permissions, camera motion accuracy, or ASR performance. The parent owns real synthetic-file inference and frontend integration.

Suggested cohesive review slices (each retains its relevant tests/docs):

1. Durable entry/artifact/event API, HTTP trust boundary, recording imports and public HTTP tests (S1).
2. Allowlisted phone diagnostics and native transcription, failure/argv/concurrency tests (S1–S2).

No previous command is changed; a previous-code CLI differential is not applicable to this new isolated server.
