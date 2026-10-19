# ChessUp 2: first official-app HCI observation

The original Android app sent the already-recovered move-guidance packet to a physical ChessUp 2. The capture also contains move reports understood by the existing library. **RGB encoding and arbitrary physical-position reads remain unproven.** No APK or firmware was modified.

## Hardware and scope

| Component | Version/source |
|---|---|
| Board | ChessUp 2, owner report |
| Firmware | Main 5.1.9; Touch 0.1.1; BB 1.1.0, owner report |
| Phone | Samsung Galaxy A70 / SM-A705FN; Android 11 / API 30, ADB |
| App | `com.bryghtlabs.chessup`, 3.1.21 / code 123, ADB |
| Session | `a70-20261019T125016Z` |

The owner enabled HCI logging and restarted Bluetooth. Generic AOSP properties remained inconclusive, but the consented Android bugreport contained `FS/data/log/bt/btsnoop_hci.log`. The three usual direct-read paths were not readable or absent; this did not mean logging was unavailable.

The full report remains local and ignored by Git. Only the Bluetooth member was extracted for traffic analysis. No other app diagnostics were opened. Raw logs, device identifiers and opaque initialization payloads are not published here.

## Integrity and transport checks

| Artifact | Bytes | SHA-256 |
|---|---:|---|
| Local bugreport ZIP | 24,889,528 | `4df542431cd87069fd556fd3d960ff90ac925f0e2d1ce66fafdf774939c415e2` |
| Original extracted HCI | 80,392 | `06197de3fa320679984b1c2f62bbb07c7c2efd8fa46df491750060d4e99cbad8` |

- Bugreport collection exited 0. Extraction preserved the original Bluetooth bytes; ZIP member CRC and BTSNOOP signature/version/datalink checks passed.
- BTSNOOP v1 / H4 datalink 1002: 1,431 records, no included/original-length truncation, cumulative drop counters zero. These are file-level checks, not proof that recording covered every earlier action.
- HCI ACL/L2CAP parsing recovered 112 complete ATT PDUs on one connection handle, with no observed length/reassembly errors or unfinished streams. The other two ACL packets used L2CAP signaling CID 5.
- Discovery identified Nordic UART service `6e400001-b5a3-f393-e0a9-e50e24dcca9e`; write characteristic `6e400002-...` had value handle `0x0010`, notify characteristic `6e400003-...` had value handle `0x0012` in this connection. **Handles are session-local, not constants to add to the adapter.**
- Those UART attributes carried 15 host writes and 33 board notifications. All 15 UART writes used ATT Write Requests (`0x12`); ATT Write Responses (`0x13`) are transport settlement, not physical execution.

BTSNOOP timestamps decoded about two hours ahead of the host/phone UTC samples. The phone timezone was Europe/Berlin. This suggests an OEM/local-time offset but does not establish an exact event-time correction. The following timeline uses relative packet times only.

## Observed move sequence

The owner reported a game against the AI: white `e2e4`, AI reply `e7e6`, visible lights and an indication of the AI move on the physical board. Earlier moves outside a game produced no visible reaction; that does not imply no BLE traffic. The later phrase “e4-e6” remains ambiguous as a human description; colors, exact lit squares and physical black-piece execution were not independently confirmed.

Relative times below are measured from the captured `e7e6` guidance write:

| Relative time | Direction | UART value | Bounded interpretation |
|---:|---|---|---|
| -1.645 s | Board → app | `a3 35 04 01 04 03` | Existing public move parser returns `e2e4` |
| -1.641 s | App → board | `21` | Existing host move-ACK/poll byte; context follows the move report |
| 0 s | App → board | `99 34 2c` | Existing encoder produces these exact bytes for `e7e6` |
| +0.088 s | Board → app | `22` | Board response observed; do not equate this byte with physical completion |
| +34.176 s | Board → app | `a3 35 04 06 04 05` | Existing public move parser returns `e7e6` |
| +34.201 s | App → board | `21` | Host byte following the black move report |

A functional check through the existing built library's public `ChessUpProtocol` export exited 0: the guidance encoder matched the captured bytes, and the two notifications parsed as `e2e4` / `e7e6`. This was an artifact/protocol check, not a new implementation RED/GREEN cycle or a fresh library build.

This supports the recovered `0x99` command on the stated firmware in this active-game context and demonstrates a later matching board report. It does not establish automatic replay, all board modes, or an independent fresh sensor scan.

## Lights and remaining uncertainty

No UART write beginning with `0x8D` occurred in this capture. Four writes began with `0x10`: three identical seven-byte values before the move sequence and one ten-byte value after the black move report. These are candidates for further static analysis, not a proven RGB palette, square ordering or replacement for the existing LED API. Firmware-local touch feedback is another possibility that this sequence alone cannot separate from app-driven lights.

Do not infer arbitrary color control from visible lights, `0x99` guidance or the existence of opaque light framing. Do not send guessed bytes to test an interpretation.

Remaining evidence:

1. Owner confirmation of exact colors/squares and the physical move sequence; actual action timestamps were not supplied.
2. A controlled app action that varies one visible color/square at a time, if such a control exists, with matched writes/notifications.
3. An explicit physical-position query after a deliberate arrangement change, rather than reconstructing a game from move reports.
4. Mode boundaries and replay pacing/completion beyond this one AI reply.

Any additional full-device report requires its own scoped privacy authorization; the permission recorded here was for this single session. APK instrumentation remains paused. Disable HCI logging when the owner is finished with the experiment, and restore the earlier Autofill logging setting if it was changed.

See [integration limits](chessup-android-integration.md) and the [capture runbook](chessup2-android-capture.md).
