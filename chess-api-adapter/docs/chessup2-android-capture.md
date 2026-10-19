# Capture official-app traffic for ChessUp 2 on Android

Use Android's Bluetooth HCI snoop log to observe the **official phone app ↔ ChessUp 2** connection. The browser recorder cannot capture that connection. This is a human-assisted preparation guide, not evidence that a capture has already run or that RGB/physical-position semantics are known.

## Current readiness

- Board model: ChessUp 2, owner report; exact firmware subsequently reported as Main 5.1.9 / Touch 0.1.1 / BB 1.1.0.
- Host ADB: 1.0.41, platform-tools 35.0.2; installed and runnable on macOS arm64.
- Latest owner-assisted readiness check: ADB exit 0, Galaxy A70 (`SM-A705FN`) connected and authorized alongside an emulator. Commands explicitly select the physical phone.
- Phone Android 11 / API 30; installed official app declares version 3.1.21 / code 123.
- The owner found/enabled HCI logging and restarted Bluetooth. Empty/null generic AOSP logging settings did not reflect usable recording: the explicitly consented report contained a complete-format BTSNOOP file.
- The agent opened Developer options but did not toggle settings or install/modify the app. The owner used the original app for an AI-game sequence and an Opera lesson; two separately authorized local bugreports were collected, with only their Bluetooth members extracted/analyzed.
- [First capture evidence and limitations](chessup2-hci-observations.md): `99 34 2c` guidance and matching move reports observed. [Learning-session follow-up](chessup2-learning-hci.md): `8B` lesson-mode exchange, `99` guidance, board reports, and three zero-filled `8D` frames; no arbitrary RGB or full physical-position-query API established.
- The ignored blank template remains at `temp/chessup-android/capture-preparation/session-template.json`; `galaxy-a70-readiness.json` is the earlier preparation snapshot, not the capture. Actual session evidence/integrity metadata lives under ignored `temp/chessup-android/captures/a70-20261019T125016Z/`.

## 1. Connect the phone, not the board, by USB

1. Keep the Android phone unlocked. Enable **Developer options → USB debugging** manually.
2. Connect the phone to this Mac with a data-capable USB cable.
3. Review and accept the phone's **Allow USB debugging?** RSA authorization prompt for this computer. Persistent “always allow” authorization is not required.
4. Ask the agent to check the connection. The bounded readiness command is:

   ```sh
   adb devices -l
   ```

   The phone must be listed as `device`, not `unauthorized` or `offline`. If multiple devices appear, select the intended phone explicitly; do not run subsequent commands against an arbitrary default. Once selected, commands use `adb -s "$SERIAL" ...`; keep the serial local, not in published reports.

No root, bootloader unlock, app patch, certificate bypass, wireless-debugging server or emulator is needed for this path. Do not run `adb root`, `adb shell stop`, or firmware-update commands.

## 2. Enable full HCI logging manually

1. Disconnect other Bluetooth accessories from the phone and close the browser/extension connection to ChessUp. The official app should be the only client of the board.
2. In **Developer options**, enable **Bluetooth HCI snoop log**. OEM wording varies; if a choice is offered, a filtered/privacy-only mode may omit the payloads we need.
3. Restart **Bluetooth** for the setting to take effect. This temporarily disconnects accessories; do it only when safe.
4. Open the official ChessUp app. Record the exact app version, Android version, phone model and board firmware version shown in its UI. If the app offers a firmware update, cancel it for this experiment.
5. Use a short local/offline game or lesson. Do not use a rated online game, submit credentials, or navigate account/profile pages during capture. An existing signed-in app need not be logged out merely for this test.

An always-on in-memory log is not equivalent to full HCI logging: Android's privacy-filtered record may omit personal payload data. Enabling the setting does not prove the resulting file contains complete ATT writes/notifications; that will be checked after collection.

## 3. Perform a short labeled sequence

Once readiness is confirmed, create a fresh session from the metadata template. Record UTC start/end times for every action, expected behavior and what the human actually saw. Phone and Mac clocks may differ: preserve both clock observations and the recording's own timestamps instead of assuming alignment. Wait a few seconds between actions.

