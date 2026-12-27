#!/bin/sh
# Run from the Stage repository using system ffmpeg, ffprobe and the project's bun.
# --large adds ~1.3 GiB of generated test movies and two video decks for heavy.cjs.
set -eu
cd "$(dirname "$0")/../.."
. .tools/env
cd engine
mkdir -p scratch/media/large
(
cd scratch/media/large
generate_stage_fixture(){
  for last do :; done
  if [ ! -e "$last" ]; then ffmpeg -nostdin -loglevel error -n "$@"; fi
}
generate_stage_fixture -f lavfi -i 'testsrc2=s=1280x720:r=30:duration=5' -f lavfi -i 'sine=frequency=523.25:duration=5' -vf 'noise=alls=10:allf=t:all_seed=47' -threads 3 -c:v libx264 -preset ultrafast -crf 13 -g 30 -pix_fmt yuv420p -c:a aac -movflags +faststart base.mp4
generate_stage_fixture -f lavfi -i 'testsrc2=s=360x640:r=30:duration=2' -f lavfi -i 'sine=frequency=330:duration=2' -threads 2 -c:v libx265 -preset ultrafast -pix_fmt yuv420p10le -x265-params 'log-level=error:pools=2' -tag:v hvc1 -c:a aac phone.mov
generate_stage_fixture -display_rotation:v:0 90 -i phone.mov -c copy rotated.mov
generate_stage_fixture -i base.mp4 -t 2 -an -c:v copy muted.mov
generate_stage_fixture -i base.mp4 -t 2 -an -s 320x180 -c:v libvpx-vp9 -deadline realtime -cpu-used 8 silent.webm
generate_stage_fixture -i base.mp4 -vframes 1 -vf scale=320:-2 poster.jpg
generate_stage_fixture -i base.mp4 -t 1.8 -vf 'fps=8,scale=180:-2' sticker.gif
for ext in aac mp3 m4a flac wav; do generate_stage_fixture -i base.mp4 -vn -t 2 "music.$ext"; done
if [ "${1:-}" = '--large' ]; then
  for size in 100 500; do
    generate_stage_fixture -stream_loop -1 -i base.mp4 -fs "$((size*1024*1024))" -map 0 -c copy -movflags +faststart "clip-$size.mp4"
  done
fi
)
if [ "${1:-}" = '--large' ]; then
  for size in 100 500; do
    source_path=scratch/media/large/clip-$size.mp4
    duration=$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "$source_path")
    bun tests/helpers/export/large-media.ts "$size" "$duration"
  done
fi
