# Furniture: every piece sits on y = 0, centred on x/z, front facing +z. Sizes match FT in src/furniture.js.
import math, random
wood = (0.5, 0.33, 0.19); woodL = (0.7, 0.52, 0.33); woodD = (0.31, 0.2, 0.13); metal = (0.6, 0.62, 0.64); metalD = (0.32, 0.33, 0.35)
black = (0.09, 0.09, 0.1); white = (0.9, 0.9, 0.88); cream = (0.87, 0.81, 0.69); blueF = (0.33, 0.43, 0.56); redF = (0.62, 0.32, 0.25)
green = (0.24, 0.5, 0.24); screen = (0.1, 0.16, 0.24); glass = (0.58, 0.74, 0.79); red = (0.74, 0.16, 0.13); blue = (0.22, 0.36, 0.62)
steel = (0.74, 0.76, 0.78); mint = (0.56, 0.77, 0.71); olive = (0.35, 0.38, 0.23); sheet = (0.93, 0.94, 0.96); tan = (0.76, 0.62, 0.42); teal = (0.25, 0.5, 0.52); mustard = (0.82, 0.62, 0.22)
def shade(c, k): return tuple(min(1, v * k) for v in c)
def legs(m, w, d, h, t, c, inset=0.05, taper=0.7):
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * (w / 2 - inset), sz * (d / 2 - inset); m.box(x - t / 2, 0, z - t / 2, x + t / 2, h, z + t / 2, c)
def cushion(m, x0, y0, z0, x1, y1, z1, c, part='D'): m.box(x0, y0, z0, x1, y1, z1, c, bev=0.05, seg=2, nobottom=False, part=part)
CL = (0.82, 0.82, 0.82)  # cloth that takes its colour in the game (part P)

def sofa(m):
    c = CL; m.box(-0.98, 0.1, -0.4, 0.98, 0.36, 0.4, shade(c, 0.85), bev=0.03, part='P')
    m.box(-0.98, 0.3, -0.42, 0.98, 0.84, -0.22, c, bev=0.07, seg=2, nobottom=False, part='P')
    for s in (-1, 1): m.box(s * 0.8, 0.1, -0.42, s * 1.0, 0.62, 0.42, c, bev=0.07, seg=2, part='P')
    for x in (-0.4, 0.4): cushion(m, x - 0.395, 0.34, -0.24, x + 0.395, 0.5, 0.41, shade(c, 1.12), 'P'); cushion(m, x - 0.38, 0.48, -0.26, x + 0.38, 0.82, -0.1, shade(c, 1.08), 'P')
    m.box(-0.78, 0.5, -0.08, -0.42, 0.8, 0.04, tan, bev=0.05, seg=2, nobottom=False, rot=[('x', -0.35), ('y', 0.3)]); legs(m, 1.96, 0.8, 0.1, 0.06, woodD)
def armchair(m):
    c = CL; m.box(-0.4, 0.1, -0.38, 0.4, 0.36, 0.38, shade(c, 0.85), bev=0.03, part='P'); m.box(-0.4, 0.3, -0.4, 0.4, 0.85, -0.2, c, bev=0.07, seg=2, nobottom=False, part='P')
    for s in (-1, 1): m.box(s * 0.27, 0.1, -0.4, s * 0.425, 0.6, 0.4, c, bev=0.06, seg=2, part='P')
    cushion(m, -0.27, 0.34, -0.22, 0.27, 0.5, 0.39, shade(c, 1.15), 'P'); legs(m, 0.8, 0.76, 0.1, 0.05, woodD)
def coffee(m):
    m.box(-0.55, 0.36, -0.27, 0.55, 0.42, 0.27, woodL, bev=0.02, nobottom=False); m.box(-0.5, 0.13, -0.22, 0.5, 0.16, 0.22, wood, nobottom=False); legs(m, 1.1, 0.54, 0.36, 0.05, wood)
    m.box(-0.3, 0.42, -0.12, -0.04, 0.45, 0.08, red); m.box(-0.28, 0.45, -0.1, -0.06, 0.475, 0.07, cream); m.cyl(0.045, 0.42, 0.52, 0.25, 0.06, white, seg=8)
def tv(m):
    m.box(-0.65, 0.06, -0.21, 0.65, 0.46, 0.21, wood, bev=0.02); m.box(-0.6, 0.12, 0.205, -0.03, 0.4, 0.222, woodL, bev=0.01); m.box(0.03, 0.12, 0.205, 0.6, 0.4, 0.222, woodL, bev=0.01)
    m.box(-0.62, 0.52, -0.035, 0.62, 1.16, 0.025, black, bev=0.015, nobottom=False); m.box(-0.585, 0.56, 0.02, 0.585, 1.13, 0.032, screen); m.box(-0.2, 0.46, -0.1, 0.2, 0.48, 0.1, black); m.box(-0.04, 0.46, -0.04, 0.04, 0.56, 0.0, black)
    m.quad([(-0.5, 0.95, 0.034), (-0.1, 1.1, 0.034), (0.1, 1.1, 0.034), (-0.5, 0.86, 0.034)], (0.2, 0.28, 0.38)); legs(m, 1.2, 0.36, 0.07, 0.05, black)
def _bed(m, w, d, frame, blanket, head=0.95, pillows=2, pc=white):
    h = d / 2; m.box(-w / 2, 0.12, -h, w / 2, 0.32, h, frame, bev=0.02); m.box(-w / 2, 0, -h, w / 2, head, -h + 0.07, shade(frame, 0.8), bev=0.03); m.box(-w / 2, 0.1, h - 0.06, w / 2, 0.42, h, shade(frame, 0.8), bev=0.03)
    cushion(m, -w / 2 + 0.03, 0.3, -h + 0.08, w / 2 - 0.03, 0.52, h - 0.06, white); m.box(-w / 2 + 0.01, 0.36, -h + 0.72, w / 2 - 0.01, 0.565, h - 0.05, CL, bev=0.05, seg=2, nobottom=False, part='P')
    m.box(-w / 2 + 0.01, 0.38, -h + 0.62, w / 2 - 0.01, 0.585, -h + 0.86, shade(CL, 1.18), bev=0.04, seg=2, nobottom=False, part='P')
    pw = (w - 0.14) / pillows
    for k in range(pillows): x = -w / 2 + 0.07 + pw * (k + 0.5); m.box(x - pw * 0.46, 0.5, -h + 0.13, x + pw * 0.46, 0.63, -h + 0.52, pc, bev=0.06, seg=2, nobottom=False)
    legs(m, w, d, 0.13, 0.08, shade(frame, 0.7))
def bed(m): _bed(m, 1.55, 2.05, wood, blue)
def bedS(m): _bed(m, 0.95, 2.0, metalD, green, 0.8, 1)
def dresser(m):
    m.box(-0.58, 0.07, -0.24, 0.58, 0.9, 0.23, wood, bev=0.02); m.box(-0.6, 0.89, -0.25, 0.6, 0.95, 0.25, woodL, bev=0.015, nobottom=False)
    for k in range(3):
        for s in (-1, 1): x0, x1 = sorted((s * 0.02, s * 0.55)); m.box(x0, 0.12 + k * 0.26, 0.225, x1, 0.35 + k * 0.26, 0.25, woodL, bev=0.01); m.box((x0 + x1) / 2 - 0.06, 0.23 + k * 0.26, 0.25, (x0 + x1) / 2 + 0.06, 0.255 + k * 0.26, 0.27, metal)
    m.cyl(0.05, 0.95, 1.1, 0.35, -0.02, teal, seg=8, r2=0.035); m.box(-0.45, 0.95, -0.14, -0.2, 1.17, -0.1, woodD, rot=[('x', -0.15)]); m.box(-0.425, 0.975, -0.1, -0.225, 1.145, -0.095, cream, rot=[('x', -0.15)]); legs(m, 1.12, 0.44, 0.08, 0.06, woodD)
