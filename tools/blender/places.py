# The places that matter (fire stations, gun shops, supermarkets), what survivors build to keep the infected out,
# and what is left lying about once a street is lost.
import math, random
from kit import Model
from stages import recolour, lerp, weather, bloody, burn, ash, stain, litter, binbag, settle, move, PAPER, BAG, RUST, CHAR
from vehicles import wheels, lamp, bumper, face
GL = (0.07, 0.09, 0.12); BL = (0.09, 0.09, 0.1); WH = (0.86, 0.85, 0.8); RED = (0.58, 0.13, 0.1); CR = (0.7, 0.71, 0.72); WD = (0.52, 0.42, 0.3); WD2 = (0.42, 0.33, 0.24); STEEL = (0.46, 0.48, 0.49); CONC = (0.62, 0.59, 0.53); SAND = (0.55, 0.48, 0.35)
FONT = {'A': ['010', '101', '111', '101', '101'], 'E': ['111', '100', '110', '100', '111'], 'F': ['111', '100', '110', '100', '100'], 'G': ['111', '100', '101', '101', '111'], 'I': ['1', '1', '1', '1', '1'], 'K': ['101', '101', '110', '101', '101'],
        'M': ['10001', '11011', '10101', '10001', '10001'], 'N': ['1001', '1101', '1011', '1001', '1001'], 'R': ['110', '101', '110', '101', '101'], 'S': ['111', '100', '111', '001', '111'], 'T': ['111', '010', '010', '010', '010'], 'U': ['101', '101', '101', '101', '111'], 'L': ['100', '100', '100', '100', '111'], 'V': ['101', '101', '101', '101', '010']}
def text(m, s, y, h, z, col, z1=None):
    u = h / 5; k = 1.15; tot = sum((len(FONT[c][0]) + 0.9) * u * k for c in s) - 0.9 * u * k; x = -tot / 2
    for c in s:
        for j, row in enumerate(FONT[c]):
            for i, q in enumerate(row):
                if q == '1': m.box(x + i * u * k, y + (4 - j) * u, z, x + (i + 1) * u * k, y + (5 - j) * u, z + 0.06, col, nobottom=False)
        x += (len(FONT[c][0]) + 0.9) * u * k
    return tot

# ---- fire station
def engine(m):
    L, W, r = 8.6, 2.5, 0.52; h = L / 2; R = (1, 1, 1)
    m.prism([(h, 0.55), (h, 1.3), (h - 0.08, 2.75), (h - 0.3, 2.95), (1.55, 2.95), (1.55, 0.55)], -W / 2, W / 2, R, bev=0.1, seg=2, part='P')
    m.box(-1.08, 1.5, h - 0.06, 1.08, 2.62, h + 0.015, GL, bev=0.05, nobottom=False)
    for s in (-1, 1):
        x = s * W / 2
        for z0, z1 in ((h - 1.35, h - 0.35), (1.75, 2.75)): m.box(x - s * 0.03, 1.55, z0, x + s * 0.012, 2.6, z1, GL, bev=0.04, nobottom=False)
        m.box(x - s * 0.02, 1.02, -h + 0.1, x + s * 0.014, 1.2, h - 0.12, WH, nobottom=False)
        for k in range(4 if not m.lod else 1):
            w = 1.28 if not m.lod else 5.3; z = -h + 0.2 + k * 1.34; m.box(x - s * 0.03, 1.3, z, x + s * 0.02, 2.5, z + w, (0.62, 0.63, 0.63), nobottom=False)
            if not m.lod:
                for q in range(6): m.box(x, 1.38 + q * 0.19, z + 0.05, x + s * 0.03, 1.41 + q * 0.19, z + w - 0.05, (0.44, 0.45, 0.46), nobottom=False)
    m.box(-W / 2, 0.55, -h, W / 2, 2.62, 1.45, R, bev=0.05, part='P'); m.box(-0.95, 2.6, -h + 0.25, 0.95, 2.74, 1.2, (0.3, 0.31, 0.32), nobottom=False)
    for s in (-1, 1): m.box(s * 0.62 - 0.05, 2.86, -h - 0.35, s * 0.62 + 0.05, 3.0, 2.3, CR, nobottom=False)  # the ladder lies along the top
    for k in range(13 if not m.lod else 5): z = -h - 0.2 + k * (6.4 / (12 if not m.lod else 4)); m.box(-0.62, 2.9, z, 0.62, 2.96, z + 0.07, CR, nobottom=False)
    m.box(-0.9, 2.94, h - 1.05, 0.9, 3.12, h - 0.72, (0.62, 0.1, 0.08), bev=0.05, nobottom=False); m.box(-0.2, 2.95, h - 1.04, 0.2, 3.13, h - 0.71, WH, bev=0.04, nobottom=False)
    m.box(-0.9, 0.95, -h - 0.02, 0.9, 2.3, -h + 0.05, (0.62, 0.63, 0.63), nobottom=False); m.cyl(0.32, -0.45, 0.45, 1.75, -h - 0.02, (0.72, 0.66, 0.5), seg=10, axis='x')
    wheels(m, W, (2.75, -2.1), r, 0.3); bumper(m, W, L, 0.4, 0.75, CR); lamp(m, W, L, 0.95, 0.8, rh=0.3)
