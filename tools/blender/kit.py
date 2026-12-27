# Small modelling kit on top of Blender (bpy + bmesh). Models are written in GAME space:
# x = right, y = up, z = forward, metres. Blender space is (x, -z, y), so saved .blend files stand upright.
import math, random, struct, base64, json
import bpy, bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

def g2b(p): return Vector((p[0], -p[2], p[1]))
def b2g(v): return (v[0], v[2], -v[1])

class Model:
    """A model with up to two parts: P (takes the paint colour in the game) and D (keeps its own colours)."""
    def __init__(self, name, lod=0):
        self.name = name; self.lod = lod; self.parts = {'P': [], 'D': []}
    # ---- low level: a bmesh in, coloured faces out
    def _add(self, bm, col, part, smooth, colf=None):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new('m'); bm.to_mesh(me); bm.free()
        if smooth:
            for p in me.polygons: p.use_smooth = True
            me.set_sharp_from_angle(angle=math.radians(smooth if smooth is not True else 42))
        me.calc_loop_triangles()
        self.parts[part].append((me, col, colf))
        return me
    def _xf(self, bm, rot, piv):
        if rot:
            m = Matrix.Identity(4)
            for ax, a in rot:
                axis = {'x': Vector((1, 0, 0)), 'y': Vector((0, 0, 1)), 'z': Vector((0, -1, 0))}[ax]
                m = Matrix.Rotation(a, 4, axis) @ m
            c = g2b(piv)
            bmesh.ops.transform(bm, matrix=Matrix.Translation(c) @ m @ Matrix.Translation(-c), verts=bm.verts)
    def box(self, x0, y0, z0, x1, y1, z1, col, bev=0.0, seg=1, part='D', rot=None, piv=None, taper=None, smooth=False, nobottom=True):
        bm = bmesh.new()
        xs, ys, zs = sorted((x0, x1)), sorted((y0, y1)), sorted((z0, z1))
        t = taper or (1, 1)
        cx, cz = sum(xs) / 2, sum(zs) / 2
        v = {}
        for i in (0, 1):
            for j in (0, 1):
                for k in (0, 1):
                    x, z = xs[i], zs[k]
                    if j: x = cx + (x - cx) * t[0]; z = cz + (z - cz) * t[1]
                    v[i, j, k] = bm.verts.new(g2b((x, ys[j], z)))
        for f in (((0,0,0),(1,0,0),(1,0,1),(0,0,1)), ((0,1,0),(0,1,1),(1,1,1),(1,1,0)), ((0,0,0),(0,1,0),(1,1,0),(1,0,0)),
                  ((0,0,1),(1,0,1),(1,1,1),(0,1,1)), ((0,0,0),(0,0,1),(0,1,1),(0,1,0)), ((1,0,0),(1,1,0),(1,1,1),(1,0,1))):
            bm.faces.new([v[q] for q in f])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if nobottom and ys[0] <= 0.02 and not rot:
            low = [f for f in bm.faces if f.normal.z < -0.9]
            if bev and not self.lod:
                es = [e for e in bm.edges if not (abs(e.verts[0].co.z - ys[0]) < 1e-5 and abs(e.verts[1].co.z - ys[0]) < 1e-5)]
                self._bev(bm, es, bev, seg, (xs, ys, zs))
                low = [f for f in bm.faces if f.normal.z < -0.98]
            bmesh.ops.delete(bm, geom=low, context='FACES')
        elif bev and not self.lod:
            self._bev(bm, list(bm.edges), bev, seg, (xs, ys, zs))
        self._xf(bm, rot, piv or (cx, sum(ys) / 2, cz))
        return self._add(bm, col, part, smooth or (seg > 1 and 60))
    def _bev(self, bm, es, bev, seg, d):
        m = min(d[0][1] - d[0][0], d[1][1] - d[1][0], d[2][1] - d[2][0])
        bmesh.ops.bevel(bm, geom=es, offset=min(bev, m * 0.45), segments=seg, affect='EDGES', profile=0.5)
    def cyl(self, r, y0, y1, x, z, col, seg=10, r2=None, part='D', axis='y', bev=0.0, caps=True, smooth=True, rot=None):
        """axis y: from y0 to y1 at (x,z). axis x / z: y0..y1 is the span along that axis and (x, z) = (height, other)."""
        if self.lod: seg = max(5, seg // 2); bev = 0
        bm = bmesh.new()
        r2 = r if r2 is None else r2
        def P(a, rad, t):
            c, s = math.cos(a) * rad, math.sin(a) * rad
            if axis == 'y': return (x + c, t, z + s)
            if axis == 'x': return (t, x + c, z + s)
            return (z + s, x + c, t)
        rings = [(r, y0), (r2, y1)] if not bev else [(r - bev, y0), (r, y0 + bev), (r2, y1 - bev), (r2 - bev, y1)]
        vs = [[bm.verts.new(g2b(P(2 * math.pi * k / seg, rr, t))) for k in range(seg)] for rr, t in rings]
        for a, b in zip(vs, vs[1:]):
            for k in range(seg): bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
        if caps:
            if not (axis == 'y' and y0 <= 0.02): bm.faces.new(list(reversed(vs[0])))
            bm.faces.new(vs[-1])
        if rot: self._xf(bm, rot, (x, (y0 + y1) / 2, z))
        return self._add(bm, col, part, 50 if smooth else False)
    def prism(self, prof, x0, x1, col, bev=0.0, seg=1, part='P', smooth=False, side_taper=0.0):
        """prof: closed polygon of (z, y); extruded along x from x0 to x1."""
        bm = bmesh.new()
        ymid = sum(p[1] for p in prof) / len(prof)
        a = [bm.verts.new(g2b((x0, y, z))) for z, y in prof]
        b = [bm.verts.new(g2b((x1, y, z))) for z, y in prof]
        fa = bm.faces.new(a); fb = bm.faces.new(list(reversed(b)))
        n = len(prof)
        for k in range(n): bm.faces.new((a[k], b[k], b[(k + 1) % n], a[(k + 1) % n]))
        if side_taper:
            top = max(p[1] for p in prof); bot = min(p[1] for p in prof)
            for v in bm.verts:
                f = (v.co.z - bot) / max(1e-6, top - bot); s = 1 - side_taper * f * f
                v.co.x *= s
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if bev and not self.lod:
            es = list(set(list(fa.edges) + list(fb.edges)))
            bmesh.ops.bevel(bm, geom=es, offset=bev, segments=seg, affect='EDGES', profile=0.6, clamp_overlap=True)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4], ngon_method='EAR_CLIP')
        return self._add(bm, col, part, smooth or (35 if bev else False))
    def loft(self, rings, col, part='P', closed=True, caps=True, smooth=False, colf=None):
        """rings: list of equally long lists of (x, y, z)."""
        bm = bmesh.new()
        vs = [[bm.verts.new(g2b(p)) for p in r] for r in rings]
        n = len(rings[0])
        for a, b in zip(vs, vs[1:]):
            for k in range(n if closed else n - 1): bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
        if caps and closed: bm.faces.new(list(reversed(vs[0]))); bm.faces.new(vs[-1])
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        return self._add(bm, col, part, smooth, colf)
    def greenhouse(self, b, t, yb, yt, split=(), glass=(0.07, 0.09, 0.12), frame=0.07, roof=None, part='P', bev=0.05, back=True):
        """car cabin: b = (z0, z1, halfwidth) at the belt, t = same at the roof. split = side window dividers (0..1)."""
        bm = bmesh.new()
        cuts = [0.0] + list(split) + [1.0]
        lo = {}; hi = {}
        for s in (-1, 1):
            for i, c in enumerate(cuts):
                lo[s, i] = bm.verts.new(g2b((s * b[2], yb, b[0] + (b[1] - b[0]) * c)))
                hi[s, i] = bm.verts.new(g2b((s * t[2], yt, t[0] + (t[1] - t[0]) * c)))
        n = len(cuts) - 1; panes = []
        for s in (-1, 1):
            for i in range(n): panes.append(bm.faces.new((lo[s, i], lo[s, i + 1], hi[s, i + 1], hi[s, i])))
        panes.append(bm.faces.new((lo[-1, n], lo[1, n], hi[1, n], hi[-1, n])))
        if back: panes.append(bm.faces.new((lo[-1, 0], lo[1, 0], hi[1, 0], hi[-1, 0])))
        else: bm.faces.new((lo[-1, 0], lo[1, 0], hi[1, 0], hi[-1, 0]))
        rf = bm.faces.new([hi[-1, i] for i in range(n + 1)] + [hi[1, i] for i in range(n, -1, -1)])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        # the hull was open at the bottom, so make sure everything points outwards
        c = g2b((0, (yb + yt) / 2 - 0.1, (b[0] + b[1]) / 2))
        for f in bm.faces:
            if f.normal.dot(f.calc_center_median() - c) < 0: f.normal_flip()
        g2 = bmesh.new()
        for f in panes:
            vs = list(f.verts); n4 = len(vs); inner = []
            for i in range(n4):
                p = vs[i].co; u = (vs[(i + 1) % n4].co - p).normalized(); w = (vs[i - 1].co - p).normalized()
                inner.append(p + (u + w) * (frame / max(0.2, u.cross(w).length)) - f.normal * 0.012)
            iv = [bm.verts.new(q) for q in inner]; nn = f.normal.copy()
            for i in range(n4):
                q = bm.faces.new((vs[i], vs[(i + 1) % n4], iv[(i + 1) % n4], iv[i])); q.normal_update()
                if q.normal.dot(nn) < 0: q.normal_flip()
            pf = g2.faces.new([g2.verts.new(q) for q in inner]); pf.normal_update()
            if pf.normal.dot(nn) < 0: pf.normal_flip()
        me = bpy.data.meshes.new('g'); g2.to_mesh(me); g2.free(); me.calc_loop_triangles(); self.parts['D'].append((me, glass, None))
        bmesh.ops.delete(bm, geom=panes, context='FACES_ONLY')
        if bev and not self.lod:
            es = [e for e in rf.edges]
            bmesh.ops.bevel(bm, geom=es, offset=bev, segments=2, affect='EDGES', profile=0.6)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        me = bpy.data.meshes.new('c'); bm.to_mesh(me); bm.free()
        for p in me.polygons: p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(35)); me.calc_loop_triangles()
        self.parts['D' if roof else part].append((me, roof or (1, 1, 1), None))
    def blob(self, r, x, y, z, col, sub=1, sq=(1, 1, 1), noise=0.18, seed=0, part='D', top=None, smooth=False):
        """lumpy ball (leaf clump, cushion, growth). top = colour blended in on the upper side."""
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=max(1, sub if not self.lod else 1), radius=1.0)
        rnd = random.Random(seed * 77 + 5)
        for v in bm.verts:
            k = 1 + (rnd.random() - 0.5) * 2 * noise
            v.co = Vector((v.co.x * r * sq[0] * k, v.co.y * r * sq[2] * k, v.co.z * r * sq[1] * k)) + g2b((x, y, z))
        def colf(c, n):
            f = max(0.0, min(1.0, n[1] * 0.5 + 0.5)); j = 0.92 + rnd.random() * 0.16
            t = top or col
            return tuple(min(1, (a + (b - a) * f) * j) for a, b in zip(col, t))
        return self._add(bm, col, part, smooth, colf)
    def quad(self, pts, col, part='D', two=False):
        bm = bmesh.new(); bm.faces.new([bm.verts.new(g2b(p)) for p in pts])
        if two: bm.faces.new([bm.verts.new(g2b(p)) for p in reversed(pts)])
        me = bpy.data.meshes.new('q'); bm.to_mesh(me); bm.free(); me.calc_loop_triangles(); self.parts[part].append((me, col, None))
    def wheel(self, side, x, y, z, r, w, hub=(0.62, 0.63, 0.65)):
        """x = outer face of the tyre; side = -1 / 1"""
        t = (0.055, 0.055, 0.06); a, b = sorted((x, x - side * w)); seg = 14
        self.cyl(r, a, b, y, z, t, seg=seg, axis='x', bev=0.045)
        e = 0.012 * side
        self.cyl(r * 0.62, min(x, x + e), max(x, x + e), y, z, hub, seg=10, axis='x', smooth=False)
        if not self.lod:
            self.cyl(r * 0.2, min(x, x + e * 2.5), max(x, x + e * 2.5), y, z, (0.3, 0.3, 0.32), seg=6, axis='x', smooth=False)
            for k in range(5):
                an = k * 2 * math.pi / 5 + 0.3; cy, cz = y + math.cos(an) * r * 0.42, z + math.sin(an) * r * 0.42
                self.cyl(r * 0.09, min(x, x + e * 1.6), max(x, x + e * 1.6), cy, cz, (0.2, 0.2, 0.22), seg=5, axis='x', smooth=False)

