# STATUS

Branch: `robot781/range-bar-labels` (not pushed, not merged). 2026-12-15.

## Range bar liquidation label (display only)
- `css/terminal.css`: `.rp-mark-label` moved out of the bar onto a third label row below NOW and Entry (top `calc(100% + 44px)`, red 9.5px text, no background/padding). `.rp-mark-label--left` ends at the tick (grows left), `.rp-mark-label--right` starts at the tick (grows right), default centered. Axis gets 60px bottom margin when a `.rp-mark-label` exists (`:has`) so the row clears `.yd-short-line`.
- `js/range.js`: liq marker stays a thin dashed red line inside the bar; label placement switches at 34% / 66% so it stays inside the axis horizontally. No calculation changes, no markup class changes on `.rp-axis`.
- Inside the bar: range fill, NOW line, entry tick, dashed liq line, liq-zone shading only. No text.
- Tests: `tests/range.test.js` 30 checks (right/left/center label alignment, off-axis); new `tests/range-labels.test.js` 10 headless-Chrome geometry checks (5 edge cases x 390/1440px: no overlap, no text inside bar, inside axis/card horizontally, liq row clears short line). `render.test.js` 15, `portfolio.test.js` 6, `portfolio-render.test.js` 1 green.
- Known unrelated failure: `tests/layout.test.js` stops at check 21 ("overview says 14.4%/yr, lab said 17.0") with the dirty live files present; not caused by this diff. Its label-geometry check is covered by `range-labels.test.js`.
- Screenshots (gitignored, in `shots/`): `range-labels-real.png`, `range-labels-now-high-liq-close.png`, `range-labels-liq-right-edge.png`, `range-labels-now-low.png`, `range-labels-out-of-range.png`, `range-labels-out-of-range-low.png`. All inspected: clean rows, no overlaps, no clipping.

## Gotchas
- Do not commit live files: `js/live-data.js`, `js/paper-state.js`, `data/paper-position.json`.
- `shots/` is gitignored; screenshots stay local.
- `.rp-axis` class attribute is matched literally by tests; attach any state via `:has()` or attributes after existing ones.
- Left: owner reviews and merges; not pushed per project rules.
