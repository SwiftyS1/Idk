"""Compose finished renders into one text-free character sheet.
  python sheet.py [renders_dir] [out.png] [--width 3840]
Rows: hero + rig pose / front, side, rear at one common scale / close-ups. Missing shots are skipped and the row re-flows.
Optional renders_dir/shots.json, {"front": {"ortho_scale": 2.8}, ...}, corrects orthographic views shot at different scales."""
import argparse, json, os, sys
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
NAMES = {  # shot -> accepted file stems, first match wins
    'hero': ['hero', 'three_quarter'], 'rig': ['rig_pose', 'rigpose', 'rig', 'apose', 'neutral'],
    'front': ['front', 'ortho_front'], 'side': ['side', 'ortho_side', 'profile'], 'rear': ['rear', 'ortho_rear', 'back'],
    **{k: [f'close_{k}', f'closeup_{k}', k, f'cu_{k}', f'detail_{k}'] for k in ('face', 'eyes', 'horns', 'scales', 'claws', 'wing')}}
NAMES['eyes'] += ['close_eye', 'eye']; NAMES['wing'] += ['close_wings', 'closeup_wings', 'wings']
ORTHO = ('front', 'side', 'rear'); CLOSE = ('face', 'eyes', 'horns', 'scales', 'claws', 'wing')
BG = (238, 236, 233)


def find(d, shot):
    have = {}
    for f in sorted(os.listdir(d)):
        stem, ext = os.path.splitext(f.lower())
        if ext in ('.png', '.jpg', '.jpeg', '.webp'): have.setdefault(stem, os.path.join(d, f))
    return next((have[s] for s in NAMES[shot] if s in have), None)


def load(p):
    im = Image.open(p)
    if im.mode in ('RGBA', 'LA', 'P'):
        im = im.convert('RGBA'); b = Image.new('RGBA', im.size, BG + (255,)); im = Image.alpha_composite(b, im)
    return im.convert('RGB')


def row(ims, W, gap, maxh, rel=None):
    """Fit images side by side. rel: per-image size factors to preserve (orthographic); None = equal heights."""
    rel = rel or [1000 / i.height for i in ims]
    w = sum(i.width * r for i, r in zip(ims, rel)); h = max(i.height * r for i, r in zip(ims, rel))
    k = min((W - gap * (len(ims) - 1)) / w, maxh / h)
    out = [i.resize((max(1, int(i.width * r * k)), max(1, int(i.height * r * k))), Image.LANCZOS) for i, r in zip(ims, rel)]
    R = Image.new('RGB', (W, max(i.height for i in out)), BG)
    x = (W - sum(i.width for i in out) - gap * (len(out) - 1)) // 2
    for i in out: R.paste(i, (x, R.height - i.height)); x += i.width + gap   # share one ground line
    return R


def compose(d, out, W=3840):
    path = {k: find(d, k) for k in NAMES}; miss = [k for k, p in path.items() if not p]
    if len(miss) == len(NAMES): sys.exit(f'no known renders in {d}')
    meta = os.path.join(d, 'shots.json'); meta = json.load(open(meta)) if os.path.exists(meta) else {}
    m, gap = W // 48, W // 160; IW = W - 2 * m; rows = []
    top = [load(path[k]) for k in ('hero', 'rig') if path[k]]
    if top: rows.append(row(top, IW, gap, int(IW * .52)))
    o = [k for k in ORTHO if path[k]]
    if o:
        ims = [load(path[k]) for k in o]; sc = [meta.get(k, {}).get('ortho_scale') for k in o]
        # Blender: ortho_scale spans the longer image side, so units per pixel = ortho_scale / longer side
        if all(sc): rel = [s / max(i.size) * 1000 for s, i in zip(sc, ims)]
        else:
            rel = [1.] * len(ims)
            if len({max(i.size) for i in ims}) > 1: print('WARNING: orthographic renders differ in size and shots.json has no scales; assuming equal units per pixel')
        rows.append(row(ims, IW, gap, int(IW * .45), rel))
    c = [load(path[k]) for k in CLOSE if path[k]]
    n = 3 if len(c) != 4 else 2
    for i in range(0, len(c), n): rows.append(row(c[i:i + n], IW, gap, int(IW * .36)))
    S = Image.new('RGB', (W, 2 * m + sum(r.height for r in rows) + gap * (len(rows) - 1)), BG); y = m
    for r in rows: S.paste(r, (m, y)); y += r.height + gap
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True); S.save(out)
    print('sheet', out, S.size, 'missing:', miss or 'none'); return S, miss


if __name__ == '__main__':
    a = argparse.ArgumentParser(); a.add_argument('renders', nargs='?', default=os.path.join(HERE, '..', 'renders'))
    a.add_argument('out', nargs='?', default=os.path.join(HERE, '..', 'out', 'character_sheet.png')); a.add_argument('--width', type=int, default=3840)
    a = a.parse_args(); sys.exit(bool(compose(a.renders, a.out, a.width)[1]))      # an incomplete sheet is a failure
