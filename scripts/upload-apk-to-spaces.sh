#!/usr/bin/env bash
# Upload an Android APK to DigitalOcean Spaces, next to the desktop installers.
#
#   scripts/upload-apk-to-spaces.sh path/to/app.apk
#
# Replaces the one public copy, apps/hondukash-mobile.apk, the stable link the
# website points at. It is served with no-cache so a new upload shows at once.
#
# Needs the AWS CLI and these values, in the environment or in .env.local
# (git-ignored), the same Spaces keys the desktop release workflow uses:
#   SPACES_ACCESS_KEY_ID, SPACES_SECRET_ACCESS_KEY
#   SPACES_BUCKET  (default: hondukash)
#   SPACES_REGION  (default: sfo3)
set -euo pipefail

cd "$(dirname "$0")/.."

apk="${1:-}"
if [[ -z "$apk" || ! -f "$apk" ]]; then
  echo "usage: $0 path/to/app.apk" >&2
  exit 1
fi

if [[ -f .env.local ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env.local
  set +a
fi

: "${SPACES_ACCESS_KEY_ID:?Set SPACES_ACCESS_KEY_ID (in .env.local or the environment)}"
: "${SPACES_SECRET_ACCESS_KEY:?Set SPACES_SECRET_ACCESS_KEY (in .env.local or the environment)}"
bucket="${SPACES_BUCKET:-hondukash}"
region="${SPACES_REGION:-sfo3}"
key="apps/hondukash-mobile.apk"

AWS_ACCESS_KEY_ID="$SPACES_ACCESS_KEY_ID" \
AWS_SECRET_ACCESS_KEY="$SPACES_SECRET_ACCESS_KEY" \
aws s3 cp "$apk" "s3://${bucket}/${key}" \
  --endpoint-url "https://${region}.digitaloceanspaces.com" \
  --region "$region" \
  --acl public-read \
  --content-type application/vnd.android.package-archive \
  --cache-control no-cache \
  --only-show-errors

echo "https://${bucket}.${region}.cdn.digitaloceanspaces.com/${key}"
