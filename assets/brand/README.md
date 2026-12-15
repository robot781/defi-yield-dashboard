# DeltaZero brand assets

| File | What it is |
|---|---|
| `deltazero-a-gold.png` | Full logo, 1024x1024: delta outline, gold incircle, wordmark. |
| `deltazero-icon.png` | Icon only, 1024x1024, no wordmark. |
| `deltazero-icon.svg` | Icon only as vector, same geometry as the PNG (used as the SVG favicon). |
| `favicon-32.png`, `favicon-64.png` | PNG favicons downscaled from the icon. |
| `make_logo.py` | Original PIL generator for the full logo, white variant and icon. |
| `make_favicons.py` | Rebuilds `favicon-32.png` and `favicon-64.png` from the icon. |

Colours: background `#0D0D0F`, delta lines `#F0ECE2`, gold ring `#C6A052`.

Geometry (1024 space): triangle apex `(512, 266.24)`, base `(307.2, 757.76)` to
`(716.8, 757.76)`, stroke 14. The circle is the triangle's incircle:
center `(512, 621.226667)`, ring outer radius `129.533333` (touches the inner
edge of the lines), inner radius `115.533333`.

Regenerate:

```bash
python assets/brand/make_logo.py assets/brand
python assets/brand/make_favicons.py
```
