#!/usr/bin/env bash
set -euo pipefail

if ! command -v flutter >/dev/null 2>&1; then
  echo "Flutter SDK is required. Install Flutter and add it to PATH." >&2
  exit 1
fi

cd "$(dirname "$0")/.."
flutter create --platforms=android --org edu.pams .
bash tool/apply_branding.sh
