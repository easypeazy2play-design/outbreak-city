# The same things later on: every tree, car, lamp and bench has worn, wrecked and overgrown versions of itself.
#   _s1  neglected: wilting, dirty, litter about        _s2  wrecked: bare, burnt out, knocked down
#   _s3  destroyed: burnt, snapped, flattened, blood on what is left
# Also the pieces that only appear once things go wrong: boards, body bags, tents, street barricades, pleas for help.
import math, random
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from kit import Model, g2b, b2g
import props, vehicles
BLOOD = (0.27, 0.07, 0.06)
CHAR = (0.13, 0.12, 0.12); RUST = (0.36, 0.22, 0.15); DIRT = (0.36, 0.31, 0.25); PAPER = (0.78, 0.75, 0.68); BAG = (0.13, 0.13, 0.15)
def lerp(a, b, t): return tuple(x + (y - x) * t for x, y in zip(a, b))
def recolour(m, fn, keepP=True):
    r = random.Random(9)
    for part in ('P', 'D'):
        out = []
        for me, col, colf in m.parts[part]:
            k = r.random(); out.append((me, col, (lambda cf, k: (lambda c, n: fn(cf(c, n) if cf else c, n, k)))(colf, k)))
        m.parts[part] = out
    if not keepP: m.parts['D'] += m.parts['P']; m.parts['P'] = []
def weather(m, t=0.3): recolour(m, lambda c, n, k: lerp(c, tuple(v * (0.75 + 0.2 * k) for v in DIRT), t * (0.6 + 0.6 * k)))
def wither(m, t=0.8):
    def f(c, n, k):
        if c[1] > c[0] * 1.02 and c[1] > c[2] * 1.05: l = 0.75 + c[1] * 0.6; return lerp(c, lerp((0.44 * l, 0.34 * l, 0.17 * l), (0.36 * l, 0.25 * l, 0.15 * l), k), t)
        return lerp(c, DIRT, t * 0.2)
    recolour(m, f)
def burn(m):
    recolour(m, lambda c, n, k: tuple(v * (0.8 + 0.5 * k) for v in lerp(CHAR, RUST, min(1, max(0, k * 0.9 + n[1] * 0.35)))), keepP=False)
def size(me): xs = [v.co for v in me.vertices]; return max((max(v[i] for v in xs) - min(v[i] for v in xs)) for i in range(3)) if xs else 0
def lose(m, seed, k, big=1e9):
    """drop a share of the smaller pieces"""
    r = random.Random(seed)
    for part in ('P', 'D'): m.parts[part] = [q for q in m.parts[part] if size(q[0]) > big or r.random() > k]