def engine_wreck(m): engine(m); burn(m); ash(m, 41, 3.4)
def firebay(m):  # a roll-up door, +z is outside, the wall is at z = 0
    m.box(-2.15, 0, -0.05, -1.85, 3.75, 0.2, WH, bev=0.03); m.box(1.85, 0, -0.05, 2.15, 3.75, 0.2, WH, bev=0.03); m.box(-2.15, 3.45, -0.05, 2.15, 3.8, 0.22, WH, bev=0.03, nobottom=False)
    for k in range(6): m.box(-1.86, 0.02 + k * 0.575, 0.0, 1.86, 0.56 + k * 0.575, 0.09, RED, bev=0.03, nobottom=False)
    for k in range(4): m.box(-1.55 + k * 0.82, 2.35, 0.07, -0.93 + k * 0.82, 2.78, 0.11, GL, bev=0.02, nobottom=False)
    m.quad([(-1.8, 0.02, 0.3), (-1.8, 0.02, 4.2), (-1.65, 0.02, 4.2), (-1.65, 0.02, 0.3)], (0.78, 0.66, 0.24)); m.quad([(1.65, 0.02, 0.3), (1.65, 0.02, 4.2), (1.8, 0.02, 4.2), (1.8, 0.02, 0.3)], (0.78, 0.66, 0.24))
def firebay_x(m): firebay(m); weather(m, 0.5); bloody(m, 0.15); move(m, rx=-0.16, only=lambda me: max(v.co.z for v in me.vertices) < 1.8 and min(v.co.y for v in me.vertices) > -0.12)
def firesign(m): w = 2.3; m.box(-w, 0, 0.02, w, 1.15, 0.22, RED, bev=0.03, nobottom=False); m.box(-w + 0.1, 0.08, 0.2, w - 0.1, 0.12, 0.25, WH, nobottom=False); m.box(-w + 0.1, 1.03, 0.2, w - 0.1, 1.07, 0.25, WH, nobottom=False); text(m, 'FIRE', 0.24, 0.68, 0.22, WH)
def fireroof(m):
    u = 0.5; tot = sum((len(FONT[c][0]) + 0.9) * u for c in 'FIRE') - 0.9 * u; x = -tot / 2
    for c in 'FIRE':
        for j, row in enumerate(FONT[c]):
            for i, q in enumerate(row):
                if q == '1': m.box(x + i * u, 0.03, -1.25 + j * u, x + (i + 1) * u, 0.05, -1.25 + (j + 1) * u, (0.7, 0.25, 0.19), nobottom=False)
        x += (len(FONT[c][0]) + 0.9) * u
