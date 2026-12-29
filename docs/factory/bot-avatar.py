# Draws the Telegram bot avatar from the pixel owl (art/owl.px.js), a snowy owl, with a small envelope: three backgrounds and a
# side-by-side preview in /tmp/bot-avatar-*.png. The chosen scheme is copied to docs/factory/bot-avatar.png.
# Also writes the Dock icon of Mail Radar.app (mac/dock-icon.png) and owl-light.png.
import re, sys
from PIL import Image, ImageDraw
src = open(__import__('os').path.join(__import__('os').path.dirname(__file__), '../../outputs/mail-dashboard/art/owl.px.js')).read()
pal = dict(re.findall(r'(\w): "(#[0-9a-f]{6})"', src.split('\n')[1]))
# Accent schemes: eyes, beak and envelope (frame and flap). The first is the one in docs/factory/bot-avatar.png.
SCHEMES = {
  'night': {'r': '#f5b942', 'y': '#56606e', 'env': '#7aa8ff'},
  'amber': {'r': '#f2c230', 'y': '#3b414b', 'env': '#f2c230'},
  'mint':  {'r': '#ffd25e', 'y': '#3b414b', 'env': '#4fd1b0'},
}
# The snowy owl, as the app colours it (index.html, :root[data-owl-color="snowy"]); eyes and beak stay the accent.
pal.update({'D': '#56606e', 'b': '#e6eaef', 'w': '#c3cad5', 'B': '#f5f7fa', 'l': '#ffffff', 'k': '#b7c0cc'})
def sprite(name):
    m = re.search(r'sprite\("%s", `\n(.*?)`' % name, src, re.S)
    return [l.strip() for l in m.group(1).strip('\n').split('\n')]
# The round head without ear tufts, as the snowy owl has in the app.
base = [list(row) for row in sprite('base_round')]
# Pupils and glints as the app draws them (art/tools/gen.py): a dark disc of radius 3.6 around each eye's centre.
import math
for half in (range(0, len(base[0]) // 2), range(len(base[0]) // 2, len(base[0]))):
    cells = [(x, y) for y, row in enumerate(base) for x in half if x < len(row) and row[x] == 'r']
    ex = sum(x for x, _ in cells) / len(cells); ey = sum(y for _, y in cells) / len(cells)
    for y, row in enumerate(base):
        for x in range(len(row)):
            if row[x] == 'r' and math.hypot(x - ex, y - ey) <= 3.6: row[x] = 'p'
    cx, cy = round(ex), round(ey)
    for gx, gy in [(cx-2, cy-2), (cx-1, cy-2), (cx-2, cy-1), (cx-1, cy-1), (cx+2, cy+1)]:
        if base[gy][gx] == 'p': base[gy][gx] = 'g'
# The visible owl without the sprite's empty margins: the scale and the centring go by it.
drawn = [(x, y) for y, row in enumerate(base) for x, ch in enumerate(row) if ch in pal]
x0, y0 = min(x for x, _ in drawn), min(y for _, y in drawn)
w, h = max(x for x, _ in drawn) - x0 + 1, max(y for _, y in drawn) - y0 + 1
print(w, h)
def render(bg, scheme, size=640, badge=True):
    pal.update({'r': scheme['r'], 'y': scheme['y']})
    ACCENT = scheme['env']
    img = Image.new('RGB', (size, size), bg)
    cell = int(size * 0.77 / max(w, h))
    # A little up and left, so that the envelope covers the owl's whole corner and still fits the circle crop.
    ox = (size - w * cell) // 2 - x0 * cell - int(size*0.025)
    oy = (size - h * cell) // 2 - y0 * cell - int(size*0.025)
    d = ImageDraw.Draw(img)
    for y, row in enumerate(base):
        for x, ch in enumerate(row):
            if ch in pal:
                d.rectangle([ox + x*cell, oy + y*cell, ox + (x+1)*cell - 1, oy + (y+1)*cell - 1], fill=pal[ch])
    if badge:
        # pixel envelope badge bottom-right inside the circle crop
        c, ew, eh = cell * 3 // 2, 10, 7
        ex, ey = int(size*0.86) - ew*c, int(size*0.845) - eh*c
        d.rectangle([ex - c//2, ey - c//2, ex + ew*c + c//2, ey + eh*c + c//2], fill=bg)
        d.rectangle([ex, ey, ex + ew*c, ey + eh*c], fill=ACCENT)
        d.rectangle([ex + c, ey + c, ex + (ew-1)*c, ey + (eh-1)*c], fill=bg)
        for i in range(4):
            d.rectangle([ex + (1+i)*c, ey + (1+i)*c, ex + (2+i)*c, ey + (2+i)*c], fill=ACCENT)
            d.rectangle([ex + (ew-2-i)*c, ey + (1+i)*c, ex + (ew-1-i)*c, ey + (2+i)*c], fill=ACCENT)
    return img
bg = '#1d2433'
for name, scheme in SCHEMES.items():
    im = render(bg, scheme)
    im.save(f'/tmp/bot-avatar-{name}.png')
    m = Image.new('L', im.size, 0); ImageDraw.Draw(m).ellipse([0, 0, im.size[0] - 1, im.size[1] - 1], fill=255)
    pv = Image.new('RGB', im.size, '#17212b'); pv.paste(im, (0, 0), m); pv.save(f'/tmp/bot-avatar-{name}-circle.png')
row = Image.new('RGB', (640 * 3 + 40, 640), '#17212b')
for i, name in enumerate(SCHEMES):
    row.paste(Image.open(f'/tmp/bot-avatar-{name}-circle.png'), (i * 660, 0))
row.save('/tmp/bot-avatar-compare.png')

# The same owl without a background, the envelope in the app's blue: for light pages (factory-map.png) and the Dock.
KEY = (255, 0, 255)
def cutout(size):
    owl = render(KEY, SCHEMES['night'], size, badge=False)
    cell = int(size * 0.77 / max(w, h))
    mask = Image.new('L', owl.size)
    mask.putdata([0 if px == KEY else 255 for px in owl.get_flattened_data()])
    light = Image.new('RGBA', owl.size, (0, 0, 0, 0))
    light.paste(owl, (0, 0), mask)
    c, ew, eh = cell * 3 // 2, 10, 7
    ex, ey = int(size * 0.86) - ew * c, int(size * 0.845) - eh * c
    d = ImageDraw.Draw(light)
    d.rectangle([ex, ey, ex + ew * c, ey + eh * c], fill='#2457c5')
    d.rectangle([ex + c, ey + c, ex + (ew - 1) * c, ey + (eh - 1) * c], fill='#ffffff')
    for i in range(4):
        for col in (1 + i, ew - 2 - i):
            d.rectangle([ex + col * c, ey + (1 + i) * c, ex + (col + 1) * c, ey + (2 + i) * c], fill='#2457c5')
    return light.crop(light.getbbox())
here = __import__('os').path.dirname(__file__)
cutout(640).save(__import__('os').path.join(here, 'owl-light.png'))
# The Dock icon: 1024 px with the owl about 824 px, the size of the neighbours' tiles in Apple's icon grid.
owl = cutout(1064)
print('dock owl', owl.size)
dock = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
dock.paste(owl, ((1024 - owl.width) // 2, (1024 - owl.height) // 2))
dock.save(__import__('os').path.join(here, '../../outputs/mail-dashboard/mac/dock-icon.png'), optimize=True)
