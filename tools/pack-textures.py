"""Turns pictures into the small WebP files the game loads, and updates textures.js to match.

  python tools/pack-textures.py FOLDER      needs: pip install pillow numpy

FOLDER holds name_c (colour) and name_n (normal map) pictures, as .png, .jpg or .webp. Only the names found there are replaced.
Each file name carries a hash of its contents, so browsers can keep it for good and still pick up a new one.
"""
import hashlib, io, json, os, re, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT, LIST = os.path.join(ROOT, 'tex'), os.path.join(ROOT, 'textures.js')
NO_MEAN = ('sky', 'dust', 'splash', 'flakes', 'wing')  # not laid over a tinted surface

def pack(path):
    key = os.path.splitext(os.path.basename(path))[0]
    im = Image.open(path).convert('RGB'); buf = io.BytesIO(); im.save(buf, 'WEBP', quality=78 if key.endswith('_c') else 72, method=6)
    data = buf.getvalue(); mean = None
    if key.endswith('_c') and key[:-2] not in NO_MEAN:
        mean = [round(float(x), 4) for x in ((np.asarray(im) / 255.) ** 2.2).mean((0, 1))]
    return key, f'tex/{key}.{hashlib.sha256(data).hexdigest()[:8]}.webp', data, mean

def main(folder):
    text = open(LIST, encoding='utf8').read()
    files = [os.path.join(folder, f) for f in sorted(os.listdir(folder)) if re.fullmatch(r'\w+_[cn]\.(png|jpe?g|webp)', f)]
    if not files: sys.exit('No name_c or name_n pictures in ' + folder)
    os.makedirs(OUT, exist_ok=True)
    with ThreadPoolExecutor() as pool: done = list(pool.map(pack, files))
    for key, name, data, mean in done:
        m = re.search(rf"^  {key}: \['([^']+)', \d+\]", text, re.M)
        if not m: sys.exit(f'{key} is not listed in textures.js')
        old = os.path.join(ROOT, m[1])
        with open(os.path.join(ROOT, name), 'wb') as f: f.write(data)
        if m[1] != name and os.path.exists(old): os.remove(old)
        text = text.replace(m[0], f"  {key}: ['{name}', {round(len(data) / 1024) or 1}]")
        if mean: text = re.sub(rf'^  {key[:-2]}_mean: \[[^\]]*\]', f'  {key[:-2]}_mean: {json.dumps(mean)}', text, flags=re.M)
        print(name, len(data) // 1024, 'KB')
    open(LIST, 'w', encoding='utf8', newline='\n').write(text)

if __name__ == '__main__':
    main(sys.argv[1]) if len(sys.argv) == 2 else sys.exit(__doc__)