| Action | Human operation in the official app / board | Record |
|---|---|---|
| A0 — baseline | Logging enabled, board not yet connected to the app | Clock observations and starting physical arrangement |
| A1 — connect | Connect the app to ChessUp 2; leave the starting position in place | Connection time and any unsolicited lights/notifications |
| A2 — color observation | Use an existing lesson/action that produces visible colors, if available | Exact lesson/action, named color and physical square(s), before/after; write `unavailable` if the app provides no suitable control |
| A3 — guidance | In an app-supported local mode, request one known legal guided move, then physically complete it | Requested move, light appearance, physical completion and app acknowledgement as separate observations; skip if that mode cannot request it |
| A4 — physical arrangement | In a disposable local session, move one known piece to a known square, observe the app, then restore it | Before/after physical arrangement and app response; do not label a tracked game position as a fresh sensor scan |
| A5 — stop | Disconnect from the board in the app and disable HCI snoop logging | End times and original logging setting restored |

Do not send guessed raw bytes or force a firmware/DFU mode. Not every official-app action necessarily produces a dedicated command. A packet near an action is only a correlation candidate until direction, characteristic, payload, timing and repetitions support the interpretation.

For colors, repeat one variable at a time only if the app exposes a safe way to do so: same square with a different visible color, or same visible color at a different square. Never invent unavailable UI controls. A lesson-wide pattern is still useful evidence if its physical result is documented accurately.

## 4. Retrieve only the required evidence

AOSP says most modern devices store HCI logs under `/data/misc/bluetooth/logs`. That directory is often inaccessible to a normal adb shell. This Samsung's consented report instead contained `FS/data/log/bt/btsnoop_hci.log`. OEM locations and retention differ: **do not assume an `adb pull` recipe works and do not escalate to root when it does not**.

Preferred retrieval order:

1. If the phone/OEM offers a Bluetooth-log-only export, have the owner export just that log.
2. Otherwise, inspect the selected device's available non-root export path with the owner present. A missing log or denied read is a limitation, not permission to bypass access controls.
3. If retrieval requires a full Android bug report, **stop for explicit scoped consent first**. A bug report can contain unrelated device/app identifiers, Wi-Fi/Bluetooth information and other sensitive diagnostics. Do not collect one automatically under general capture permission. The owner may instead extract the Bluetooth portion locally and supply only it.

AOSP documents extracting a snoop log from the text report with its `btsnooz.py` tool. The exact script and format must be reviewed when needed; it is not installed or executed by this preparation. A converted privacy-only report might still lack ATT payloads. Logcat alone is not a guaranteed replacement for HCI data.

Keep raw logs in ignored `temp/chessup-android/captures/<session>/`, never in Git or public uploads. Record original byte length and SHA-256 before decoding; preserve an untouched copy. A log may contain other connections even after accessory disconnection. Strip identifiers and unrelated traffic from any shareable analysis; do not edit the sole original.

## 5. Analysis acceptance criteria

Before implementing any new protocol behavior, establish:

- The log belongs to the actual official app / ChessUp 2 connection and stated firmware; neither the XAPK version nor its Nordic UART UUIDs alone prove that identity.
- HCI/ATT transport direction, connection/characteristic handles and full values are identified. Notifications, Write Requests and Write Commands are not interchangeable.
- MTU, fragmentation/reassembly and missing/truncated packets are accounted for; captured bytes are not assumed to be one whole application message per radio event.
- Color observations are tied to known squares/actions with unchanged inputs across repetitions. `0x8D` framing alone does not establish RGB channels or square order.
- Guidance write settlement, board acknowledgement and physical completion are distinguished.
- A physical-position response is proven as such rather than a cached/tracked game FEN.

Unsupported or missing proof stays explicit. The existing library's raw transport, handshake and behavior are not changed speculatively. See [static-analysis evidence](chessup-android-analysis.md) and [current integration limits](chessup-android-integration.md).

## Cleanup

Disable HCI snoop logging and restore the phone's previous Bluetooth/debugging configuration as appropriate. USB debugging authorizations can be revoked manually after the session; do not revoke unrelated authorizations automatically. Keep the capture short and local. No firmware change is part of this procedure.

## Sources

- [AOSP: verify and debug Bluetooth](https://source.android.com/docs/core/connect/bluetooth/verifying_debugging) — full HCI toggle, Bluetooth restart, typical log directory, privacy-filtered memory logs and bugreport extraction.
- [Android Developers: connect a hardware device](https://developer.android.com/studio/run/device) — USB debugging, ADB discovery and on-device RSA authorization.
