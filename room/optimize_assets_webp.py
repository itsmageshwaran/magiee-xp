# Visually lossless WebP optimizer for Magiee XP static room & lightbox assets.
# Keeps original .jpg files on disk (excluded from prod deploy via site/.vercelignore) and in Git history.
import os, json
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOM = os.path.abspath(os.path.join(HERE, '..', 'site', 'room'))
ENV = os.path.join(ROOM, 'env')
ART = os.path.join(ROOM, 'art')

stats = {'before': 0, 'after': 0, 'files': []}

def convert(src, dst, quality, method=6):
    im = Image.open(src).convert('RGB')
    im.save(dst, format='WEBP', quality=quality, method=method)
    b0, b1 = os.path.getsize(src), os.path.getsize(dst)
    stats['before'] += b0; stats['after'] += b1
    rel = os.path.relpath(dst, ROOM).replace('\\', '/')
    stats['files'].append({'file': rel, 'w': im.size[0], 'h': im.size[1], 'jpgBytes': b0, 'webpBytes': b1})
    print(f'{rel:38s} {im.size[0]:4d}x{im.size[1]:<4d} jpg={b0//1024:3d}KB -> webp={b1//1024:3d}KB ({b1*100//b0}%)')

# 1. Room poster & CRT desktop preview (keep og.jpg as JPEG for social crawlers!)
convert(os.path.join(ROOM, 'poster.jpg'), os.path.join(ROOM, 'poster.webp'), 86)
convert(os.path.join(ROOM, 'desktop.jpg'), os.path.join(ROOM, 'desktop.webp'), 90)

# 2. Lightbox artwork (lazy-loaded on click)
for fn in sorted(os.listdir(ART)):
    if not fn.endswith('.jpg'): continue
    q = 88 if fn.startswith('poster-') else 85
    convert(os.path.join(ART, fn), os.path.join(ART, fn[:-4] + '.webp'), q)

# 3. Static HDR light-group passes (PSNR ~44.5 dB @ q=90!)
for fn in sorted(os.listdir(ENV)):
    if not fn.endswith('.jpg'): continue
    if fn.startswith(('envA_open_', 'envB_open_', 'deltaA_', 'deltaB_')):
        convert(os.path.join(ENV, fn), os.path.join(ENV, fn[:-4] + '.webp'), 90, method=5)

# 4. Update manifest.json to declare ext: "webp"
mp = os.path.join(ENV, 'manifest.json')
m = json.load(open(mp, 'r', encoding='utf-8'))
m['ext'] = 'webp'
with open(mp, 'w', encoding='utf-8') as f:
    json.dump(m, f, indent=2)

print(f"TOTAL STATIC WEBP: {stats['before']//1024}KB -> {stats['after']//1024}KB (saves {(stats['before']-stats['after'])//1024}KB, {100-stats['after']*100//stats['before']}%)")
