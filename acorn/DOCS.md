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

The Supervisor grants broad Core access. This build reads configuration with GET and submits a fixed read-only template to Home Assistant by POST to retrieve climate and water heater attributes, room, manufacturer and integration. The weekly review also reads schedule IDs, area IDs and supported water heater programmes through a fixed template. Its only Home Assistant service request is schedule.get_schedule. It reads all weekly helper programmes in batches, then returns schedule IDs and matched time blocks locally. Trusted users can inspect other schedules through the picker. It stores the profile and up to 2,016 samples in /data/setup.json and uses no third-party services. Restrict access to trusted users. Profile exports and backups can identify rooms. Clear local data from the monitor before transferring a device. Old backups may retain data.

The pilot excludes readings from suggestions and history if Home Assistant last reported over 30 minutes ago, the reporting time is missing or the clock is more than two minutes ahead. Slow integrations can trigger this warning even while healthy. The timestamp reflects Home Assistant reporting, which may repeat a cached device reading. A missing sample is never treated as zero. Retention is trimmed on each sample. Offline time is not backfilled.

If a device is excluded, check the integration, units, mode, measured temperature and target. For supported dual-limit thermostats select one primary role. Heating uses the low limit and cooling the high limit. Refresh if another session saved changes. Only new or changed mappings start fresh history. Stop or uninstall the app to end sampling. Restore a Home Assistant backup to recover deleted samples.


## Review imported schedules

After saving the profile, open Read programmes. Check every match, choose any missing sources and press Recheck selections. Export the draft locally if desired. Nothing is applied. Profile and draft exports contain identifiers. Reopening the importer reads fresh data and requires reviewing any manual choices again.

Home Assistant schedule helpers need weekly blocks with a numeric acorn_target, temperature or target_temperature field. The pilot accepts 5 to 35°C and whole-minute times. Uncovered intervals have no invented setback. The importer can recognise area or room names followed by _heat or _cool, with an optional acorn_week_ prefix. One shared cooler uses one schedule. A cylinder needs a time_program_dhw attribute with weekday lists of start_time and end_time in minutes. The native timer is separate from a ready-by target. Missing and ambiguous sources require review. The pilot reads up to 128 schedule helpers. It does not read manufacturer cloud accounts.

The commissioning panel requires 2,016 usable five-minute buckets in its rolling window and a recent reading for each selected device. Older samples may lack target evidence. Distinct reported targets are observations only. The app records a local fingerprint of the Home Assistant registry device ID when available. Existing profiles adopt the first healthy identity during migration. A changed registry ID pauses that device until you review it. Replacements that reuse both IDs or lack a registry identity cannot be detected reliably. Manually remove and re-add such devices before relying on new evidence. The simulation tests do not exercise hardware. This build never enables physical tests or takeover.


## Compatibility checks in 0.5.0

Home Assistant must expose a recent Celsius reading and a numeric target for each selected role. A supported low and high target pair can also be used with a compatible climate mode. A reversible unit with no clear primary role needs a choice. Existing heating and cooling schedules continue as before. The installer cannot pair equipment directly or certify native fallback.

If a previously selected device stops reporting, leave Keep selected. Its history remains within the rolling week. Other rooms continue sampling. Restoring its connection with the same identity resumes collection. Rescanning cannot recreate missing intervals. Removing a device, changing the mapped room, role, emitter or registry identity clears the affected column. For the final device, Clear profile removes all local history. Exported profiles can include registry fingerprints and room names. Keep them private.

## Adapter preview in 0.6.0

The registry chooses a unique highest-priority reader by integration and role. The Wunda, MELCloud and myPyllant readers use the standard Home Assistant temperature fields. Other devices can use the generic Celsius climate and cylinder readers. This does not establish compatibility with manufacturer write APIs. Profiles cannot supply executable plugins. Battery, inverter and Predbat entities are excluded.

A binding needs two distinct recent source reports to leave confirmation. A missing device, changed registry binding or stale report resets confirmation. The local API exposes a compact diagnostic and a replan suggestion on recovery. The separate optimiser is responsible for deciding whether it can act. A restart does not reset persisted evidence. Check the individual device readings before commissioning.

This connector has no physical command transport. Keep equipment on its existing controller.

Run the regression suite with Node 24 using `node --test test.mjs *.test.mjs`. Build from the acorn directory. Back up the app data before upgrading. To revert, restore the prior app and its matching data backup.
