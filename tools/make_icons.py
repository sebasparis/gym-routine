"""Generate the app icons (PNG + SVG) with no dependencies. Run: python3 tools/make_icons.py"""
import os
import struct
import zlib

BG = (61, 116, 196)      # blue accent
FG = (255, 255, 255)

# Dumbbell shapes in a 512x512 space: (x0, y0, x1, y1, corner radius).
# Everything sits inside the maskable safe zone (circle of radius ~205 at the center).
SHAPES = [
    (150, 242, 362, 270, 6),   # bar
    (128, 176, 172, 336, 14),  # inner plates
    (340, 176, 384, 336, 14),
    (92, 206, 132, 306, 12),   # outer plates
    (380, 206, 420, 306, 12),
]

ROOT = os.path.join(os.path.dirname(__file__), '..', 'icons')


def inside(x, y):
    for x0, y0, x1, y1, r in SHAPES:
        if x0 <= x <= x1 and y0 <= y <= y1:
            cx = min(max(x, x0 + r), x1 - r)
            cy = min(max(y, y0 + r), y1 - r)
            if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
                return True
    return False


def png(size, path):
    s = 512 / size
    ss = 3  # supersampling
    rows = []
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            hits = 0
            for sy in range(ss):
                for sx in range(ss):
                    if inside((px + (sx + .5) / ss) * s, (py + (sy + .5) / ss) * s):
                        hits += 1
            a = hits / (ss * ss)
            row += bytes(round(BG[i] * (1 - a) + FG[i] * a) for i in range(3))
        rows.append(bytes(row))
    raw = zlib.compress(b''.join(rows), 9)

    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)

    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n')
        f.write(chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0)))
        f.write(chunk(b'IDAT', raw))
        f.write(chunk(b'IEND', b''))


def svg(path):
    rects = ''.join(
        f'<rect x="{x0}" y="{y0}" width="{x1 - x0}" height="{y1 - y0}" rx="{r}"/>'
        for x0, y0, x1, y1, r in SHAPES)
    with open(path, 'w') as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">'
                f'<rect width="512" height="512" rx="112" fill="rgb{BG}"/>'
                f'<g fill="#fff">{rects}</g></svg>\n')


if __name__ == '__main__':
    os.makedirs(ROOT, exist_ok=True)
    png(192, os.path.join(ROOT, 'icon-192.png'))
    png(512, os.path.join(ROOT, 'icon-512.png'))
    svg(os.path.join(ROOT, 'icon.svg'))
    print('icons written to', os.path.abspath(ROOT))
