#!/usr/bin/env bash
# Usage: tools/make_video.sh raw-recording.mov [out.mp4]
# Scales the screen recording to 1080p and appends 6 s of the measured-results card.
set -euo pipefail
IN="$1"; OUT="${2:-tab-session-saver-demo-final.mp4}"
CARD="$(dirname "$0")/../docs/results-card.png"
ffmpeg -y -i "$IN" -loop 1 -t 6 -i "$CARD" -f lavfi -t 6 -i anullsrc=r=48000:cl=stereo -filter_complex "\
[0:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=black,fps=30,format=yuv420p,setsar=1[v0];\
[1:v]scale=1920:1080,fps=30,format=yuv420p,setsar=1[v1];\
[0:a]aresample=48000,aformat=channel_layouts=stereo[a0];\
[v0][a0][v1][2:a]concat=n=2:v=1:a=1[v][a]" \
  -map "[v]" -map "[a]" -c:v libx264 -crf 20 -preset medium -c:a aac -b:a 160k -movflags +faststart "$OUT"
echo "Wrote $OUT"
