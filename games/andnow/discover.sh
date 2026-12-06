#!/bin/bash
# One round of discovery, in the background at low priority: scan each long run's newest
# checkpoint (./ecology.sh, one at a time), then list what has never been seen before
# (dist/novelty.mjs, which keeps its ledger in runs/<prefix>/ecology/known.json; PREFIX=ring1):
#   ./discover.sh            (seeds 1 2 3 4)
#   ./discover.sh 2 4
#   PAUSE=4 ./discover.sh    (stop seed 4's bake for the scans, for memory; none by default)
# The list goes to runs/<prefix>/ecology/new-<date>.md; the log to runs/<prefix>/discover.log.
cd "$(dirname "$0")"
prefix=${PREFIX:-ring1}; mkdir -p runs/$prefix/ecology
seeds=${*:-1 2 3 4}
# If memory is short, one bake (seed $PAUSE) stops for the scans and carries on from its newest
# checkpoint after them, whatever happens to the scans.
pause=${PAUSE:-}
(
  echo "--- start $(date): seeds $seeds"
  pid=$([ -n "$pause" ] && pgrep -f "dist/bake.mjs .*seed=$pause( |$)")
  if [ -n "$pid" ]; then
    echo "pausing seed $pause's bake (pid $pid) for the scans"
    kill $pid; while kill -0 $pid 2>/dev/null; do sleep 1; done
    trap './bake.sh $pause $prefix' EXIT
  fi
  FG=1 ./ecology.sh $seeds
  [ -n "$pid" ] && { ./bake.sh $pause $prefix; trap - EXIT; }
  out=runs/$prefix/ecology/new-$(date +%F-%H%M).md
  nice -n 19 node --max-old-space-size=8192 dist/novelty.mjs --dir runs/$prefix/ecology --prefix $prefix --out "$out" > /dev/null && echo "wrote $out"
  node dist/cards.mjs --dir runs/$prefix/ecology --prefix $prefix   # species notes for the viewer (each run's species.json)
  echo "--- done $(date)"
) >> runs/$prefix/discover.log 2>&1 < /dev/null &
echo "discovering in seeds $seeds (log: runs/$prefix/discover.log)"
