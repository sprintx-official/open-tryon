#!/bin/sh
# Build tryon-app.zip for the Colab notebook: the app code only, no data or model files.
# Usage: scripts/make_colab_zip.sh [output-path]   (default: ./tryon-app.zip)
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
case "${1:-tryon-app.zip}" in /*) OUT="${1:-tryon-app.zip}" ;; *) OUT="$PWD/${1:-tryon-app.zip}" ;; esac
STAGE="$(mktemp -d)"
mkdir "$STAGE/tryon-app"
cp -R "$ROOT/tryon" "$ROOT/web" "$ROOT/requirements.txt" "$STAGE/tryon-app/"
rm -f "$OUT"
(cd "$STAGE" && zip -qr "$OUT" tryon-app -x "*__pycache__*" "*.pyc" "*.DS_Store")
rm -rf "$STAGE"
echo "built $OUT"
