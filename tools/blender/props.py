# Trees, street furniture, rooftop and house details, barriers and doors.
import math, random
W1 = (1, 1, 1); BL = (0.1, 0.1, 0.11); GR = (0.4, 0.42, 0.44); MT = (0.66, 0.68, 0.7); WH = (0.92, 0.92, 0.9); BARK = (0.4, 0.29, 0.2); RED = (0.78, 0.17, 0.13); YEL = (0.95, 0.76, 0.2); CON = (0.76, 0.75, 0.71); BRK = (0.66, 0.36, 0.27); WD = (0.58, 0.41, 0.26)
G1 = (0.2, 0.42, 0.14); G2 = (0.46, 0.7, 0.24)
P = {}
def prop(name=None, **kw):
    def d(f): P[name or f.__name__] = (f, kw); return f
    return d
def trunk(m, h, r, seed=0, col=BARK, seg=6):
    rnd = random.Random(seed); n = 4; rings = []
    x = z = 0
    for k in range(n + 1):
        t = k / n; rr = r * (1.5 if k == 0 else 1 - 0.35 * t); rings.append([(x + math.cos(a * 2 * math.pi / seg) * rr, h * t, z + math.sin(a * 2 * math.pi / seg) * rr) for a in range(seg)]); x += (rnd.random() - 0.5) * 0.16; z += (rnd.random() - 0.5) * 0.16
    m.loft(rings, col, part='D', smooth=60); return x, z
def _oak(seed, blobs, h=3.0, c0=G1, c1=G2):
    def f(m):
        r = random.Random(seed); tx, tz = trunk(m, h, 0.2, seed)
        if not m.lod:
            for k in range(3): a = k * 2.1 + seed; m.cyl(0.07, 0, 1.3, 0, 0, BARK, seg=5, r2=0.04) if False else m.loft([[(tx * 0.6 + math.cos(q * 2.1) * 0.08, h * 0.68, tz * 0.6 + math.sin(q * 2.1) * 0.08) for q in range(3)], [(math.cos(a) * 1.0 + math.cos(q * 2.1) * 0.03, h + 0.5, math.sin(a) * 1.0 + math.sin(q * 2.1) * 0.03) for q in range(3)]], BARK, part='D')
        for k in range(blobs):
            a = k * 2.399 + seed; d = 0 if k == 0 else 0.95 + r.random() * 0.45; y = h + 0.55 + (0.85 if k == 0 else r.random() * 0.75 - 0.15); rr = 1.35 if k == 0 else 0.8 + r.random() * 0.4; t = 0.85 + r.random() * 0.3
            m.blob(rr, math.cos(a) * d, y, math.sin(a) * d, tuple(v * t for v in c0), sub=2 if k == 0 and not m.lod else 1, sq=(1, 0.78, 1), noise=0.13, seed=seed * 9 + k, top=tuple(min(1, v * t) for v in c1))
    return f
KW = dict(reach=2.2, floor=0.45, rays=20, dull=1.45)
P['tree_a'] = (_oak(1, 7), KW); P['tree_b'] = (_oak(5, 6, 3.4, (0.26, 0.45, 0.13), (0.6, 0.74, 0.26)), KW); P['tree_c'] = (_oak(8, 5, 2.6, (0.17, 0.38, 0.17), (0.36, 0.62, 0.27)), KW)
P['tree_d'] = (_oak(12, 7, 3.0, (0.6, 0.3, 0.1), (0.9, 0.6, 0.2)), KW)
P['tree_e'] = (_oak(17, 6, 2.7, (0.3, 0.33, 0.17), (0.52, 0.52, 0.28)), KW)
@prop(**KW)
def palm(m):
    h = 7.2; n = 9; rings = []
    for k in range(n + 1):
        t = k / n; bend = 0.7 * t * t; rr = (0.24 - 0.09 * t) * (1.35 if k == 0 else 1) * (1.0 if k % 2 else 0.86)
        rings.append([(bend + math.cos(a * math.pi / 3) * rr, h * t, math.sin(a * math.pi / 3) * rr) for a in range(6)])
    m.loft(rings, (0.52, 0.4, 0.28), part='D'); cx, cy = 0.7, h
    m.blob(0.34, cx, cy, 0, (0.45, 0.36, 0.2), noise=0.1, seed=3)
    for k in range(11):
        a = k * 2 * math.pi / 11 + (k % 2) * 0.2; L = 2.5 + 0.4 * (k % 3); up = 0.75 if k % 2 else 0.35; c, s = math.cos(a), math.sin(a); pts = []
        for i in range(6): t = i / 5; pts.append((cx + c * L * t, cy + 0.12 + up * math.sin(t * 2.0) - 2.0 * t * t * (1.0 if k % 2 else 1.25), s * L * t))
        wd = [0.08, 0.3, 0.38, 0.34, 0.22, 0.02]; g = 0.86 + 0.07 * (k % 4)
        for i in range(5):
            p, q = pts[i], pts[i + 1]; w0, w1 = wd[i], wd[i + 1]
            for sd in (-1, 1): m.quad([p, q, (q[0] - s * w1 * sd, q[1] - w1 * 0.55, q[2] + c * w1 * sd), (p[0] - s * w0 * sd, p[1] - w0 * 0.55, p[2] + c * w0 * sd)], (0.3 * g, 0.56 * g, 0.2 * g) if sd > 0 else (0.38 * g, 0.66 * g, 0.24 * g), two=True)
