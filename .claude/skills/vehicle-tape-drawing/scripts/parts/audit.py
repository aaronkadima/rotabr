"""Geometry audit of a part-built vehicle, over <out>/meshes.json and <out>/design.json (run build.mjs first).
1. Support: every mesh comes within TOUCH of another mesh (else it floats).
2. Sinking: no mesh lies deeper than DEEP inside a closed mesh, except the design's JOINTS (meant to be buried).
3. Lock: the steered set (tag 'steer' and STEER.wheels) turned to +/- STEER.lock degrees about the kingpin clears
   everything that does not turn by CLEAR. Extra angles: audit.py <out> 20 25 (finds the usable lock).
Needs numpy and scipy. About 20 s for 130 meshes: dense surface samples are only a target, queries use the
vertices plus a few thousand samples, and the inside test only runs on points already far from the other skin.
python3 scripts/parts/audit.py <out> [angle ...]"""
import json, math, os, sys
import numpy as np
from scipy.spatial import cKDTree

TOUCH, DEEP, STEP, CLEAR, PROBES = 0.012, 0.02, 0.008, 0.02, 3000


def sample(V, I, step):
    P = V[I]
    a, b, c = P[:, 0], P[:, 1], P[:, 2]
    n = np.maximum(1, np.ceil(0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1) / (step * step)).astype(int))
    idx = np.repeat(np.arange(len(I)), n)
    s, r2 = np.sqrt(np.random.rand(len(idx))), np.random.rand(len(idx))
    return np.vstack([(1 - s)[:, None] * a[idx] + (s * (1 - r2))[:, None] * b[idx] + (s * r2)[:, None] * c[idx], V])


def closed(V, I):
    _, inv = np.unique(np.round(V * 2e4).astype(np.int64), axis=0, return_inverse=True)
    t = inv.reshape(-1)[I]
    e = np.vstack([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    e = e[e[:, 0] != e[:, 1]]
    e.sort(axis=1)
    return bool(np.all(np.unique(e, axis=0, return_counts=True)[1] % 2 == 0))


def inside(P, V, I):
    """ray parity along +y (a ray running along a tube can lie: read a finding before fixing it)"""
    a, b, c = V[I[:, 0]], V[I[:, 1]], V[I[:, 2]]
    d = (b[:, 2] - c[:, 2]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 2] - c[:, 2])
    d = np.where(np.abs(d) < 1e-12, 1e-12, d)
    out = np.zeros(len(P), bool)
    for k in range(0, len(P), 256):
        p = (P[k:k + 256] + np.array([1.3e-4, 0, 0.7e-4]))[:, None, :]
        w0 = ((b[:, 2] - c[:, 2]) * (p[:, :, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (p[:, :, 2] - c[:, 2])) / d
        w1 = ((c[:, 2] - a[:, 2]) * (p[:, :, 0] - c[:, 0]) + (a[:, 0] - c[:, 0]) * (p[:, :, 2] - c[:, 2])) / d
        w2 = 1 - w0 - w1
        hit = (w0 >= 0) & (w1 >= 0) & (w2 >= 0) & (w0 * a[:, 1] + w1 * b[:, 1] + w2 * c[:, 1] > p[:, :, 1])
        out[k:k + 256] = hit.sum(axis=1) % 2 == 1
    return out


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    out = sys.argv[1]
    np.random.seed(1)
    M = json.load(open(os.path.join(out, 'meshes.json')))
    D = json.load(open(os.path.join(out, 'design.json')))
    for m in M:
        m['V'] = np.array(m['verts']).reshape(-1, 3); m['I'] = np.array(m['idx']).reshape(-1, 3)
        S = sample(m['V'], m['I'], STEP); m['tree'] = cKDTree(S); m['closed'] = closed(m['V'], m['I'])
        m['Q'] = np.vstack([m['V'], S[np.random.choice(len(S), min(len(S), PROBES), replace=False)]])
        m['lo'], m['hi'] = m['V'].min(0), m['V'].max(0)
    near = lambda a, b, pad: np.all(a['lo'] - pad <= b['hi']) and np.all(b['lo'] - pad <= a['hi'])
    meant = lambda a, b: any((x in a and y in b) or (x in b and y in a) for x, y in D.get('joints') or [])
    fails = 0
    print('== 1. support (nearest other mesh, m)')
    for a in M:
        best, who = 9, ''
        for b in M:
            if a is not b and near(a, b, TOUCH):
                d = b['tree'].query(a['Q'])[0].min()
                if d < best:
                    best, who = d, b['name']
        if best > TOUCH:
            fails += 1; print(f"  FLOATS {a['name']}: nearest {who or 'nothing'} at {best:.3f}")
    print('== 2. sinking (deeper than %.0f mm inside another closed mesh)' % (DEEP * 1000))
    for a in M:
        for b in M:
            if a is b or not b['closed'] or not near(a, b, 0) or meant(a['name'], b['name']):
                continue
            P = a['Q'][np.all((a['Q'] > b['lo']) & (a['Q'] < b['hi']), axis=1)]
            if len(P):
                P = P[b['tree'].query(P)[0] > DEEP]
            if len(P):
                ins = inside(P, b['V'], b['I'])
                if ins.any() and b['tree'].query(P[ins])[0].max() > DEEP:
                    fails += 1; print(f"  SINKS {a['name']} into {b['name']}: {b['tree'].query(P[ins])[0].max() * 1000:.0f} mm")
    steer = D.get('steer') or {}
    if steer.get('kingpin'):
        kx, kz = steer['kingpin']; lock = steer.get('lock', 30)
        wheels = ['wheel ' + w for w in steer.get('wheels', [])]
        turn = [m for m in M if m.get('tag') == 'steer' or m.get('tag') in wheels]
        fixed = [m for m in M if m not in turn]
        angles = [float(v) for v in sys.argv[2:]] or [lock, -lock, lock / 2, -lock / 2]
        print('== 3. steered set at %s degrees (clearance under %.0f mm)' % (', '.join('%+g' % v for v in angles), CLEAR * 1000))
        for deg in angles:
            c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
            for a in turn:
                P = a['Q'].copy(); x, z = P[:, 0] - kx, P[:, 2] - kz
                P[:, 0], P[:, 2] = kx + c * x + s * z, kz - s * x + c * z
                lo, hi = P.min(0), P.max(0)
                for b in fixed:
                    if np.all(lo - CLEAR <= b['hi']) and np.all(b['lo'] - CLEAR <= hi):
                        d, rest = b['tree'].query(P)[0].min(), b['tree'].query(a['Q'])[0].min()
                        if d < CLEAR and rest >= CLEAR:
                            fails += 1; print(f"  LOCK {deg:+.0f}: {a['name']} within {d * 1000:.0f} mm of {b['name']}")
    print('audit:', 'clean' if not fails else f'{fails} findings')
    sys.exit(1 if fails else 0)


main()