def mute(c, k=1.0):
    """Take the toy brightness out of a colour: the louder it is, the more it is dulled, with a little city dust over everything."""
    mx, mn = max(c), min(c)
    if mx <= 0.001: return c
    s = (mx - mn) / mx; l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; q = 1 - 0.5 * s * k; d = 0.07 * k
    return tuple(((l + (v - l) * q) * 0.97) * (1 - d) + u * d for v, u in zip(c, (0.42, 0.39, 0.34)))
def bake(model, ao=True, ground=True, reach=1.6, floor=0.42, rays=28, dull=1.0, grime=0.0):
    """Triangles -> merged vertices with normals and colours, with soft contact shading (ray-cast ambient occlusion) baked in."""
    tris = []
    for part in ('P', 'D'):
        for me, col, colf in model.parts[part]:
            cn = me.corner_normals
            vs = me.vertices
            for lt in me.loop_triangles:
                p = [vs[i].co.copy() for i in lt.vertices]
                if (p[1] - p[0]).cross(p[2] - p[0]).length < 1e-9: continue
                n = [cn[l].vector.copy() for l in lt.loops]
                fn = b2g(lt.normal)
                c = colf(col, fn) if colf else col
                if dull and part == 'D': c = mute(c, dull)
                tris.append((part, p, n, c, lt.normal.copy()))
    if ao and tris:
        V, F = [], []
        for t in tris: F.append((len(V), len(V) + 1, len(V) + 2)); V.extend(t[1])
        if ground:
            miny = min(v.z for v in V); s = 30
            if miny < 0.35: b = len(V); V += [Vector((-s, -s, miny - 0.002)), Vector((s, -s, miny - 0.002)), Vector((s, s, miny - 0.002)), Vector((-s, s, miny - 0.002))]; F += [(b, b + 1, b + 2), (b, b + 2, b + 3)]
        bvh = BVHTree.FromPolygons(V, F)
        rnd = random.Random(3); dirs = []
        for k in range(rays):
            u = (k + 0.5) / rays; ph = k * 2.399963; rr = math.sqrt(u); dirs.append((rr * math.cos(ph), rr * math.sin(ph), math.sqrt(1 - u)))
        cache = {}
        def occ(p, n, cen):
            key = (round(p.x, 3), round(p.y, 3), round(p.z, 3), round(n.x, 2), round(n.y, 2), round(n.z, 2))
            if key in cache: return cache[key]
            t = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
            a = n.cross(t).normalized(); b = n.cross(a); o = p + (cen - p) * 0.06 + n * 0.004; h = 0.0
            for d in dirs:
                hit = bvh.ray_cast(o, a * d[0] + b * d[1] + n * d[2], reach)
                if hit[0] is not None: h += 1 - (hit[3] / reach) ** 0.7
            v = 1 - h / rays; cache[key] = v; return v
    out = {}
    for part in ('P', 'D'):
        verts = {}; pos = []; nor = []; colr = []; idx = []
        for pt, p, n, c, fn in tris:
            if pt != part: continue
            cen = (p[0] + p[1] + p[2]) / 3
            for q, m in zip(p, n):
                a = 1.0
                if ao: a = floor + (1 - floor) * min(1.0, occ(q, m, cen) * 1.12)
                gp, gn = b2g(q), b2g(m)
                if grime and gp[1] < grime: a *= 0.72 + 0.28 * max(0, gp[1]) / grime
                k = (round(gp[0] * 500), round(gp[1] * 500), round(gp[2] * 500), round(gn[0] * 60), round(gn[1] * 60), round(gn[2] * 60), round(c[0] * a * 63), round(c[1] * a * 63), round(c[2] * a * 63))
                i = verts.get(k)
                if i is None:
                    i = verts[k] = len(pos)
                    pos.append(k[:3]); nor.append(tuple(max(-127, min(127, round(g * 127))) for g in gn)); colr.append(tuple(max(0, min(255, round(ch * a * 255))) for ch in c))
                idx.append(i)
        if idx: out[part] = (pos, nor, colr, idx)
    return out