@prop(**KW)
def cypress(m):
    trunk(m, 0.8, 0.16, 2)
    for k, (y, r, s) in enumerate(((1.3, 0.8, 1.2), (2.4, 0.85, 1.3), (3.5, 0.7, 1.3), (4.5, 0.5, 1.4), (5.3, 0.28, 1.6))): m.blob(r, 0.05 * (k % 2), y, 0.04, (0.12, 0.3, 0.16), sq=(1, s, 1), noise=0.12, seed=30 + k, top=(0.28, 0.5, 0.24))
@prop(reach=0.8, rays=20)
def bush(m):
    for k, (x, z, r) in enumerate(((0, 0, 0.62), (0.5, 0.2, 0.42), (-0.45, 0.25, 0.46), (0.1, -0.42, 0.4))): m.blob(r, x, r * 0.55, z, G1, sq=(1, 0.8, 1), noise=0.14, seed=40 + k, top=(0.44, 0.68, 0.26))
@prop(reach=0.8, rays=20)
def flowers(m):
    r = random.Random(4); m.box(-0.9, 0, -0.45, 0.9, 0.06, 0.45, (0.36, 0.25, 0.17), bev=0.03)
    for k in range(7): m.blob(0.2, r.uniform(-0.7, 0.7), 0.13, r.uniform(-0.25, 0.25), G1, noise=0.2, seed=60 + k, top=(0.4, 0.62, 0.25))
    for k in range(16): c = r.choice([(0.95, 0.35, 0.4), (0.98, 0.8, 0.25), (0.9, 0.55, 0.85), (0.97, 0.95, 0.92)]); x, z = r.uniform(-0.8, 0.8), r.uniform(-0.36, 0.36); m.box(x - 0.045, 0.24 + r.random() * 0.12, z - 0.045, x + 0.045, 0.4, z + 0.045, c, nobottom=False, rot=[('y', r.random())])
@prop(reach=0.8, rays=16)
def hedge(m): m.box(-1.5, 0, -0.35, 1.5, 0.95, 0.35, (0.2, 0.42, 0.17), bev=0.1, seg=2); [m.blob(0.24, x, 0.9, (k % 3 - 1) * 0.14, G1, sq=(1.2, 0.6, 1), noise=0.2, seed=70 + k, top=(0.42, 0.66, 0.26)) for k, x in enumerate((-1.2, -0.7, -0.2, 0.3, 0.8, 1.25))]
@prop()
def streetlamp(m):
    c = (0.27, 0.29, 0.31); m.cyl(0.2, 0, 0.5, 0, 0, c, seg=8, bev=0.03); m.cyl(0.1, 0.45, 6.6, 0, 0, c, seg=8, r2=0.065)
    m.loft([[(x0, y + math.cos(a * math.pi / 2) * 0.05, math.sin(a * math.pi / 2) * 0.05) for a in range(4)] for x0, y in ((0, 6.5), (0.25, 6.95), (0.8, 7.15), (1.5, 7.18))], c, part='D'); m.box(1.2, 7.08, -0.17, 1.95, 7.24, 0.17, c, bev=0.05, nobottom=False); m.box(1.3, 7.05, -0.12, 1.88, 7.09, 0.12, (1.0, 0.95, 0.75), nobottom=False)
@prop()
def signalhead(m):
    m.box(-0.22, -0.62, -0.16, 0.22, 0.62, 0.12, (0.14, 0.14, 0.12), bev=0.05, nobottom=False); m.box(-0.3, -0.7, -0.1, 0.3, 0.7, -0.06, (0.9, 0.7, 0.14), bev=0.05, nobottom=False)
    for y, c in ((0.38, (0.4, 0.08, 0.06)), (0, (0.42, 0.32, 0.06)), (-0.38, (0.06, 0.34, 0.14))): m.cyl(0.13, 0.11, 0.135, y, 0, c, seg=10, axis='z'); m.box(-0.16, y + 0.1, 0.1, 0.16, y + 0.15, 0.32, (0.14, 0.14, 0.12), nobottom=False)
