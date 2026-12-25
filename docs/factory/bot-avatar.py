# Draws the Telegram bot avatar from the pixel owl (art/owl.px.js) with a small envelope: three backgrounds and a
# side-by-side preview in /tmp/bot-avatar-*.png. The chosen one is docs/factory/bot-avatar.png (orange).
import re, sys
from PIL import Image, ImageDraw
src = open(__import__('os').path.join(__import__('os').path.dirname(__file__), '../../outputs/mail-dashboard/art/owl.px.js')).read()
pal = dict(re.findall(r'(\w): "(#[0-9a-f]{6})"', src.split('\n')[1]))
def sprite(name):
    m = re.search(r'sprite\("%s", `\n(.*?)`' % name, src, re.S)
    return [l.strip() for l in m.group(1).strip('\n').split('\n')]
base = sprite('base')
h, w = len(base), max(len(l) for l in base)
print(w, h)
def render(bg, size=640, badge=True):
    img = Image.new('RGB', (size, size), bg)
    cell = int(size * 0.62 / max(w, h))
    ox = (size - w * cell) // 2
    oy = (size - h * cell) // 2 + int(size*0.02)
    d = ImageDraw.Draw(img)
    for y, row in enumerate(base):
        for x, ch in enumerate(row):
            if ch in pal:
                d.rectangle([ox + x*cell, oy + y*cell, ox + (x+1)*cell - 1, oy + (y+1)*cell - 1], fill=pal[ch])
    if badge:
        # pixel envelope badge bottom-right inside the circle crop
        c = cell * 2
        ex, ey, ew, eh = int(size*0.60), int(size*0.62), 10, 7
        d.rectangle([ex - c//2, ey - c//2, ex + ew*c + c//2, ey + eh*c + c//2], fill=bg)
        d.rectangle([ex, ey, ex + ew*c, ey + eh*c], fill='#ffffff')
        d.rectangle([ex + c, ey + c, ex + (ew-1)*c, ey + (eh-1)*c], fill='#ef8133')
        for i in range(4):
            d.rectangle([ex + (1+i)*c, ey + (1+i)*c, ex + (2+i)*c, ey + (2+i)*c], fill='#ffffff')
            d.rectangle([ex + (ew-2-i)*c, ey + (1+i)*c, ex + (ew-1-i)*c, ey + (2+i)*c], fill='#ffffff')
    return img
for name, bg in [('orange', '#ef8133'), ('navy', '#1d2433'), ('cream', '#f3ead9')]:
    render(bg).save(f'/tmp/bot-avatar-{name}.png')
    # circle preview
    im = render(bg); m = Image.new('L', im.size, 0); ImageDraw.Draw(m).ellipse([0,0,im.size[0]-1,im.size[1]-1], fill=255)
    pv = Image.new('RGB', im.size, '#17212b'); pv.paste(im, (0,0), m); pv.save(f'/tmp/bot-avatar-{name}-circle.png')
row = Image.new('RGB', (640*3+40, 640), '#17212b')
for i, n in enumerate(['orange','navy','cream']):
    row.paste(Image.open(f'/tmp/bot-avatar-{n}-circle.png'), (i*660, 0))
row.save('/tmp/bot-avatar-compare.png')
