#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."
app="$PWD/release/Stage.app"
dest="${1:-$PWD/release/Stage-mac-arm64.zip}"
if [[ -e "$dest" ]]; then
  echo "This archive already exists. Supply another output filename." >&2
  exit 1
fi
if [[ ! -x "$app/Contents/MacOS/Stage" ]]; then
  echo 'Build the Mac application first.' >&2
  exit 1
fi
/usr/bin/codesign --verify --deep --strict "$app"
/usr/bin/ditto -c -k --keepParent --sequesterRsrc --zlibCompressionLevel 1 "$app" "$dest"
/usr/bin/unzip -tq "$dest"
/usr/bin/shasum -a 256 "$dest"
