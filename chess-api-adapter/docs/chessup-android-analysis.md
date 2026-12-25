# ChessUp Android interoperability evidence

ChessUp 3.1.21 can be inspected locally with REA/JADX without executing the app. This document separates artifact identity, recovered static behavior and hardware verification. Static evidence alone does not establish successful board control.

## Artifact identity

| Artifact | SHA-256 | Observation |
|---|---|---|
| Full XAPK, 98,680,896 bytes | `55af54b9a4f0efa174afc5b339896777b9fc543ab8b01bbca838313cd6a0e846` | 13 split APKs; matches the previously recorded Uptodown website hash |
| Smaller XAPK, 69,416,930 bytes | `a09fc90d7afeed8cd65415c50512cee69de95373b49304d24af1d53f88b484f6` | Base plus arm64, English and xxhdpi splits |
| Base APK, 52,823,957 bytes | `5a8beb080c8b80a02af30994a0e42ffc458b45df4c6983f079a80ec0c998be92` | Identical base APK in both containers |

The original files were copied, not modified. ZIP CRC checks passed for both XAPKs and the extracted base. The first file supplied as `chessup.apk` instead declared `com.uptodown` 7.41; it was not used for ChessUp analysis.

Manifest inspection, independently decoded from binary XML and then reported by REA:

- Package: `com.bryghtlabs.chessup`; version name `3.1.21`, version code `123`.
- Application: `com.bryghtlabs.chessup.ChessUpApplication`.
- Minimum SDK 29 (Android 10); target SDK 36.
- Bluetooth and Bluetooth Admin permissions through SDK 30; Bluetooth Connect and Scan permissions for newer Android versions.
- Required ABI/density splits: the extracted base is an analysis input, not a complete standalone installation.
- Two DEX files; REA reports 15,670 classes and 1,227 resources.

**Publisher authenticity is not independently verified.** A matching download hash establishes matching bytes, not the publisher's identity. REA's Android provider does not validate APK signatures. A separate check with the existing Android SDK `build-tools/35.0.0/apksigner verify --verbose --print-certs` exited 0: APK Signature Scheme v3 and the source stamp verify. The signer certificate SHA-256 is `4bb699704321133d2c584e5f6474bd6d36622ec92df4dde5cde916a8373297f4`. No independent official certificate fingerprint was available for comparison; the certificate's distinguished name alone is not publisher proof.

## Isolated toolchain

All downloaded tooling lives under ignored `temp/chessup-android/toolchain/`. No project dependency manifest or global tool configuration was changed.

| Tool | Selected version | Check |
|---|---|---|
| Node | 24.22.0 | Satisfies REA's declared `^22.19.0 || ^24.11.0 || >=26.0.0` |
| REA npm package | 6.7.0 | `--version` returned `6.7.0`, exit 0 |
| Existing Zulu OpenJDK | 17.0.15 | `java` and `javac` ran; `jdk.compiler` present |
| JADX headless MCP | 0.7.1 | SHA-256 checked against REA's pinned release metadata |

JADX JAR SHA-256:
`6e5eacf500b64292bfb73c49797c1958f6ee44646e43e868039ae7feb573ff75`.

The local source checkout is REA commit `36d156ff05f48f9f0b4c4abb8f7c899249a49ebf`. Analysis uses the **published 6.7.0 runtime**, not a build of that checkout. These identities are not interchangeable.

### Reproduce the tool setup

From the adapter workspace root, use a fresh destination when preserving an existing run:

```sh
mkdir -p temp/chessup-android/toolchain/rea \
  temp/chessup-android/toolchain/npm-cache \
  temp/chessup-android/analysis

npm --cache "$PWD/temp/chessup-android/toolchain/npm-cache" \
  view rea-agents@6.7.0 version engines dist.integrity --json \
  > temp/chessup-android/analysis/rea-package-metadata.json

npm --cache "$PWD/temp/chessup-android/toolchain/npm-cache" install \
  --prefix "$PWD/temp/chessup-android/toolchain/rea" \
  --ignore-scripts --no-audit --no-fund --save-exact rea-agents@6.7.0

curl --fail --location --max-time 240 \
  https://github.com/1013503897/jadx-headless-mcp/releases/download/v0.7.1/jadx-headless-mcp-0.7.1-all.jar \
  -o temp/chessup-android/toolchain/jadx-headless-mcp-0.7.1-all.jar

printf '%s\n' \
  '6e5eacf500b64292bfb73c49797c1958f6ee44646e43e868039ae7feb573ff75  temp/chessup-android/toolchain/jadx-headless-mcp-0.7.1-all.jar' \
  | shasum -a 256 -c -
```