# ---- gun shop, supermarket: signs that stand on the edge of the roof
def standsign(word, col, ink, h=1.0, extra=None):
    def f(m):
        u = h / 5; tot = sum((len(FONT[c][0]) + 0.9) * u * 1.15 for c in word) - 0.9 * u * 1.15; w = tot / 2 + 0.45
        for s in (-0.8, 0, 0.8): m.box(s * w - 0.05, 0, -0.05, s * w + 0.05, 0.6, 0.05, (0.3, 0.3, 0.31), nobottom=False); m.box(s * w - 0.04, 0.0, -0.8, s * w + 0.04, 0.07, 0.0, (0.3, 0.3, 0.31), nobottom=False)
        m.box(-w, 0.45, -0.1, w, 0.45 + h + 0.6, 0.1, col, bev=0.04, nobottom=False)
        for y in (0.53, 0.45 + h + 0.48): m.box(-w + 0.12, y, 0.09, w - 0.12, y + 0.05, 0.13, ink, nobottom=False)
        text(m, word, 0.75, h, 0.1, ink)
        if extra: extra(m, w)
    return f
def cart(m, x=0, z=0, rot=0):
    W = (0.62, 0.64, 0.65); parts = []
    for y in (0.55, 0.78, 1.0): 
        t = (y - 0.5) * 0.12
        m.box(x - 0.28 - t, y, z - 0.42 - t, x + 0.28 + t, y + 0.03, z - 0.39 - t, W, nobottom=False); m.box(x - 0.28 - t, y, z + 0.42 + t, x + 0.28 + t, y + 0.03, z + 0.45 + t, W, nobottom=False)
        for s in (-1, 1): m.box(x + s * (0.28 + t) - 0.015, y, z - 0.42 - t, x + s * (0.28 + t) + 0.015, y + 0.03, z + 0.45 + t, W, nobottom=False)
    for k in range(5):
        for s in (-1, 1): m.box(x + s * 0.3 - 0.012, 0.52, z - 0.4 + k * 0.2, x + s * 0.3 + 0.012, 1.0, z - 0.376 + k * 0.2, W, nobottom=False)
    m.box(x - 0.28, 0.5, z - 0.42, x + 0.28, 0.53, z + 0.44, (0.5, 0.52, 0.53), nobottom=False); m.box(x - 0.36, 1.02, z - 0.6, x + 0.36, 1.08, z - 0.54, (0.5, 0.2, 0.14), nobottom=False)
    for s in (-1, 1): m.box(x + s * 0.27 - 0.02, 0.12, z - 0.5, x + s * 0.27 + 0.02, 0.16, z + 0.4, W, nobottom=False); m.box(x + s * 0.27 - 0.02, 0.12, z - 0.52, x + s * 0.27 + 0.02, 1.05, z - 0.48, W, nobottom=False)
    for s in (-1, 1):
        for q in (-0.44, 0.36): m.cyl(0.06, x + s * 0.27 - 0.025, x + s * 0.27 + 0.025, 0.06, z + q, BL, seg=7, axis='x')
def cartrow(m):
    for k in range(4): cart(m, 0, -0.55 + k * 0.32)
    for s in (-1, 1): m.box(s * 0.5 - 0.02, 0, -1.2, s * 0.5 + 0.02, 0.9, -1.16, CR); m.box(s * 0.5 - 0.02, 0.86, -1.2, s * 0.5 + 0.02, 0.9, 1.1, CR, nobottom=False)
