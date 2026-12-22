# Publishing Transcopy

Both stores get the same version, built from the same plain JS/HTML/CSS source in `extension/` (`manifest/base.json` plus `manifest/firefox.json` or `manifest/chrome.json`). To release: bump the version in `package.json` (and `package-lock.json`), update `CHANGELOG.md`, then publish on each store.

- [Firefox: addons.mozilla.org (AMO)](#firefox-addonsmozillaorg-amo)
- [Chrome Web Store](#chrome-web-store)

# Firefox: addons.mozilla.org (AMO)

The goal is a **listed** add-on, publicly available at addons.mozilla.org. Mozilla signs listed add-ons after submission and may review them before or after they become public.

## Credentials

AMO API credentials (JWT issuer + JWT secret from https://addons.mozilla.org/developers/addon/api/key/) stored in a `chmod 600` file outside the repository. The scripts check, in order:

1. `AMO_ENV_FILE` (if set)
2. `~/.config/mozilla/developer_credentials.env`
3. `~/.config/colluvio/amo.env`

Contents:

```dotenv
WEB_EXT_API_KEY=user:12345678:123
WEB_EXT_API_SECRET=<the JWT secret>
```

The names `JWT_ISSUER` and `JWT_SECRET` work too. `chmod 600` is enforced by the scripts. Never read, print, or commit this file (`*.env` is in `.gitignore`).

## Release steps

1. **Submit the listed version:**
   ```bash
   scripts/amo-submit.sh
   ```
   This runs `npm test` and `npm run lint` (which stages `dist/firefox`), then calls:
   ```bash
   npx web-ext sign --source-dir dist/firefox --artifacts-dir dist/signed \
     --channel listed --amo-metadata amo/metadata.json --approval-timeout 0
   ```
   No source-code upload is needed: the package is unminified source.

2. **Upload listing assets (icon, screenshots, privacy policy):**
   ```bash
   node scripts/amo.mjs listing
   ```
   Safe to rerun; screenshots are not duplicated. After regenerating screenshots (`npm run screenshots`), use:
   ```bash
   node scripts/amo.mjs listing --replace-screenshots
   ```

3. **Check review status:**
   ```bash
   node scripts/amo.mjs status
   ```

4. **Optional Developer Hub fields** (API cannot set support website): at https://addons.mozilla.org/developers/addons → Transcopy → **Edit Product Page** → Support website: `https://github.com/colluvio/transcopy/issues`.

## Notes

- **Android.** The extension targets Firefox for desktop only (`amo/metadata.json` lists only `firefox` compatibility). `web-ext lint` shows one warning about Firefox for Android versions; it can be ignored.
- **Data collection.** `manifest/firefox.json` declares `data_collection_permissions: { "required": ["none"] }`, which requires Firefox 140 (`strict_min_version: "140.0"`).

## Status (AMO)

| Date | Event |
|---|---|
| 2026-10-16 | v1.0.0 built, tested and released on GitHub as "Copy YouTube Transcript". |
| 2026-10-16 | Renamed to Transcopy; v1.0.1 released on GitHub. |
| 2026-10-16 | v1.0.1 submitted to AMO on the listed channel (https://addons.mozilla.org/firefox/addon/transcopy/). |
| by 2026-10-21 | v1.0.1 approved: add-on `public`, https://addons.mozilla.org/firefox/addon/transcopy/. |
| 2026-10-21 | v1.0.2 (video details) submitted on the listed channel; approved and `public`. |

# Chrome Web Store

Automated updates use the **Chrome Web Store API v2** with the existing Colluvio.org Google Cloud service account (`keranami-gcp-service-account@keranami.iam.gserviceaccount.com`), already linked to publisher `76ec8b5e-4dd4-4649-8c32-f61b312650ce` in the Chrome Web Store Developer Dashboard (reused from `keranami`).

Store IDs live in [chrome-web-store/metadata.json](../chrome-web-store/metadata.json). The service account JSON key lives outside Git (`chmod 600`), looked up in order:

1. `CWS_SERVICE_ACCOUNT_FILE` (if set)
2. `~/.config/cloud.google.com/keranami-google-service-account.json`
3. `~/.config/colluvio/cws-service-account.json`

## First-time item creation (one-time manual step)

Google's Chrome Web Store API v2 does **not** support creating a brand-new item programmatically; only updates to an existing item can be uploaded via API v2.

1. Run `npm run build:chrome` to produce `dist/transcopy-chrome-<version>.zip`.
2. Open the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) under the Colluvio.org publisher account (`76ec8b5e-4dd4-4649-8c32-f61b312650ce`) and click **+ New Item**.
3. Upload `dist/transcopy-chrome-<version>.zip`.
4. Fill in the Store listing, Privacy, Distribution, and Test instructions tabs from [chrome-web-store/listing.md](../chrome-web-store/listing.md) (using `chrome-web-store/store-icon-128.png`, `chrome-web-store/promo-tile-440x280.png`, and `store/screenshots/screenshot-{1,2,3}.png`).
5. Copy the assigned 32-character Extension ID into `itemId` (and `storeUrl`) in [chrome-web-store/metadata.json](../chrome-web-store/metadata.json) and commit it.
6. Submit for review from the dashboard.

## Subsequent releases (automated)

Once `itemId` is saved in `chrome-web-store/metadata.json`, no browser intervention is needed for new versions:

1. **Test, package, upload, and submit:**
   ```bash
   scripts/cws-submit.sh
   ```
   Pass `--cancel-pending` if a previous unreviewed submission is still `PENDING_REVIEW` and should be superseded.

2. **Check status:**
   ```bash
   node scripts/cws.mjs status
   ```

Listing copy and images live in [chrome-web-store/listing.md](../chrome-web-store/listing.md) and are edited in the Developer Dashboard only when store metadata changes.

## Status (Chrome Web Store)

| Date | Event |
|---|---|
| 2026-12-22 | Chrome build (`1.1.0`), Chromium smoke test (`npm run test:chrome`), store assets, listing copy, and API v2 scripts (`scripts/cws.mjs`, `scripts/cws-submit.sh`) added; publisher ID and service account reused from `keranami`. |
| 2026-12-22 | v1.1.0 submitted to the Chrome Web Store (`jmikclinefpaebhjdoplkfkkochdcolf`, https://chromewebstore.google.com/detail/jmikclinefpaebhjdoplkfkkochdcolf). Verified `state: PENDING_REVIEW` via `node scripts/cws.mjs status`. |
