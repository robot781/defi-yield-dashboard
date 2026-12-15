# STATUS

Branch: `robot781/range-chart-fix` (worktree, not pushed, not merged). 2026-12-15.

## Range chart + pair display fix
- `js/range.js`: removed the orphan `.rp-scale` row of arbitrary window ticks above the axis. Range low/high blocks now render above their exact band edges (anchored at the axis position, growing into the side with room); `NOW $price` sits under the now line; `Entry $price` sits on a second row under the entry mark; width label stays above. Edge clamping for NOW/Entry tags. Legend drops the Entry swatch the on-axis tag replaces.
- `js/range.js`: `autoQuote(ratio)` flips display when base/quote < 0.01 (0.00xxxx case) to the inverted pair (SOL / FARTCOIN, SOL / USELESS). `fmtQuote`/`quoteUnit`/`pairText` used for bound sublabels, header ratio, handle aria values and axis aria label. Display only; engine maths, state files and stored prices untouched.
- `js/portfolio.js`: coin card range axis uses `R.autoQuote(m.ratio)`. `js/strategy.js`: range desk/toggle defaults to auto direction; live ratio tile and re-centre log ratio show flipped pair. TRUMP/USDC (ratio ~0.72) stays direct, as requested; threshold lives in `FLIP_BELOW`.
- `css/terminal.css`: anchored `.rp-limits-track` / `.rp-limit` layout + `.rp-entry-tag` row; axis bottom margin 38px; <=640px falls back to the static two-column limits row. No new fonts or palette.
- Tests updated/added: `range.test.js` (25), `portfolio.test.js` (6), `portfolio-render.test.js` (1), `layout.test.js` (27, includes label overlap/unclipped check at 390 and 1440). `render.test.js` 15, `pages.test.js` 18 green.
- Screenshots (ignored by git): `shots/range-fart-before.png`, `shots/range-fart-after.png`, `shots/range-trump-before.png`, `shots/range-trump-after.png` (copied to shared checkout `shots/` too).

## Gotchas
- Do not commit live files: `js/live-data.js`, `js/paper-state.js`, `data/paper-position.json` (shared checkout has uncommitted live updates; screenshots were rendered from a temp preview copy with those overlaid).
- `shots/` is gitignored; screenshots never get committed.
- Inversion threshold is ratio < 0.01 (not < 1) so TRUMP/USDC (~0.72) stays direct while tiny SOL-quoted ratios flip.
- Left: owner reviews and merges; not pushed per project rules.
