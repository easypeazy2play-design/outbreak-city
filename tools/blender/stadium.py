# Arroyo Stadium, and what goes up on its pitch when it becomes the city's shelter.
# The stadium is drawn at half size (everything here is halved at the end) and put into the game at twice the scale.
import math, random
import bpy, bmesh
from mathutils import Matrix
from kit import Model, g2b
import places
from places import text
places.FONT.update({'O': ['111', '101', '101', '101', '111'], 'Y': ['101', '101', '010', '010', '010'], 'D': ['110', '101', '101', '101', '110'], 'U': ['101', '101', '101', '101', '111'], 'H': ['101', '101', '111', '101', '101'], 'L': ['100', '100', '100', '100', '111'], ' ': ['0', '0', '0', '0', '0']})
CON = (0.56, 0.54, 0.5); CON2 = (0.47, 0.455, 0.425); CON3 = (0.63, 0.61, 0.56); DARK = (0.1, 0.105, 0.11); STEEL = (0.38, 0.4, 0.42); RUST = (0.36, 0.25, 0.19)
SEAT = [(0.27, 0.33, 0.38), (0.31, 0.37, 0.41), (0.5, 0.46, 0.38), (0.35, 0.29, 0.26)]; GRASS = [(0.27, 0.33, 0.19), (0.31, 0.37, 0.215)]; LINE = (0.72, 0.72, 0.67); OLIVE = (0.32, 0.335, 0.25); TAN = (0.52, 0.47, 0.36)
FX, FZ, R0, GAPW = 53.0, 22.5, 6.0, 4.6      # half the pitch, its corner radius, half the width of the way in

# the pitch's outline pushed outwards by d: points, their outward directions, and a number for the section they belong to
def ring():
    out = []; sx, sz = FX - R0, FZ - R0
    def run(a, b, n, nx, nz):
        for k in range(n): t = k / n; out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, nx, nz, 0))
    def bend(cx, cz, a0):
        for k in range(5): a = a0 + k / 5 * math.pi / 2; out.append((cx, cz, math.cos(a), math.sin(a), R0))
    run((GAPW, FZ), (-GAPW, FZ), 1, 0, 1)                                   # the way in (nothing is built here)
    run((-GAPW, FZ), (-sx, FZ), 7, 0, 1); bend(-sx, sz, math.pi / 2)
    run((-FX, sz), (-FX, -sz), 5, -1, 0); bend(-sx, -sz, math.pi)
    run((-sx, -FZ), (-2.2, -FZ), 7, 0, -1); run((-2.2, -FZ), (2.2, -FZ), 1, 0, -1); run((2.2, -FZ), (sx, -FZ), 7, 0, -1); bend(sx, -sz, math.pi * 1.5)
    run((FX, -sz), (FX, sz), 5, 1, 0); bend(sx, sz, 0)
    run((sx, FZ), (GAPW, FZ), 7, 0, 1); return out
def at(p, d, y): return (p[0] + p[2] * (p[4] + d), y, p[1] + p[3] * (p[4] + d))
def face(m, pts, n, col, colf=None):  # a face that looks along n
    a, b, c = pts[0], pts[1], pts[2]; u = [b[i] - a[i] for i in range(3)]; v = [c[i] - a[i] for i in range(3)]
    k = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2]
    pts = list(pts) if k > 0 else list(reversed(pts)); bm = bmesh.new(); bm.faces.new([bm.verts.new(g2b(p)) for p in pts]); me = bpy.data.meshes.new('q'); bm.to_mesh(me); bm.free(); me.calc_loop_triangles(); m.parts['D'].append((me, col, None))
def mix(a, b, k): return tuple(a[i] + (b[i] - a[i]) * k for i in range(3))
def shade(c, k): return tuple(min(1, q * k) for q in c)

