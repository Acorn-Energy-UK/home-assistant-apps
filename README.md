# Acorn Energy Setup 0.3.0 · engineering preview

For a local HA OS pilot copy the acorn directory to /local_apps/acorn using Terminal & SSH or the local_apps share. Older hosts may call the directory /addons. Use the local apps directory already mounted by Supervisor. In the app store choose Check for updates, select Acorn Energy Setup under Local apps, install, start and open the web interface. Allow time for the local image build. See acorn/DOCS.md. No host port is exposed.

For distribution host the contents of this folder at the root of an approved Git repository. Add that URL in the Home Assistant app store repositories menu. The zip itself is not a repository URL. Do not distribute until verified on clean HA OS installations.

Run node --test test.mjs ui.test.mjs engine.test.mjs with Node 24. No npm dependencies. The UI harness exercises form handlers without a browser. Docker builds use the official Node base. Test on amd64 and aarch64, ingress authentication, upgrade, backup restore, lost connectivity, renamed devices and removal before release. Review the broad Core permission and restrict the panel to trusted households.

This is a local onboarding and observation app. It reads forecasts from an existing Acorn engine through Home Assistant. It does not include the proprietary planner, sign-in, payment or device drivers. Local preferences do not update engine schedules. No battery control is included. Do not install this preview expecting it to optimise a new home on its own.
