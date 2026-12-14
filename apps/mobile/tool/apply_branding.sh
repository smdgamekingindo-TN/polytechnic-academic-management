#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

# Keep the visible product name consistent across generated native hosts.
if [[ -f android/app/src/main/AndroidManifest.xml ]]; then
  sed -i -E 's/android:label="[^"]*"/android:label="PAMS"/' android/app/src/main/AndroidManifest.xml
fi

if [[ -f windows/runner/main.cpp ]]; then
  sed -i 's/L"pams_mobile"/L"PAMS"/g; s/L"pams"/L"PAMS"/g' windows/runner/main.cpp
fi

if [[ -f windows/runner/Runner.rc ]]; then
  sed -i 's/"pams_mobile"/"PAMS"/g; s/"pams"/"PAMS"/g' windows/runner/Runner.rc
fi

if [[ -f linux/runner/my_application.cc ]]; then
  sed -i 's/"pams_mobile"/"PAMS"/g; s/"pams"/"PAMS"/g' linux/runner/my_application.cc
fi
