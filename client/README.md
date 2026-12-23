# AlphaArk Client

Windows PC host and mobile companion for the repository's `live/` model API.

## What it does

- Registers multiple compatible `attn` checkpoint versions.
- Copies imported checkpoints into an application-managed immutable revision and records a combined SHA-256 fingerprint.
- Starts `live/server.mjs` with the selected `--net` path, waits for `/health` and `/v1/info`, and runs a small `/v1/decide` smoke test.
- Rolls back to the previous model when a candidate cannot load or fails compatibility checks.
- Discovers valid `attn` checkpoints in the workspace model directories (model repo `models/`, `alpha-ark-v031/models/`, plus `CLIENT_MODEL_DIRS`), one-click imports them, and removes inactive imported versions.
- Reads `arknights-live` sidecar match records (`records/*.jsonl`, default `%APPDATA%\arknights-live\records` or `AK_RECORDS_DIR` / `AK_DATA_DIR`, overridable via the `akLiveRecordsDir` setting) **read-only** on the new 对局记录 page: capture count, latest match time/version/seat, frame count, duration and interrupted flag. Remote phones only receive redacted summaries (no local paths or file names).
- Runs `live-exec/bridge.mjs` in dry-run by default. The bridge is started with `--fail-closed`, so an unavailable model does not submit the legacy `end` fallback.
- Provides a narrow, token-protected Host Gateway for the PC UI and a paired phone companion. The model API and hub relay stay on loopback.

## Development

```text
npm install
npm run build
npm test
npm start
```

The Electron shell creates its state under the normal Electron `userData` directory. When `client/` lives inside this repository, the model API and default checkpoint are detected from the repository root (`models/econ-v0.3.1-cond/cur`; the legacy `models/econ-v0.3.0-cond/cur` and an `alpha-ark-v031/models/econ-v0.3.1` workspace checkpoint are also discovered). The original standalone layout with a sibling `publish/alpha-ark-cond` checkout is also supported. The runtime requires a compatible `Stronghold-Protocol` checkout; set it in Settings if the default location is not the pinned checkout used by the model API.

Headless model import (same registry the UI uses; `--activate` restarts and smoke-tests `live/server.mjs`):

```text
npm run model:import -- ../models/econ-v0.3.1-cond/cur econ-v0.3.1-cond net-254 --activate --data-dir .client-state
```

For a browser-only development shell, run `npm run build` and then `CLIENT_LOCAL_TOKEN=<local-test-token> npm run host` (Git Bash) and open the printed loopback URL. Enter that token in the desktop browser's local storage as `alphaark-device-token`. The PWA is intended for a phone only after the PC has enabled HTTPS LAN access and generated a one-time pairing link. An Android shell is scaffolded with Capacitor:

```text
npm run mobile:sync   # after installing Android platform tooling; creates/syncs android/
npm run mobile:open
```

The native shell still uses the same paired HTTPS Gateway; it does not run the model or ADB on the phone. Building the APK requires JDK 17+ and an Android SDK; set `JAVA_HOME` and `ANDROID_HOME` (or `android/local.properties`) before running `./gradlew assembleDebug` in `android/`.

## Safety defaults

- The UI starts in dry-run and never auto-arms a real session.
- `arm live` is only available in the PC UI; a paired phone can pause or stop but cannot arm, switch models, import models, or edit settings.
- LAN mode requires a user-provided TLS certificate and private key. Do not expose the port to the public internet; use a private LAN or the user's own VPN.
- Pausing this client stops the bridge process, but does not stop a separately managed hub or game process.

The client does not include the external hub source. Configure an existing local hub/relay through Settings.
