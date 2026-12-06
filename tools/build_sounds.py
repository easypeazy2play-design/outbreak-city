# Convert sounds.txt samples to small mono vorbis, mix composite ambience loops, write src/sound_data.js
import os, random, subprocess, base64, json
random.seed(7)
SRC, OUT = '/home/claude/assets/snd', '/home/claude/assets/sndc2'
os.makedirs(OUT, exist_ok=True)
FF = ['ffmpeg', '-nostdin', '-loglevel', 'error', '-y']
names = {}
for k, line in enumerate(open('/home/claude/sim/tools/sounds.txt')):
    p = line.split()
    if len(p) < 2: continue
    name, path, trim = p[0], p[1], float(p[2]) if len(p) > 2 else 0
    out = f'{OUT}/{name}_{k}.ogg'
    if not os.path.exists(out):
        args = FF + ['-i', f'{SRC}/{path}'] + (['-t', str(trim)] if trim > 0 else []) + ['-ac', '1', '-ar', '32000', '-af', 'silenceremove=start_periods=1:start_threshold=-50dB', '-c:a', 'libvorbis', '-q:a', '2', out]
        if trim > 0: args = FF + ['-i', f'{SRC}/{path}', '-t', str(trim), '-ac', '1', '-ar', '32000', '-af', 'afade=t=out:st=%g:d=0.4' % max(0, trim - 0.4), '-c:a', 'libvorbis', '-q:a', '2', out]
        subprocess.run(args, check=True)
    names.setdefault(name, []).append(out)

def composite(outname, dur, events, filt):
    """events: list of (file, delay_s, gain, rate)"""
    out = f'{OUT}/{outname}.ogg'
    ins, fl = [], []
    for j, (f, dl, g, rate) in enumerate(events):
        ins += ['-i', f]
        fl.append(f'[{j}]asetrate={int(32000*rate)},aresample=32000,volume={g:.3f},adelay={int(dl*1000)}:all=1[e{j}]')
    n = len(events)
    ins += ['-f', 'lavfi', '-t', str(dur), '-i', 'anullsrc=r=32000:cl=mono']
    fl.append(''.join(f'[e{j}]' for j in range(n)) + f'[{n}]amix=inputs={n+1}:duration=longest:normalize=0,atrim=0:{dur},{filt},loudnorm=I=-20:TP=-1.5:LRA=11,aresample=32000,afade=t=in:d=0.3,afade=t=out:st={dur-0.3}:d=0.3[o]')
    subprocess.run(FF + ins + ['-filter_complex', ';'.join(fl), '-map', '[o]', '-ac', '1', '-c:a', 'libvorbis', '-q:a', '2', out], check=True)
    return out
pick = lambda n: random.choice(names[n])
# panicking crowd: screams, hurt cries, breathing, scattered across 14 s
ev = []
for _ in range(22):
    n = random.choice(['screamF', 'screamM', 'hurtF', 'hurtM', 'screamF', 'breathM', 'breathF'])
    ev.append((pick(n), random.uniform(0, 11.5), random.uniform(0.25, 0.7), random.uniform(0.9, 1.12)))
crowd = composite('crowd', 14, ev, 'lowpass=f=5500,aecho=0.8:0.5:60|140:0.25|0.15,volume=1.4')
# horde moan: many groans layered and pitched down
ev = [(pick('groan'), random.uniform(0, 9.5), random.uniform(0.35, 0.8), random.uniform(0.72, 1.05)) for _ in range(20)]
horde = composite('horde', 12, ev, 'lowpass=f=3200,aecho=0.8:0.6:90|200:0.3|0.2,volume=1.6')
# stampede: many running footsteps on pavement
ev = [(pick('step'), random.uniform(0, 5.7), random.uniform(0.3, 0.8), random.uniform(1.15, 1.5)) for _ in range(70)]
stamp = composite('stampede', 6, ev, 'highpass=f=120,volume=1.3')
# distant firefight: muffled gunfire with echo off buildings
ev = []
t = 0.2
while t < 14.5:
    n = random.choice(['rifle', 'rifle', 'pistol', 'shotgun'])
    burst = random.randint(1, 4) if n == 'rifle' else 1
    for b in range(burst): ev.append((pick(n), t + b * 0.11, random.uniform(0.4, 0.9), random.uniform(0.95, 1.05)))
    t += random.uniform(0.25, 1.6)
fire = composite('firefight', 16, ev, 'lowpass=f=1400,aecho=0.8:0.7:180|420|700:0.5|0.35|0.2,volume=1.5')
for k, f in [('crowd', crowd), ('horde', horde), ('stampede', stamp), ('firefight', fire)]: names[k] = [f]
# samples only used to build loops stay out of the game file
for k in ['step']: names.pop(k, None)
data = {k: [base64.b64encode(open(f, 'rb').read()).decode() for f in v] for k, v in names.items()}
open('/home/claude/sim/src/sound_data.js', 'w').write('// CC0 / CC-BY recordings from the CDDA "CC-Sounds" soundpack (freesound.org authors credited in-game)\nexport default ' + json.dumps(data) + ';\n')
tot = sum(os.path.getsize(f) for v in names.values() for f in v)
print('sounds', len(names), 'files', sum(len(v) for v in names.values()), 'KB', tot // 1024)
