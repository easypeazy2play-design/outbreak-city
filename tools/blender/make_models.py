# Builds every model in the game with Blender and writes src/model_data.js.
#   blender --background --python tools/blender/make_models.py        (any Blender 4.2+)
#   python tools/blender/make_models.py                               (with the "bpy" package)
# Options after "--":  --add a,b,c   only make these and put them in with the models already there
#                      --blend file.blend   also save the models as a Blender file you can open and edit
import sys, os, time
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import Model, bake, Pack, save_blend
import vehicles, furniture, props, stages, places, stadium
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
only = args[args.index('--only') + 1].split(',') if '--only' in args else None
out = os.path.join(here, '..', '..', 'src', 'model_data.js')
pack = Pack(); keep = []; t0 = time.time()
if '--add' in args: only = args[args.index('--add') + 1].split(','); pack.load(out, only)
def go(name, fn, lod=0, **kw):
    if only and name not in only: return
    m = Model(name, lod); fn(m); b = bake(m, **kw); pack.add(name, b); keep.append((name, b))
for n, f in vehicles.VEH.items():
    go(n, f, reach=1.1, grime=0.55 if n not in ('heli', 'jet', 'rotor', 'turret') else 0)
    if n in vehicles.LOD: go(n + '_lo', f, lod=1, reach=1.1, grime=0.55)
for n, f in furniture.FURN.items(): go('f_' + n, f, reach=0.9)
for n, (f, kw) in props.PROPS.items(): go(n, f, **kw)
for n, (f, kw) in stages.STAGES.items(): go(n, f, **kw)
for n, (f, kw) in places.PLACES.items(): go(n, f, **kw)
if not only or 'engine_lo' in only: go('engine_lo', places.engine, lod=1, reach=1.1, grime=0.35)
for n, (f, kw) in stadium.STADIUM.items(): go(n, f, **kw)
if not only or '--add' in args: pack.write(out)
print('%d models, %d triangles, %.2f MB, %.1f s' % (len(pack.dir), sum(pack.stats.values()), len(pack.buf) / 1048576, time.time() - t0))
print(' '.join('%s:%d' % kv for kv in pack.stats.items()))
if '--blend' in args: save_blend(keep, os.path.abspath(args[args.index('--blend') + 1]))
