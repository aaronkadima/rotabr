# The overlay as a PNG, for agents that cannot look at an SVG: scripts/overlay.mjs's lines drawn over the reference
# with Pillow (pip install pillow), optionally cropped and enlarged to inspect one area (a window, a haunch).
#
#   python3 scripts/overlay_png.py design.json ref.png --scale S --origin X,Y out.png [--crop x0,y0,x1,y1] [--zoom 2]
import os, re, subprocess, sys
from PIL import Image, ImageDraw

args = sys.argv[1:]
def opt(name, default=None):
    if name in args:
        i = args.index(name); v = args[i + 1]; del args[i:i + 2]; return v
    return default
scale, origin, crop, zoom = opt('--scale'), opt('--origin'), opt('--crop'), float(opt('--zoom', '1'))
if len(args) != 3 or not scale or not origin:
    sys.exit('usage: overlay_png.py design.json ref.png --scale S --origin X,Y out.png [--crop x0,y0,x1,y1] [--zoom 2]')
design, ref, out = args
here = os.path.dirname(os.path.abspath(__file__))
svg = subprocess.run(['node', os.path.join(here, 'overlay.mjs'), design, ref, '--scale', scale, '--origin', origin],
                     capture_output=True, text=True, check=True).stdout
im = Image.open(ref).convert('RGB'); d = ImageDraw.Draw(im)
for col, pts in re.findall(r'<polyline[^>]*stroke="([^"]+)"[^>]*points="([^"]+)"', svg):
    d.line([tuple(map(float, p.split(','))) for p in pts.split()], fill=col, width=2)
for kind, attrs in re.findall(r'<(circle|line)([^>]*)/>', svg):
    a = dict(re.findall(r'(\w+)="([^"]+)"', attrs))
    if kind == 'circle':
        cx, cy, r = float(a['cx']), float(a['cy']), float(a['r'])
        d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=a.get('stroke', '#28ff50'), width=2)
    else:
        d.line((float(a['x1']), float(a['y1']), float(a['x2']), float(a['y2'])), fill=a.get('stroke', '#ffdc00'), width=2)
if crop: im = im.crop(tuple(int(v) for v in crop.split(',')))
if zoom != 1: im = im.resize((round(im.width * zoom), round(im.height * zoom)))
im.save(out)
print(out, im.size)
