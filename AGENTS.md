# transcopy: agent guide

Transcopy is a Firefox and Chrome MV3 extension that copies the transcript YouTube's panel shows to the clipboard, as plain text or with timestamps, plus a video-details header. It lives in a **public** repo, `colluvio/transcopy` (push over SSH), is listed on AMO as `transcopy` (ID `transcopy@colluvio.org`), has a Chrome Web Store build/publishing pipeline (`chrome-web-store/`), and is linked from colluvio.org. Not factory-managed. Plain JS/HTML/CSS: no framework, bundler or runtime dependencies.

## Read only what the task needs
- `CONTRIBUTING.md`: the guidelines below in full. It's short.
- `README.md` → "How it works" and "Limitations": the file roles and YouTube DOM findings.
- `docs/TESTING.md`: unit, e2e and manual checklist, with past results. `docs/PUBLISHING.md`: the AMO flow and its **Status** table (current release state).

## Map
- `manifest/`: `base.json` (shared), `firefox.json` (gecko settings), `chrome.json` (`minimum_chrome_version`). Version comes from `package.json`.
- `extension/content/`, injected on click via `activeTab` + `scripting`: `detect.js` (page/video identity, panel), `segments.js` (current and old layouts), `timestamps.js`, `metadata.js` (schema.org `VideoObject` in `#microformat`), `format.js`, `run.js` (orchestration and staleness checks).
- `extension/popup/`: `popup.js`/`.html`/`.css`, `clipboard.js`, `messages.js` (error texts). Uses `globalThis.browser ?? globalThis.chrome`.
- `test/`: node:test with jsdom fixtures and manifest/compliance checks. `e2e/chrome_smoke.py`: real Chromium against local fixtures. `e2e/run.mjs`: real Firefox against live YouTube.
- `store/screenshots/`: shared screenshots + composer. `amo/`: AMO listing text and metadata. `chrome-web-store/`: CWS listing text, metadata (`publisherId`/`itemId`), promo tile and store icon.
- `scripts/`: `manifest.mjs`, `build.mjs`, `amo.mjs`, `amo-submit.sh`, `cws.mjs`, `cws-submit.sh`, icon and screenshot renderers. `dist/` is gitignored.

## Commands
```sh
npm ci
npm run check        # npm test && npm run lint
npm run build        # dist/transcopy-firefox-<version>.zip and dist/transcopy-chrome-<version>.zip
npm run test:chrome  # Chromium smoke test against local fixtures (needs Python playwright + Chromium)
npm start            # web-ext run on the test video (Firefox)
npm run test:e2e     # live YouTube in Firefox; needs Firefox 140+, geckodriver 0.36+; YouTube often refuses automated sessions
```

## Rules
- Never copy partial or mismatched transcripts. Fail with an error code and add its message to `popup/messages.js`.
- Don't call undocumented YouTube APIs (`get_transcript`, `timedtext`). Read what the page shows.
- No network requests, analytics, remote code or new permissions. A permission change needs matching updates to `PRIVACY.md`, `amo/metadata.json` and `chrome-web-store/listing.md`.
- Release: bump `package.json` (and `package-lock.json`) and update `CHANGELOG.md`. Store submissions (AMO and Chrome Web Store) follow `docs/PUBLISHING.md` and are outward-facing: get the user's OK.
- Store credentials come from local `chmod 600` files outside the repo (`AMO_ENV_FILE` / `~/.config/mozilla/developer_credentials.env` / `~/.config/colluvio/amo.env` for AMO; `CWS_SERVICE_ACCOUNT_FILE` / `~/.config/cloud.google.com/keranami-google-service-account.json` / `~/.config/colluvio/cws-service-account.json` for CWS; see `docs/PUBLISHING.md`). Never read, print or commit them.
