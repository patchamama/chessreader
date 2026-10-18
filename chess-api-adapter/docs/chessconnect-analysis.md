# ChessConnect 5.9.1: evidence and reconstruction

This project reimplements board connectivity; it is not a complete clone of ChessConnect. REA performs static JavaScript reconstruction, not recovery of every original TypeScript source or proof of hardware compatibility. The reusable application contract is [the library API](../packages/chess-board-link/API.md).

## Inventory and provenance

| Artifact | Input / purpose | Reproduction and limits |
|---|---|---|
| `crxray/chessconnect-5.9.1/` | Original extracted extension; manifest version 5.9.1 | Local input, 83 files hashed before analysis; store/archive provenance not independently authenticated |
| `crxray/unpacked-chessconnect-beutify/` | Existing transformed 5.9.1 tree, including unpacked/deobfuscated modules | `crxray/src/beautify.js`, `src/deobfuscate.js`; original invocation and file-by-file equivalence unknown; not used as authoritative evidence |
| `reference/chessconnect-extension/` | Existing 6.0.3 reference | Described in `reference/README.md`; do not mix its protocol claims with 5.9.1 |
| `reference/chessconnect-5.9.1-beutify/` | Existing readable reference | Manifest says 5.9.1; previous transform invocation unknown |
| `reference/*instrumented/` | Previous dynamic-capture copies | See their CAPTURE-GUIDE.md; not executed in this analysis |
| `packages/chess-board-link/PROTOCOLS.md` | Previous board protocol notes | Mixes 6.0.3 extraction and 5.9.1/hardware reports; historical claims, not new observations |
| `temp/chessconnect-rea-*/` | New isolated evidence | Raw reports, logs, metadata, original hashes and freshly formatted code; ignored, never publish proprietary bundles |

## Reproduce the static run

Run from `chess-api-adapter`. Node must satisfy `^22.19.0 || ^24.11.0 || >=26.0.0`.
No global installation, MCP setup, root dependency changes or extension execution is needed.
The npm command downloads executable tooling; installation scripts are disabled.

```bash
mkdir -p temp
RUN=$(mktemp -d "$PWD/temp/chessconnect-rea-XXXXXXXX")
TARGET="$PWD/crxray/chessconnect-5.9.1"
git -C tools/rea rev-parse HEAD > "$RUN/rea-source-commit.txt"
node --version > "$RUN/node-version.txt"
npm --version > "$RUN/npm-version.txt"
find "$TARGET" -type f -exec shasum -a 256 {} \; > "$RUN/original-files.sha256"
find "$TARGET" -type f | sort > "$RUN/original-paths.txt"
mkdir -p "$RUN/home"
export HOME="$RUN/home" XDG_CONFIG_HOME="$RUN/home/config"
export XDG_CACHE_HOME="$RUN/home/cache" npm_config_cache="$PWD/temp/npm-rea-cache"
export npm_config_ignore_scripts=true
npm view rea-agents@6.7.0 version engines dist.integrity --json > "$RUN/rea-package-metadata.json"
# Stop if metadata fails or does not confirm 6.7.0 and a compatible engine.
npm exec --yes --package=rea-agents@6.7.0 -- rea --help > "$RUN/rea-help.txt"
npm exec --yes --package=rea-agents@6.7.0 -- rea analyze-javascript-application "$TARGET" --json > "$RUN/analysis.json" 2> "$RUN/analysis.stderr.log"
status=$?
printf '%s\n' "$status" > "$RUN/analysis.exit-code.txt"
# Stop on nonzero; valid JSON alone is not successful analysis.
python3 -m json.tool "$RUN/analysis.json" > /dev/null
shasum -a 256 -c "$RUN/original-files.sha256" > "$RUN/original-integrity-check.txt"
find "$TARGET" -type f | sort > "$RUN/final-paths.txt"
cmp "$RUN/original-paths.txt" "$RUN/final-paths.txt"
```

Checkout identity `36d156ff05f48f9f0b4c4abb8f7c899249a49ebf` and npm version `6.7.0` are distinct provenance facts. Neither proves that the published package was built from that commit. Content hashes and path comparison do not verify permissions or metadata.

## Observed run result

Run: `temp/chessconnect-rea-qjcId4TX/`; REA exit **0**, valid JSON (203,336,804 bytes). Evidence ID: `ev_a4c6981b701c83d326e8566d7d826f215dda23aee0599f3d1f78042376672360`.
REA reports **41 relevant files, 18 parsed JavaScript files, 151 modules, 268 findings, zero parse failures**. All 83 original content hashes and the file-path inventory match; all 31 collected manifest file references exist.

Coverage is **partial**. Inline JS in `Phoenix/phoenix.html:185` and `res/dgtlab.html:12` was not analyzed. The semantic graph is truncated at reported per-file (20,000) and global (100,000) node ceilings. Missing relationships are unknown, not absent. No larger rerun was needed to establish the documented session flow. npm also warned about the existing `verify-deps-before-run` project config; it did not fail the run. Raw stderr, package metadata/integrity, exit status and a compact `summary.json` remain in the run directory.

