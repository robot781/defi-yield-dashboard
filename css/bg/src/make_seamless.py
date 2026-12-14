"""Rebuild Grok tiles so they truly wrap: blend with a half-offset copy, resize to the CSS tile size.
Usage: python make_seamless.py 5 6   (reads src/pattern-N.jpg, writes ../pattern-N.jpg)"""
import sys
import numpy as np
from PIL import Image

T = 256
for n in sys.argv[1:]:
    a = np.asarray(Image.open(f'src/pattern-{n}.jpg').convert('RGB')).astype(float)
    h, w, _ = a.shape
    r = np.roll(np.roll(a, h // 2, 0), w // 2, 1)
    y = np.minimum(np.arange(h), h - 1 - np.arange(h)) / (h / 2)
    x = np.minimum(np.arange(w), w - 1 - np.arange(w)) / (w / 2)
    m = np.clip((np.minimum.outer(y, x) - 0.05) / 0.35, 0, 1)
    m = 0.5 - 0.5 * np.cos(np.pi * m)
    out = a * m[..., None] + r * (1 - m[..., None])
    img = Image.fromarray(out.clip(0, 255).astype('uint8')).resize((T, T), Image.LANCZOS)
    img.save(f'pattern-{n}.jpg', quality=92)
    b = np.asarray(img).astype(float)
    print(n, 'edge %.1f/%.1f inner %.1f' % (np.abs(b[:, 0] - b[:, -1]).mean(), np.abs(b[0] - b[-1]).mean(), np.abs(b[:, T // 2] - b[:, T // 2 + 1]).mean()))
