#!/usr/bin/env bash
# Test, package, upload, and submit Transcopy to the Chrome Web Store
# via the Chrome Web Store API v2 (Google Cloud service account).
#
# Credentials are read from a local chmod-600 JSON key file (never printed or committed):
#   1. $CWS_SERVICE_ACCOUNT_FILE
#   2. ~/.config/cloud.google.com/keranami-google-service-account.json
#   3. ~/.config/colluvio/cws-service-account.json
#
# Pass --cancel-pending to supersede an unreviewed submission already in PENDING_REVIEW.
set -euo pipefail

cd "$(dirname "$0")/.."

npm test
npm run build:chrome

version=$(node -p "JSON.parse(require('node:fs').readFileSync('package.json', 'utf8')).version")
zip_file="dist/transcopy-chrome-${version}.zip"

node scripts/cws.mjs submit "$zip_file" "$@"