def wardrobe(m):
    m.box(-0.53, 0.06, -0.29, 0.53, 1.9, 0.27, woodL, bev=0.02); m.box(-0.56, 1.88, -0.31, 0.56, 1.96, 0.31, wood, bev=0.02, nobottom=False); m.box(-0.55, 0, -0.29, 0.55, 0.08, 0.29, wood)
    for s in (-1, 1):
        x0, x1 = sorted((s * 0.012, s * 0.5)); m.box(x0, 0.13, 0.265, x1, 1.84, 0.29, woodL, bev=0.01)
        for y0, y1 in ((0.2, 0.9), (1.0, 1.76)): m.box(x0 + 0.07, y0, 0.288, x1 - 0.07, y1, 0.296, shade(woodL, 0.86))
        m.box(s * 0.05 - 0.012, 0.93, 0.29, s * 0.05 + 0.012, 1.08, 0.32, metal)
def bookshelf(m):
    for s in (-1, 1): m.box(s * 0.46, 0, -0.17, s * 0.5, 1.85, 0.17, wood)
    m.box(-0.47, 0, -0.17, 0.47, 1.85, -0.14, shade(wood, 0.75)); m.box(-0.5, 1.81, -0.175, 0.5, 1.86, 0.175, wood, nobottom=False); r = random.Random(4)
    cols = [(0.62, 0.17, 0.13), (0.16, 0.32, 0.52), (0.74, 0.6, 0.28), (0.2, 0.42, 0.27), (0.84, 0.8, 0.7), (0.4, 0.25, 0.42)]
    for k in range(5):
        y = 0.06 + k * 0.355; m.box(-0.46, y, -0.14, 0.46, y + 0.03, 0.17, woodL, nobottom=False); x = -0.44
        while x < 0.36:
            w = 0.05 + r.random() * 0.06; h = 0.18 + r.random() * 0.1
            if r.random() < 0.86: m.box(x, y + 0.03, -0.12, x + w, y + 0.03 + h, 0.1 + r.random() * 0.04, r.choice(cols))
            x += w + 0.006
def dtable(m):
    m.box(-0.8, 0.7, -0.45, 0.8, 0.76, 0.45, woodL, bev=0.02, nobottom=False); m.box(-0.7, 0.62, -0.37, 0.7, 0.7, 0.37, wood, nobottom=False); legs(m, 1.6, 0.9, 0.7, 0.075, wood, 0.08)
    m.box(-0.18, 0.76, -0.28, 0.18, 0.765, 0.28, (0.8, 0.35, 0.25)); m.cyl(0.13, 0.765, 0.83, 0, 0, white, seg=10, r2=0.17)
    for k, (x, c) in enumerate(((-0.05, red), (0.05, mustard), (0.0, green))): m.blob(0.05, x, 0.85, 0.04 * (k - 1), c, noise=0.02, seed=k)
def chair(m):
    m.box(-0.22, 0.42, -0.22, 0.22, 0.47, 0.23, wood, bev=0.015, nobottom=False); legs(m, 0.44, 0.45, 0.42, 0.045, woodD)
    for s in (-1, 1): m.box(s * 0.16, 0.46, -0.23, s * 0.21, 0.92, -0.185, wood)
    for y in (0.6, 0.72, 0.84): m.box(-0.17, y, -0.22, 0.17, y + 0.07, -0.195, woodL, nobottom=False)
def counter(m):
    m.box(-1.2, 0.08, -0.31, 1.2, 0.88, 0.28, cream); m.box(-1.2, 0, -0.31, 1.2, 0.1, 0.23, shade(cream, 0.5)); m.box(-1.22, 0.87, -0.33, 1.22, 0.93, 0.33, (0.27, 0.27, 0.3), bev=0.015, nobottom=False)
    for k in range(4): x = -1.17 + k * 0.59; m.box(x, 0.14, 0.275, x + 0.565, 0.66, 0.3, shade(cream, 0.93), bev=0.01); m.box(x, 0.69, 0.275, x + 0.565, 0.85, 0.3, shade(cream, 0.93), bev=0.01); m.box(x + 0.2, 0.76, 0.3, x + 0.36, 0.78, 0.32, metal); m.box(x + 0.46, 0.5, 0.3, x + 0.48, 0.62, 0.32, metal)
    m.box(0.32, 0.932, -0.2, 0.86, 0.938, 0.2, steel); m.box(0.37, 0.9, -0.15, 0.81, 0.942, 0.15, (0.4, 0.42, 0.44)); m.cyl(0.015, 0.93, 1.2, 0.59, -0.24, steel, seg=6); m.box(0.575, 1.19, -0.25, 0.605, 1.215, -0.08, steel)
    m.cyl(0.07, 0.93, 1.12, -0.85, -0.1, (0.75, 0.3, 0.22), seg=8); m.box(-0.55, 0.93, -0.22, -0.2, 0.95, 0.05, woodL); m.box(-0.5, 0.95, -0.15, -0.42, 1.2, -0.1, black)
def fridge(m):
    m.box(-0.4, 0.03, -0.35, 0.4, 1.8, 0.29, white, bev=0.03); m.box(-0.395, 0.06, 0.29, 0.395, 1.13, 0.35, white, bev=0.02); m.box(-0.395, 1.16, 0.29, 0.395, 1.79, 0.35, white, bev=0.02)
    m.box(0.28, 1.24, 0.35, 0.315, 1.6, 0.39, metal); m.box(0.28, 0.66, 0.35, 0.315, 1.06, 0.39, metal); m.box(-0.2, 1.4, 0.35, -0.06, 1.56, 0.355, mustard); m.box(-0.02, 1.3, 0.35, 0.1, 1.42, 0.355, red)
def stove(m):
    m.box(-0.38, 0, -0.32, 0.38, 0.9, 0.3, white, bev=0.015); m.box(-0.38, 0.895, -0.32, 0.38, 0.92, 0.32, black, nobottom=False); m.box(-0.38, 0.9, -0.33, 0.38, 1.08, -0.27, white, bev=0.01)
    for x in (-0.18, 0.18):
        for z in (-0.13, 0.14): m.cyl(0.09, 0.92, 0.935, x, z, metalD, seg=8)
    m.box(-0.31, 0.2, 0.3, 0.31, 0.66, 0.325, black, bev=0.01); m.box(-0.28, 0.69, 0.32, 0.28, 0.715, 0.35, metal)
    for k in range(4): m.cyl(0.025, 0.3, 0.335, 0.8, -0.24 + k * 0.16, black, seg=6, axis='z')
    m.cyl(0.11, 0.935, 1.05, 0.18, 0.14, steel, seg=10); m.box(0.18, 1.0, 0.24, 0.21, 1.03, 0.42, black)
def rug(m):
    m.box(-1.1, 0, -0.75, 1.1, 0.012, 0.75, CL, part='P'); m.box(-0.98, 0.012, -0.63, 0.98, 0.016, 0.63, (0.72, 0.64, 0.5)); m.box(-0.9, 0.016, -0.55, 0.9, 0.02, 0.55, (0.36, 0.35, 0.36)); m.box(-0.5, 0.02, -0.3, 0.5, 0.024, 0.3, CL, part='P')
def plant(m):
    m.cyl(0.13, 0, 0.32, 0, 0, (0.72, 0.4, 0.26), seg=10, r2=0.18); m.cyl(0.16, 0.29, 0.31, 0, 0, (0.2, 0.14, 0.1), seg=10); m.cyl(0.02, 0.3, 0.6, 0, 0, woodD, seg=5)
    for k in range(9):
        a = k * 2.4; r = 0.1 + 0.05 * (k % 3); t = 0.55 + 0.055 * k; x, z = math.cos(a), math.sin(a)
        m.quad([(x * 0.03, t - 0.12, z * 0.03), (x * 0.2 - z * 0.08, t + 0.04, z * 0.2 + x * 0.08), (x * 0.38, t - 0.02 - 0.05 * (k % 2), z * 0.38), (x * 0.2 + z * 0.08, t + 0.04, z * 0.2 - x * 0.08)], shade(green, 0.85 + 0.09 * (k % 5)), two=True)