def move(m, rx=0, rz=0, ry=0, dx=0, dy=0, dz=0, only=None):
    M = Matrix.Translation(g2b((dx, dy, dz))) @ Matrix.Rotation(ry, 4, 'Z') @ Matrix.Rotation(-rz, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X')
    for part in ('P', 'D'):
        for me, c, f in m.parts[part]:
            if only is None or only(me): me.transform(M); me.update(); me.calc_loop_triangles()
def settle(m):
    lo = min((v.co.z for part in ('P', 'D') for me, c, f in m.parts[part] for v in me.vertices), default=0); move(m, dy=-lo)
def stain(m, seed, rad=0.8, x=0, z=0):
    """a dried pool on the ground with a few drops round it"""
    r = random.Random(seed)
    for k in range(4):
        q = rad if k == 0 else rad * (0.12 + 0.16 * r.random()); a = r.random() * 6.28; d = 0 if k == 0 else rad * (0.9 + 0.5 * r.random()); cx, cz = x + math.cos(a) * d, z + math.sin(a) * d
        pts = [(cx + math.cos(j * 0.7854) * q * (0.65 + r.random() * 0.35), 0.012 + 0.002 * k, cz + math.sin(j * 0.7854) * q * (0.65 + r.random() * 0.35)) for j in range(8)]; m.quad(list(reversed(pts)), BLOOD)
def bloody(m, k=0.3):  # smeared over the lower part of whatever this is
    recolour(m, lambda c, n, q: lerp(c, BLOOD, 0.75) if q < k and n[1] < 0.7 else c)
def ash(m, seed, rad=1.0):
    r = random.Random(seed); pts = [(math.cos(j * 0.6283) * rad * (0.7 + r.random() * 0.3), 0.01, math.sin(j * 0.6283) * rad * (0.7 + r.random() * 0.3)) for j in range(10)]; m.quad(list(reversed(pts)), (0.12, 0.11, 0.11))
def litter(m, seed, n=5, rad=0.9):
    r = random.Random(seed)
    for k in range(n):
        a = r.random() * 6.28; d = rad * (0.5 + r.random() * 0.5); x, z = math.cos(a) * d, math.sin(a) * d; y = r.random() * 6.28; c, s = math.cos(y) * 0.13, math.sin(y) * 0.13
        m.quad([(x - c + s, 0.02, z - s - c), (x + c + s, 0.035, z + s - c), (x + c - s, 0.02, z + s + c), (x - c - s, 0.045, z - s + c)], PAPER if k % 3 else (0.5, 0.42, 0.32), two=False)
def binbag(m, x, z, s, seed): m.blob(0.3 * s, x, 0.22 * s, z, BAG, sub=2, sq=(1, 0.8, 1), noise=0.09, seed=seed, top=(0.25, 0.25, 0.28), smooth=50); m.cyl(0.05 * s, 0.4 * s, 0.52 * s, x, z, BAG, seg=5, r2=0.09 * s)

S = {}
def add(name, f, **kw): S[name] = (f, kw)
# ---- trees: leaves turn, then fall, then something else moves in
BK = (0.3, 0.24, 0.19)
def limb(m, p, d, L, w, dep, r):
    q = p + d * L; u = d.cross(Vector((0.2, 0.3, 0.9))).normalized(); v = d.cross(u)
    m.loft([[tuple(c + (u * math.cos(k * 2.094) + v * math.sin(k * 2.094)) * ww) for k in range(3)] for c, ww in ((p, w), (q, w * 0.55))], BK, part='D', caps=False)
    if dep:
        for k in range(2 if dep > 1 else 2): limb(m, q, (d + Vector((r.random() - 0.5, 0.12 + r.random() * 0.25, r.random() - 0.5)) * 1.25).normalized(), L * (0.6 + r.random() * 0.25), w * 0.55, dep - 1, r)
def bare(m, seed, h, n=4):
    r = random.Random(seed); tx, tz = props.trunk(m, h, 0.2, seed, BK)
    for k in range(n): a = k * 6.283 / n + seed; limb(m, Vector((tx * 0.7, h * (0.66 + 0.1 * k), tz * 0.7)), Vector((math.cos(a), 0.75, math.sin(a))).normalized(), 0.95, 0.08, 2, r)
TREES = {'tree_a': (1, 7, 3.0), 'tree_b': (5, 6, 3.4), 'tree_c': (8, 5, 2.6), 'tree_d': (12, 7, 3.0), 'tree_e': (17, 6, 2.7)}
TK = dict(reach=2.0, floor=0.45, rays=16, dull=1.2)
for n_, (sd, bl, h_) in TREES.items():
    def s1(m, sd=sd, bl=bl, h=h_): props._oak(sd, bl - 2, h, (0.33, 0.27, 0.13), (0.55, 0.45, 0.22))(m); litter(m, sd, 0)
    def s2(m, sd=sd, h=h_): bare(m, sd, h)
    def s3(m, sd=sd, h=h_):  # burnt and snapped off, the crown lying beside it
        c = (0.1, 0.09, 0.09); r = random.Random(sd); props.trunk(m, h * 0.55, 0.2, sd, c); ash(m, sd, 1.3)
        for k in range(3): a = k * 2.1 + sd; m.loft([[(math.cos(a) * 0.07 + math.cos(q * 2.094) * w, y, math.sin(a) * 0.07 + math.sin(q * 2.094) * w) for q in range(3)] for y, w in ((h * 0.5, 0.07), (h * (0.62 + 0.1 * k), 0.008))], c, part='D')
        a = sd * 1.7; d = Vector((math.cos(a), 0.05, math.sin(a))); limb(m, d * 0.5 + Vector((0, 0.16, 0)), d, 1.5, 0.12, 3, r)
    add(n_ + '_s1', s1, **TK); add(n_ + '_s2', s2, **TK); add(n_ + '_s3', s3, **TK)
# ---- plants and everything else that stands about in the street
def staged(name, f1=None, f2=None, f3=None, kw=None):
    base, bk = props.P[name]; kw = kw or dict(bk); kw['rays'] = 16; n = len(name)
    a = lambda m: (base(m), (f1 or (lambda q: weather(q, 0.38)))(m)); b = lambda m: (base(m), (f2 or (lambda q: (weather(q, 0.5), lose(q, 5, 0.25, 0.8))))(m))
    c = lambda m: (base(m), (f3 or (lambda q: (burn(q), lose(q, 7, 0.4, 0.9), ash(q, n, 0.8))))(m))
    add(name + '_s1', a, **kw); add(name + '_s2', b, **kw); add(name + '_s3', c, **kw)
def fall(ax, an, seed=3, k=0.12, t=0.45, red=0): return lambda m: (weather(m, t), lose(m, seed, k, 0.7), bloody(m, red) if red else None, move(m, **{ax: an}), settle(m), stain(m, seed, 0.6, 0.5, 0.3) if red else None)
staged('palm', lambda m: wither(m, 0.75), lambda m: (wither(m, 1), lose(m, 4, 0.55, 3)), lambda m: (burn(m), lose(m, 6, 0.85, 3), ash(m, 3, 1.1)))
staged('cypress', lambda m: wither(m, 0.7), lambda m: (wither(m, 1), recolour(m, lambda c, n, k: lerp(c, CHAR, 0.25))), lambda m: (burn(m), ash(m, 3, 1.2)))
for n_ in ('bush', 'hedge', 'flowers', 'planter'): staged(n_, lambda m: wither(m, 0.75), lambda m: (wither(m, 1), lose(m, 3, 0.35, 0.9)))
staged('streetlamp', lambda m: (weather(m, 0.35), lose(m, 2, 0.15, 1.2)), lambda m: (weather(m, 0.5), move(m, rz=0.16, rx=0.1)), lambda m: (weather(m, 0.55), move(m, rx=1.5, dy=0.1), settle(m)))
staged('bench', lambda m: (weather(m, 0.4), litter(m, 4, 5)), lambda m: (weather(m, 0.5), lose(m, 5, 0.3, 9), move(m, rx=-1.35), settle(m)), lambda m: (weather(m, 0.55), lose(m, 5, 0.3, 9), bloody(m, 0.4), stain(m, 5, 0.8, 0.1, 0.5)))
staged('trashcan', lambda m: (weather(m, 0.35), binbag(m, 0.55, 0.1, 1, 2), binbag(m, -0.4, 0.4, 0.85, 3), litter(m, 5, 7, 1.1)), lambda m: (weather(m, 0.5), move(m, rz=1.5), settle(m), binbag(m, -0.6, 0.3, 1, 2), litter(m, 7, 12, 1.4)), lambda m: (burn(m), move(m, rz=1.5), settle(m), ash(m, 4, 0.9), litter(m, 9, 9, 1.5)))
staged('mailbox', None, fall('rz', 1.45), fall('rz', 1.45, red=0.3))
staged('newsbox', lambda m: (weather(m, 0.4), litter(m, 8, 9, 1.1)), lambda m: (fall('rx', -1.45)(m), litter(m, 9, 14, 1.3)), lambda m: (fall('rx', -1.45, red=0.3)(m), litter(m, 9, 14, 1.3)))
staged('hydrant', None, lambda m: (weather(m, 0.55), move(m, rz=0.35)), lambda m: (weather(m, 0.6), move(m, rz=0.5), stain(m, 3, 0.7)))
staged('busstop', lambda m: (weather(m, 0.4), litter(m, 6, 9, 1.6)), lambda m: (weather(m, 0.55), lose(m, 8, 0.3, 1.8), litter(m, 7, 14, 1.8)), lambda m: (weather(m, 0.6), lose(m, 8, 0.45, 1.8), move(m, rz=0.12), bloody(m, 0.25), stain(m, 6, 1.1, 0.2, 0.3), litter(m, 7, 10, 1.8)))
staged('picnic', lambda m: (weather(m, 0.4), litter(m, 9, 6, 1.3)), fall('rx', 1.25, 4, 0.1), fall('rx', 1.25, 4, 0.25, 0.5, 0.35))
staged('umbrella', None, fall('rz', 1.2, 4, 0.2)); staged('swing', None, lambda m: (weather(m, 0.5), lose(m, 3, 0.3, 1.5), move(m, rx=0.12)), lambda m: (weather(m, 0.6), lose(m, 3, 0.45, 1.5), move(m, rx=0.3)))
staged('shed', None, lambda m: (weather(m, 0.65), lose(m, 6, 0.25, 1.6)), lambda m: (burn(m), lose(m, 6, 0.35, 1.6), move(m, rz=0.1), ash(m, 4, 2.2)))
staged('dumpster', lambda m: (weather(m, 0.35), binbag(m, 1.3, 0.6, 1.2, 2), binbag(m, 0.7, 0.95, 1, 3), binbag(m, -0.8, 1.0, 1.1, 5), litter(m, 5, 8, 1.8)), lambda m: (weather(m, 0.6), bloody(m, 0.2), stain(m, 4, 0.9, 0.4, 1.1), binbag(m, 1.3, 0.6, 1.2, 2), litter(m, 5, 10, 1.9)), lambda m: (burn(m), ash(m, 5, 1.9), litter(m, 5, 8, 1.9)))
WATER = lambda to: (lambda m: recolour(m, lambda c, n, k: lerp(c, to, 0.85) if c[2] > c[0] * 1.15 else lerp(c, DIRT, 0.35)))
staged('pool', WATER((0.3, 0.34, 0.2)), WATER((0.24, 0.21, 0.13)), WATER((0.26, 0.1, 0.08)))
staged('bbq', None, fall('rz', 1.3)); staged('porch', None, lambda m: (weather(m, 0.6), lose(m, 7, 0.22, 2.2)), lambda m: (burn(m), lose(m, 7, 0.35, 2.2)))
staged('mailpost', None, fall('rz', 1.3)); staged('picket', None, lambda m: (weather(m, 0.55), lose(m, 4, 0.4, 2)), lambda m: (weather(m, 0.6), lose(m, 6, 0.6, 2), move(m, rx=1.2), settle(m)))
staged('awning', None, lambda m: (weather(m, 0.5), move(m, rz=0.13, dy=-0.1)), lambda m: (burn(m), lose(m, 3, 0.4, 0.6), move(m, rz=0.2, dy=-0.15)))
# ---- cars: left behind, smashed up, burnt out
VK = dict(reach=1.1, rays=16)
for n_ in ('sedan', 'taxi', 'hatch', 'suv', 'pickup', 'van', 'police', 'amb', 'swat', 'bus', 'truck', 'humvee'):
    fn = vehicles.VEH[n_]; big = n_ in ('bus', 'truck', 'amb', 'swat')
    def c1(m, fn=fn): fn(m); weather(m, 0.3); litter(m, 3, 9, 1.9)
    def smash(m, fn=fn): fn(m); weather(m, 0.45); recolour(m, lambda c, n, k: (0.32, 0.35, 0.35) if max(c) < 0.125 and c[2] > c[0] * 1.2 else c); bloody(m, 0.12); lose(m, 13, 0.3, 0.6); move(m, rz=0.035, rx=-0.02, dy=-0.06); stain(m, 5, 1.0, 1.4, 0.8); litter(m, 3, 12, 2.1)
    def burnt(m, fn=fn): fn(m); burn(m); lose(m, 11, 0.35, 0.75); move(m, rz=0.02, rx=0.01, dy=-0.12)
    if big or n_ in ('humvee', 'police', 'taxi'): add(n_ + '_s2', burnt, **VK)  # these only ever burn
    else: add(n_ + '_s1', c1, **VK); add(n_ + '_s2', smash, **VK); add(n_ + '_s3', lambda m, b=burnt: (b(m), ash(m, 6, 2.6)), **VK)

# ---- things that turn up as it all comes apart
WD = (0.52, 0.42, 0.3)
def boards(m):  # nailed over a window, +z is outside
    r = random.Random(4)
    for k in range(4): y = -0.5 + k * 0.31; a = (r.random() - 0.5) * 0.22; m.box(-0.82, y, 0.03 + 0.03 * (k % 2), 0.82, y + 0.2, 0.07 + 0.03 * (k % 2), tuple(v * (0.8 + r.random() * 0.4) for v in WD), rot=[('z', a)], nobottom=False)
    m.box(-0.75, -0.1, 0.09, 0.85, 0.08, 0.12, WD, rot=[('z', 0.62)], nobottom=False)
def luggage(m):
    for x, z, w, h, d, c, a in ((0, 0, 0.5, 0.7, 0.26, (0.3, 0.33, 0.4), 0.3), (0.55, 0.2, 0.62, 0.24, 0.42, (0.45, 0.3, 0.2), 1.1), (-0.5, 0.35, 0.4, 0.55, 0.22, (0.5, 0.25, 0.22), -0.5)): m.box(x - w / 2, 0.02, z - d / 2, x + w / 2, h, z + d / 2, c, bev=0.04, rot=[('y', a)], nobottom=False); m.box(x - 0.08, h, z - 0.02, x + 0.08, h + 0.07, z + 0.02, (0.15, 0.15, 0.16), rot=[('y', a)], nobottom=False)
    for k, (x, z) in enumerate(((0.9, -0.4), (-0.2, 0.9), (0.4, 0.8))): m.blob(0.16, x, 0.05, z, ((0.4, 0.42, 0.48), (0.55, 0.5, 0.42), (0.42, 0.25, 0.24))[k], sq=(1.4, 0.35, 1), seed=k)
def bodybags(m):
    r = random.Random(6)
    for k in range(4):
        x = -1.35 + k * 0.9; c = (0.17, 0.18, 0.2) if k != 2 else (0.6, 0.6, 0.57); a = (r.random() - 0.5) * 0.2
        m.loft([[(x + a * z + math.cos(q * math.pi / 5) * w, max(0.01, math.sin(q * math.pi / 5) * h), z) for q in range(6)] for z, w, h in ((-0.98, 0.1, 0.08), (-0.8, 0.27, 0.26), (-0.2, 0.3, 0.3), (0.45, 0.24, 0.24), (0.8, 0.17, 0.26), (0.95, 0.08, 0.12))], c, part='D', smooth=50); m.box(x - 0.012, 0.29, -0.75, x + 0.012, 0.31, 0.2, (0.5, 0.5, 0.48), nobottom=False)
def triage(m):
    c = (0.78, 0.77, 0.72); W = 2.2; D = 2.8
    m.loft([[(-W, 0, z), (-W, 1.9, z), (0, 2.9, z), (W, 1.9, z), (W, 0, z)] for z in (-D, D)], c, part='D', closed=False, smooth=False); m.quad([(-W, 0, -D), (W, 0, -D), (W, 1.9, -D), (-W, 1.9, -D)], tuple(v * 0.9 for v in c), two=True); m.quad([(-W, 1.9, -D), (W, 1.9, -D), (0, 2.9, -D), (0, 2.9, -D + 0.001)], c, two=True)
    for s in (-1, 1): m.quad([(s * W, 0, D), (s * 0.7, 0, D + 0.15), (s * 0.6, 2.3, D), (s * W, 1.9, D)], tuple(v * 0.94 for v in c), two=True); m.quad([(s * 1.1 - 0.45, 2.5 - 0.04, -0.5), (s * 1.1 + 0.45, 2.5 - 0.04, -0.5), (s * 1.1 + 0.45, 2.5, 0.5), (s * 1.1 - 0.45, 2.5, 0.5)], (0.6, 0.2, 0.17))
    for k in range(3): m.box(-W - 0.02, 0, -D + k * D - 0.05, -W + 0.05, 1.9, -D + k * D + 0.05, (0.4, 0.42, 0.42)); m.box(W - 0.05, 0, -D + k * D - 0.05, W + 0.02, 1.9, -D + k * D + 0.05, (0.4, 0.42, 0.42))
def rubble(m):
    r = random.Random(12)
    for k in range(16): a = r.random() * 6.28; d = r.random() ** 0.7 * 1.4; s = 0.14 + r.random() * 0.3 * (1.5 - d); x, z = math.cos(a) * d, math.sin(a) * d; m.box(x - s, 0, z - s * 0.7, x + s, s * (0.7 + r.random()), z + s * 0.7, ((0.5, 0.47, 0.43), (0.42, 0.28, 0.23), (0.36, 0.35, 0.34))[k % 3], rot=[('y', r.random() * 3), ('x', (r.random() - 0.5) * 0.8)], nobottom=False)
def firebarrel(m): m.cyl(0.3, 0, 0.88, 0, 0, RUST, seg=12); m.cyl(0.26, 0.8, 0.86, 0, 0, (0.9, 0.42, 0.12), seg=8); [m.cyl(0.31, y, y + 0.03, 0, 0, CHAR, seg=12) for y in (0.28, 0.58)]; m.box(-0.3, 0.7, -0.03, 0.25, 1.05, 0.03, CHAR, rot=[('z', 0.6)], nobottom=False)
def person(m, x, z, a, c, sheet=False):  # someone lying where they fell; under a sheet if anyone had time
    M = lambda u, y, v: (x + math.cos(a) * u - math.sin(a) * v, y, z + math.sin(a) * u + math.cos(a) * v)
    if sheet:
        m.loft([[M(math.cos(q * math.pi / 5) * w, max(0.01, math.sin(q * math.pi / 5) * h), v) for q in range(6)] for v, w, h in ((-0.95, 0.14, 0.06), (-0.72, 0.2, 0.22), (-0.35, 0.32, 0.24), (0.2, 0.27, 0.2), (0.7, 0.22, 0.15), (0.95, 0.2, 0.17))], (0.66, 0.64, 0.58), part='D', smooth=50); return
    sk = (0.5, 0.42, 0.36)
    for (u0, v0), (u1, v1), w, h, col in (((0, -0.45), (0, 0.12), 0.21, 0.24, c), ((0.1, 0.1), (0.2, 0.85), 0.09, 0.15, (0.22, 0.23, 0.27)), ((-0.1, 0.1), (-0.14, 0.88), 0.09, 0.15, (0.22, 0.23, 0.27)), ((0.24, -0.4), (0.55, -0.75), 0.055, 0.1, c), ((-0.22, -0.38), (-0.5, 0.02), 0.055, 0.1, c)):
        dx, dv = u1 - u0, v1 - v0; L = math.hypot(dx, dv); px, pv = -dv / L * w, dx / L * w; m.loft([[M(u + px, 0.01, v + pv), M(u + px * 0.7, h, v + pv * 0.7), M(u - px * 0.7, h, v - pv * 0.7), M(u - px, 0.01, v - pv)] for u, v in ((u0, v0), (u1, v1))], col, part='D')
    p = M(0.02, 0.11, -0.62); m.blob(0.12, p[0], p[1], p[2], sk, noise=0.03, seed=3)
CLO = [(0.36, 0.38, 0.42), (0.42, 0.27, 0.24), (0.46, 0.43, 0.36), (0.26, 0.31, 0.28)]
def bodies_a(m): stain(m, 3, 0.9); person(m, 0, 0, 0.4, CLO[0])
def bodies_b(m): stain(m, 4, 1.2, 0.2, 0); person(m, -0.5, 0, 0.2, CLO[1]); person(m, 0.6, 0.3, 1.9, CLO[2]); stain(m, 8, 0.7, 1.1, 0.7)
def sheets(m): [person(m, -1.2 + k * 1.2, 0.06 * (k % 2), 0.04 * k, CLO[0], True) for k in range(3)]; stain(m, 5, 0.5, 0.1, -0.7)
def blockade(m):  # what people could drag into the street: doors, tables, tyres, a fridge
    r = random.Random(15); m.box(-2.6, 0, -0.35, -1.75, 1.7, 0.35, (0.66, 0.65, 0.6), bev=0.04, rot=[('z', 0.18)]); m.box(-1.6, 0, -0.1, 0.3, 0.95, 0.0, WD, rot=[('x', -0.25)]); m.box(-1.3, 0.1, 0.1, 0.4, 1.25, 0.18, (0.4, 0.28, 0.2), rot=[('x', 0.3), ('z', 0.12)])
    for k in range(5): m.cyl(0.33, 0.21 * k, 0.21 * k + 0.2, 0.85 + 0.05 * (k % 2), 0.05 * (k % 3), (0.1, 0.1, 0.11), seg=12, bev=0.04)
    for k in range(3): m.box(1.3 + k * 0.12, 0.3 * k, -0.5, 2.6 - k * 0.1, 0.3 * k + 0.26, 0.4, (0.5 - 0.05 * k, 0.4, 0.28), rot=[('y', 0.12 * (k - 1))], nobottom=False)
    for k in range(5): x = -2.2 + k * 1.05; m.box(x - 0.6, 0.75 + 0.2 * r.random(), -0.45, x + 0.6, 0.93 + 0.2 * r.random(), -0.4, tuple(v * (0.8 + 0.4 * r.random()) for v in WD), rot=[('z', (r.random() - 0.5) * 0.5)], nobottom=False)
def blockade_x(m): blockade(m); lose(m, 21, 0.25, 0.4); weather(m, 0.4); bloody(m, 0.3); move(m, rx=0.5, only=lambda me: max(v.co.z for v in me.vertices) > 0.9); settle(m); stain(m, 6, 1.0, 0.2, 1.0); stain(m, 9, 0.7, -1.4, 0.8); person(m, 1.0, 1.3, 1.2, CLO[3])
def tapeline(m):
    for s in (-1, 1): m.box(s * 1.3 - 0.03, 0, -0.03, s * 1.3 + 0.03, 1.05, 0.03, (0.75, 0.42, 0.2)); m.cyl(0.18, 0, 0.05, s * 1.3, 0, (0.15, 0.15, 0.16), seg=8)
    m.box(-1.3, 0.92, -0.008, 1.3, 1.0, 0.008, (0.78, 0.66, 0.24), nobottom=False)
    for k in range(7): m.box(-1.2 + k * 0.38, 0.92, -0.01, -1.02 + k * 0.38, 1.0, 0.01, (0.14, 0.14, 0.14), nobottom=False)
def qsign(m):
    for s in (-1, 1): m.box(s * 0.6 - 0.04, 0, -0.04, s * 0.6 + 0.04, 1.7, 0.04, WD)
    m.box(-0.85, 0.8, 0.04, 0.85, 1.75, 0.09, (0.78, 0.75, 0.66), nobottom=False); m.box(-0.8, 1.42, 0.09, 0.8, 1.7, 0.1, (0.6, 0.18, 0.14), nobottom=False)
    for k in range(3): m.box(-0.65, 1.24 - k * 0.15, 0.09, 0.65 - 0.25 * k, 1.31 - k * 0.15, 0.1, (0.2, 0.2, 0.2), nobottom=False)
def helpsheet(m):  # painted on bed sheets and laid out on a roof
    m.box(-3.1, 0, -1.2, 3.1, 0.04, 1.2, (0.78, 0.76, 0.7)); F = {'H': ['101', '101', '111', '101', '101'], 'E': ['111', '100', '110', '100', '111'], 'L': ['100', '100', '100', '100', '111'], 'P': ['111', '101', '111', '100', '100']}; x = -2.7
    for ch in 'HELP':
        for j, row in enumerate(F[ch]):
            for i, q in enumerate(row):
                if q == '1': m.box(x + i * 0.38, 0.04, -0.85 + j * 0.34, x + (i + 1) * 0.38, 0.055, -0.85 + (j + 1) * 0.34, (0.45, 0.13, 0.11), nobottom=False)
        x += 1.42
def tentcamp(m): m.loft([[(-1.0, 0, z), (0, 1.15, z), (1.0, 0, z)] for z in (-1.2, 1.2)], (0.42, 0.38, 0.27), part='D', closed=False); m.quad([(-1.0, 0, -1.2), (1.0, 0, -1.2), (0, 1.15, -1.2)], (0.36, 0.33, 0.24), two=True); m.quad([(0.98, 0, 1.2), (0.25, 0, 1.45), (0, 1.12, 1.2)], (0.46, 0.42, 0.3), two=True); m.box(1.4, 0, -0.3, 1.9, 0.35, 0.2, (0.4, 0.3, 0.22), bev=0.03)
FK = dict(reach=0.8, rays=16)
add('boards', boards, reach=0.2, rays=12, ground=False); add('luggage', luggage, **FK); add('bodybags', bodybags, **FK); add('triage', triage, reach=1.5, rays=16); add('rubble', rubble, **FK); add('firebarrel', firebarrel, **FK)
add('bodies_a', bodies_a, **FK); add('bodies_b', bodies_b, **FK); add('sheets', sheets, **FK); add('blockade', blockade, **FK); add('blockade_x', blockade_x, **FK); add('tapeline', tapeline, **FK); add('qsign', qsign, **FK); add('helpsheet', helpsheet, **FK); add('tentcamp', tentcamp, **FK)

# ---- the police stations and the army's heavy lift
CONC = (0.62, 0.59, 0.53); NAVY = (0.16, 0.22, 0.36); OL = (0.31, 0.33, 0.24); OLD = (0.2, 0.21, 0.17)
def pdsign(m):  # stands over the station door, +z is outside
    m.box(-2.6, 0, 0.02, 2.6, 0.95, 0.22, NAVY, bev=0.03, nobottom=False); m.box(-2.45, 0.1, 0.21, 2.45, 0.14, 0.24, CONC); m.box(-2.45, 0.81, 0.21, 2.45, 0.85, 0.24, CONC)
    F = {'P': ['111', '101', '111', '100', '100'], 'O': ['111', '101', '101', '101', '111'], 'L': ['100', '100', '100', '100', '111'], 'I': ['1', '1', '1', '1', '1'], 'C': ['111', '100', '100', '100', '111'], 'E': ['111', '100', '110', '100', '111']}; x = -1.62; u = 0.11
    for ch in 'POLICE':
        g = F[ch]
        for j, row in enumerate(g):
            for i, q in enumerate(row):
                if q == '1': m.box(x + i * u * 1.25, 0.2 + (4 - j) * u, 0.22, x + (i + 1) * u * 1.25, 0.2 + (5 - j) * u, 0.27, (0.88, 0.88, 0.84), nobottom=False)
        x += (len(g[0]) + 0.9) * u * 1.25 + 0.06
def policeroof(m):  # painted across the roof for the helicopters to read
    F = {'P': ['111', '101', '111', '100', '100'], 'O': ['111', '101', '101', '101', '111'], 'L': ['100', '100', '100', '100', '111'], 'I': ['1', '1', '1', '1', '1'], 'C': ['111', '100', '100', '100', '111'], 'E': ['111', '100', '110', '100', '111']}; u = 0.5; m.box(-5.9, 0, -1.9, 5.9, 0.03, 1.9, (0.2, 0.27, 0.4), nobottom=False)
    tot = sum((len(F[c][0]) + 0.9) * u for c in 'POLICE') - 0.9 * u; x = -tot / 2
    for ch in 'POLICE':
        for j, row in enumerate(F[ch]):
            for i, q in enumerate(row):
                if q == '1': m.box(x + i * u, 0.03, -1.25 + j * u, x + (i + 1) * u, 0.05, -1.25 + (j + 1) * u, (0.84, 0.83, 0.78), nobottom=False)
        x += (len(F[ch][0]) + 0.9) * u
def pdlamp(m): m.box(-0.2, 0, -0.2, 0.2, 0.5, 0.2, CONC, bev=0.03); m.cyl(0.05, 0.5, 2.0, 0, 0, (0.2, 0.2, 0.22), seg=8); m.blob(0.24, 0, 2.2, 0, (0.3, 0.5, 0.85), sub=2, noise=0, smooth=True)
def flagpole(m): m.cyl(0.3, 0, 0.25, 0, 0, CONC, seg=10); m.cyl(0.05, 0.2, 7, 0, 0, (0.7, 0.71, 0.72), seg=8, r2=0.03); m.quad([(0.04, 6.8, 0), (1.5, 6.65, 0.16), (1.5, 5.8, 0.2), (0.04, 5.9, 0)], NAVY, two=True); m.quad([(0.05, 6.45, 0.012), (1.5, 6.3, 0.175), (1.5, 6.12, 0.19), (0.05, 6.27, 0.012)], (0.8, 0.78, 0.7), two=True)
def radiomast(m):
    for k in range(4): a = k * 1.5708 + 0.785; m.loft([[(math.cos(a) * w + dx, y, math.sin(a) * w + dz) for dx, dz in ((-0.04, 0), (0.04, 0), (0, 0.05))] for y, w in ((0, 0.8), (9, 0.16))], (0.5, 0.3, 0.26), part='D')
    for j in range(7): y = 0.5 + j * 1.25; w = (0.8 - 0.64 * y / 9) * 0.76; m.box(-w, y, -w, w, y + 0.05, -w + 0.04, CONC, nobottom=False); m.box(-w, y, w - 0.04, w, y + 0.05, w, CONC, nobottom=False); m.box(-w, y, -w, -w + 0.04, y + 0.05, w, CONC, nobottom=False); m.box(w - 0.04, y, -w, w, y + 0.05, w, CONC, nobottom=False)
    m.cyl(0.03, 9, 11, 0, 0, (0.75, 0.75, 0.75), seg=5); m.blob(0.14, 0, 9.1, 0, (0.8, 0.2, 0.16), noise=0)
def chinook(m):  # twin-rotor cargo helicopter, front +z, about 16 m of body
    def ring(z, w, y0, y1, n=12): return [(math.copysign(abs(math.cos(a)) ** 0.6, math.cos(a)) * w, (y0 + y1) / 2 + math.copysign(abs(math.sin(a)) ** 0.6, math.sin(a)) * (y1 - y0) / 2, z) for a in (q * 6.283185 / n for q in range(n))]
    m.loft([ring(z, w, a, b) for z, w, a, b in ((-7.4, 1.0, 1.7, 2.9), (-6.6, 1.45, 1.2, 3.2), (-4.5, 1.55, 0.6, 3.2), (4.2, 1.55, 0.6, 3.1), (5.6, 1.45, 0.6, 3.0), (6.9, 1.1, 0.75, 2.4), (7.6, 0.5, 1.0, 1.7))], OL, part='D', smooth=45)
    m.loft([ring(z, w, a, b, 8) for z, w, a, b in ((-7.6, 0.35, 2.6, 5.2), (-6.6, 0.6, 2.4, 5.5), (-5.0, 0.6, 2.4, 5.4), (-3.4, 0.3, 2.7, 3.6))], OL, part='D', smooth=45); m.loft([ring(z, w, a, b, 8) for z, w, a, b in ((3.4, 0.35, 2.7, 3.4), (4.4, 0.6, 2.5, 4.1), (5.6, 0.55, 2.4, 4.1), (6.4, 0.25, 2.3, 3.0))], OL, part='D', smooth=45)
    for z, y in ((-6.0, 5.5), (5.0, 4.1)): m.cyl(0.18, y - 0.2, y + 0.45, 0, z, OLD, seg=10); m.cyl(0.4, y + 0.3, y + 0.5, 0, z, OLD, seg=10)
    for s in (-1, 1):
        m.cyl(0.42, -6.4, -4.4, 3.5, s * 1.25, OLD, seg=10, axis='z'); m.box(s * 1.45, 0.65, -3.6, s * 2.0, 1.45, 3.6, OL, bev=0.12)
        for z in (-4.6, 3.6): m.cyl(0.36, min(s * 1.4, s * 1.75), max(s * 1.4, s * 1.75), 0.36, z, (0.09, 0.09, 0.1), seg=12, axis='x')
        for k in range(5): m.cyl(0.24, min(s * 1.5, s * 1.57), max(s * 1.5, s * 1.57), 2.2, -3 + k * 1.5, (0.1, 0.13, 0.16), seg=10, axis='x')
        m.quad([(s * 1.42, 1.7, 5.75), (s * 0.98, 1.7, 7.0), (s * 0.9, 2.28, 6.75), (s * 1.38, 2.6, 5.7)][::s], (0.1, 0.13, 0.17), two=True)
    m.quad([(-0.9, 1.75, 7.1), (0.9, 1.75, 7.1), (0.85, 2.5, 6.75), (-0.85, 2.5, 6.75)], (0.1, 0.13, 0.17), two=True); m.box(-1.2, 0.7, -7.6, 1.2, 0.8, -6.5, OLD, rot=[('x', -0.35)], nobottom=False); m.cyl(0.12, 0.2, 0.62, 0, 0, OLD, seg=8)
def bigrotor(m):
    for k in range(3): a = k * 2.0944; c, s = math.cos(a), math.sin(a); m.loft([[(c * r + s * w, 0.02, s * r - c * w), (c * r - s * w, 0.02, s * r + c * w), (c * r, 0.07, s * r)] for r, w in ((0.3, 0.12), (1.2, 0.28), (7.6, 0.24))], (0.16, 0.16, 0.17), part='D')
    m.cyl(0.35, -0.05, 0.12, 0, 0, OLD, seg=8)
for n_, f_ in dict(policeroof=policeroof, pdsign=pdsign, pdlamp=pdlamp, flagpole=flagpole, radiomast=radiomast, chinook=chinook, bigrotor=bigrotor).items(): add(n_, f_, reach=1.2, rays=16, **({'ground': False} if n_ in ('pdsign', 'bigrotor') else {}))
STAGES = S
