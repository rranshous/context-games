#!/usr/bin/env python3
"""Delete local climb-run files that are safely in R2, and nothing else.

Scope: files directly inside runs/archive/climb7-s*/ and runs/bake/climb7-s*/ (the archive dirs
are hardlinks of the bake dirs). Each file maps to the R2 key runs/<run>/<name>, the key
upload.sh / upload-final.sh used. A file is deleted only when that key is in the bucket
theclimb-data with the same size AND an ETag equal to the file's MD5 (R2's ETag for a
single-part put), i.e. R2 holds these exact bytes. Anything else is kept and listed.

Dry run by default: prints what it would delete and keep. Pass --delete to delete.
Empty run dirs are removed afterwards with --delete; logs and other runs are untouched.
"""
import hashlib, json, os, re, sys, urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')  # runs/
BUCKET = 'theclimb-data'
DELETE = '--delete' in sys.argv

tok = re.search(r'oauth_token\s*=\s*"([^"]+)"',
                open(os.path.expanduser('~/.wrangler/config/default.toml')).read()).group(1)
def get(u):
    req = urllib.request.Request(u, headers={'Authorization': 'Bearer ' + tok})
    return json.load(urllib.request.urlopen(req))

acct = get('https://api.cloudflare.com/client/v4/accounts')['result'][0]['id']
remote, cur = {}, ''
while True:
    r = get(f'https://api.cloudflare.com/client/v4/accounts/{acct}/r2/buckets/{BUCKET}/objects?per_page=1000'
            + (f'&cursor={cur}' if cur else ''))
    for o in r['result']:
        remote[o['key']] = (o['size'], o['etag'].strip('"'))
    info = r.get('result_info') or {}
    if not info.get('is_truncated'): break
    cur = info['cursor']
print(f'R2 {BUCKET}: {len(remote)} objects')

def md5(p):
    h = hashlib.md5()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 22), b''): h.update(b)
    return h.hexdigest()

delete, keep, seen = [], [], {}  # seen: inode -> verdict, so hardlinked twins hash once
for top in ('archive', 'bake'):
    for run in sorted(os.listdir(os.path.join(ROOT, top))):
        if not run.startswith('climb7-s'): continue
        d = os.path.join(ROOT, top, run)
        for name in sorted(os.listdir(d)):
            p = os.path.join(d, name)
            if not os.path.isfile(p) or os.path.islink(p):
                keep.append((p, 'not a plain file')); continue
            st = os.stat(p)
            key = f'runs/{run}/{name}'
            if key not in remote:
                keep.append((p, 'not in R2')); continue
            size, etag = remote[key]
            if st.st_size != size:
                keep.append((p, f'size {st.st_size} != R2 {size}')); continue
            ok = seen.get(st.st_ino)
            if ok is None:
                ok = seen[st.st_ino] = (md5(p) == etag)
            if ok: delete.append((p, st.st_size, st.st_ino))
            else: keep.append((p, 'MD5 != R2 ETag'))

freed = sum(s for _, s, i in {i: (p, s, i) for p, s, i in delete}.values())
print(f'delete {len(delete)} files ({freed/1e9:.2f} GB freed, counting hardlinks once)')
print(f'keep   {len(keep)} files:')
for p, why in keep: print(f'  KEEP {os.path.relpath(p, ROOT)}: {why}')

if not DELETE:
    print('dry run: nothing deleted (pass --delete)'); sys.exit(0)
for p, _, _ in delete: os.remove(p)
for top in ('archive', 'bake'):
    for run in os.listdir(os.path.join(ROOT, top)):
        d = os.path.join(ROOT, top, run)
        if run.startswith('climb7-s') and not os.listdir(d): os.rmdir(d)
print(f'deleted {len(delete)} files')