class Pack:
    def __init__(self): self.buf = bytearray(); self.dir = {}; self.stats = {}
    def add(self, name, baked):
        e = {}
        for part, (pos, nor, col, idx) in baked.items():
            assert len(pos) < 65535
            while len(self.buf) % 2: self.buf.append(0)
            off = len(self.buf)
            for p in pos: self.buf += struct.pack('<3h', *p)
            for i in idx: self.buf += struct.pack('<H', i)
            for p in nor: self.buf += struct.pack('<3b', *p)
            for p in col: self.buf += struct.pack('<3B', *p)
            e[part] = [off, len(pos), len(idx)]
        self.dir[name] = e; self.stats[name] = sum(v[2] for v in e.values()) // 3
    def load(self, path, skip=()):
        """start from the models already in the game, leaving out the ones about to be made again"""
        t = open(path).read(); d = json.loads(t[t.index('MODEL_DIR = ') + 12:t.index(';\n', t.index('MODEL_DIR = '))]); i = t.index('MODEL_BIN = "') + 13; raw = base64.b64decode(t[i:t.index('"', i)])
        for name, e in d.items():
            if name in skip: continue
            q = {}
            for part, (off, nv, ni) in e.items():
                while len(self.buf) % 2: self.buf.append(0)
                q[part] = [len(self.buf), nv, ni]; self.buf += raw[off:off + nv * 12 + ni * 2]
            self.dir[name] = q; self.stats[name] = sum(v[2] for v in q.values()) // 3
    def write(self, path):
        with open(path, 'w') as f:
            f.write('// Generated by tools/blender/make_models.py with Blender. Do not edit by hand.\n')
            f.write('export const MODEL_DIR = ' + json.dumps(self.dir, separators=(',', ':')) + ';\n')
            f.write('export const MODEL_BIN = "' + base64.b64encode(bytes(self.buf)).decode() + '";\n')