def _desk(m, c=woodL):
    m.box(-0.75, 0.7, -0.37, 0.75, 0.75, 0.37, c, bev=0.015, nobottom=False); m.box(-0.73, 0, -0.34, -0.69, 0.7, 0.34, metalD); m.box(0.33, 0, -0.33, 0.72, 0.7, 0.33, metalD, bev=0.01); m.box(-0.7, 0.3, -0.35, 0.34, 0.7, -0.32, metalD)
    for k in range(3): m.box(0.35, 0.06 + k * 0.21, 0.325, 0.7, 0.25 + k * 0.21, 0.345, metal, bev=0.008); m.box(0.46, 0.15 + k * 0.21, 0.345, 0.59, 0.17 + k * 0.21, 0.36, black)
def desk(m):
    _desk(m); m.box(-0.38, 0.86, -0.24, 0.2, 1.2, -0.2, black, bev=0.01, nobottom=False); m.box(-0.36, 0.88, -0.2, 0.18, 1.18, -0.194, screen); m.box(-0.12, 0.75, -0.3, -0.06, 0.95, -0.24, black); m.box(-0.2, 0.75, -0.32, 0.02, 0.765, -0.14, black)
    m.box(-0.34, 0.75, 0.02, 0.1, 0.772, 0.17, (0.2, 0.2, 0.22)); m.box(0.18, 0.75, 0.05, 0.25, 0.775, 0.15, black); m.box(0.4, 0.75, -0.1, 0.62, 0.79, 0.2, white); m.cyl(0.04, 0.75, 0.85, -0.6, 0.1, red, seg=8)
def ochair(m):
    m.box(-0.25, 0.42, -0.24, 0.25, 0.5, 0.26, (0.16, 0.17, 0.2), bev=0.04, seg=2, nobottom=False); m.box(-0.23, 0.56, -0.29, 0.23, 1.06, -0.22, (0.16, 0.17, 0.2), bev=0.04, seg=2, nobottom=False); m.box(-0.03, 0.44, -0.3, 0.03, 0.7, -0.26, black)
    m.cyl(0.03, 0.08, 0.43, 0, 0, metal, seg=6)
    for s in (-1, 1): m.box(s * 0.27, 0.62, -0.16, s * 0.33, 0.66, 0.12, black, nobottom=False); m.box(s * 0.28, 0.46, -0.05, s * 0.31, 0.63, 0.0, black)
    for k in range(5): m.box(-0.025, 0.05, 0.0, 0.025, 0.09, 0.28, black, rot=[('y', k * 1.2566)], piv=(0, 0.05, 0), nobottom=False)
def filing(m):
    c = (0.56, 0.6, 0.6); m.box(-0.25, 0, -0.32, 0.25, 1.35, 0.3, c, bev=0.015)
    for k in range(4): m.box(-0.23, 0.05 + k * 0.32, 0.295, 0.23, 0.35 + k * 0.32, 0.325, shade(c, 1.12), bev=0.01); m.box(-0.07, 0.25 + k * 0.32, 0.325, 0.07, 0.275 + k * 0.32, 0.35, metalD); m.box(-0.06, 0.16 + k * 0.32, 0.325, 0.06, 0.21 + k * 0.32, 0.33, white)
def ctable(m):
    m.box(-1.6, 0.71, -0.6, 1.6, 0.77, 0.6, woodD, bev=0.03, nobottom=False)
    for x in (-1.0, 1.0): m.box(x - 0.15, 0, -0.3, x + 0.15, 0.71, 0.3, black, bev=0.02)
    for x, z in ((-1.1, 0.3), (-0.3, -0.32), (0.5, 0.3), (1.15, -0.3)): m.box(x - 0.11, 0.77, z - 0.15, x + 0.11, 0.776, z + 0.15, white)
    m.box(-0.2, 0.77, -0.1, 0.2, 0.81, 0.1, metalD, bev=0.02)
def cooler(m): m.box(-0.17, 0, -0.17, 0.17, 0.9, 0.17, white, bev=0.02); m.cyl(0.14, 0.93, 1.25, 0, 0, (0.55, 0.78, 0.95), seg=10, bev=0.03); m.cyl(0.07, 0.89, 0.94, 0, 0, (0.55, 0.78, 0.95), seg=8); m.box(-0.1, 0.6, 0.165, 0.1, 0.8, 0.18, metalD); m.box(-0.06, 0.66, 0.18, -0.02, 0.7, 0.2, blue); m.box(0.02, 0.66, 0.18, 0.06, 0.7, 0.2, red)
def copier(m):
    c = (0.84, 0.84, 0.82); m.box(-0.45, 0, -0.33, 0.45, 0.92, 0.33, c, bev=0.03); m.box(-0.48, 0.9, -0.34, 0.48, 1.1, 0.26, shade(c, 0.86), bev=0.03, nobottom=False); m.box(0.1, 1.0, 0.24, 0.45, 1.06, 0.36, black, rot=[('x', -0.4)]); m.box(-0.5, 0.62, -0.2, -0.44, 0.66, 0.2, metalD)
    for k in range(3): m.box(-0.4, 0.08 + k * 0.2, 0.32, 0.4, 0.25 + k * 0.2, 0.345, shade(c, 0.93), bev=0.01); m.box(-0.1, 0.17 + k * 0.2, 0.345, 0.1, 0.19 + k * 0.2, 0.355, metalD)
def cubicle(m): m.box(-0.9, 0.05, -0.03, 0.9, 1.25, 0.03, (0.46, 0.56, 0.62)); m.box(-0.92, 1.24, -0.04, 0.92, 1.3, 0.04, metal, nobottom=False); m.box(-0.92, 0, -0.04, -0.87, 1.27, 0.04, metal); m.box(0.87, 0, -0.04, 0.92, 1.27, 0.04, metal); m.box(-0.5, 0.85, 0.03, -0.3, 1.1, 0.035, white); m.box(-0.2, 0.9, 0.03, 0.0, 1.05, 0.035, mustard)
def _goods(m, r, x0, x1, y, z0, z1, hmax, step=0.24):
    cols = [(0.88, 0.22, 0.16), (0.96, 0.76, 0.22), (0.2, 0.5, 0.82), (0.32, 0.67, 0.32), (0.92, 0.92, 0.86), (0.85, 0.45, 0.15)]
    x = x0
    while x < x1 - 0.1:
        w = min(step * (0.8 + r.random() * 1.4), x1 - x); h = hmax * (0.55 + r.random() * 0.45); c = r.choice(cols)
        if r.random() < 0.88: m.box(x, y, z0, x + w - 0.02, y + h, z1, shade(c, 0.9 + r.random() * 0.2))
        x += w
def aisle(m):
    m.box(-1.8, 0, -0.45, 1.8, 0.14, 0.45, metalD, bev=0.02); m.box(-1.8, 0.1, -0.03, 1.8, 1.6, 0.03, metal); r = random.Random(8)
    for k in range(4):
        y = 0.14 + k * 0.38; d = 0.45 - k * 0.05
        if k: m.box(-1.8, y - 0.03, -d, 1.8, y, d, metal, nobottom=False)
        for s in (-1, 1): z0, z1 = sorted((s * 0.05, s * (d - 0.05))); _goods(m, r, -1.74, 1.76, y, z0, z1, 0.29); m.box(-1.8, y - 0.04, s * d - 0.01, 1.8, y + 0.02, s * d + 0.01, (0.9, 0.85, 0.3) if k % 2 else white)
def checkout(m):
    m.box(-0.9, 0, -0.4, 0.9, 0.86, 0.4, (0.78, 0.74, 0.68), bev=0.02); m.box(-0.92, 0.85, -0.42, 0.92, 0.9, 0.42, metalD, bev=0.01, nobottom=False); m.box(-0.85, 0.9, -0.28, 0.15, 0.915, 0.28, black); m.box(-0.9, 0.3, 0.4, 0.9, 0.42, 0.41, red)
    m.box(0.3, 0.9, -0.28, 0.7, 1.05, 0.1, metalD, bev=0.02); m.box(0.32, 1.05, -0.2, 0.62, 1.32, -0.15, black, rot=[('x', -0.2)]); m.box(0.34, 1.08, -0.15, 0.6, 1.3, -0.142, screen, rot=[('x', -0.2)]); m.box(0.72, 0.9, 0.1, 0.86, 1.02, 0.25, black, bev=0.02); r = random.Random(2); _goods(m, r, -0.8, -0.1, 0.915, -0.15, 0.1, 0.22)
