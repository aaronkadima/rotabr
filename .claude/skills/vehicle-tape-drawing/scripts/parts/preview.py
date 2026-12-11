"""Offline preview of a part-built vehicle: side, rear and top views of <out>/meshes.json, z-buffered and shaded,
at S px per metre. With a reference image, the side view is blended over it at the reference's own mapping, so the
parts are fitted before anything is sent to Spline. Draw the top view too: elevations miss plan-view faults (a roof
whose corners leave the body uncovered).
python3 scripts/parts/preview.py <out> [--ref side.png --scale PX_PER_M --origin X,Y] [--crop x0,y0,x1,y1 --zoom 3]
  --origin: the pixel of the vehicle's origin (on the ground, under its middle) in the reference.
Writes <out>/preview.png (three views) and, with --ref, <out>/overlay.png (blend | reference) and crops."""
import json, os, sys
import numpy as np
from PIL import Image


def arg(name, default=None):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


def draw(meshes, img, origin, right, depth, S):
    H, W = img.shape[:2]
    zbuf = np.full((H, W), -1e9, np.float32)
    r, d = np.array(right, float), np.array(depth, float)
    light = 0.35 * r + 0.8 * np.array([0, 1.0, 0]) + 0.5 * d
    light /= np.linalg.norm(light)
    for m in meshes:
        V = np.array(m['verts'], np.float32).reshape(-1, 3); I = np.array(m['idx'], np.int32).reshape(-1, 3)
        col = np.array([int((m.get('color') or '#ff00ff')[k:k + 2], 16) for k in (1, 3, 5)], float)
        sx, sy, sz = origin[0] + V @ r * S, origin[1] - V[:, 1] * S, V @ d
        P = V[I]; nrm = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
        nrm /= np.maximum(np.linalg.norm(nrm, axis=1), 1e-12)[:, None]
        shade = 0.35 + 0.65 * np.abs(nrm @ light)
        for t, (a, b, c) in enumerate(I):
            xs, ys = (sx[a], sx[b], sx[c]), (sy[a], sy[b], sy[c])
            x0, x1, y0, y1 = max(0, int(min(xs))), min(W - 1, int(max(xs)) + 1), max(0, int(min(ys))), min(H - 1, int(max(ys)) + 1)
            den = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2])
            if x0 > x1 or y0 > y1 or abs(den) < 1e-9:
                continue
            gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
            w0 = ((ys[1] - ys[2]) * (gx - xs[2]) + (xs[2] - xs[1]) * (gy - ys[2])) / den
            w1 = ((ys[2] - ys[0]) * (gx - xs[2]) + (xs[0] - xs[2]) * (gy - ys[2])) / den
            w2 = 1 - w0 - w1
            z = w0 * sz[a] + w1 * sz[b] + w2 * sz[c]
            zb = zbuf[y0:y1 + 1, x0:x1 + 1]
            hit = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4) & (z > zb)
            zb[hit] = z[hit]
            img[y0:y1 + 1, x0:x1 + 1][hit] = np.clip(col * shade[t], 0, 255)


def main():
    if len(sys.argv) < 2 or sys.argv[1].startswith('--'):
        sys.exit(__doc__)
    out = sys.argv[1]
    meshes = json.load(open(os.path.join(out, 'meshes.json')))
    lo = np.min([m['lo'] for m in meshes], axis=0); hi = np.max([m['hi'] for m in meshes], axis=0)
    S = float(arg('--scale', 160))
    pad = 0.2 * S
    L, Hh, Wd = (hi - lo) * S
    w, h = int(L + Wd + 3 * pad), int(Hh + Wd + 3 * pad)
    img = np.full((h, w, 3), 206, np.uint8)
    draw(meshes, img, (pad - lo[0] * S, pad + hi[1] * S), (1, 0, 0), (0, 0, 1), S)  # side, seen from +z
    draw(meshes, img, (2 * pad + L - lo[2] * S, pad + hi[1] * S), (0, 0, -1), (-1, 0, 0), S)  # rear, seen from -x
    top = np.full((int(Wd + pad), int(L + pad), 3), 206, np.uint8)  # top, seen from +y (x right, z down)
    flat = [dict(m, verts=list((np.array(m['verts']).reshape(-1, 3)[:, [0, 2, 1]] * [1, -1, 1]).ravel())) for m in meshes]
    draw(flat, top, (pad / 2 - lo[0] * S, pad / 2 - lo[2] * S), (1, 0, 0), (0, 0, 1), S)
    img[int(2 * pad + Hh):int(2 * pad + Hh) + top.shape[0], :top.shape[1]] = top[:h - int(2 * pad + Hh), :w]
    Image.fromarray(img).save(os.path.join(out, 'preview.png'))
    print('wrote', os.path.join(out, 'preview.png'))
    ref = arg('--ref')
    if ref:
        R = Image.open(ref).convert('RGB'); ox, oy = [float(v) for v in arg('--origin').split(',')]
        side = np.full((R.height, R.width, 3), 206, np.uint8)
        draw(meshes, side, (ox, oy), (1, 0, 0), (0, 0, 1), S)
        model = Image.fromarray(side); blend = Image.blend(R, model, 0.5)
        sheet = Image.new('RGB', (R.width * 2, R.height)); sheet.paste(blend, (0, 0)); sheet.paste(R, (R.width, 0))
        sheet.save(os.path.join(out, 'overlay.png')); print('wrote', os.path.join(out, 'overlay.png'))
        if arg('--crop'):
            x0, y0, x1, y1 = [int(v) for v in arg('--crop').split(',')]; k = int(arg('--zoom', 3))
            for nm, im in (('crop-blend', blend), ('crop-ref', R)):
                im.crop((x0, y0, x1, y1)).resize(((x1 - x0) * k, (y1 - y0) * k), Image.LANCZOS).save(os.path.join(out, nm + '.png'))


main()
