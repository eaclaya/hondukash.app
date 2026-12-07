#!/usr/bin/env bash
# Upload an Android APK to DigitalOcean Spaces, next to the desktop installers.
#
#   scripts/upload-apk-to-spaces.sh path/to/app.apk [version]
#
# Publishes two public copies under apps/:
#   apps/hondukash-mobile_<version>.apk   versioned, cached for a year
#   apps/hondukash-mobile.apk             stable "latest" link, not cached
#
# <version> defaults to expo.version in app.json.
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
  echo "usage: $0 path/to/app.apk [version]" >&2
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
version="${2:-$(node -p "require('./app.json').expo.version")}"

export AWS_ACCESS_KEY_ID="$SPACES_ACCESS_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$SPACES_SECRET_ACCESS_KEY"
endpoint="https://${region}.digitaloceanspaces.com"

upload() {
  aws s3 cp "$apk" "s3://${bucket}/$1" \
    --endpoint-url "$endpoint" \
    --region "$region" \
    --acl public-read \
    --content-type application/vnd.android.package-archive \
    --cache-control "$2" \
    --only-show-errors
  echo "https://${bucket}.${region}.cdn.digitaloceanspaces.com/$1"
}

upload "apps/hondukash-mobile_${version}.apk" "public, max-age=31536000, immutable"
upload "apps/hondukash-mobile.apk" "no-cache"
