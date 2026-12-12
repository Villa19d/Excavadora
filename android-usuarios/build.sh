#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_SDK_ROOT:?Indica la ruta del Android SDK}"
: "${MANDO_KEYSTORE:?Indica la ruta al almacén de firma}"
: "${MANDO_KEY_ALIAS:?Indica el alias de firma}"
: "${MANDO_KEYSTORE_PASSWORD:?Proporciona la contraseña de firma mediante el entorno}"
export ANDROID_HOME="$ANDROID_SDK_ROOT"
bash ./gradlew assembleRelease testDebugUnitTest lintRelease --console=plain
build_tools="$ANDROID_SDK_ROOT/build-tools/35.0.0"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
unsigned=$(find build/outputs/apk/release -name '*-unsigned.apk' -print -quit)
[[ -n "$unsigned" ]] || { echo 'No se encontró la APK sin firma.' >&2; exit 1; }
"$build_tools/apksigner" sign --ks "$MANDO_KEYSTORE" --ks-key-alias "$MANDO_KEY_ALIAS" \
  --ks-pass env:MANDO_KEYSTORE_PASSWORD --key-pass env:MANDO_KEYSTORE_PASSWORD --out "$work/signed.apk" "$unsigned"
certificate=$("$build_tools/apksigner" verify --print-certs "$work/signed.apk")
expected=2859fec97082924edeba22a4840e9783fe45841f91caf9c2eb2f38dd2f7bf3df
grep -q "certificate SHA-256 digest: $expected" <<< "$certificate" || { echo 'Firma distinta de la original; publicación cancelada.' >&2; exit 1; }
"$build_tools/zipalign" -c -P 16 4 "$work/signed.apk"
output=../control-iot/assets/downloads/Mando-IoT-Usuarios-1.11.apk
cp "$work/signed.apk" "$output"
(cd "$(dirname "$output")" && sha256sum "$(basename "$output")" > "$(basename "$output").sha256")
