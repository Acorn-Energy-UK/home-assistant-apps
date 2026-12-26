# Acorn Energy Setup • pilot
Use Home Assistant OS on amd64 or aarch64 with temperatures in Celsius. Connect the equipment to Home Assistant first. This app reads Home Assistant entities and cannot pair manufacturer devices.

## First run

1. Start the app and open its web interface. Home Assistant supplies authentication. Never paste a token or manufacturer password here.
2. Choose Suggest matches. Check every selection against the manufacturer app. Acorn uses room assignments and operating modes. WundaSmart defaults to heating and MELCloud Home to cooling when those modes exist. Select the correct emitter type. Choose one physical device per role and room and a single measured cylinder. Leave virtual controllers skipped. Where a shared AC unit has one room in Home Assistant, add the other room names separated by commas. Review the room count before saving.
3. Choose a tariff and a daily ready time. These are preferences only. Off-peak can cross midnight.
4. Review and save. Return after five minutes and refresh to check sampling. Revisit after seven days to see ranges and missing samples. Samples cannot prove physical operation, and old readings can repeat. Check reporting times. No heating, cooling, cylinder, tariff or battery commands are sent.

## Acorn integration

An existing engine can publish forecast24 on sensor.acorn_engine_status. The app uses a second fixed read-only Home Assistant template. Map rooms by ID in the routine step. Automatic matching normalises spacing and case. Names that differ need explicit selection. Shared AC rooms keep separate forecasts. The single cylinder uses the engine water series. Check you have the correct cylinder before comparing. Changing mappings alone preserves observation history.

The monitor shows temperatures and targets one, three and six hours from issuance. Refresh to request the latest plan. If the engine is missing, unsupported, out of sync, more than 15 minutes old or more than two minutes ahead, local observation continues without forecasts. Gateway status comes from sensor.acorn_control_status. Recent Acorn Care counts come separately from input_text.acorn_care_live_control. These indicators do not prove physical equipment operation. No commands or schedule changes are sent back.

## Privacy and recovery

The Supervisor grants broad Core access. This build reads configuration with GET and submits a fixed read-only template to Home Assistant by POST to retrieve climate and water heater attributes, room, manufacturer and integration. It has no service-call route. It stores the profile and up to 2,016 samples in /data/setup.json and uses no third-party services. Restrict access to trusted users. Profile exports and backups can identify rooms. Clear local data from the monitor before transferring a device. Old backups may retain data.

The pilot excludes readings from suggestions and history if Home Assistant last reported over 30 minutes ago, the reporting time is missing or the clock is more than two minutes ahead. Slow integrations can trigger this warning even while healthy. The timestamp reflects Home Assistant reporting, which may repeat a cached device reading. A missing sample is never treated as zero. Retention is trimmed on each sample. Offline time is not backfilled.

If a device is excluded, check the integration, units, mode, measured temperature and target. Range-only targets need another adapter. Refresh if another session saved changes. Reconfiguring starts fresh history. Stop or uninstall the app to end sampling. Restore a Home Assistant backup to recover deleted samples.