@prop()
def hydrant(m): m.cyl(0.2, 0, 0.08, 0, 0, RED, seg=10); m.cyl(0.14, 0.08, 0.62, 0, 0, RED, seg=10); m.cyl(0.18, 0.6, 0.66, 0, 0, RED, seg=10); m.cyl(0.15, 0.66, 0.84, 0, 0, RED, seg=10, r2=0.05); m.cyl(0.08, -0.25, 0.25, 0.42, 0, YEL, seg=8, axis='x'); m.cyl(0.09, 0.0, 0.24, 0.38, 0, YEL, seg=8, axis='z')
@prop()
def bench(m):
    for s in (-0.75, 0.75): m.box(s - 0.04, 0, -0.25, s + 0.04, 0.42, 0.25, BL); m.box(s - 0.04, 0.4, -0.3, s + 0.04, 0.85, -0.22, BL)
    for k in range(4): m.box(-0.95, 0.42, -0.2 + k * 0.125, 0.95, 0.46, -0.1 + k * 0.125, WD, bev=0.01, nobottom=False)
    for k in range(3): m.box(-0.95, 0.52 + k * 0.13, -0.245, 0.95, 0.62 + k * 0.13, -0.205, WD, bev=0.01, nobottom=False)
@prop()
def trashcan(m): m.cyl(0.26, 0, 0.8, 0, 0, (0.2, 0.34, 0.26), seg=10, r2=0.3); m.cyl(0.32, 0.78, 0.88, 0, 0, BL, seg=10, bev=0.02); m.cyl(0.2, 0.86, 0.9, 0, 0, (0.03, 0.03, 0.03), seg=8)
@prop()
def mailbox(m): c = (0.17, 0.3, 0.6); m.prism([(0.25, 0.25), (0.25, 1.0), (0.17, 1.2), (0, 1.28), (-0.17, 1.2), (-0.25, 1.0), (-0.25, 0.25)], -0.26, 0.26, c, bev=0.02, part='D'); [m.box(x - 0.03, 0, z - 0.03, x + 0.03, 0.26, z + 0.03, BL) for x in (-0.2, 0.2) for z in (-0.18, 0.18)]; m.box(-0.18, 0.92, 0.22, 0.18, 1.02, 0.265, BL); m.box(-0.12, 0.6, 0.245, 0.12, 0.75, 0.256, WH)
@prop(reach=2)
def busstop(m):
    c = (0.25, 0.28, 0.32); gl = (0.62, 0.78, 0.84)
    for x in (-1.9, 1.9):
        for z in (-0.65, 0.6): m.box(x - 0.05, 0, z - 0.05, x + 0.05, 2.45, z + 0.05, c)
    m.box(-2.1, 2.42, -0.85, 2.1, 2.56, 0.95, c, bev=0.04, nobottom=False); m.box(-1.85, 0.35, -0.67, 1.85, 2.2, -0.63, gl); m.box(1.88, 0.35, -0.6, 1.92, 2.2, 0.5, (0.9, 0.5, 0.25)); m.box(-1.4, 0.42, -0.5, 1.2, 0.48, -0.1, WD, nobottom=False); m.box(-1.3, 0, -0.35, -1.2, 0.42, -0.25, BL); m.box(1.0, 0, -0.35, 1.1, 0.42, -0.25, BL)
    m.box(-0.7, 2.56, 0.7, 0.7, 2.9, 0.78, (0.15, 0.4, 0.7), bev=0.02)
@prop(reach=1.2)
def dumpster(m):
    c = (0.2, 0.42, 0.32); m.prism([(0.6, 0.15), (0.75, 1.15), (-0.75, 1.35), (-0.65, 0.15)], -1.05, 1.05, c, bev=0.03, part='D'); m.box(-1.05, 1.16, -0.02, 1.05, 1.24, 0.78, BL, bev=0.02, nobottom=False, rot=[('x', 0.13)]); m.box(-1.05, 1.27, -0.78, 1.05, 1.35, -0.03, BL, bev=0.02, nobottom=False, rot=[('x', 0.13)])
    for s in (-1, 1): m.box(s * 1.05, 0.7, -0.4, s * 1.15, 0.82, 0.4, c); m.cyl(0.08, s * 0.8 - 0.05, s * 0.8 + 0.05, 0.08, 0.45, BL, seg=8, axis='x')
    m.blob(0.3, 1.3, 0.2, 0.3, (0.12, 0.12, 0.13), noise=0.1, seed=2, sq=(1, 0.8, 1)); m.blob(0.26, 1.35, 0.17, -0.25, (0.16, 0.16, 0.17), noise=0.1, seed=3, sq=(1, 0.8, 1))