## Entry-point map (confirmed statically)

Evidence: original `crxray/chessconnect-5.9.1/manifest.json`, properties shown below.

| Manifest property | Role |
|---|---|
| `background.service_worker` | `dist/serviceworker.js`: Chrome message handling, session storage, offscreen sound/speech dispatch |
| `content_scripts` / `dist/background.js` | ISOLATED world, document_start on supported sites; despite its name, this is not the service worker |
| Other `content_scripts` | MAIN world site integrations: Chess.com, Lichess (+ lichesshack), Noctie, Chessiverse, ChessDojo, ChessMultimedia, configuration pages |
| `action.default_popup` / `options_ui.page` | `scripts/options/optiondlg.html` / `scripts/options/optionpage.html` |
| `permissions` | `storage`, `offscreen`; no declared nativeMessaging permission |
| `web_accessible_resources` | Offscreen HTML/JS, dialogs, sound and images exposed to the listed site matches |

`netrequestrules.json` contains allow rules, but this manifest does not declare a `declarative_net_request` ruleset. The service worker contains a `redirectTo` dynamic-rules branch despite lacking a declared declarativeNetRequest permission. Presence of that branch/file is not proof of successful redirection.

## One complete flow: persisted session retrieval

All references below use newly formatted files in the run directory, produced from **original** `dist/*.js` using existing `js-beautify@1.15.4`, `{indent_size:2}`, after removing the trailing inline `//# sourceMappingURL=` comment. This is formatting, not recovered symbol naming. Original code is on line 1; formatted lines must not be cited as original lines.

1. `background.formatted.js:7937–7946`, `getSessionData()`: waits for its channel, builds `{type:"getSessionData", senderTabId:this.tabId}`, and invokes `sendToBackend`.
2. `background.formatted.js:9210–9224`: the isolated-side message handler receives that type, calls `chrome.runtime.sendMessage`, and sends `{type:"getSessionDataReply",sessionData:...,senderTabId:...}` back over its port.
3. `serviceworker.formatted.js:211–225`: `chrome.runtime.onMessage` handles `getSessionData`, reads `chrome.storage.session.get({wasConnected:false})`, invokes the response callback, and returns `true` to keep the response channel open.
4. `background.formatted.js:7748–7749`, the `getSessionDataReply` branch, checks `senderTabId` and resolves the pending session-data promise. `sendToBackend` at lines 7931–7935 uses the BroadcastChannel configured at lines 7775–7779. `setSessionData` travels in the reverse direction to `chrome.storage.session.set(e.sessionData)` (worker lines 226–227).

Classification: **confirmed statically** as a candidate request/response chain, not observed in a loaded extension; bundle inclusion alone does not prove class instantiation. The storage default is `wasConnected:false`; the stored object is not a documented stable external API. There is no explicit rejection/timeout path in the shown retrieval promise: a missing reply can leave it pending. Do not turn this internal protocol into a public API guarantee.

Recreate the cited formatting without overwriting the target:

```bash
# RUN must still name your evidence directory.
export RUN
node --input-type=module <<'JS'
import fs from 'node:fs';
import { createRequire } from 'node:module';
const beautify = createRequire(import.meta.url)('./crxray/node_modules/js-beautify');
for (const name of ['background', 'serviceworker', 'offscreen']) {
  const text = fs.readFileSync(`crxray/chessconnect-5.9.1/dist/${name}.js`, 'utf8');
  fs.writeFileSync(`${process.env.RUN}/${name}.formatted.js`,
    beautify.js(text.split('//# sourceMappingURL=')[0], {indent_size:2}));
}
JS
```

Requires the already-installed `crxray/node_modules/js-beautify` version 1.15.4. Formatting removes the inline map comment only; it does not unpack modules or rename minified variables.

## Storage, network and limitations

- Options: `background.formatted.js:496–501`, `getOptions`/`saveOptions`, use `chrome.storage.sync.get(defaults)` and `.set(options)` on the extension path; native-wrapper paths use their own bridge. Defaults are in the constructor around lines 612–615. Treat token-related fields as sensitive; no credentials were extracted or published.
- Audio: `background.formatted.js:9249–9258` sends `playSound` with URL and volume; worker lines 228–240 forwards `playSoundOffscreen`; `offscreen.formatted.js:196–202` constructs `Audio` and calls `.play()`. This is dispatch evidence, not proof of successful audio playback.
- URL matches in the manifest establish injection scope, not HTTP API endpoints. No authenticated external API or hardware was exercised. Future app authors should consume the independent library API, not depend on extension internals.
- Dynamic execution remains deferred: only use a separate browser profile/copy when a concrete unanswered question justifies the extension's network and permission effects.