def dcooler(m):
    m.box(-1.2, 0, -0.4, 1.2, 0.12, 0.4, metalD); m.box(-1.2, 0.1, -0.4, 1.2, 2.0, -0.34, white); m.box(-1.22, 1.82, -0.4, 1.22, 2.02, 0.42, blue, bev=0.03, nobottom=False); r = random.Random(5)
    for s in (-1.17, -0.4, 0.4, 1.17): m.box(s - 0.03, 0.1, -0.34, s + 0.03, 1.84, 0.4, white)
    for k in range(4): y = 0.14 + k * 0.42; m.box(-1.15, y - 0.02, -0.34, 1.15, y, 0.26, metal, nobottom=False); _goods(m, r, -1.12, 1.14, y, -0.05, 0.24, 0.3, 0.13)
    for x in (-0.5, 0.3, 1.07): m.box(x, 0.8, 0.4, x + 0.03, 1.2, 0.44, metal)
def crate(m):
    m.box(-0.37, 0.02, -0.37, 0.37, 0.68, 0.37, tan)
    for y in (0.0, 0.31, 0.62):
        for s in (-1, 1): m.box(-0.4, y, s * 0.36, 0.4, y + 0.08, s * 0.4, wood, nobottom=False); m.box(s * 0.36, y, -0.4, s * 0.4, y + 0.08, 0.4, wood, nobottom=False)
    for x in (-0.24, 0, 0.24): m.box(x - 0.1, 0.67, -0.4, x + 0.1, 0.7, 0.4, woodL, nobottom=False)
def booth(m):
    for s in (-1, 1): m.box(-0.8, 0, s * 0.32, 0.8, 0.38, s * 0.8, shade(CL, 0.6), bev=0.02, part='P'); m.box(-0.8, 0.36, s * 0.3, 0.8, 0.48, s * 0.72, CL, bev=0.05, seg=2, nobottom=False, part='P'); m.box(-0.8, 0.4, s * 0.64, 0.8, 1.15, s * 0.8, CL, bev=0.06, seg=2, nobottom=False, part='P')
    m.box(-0.7, 0.72, -0.26, 0.7, 0.77, 0.26, white, bev=0.02, nobottom=False); m.cyl(0.05, 0, 0.72, 0, 0, metal, seg=8); m.box(-0.2, 0, -0.16, 0.2, 0.03, 0.16, metal); m.cyl(0.03, 0.77, 0.92, 0.5, 0, red, seg=6); m.cyl(0.03, 0.77, 0.92, 0.58, 0.04, mustard, seg=6); m.cyl(0.11, 0.77, 0.785, -0.25, 0.1, (0.95, 0.95, 0.95), seg=10)
def rtable(m): m.cyl(0.4, 0.71, 0.75, 0, 0, woodL, seg=16, bev=0.012); m.cyl(0.04, 0, 0.71, 0, 0, metalD, seg=8); m.cyl(0.24, 0, 0.04, 0, 0, metalD, seg=12); m.cyl(0.035, 0.75, 0.9, 0.05, 0.05, red, seg=6); m.box(-0.2, 0.75, -0.1, -0.12, 0.85, 0.0, metal)
def bar(m):
    m.box(-1.5, 0, -0.3, 1.5, 1.02, 0.3, woodD); m.box(-1.52, 1.02, -0.36, 1.52, 1.08, 0.4, woodL, bev=0.02, nobottom=False); m.cyl(0.025, -1.45, 1.45, 0.16, 0.38, metal, seg=6, axis='x')
    for k in range(5): m.box(-1.44 + k * 0.58, 0.2, 0.295, -0.94 + k * 0.58, 0.92, 0.32, shade(woodD, 1.3), bev=0.015)
    for k, c in enumerate((green, (0.5, 0.3, 0.12), glass, green)): m.cyl(0.035, 1.08, 1.3, -1.2 + k * 0.11, -0.2, c, seg=6); m.cyl(0.014, 1.3, 1.4, -1.2 + k * 0.11, -0.2, c, seg=5)
    m.box(0.2, 1.08, -0.2, 0.3, 1.4, -0.1, metal)
def stool(m): m.cyl(0.19, 0.68, 0.76, 0, 0, red, seg=10, bev=0.02); m.cyl(0.03, 0, 0.68, 0, 0, metal, seg=6); m.cyl(0.18, 0, 0.035, 0, 0, metal, seg=10); m.cyl(0.13, 0.25, 0.28, 0, 0, metal, seg=8)
def stairs(m):
    n = 13; w = 0.6; run = 3.1 / n
    for k in range(n):
        z1 = 1.55 - run * k; y = 0.2 * (k + 1)
        m.box(-w, max(0, y - 0.36), z1 - run, w, y - 0.035, z1 - 0.02, shade(woodL, 0.72)); m.box(-w, y - 0.04, z1 - run - 0.01, w, y, z1 + 0.02, woodL, bev=0.01, nobottom=False)
    for s in (-1, 1): # the panelled side, a post at each end and the rail
        for k in range(n): m.box(s * w, 0, 1.55 - run * (k + 1), s * (w + 0.05), 0.2 * (k + 1) + 0.03, 1.55 - run * k, shade(wood, 0.95))
        m.box(s * (w + 0.025) - 0.05, 0, 1.47, s * (w + 0.025) + 0.05, 1.1, 1.57, wood, bev=0.012)
        for k in range(1, n, 2): m.box(s * (w + 0.025) - 0.018, 0.2 * (k + 1), 1.55 - run * (k + 0.5) - 0.018, s * (w + 0.025) + 0.018, 0.2 * (k + 1) + 0.86, 1.55 - run * (k + 0.5) + 0.018, metalD)
        m.box(s * (w + 0.025) - 0.04, 2.3 - 0.045, -2.0, s * (w + 0.025) + 0.04, 2.3 + 0.045, 2.0, wood, rot=[('x', 0.698)], nobottom=False, bev=0.01)
def rack(m):
    o = (0.9, 0.47, 0.13); bl = (0.16, 0.28, 0.6); r = random.Random(3)
    for x in (-1.33, 1.33):
        for z in (-0.52, 0.52): m.box(x - 0.04, 0, z - 0.04, x + 0.04, 3.2, z + 0.04, bl)
        for k in range(4): m.box(x - 0.02, 0.3 + k * 0.72, -0.5, x + 0.02, 0.35 + k * 0.72, 0.5, bl, rot=[('x', 0.5 if k % 2 else -0.5)])
    for y in (0.1, 1.15, 2.2):
        for z in (-0.52, 0.52): m.box(-1.35, y, z - 0.04, 1.35, y + 0.11, z + 0.04, o, nobottom=False)
        for x in (-0.68, 0.68):
            m.box(x - 0.56, y + 0.11, -0.46, x + 0.56, y + 0.15, 0.46, wood, nobottom=False); m.box(x - 0.5, y + 0.03, -0.4, x + 0.5, y + 0.11, 0.4, woodD, nobottom=False); t = r.random()
            if t < 0.55:
                h = 0.3 + r.random() * 0.4; c = tan if r.random() < 0.6 else (0.78, 0.74, 0.66)
                for ix in (0, 1):
                    for iz in (0, 1): m.box(x - 0.5 + ix * 0.51, y + 0.15, -0.42 + iz * 0.43, x - 0.01 + ix * 0.51, y + 0.15 + h * (0.8 + r.random() * 0.2), 0.0 + iz * 0.43, shade(c, 0.9 + r.random() * 0.2))
            elif t < 0.85:
                for ix in (0, 1): m.cyl(0.23, y + 0.15, y + 0.75, x - 0.25 + ix * 0.5, 0, r.choice([blue, (0.25, 0.45, 0.3), red]), seg=10)
