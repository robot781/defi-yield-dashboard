# STATUS

Branch: `robot781/pool-card-units` (worktree, not pushed, not merged). 2026-12-15.

## Pool card units (display only)
- `js/portfolio.js`: card headline is the base/quote ratio (`Pool price / 0.001023 FARTCOIN / SOL`); marks line now only `Marks FARTCOIN/SOL <ratio> / <asOf>`. Range axis uses `quotePrices: true`.
- `js/portfolio.js` + `css/terminal.css`: new plain line below the range bar: `Hyperliquid short: price $0.059, liquidation $0.063 (+5%)` (`.yd-short-line`). Percent keeps the old range-legend basis: liquidation price against current pool base price.
- `js/range.js`: quote mode shows range low/high, NOW and Entry in base/quote units. Liquidation marker on the bar is now a thin marker labelled in quote units (`Short liq 0.001077 FARTCOIN / SOL`); the USD label and the `HL short liq` legend are removed in quote mode (USD legend still used by the strategy lab desk). Marker flips left at 45% so the longer ratio label stays inside the bar.
- `js/overview.js`: Market inputs shows `Pool ratio`, `HL short price $...` (FART-USD short mark), `Funding 7d`; pool USD marks removed, grid 3 columns.
- Removed from pool UI: FART USD price everywhere in the pool card/market inputs, SOL USD pool mark, USD short price in Marks line, USD short-liq label inside bar and its legend. Kept: short price and short liquidation in one labelled line; PnL/equity/fees USD amounts unchanged; no calculation changes.
- Tests updated: `range.test.js` (27), `portfolio.test.js` (6), `portfolio-render.test.js` (1), `layout.test.js` (27), `render.test.js` (15). Full suite 207 checks green.
- Screenshots (worktree `shots/`, gitignored; after shots copied to repo `shots/`): `pool-units-before-overview.png`, `pool-units-after-overview.png`, `pool-units-before-card.png`, `pool-units-after-card.png`.

## Gotchas
- Do not commit live files: `js/live-data.js`, `js/paper-state.js`, `data/paper-position.json`.
- `shots/` is gitignored; screenshots never get committed.
- Strategy lab page still uses USD prices for its controls, range desk and Market marks; only wording/legend on its range desk changed (short liq labels).
- Left: owner reviews and merges; not pushed per project rules.