def profile():  # (offset, height, what) from the edge of the pitch to the outside wall
    P = [(0, 0), (0, 1.35)]; d, y = 1.0, 1.35; P.append((d, y)); rows = []
    for k in range(11): rows.append((len(P) - 1, 'low', k)); P.append((d, y + 0.44)); d += 0.86; y += 0.44; P.append((d, y))
    P.append((d + 2.6, y)); d += 2.6; P.append((d, y + 2.5)); y += 2.5; P.append((d + 0.5, y)); d += 0.5
    for k in range(9): rows.append((len(P) - 1, 'up', k)); P.append((d, y + 0.6)); d += 0.86; y += 0.6; P.append((d, y))
    P.append((d + 1.4, y)); d += 1.4; P.append((d, y + 1.1)); return P, rows, d + 0.5, y + 1.1

def stadium(m):
    rnd = random.Random(5); G = ring(); N = len(G); P, rows, D, TOP = profile(); rowAt = {r[0]: r for r in rows}
    sec = 0; secs = []
    for k in range(N): secs.append(sec); sec += 1
    for k in range(N):
        a, b = G[k], G[(k + 1) % N]
        if k == 0: continue
        mx, mz = (a[2] + b[2]) / 2, (a[3] + b[3]) / 2; bend = a[4] > 0 and b[4] > 0 or a[4] != b[4]; steps = k == 25 - 1
        def lerp2(d, y, t):
            p, q = at(a, d, y), at(b, d, y); return tuple(p[i] + (q[i] - p[i]) * t for i in range(3))
        L0 = math.dist(at(a, 5, 0), at(b, 5, 0)); ais = 0 if steps else min(0.3, 1.1 / L0) if k % 1 == 0 else 0
        base = SEAT[0] if (secs[k] // 2) % 3 == 0 else SEAT[1] if (secs[k] // 2) % 3 == 1 else SEAT[2]
        for j in range(len(P) - 1):
            (d0, y0), (d1, y1) = P[j], P[j + 1]; tread = abs(y1 - y0) < 1e-6; n = (0, 1, 0) if tread else (-mx, 0, -mz)
            c = CON3 if j < 2 else CON2 if not tread else CON; c = shade(c, rnd.uniform(0.95, 1.04))
            face(m, [lerp2(d0, y0, 0), lerp2(d0, y0, 1), lerp2(d1, y1, 1), lerp2(d1, y1, 0)], n, c)
            r = rowAt.get(j - 1)
            if r and tread and not steps:  # seats along this step, with an aisle at one end
                s0 = ais; parts = 3 if L0 > 5 else 2
                for q in range(parts):
                    t0, t1 = s0 + (1 - s0) * q / parts, s0 + (1 - s0) * (q + 1) / parts; sc = shade(base, rnd.uniform(0.86, 1.1)) if rnd.random() > 0.05 else mix(base, RUST, 0.5)
                    b0, b1, h = d0 + 0.42, d0 + 0.8, y0 + 0.44
                    face(m, [lerp2(b0, h, t0), lerp2(b0, h, t1), lerp2(b1, h, t1), lerp2(b1, h, t0)], (0, 1, 0), sc)
                    face(m, [lerp2(b0, y0, t0), lerp2(b0, y0, t1), lerp2(b0, h, t1), lerp2(b0, h, t0)], (-mx, 0, -mz), shade(sc, 0.72))
                    face(m, [lerp2(b1, h, t0), lerp2(b1, h, t1), lerp2(b1 + 0.08, h + 0.4, t1), lerp2(b1 + 0.08, h + 0.4, t0)], (-mx, 0.2, -mz), shade(sc, 1.08))
        # back of house: the wall between the decks has ways through it
        wy = next(P[j][1] for j in range(len(P) - 1) if P[j + 1][1] - P[j][1] > 2); wd = next(P[j][0] for j in range(len(P) - 1) if P[j + 1][1] - P[j][1] > 2)
        if k % 2 == 0: face(m, [lerp2(wd - 0.03, wy, 0.3), lerp2(wd - 0.03, wy, 0.7), lerp2(wd - 0.03, wy + 2.05, 0.7), lerp2(wd - 0.03, wy + 2.05, 0.3)], (-mx, 0, -mz), DARK)
        if not steps:
            for d, y in ((0.12, 1.35), (wd - 2.5, wy), (P[-2][0] - 1.35, P[-2][1])): face(m, [lerp2(d, y, 0), lerp2(d, y, 1), lerp2(d, y + 0.9 if y > 2 else y + 0.35, 1), lerp2(d, y + 0.9 if y > 2 else y + 0.35, 0)], (-mx, 0, -mz), STEEL if y > 2 else CON3)
        # outside: a plinth, tall bays between fins, a gallery and a cornice
        o = (mx, 0, mz); q = lambda d, y0, y1, t0, t1, c: face(m, [lerp2(d, y0, t0), lerp2(d, y0, t1), lerp2(d, y1, t1), lerp2(d, y1, t0)], o, c)
        q(D, 0, 0.9, 0, 1, CON2); q(D, 0.9, 5.2, 0, 1, shade(CON, rnd.uniform(0.94, 1.02))); q(D + 0.04, 0.9 if k % 3 else 0, 4.3, 0.22, 0.78, DARK if k % 3 else (0.24, 0.27, 0.29))
        q(D + 0.35, 5.2, 6.3, 0, 1, CON3); face(m, [lerp2(D, 6.3, 0), lerp2(D, 6.3, 1), lerp2(D + 0.35, 6.3, 1), lerp2(D + 0.35, 6.3, 0)], (0, 1, 0), CON3)
        q(D - 0.6, 6.3, 10.4, 0, 1, (0.2, 0.22, 0.235)); q(D, 10.4, TOP + 0.4, 0, 1, shade(CON, rnd.uniform(0.95, 1.03))); face(m, [lerp2(D - 0.6, 10.4, 0), lerp2(D - 0.6, 10.4, 1), lerp2(D, 10.4, 1), lerp2(D, 10.4, 0)], (0, -1, 0), CON2)
        face(m, [lerp2(P[-1][0], TOP, 0), lerp2(P[-1][0], TOP, 1), lerp2(D, TOP + 0.4, 1), lerp2(D, TOP + 0.4, 0)], (0, 1, 0), CON3)
        for t, w in ((0, 0.05), (0.5, 0.035)):  # fins
            i0, i1 = lerp2(D - 0.6, 0, max(0, t - w)), lerp2(D - 0.6, 0, t + w); e0, e1 = lerp2(D + 0.75, 0, max(0, t - w)), lerp2(D + 0.75, 0, t + w); H = TOP + 0.7; up = lambda p, y: (p[0], y, p[2]); T = (b[0] - a[0] + (b[2] - a[2]) * 20, 0, b[1] - a[1] + (b[3] - a[3]) * 20)
            face(m, [e0, e1, up(e1, H), up(e0, H)], o, CON3); face(m, [i0, e0, up(e0, H), up(i0, H)], (-T[0], 0, -T[2]), CON3); face(m, [i1, e1, up(e1, H), up(i1, H)], T, CON2); face(m, [up(i0, H), up(e0, H), up(e1, H), up(i1, H)], (0, 1, 0), CON3)
    # the way in: walls either side cut through the stand, and the name over it
    for s in (-1, 1):
        x = s * GAPW; pts = [(FZ + d, y) for d, y in P] + [(FZ + D, TOP + 0.4), (FZ + D, 0)]
        for j in range(len(P) - 1):
            (d0, y0), (d1, y1) = P[j], P[j + 1]
            if d1 - d0 > 1e-6: face(m, [(x, 0, FZ + d0), (x, 0, FZ + d1), (x, y1, FZ + d1), (x, y0, FZ + d0)], (-s, 0, 0), CON if y0 > 2 else CON3)
        face(m, [(x, 0, FZ + P[-1][0]), (x, 0, FZ + D), (x, TOP + 0.4, FZ + D), (x, TOP, FZ + P[-1][0])], (-s, 0, 0), CON)
        m.box(x - 0.9 if s < 0 else x, 0, FZ + D - 1.4, x if s < 0 else x + 0.9, 13.6, FZ + D + 1.6, CON3, nobottom=True)
        for z in (3, 9, 15): m.box(x - s * 0.02, 2.6, FZ + z, x - s * 0.12, 3.0, FZ + z + 1.6, (0.75, 0.7, 0.55), nobottom=False)
    m.box(-GAPW, 7.4, FZ + D - 1.0, GAPW, 11.6, FZ + D + 1.4, (0.16, 0.18, 0.2), nobottom=False); m.box(-GAPW, 11.6, FZ + D - 1.2, GAPW, 12.2, FZ + D + 1.6, CON3, nobottom=False)
    text(m, 'ARROYO', 9.7, 1.45, FZ + D + 1.41, (0.78, 0.75, 0.66)); text(m, 'STADIUM', 7.9, 1.2, FZ + D + 1.41, (0.78, 0.75, 0.66))
    # up into the seats from the pitch
    m.box(-1.6, 0, -FZ, -1.45, 2.0, -FZ + 2.6, STEEL, nobottom=False); m.box(1.45, 0, -FZ, 1.6, 2.0, -FZ + 2.6, STEEL, nobottom=False)
    for k in range(5): m.box(-1.45, 0, -FZ + 2.6 - k * 0.52, 1.45, 0.27 * (k + 1), -FZ + 2.6 - (k + 1) * 0.52, shade(CON3, 1 - 0.03 * (k % 2)))
    # the pitch
    n = 16; w = 2 * 47 / n
    face(m, [(-FX, 0.03, -FZ), (FX, 0.03, -FZ), (FX, 0.03, FZ), (-FX, 0.03, FZ)], (0, 1, 0), (0.36, 0.33, 0.27))
    for k in range(n): face(m, [(-47 + k * w, 0.05, -19.5), (-47 + (k + 1) * w, 0.05, -19.5), (-47 + (k + 1) * w, 0.05, 19.5), (-47 + k * w, 0.05, 19.5)], (0, 1, 0), GRASS[k % 2])
    def ln(x0, z0, x1, z1): face(m, [(x0, 0.07, z0), (x1, 0.07, z0), (x1, 0.07, z1), (x0, 0.07, z1)], (0, 1, 0), LINE)
    for z in (-19.5, 19.3): ln(-47, z, 47, z + 0.2)
    for x in range(-40, 41, 8): ln(x - 0.1, -19.5, x + 0.1, 19.5)
    for x in (-47, 46.8): ln(x, -19.5, x + 0.2, 19.5)
    face(m, [(-4.4, 0.06, FZ), (4.4, 0.06, FZ), (4.4, 0.06, FZ + D + 1.5), (-4.4, 0.06, FZ + D + 1.5)], (0, 1, 0), (0.41, 0.4, 0.375))
    for s in (-1, 1): # goalposts
        x = s * 48.4; Y = (0.62, 0.56, 0.3); m.cyl(0.11, 0, 2.9, x, 0, Y, seg=6); m.box(x - 0.08, 2.85, -2.8, x + 0.08, 3.02, 2.8, Y, nobottom=False)
        for z in (-2.8, 2.8): m.cyl(0.07, 2.9, 7.5, x, z, Y, seg=5)
    # press box over the far stand, a scoreboard at one end, floodlights at the corners
    zb = -(FZ + D - 1.6); m.box(-21, TOP - 1.0, zb - 1.4, 21, TOP + 3.6, zb + 3.2, CON3, nobottom=False)
    for k in range(12): m.box(-20.2 + k * 3.4, TOP + 0.7, zb + 3.18, -17.2 + k * 3.4, TOP + 2.7, zb + 3.24, (0.1, 0.14, 0.16), nobottom=False)
    m.box(-22, TOP + 3.6, zb - 1.8, 22, TOP + 4.0, zb + 4.4, CON2, nobottom=False)
    xs = -(FX + D - 2.0)
    for z in (-6, 6): m.box(xs - 0.4, TOP - 3, z - 0.35, xs + 0.4, TOP + 3, z + 0.35, STEEL, nobottom=False)
    m.box(xs - 0.7, TOP + 2.2, -10.5, xs + 0.7, TOP + 9.4, 10.5, (0.14, 0.155, 0.17), nobottom=False); m.box(xs + 0.68, TOP + 2.7, -9.9, xs + 0.76, TOP + 7.0, 9.9, (0.06, 0.07, 0.07), nobottom=False)
    for z in (-6.4, 0, 6.4): m.box(xs + 0.76, TOP + 7.5, z - 2.4, xs + 0.8, TOP + 8.9, z + 2.4, (0.55, 0.52, 0.43), nobottom=False)
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * (FX + D * 0.62), sz * (FZ + D * 0.62); lx, lz = -sx * 0.62, -sz * 0.78
            for q in (-0.7, 0.7): m.cyl(0.24, 7, 27.5, x + q * lz, z - q * lx, STEEL, seg=6)
            for y in range(10, 27, 4): m.box(x - 0.75, y, z - 0.09, x + 0.75, y + 0.16, z + 0.09, STEEL, nobottom=False, rot=[('y', -math.atan2(-lx, lz))])
            a = math.atan2(lx, lz)
            m.box(x - 4.0, 26.5, z - 0.3, x + 4.0, 31.5, z + 0.1, (0.24, 0.25, 0.26), nobottom=False, rot=[('y', a)])
            for r in range(3):
                for c in range(5):
                    u = -3.1 + c * 1.55; m.box(x + u * math.cos(a) + 0.35 * lx - 0.6, 27.0 + r * 1.55, z - u * math.sin(a) + 0.35 * lz - 0.12, x + u * math.cos(a) + 0.35 * lx + 0.6, 28.2 + r * 1.55, z - u * math.sin(a) + 0.35 * lz + 0.12, (0.8, 0.78, 0.68), nobottom=False, rot=[('y', a)])
    for part in m.parts.values():
        for me, c, f in part: me.transform(Matrix.Scale(0.5, 4)); me.update()

# ---------- the camp ----------
def armytent(m):  # a long tent you can see into: open at both ends
    w, h, e, l = 2.5, 2.75, 1.5, 3.2; c = OLIVE
    for s in (-1, 1):
        face(m, [(s * w, e, -l), (s * w, e, l), (0, h, l), (0, h, -l)], (s, 1.4, 0), shade(c, 1.12)); face(m, [(s * w, e, -l), (s * w, e, l), (0, h, l), (0, h, -l)], (-s, -1.4, 0), shade(c, 0.6))
        face(m, [(s * w, 0, -l), (s * w, 0, l), (s * w, e, l), (s * w, e, -l)], (s, 0, 0), shade(c, 0.95)); face(m, [(s * w, 0, -l), (s * w, 0, l), (s * w, e, l), (s * w, e, -l)], (-s, 0, 0), shade(c, 0.6))
        for z in (-l, 0, l): m.box(s * w - 0.05, 0, z - 0.05, s * w + 0.05, e + 0.05, z + 0.05, (0.42, 0.36, 0.27), nobottom=False)
        for z in (-l, l):
            for n in (1, -1): face(m, [(s * w, 0, z), (s * w, e, z), (0, h, z), (s * 0.75, 1.9, z), (s * 1.5, 0, z)], (0, 0, n * (1 if z > 0 else -1)), shade(c, 1.0 if n > 0 else 0.6))
        for z in (-l + 0.4, l - 0.4): m.prism([(z, e), (z + 0.05, e), (z + 0.05, e - 0.05)], s * w, s * (w + 0.02), (0.6, 0.58, 0.5), part='D')
    m.box(-0.05, h - 0.02, -l - 0.15, 0.05, h + 0.06, l + 0.15, (0.42, 0.36, 0.27), nobottom=False)
def medtent(m):
    armytent(m); r = (0.55, 0.16, 0.13)
    for s in (-1, 1):
        m.box(-0.9, 2.95, -0.28, 0.9, 3.0, 0.28, r, nobottom=False); 
    m.box(-0.28, 2.95, -0.9, 0.28, 3.0, 0.9, r, nobottom=False); m.box(-1.0, 2.85, -1.0, 1.0, 2.95, 1.0, (0.82, 0.81, 0.76), nobottom=False)
def floodlight(m):
    m.box(-0.55, 0.35, -0.9, 0.55, 1.15, 0.9, (0.55, 0.47, 0.2), bev=0.05); m.box(-0.06, 0.35, 0.9, 0.06, 0.5, 1.7, STEEL, nobottom=False)
    for s in (-1, 1): m.cyl(0.3, -0.09, 0.09, 0, 0, DARK, seg=10, axis='x') if False else m.box(s * 0.62 - 0.08, 0, -0.32, s * 0.62 + 0.08, 0.6, 0.32, DARK)
    m.cyl(0.07, 1.1, 5.6, 0, 0, STEEL, seg=6); m.box(-0.9, 5.45, -0.07, 0.9, 5.6, 0.07, STEEL, nobottom=False)
    for x in (-0.68, 0.68):
        for y in (5.1, 5.75): m.box(x - 0.28, y, 0.05, x + 0.28, y + 0.42, 0.28, (0.82, 0.79, 0.66), nobottom=False)
def toiletbox(m):
    c = (0.24, 0.34, 0.38); m.box(-0.55, 0, -0.55, 0.55, 2.15, 0.55, c, bev=0.03); m.box(-0.42, 0.12, 0.54, 0.42, 1.95, 0.6, shade(c, 1.35), nobottom=False); m.box(-0.6, 2.15, -0.6, 0.6, 2.28, 0.6, (0.7, 0.71, 0.7), bev=0.04, nobottom=False); m.box(0.26, 1.0, 0.6, 0.36, 1.12, 0.63, DARK, nobottom=False)
def servingline(m):
    m.box(-1.8, 0.72, -0.4, 1.8, 0.78, 0.4, (0.62, 0.6, 0.55), nobottom=False)
    for x in (-1.7, 0, 1.7):
        for z in (-0.32, 0.32): m.box(x - 0.03, 0, z - 0.03, x + 0.03, 0.72, z + 0.03, STEEL, nobottom=False)
    for x in (-1.25, -0.45, 0.35): m.cyl(0.24, 0.78, 1.1, x, 0, (0.55, 0.56, 0.57), seg=10); m.cyl(0.2, 1.1, 1.12, x, 0, (0.4, 0.28, 0.16), seg=10)
    m.box(0.8, 0.78, -0.25, 1.6, 0.98, 0.25, (0.66, 0.58, 0.44), nobottom=False)
def watertank(m):
    m.box(-1.0, 0.35, -1.5, 1.0, 1.75, 1.5, OLIVE, bev=0.18, seg=2)
    for x in (-1.02, 1.02):
        for z in (-0.8, 0.8): m.box(x - 0.1, 0, z - 0.36, x + 0.1, 0.72, z + 0.36, DARK)
    m.box(-0.3, 0.5, 1.48, 0.3, 0.62, 1.62, STEEL, nobottom=False); m.box(-0.5, 1.2, 1.49, 0.5, 1.45, 1.52, (0.8, 0.79, 0.72), nobottom=False)
def genset(m):
    m.box(-0.75, 0.15, -1.2, 0.75, 1.35, 1.2, (0.4, 0.41, 0.36), bev=0.05); m.box(-0.8, 0, -1.25, 0.8, 0.15, 1.25, DARK)
    for k in range(6): m.box(0.74, 0.4 + k * 0.13, -0.8, 0.77, 0.47 + k * 0.13, 0.4, DARK, nobottom=False)
    m.cyl(0.07, 1.35, 1.9, -0.4, -0.8, DARK, seg=6); m.box(-0.3, 0.75, 1.19, 0.3, 1.15, 1.23, (0.7, 0.62, 0.3), nobottom=False)
def blastwall(m):  # a tall concrete section, the kind they put round a base
    m.prism([(-0.55, 0), (-0.55, 0.22), (-0.14, 0.5), (-0.1, 3.0), (0.1, 3.0), (0.14, 0.5), (0.55, 0.22), (0.55, 0)], -0.75, 0.75, CON3, part='D', bev=0.02)

STADIUM = {'stadium': (stadium, dict(reach=1.2, grime=0.25)), 'armytent': (armytent, dict(reach=1.2, grime=0.3)), 'medtent': (medtent, dict(reach=1.2, grime=0.3)), 'floodlight': (floodlight, dict(reach=0.8, grime=0.4)), 'toiletbox': (toiletbox, dict(reach=0.8, grime=0.4)), 'servingline': (servingline, dict(reach=0.8)), 'watertank': (watertank, dict(reach=0.9, grime=0.5)), 'genset': (genset, dict(reach=0.8, grime=0.4)), 'blastwall': (blastwall, dict(reach=1.0, grime=0.5))}
