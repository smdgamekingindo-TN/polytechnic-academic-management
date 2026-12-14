#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ ! -d android ]]; then
  flutter create --platforms=android --org edu.pams .
fi
bash tool/apply_branding.sh

KEY_PROPS="android/key.properties"
GRADLE_FILE="android/app/build.gradle.kts"

if [[ -f "$KEY_PROPS" ]] && ! grep -q "keyProperties" "$GRADLE_FILE"; then
  python3 - "$GRADLE_FILE" <<'PY'
import pathlib, sys
p = pathlib.Path(sys.argv[1])
text = p.read_text()
header = '''import java.util.Properties
import java.io.FileInputStream

val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("key.properties")
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(FileInputStream(keystorePropertiesFile))
}

'''
text = header + text
old_release = '''        release {
            // TODO: Add your own signing config for the release build.
            // Signing with the debug keys for now, so `flutter run --release` works.
            signingConfig = signingConfigs.getByName("debug")
        }'''
new_release = '''        release {
            if (keystorePropertiesFile.exists()) {
                signingConfig = signingConfigs.create("release") {
                    keyAlias = keystoreProperties.getProperty("keyAlias")
                    keyPassword = keystoreProperties.getProperty("keyPassword")
                    storeFile = file(keystoreProperties.getProperty("storeFile"))
                    storePassword = keystoreProperties.getProperty("storePassword")
                }
            } else {
                signingConfig = signingConfigs.getByName("debug")
            }
        }'''
assert old_release in text, "Expected default release block not found in build.gradle.kts"
p.write_text(text.replace(old_release, new_release, 1))
PY
fi

DART_DEFINE_ARGS=()
if [[ -n "${PAMS_API_URL:-}" ]]; then
  DART_DEFINE_ARGS+=(--dart-define="PAMS_API_URL=${PAMS_API_URL}")
fi

flutter build apk --config-only "${DART_DEFINE_ARGS[@]}"
(cd android && ./gradlew assembleRelease --no-daemon --console=plain)
ls -lh build/app/outputs/flutter-apk/app-release.apk
