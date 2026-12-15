# STATUS

Branch: `robot781/pool-card-units` (worktree, not pushed, not merged). 2026-12-15.

## Pool card units (display only)
- `js/portfolio.js`: pool card headline is now the base/quote pool ratio (`Pool price / 0.001023 FARTCOIN / SOL`), not the FART USD price. Marks line shows `Marks FARTCOIN/SOL <ratio> / <asOf> / HL short price $0.059`; removed pool FART USD and quote SOL USD marks. Range axis passes `quotePrices: true`.
- `js/range.js`: new `quotePrices` display mode (overview only). Range low/high show 6-decimal ratio + `BASE / QUOTE` unit; NOW/Entry tags show `pairText` in quote units; handles announce ratio. USD stays only for the Hyperliquid short: labels now read `Short liq $...` / `HL short liq $...`; aria says short liquidation. Default USD mode unchanged for the strategy lab desk. Wider edge clamp (26%) so quote tags stay inside the axis at 390px.
- `js/overview.js` + `css/terminal.css`: Market inputs now shows `Pool ratio` (FART/SOL), `HL short price $...` (FART-USD short mark) and `Funding 7d`. Removed `FART / Orca $...`, `SOL / Orca $...` pool USD marks; grid is 3 columns. Added `.yd-coin-priceline` / `.yd-coin-unit`.
- Removed from pool UI: FART USD price in header, marks line, axis bounds/NOW/Entry, and market inputs; SOL USD pool mark; old `Position range / FARTCOIN` USD headline. Kept: short price and short liquidation in USD, clearly labeled; PnL/equity/fees USD amounts unchanged.
- Tests: `range.test.js` (27), `portfolio.test.js` (6), `portfolio-render.test.js` (1), `layout.test.js` (27), `render.test.js` (15) updated. Full suite 207 checks green.
- Screenshots (in worktree `shots/`, gitignored): `pool-units-before-overview.png`, `pool-units-after-overview.png`, `pool-units-before-card.png`, `pool-units-after-card.png`.

## Gotchas
- Do not commit live files: `js/live-data.js`, `js/paper-state.js`, `data/paper-position.json`.
- `shots/` is gitignored; screenshots never get committed.
- Strategy lab page still uses USD prices for its controls, range desk and Market marks; only the short-liq wording changed there.
- Left: owner reviews and merges; not pushed per project rules.
