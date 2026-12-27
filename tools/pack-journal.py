"""Turns the journal pictures into small WebP files, and updates the list in textures.js to match.

  python tools/pack-journal.py FOLDER      needs: pip install pillow

FOLDER holds j-NAME pictures (.png, .jpg, .jpeg or .webp), one for each discovery in FINDS in game.js. Only the names found there are replaced.
"""
import hashlib, io, json, os, re, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT, LIST = os.path.join(ROOT, 'tex'), os.path.join(ROOT, 'textures.js')

def main(folder):
    text = open(LIST, encoding='utf8').read(); m = re.search(r'^window\.ANT_PICS = (\{.*?\});$', text, re.M); pics = json.loads(m[1]) if m else {}
    for f in sorted(os.listdir(folder)):
        k = re.fullmatch(r'j-(\w+)\.(png|jpe?g|webp)', f)
        if not k: continue
        buf = io.BytesIO(); Image.open(os.path.join(folder, f)).convert('RGB').resize((640, 480), Image.LANCZOS).save(buf, 'WEBP', quality=80, method=6)
        data = buf.getvalue(); name = f'tex/j-{k[1]}.{hashlib.sha256(data).hexdigest()[:8]}.webp'; old = pics.get(k[1])
        with open(os.path.join(ROOT, name), 'wb') as o: o.write(data)
        if old and old != name and os.path.exists(os.path.join(ROOT, old)): os.remove(os.path.join(ROOT, old))
        pics[k[1]] = name; print(name, len(data) // 1024, 'KB')
    line = f'window.ANT_PICS = {json.dumps(pics)};'
    text = text.replace(m[0], line) if m else text.rstrip() + '\n// journal pictures, one for each discovery; fetched when a page is opened\n' + line + '\n'
    open(LIST, 'w', encoding='utf8', newline='\n').write(text)

if __name__ == '__main__':
    main(sys.argv[1]) if len(sys.argv) == 2 else sys.exit(__doc__)
