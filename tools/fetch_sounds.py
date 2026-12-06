# Download any missing samples listed in sounds.txt from the CDDA CC-Sounds soundpack (GitHub raw)
import os, subprocess, urllib.request
BASE = 'https://raw.githubusercontent.com/Fris0uman/CDDA-Soundpacks/main/sound/CC-Sounds/'
SRC = '/home/claude/assets/snd'
for line in open('/home/claude/sim/tools/sounds.txt'):
    p = line.split()
    if len(p) < 2: continue
    path = p[1]; out = os.path.join(SRC, path)
    if os.path.exists(out): continue
    os.makedirs(os.path.dirname(out), exist_ok=True)
    for d in [os.path.dirname(path) + '/credits.md', path]:
        try: urllib.request.urlretrieve(BASE + d, os.path.join(SRC, d))
        except Exception as e: print('fail', d, e)
    print('got', path)
