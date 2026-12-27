"""Turns raw recordings into the small MP3 files the game loads, and writes sounds.js.

  python tools/pack-sounds.py FOLDER      needs: ffmpeg, pip install numpy

FOLDER holds one NAME.mp3 (or .wav) for every name below. Loops are cut so that the end runs into the start.
MP3 adds a little silence at both ends, so each loop has spare sound around it and sounds.js says where to loop.
"""
import glob, hashlib, json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT, SR, PAD = os.path.join(ROOT, 'snd'), 44100, .15
LOOPS = {'nest': 1.2, 'birds': 1.2, 'rain': 1.2, 'wind': 1.2, 'drips': 1.2, 'footsteps': .3, 'stepwet': .3, 'stepsnow': .3}  # seconds of cross-fade
MUSIC = ['music-spider', 'music-lizard', 'music-slug', 'music-war']
HITS = {'digging': .7, 'pick': .4, 'drop': .5, 'bite': .5, 'hurt': .6, 'touch': .4, 'splash': .8, 'thunder': 5, 'alarm': 2, 'spider': 1.9, 'lizard': 2.4, 'slug': 1.4}  # longest length

def read(path, ch):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, ch).astype(float)
def loud(x): return np.sqrt((x ** 2).mean())
def level(x, n=1024): m = np.abs(x).mean(1); return m[:len(m) // n * n].reshape(-1, n).mean(1)
def cut(x):  # drop silence at the ends
    e = level(x, 256); on = np.flatnonzero(e > e.max() * .03); return x[on[0] * 256:(on[-1] + 1) * 256]
def loop(x, fade):  # the last bit fades into the first bit
    n = int(fade * SR); k = np.linspace(0, 1, n)[:, None]; a, b = x[:n], x[-n:]
    return np.vstack([a * np.sin(k * np.pi / 2) + b * np.cos(k * np.pi / 2), x[n:-n]])
def beat(x):  # start and end music at the same place in the bar
    hop = 512; e = level(x, hop); on = np.maximum(0, np.diff(np.log(e + 1e-4))); w = int(4 * SR / hop); body = e > np.median(e) * .45; last = np.flatnonzero(body)[-1]; s = int(1 * SR / hop)
    head = on[s:s + w] - on[s:s + w].mean(); best = max(range(int(last * .6), last - w), key=lambda i: float(np.dot(head, on[i:i + w] - on[i:i + w].mean()) / (np.linalg.norm(on[i:i + w] - on[i:i + w].mean()) + 1e-9)))
    n = int(.12 * SR); return loop(x[s * hop - n:best * hop], .12)
def save(name, x, rate, loops):
    n = int(PAD * SR); y = np.vstack([x[-n:], x, x[:n]]) if loops else x; ch = y.shape[1]
    data = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-b:a', rate, '-map_metadata', '-1', '-f', 'mp3', '-'], input=y.astype(np.float32).tobytes(), capture_output=True, check=True).stdout
    file = f'snd/{name}.{hashlib.sha256(data).hexdigest()[:8]}.mp3'
    with open(os.path.join(ROOT, file), 'wb') as f: f.write(data)
    return name, [file, round(len(data) / 1024)] + ([round(len(x) / SR, 4)] if loops else [])
def one(folder, name):
    path = next(iter(glob.glob(os.path.join(folder, name + '.*'))), None)
    if not path: sys.exit('Missing: ' + name)
    if name in LOOPS: x = loop(cut(read(path, 1)), LOOPS[name]); x *= .06 / loud(x); return save(name, .9 * np.tanh(x / .9), '64k', True)
    if name in MUSIC: x = beat(read(path, 2)); return save(name, x * .12 / loud(x), '96k', True)
    if name == 'calm': x = cut(read(path, 2)); return save(name, x * .12 / loud(x), '96k', False)
    x = cut(read(path, 1))[:int(HITS[name] * SR)]; n = min(len(x) // 3, int(.12 * SR)); x[-n:] *= np.linspace(1, 0, n)[:, None]; return save(name, x * .7 / np.abs(x).max(), '64k', False)

if __name__ == '__main__':
    if len(sys.argv) != 2: sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True); names = [*HITS, *LOOPS, *MUSIC, 'calm']
    with ThreadPoolExecutor() as pool: done = list(pool.map(lambda n: one(sys.argv[1], n), names))
    keep = {v[0][4:] for _, v in done}
    for f in os.listdir(OUT):
        if f.endswith('.mp3') and f not in keep: os.remove(os.path.join(OUT, f))
    with open(os.path.join(ROOT, 'sounds.js'), 'w', encoding='utf8', newline='\n') as f:
        f.write('// The sounds the game loads: file, size in KB and, for loops, the length in seconds. Written by tools/pack-sounds.py.\n// Effects are made with Seed Audio 1.5 and music with Lyria 4.\nwindow.ANT_SND = {\n' + ',\n'.join(f"  '{k}': {json.dumps(v)}" for k, v in done) + '\n};\n')
