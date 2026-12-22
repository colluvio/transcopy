#!/usr/bin/env bash
# Submit the extension to addons.mozilla.org (listed channel) with web-ext sign.
#
# Credentials are read from a local file you create yourself; they are never
# printed, passed on the command line or stored in the repository. Lookup order:
#   1. $AMO_ENV_FILE
#   2. ~/.config/mozilla/developer_credentials.env
#   3. ~/.config/colluvio/amo.env
#
#   chmod 600:
#     WEB_EXT_API_KEY=user:12345678:123
#     WEB_EXT_API_SECRET=...
#
# The names JWT_ISSUER and JWT_SECRET (as AMO's key page labels them) also work.
#
# The first run creates the listing from amo/metadata.json. Later runs with a
# higher package version add a new listed version. --approval-timeout 0 means
# the script returns once Mozilla has accepted the upload; review continues
# on Mozilla's side (check with: node scripts/amo.mjs status).
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ -n "${AMO_ENV_FILE:-}" ]]; then
  env_file="$AMO_ENV_FILE"
elif [[ -f "$HOME/.config/mozilla/developer_credentials.env" ]]; then
  env_file="$HOME/.config/mozilla/developer_credentials.env"
else
  env_file="$HOME/.config/colluvio/amo.env"
fi

if [[ ! -f "$env_file" ]]; then
  echo "Missing $env_file. See docs/PUBLISHING.md (step 2)." >&2
  exit 2
fi
if [[ "$(stat -c %a "$env_file")" != "600" ]]; then
  echo "$env_file must be readable only by you: chmod 600 \"$env_file\"" >&2
  exit 2
fi

set -a
# shellcheck disable=SC1090
. "$env_file"
set +a
# AMO's API key page calls the pair "JWT issuer" and "JWT secret"; accept those names too.
export WEB_EXT_API_KEY="${WEB_EXT_API_KEY:-${JWT_ISSUER:-}}"
export WEB_EXT_API_SECRET="${WEB_EXT_API_SECRET:-${JWT_SECRET:-}}"
unset JWT_ISSUER JWT_SECRET
: "${WEB_EXT_API_KEY:?WEB_EXT_API_KEY is not set in $env_file}"
: "${WEB_EXT_API_SECRET:?WEB_EXT_API_SECRET is not set in $env_file}"

npm test
npm run lint

npx web-ext sign \
  --source-dir dist/firefox \
  --artifacts-dir dist/signed \
  --channel listed \
  --amo-metadata amo/metadata.json \
  --approval-timeout 0