def pallet(m):
    for x in (-0.5, 0, 0.5): m.box(x - 0.05, 0, -0.5, x + 0.05, 0.1, 0.5, woodD)
    for k in range(5): m.box(-0.6, 0.1, -0.5 + k * 0.215, 0.6, 0.13, -0.36 + k * 0.215, wood, nobottom=False)
    r = random.Random(6)
    for lay in range(3):
        for i in range(3):
            for j in range(2):
                if lay == 2 and (i + j) % 3 == 0: continue
                m.box(-0.55 + i * 0.37, 0.13 + lay * 0.32, -0.45 + j * 0.455, -0.19 + i * 0.37, 0.445 + lay * 0.32, 0.0 + j * 0.455, shade(tan, 0.86 + r.random() * 0.24)); 
def forklift(m):
    y = (0.96, 0.74, 0.14); m.box(-0.55, 0.28, -0.95, 0.55, 0.85, 0.75, y, bev=0.06, seg=2); m.box(-0.5, 0.8, -1.0, 0.5, 1.15, -0.35, y, bev=0.1, seg=2, nobottom=False); m.box(-0.25, 0.85, -0.3, 0.25, 0.97, 0.15, black, bev=0.03); m.box(-0.25, 0.95, -0.36, 0.25, 1.35, -0.28, black, bev=0.03)
    for sx in (-1, 1):
        for z in (-0.6, 0.5): m.box(sx * 0.47, 0.85, z - 0.03, sx * 0.53, 2.1, z + 0.03, black)
        m.box(sx * 0.28, 0.05, 0.8, sx * 0.4, 2.1, 0.92, metalD); m.box(sx * 0.22, 0.05, 0.94, sx * 0.34, 0.1, 1.9, metalD, nobottom=False)
        for z, r in ((-0.62, 0.24), (0.5, 0.3)): m.cyl(r, sx * 0.4, sx * 0.62, r, z, black, seg=12, axis='x', bev=0.03); m.cyl(r * 0.5, sx * 0.6, sx * 0.635, r, z, y, seg=8, axis='x')
    m.box(-0.56, 2.08, -0.66, 0.56, 2.13, 0.56, y, nobottom=False); m.box(-0.45, 0.3, 0.9, 0.45, 0.75, 0.96, metalD); m.cyl(0.14, 0.18, 0.21, 1.1, 0, black, seg=8, axis='z'); m.box(-0.02, 0.85, 0.15, 0.02, 1.1, 0.25, black)
def pew(m):
    m.box(-1.45, 0.41, -0.22, 1.45, 0.47, 0.26, woodL, bev=0.015, nobottom=False); m.box(-1.45, 0.46, -0.3, 1.45, 0.95, -0.24, wood, bev=0.015, nobottom=False, rot=[('x', -0.08)]); m.box(-1.48, 0.92, -0.34, 1.48, 0.97, -0.24, woodL, nobottom=False); m.box(-1.4, 0.6, -0.38, 1.4, 0.64, -0.29, wood, nobottom=False)
    for x in (-1.46, 0, 1.46): m.box(x - 0.04, 0, -0.3, x + 0.04, 0.95 if x else 0.42, 0.28, woodD, bev=0.015)
def altar(m):
    m.box(-1, 0, -0.45, 1, 0.92, 0.45, white, bev=0.03); m.box(-1.05, 0.9, -0.5, 1.05, 1.0, 0.5, (0.86, 0.82, 0.74), bev=0.02, nobottom=False); m.box(-0.3, 0.4, 0.45, 0.3, 1.005, 0.505, (0.55, 0.14, 0.2)); g = (0.88, 0.72, 0.26)
    m.box(-0.035, 1.0, -0.15, 0.035, 1.62, -0.08, g); m.box(-0.2, 1.36, -0.15, 0.2, 1.43, -0.08, g, nobottom=False); m.box(-0.12, 1.0, -0.2, 0.12, 1.04, -0.03, g)
    for s in (-1, 1): m.cyl(0.03, 1.0, 1.25, s * 0.7, -0.1, (0.95, 0.93, 0.85), seg=6); m.cyl(0.06, 1.0, 1.04, s * 0.7, -0.1, g, seg=8)
def hbed(m):
    m.box(-0.46, 0.3, -1.0, 0.46, 0.5, 1.0, metal, bev=0.02, nobottom=False); m.box(-0.45, 0.48, -0.98, 0.45, 0.66, 0.98, sheet, bev=0.05, seg=2, nobottom=False); m.box(-0.47, 0.5, -0.25, 0.47, 0.7, 0.96, mint, bev=0.05, seg=2, nobottom=False); m.box(-0.34, 0.64, -0.94, 0.34, 0.76, -0.6, white, bev=0.05, seg=2, nobottom=False)
    m.box(-0.48, 0.3, -1.05, 0.48, 1.02, -1.0, (0.8, 0.84, 0.86), bev=0.03, nobottom=False); m.box(-0.48, 0.3, 1.0, 0.48, 0.85, 1.05, (0.8, 0.84, 0.86), bev=0.03, nobottom=False)
    for s in (-1, 1):
        m.box(s * 0.485, 0.84, -0.55, s * 0.515, 0.88, 0.35, steel, nobottom=False)
        for z in (-0.5, -0.1, 0.3): m.box(s * 0.485, 0.55, z - 0.015, s * 0.515, 0.86, z + 0.015, steel)
        for z in (-0.85, 0.85): m.box(s * 0.36, 0.1, z - 0.03, s * 0.42, 0.32, z + 0.03, metalD); m.cyl(0.07, s * 0.37, s * 0.41, 0.07, z, black, seg=8, axis='x')
def gurney(m):
    m.box(-0.33, 0.66, -0.95, 0.33, 0.72, 0.95, steel, nobottom=False); m.box(-0.31, 0.7, -0.93, 0.31, 0.83, 0.93, sheet, bev=0.04, seg=2, nobottom=False); m.box(-0.24, 0.82, -0.9, 0.24, 0.9, -0.62, white, bev=0.03, nobottom=False); m.box(-0.32, 0.72, -0.1, 0.32, 0.85, 0.05, (0.85, 0.45, 0.15), nobottom=False)
    for s in (-1, 1):
        for z in (-0.75, 0.75): m.box(s * 0.26, 0.1, z - 0.025, s * 0.31, 0.68, z + 0.025, steel); m.cyl(0.07, s * 0.26, s * 0.31, 0.07, z, black, seg=8, axis='x')
        m.box(s * 0.27, 0.35, -0.75, s * 0.3, 0.39, 0.75, steel, nobottom=False)
def iv(m):
    m.cyl(0.014, 0.05, 1.85, 0, 0, steel, seg=6); m.box(-0.14, 1.82, -0.012, 0.14, 1.845, 0.012, steel, nobottom=False); m.box(-0.13, 1.52, -0.03, -0.03, 1.8, 0.03, (0.78, 0.87, 0.95), bev=0.02, nobottom=False)
    for k in range(4): m.box(-0.012, 0.03, 0, 0.012, 0.055, 0.2, steel, rot=[('y', k * 1.5708)], piv=(0, 0.04, 0), nobottom=False)
def monitor(m):
    m.cyl(0.025, 0.05, 1.0, 0, 0, metalD, seg=6); m.box(-0.25, 1.0, -0.08, 0.25, 1.42, 0.05, (0.78, 0.8, 0.82), bev=0.03, nobottom=False); m.box(-0.21, 1.09, 0.045, 0.21, 1.38, 0.056, (0.04, 0.16, 0.1)); m.box(-0.18, 1.24, 0.056, 0.18, 1.255, 0.06, (0.3, 0.95, 0.4)); m.box(-0.03, 1.2, 0.056, -0.01, 1.33, 0.06, (0.3, 0.95, 0.4)); m.box(-0.18, 1.14, 0.056, 0.1, 1.15, 0.06, (0.95, 0.8, 0.2))
    for k in range(5): m.box(-0.015, 0.03, 0, 0.015, 0.06, 0.2, metalD, rot=[('y', k * 1.2566)], piv=(0, 0.04, 0), nobottom=False)
