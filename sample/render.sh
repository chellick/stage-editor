#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .work/cache
clang++ -Wno-logical-op-parentheses -Wall -std=c++20 -O3 -ffast-math -pthread sample/orbit.cpp -o .work/cache/orbit
if [[ "${1:-}" = preview ]]; then
 .work/cache/orbit 1 1440 0 | ffmpeg -loglevel error -f rawvideo -s 1440x810 -pix_fmt rgb24 -i - -frames:v 1 -y .work/orbit-preview.png
else
 .work/cache/orbit 240 1920 0 | ffmpeg -loglevel error -f rawvideo -s 1920x1080 -framerate 30 -pix_fmt rgb24 -i - -pix_fmt yuv420p -vcodec libx264 -movflags +faststart -threads 5 -preset medium -crf 18 -g 60 -y sample/Orbit.mp4
fi
