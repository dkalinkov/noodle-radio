#!/usr/bin/env bash
# From .cache/test, first run node ../../tools/sampling/render.cjs full | tee logs.txt
set -euo pipefail
for i in 3 4 5; do
  cue=$(awk -v station="$i" '$1==station && $3==0{print 1920/$7}' logs.txt)
  ffmpeg -y -v error -f f32le -ar 32000 -ac 2 -ss "$cue" -i "full-$i.pcm" -t 25 \
    -af 'afade=t=in:st=0:d=0.07,afade=t=out:st=24.2:d=0.8' -ar 44100 -c:a pcm_s24le "$i.wav"
done
ffmpeg -v error -y -i 3.wav -i 4.wav -i 5.wav -filter_complex "[0:a][1:a][2:a]concat=n=3:v=0:a=1" \
  -codec:a libmp3lame -b:a 192k -metadata title="Lo-fi • Vaporwave • Techno Funk" -metadata album="Noodle Radio" \
  -metadata comment="$(cat ../../assets/samples/{credits,takes}.txt ../../assets/licenses/jtd.LICENSE)" "Three-voices.mp3"
ffmpeg -hide_banner -nostats -i "Three-voices.mp3" -af ebur128=peak=true -f null - 2>&1 |tail -15