def curtain(m):
    n = 17; pts = [(-1.2 + 2.4 * k / (n - 1), 0.05 * math.sin(k * 1.9)) for k in range(n)]; c = (0.62, 0.81, 0.83)
    m.loft([[(x, 0.18, z) for x, z in pts], [(x, 1.95, z) for x, z in pts]], c, part='D', closed=False, smooth=False); m.loft([[(x, 0.18, z - 0.01) for x, z in reversed(pts)], [(x, 1.95, z - 0.01) for x, z in reversed(pts)]], c, part='D', closed=False, smooth=False); m.cyl(0.018, -1.22, 1.22, 1.97, 0, steel, seg=6, axis='x')
    for s in (-1, 1): m.cyl(0.018, 0, 1.97, s * 1.21, 0, steel, seg=6)
def nstation(m):
    m.box(-1.6, 0, 0.5, 1.6, 1.08, 0.8, cream, bev=0.02); m.box(-1.6, 0, -0.8, -1.3, 1.08, 0.8, cream, bev=0.02); m.box(1.3, 0, -0.8, 1.6, 1.08, 0.8, cream, bev=0.02); m.box(-1.63, 1.07, 0.46, 1.63, 1.13, 0.84, white, bev=0.02, nobottom=False)
    for s in (-1, 1): m.box(s * 1.27, 1.07, -0.82, s * 1.63, 1.13, 0.84, white, bev=0.02, nobottom=False)
    m.box(-1.3, 0.7, 0.1, 1.3, 0.75, 0.5, woodL, nobottom=False); m.box(-1.6, 0.25, 0.8, 1.6, 0.4, 0.812, teal)
    for x in (-0.6, 0.6): m.box(x - 0.24, 0.85, 0.36, x + 0.24, 1.16, 0.4, black, nobottom=False); m.box(x - 0.22, 0.87, 0.35, x + 0.22, 1.14, 0.36, screen); m.box(x - 0.25, 0.42, -0.35, x + 0.25, 0.5, 0.05, blue, bev=0.03, nobottom=False); m.box(x - 0.23, 0.5, -0.4, x + 0.23, 0.95, -0.34, blue, bev=0.03, nobottom=False); m.cyl(0.03, 0, 0.42, x, -0.15, metalD, seg=6)
def wchair(m):
    m.box(-0.25, 0.44, -0.2, 0.25, 0.5, 0.25, black, bev=0.02, nobottom=False); m.box(-0.25, 0.5, -0.26, 0.25, 0.95, -0.2, (0.16, 0.2, 0.3), bev=0.02, nobottom=False)
    for s in (-1, 1): m.cyl(0.29, s * 0.29, s * 0.32, 0.3, -0.05, black, seg=14, axis='x'); m.cyl(0.24, s * 0.285, s * 0.326, 0.3, -0.05, (0.75, 0.76, 0.78), seg=14, axis='x'); m.cyl(0.07, s * 0.24, s * 0.27, 0.07, 0.32, black, seg=8, axis='x'); m.box(s * 0.25, 0.66, -0.22, s * 0.31, 0.7, 0.18, black, nobottom=False); m.box(s * 0.05, 0.1, 0.3, s * 0.22, 0.13, 0.42, metalD, nobottom=False); m.box(s * 0.24, 0.9, -0.36, s * 0.27, 0.93, -0.22, black, nobottom=False)
def wchairs(m):
    m.box(-1.15, 0.36, -0.04, 1.15, 0.41, 0.04, metalD, nobottom=False)
    for x in (-0.95, 0.95): m.box(x - 0.03, 0, -0.03, x + 0.03, 0.38, 0.03, metalD); m.box(x - 0.03, 0, -0.25, x + 0.03, 0.04, 0.25, metalD)
    for k in range(4): x = -0.9 + k * 0.6; m.box(x - 0.25, 0.41, -0.23, x + 0.25, 0.47, 0.26, blue, bev=0.03, seg=2, nobottom=False); m.box(x - 0.25, 0.48, -0.31, x + 0.25, 0.88, -0.25, blue, bev=0.03, seg=2, nobottom=False, rot=[('x', -0.1)])
def medcab(m):
    m.box(-0.5, 0, -0.22, 0.5, 1.9, 0.2, white, bev=0.02); m.box(-0.47, 0.08, 0.195, 0.47, 0.85, 0.222, shade(white, 0.92), bev=0.01); m.box(-0.45, 0.95, 0.195, 0.45, 1.82, 0.21, glass); r = random.Random(1)
    for k in range(2): m.box(-0.46, 1.23 + k * 0.29, 0.2, 0.46, 1.25 + k * 0.29, 0.222, white)
    m.box(-0.01, 0.92, 0.2, 0.01, 1.85, 0.226, white); m.box(-0.1, 1.86, 0.18, 0.1, 1.9, 0.225, red); m.box(-0.13, 0.5, 0.222, 0.13, 0.56, 0.228, red); m.box(-0.03, 0.4, 0.222, 0.03, 0.66, 0.229, red)
def cot(m):
    m.box(-0.35, 0.34, -0.97, 0.35, 0.39, 0.97, olive, bev=0.02, nobottom=False); m.box(-0.3, 0.38, -0.9, 0.3, 0.48, -0.6, (0.75, 0.72, 0.62), bev=0.04, seg=2, nobottom=False); m.box(-0.36, 0.36, -0.35, 0.36, 0.46, 0.92, (0.48, 0.42, 0.33), bev=0.04, seg=2, nobottom=False)
    for z in (-0.8, 0, 0.8): m.box(-0.36, 0.17, z - 0.02, 0.36, 0.21, z + 0.02, metalD, rot=[('z', 0.45)]); m.box(-0.36, 0.17, z - 0.02, 0.36, 0.21, z + 0.02, metalD, rot=[('z', -0.45)])
    for s in (-1, 1): m.box(s * 0.34, 0.33, -1.0, s * 0.38, 0.38, 1.0, metalD, nobottom=False)
def sbag(m): c = (0.27, 0.43, 0.6); m.box(-0.38, 0, -0.95, 0.38, 0.13, 0.95, c, bev=0.06, seg=2); m.box(-0.3, 0.06, -0.92, 0.3, 0.2, -0.58, (0.68, 0.66, 0.6), bev=0.05, seg=2, nobottom=False); m.box(0.02, 0.1, -0.55, 0.05, 0.14, 0.7, mustard); m.box(-0.38, 0.05, -0.5, 0.1, 0.16, -0.25, shade(c, 1.4), bev=0.04, nobottom=False, rot=[('y', 0.2)])
def cans(m):
    r = random.Random(9); cs = [(0.8, 0.22, 0.16), (0.88, 0.76, 0.3), (0.32, 0.6, 0.32), (0.76, 0.76, 0.74)]
    for lay in range(4):
        n = 5 - (lay > 1) - (lay > 2)
        for i in range(n):
            for j in range(3 - (lay > 2)): x = -0.36 + i * 0.18 + (5 - n) * 0.09; z = -0.18 + j * 0.18; m.cyl(0.078, lay * 0.17, lay * 0.17 + 0.16, x, z, r.choice(cs), seg=8)
    m.box(0.3, 0, -0.28, 0.44, 0.3, 0.02, tan, bev=0.01)
def jugs(m):
    for i in range(3):
        for j in range(2): x, z = -0.3 + i * 0.3, -0.15 + j * 0.3; m.box(x - 0.13, 0, z - 0.13, x + 0.13, 0.4, z + 0.13, (0.55, 0.78, 0.94), bev=0.05, seg=2); m.cyl(0.045, 0.39, 0.47, x, z, blue, seg=8)
def ammo(m): m.box(-0.3, 0, -0.16, 0.3, 0.25, 0.16, olive, bev=0.015); m.box(-0.315, 0.24, -0.175, 0.315, 0.3, 0.175, shade(olive, 0.8), bev=0.015, nobottom=False); m.box(-0.08, 0.3, -0.025, 0.08, 0.34, 0.025, metalD, bev=0.01, nobottom=False); m.box(-0.22, 0.09, 0.16, 0.05, 0.17, 0.166, mustard); m.box(0.16, 0.14, 0.16, 0.24, 0.28, 0.185, metalD)
def radio(m):
    m.box(-0.65, 0.7, -0.35, 0.65, 0.76, 0.35, wood, bev=0.015, nobottom=False); legs(m, 1.3, 0.7, 0.7, 0.06, woodD); m.box(-0.42, 0.76, -0.26, 0.2, 1.03, 0.05, olive, bev=0.02); m.box(-0.36, 0.86, 0.045, -0.06, 0.98, 0.06, (0.95, 0.66, 0.18))
    for x in (0.03, 0.12): m.cyl(0.03, 0.05, 0.08, 0.92, x, black, seg=8, axis='z')
    m.cyl(0.008, 1.03, 1.7, 0.14, -0.18, black, seg=4); m.box(0.3, 0.76, -0.12, 0.56, 0.775, 0.22, white); m.box(-0.6, 0.76, 0.1, -0.5, 0.86, 0.2, black, bev=0.02); m.box(0.3, 0.76, 0.24, 0.42, 0.8, 0.31, black)