@prop()
def newsbox(m): c = (0.85, 0.5, 0.14); m.box(-0.22, 0.12, -0.2, 0.22, 1.05, 0.18, c, bev=0.03, nobottom=False); m.box(-0.17, 0.55, 0.175, 0.17, 0.98, 0.19, (0.8, 0.86, 0.88)); m.box(-0.05, 0, -0.05, 0.05, 0.14, 0.05, BL)
@prop()
def cone(m): m.box(-0.2, 0, -0.2, 0.2, 0.04, 0.2, (0.9, 0.4, 0.1)); m.cyl(0.14, 0.04, 0.34, 0, 0, (0.95, 0.42, 0.1), seg=10, r2=0.09); m.cyl(0.092, 0.34, 0.46, 0, 0, WH, seg=10, r2=0.065); m.cyl(0.065, 0.46, 0.62, 0, 0, (0.95, 0.42, 0.1), seg=10, r2=0.03)
@prop()
def planter(m): m.box(-0.7, 0, -0.7, 0.7, 0.55, 0.7, CON, bev=0.05); m.box(-0.58, 0.5, -0.58, 0.58, 0.56, 0.58, (0.3, 0.21, 0.15)); [m.blob(0.34, x, 0.72, z, G1, noise=0.16, seed=80 + k, top=(0.44, 0.68, 0.26)) for k, (x, z) in enumerate(((-0.28, -0.25), (0.28, 0.2), (-0.2, 0.32), (0.3, -0.3)))]
@prop(reach=1.4)
def umbrella(m):
    m.cyl(0.55, 0.7, 0.75, 0, 0, WH, seg=12); m.cyl(0.03, 0, 2.5, 0, 0, MT, seg=6); m.cyl(0.3, 0, 0.06, 0, 0, GR, seg=10); n = 8
    for k in range(n): a, b = k * 2 * math.pi / n, (k + 1) * 2 * math.pi / n; c = RED if k % 2 else WH; m.quad([(0, 2.6, 0), (math.cos(b) * 1.5, 2.15, math.sin(b) * 1.5), (math.cos((a + b) / 2) * 1.44, 2.1, math.sin((a + b) / 2) * 1.44), (math.cos(a) * 1.5, 2.15, math.sin(a) * 1.5)], c, two=True)
    for k in range(3): a = k * 2.1; x, z = math.cos(a) * 1.0, math.sin(a) * 1.0; m.box(x - 0.2, 0.42, z - 0.2, x + 0.2, 0.47, z + 0.2, MT, nobottom=False, rot=[('y', -a)]); m.cyl(0.03, 0, 0.42, x, z, MT, seg=5)
@prop(reach=1.4)
def picnic(m):
    m.box(-0.95, 0.72, -0.4, 0.95, 0.78, 0.4, WD, bev=0.01, nobottom=False)
    for s in (-1, 1): m.box(-0.95, 0.42, s * 0.62, 0.95, 0.47, s * 0.88, WD, bev=0.01, nobottom=False)
    for x in (-0.65, 0.65): m.box(x - 0.04, 0.38, -0.85, x + 0.04, 0.44, 0.85, WD, nobottom=False); [m.box(x - 0.04, 0, s * 0.35, x + 0.04, 0.74, s * 0.45, WD, rot=[('x', s * -0.35)]) for s in (-1, 1)]
# ---- rooftops (sit at y = 0 = the roof)
@prop(reach=1.4)
def ac(m):
    m.box(-1.2, 0.12, -0.8, 1.2, 1.15, 0.8, (0.8, 0.81, 0.8), bev=0.04, nobottom=False)
    for x in (-0.55, 0.55): m.cyl(0.42, 1.14, 1.24, x, 0, (0.6, 0.61, 0.62), seg=12); m.cyl(0.36, 1.235, 1.25, x, 0, (0.13, 0.13, 0.14), seg=12); [m.box(x - 0.34, 1.25, -0.04, x + 0.34, 1.265, 0.04, (0.5, 0.5, 0.52), rot=[('y', q * 1.05)], nobottom=False) for q in range(3)]
    for k in range(6): m.box(-1.0 + k * 0.34, 0.3, 0.79, -0.78 + k * 0.34, 0.95, 0.815, (0.45, 0.46, 0.47))
    for x in (-1.0, 1.0): m.box(x - 0.1, 0, -0.75, x + 0.1, 0.14, 0.75, GR)
    m.box(1.2, 0.35, -0.25, 1.9, 0.75, 0.25, (0.7, 0.71, 0.72), bev=0.03, nobottom=False); m.box(1.65, 0, -0.25, 1.9, 0.5, 0.25, (0.7, 0.71, 0.72))