def carttip(m): cart(m); move(m, rz=1.45); settle(m); r = random.Random(3); litter(m, 5, 4, 0.9); [m.cyl(0.05, 0, 0.12, 0.5 + r.random() * 0.8, -0.5 + r.random(), (0.6, 0.35 + 0.2 * r.random(), 0.25), seg=7) for _ in range(5)]
def fruitstand(m):
    for k, c in enumerate(((0.62, 0.3, 0.2), (0.62, 0.52, 0.22), (0.34, 0.44, 0.24))):
        x = -1.0 + k; m.box(x - 0.46, 0, -0.35, x + 0.46, 0.62, 0.35, WD, bev=0.02); m.box(x - 0.42, 0.6, -0.31, x + 0.42, 0.68, 0.31, c, nobottom=False)
        for q in range(9): m.blob(0.1, x - 0.28 + (q % 3) * 0.28, 0.72, -0.2 + (q // 3) * 0.2, c, sub=1, noise=0.05, seed=q + k * 9)

# ---- what survivors build. Each piece is 3 m long (along z) like the other barriers; +x faces out
def posts(m, h, seed):
    r = random.Random(seed)
    for z in (-1.42, 0, 1.42): m.box(-0.12, 0, z - 0.06, 0.0, h + 0.1 * r.random(), z + 0.06, WD2)
    for z in (-1.0, 0.9): m.box(-0.95, 0, z - 0.05, -0.85, 0.12, z + 0.05, WD2, nobottom=False); m.box(-0.62, 0.0, z - 0.045, -0.52, 1.75, z + 0.045, WD, rot=[('z', -0.62)], nobottom=False)
def wire(m, y, x=0.02):
    r = random.Random(int(y * 100)); pts = []
    for k in range(15): a = k * 1.35; pts.append((x + math.cos(a) * 0.17, y + 0.17 + math.sin(a) * 0.17, -1.5 + k * 0.214))
    for a, b in zip(pts, pts[1:]):
        d = 0.014; m.quad([(a[0], a[1] - d, a[2]), (b[0], b[1] - d, b[2]), (b[0], b[1] + d, b[2]), (a[0], a[1] + d, a[2])], (0.4, 0.4, 0.4), two=True)
def scrap_a(m):  # corrugated sheets
    r = random.Random(4); posts(m, 2.5, 4); C = [(0.5, 0.5, 0.48), (0.46, 0.34, 0.26), (0.38, 0.45, 0.46), (0.55, 0.52, 0.45)]; z = -1.5
    for k in range(4):
        w = 0.78; c = C[k]; y1 = 2.35 + 0.3 * r.random(); lean = (r.random() - 0.5) * 0.06
        n = 6
        for q in range(n): m.box(0.02 + 0.03 * (q % 2), 0.03, z + q * w / n, 0.06 + 0.03 * (q % 2), y1, z + (q + 1) * w / n, tuple(v * (0.92 + 0.1 * (q % 2)) for v in c), rot=[('x', lean)], nobottom=False)
        z += 0.74
    m.box(0.1, 1.25, -1.45, 0.15, 1.4, 1.45, WD, rot=[('x', 0.03)], nobottom=False); wire(m, 2.5)
def scrap_b(m):  # doors, pallets, plywood
    posts(m, 2.4, 5)
    m.box(0.02, 0.03, -1.5, 0.08, 2.15, -0.62, (0.5, 0.36, 0.26), bev=0.02, nobottom=False); m.box(0.07, 1.2, -1.36, 0.1, 1.95, -0.76, (0.42, 0.3, 0.21), nobottom=False); m.box(0.07, 0.2, -1.36, 0.1, 0.95, -0.76, (0.42, 0.3, 0.21), nobottom=False); m.blob(0.05, 0.12, 1.05, -0.72, CR, sub=1)
    for y0 in (0.03, 1.22):
        for q in range(6): m.box(0.02, y0 + q * 0.195, -0.58, 0.06, y0 + 0.14 + q * 0.195, 0.6, tuple(v * (0.85 + 0.05 * q) for v in WD), nobottom=False)
        for z in (-0.55, 0.0, 0.52): m.box(-0.04, y0, z - 0.04, 0.02, y0 + 1.1, z + 0.04, WD2, nobottom=False)
    m.box(0.02, 0.03, 0.64, 0.06, 2.45, 1.5, (0.6, 0.5, 0.35), nobottom=False)
    for k, (y, a) in enumerate(((1.7, 0.7), (1.7, -0.7))): m.box(0.06, y - 0.05, 0.78, 0.075, y + 0.05, 1.36, (0.5, 0.14, 0.11), rot=[('x', a)], nobottom=False)
    m.box(0.09, 1.9, -1.5, 0.14, 2.02, 1.5, WD, rot=[('x', -0.04)], nobottom=False); wire(m, 2.45)
def scrap_c(m):  # tyres, filing cabinets, a car bonnet, a street sign
    posts(m, 2.4, 6); r = random.Random(8)
    for k in range(3):
        for q in range(4 - (k == 1)): m.cyl(0.36, 0.23 * q, 0.23 * q + 0.21, 0.32 + 0.03 * (q % 2), -1.1 + k * 0.76, (0.1, 0.1, 0.11), seg=11, bev=0.05)
    m.box(-0.02, 0.8, -1.5, 0.05, 2.3, -0.1, (0.48, 0.2, 0.15), bev=0.03, rot=[('x', 0.05)], nobottom=False); m.box(0.0, 0.7, -0.1, 0.06, 2.4, 0.75, (0.6, 0.61, 0.6), nobottom=False); m.box(-0.02, 0.0, 0.8, 0.42, 1.35, 1.42, (0.45, 0.48, 0.44), bev=0.03)
    for k in range(3): m.box(0.41, 0.1 + k * 0.42, 0.86, 0.44, 0.46 + k * 0.42, 1.36, (0.52, 0.55, 0.51), nobottom=False)
    m.box(0.0, 1.35, 0.72, 0.05, 2.35, 1.5, (0.26, 0.36, 0.3), nobottom=False); m.box(0.05, 1.7, 0.85, 0.06, 1.95, 1.36, WH, nobottom=False); m.box(0.07, 1.6, -1.5, 0.12, 1.73, 1.5, WD, nobottom=False); wire(m, 2.4)
def scrapgate(m):  # chain-link gate in a scaffold frame, 3 m; swings about nothing: it slides
    for z in (-1.46, 1.46): m.cyl(0.06, 0, 2.9, 0, z, STEEL, seg=8)
    for y in (0.12, 1.25, 2.4): m.cyl(0.035, -1.44, 1.44, y, 0.0, STEEL, seg=6, axis='z')
    for k in range(9): m.box(-0.012, 0.12, -1.4 + k * 0.35, 0.012, 2.4, -1.37 + k * 0.35, (0.5, 0.52, 0.52), nobottom=False)
    for k in range(6): m.box(0.03, 0.15, -1.35 + k * 0.46, 0.06, 1.2, -0.95 + k * 0.46, tuple(v * (0.8 + 0.06 * k) for v in WD), nobottom=False)
    m.box(0.05, 1.45, -0.75, 0.08, 2.15, 0.75, (0.74, 0.7, 0.58), nobottom=False)
    for k in range(3): m.box(0.08, 1.98 - k * 0.19, -0.6, 0.09, 2.05 - k * 0.19, 0.6 - 0.3 * (k == 2), (0.45, 0.14, 0.11), nobottom=False)
def scrap_x(m): scrap_b(m); move(m, rz=-1.35); settle(m); bloody(m, 0.2)
def lookout(m):  # a scaffold platform to stand on behind the wall: deck at 1.7 m
    for x in (-0.75, 0.75):
        for z in (-0.85, 0.85): m.cyl(0.04, 0, 2.75, x, z, STEEL, seg=7)
    for z in (-0.85, 0.85): m.cyl(0.03, -0.75, 0.75, 2.7, z, STEEL, seg=6, axis='x'); m.cyl(0.03, -0.75, 0.75, 0.9, z, STEEL, seg=6, axis='x')
    for k in range(5): m.box(-0.82 + k * 0.33, 1.62, -0.95, -0.52 + k * 0.33, 1.7, 0.95, tuple(v * (0.85 + 0.06 * k) for v in WD), nobottom=False)
    m.box(0.78, 1.7, -0.9, 0.84, 2.45, 0.9, (0.46, 0.47, 0.44), nobottom=False)
    for k in range(6): m.box(-0.82, 0.2 + k * 0.27, 0.2, -0.76, 0.25 + k * 0.27, 0.7, STEEL, nobottom=False)
def sbring(m):  # sandbags along a roof edge, +z is out
    r = random.Random(2)
    for j in range(3):
        for k in range(5 - (j % 2)): x = -1.12 + k * 0.56 + (j % 2) * 0.28; m.blob(0.3, x, 0.13 + j * 0.2, 0.0 + 0.03 * r.random(), tuple(v * (0.88 + 0.2 * r.random()) for v in SAND), sub=2, sq=(1.0, 0.42, 0.62), noise=0.05, seed=j * 7 + k, smooth=50)
def fortflag(m):
    m.box(-0.25, 0, -0.25, 0.25, 0.3, 0.25, CONC, bev=0.03); m.cyl(0.045, 0.2, 5.6, 0, 0, WD2, seg=7)
    m.quad([(0.04, 5.45, 0), (1.9, 5.3, 0.2), (1.85, 4.1, 0.12), (0.04, 4.25, 0)], (0.42, 0.5, 0.33), two=True); m.box(0.55, 4.5, 0.12, 1.3, 5.1, 0.14, (0.8, 0.77, 0.68), rot=[('y', -0.1)], nobottom=False); m.box(0.55, 4.5, 0.0, 1.3, 5.1, 0.02, (0.8, 0.77, 0.68), rot=[('y', -0.1)], nobottom=False)
def growbed(m):
    m.box(-1.3, 0, -0.55, 1.3, 0.42, 0.55, WD, bev=0.03); m.box(-1.2, 0.36, -0.45, 1.2, 0.45, 0.45, (0.26, 0.2, 0.15), nobottom=False); r = random.Random(1)
    for k in range(14): m.blob(0.13 + 0.06 * r.random(), -1.05 + (k % 7) * 0.35, 0.56, -0.22 + (k // 7) * 0.44, (0.3, 0.4 + 0.06 * r.random(), 0.2), sub=1, noise=0.3, seed=k)
def rainbarrel(m):
    for k in range(3): m.cyl(0.3, 0, 0.92, -0.68 + k * 0.68, 0, (0.24, 0.34, 0.42) if k != 1 else (0.5, 0.34, 0.2), seg=12, bev=0.03)
    m.quad([(-1.2, 1.9, -0.9), (1.2, 1.9, -0.9), (1.0, 1.35, 0.6), (-1.0, 1.35, 0.6)], (0.36, 0.44, 0.46), two=True)
    for x in (-1.15, 1.15): m.box(x - 0.03, 0, -0.92, x + 0.03, 1.9, -0.86, WD2); m.box(x * 0.86 - 0.03, 0, 0.55, x * 0.86 + 0.03, 1.36, 0.61, WD2)
def dropcrate(m):
    m.box(-0.8, 0.12, -0.6, 0.8, 1.1, 0.6, (0.45, 0.42, 0.3), bev=0.03, nobottom=False)
    for x in (-0.6, 0, 0.6): m.box(x - 0.06, 0.0, -0.62, x + 0.06, 1.13, 0.62, (0.32, 0.31, 0.22), nobottom=False)
    m.box(-0.35, 0.4, 0.6, 0.35, 0.85, 0.63, WH, nobottom=False); m.box(-0.08, 0.45, 0.63, 0.08, 0.8, 0.64, (0.55, 0.14, 0.11), nobottom=False); m.box(-0.2, 0.56, 0.63, 0.2, 0.69, 0.64, (0.55, 0.14, 0.11), nobottom=False)
def chute(m):
    n = 12; rings = []
    for j in range(5): a = j / 4 * 1.35; rr = math.sin(a) * 2.6; y = 3.2 + math.cos(a) * 1.9; rings.append([(math.cos(q * 6.2832 / n) * rr * (1 if q % 2 else 0.95), y - (0 if q % 2 else 0.1) * (j / 4), math.sin(q * 6.2832 / n) * rr * (1 if q % 2 else 0.95)) for q in range(n)])
    rings[0] = [(p[0] * 0.02, 5.1, p[2] * 0.02) for p in rings[1]]
    m.loft(rings, (0.5, 0.48, 0.38), closed=True, caps=False, part='D'); m.loft([[(p[0] * 0.98, p[1] - 0.04, p[2] * 0.98) for p in reversed(q)] for q in rings], (0.36, 0.35, 0.28), closed=True, caps=False, part='D')
    for q in range(0, n, 2): p = rings[-1][q]; m.quad([(p[0], p[1], p[2]), (p[0] + 0.03, p[1], p[2]), (0.03, 1.1, 0), (0, 1.1, 0)], (0.6, 0.58, 0.5), two=True)

# ---- a street nobody looks after any more
def trash_a(m): binbag(m, -0.4, 0.1, 1.1, 1); binbag(m, 0.25, -0.15, 1.25, 2); binbag(m, 0.05, 0.42, 0.95, 3); m.box(0.55, 0, 0.1, 1.05, 0.38, 0.5, (0.55, 0.45, 0.33), rot=[('y', 0.4)]); litter(m, 21, 9, 1.5)
def trash_b(m):
    r = random.Random(12); litter(m, 22, 14, 1.9); litter(m, 23, 9, 1.0)
    for k in range(4): x, z = -1.2 + 2.4 * r.random(), -1.1 + 2.2 * r.random(); m.box(x - 0.24, 0, z - 0.18, x + 0.24, 0.2 + 0.15 * r.random(), z + 0.18, (0.55, 0.45, 0.33), rot=[('y', r.random() * 3)])
    for k in range(7): x, z = -1.4 + 2.8 * r.random(), -1.3 + 2.6 * r.random(); m.cyl(0.045, x - 0.09, x + 0.09, 0.045, z, (0.45 + 0.2 * r.random(), 0.42, 0.36), seg=6, axis='x')
def carparts(m):
    r = random.Random(5); m.box(-1.0, 0, -0.12, 0.75, 0.16, 0.1, (0.2, 0.2, 0.21), bev=0.04, rot=[('y', 0.35)]); m.cyl(0.31, 0, 0.2, 0.9, 0.75, (0.1, 0.1, 0.11), seg=12, bev=0.05); m.cyl(0.17, 0.15, 0.21, 0.9, 0.75, (0.55, 0.56, 0.57), seg=9)
    for k in range(26): x, z = r.gauss(0, 0.7), r.gauss(0, 0.6); s = 0.03 + 0.05 * r.random(); m.quad([(x - s, 0.015, z - s), (x + s, 0.02, z - s * 0.4), (x + s * 0.4, 0.015, z + s), (x - s, 0.02, z + s * 0.6)][::-1], (0.62, 0.7, 0.72))
    m.box(-0.5, 0.0, 0.5, 0.2, 0.05, 1.0, (0.4, 0.17, 0.13), rot=[('y', -0.5)], nobottom=False)
def bikes(m):
    for dx, c, a in ((0, (0.45, 0.2, 0.15), 0.2), (0.75, (0.24, 0.33, 0.36), -0.5)):
        n = Model('t')
        for z in (-0.5, 0.52):
            for k in range(14): q = k * 6.2832 / 14; q2 = (k + 1) * 6.2832 / 14; n.quad([(math.cos(q) * 0.33, 0.06, z + math.sin(q) * 0.33), (math.cos(q2) * 0.33, 0.06, z + math.sin(q2) * 0.33), (math.cos(q2) * 0.28, 0.06, z + math.sin(q2) * 0.28), (math.cos(q) * 0.28, 0.06, z + math.sin(q) * 0.28)][::-1], (0.1, 0.1, 0.11))
        for a0, b0 in (((0, -0.5), (0.05, 0.0)), ((0.05, 0.0), (0.42, -0.12)), ((0.42, -0.12), (0.45, 0.4)), ((0.05, 0.0), (0.45, 0.4)), ((0, 0.52), (0.62, 0.36)), ((0, -0.5), (0.42, -0.12))):
            L = math.hypot(b0[0] - a0[0], b0[1] - a0[1]); ux, uz = (b0[0] - a0[0]) / L, (b0[1] - a0[1]) / L; w = 0.022; n.quad([(a0[0] - uz * w, 0.1, a0[1] + ux * w), (b0[0] - uz * w, 0.1, b0[1] + ux * w), (b0[0] + uz * w, 0.1, b0[1] - ux * w), (a0[0] + uz * w, 0.1, a0[1] - ux * w)], c, two=True)
        n.box(0.38, 0.07, -0.26, 0.5, 0.13, 0.0, BL, nobottom=False); n.box(0.6, 0.08, 0.12, 0.64, 0.12, 0.62, BL, nobottom=False); move(n, ry=a, dx=dx)
        for p in ('P', 'D'): m.parts[p] += n.parts[p]
def doorfall(m): m.box(-0.5, 0, -1.05, 0.5, 0.06, 1.05, (0.42, 0.31, 0.23), bev=0.015); m.box(-0.36, 0.055, -0.85, 0.36, 0.075, -0.1, (0.36, 0.26, 0.19), nobottom=False); m.box(-0.36, 0.055, 0.1, 0.36, 0.075, 0.85, (0.36, 0.26, 0.19), nobottom=False); litter(m, 31, 6, 1.3); stain(m, 9, 0.5, 0.9, 0.6)
def smashfront(m):  # what comes out of a broken shopfront: glass, stock, a stand
    r = random.Random(17)
    for k in range(60): x, z = -1.6 + 3.2 * r.random(), abs(r.gauss(0, 0.7)); s = 0.03 + 0.07 * r.random(); a = r.random() * 6.28; m.quad([(x + math.cos(a + q) * s, 0.015 + 0.01 * (q > 2), z + math.sin(a + q) * s) for q in (4.7, 3.1, 1.6, 0)], (0.6, 0.69, 0.72))
    m.box(-1.1, 0, 0.55, 0.2, 0.3, 1.0, STEEL, rot=[('y', 0.3)]); m.box(-0.9, 0.3, 0.6, 0.1, 0.34, 0.95, (0.6, 0.6, 0.58), rot=[('y', 0.3)], nobottom=False)
    for k in range(6): x, z = -1.3 + 2.6 * r.random(), 0.5 + 1.2 * r.random(); m.box(x - 0.13, 0, z - 0.09, x + 0.13, 0.12, z + 0.09, (0.5 + 0.15 * r.random(), 0.38, 0.28), rot=[('y', r.random() * 3)])
    litter(m, 33, 6, 1.4)

FK = dict(reach=0.8, rays=16); VK = dict(reach=1.1, grime=0.35); PLACES = {}
def add(n, f, **kw): PLACES[n] = (f, kw)
add('engine', engine, **VK); add('engine_s2', engine_wreck, **VK)
add('firebay', firebay, **FK); add('firebay_x', firebay_x, **FK); add('firesign', firesign, reach=0.4, rays=12, ground=False); add('fireroof', fireroof, reach=0.2, rays=8, ground=False)
add('gunsign', standsign('GUNS', (0.2, 0.21, 0.2), (0.78, 0.6, 0.27), 1.1), reach=0.5, rays=12, ground=False); add('marketsign', standsign('MARKET', (0.25, 0.38, 0.27), (0.86, 0.83, 0.72), 1.15), reach=0.5, rays=12, ground=False)
for n, f in dict(cartrow=cartrow, carttip=carttip, fruitstand=fruitstand, b_scrap_a=scrap_a, b_scrap_b=scrap_b, b_scrap_c=scrap_c, b_scrap_x=scrap_x, b_gate=scrapgate, lookout=lookout, sbring=sbring, fortflag=fortflag, growbed=growbed, rainbarrel=rainbarrel, dropcrate=dropcrate, trash_a=trash_a, trash_b=trash_b, carparts=carparts, bikes=bikes, doorfall=doorfall, smashfront=smashfront).items(): add(n, f, **FK)
add('chute', chute, reach=0.6, rays=8, ground=False)