def save_blend(models, path):
    """a contact sheet of every model as real Blender objects, for opening and editing by hand"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = {}
    def mat(c):
        k = tuple(round(v, 3) for v in c)
        if k not in mats:
            m = bpy.data.materials.new('c%02d%02d%02d' % tuple(int(v * 99) for v in k)); m.diffuse_color = (*k, 1); m.use_nodes = True
            bs = m.node_tree.nodes.get('Principled BSDF')
            if bs: bs.inputs['Base Color'].default_value = (*[v ** 2.2 for v in k], 1)
            mats[k] = m
        return mats[k]
    x = y = 0.0; row = 0.0
    for name, data in models:
        verts = []; faces = []; fm = []
        for part, (pos, nor, col, idx) in data.items():
            b = len(verts); verts += [g2b((p[0] / 500, p[1] / 500, p[2] / 500)) for p in pos]
            for k in range(0, len(idx), 3): faces.append((b + idx[k], b + idx[k + 1], b + idx[k + 2])); fm.append(tuple(v / 255 for v in col[idx[k]]))
        me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); ob = bpy.data.objects.new(name, me)
        ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        for i, p in enumerate(me.polygons):
            for l in p.loop_indices: ca.data[l].color = (*fm[i], 1)
        w = max(1.0, max(v.x for v in verts) - min(v.x for v in verts)); d = max(1.0, max(v.y for v in verts) - min(v.y for v in verts))
        if x + w > 60: x = 0; y -= row + 1.5; row = 0
        ob.location = (x + w / 2, y, 0); x += w + 1.5; row = max(row, d)
        bpy.context.scene.collection.objects.link(ob)
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)