def firstaid(m):
    m.box(-0.6, 0.7, -0.3, 0.6, 0.76, 0.3, white, bev=0.015, nobottom=False); legs(m, 1.2, 0.6, 0.7, 0.05, steel); m.box(-0.52, 0.76, -0.2, -0.1, 0.94, 0.1, red, bev=0.03); m.box(-0.36, 0.94, -0.075, -0.26, 0.945, -0.025, white); m.box(-0.335, 0.94, -0.1, -0.285, 0.945, 0.0, white)
    m.box(0.08, 0.76, -0.2, 0.5, 0.8, 0.18, sheet); 
    for k in range(3): m.cyl(0.05, 0.8, 0.86, 0.17 + k * 0.12, -0.08, (0.95, 0.93, 0.88), seg=8)
    m.cyl(0.035, 0.76, 0.92, 0.0, -0.18, (0.5, 0.3, 0.14), seg=8)
def plank(m): m.box(-0.72, -0.08, -0.02, 0.72, 0.08, 0.02, (0.66, 0.5, 0.31), bev=0.008, nobottom=False); [m.box(x - 0.012, -0.012, 0.018, x + 0.012, 0.012, 0.028, metalD) for x in (-0.6, 0.6)]
def hammer(m): m.box(-0.014, -0.014, -0.15, 0.014, 0.014, 0.12, woodL, bev=0.005, nobottom=False); m.box(-0.06, -0.02, 0.1, 0.045, 0.02, 0.15, metalD, bev=0.008, nobottom=False)
def splinter(m):
    for k in range(6): a = k * 1.3; m.box(-0.25 + k * 0.02, 0.005, -0.045, 0.25 - k * 0.02, 0.035, 0.045, (0.6 - k * 0.03, 0.45, 0.29), rot=[('y', a * 0.9), ('z', 0.06 * (k % 3))], nobottom=False, piv=(0, 0, 0)) if k == 0 else m.box(math.cos(a) * 0.2 - 0.2, 0.01 + k * 0.012, math.sin(a) * 0.15 - 0.04, math.cos(a) * 0.2 + 0.2, 0.035 + k * 0.012, math.sin(a) * 0.15 + 0.04, (0.6 - k * 0.03, 0.45, 0.29), rot=[('y', a * 0.9)], nobottom=False)
# new pieces for the reworked rooms
def toilet(m): m.box(-0.2, 0.36, -0.36, 0.2, 0.78, -0.18, white, bev=0.03, nobottom=False); m.box(-0.13, 0, -0.25, 0.13, 0.36, 0.15, white, bev=0.04); m.cyl(0.2, 0.34, 0.42, 0, 0.08, white, seg=12, bev=0.02); m.cyl(0.13, 0.41, 0.425, 0, 0.09, (0.5, 0.65, 0.72), seg=10)
def bath(m): m.box(-0.38, 0, -0.85, 0.38, 0.55, 0.85, white, bev=0.05, seg=2); m.box(-0.29, 0.3, -0.74, 0.29, 0.56, 0.74, (0.72, 0.85, 0.9), bev=0.05); m.cyl(0.02, 0.55, 0.75, 0, -0.78, steel, seg=6); m.box(-0.02, 0.73, -0.78, 0.02, 0.76, -0.62, steel)
def basin(m): m.box(-0.35, 0, -0.24, 0.35, 0.78, 0.2, woodL, bev=0.015); m.box(-0.38, 0.77, -0.25, 0.38, 0.85, 0.25, white, bev=0.02, nobottom=False); m.box(-0.2, 0.8, -0.12, 0.2, 0.856, 0.16, (0.66, 0.78, 0.84)); m.cyl(0.015, 0.85, 1.0, 0, -0.18, steel, seg=6); m.box(-0.3, 1.1, -0.25, 0.3, 1.7, -0.22, (0.7, 0.84, 0.9), nobottom=False)
def nightst(m): m.box(-0.22, 0.1, -0.2, 0.22, 0.52, 0.2, wood, bev=0.015); m.box(-0.18, 0.3, 0.195, 0.18, 0.48, 0.215, woodL); legs(m, 0.42, 0.38, 0.1, 0.04, woodD); m.cyl(0.05, 0.52, 0.56, 0, -0.03, metalD, seg=8); m.cyl(0.012, 0.56, 0.72, 0, -0.03, metal, seg=5); m.cyl(0.12, 0.7, 0.88, 0, -0.03, (0.98, 0.9, 0.7), seg=10, r2=0.08)
def lamp(m): m.cyl(0.14, 0, 0.03, 0, 0, black, seg=10); m.cyl(0.015, 0.03, 1.4, 0, 0, metalD, seg=6); m.cyl(0.2, 1.35, 1.65, 0, 0, (0.98, 0.9, 0.7), seg=12, r2=0.13)
def shelf(m):
    r = random.Random(12)
    for s in (-1, 1): m.box(s * 0.86, 0, -0.2, s * 0.9, 1.8, 0.2, metalD)
    m.box(-0.88, 0, -0.2, 0.88, 1.8, -0.17, shade(metal, 0.8))
    for k in range(4): y = 0.1 + k * 0.42; m.box(-0.88, y, -0.18, 0.88, y + 0.03, 0.2, metal, nobottom=False); _goods(m, r, -0.84, 0.86, y + 0.03, -0.14, 0.14, 0.32)
def bin(m): m.cyl(0.13, 0, 0.4, 0, 0, metalD, seg=10, r2=0.16); m.cyl(0.14, 0.38, 0.395, 0, 0, (0.8, 0.8, 0.78), seg=10)
def washer(m):
    m.box(-0.33, 0, -0.33, 0.33, 0.92, 0.3, white, bev=0.02); m.box(-0.33, 0.92, -0.33, 0.33, 1.06, -0.2, (0.7, 0.72, 0.74), bev=0.01); m.cyl(0.2, 0.29, 0.325, 0.45, 0, steel, seg=14, axis='z'); m.cyl(0.15, 0.32, 0.335, 0.45, 0, (0.16, 0.2, 0.24), seg=14, axis='z')
def rail(m):
    r = random.Random(3)
    for s in (-1, 1): m.box(s * 0.72 - 0.02, 0, -0.02, s * 0.72 + 0.02, 1.5, 0.02, metalD); m.box(s * 0.72 - 0.03, 0, -0.26, s * 0.72 + 0.03, 0.05, 0.26, metalD)
    m.box(-0.74, 1.46, -0.018, 0.74, 1.5, 0.018, metalD, nobottom=False); cs = [(0.42, 0.38, 0.34), (0.3, 0.36, 0.44), (0.55, 0.3, 0.27), (0.66, 0.62, 0.54), (0.32, 0.38, 0.3), (0.22, 0.22, 0.25)]
    x = -0.64
    while x < 0.62: h = 0.6 + r.random() * 0.35; m.box(x, 1.42 - h, -0.21, x + 0.07, 1.42, 0.21, r.choice(cs), bev=0.02, nobottom=False, taper=(1, 0.75)); x += 0.095 + r.random() * 0.05
def display(m):
    m.box(-0.8, 0, -0.3, 0.8, 0.5, 0.3, woodD, bev=0.02); m.box(-0.78, 0.5, -0.28, 0.78, 0.98, 0.28, glass, nobottom=False); m.box(-0.81, 0.97, -0.31, 0.81, 1.01, 0.31, steel, nobottom=False); r = random.Random(8)
    for k in range(6): x = -0.62 + k * 0.25; m.box(x - 0.07, 1.01, -0.1, x + 0.07, 1.05 + r.random() * 0.12, 0.08, r.choice([red, cream, black, tan, metal]))
