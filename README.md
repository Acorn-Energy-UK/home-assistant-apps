# Acorn Energy Setup · 0.6.0 pilot

Discover heating, cooling and hot water devices in Home Assistant, match them to rooms and check temperature readings. If your home already runs an Acorn engine, you can also view its forecasts.

**Observation only.** This app leaves your existing schedules and controllers in charge. It sends no device commands and cannot control your battery. The optimisation engine is separate.

## Install on Home Assistant OS

[![Add the Acorn Energy repository to Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FAcorn-Energy-UK%2Fhome-assistant-apps)

1. Select the button above and confirm **Add** in your Home Assistant instance. Alternatively, add https://github.com/Acorn-Energy-UK/home-assistant-apps under **Settings → Apps → Install app → Repositories**.
2. Choose [Acorn Energy Setup](https://my.home-assistant.io/redirect/supervisor_app/?app=3b7ae615_acorn_setup) and select **Install**. Allow time for the first build.
3. Select **Start**, then **Open Web UI**. Select **Suggest matches** and check each device, room and emitter. Separate shared cooling rooms with a comma.
4. Review your preferences and any engine mappings, then choose **Save and observe**. Refresh after five minutes to check your first readings.
5. Select **Read programmes** to review weekly temperatures and native cylinder timers. Check each match before exporting a draft. Unavailable devices retain their selections unless you remove them. Importing does not change any timer.

## Compatibility and privacy

This pilot targets amd64 and aarch64 with Celsius temperatures. Connect equipment to Home Assistant first. A successful match does not prove a device can accept commands. See the [setup and troubleshooting guide](acorn/DOCS.md) for limitations, missing data and removal.

Home Assistant grants broad Core API access. The app uses fixed read-only queries and keeps its profile and rolling seven-day sample history locally. Only give trusted people access. No separate network port is exposed.

## Development

Run `node --test test.mjs *.test.mjs` with Node 24. The GitHub workflow runs the tests and builds the app image.

For the latest test and image build results, see [Acorn pilot checks](https://github.com/Acorn-Energy-UK/home-assistant-apps/actions/workflows/test.yml).
