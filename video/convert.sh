#!/usr/bin/env bash
# Converts every video/raw/*.webm to video/mp4/<same name>.mp4 (H.264, yuv420p, 30 fps) for iMovie.
# Uses the ffmpeg-static binary (root devDependency), or ffmpeg on PATH when that is missing.
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(cd .. && pwd)"

# Path from require('ffmpeg-static'). Empty when the package is not installed; "null" on platforms
# it has no binary for.
static="$(cd "$ROOT" && node -p "require('ffmpeg-static') ?? ''" 2>/dev/null || true)"
[ "$static" = "null" ] && static=""

if [ -n "$static" ] && [ -x "$static" ]; then
  FFMPEG="$static"
elif command -v ffmpeg >/dev/null 2>&1; then
  FFMPEG="$(command -v ffmpeg)"
else
  if [ -n "$static" ]; then
    echo "ffmpeg-static is installed, but its binary was not downloaded: $static" >&2
    echo "pnpm skips its install script unless allowed. Set 'allowBuilds: ffmpeg-static: true'" >&2
    echo "in pnpm-workspace.yaml, then run: pnpm rebuild ffmpeg-static" >&2
  else
    echo "No ffmpeg found. Run 'pnpm install' (ffmpeg-static), or install it with: brew install ffmpeg" >&2
  fi
  exit 1
fi
echo "Using ffmpeg: $FFMPEG"

shopt -s nullglob
files=(raw/*.webm)
if [ "${#files[@]}" -eq 0 ]; then
  echo "No videos in video/raw/. Record them first with: pnpm demo:record" >&2
  exit 1
fi

mkdir -p mp4
for f in "${files[@]}"; do
  name="$(basename "$f" .webm)"
  out="mp4/$name.mp4"
  echo "video/$f -> video/$out"
  "$FFMPEG" -hide_banner -loglevel error -y -i "$f" \
    -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p -r 30 \
    -movflags +faststart -an "$out"
done
echo "Done: ${#files[@]} file(s) in video/mp4/"
