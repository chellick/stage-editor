#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."
cache="$PWD/.work/gf"
mkdir -p "$cache"
if [[ -f "$cache/packed/type.bin" && -f "$cache/packed/catalog.json" && -f "$cache/packed/index.json" && -f "$cache/packed/Font licenses.txt" && "$cache/packed/catalog.json" -nt scripts/catalog.py ]]; then
 exit 0
fi
id='ba5b6e57f9ba58c967fbe54dafb5eaa12fcc77c9'
sha='e87d7fa077455688194ccd7e13b40821ab8a10b628a5fa315944a1a8e2a5a607'
check_file() {
  [[ -f "$1" ]] && echo "$sha  $1" | shasum -a 256 -c - >/dev/null
}
archive="$cache/google-fonts.zip"
if ! check_file "$archive"; then
 curl -fsSL --retry 4 --connect-timeout 25 --max-time 2400 "https://codeload.github.com/google/fonts/zip/$id" -o "$archive.part"
 check_file "$archive.part" || { echo "Unexpected Google Fonts archive" >&2; exit 1; }
 mv "$archive.part" "$archive"
fi
if python3 -c 'import fontTools' 2>/dev/null; then
 python3 scripts/catalog.py
elif command -v uv >/dev/null; then
 uv run --isolated --with fonttools==4.60.1 python scripts/catalog.py
else
 echo 'Missing fontTools. Install fontTools, or build with STAGE_BASE_FONTS=1.' >&2
 exit 1
fi
node mac/tests/font-library.cjs