Installation added 174 packages with lifecycle scripts disabled. npm warned about an existing `verify-deps-before-run` setting and deprecated `prebuild-install@7.1.3`. Installation did not run an audit; no claim of an audited dependency tree is made. Unrelated optional/native REA capabilities were not tested.

### Reproduce package and class inspection

Extract only the explicitly selected `com.bryghtlabs.chessup.apk` entry from the XAPK into a fresh local directory; do not blindly extract archive paths. Confirm its SHA-256 matches the table before analysis.

```sh
export REA_JADX_MCP_JAR="$PWD/temp/chessup-android/toolchain/jadx-headless-mcp-0.7.1-all.jar"
export REA_JADX_OPERATION_TIMEOUT_MS=600000
export REA_JADX_HEAP_MIB=4096
export REA_JADX_ACTIVE_PROCESSOR_COUNT=4
REA="$PWD/temp/chessup-android/toolchain/rea/node_modules/rea-agents/scripts/rea.mjs"
APK="$PWD/temp/chessup-android/extracted-variant/com.bryghtlabs.chessup.apk"

node "$REA" inspect-android-package "$APK" --json
node "$REA" search-android-classes "$APK" com.bryghtlabs --json
```

Both observed commands exited 0 with empty stderr. Outputs are retained locally as `temp/chessup-android/analysis/package.json` and `classes.json`, with corresponding `.exit` and `.stderr` files. The app-package filter returned 618 class-name rows; this does not mean all app behavior remains under that namespace after obfuscation.

REA Evidence records the original APK digest, actual engine JAR digest, bridge identity and producer replies. The JVM reported Java 17.0.15 and a 4 GiB maximum heap. One-shot commands own their analysis subprocess and join cleanup; the target APK is never executed.

## Recovered control path

All source references below are to **local derived output**, not original source line numbers. The identifiers are the obfuscated identifiers retained in this APK; descriptions are analyst interpretations.

```text
BleViewModel / BoardTestViewModel
  → oa.m0 marker interface, cast to oa.w1 repository
  → oa.w1.i(request, ...)
  → oa.f0.b(request, ...)
  → request.a() constructs byte[]
  → oa.f0.c(...) transports the bytes
```

`source-pass2/oa/w1.java:1900–1906` and `source-pass2/oa/f0.java:201–239` establish the request handoff. The large coroutine transport method contains decompiler warnings; its complete branching, fragmentation and retry behavior are not treated as recovered Java semantics.

