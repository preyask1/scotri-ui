#!/bin/sh
# Writes /config.json from the SCOTRI_UI_* environment when the container starts (src/auth/config.ts
# reads it), so one image serves any environment and any client's branding:
#   SCOTRI_UI_AUTH_MODE  local (Scotri's own username and password; the default when unset) or dev
#   SCOTRI_UI_APP_NAME   overrides the product name (unset: the engine's display name from
#                        GET /v1/auth/config, else Scotri)
#   SCOTRI_UI_LOGO_URL   an image shown in place of the Scotri mark: a path on this origin such as
#                        /brand/logo (the API's own logo route), or an https:// address the CSP allows
#                        (unset: the engine's logo, else the Scotri mark)
# The file goes to /tmp/scotri, which nginx serves at /config.json, so the web root can stay read-only.
# jq builds the JSON, so a value with a quote or backslash is escaped rather than breaking the file.
set -e
mkdir -p /tmp/scotri
jq -n \
  --arg mode "${SCOTRI_UI_AUTH_MODE:-local}" \
  --arg appName "${SCOTRI_UI_APP_NAME:-}" \
  --arg logoUrl "${SCOTRI_UI_LOGO_URL:-}" \
  '{authMode: $mode, appName: $appName, logoUrl: $logoUrl}' \
  > /tmp/scotri/config.json
echo "scotri-ui: sign-in mode ${SCOTRI_UI_AUTH_MODE:-local}, name ${SCOTRI_UI_APP_NAME:-from the engine}"
