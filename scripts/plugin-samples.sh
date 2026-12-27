#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."
dest="$PWD/.work/examples"
pin=03131bef561eb25ee2b704e3b39e40acc70330e0
sum=08075950c803d56baeb237f9aa4293410cc0dee633c5fa4e4197e872e8cee138
mkdir -p "$dest"
cd "$dest"
if [[ ! -f official.tar.gz ]]; then
 curl -fsSL --retry 3 "https://codeload.github.com/figma/plugin-samples/tar.gz/$pin" -o official.tar.gz
fi
echo "$sum  official.tar.gz"|shasum -a 256 -c -
tar -xzf official.tar.gz --strip-components=1 --include='*/LICENSE.md' --include='*/*.ts' --include='*/*.js' --include='*/*.html' --include='*/*.json'
cd ../..
node scripts/plugin-samples.cjs
