#!/bin/bash
# Start, or carry on, a forever Ring bake at low priority, in the background:
#   ./bake.sh <seed> [run name prefix, default ring1]
#   HEAP=12288 ./bake.sh 2   (the JS heap cap in MB, default 8192: a crowded world needs more)
#   EVERY=1000 ./bake.sh 2   (ticks between checkpoints, default 5000: saving the whole world every 1000 cost about half the time)
# A 64 MB young generation: most of a tick's garbage dies there instead of being promoted and
# swept by full collections (12% less CPU a tick at 98k bodies, ~100 MB more memory).
# It writes runs/bake/<prefix>-s<seed> (open it in the viewer's runs list) and logs to
# runs/bake-<prefix>-s<seed>.log.
cd "$(dirname "$0")"
s=${1:?usage: ./bake.sh <seed> [prefix]}; name=${2:-ring1}-s$s
mkdir -p runs/bake
# Drop file handles inherited from the caller (a flock'd script would otherwise hand its lock to the bake for good).
for fd in /proc/$$/fd/*; do fd=${fd##*/}; [ "$fd" -gt 2 ] && eval "exec $fd>&-" 2>/dev/null; done
echo "--- start $(date)" >> runs/bake-$name.log
setsid nice -n 19 ionice -c3 node --expose-gc --max-old-space-size=${HEAP:-8192} --max-semi-space-size=64 dist/bake.mjs "ring=1&season=0&tide=300&tideperiod=200000&w=climber,diver,hunter&seed=$s" forever --every ${EVERY:-5000} --out runs/bake/$name --resume >> runs/bake-$name.log 2>&1 < /dev/null &
echo "baking runs/bake/$name (log: runs/bake-$name.log)"