@prop()
def vent(m): m.cyl(0.24, 0, 0.55, 0, 0, MT, seg=10); m.cyl(0.4, 0.55, 0.62, 0, 0, MT, seg=10); m.cyl(0.4, 0.62, 0.8, 0, 0, (0.75, 0.77, 0.78), seg=10, r2=0.12)
@prop()
def turbine(m): m.cyl(0.18, 0, 0.35, 0, 0, MT, seg=8); m.blob(0.32, 0, 0.6, 0, (0.72, 0.74, 0.76), sub=1, sq=(1, 0.85, 1), noise=0.0)
@prop(reach=2.4)
def watertower(m):
    for x in (-1, 1):
        for z in (-1, 1): m.box(x * 1.05 - 0.08, 0, z * 1.05 - 0.08, x * 1.05 + 0.08, 2.3, z * 1.05 + 0.08, (0.35, 0.33, 0.32))
    for s in (-1, 1): m.box(-1.1, 1.0, s * 1.05 - 0.04, 1.1, 1.1, s * 1.05 + 0.04, (0.35, 0.33, 0.32), nobottom=False, rot=[('z', 0.5)]); m.box(s * 1.05 - 0.04, 1.0, -1.1, s * 1.05 + 0.04, 1.1, 1.1, (0.35, 0.33, 0.32), nobottom=False, rot=[('x', 0.5)])
    m.box(-1.4, 2.25, -1.4, 1.4, 2.4, 1.4, (0.35, 0.33, 0.32), nobottom=False); m.cyl(1.35, 2.4, 4.7, 0, 0, (0.56, 0.38, 0.25), seg=14, smooth=False)
    for y in (2.7, 3.5, 4.3): m.cyl(1.38, y, y + 0.08, 0, 0, (0.3, 0.3, 0.32), seg=14, caps=False)
    m.cyl(1.5, 4.7, 5.7, 0, 0, (0.4, 0.3, 0.25), seg=14, r2=0.08, smooth=False); m.box(1.36, 0.0, -0.2, 1.42, 4.7, -0.15, GR); m.box(1.36, 0, 0.15, 1.42, 4.7, 0.2, GR)
@prop(reach=1.2)
def stairhut(m): m.prism([(1.3, 0), (1.3, 2.5), (-1.7, 1.4), (-1.7, 0)], -1.0, 1.0, (0.78, 0.76, 0.72), bev=0.04, part='D'); m.box(-0.45, 0, 1.28, 0.45, 2.0, 1.34, (0.4, 0.3, 0.26), bev=0.02); m.cyl(0.03, 1.34, 1.4, 1.0, 0.32, YEL, seg=6, axis='z'); m.box(-0.2, 2.15, 1.3, 0.2, 2.28, 1.42, (0.95, 0.9, 0.7))
@prop()
def skylight(m): m.box(-0.9, 0, -0.6, 0.9, 0.3, 0.6, MT, bev=0.03); m.prism([(0.52, 0.3), (0, 0.62), (-0.52, 0.3)], -0.8, 0.8, (0.5, 0.68, 0.76), part='D'); m.box(-0.82, 0.58, -0.04, 0.82, 0.65, 0.04, MT)
@prop()
def dish(m): m.cyl(0.05, 0, 0.7, 0, 0, GR, seg=6); m.cyl(0.6, 0.0, 0.18, 0.95, 0.12, (0.88, 0.88, 0.86), seg=12, axis='z', r2=0.2, rot=[('x', 2.5)]); m.box(-0.02, 0.9, 0.1, 0.02, 0.94, 0.8, GR, rot=[('x', -0.6)])
@prop()
def antenna(m): m.cyl(0.04, 0, 5.2, 0, 0, GR, seg=5); [m.box(-0.5 + k * 0.1, 3.6 + k * 0.5, -0.02, 0.5 - k * 0.1, 3.64 + k * 0.5, 0.02, GR, nobottom=False) for k in range(4)]; m.cyl(0.08, 5.2, 5.35, 0, 0, RED, seg=6)
@prop()
def solar(m):
    for k in range(3): x = -1.1 + k * 1.1; m.box(x - 0.5, 0.35, -0.8, x + 0.5, 0.41, 0.8, (0.1, 0.17, 0.36), rot=[('x', 0.42)], nobottom=False); m.box(x - 0.53, 0.33, -0.83, x + 0.53, 0.36, 0.83, MT, rot=[('x', 0.42)], nobottom=False); m.box(x - 0.03, 0, -0.62, x + 0.03, 0.68, -0.56, GR)
