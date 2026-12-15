# Build the PNG favicons from the approved icon. Run from any directory:
#   python assets/brand/make_favicons.py
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
src = Image.open(os.path.join(HERE, "deltazero-icon.png")).convert("RGB")
for size in (32, 64):
    out = os.path.join(HERE, "favicon-%d.png" % size)
    src.resize((size, size), Image.LANCZOS).save(out)
    print("wrote", out)
