"""Cut the JPG sprite sheets (dino and skeleton packs) into transparent game strips.
Usage: python tools/cut_sprites.py <dino.jpg> <skeleton.jpg> <out_dir>   (needs pillow, numpy, scipy)"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

def cutout(img, all_white=False, strip_labels=False):
    a = np.asarray(img.convert('RGB')).astype(int)
    white = (a.min(axis=2) > 232)
    lab, _ = ndimage.label(white)
    edge = set(lab[0]) | set(lab[-1]) | set(lab[:, 0]) | set(lab[:, -1])
    bg = np.isin(lab, [e for e in edge if e != 0])
    if all_white: bg = bg | white  # skeleton has no pure-white parts, so trapped gaps go too
    bg = ndimage.binary_dilation(bg, iterations=1)  # eat the light halo
    if strip_labels:  # the sheet's green '#N' labels
        bg = bg | ((a[:, :, 1] > a[:, :, 0] + 30) & (a[:, :, 1] > a[:, :, 2] + 30))
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    out = img.convert('RGBA'); out.putalpha(Image.fromarray(alpha))
    return out

def strip(cells, frame_w, frame_h, mirror, path):
    boxes = [c.getbbox() for c in cells]
    x0 = min(b[0] for b in boxes); y0 = min(b[1] for b in boxes)
    x1 = max(b[2] for b in boxes); y1 = max(b[3] for b in boxes)
    cw, ch = x1 - x0, y1 - y0
    s = min((frame_w - 2) / cw, (frame_h - 1) / ch)
    out = Image.new('RGBA', (frame_w * len(cells), frame_h))
    for i, c in enumerate(cells):
        c = c.crop((x0, y0, x1, y1))
        if mirror: c = c.transpose(Image.FLIP_LEFT_RIGHT)
        c = c.resize((max(1, round(cw * s)), max(1, round(ch * s))), Image.LANCZOS)
        out.paste(c, (i * frame_w + (frame_w - c.width) // 2, frame_h - c.height), c)
    out.save(path)

def main(dino, skel, out):
    d = Image.open(dino)
    xs = [(266, 493), (498, 725), (730, 957), (962, 1189)]
    ys = [(133, 291), (300, 458), (467, 625), (634, 792), (800, 960), (968, 1128)]
    for row, name in ((0, 'dino-red'), (3, 'dino-green')):
        y0, y1 = ys[row]
        cells = [cutout(d.crop((a + 8, y0 + 8, b - 8, y1 - 8))) for a, b in xs]
        strip(cells, 48, 38, True, f'{out}/{name}.png')  # mirrored: the game flips sprites that face left
    s = Image.open(skel)
    sx = [(36, 306), (322, 591), (607, 877), (893, 1163)]
    cells = []
    for y0, y1 in ((390, 773), (788, 1172)):
        for a, b in sx:
            cells.append(cutout(s.crop((a + 8, y0 + 8, b - 8, y1 - 8)), True, True))
    strip(cells, 32, 46, False, f'{out}/skeleton.png')

main(*sys.argv[1:4])