@prop(reach=2)
def billboard(m):
    for x in (-3, 0, 3): m.box(x - 0.1, 0, -0.1, x + 0.1, 2.0, 0.1, GR); m.box(x - 0.06, 0, -1.3, x + 0.06, 2.6, -1.2, GR, rot=[('x', 0.45)])
    m.box(-4.4, 1.6, -0.1, 4.4, 4.9, 0.12, (0.25, 0.26, 0.28), bev=0.04, nobottom=False); m.box(-4.2, 1.8, 0.12, 4.2, 4.7, 0.16, (0.93, 0.84, 0.62)); m.box(-4.2, 1.8, 0.16, 0.2, 4.7, 0.17, (0.86, 0.36, 0.22)); m.cyl(0.95, 0.16, 0.19, 3.3, 2.2, (0.98, 0.78, 0.25), seg=16, axis='z'); m.box(-3.6, 3.6, 0.17, -0.5, 4.1, 0.19, WH); m.box(-3.6, 2.9, 0.17, -1.2, 3.2, 0.19, WH); m.box(-3.6, 2.4, 0.17, -1.8, 2.6, 0.19, (0.98, 0.86, 0.5))
@prop()
def chimney(m): m.box(-0.4, -1.2, -0.3, 0.4, 1.3, 0.3, BRK, bev=0.02, nobottom=False); m.box(-0.47, 1.28, -0.37, 0.47, 1.42, 0.37, (0.55, 0.52, 0.48), nobottom=False); m.cyl(0.12, 1.42, 1.66, -0.15, 0, (0.7, 0.42, 0.3), seg=8); m.cyl(0.12, 1.42, 1.6, 0.17, 0, (0.7, 0.42, 0.3), seg=8)
# ---- houses (front faces +z, the house wall is at z = 0)
@prop(reach=1.6)
def porch(m):
    m.box(-1.7, 0, 0, 1.7, 0.16, 1.9, (0.72, 0.62, 0.5), bev=0.02); m.box(-0.8, 0, 1.9, 0.8, 0.09, 2.3, CON)
    for s in (-1, 1): m.box(s * 1.5 - 0.08, 0.16, 1.62, s * 1.5 + 0.08, 2.5, 1.78, WH, bev=0.02); m.box(s * 1.5 - 0.03, 0.85, 0.1, s * 1.5 + 0.03, 0.92, 1.65, WH, nobottom=False); [m.box(s * 1.5 - 0.02, 0.16, 0.3 + k * 0.33, s * 1.5 + 0.02, 0.86, 0.35 + k * 0.33, WH) for k in range(4)]
    m.prism([(-0.1, 3.05), (2.1, 2.45), (2.1, 2.57), (-0.1, 3.2)], -1.85, 1.85, W1, part='P'); m.box(-1.8, 2.42, 1.62, 1.8, 2.52, 1.8, WH, nobottom=False); m.box(0.75, 0.16, 0.5, 1.2, 0.5, 0.95, WD, bev=0.03); m.box(0.75, 0.5, 0.42, 1.2, 1.0, 0.52, WD, bev=0.03)