def tread(m):
    m.box(-0.38, 0.04, -0.85, 0.38, 0.2, 0.75, (0.2, 0.2, 0.22), bev=0.03); m.box(-0.27, 0.2, -0.8, 0.27, 0.215, 0.6, black)
    for s in (-1, 1): m.box(s * 0.33 - 0.03, 0.15, 0.55, s * 0.33 + 0.03, 1.25, 0.63, metal); m.box(s * 0.33 - 0.025, 0.98, 0.0, s * 0.33 + 0.025, 1.03, 0.6, black, nobottom=False)
    m.box(-0.36, 1.12, 0.5, 0.36, 1.42, 0.58, black, rot=[('x', 0.3)], nobottom=False)
def pool(m):
    m.box(-1.25, 0.68, -0.68, 1.25, 0.84, 0.68, woodD, bev=0.03, nobottom=False); m.box(-1.13, 0.82, -0.56, 1.13, 0.845, 0.56, (0.2, 0.4, 0.31)); r = random.Random(2)
    for sx in (-1, 1):
        for sz in (-1, 1): m.box(sx * 1.02 - 0.09, 0, sz * 0.48 - 0.09, sx * 1.02 + 0.09, 0.7, sz * 0.48 + 0.09, woodD, taper=(1.15, 1.15)); m.cyl(0.06, 0.84, 0.85, sx * 1.12, sz * 0.55, black, seg=8)
    for k in range(9): m.blob(0.04, -0.7 + r.random() * 1.5, 0.88, -0.4 + r.random() * 0.8, r.choice([red, cream, black, mustard, blue]), noise=0, seed=k)
    m.cyl(0.012, -0.6, 0.7, 0.87, 0.2, tan, seg=5, axis='x')
def arcade(m):
    m.box(-0.33, 0, -0.38, 0.33, 0.95, 0.34, CL, bev=0.02, part='P'); m.box(-0.33, 0.9, -0.38, 0.33, 1.75, -0.02, CL, bev=0.02, part='P', nobottom=False); m.box(-0.27, 1.05, -0.04, 0.27, 1.45, 0.01, (0.16, 0.3, 0.36), rot=[('x', -0.2)], nobottom=False); m.box(-0.3, 1.52, -0.03, 0.3, 1.72, 0.05, cream); m.box(-0.3, 0.93, 0.02, 0.3, 0.97, 0.36, black, nobottom=False)
    for k in range(3): m.cyl(0.025, 0.97, 1.0, 0.02 + k * 0.08, 0.2, red, seg=6)
    m.cyl(0.012, 0.97, 1.07, -0.15, 0.2, black, seg=5)
def piano(m):
    m.box(-0.75, 0, -0.3, 0.75, 1.2, 0.02, woodD, bev=0.02); m.box(-0.75, 0.6, 0, 0.75, 0.74, 0.28, woodD, bev=0.02, nobottom=False); m.box(-0.68, 0.74, 0.06, 0.68, 0.76, 0.25, cream)
    for k in range(16): m.box(-0.64 + k * 0.083, 0.758, 0.06, -0.605 + k * 0.083, 0.775, 0.16, black)
    for s in (-1, 1): m.box(s * 0.68 - 0.04, 0, 0.18, s * 0.68 + 0.04, 0.62, 0.26, woodD)
def crib(m):
    legs(m, 1.2, 0.65, 0.5, 0.05, cream, 0.03); m.box(-0.58, 0.38, -0.3, 0.58, 0.5, 0.3, white, bev=0.03, nobottom=False); m.box(-0.2, 0.48, -0.26, 0.56, 0.54, 0.26, CL, bev=0.02, part='P')
    for s in (-1, 1):
        m.box(-0.6, 0.88, s * 0.31 - 0.02, 0.6, 0.92, s * 0.31 + 0.02, cream, nobottom=False)
        for k in range(11): m.box(-0.58 + k * 0.116 - 0.01, 0.42, s * 0.31 - 0.01, -0.58 + k * 0.116 + 0.01, 0.9, s * 0.31 + 0.01, cream)
        m.box(s * 0.59 - 0.02, 0.4, -0.31, s * 0.59 + 0.02, 1.0, 0.31, cream)
def island(m):
    m.box(-0.9, 0.06, -0.4, 0.9, 0.9, 0.4, woodL, bev=0.01); m.box(-1.0, 0.9, -0.5, 1.0, 0.96, 0.5, (0.72, 0.7, 0.66), bev=0.015, nobottom=False); m.cyl(0.16, 0.96, 1.04, 0.4, 0, cream, seg=10, r2=0.2); m.box(-0.6, 0.96, -0.15, -0.2, 0.98, 0.12, wood)

# ---------- doors between rooms: a frame that fills the opening (1.5 m), and leaves that hang from x = 0 ----------
def _frame(m, half, side, c):
    for s in (-1, 1):
        if side: side(m, s * half, s * 0.75)
        m.box(s * half - 0.045, 0, -0.11, s * half + 0.045, 2.08, 0.11, c, bev=0.008)
        if side: m.box(s * 0.75 - 0.03, 0, -0.1, s * 0.75 + 0.03, 2.08, 0.1, c)
    m.box(-0.78, 2.04, -0.11, 0.78, 2.13, 0.11, c, bev=0.008, nobottom=False)
def dframe(m): _frame(m, 0.7, None, (0.3, 0.28, 0.25))
def dframeh(m): _frame(m, 0.5, lambda m, a, b: m.box(a, 0, -0.06, b, 2.05, 0.06, (0.66, 0.58, 0.46)), (0.42, 0.31, 0.2))
def dframec(m):
    def bars(m, a, b):
        for k in range(3): x = a + (b - a) * (k + 0.6) / 3.2; m.cyl(0.014, 0, 2.05, x, 0, (0.27, 0.28, 0.29), seg=6)
    _frame(m, 0.5, bars, (0.24, 0.25, 0.26))
def dleaf(m):  # one of a pair, with a wired-glass panel and a push plate
    m.box(0.01, 0.02, -0.025, 0.65, 2.02, 0.025, CL, bev=0.006, part='P', nobottom=False)
    for z in (-1, 1):
        m.box(0.36, 1.2, z * 0.026, 0.52, 1.74, z * 0.032, (0.3, 0.38, 0.4), nobottom=False); m.box(0.54, 0.92, z * 0.026, 0.62, 1.16, z * 0.04, (0.62, 0.6, 0.54), nobottom=False); m.box(0.04, 0.05, z * 0.026, 0.62, 0.25, z * 0.031, (0.5, 0.49, 0.46), nobottom=False)
def dleafh(m):  # a panelled door in a home
    m.box(0.01, 0.02, -0.022, 0.93, 2.02, 0.022, CL, bev=0.006, part='P', nobottom=False)
    for z in (-1, 1):
        for x0, x1 in ((0.12, 0.42), (0.52, 0.82)):
            for y0, y1 in ((0.2, 0.86), (1.04, 1.86)): m.box(x0, y0, z * 0.02, x1, y1, z * 0.032, shade(CL, 0.86), bev=0.008, part='P', nobottom=False)
        m.cyl(0.03, z * 0.03, z * 0.085, 0.86, 0.96, (0.62, 0.5, 0.26), seg=8, axis='z')
def dleafc(m):  # a barred cell door
    c = (0.27, 0.28, 0.29)
    for y in (0.06, 1.0, 1.98): m.box(0.02, y - 0.03, -0.025, 0.94, y + 0.03, 0.025, c, nobottom=False)
    for k in range(9): m.cyl(0.013, 0.05, 1.99, 0.05 + k * 0.108, 0, c, seg=6)
    m.box(0.72, 0.88, -0.05, 0.92, 1.12, 0.05, shade(c, 1.3), nobottom=False)

FURN = {k: v for k, v in list(globals().items()) if callable(v) and not k.startswith('_') and k not in ('shade', 'legs', 'cushion') and getattr(v, '__module__', '') == __name__}