| Behavior | Static observation | Local evidence under `temp/chessup-android/analysis/` |
|---|---|---|
| Guide a move | `[0x99, fromIndex, toIndex]`; coordinate index `a1=0`, `h8=63` | REA `move-packet.json`; `source-pass3/va/i.java:18–23`, `pa/c.java:133`; `source-pass4/a/a.java:534–536` |
| Set FEN | Opcode `0x66`; first four fields plus trailing space; halfmove byte and big-endian fullmove; prefixed by payload length | `source-pass3/va/o.java:18–20`; `source-pass4/ph/d.java:575–601` |
| Set FEN silently | Same serializer, opcode `0x6A` | `source-pass3/va/p.java:18–20`, `pa/c.java:135` |
| Live lesson lights | `[0x8D, ...opaqueLightBytes]` | REA `live-light-packet.json`; `source-pass3/va/h.java:19–21` |
| Live-light producer | Lesson hex strings become bytes; the format was later decoded on hardware, see [PROTOCOLS.md](../packages/chess-board-link/PROTOCOLS.md#lights-on-any-square-chessup-2) | REA `live-light-refs.json`; `source-pass5/vd/w1.java:92–101`; `source-pass6/.../LearnViewModel.java:647–659,1677–1685` |
| Touch-triggered lesson colors | Opcode `0x65`, item count, four 2-bit entries packed high-to-low per byte | `source-pass3/va/g.java:29–107`; `source-pass4/.../OnTouchLessonItem.java:77–96` |

Move guidance is not motorized piece movement and does not prove that a physical move has been completed. The existing FEN encoder's trailing space/counter representation agrees with the Android serializer. These observations do not justify changing the existing handshake, poll interval or ACK behavior.

### Color limits

The touch-triggered lesson palette maps CLEAR and RED to 0, CYAN to 1, GREEN to 2 and MAGENTA to 3. It is a distinct message family from live lights and from the previously documented ChessConnect bitmap/RGB encoders. Do not reuse this palette for `0x8D` or advertise arbitrary RGB control without tracing the live-light format and board mode/version requirements.

### Decompilation coverage and failures

REA class and selected packet-method requests exited 0 with empty stderr. For bounded whole-class inspection, an analysis-only `ExportClasses.java` driver used the **same pinned JADX JAR** directly, via its inspected public API (`javap`), without loading APK code into the application runtime. This driver and derived source remain under ignored local storage.

Export pass 1 (marker interfaces) returned 3 classes, no engine errors/warnings. Pass 2 returned 94 classes but reported **5 engine errors and 220 warnings**, despite process exit 0. Errors include `oa.w1.m`, `ta.s.i`, `BoardViewModel.r` and `fp.v1.collect`; complete decompilation is not claimed. Pass 3 returned 82 packet/model classes with no engine errors and 2 warnings. Later targeted producer/helper exports retain their own logs. Every completed export checks that the base APK SHA-256 remains unchanged.

The full bounded export inventory is below. Counts include classes JADX processes indirectly; these are engine diagnostics, not a claim that every selected class failed. Repeated exports are separate observations, not additional unique classes.

| Pass | Selected scope | Exported classes | Engine errors / warnings | Process exit |
|---|---|---:|---:|---:|
| 1 | Marker interfaces `oa.m0`, `oa.k0`, `ya.a` | 3 | 0 / 0 | 0 |
| 2 | `oa.*`, `ya.*`, two BLE view models | 94 | 5 / 220 | 0 |
| 3 | Packet/model packages `va.*`, `wa.*`, `pa.*`, `ua.*` | 82 | 0 / 2 | 0 |
| 4 | Coordinate/FEN helpers and lesson models | 5 | 0 / 6 | 0 |
| 5 | Two incoming live-light producer classes | 2 | 3 / 75 | 0 |
| 6 | `LearnViewModel` | 1 | 5 / 78 | 0 |
| 7 | Ordering comparator and flow wrappers | 3 | 4 / 87 | 0 |
| 8 | Multiplexed notification decoder `c1.i` | 1 | 8 / 159 | 0 |

The notification decoder identifies, among others, `0x67` BOARD_STATE, `0x6C` LESSON_BOARD_STATE, `0xB8` PIECE_TOUCH and `0xBB` RELEASE_TOUCH (`source-pass8/c1/i.java:216–263`). These names are useful investigation leads, not sufficient framing/fragmentation or physical sensor semantics for a new decoder. Touch-lesson ordering uses four-character move keys (`source-pass7/a4/f.java:80–83`, `source-pass4/a/a.java` method `s`); do not mistake it for a 64-square color array.

The raw artifacts are `source-pass*/`, `export-pass*.stdout`, `export-pass*.stderr`, `export-pass*.exit` and the REA JSON files. A successful process exit must not be confused with zero JADX errors or complete semantic recovery. No meaningful RED test applies to this extraction; artifact identity, structural checks and explicit coverage reporting are used instead.

## Emulator and capture feasibility

Earlier authorized host probes recorded Android SDK build tools and four AVD names: `Medium_Phone_API_35`, `Pixel_4a_API_33`, `Pixel_8_API_30_Android_11`, and `Pixel_API_35`. The earlier `adb devices -l` returned no devices; the command auto-started the local adb daemon. These are historical observations in the task log, not fresh readiness checks. Xcode's iOS simulator cannot run this Android APK.

The smaller XAPK supplies only arm64 native code and xxhdpi density. A future installation needs a compatible Android ABI/SDK and the complete matching split set; the full container also supplies armeabi-v7a. An AVD name alone does not establish its ABI or suitability. An emulator can help inspect Android behavior but does not establish a working connection to a physical BLE board. A capture path must first establish the actual device/board connection and then record its writes/notifications. No emulator installation, app modification, pinning bypass or adb Bluetooth capture was attempted here.

## Investigation boundary

The priority is tracing write construction and notification parsing for LEDs/colors, move guidance/replay, board position and physical events. No new packet should be implemented solely because its opcode or name appears in a string inventory.

Keep downloaded APKs, proprietary decompiled output and raw REA Evidence in ignored local storage. Commit only protocol observations, implementation, tests and documentation—not recovered application source or embedded credentials.

The existing library already has a ChessUp handshake, polling, move parsing and bitmap LED path based on prior ChessConnect/hardware work. Android findings must be compared with that behavior rather than replacing it speculatively. Existing raw-byte behavior must not be changed to parity encoding based on stale comments.

No emulator was started, app installed, authenticated service called, target code executed or firmware written for this analysis. Hardware behavior and authenticated online flows remain unverified by this run.