@prop(reach=1.4)
def shed(m): m.box(-1.2, 0, -0.9, 1.2, 1.9, 0.9, (0.62, 0.45, 0.32)); m.prism([(1.1, 1.85), (0, 2.6), (-1.1, 1.85), (-1.1, 1.75), (1.1, 1.75)], -1.35, 1.35, (0.4, 0.38, 0.37), part='D'); m.box(-0.45, 0.05, 0.89, 0.45, 1.6, 0.94, (0.75, 0.7, 0.62)); m.box(-0.02, 0.05, 0.93, 0.02, 1.6, 0.96, (0.4, 0.3, 0.2))
@prop(reach=1)
def bbq(m): m.cyl(0.3, 0.72, 0.85, 0, 0, BL, seg=10, r2=0.34); m.cyl(0.34, 0.86, 1.05, 0, 0, RED, seg=10, r2=0.15); [m.box(math.cos(k * 2.1) * 0.24 - 0.02, 0, math.sin(k * 2.1) * 0.24 - 0.02, math.cos(k * 2.1) * 0.24 + 0.02, 0.75, math.sin(k * 2.1) * 0.24 + 0.02, BL) for k in range(3)]
@prop(reach=1)
def pool(m): m.box(-3.0, 0, -1.9, 3.0, 0.1, 1.9, (0.88, 0.85, 0.78), bev=0.03); m.box(-2.5, 0.1, -1.4, 2.5, 0.115, 1.4, (0.25, 0.68, 0.82)); m.box(-1.6, 0.115, -0.9, 0.6, 0.12, 0.2, (0.45, 0.82, 0.92)); m.box(2.2, 0.1, -0.35, 2.9, 0.45, 0.35, WH, bev=0.05)
@prop(reach=1)
def swing(m):
    for s in (-1, 1):
        for q in (-1, 1): m.cyl(0.04, 0, 2.2, s * 1.4, q * 0.45, RED, seg=5, rot=[('x', q * -0.4)])
    m.cyl(0.045, -1.5, 1.5, 2.12, 0, RED, seg=6, axis='x')
    for x in (-0.6, 0.6): m.box(x - 0.22, 0.45, -0.1, x + 0.22, 0.49, 0.1, YEL, nobottom=False); [m.box(x + d - 0.01, 0.48, -0.01, x + d + 0.01, 2.12, 0.01, GR) for d in (-0.19, 0.19)]
@prop(reach=0.8)
def picket(m):
    for y in (0.3, 0.72): m.box(-1.25, y, -0.02, 1.25, y + 0.08, 0.02, WH, nobottom=False)
    for k in range(10): x = -1.12 + k * 0.25; m.prism([(0.045, 0), (0.045, 0.98), (0.02, 0.98), (0.02, 0)], x - 0.055, x + 0.055, WH, part='D')
@prop(reach=1)
def mailpost(m): m.box(-0.05, 0, -0.05, 0.05, 1.0, 0.05, WD); m.prism([(0.25, 1.0), (0.25, 1.2), (0.12, 1.28), (-0.12, 1.28), (-0.25, 1.2), (-0.25, 1.0)], -0.11, 0.11, MT, part='D'); m.box(0.11, 1.15, -0.1, 0.13, 1.35, -0.06, RED)
# ---- building kit
@prop(reach=0.5)
def door(m):
    """1.5 x 2.3 double-panel door, hinge edge at x = -0.75, facing +z"""
    m.box(-0.75, 0, -0.04, 0.75, 2.3, 0.04, W1, bev=0.02, part='P')
    for x0, x1 in ((-0.62, -0.06), (0.06, 0.62)):
        for y0, y1 in ((0.2, 1.0), (1.15, 2.1)):
            for s in (-1, 1): m.box(x0, y0, s * 0.036, x1, y1, s * 0.052, (0.8, 0.8, 0.8), bev=0.02, part='P', nobottom=False)
    for s in (-1, 1): m.cyl(0.045, 0.04, 0.12, 1.08, 0.62, (0.85, 0.75, 0.4), seg=8, axis='z') if s > 0 else m.cyl(0.045, -0.12, -0.04, 1.08, 0.62, (0.85, 0.75, 0.4), seg=8, axis='z')
@prop(reach=0.5)
def doorframe(m):
    for s in (-1, 1): m.box(s * 0.76, 0, -0.1, s * 0.92, 2.42, 0.12, W1, bev=0.015, part='P')
    m.box(-0.92, 2.3, -0.1, 0.92, 2.5, 0.12, W1, bev=0.015, part='P', nobottom=False); m.box(-1.0, 2.48, -0.1, 1.0, 2.56, 0.2, W1, part='P', nobottom=False); m.box(-0.95, 0, 0.0, 0.95, 0.06, 0.4, (0.6, 0.6, 0.58))
@prop(reach=0.5)
def window(m):
    """1.6 x 1.3 frame, bottom at y = 0, wall at z = 0"""
    w, h, t = 0.8, 1.3, 0.08; m.box(-w - t - 0.04, -t, 0, w + t + 0.04, 0, 0.17, (0.86, 0.86, 0.83), bev=0.015, nobottom=False); m.box(-w - t - 0.02, h, 0, w + t + 0.02, h + 0.11, 0.1, WH, bev=0.015, nobottom=False)
    for s in (-1, 1): m.box(s * w, 0, 0, s * (w + t), h, 0.08, WH, nobottom=False)
    m.box(-0.025, 0, 0, 0.025, h, 0.055, WH, nobottom=False); m.box(-w, h * 0.55, 0, w, h * 0.55 + 0.05, 0.055, WH, nobottom=False)
