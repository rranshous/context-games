# theclimb.site

Static site (Cloudflare Pages + R2) showing moments from concluded andnow runs.

- `bake/clip.ts` — clip baker (built to `dist/site-clip.mjs` by `npm run build`). Loads a checkpoint, replays, records a window into a gzipped clip; the format is described at the top of the file. `--scan` lists steps, the biggest bodies and the most crowded windows per step; `--jobs f.json` bakes many windows from one replay.
- `web/climb-clip.js` — the `<climb-clip src caption fps>` player, no dependencies.
- `web/demo.html` — demo page. Clips live in `runs/site/clips/` (untracked); `web/clips` links there.

View locally: `cd site/web && python3 -m http.server 8790`, then http://lilg:8790/demo.html
