# STATUS

Branch: `robot781/range-bar-labels` (not pushed, not merged). 2026-12-15.

## One identical range bar layout for all overview coin cards (display only)
- `js/portfolio.js` `rangeAxisHtml`: removed the liquidation zoom stretch. Window is now `pad = (high - low) * 0.25` on both sides, so every card spans the same centered 66.7% band. Passes `liqPrice: null` and `showLiqZone: false`: no dashed liq line, no liq zone, no liq label on any overview bar. Aria label no longer mentions liquidation.
- `js/range.js` and `js/strategy.js` untouched: strategy lab still draws its liq marker/legend.
- Short summary line under the bar unchanged and present on all three cards: `Hyperliquid short: price $X, liquidation $Y (+Z%)`.
- Tests: `portfolio.test.js` 6, `portfolio-render.test.js` 1 (3 cards, identical centered bands, zero liq markup, 3 short lines), `range.test.js` 30, `range-labels.test.js` 10 (10 headless-Chrome geometry cases at 390/1440: no liq markup, short line present, band centered, no overlap/clip), `render.test.js` 15, plus all other suites green.
- Known unrelated failure: `tests/layout.test.js` stops at check 21 ("overview says 14.4%/yr, lab said 17.0") with the dirty live files present; its overview label assertion was updated to expect no Short liq label.
- Screenshots (gitignored, in `shots/`): `one-layout-1440.png`, `one-layout-390.png` (real three-coin overview via CDP emulation). Inspected: identical card structure, ranges centered (band gaps equal), no overlaps or clipped text at 390 and 1440.

## Gotchas
- Do not commit live files: `js/live-data.js`, `js/paper-state.js`, `data/paper-position.json`.
- `shots/` is gitignored; screenshots stay local.
- Headless Chrome on Windows enforces ~500px min width with `--window-size=390`; use CDP `Emulation.setDeviceMetricsOverride` for true 390px screenshots.
- `.rp-axis` class attribute is matched literally by tests; attach state via `:has()` or attributes.
- Left: owner reviews and merges; not pushed per project rules.