@prop(reach=1)
def awning(m):
    """1 m wide shop awning, stretched along x; P = canvas colour"""
    n = 6
    for k in range(n): x0, x1 = -0.5 + k / n, -0.5 + (k + 1) / n; m.prism([(0, 0.75), (1.3, 0.1), (1.3, 0.05), (0, 0.68)], x0, x1, W1 if k % 2 else (0.95, 0.94, 0.9), part='P' if k % 2 else 'D'); m.box(x0, -0.12, 1.27, x1, 0.1, 1.3, W1 if k % 2 else (0.95, 0.94, 0.9), part='P' if k % 2 else 'D', nobottom=False)
# ---- street barriers (length along z, facing +-x)
@prop(reach=0.6)
def b_saw(m):
    wht = (0.95, 0.95, 0.93); blu = (0.14, 0.28, 0.66); n = 8
    for y0, y1, w in ((0.72, 0.98, 0.028), (0.36, 0.54, 0.028)):
        for k in range(n): z = -1.2 + 2.4 * k / n; m.box(-w, y0, z, w, y1, z + 2.4 / n, blu if k % 2 else wht, nobottom=False)
    for k in range(n): z = -1.2 + 2.4 * k / n; m.box(-0.09, 0.99, z, 0.09, 1.04, z + 2.4 / n, blu if k % 2 else wht, nobottom=False)
    for z in (-0.98, 0.98):
        for s in (-1, 1): m.box(s * 0.19 - 0.025, -0.02, z - 0.035, s * 0.19 + 0.025, 1.04, z + 0.035, (0.6, 0.6, 0.6), rot=[('z', s * 0.33)], nobottom=False)
        m.cyl(0.07, z - 0.07, z + 0.07, 1.12, 0, (0.95, 0.6, 0.12), seg=8, axis='z')
@prop(reach=0.6)
def b_fence(m):
    L = 1.25; st = (0.7, 0.72, 0.74)
    for y in (0.15, 1.07): m.cyl(0.028, -L, L, y, 0, st, seg=6, axis='z')
    for z in (-L + 0.03, L - 0.03): m.cyl(0.03, 0, 1.08, 0, z, st, seg=6); m.box(-0.3, 0, z - 0.05, 0.3, 0.04, z + 0.05, GR)
    for k in range(17): z = -L + 0.17 + k * 0.137; m.box(-0.011, 0.15, z - 0.011, 0.011, 1.07, z + 0.011, st)
@prop(reach=0.8)
def b_jersey(m): c = (0.82, 0.81, 0.77); m.prism([(0, 0)], 0, 1, c) if False else m.loft([[(x, y, z) for x, y in ((-0.3, 0), (0.3, 0), (0.3, 0.08), (0.17, 0.3), (0.1, 0.92), (0.06, 0.96), (-0.06, 0.96), (-0.1, 0.92), (-0.17, 0.3), (-0.3, 0.08))] for z in (-1.48, 1.48)], c, part='D'); [m.box(s * 0.135, 0.52, -1.3 + k * 0.5, s * 0.15, 0.66, -1.05 + k * 0.5, (0.92, 0.55, 0.12), rot=[('z', s * 0.11)], nobottom=False) for s in (-1, 1) for k in range(6)]; m.box(-0.3, 0.02, -0.35, 0.3, 0.1, 0.35, (0.35, 0.35, 0.34))
@prop(reach=1.6)
def b_wall(m):
    c = (0.76, 0.75, 0.71); d = (0.62, 0.61, 0.58); r = (0.78, 0.15, 0.11); y = (0.95, 0.76, 0.15)
    m.loft([[(x, yy, z) for x, yy in ((-0.75, 0), (0.75, 0), (0.75, 0.2), (0.2, 0.42), (0.16, 3.6), (-0.16, 3.6), (-0.2, 0.42), (-0.75, 0.2))] for z in (-1.48, 1.48)], c, part='D'); m.box(-0.18, 2.5, -1.485, 0.18, 2.95, 1.485, r, nobottom=False); [m.box(-0.19, 1.0, -1.45 + k * 0.5, 0.19, 1.2, -1.2 + k * 0.5, y, nobottom=False) for k in range(6)]; m.box(-0.26, 3.56, -1.485, 0.26, 3.7, 1.485, r, bev=0.03, nobottom=False)
    for s in (-1, 1): m.box(s * 0.17, 3.7, -1.48, s * 0.19, 4.0, -1.44, BL, rot=[('z', -s * 0.5)]); m.cyl(0.012, -1.48, 1.48, 3.85, s * 0.22, BL, seg=4, axis='z')
PROPS = P
