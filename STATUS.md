# STATUS

Branch: `robot781/range-chart-fix` (worktree, not pushed, not merged). 2026-12-15.

## Range chart + pair display
- `js/range.js`: range low/high blocks anchored above their band edges; NOW/Entry priced tags under markers; anchored layout in `css/terminal.css` (from b758e65).
- `js/range.js`: `autoQuote()` now always returns `"fart-sol"`; no automatic flip. Pairs always display base/quote (FARTCOIN / SOL, USELESS / SOL, TRUMP / USDC). `fmtQuote` ratio stays 6 decimals (`0.000941`).
- `js/strategy.js`: manual `Show SOL / FART` toggle still flips the range desk, paper axis, live ratio tile and re-centre log (`rangeQuote`). Default is base/quote.
- `js/portfolio.js`: coin card range axis defaults to base/quote (`R.autoQuote`).
- USD token prices capped at 3 decimals, 2 at >= $10: `range.js` `fmtPrice`, `ui.js` `fmtPrice`, `portfolio.js` `price`, `data.js` `formatValue("price")`, `chart.js` `priceAxis`, `scanner-model.js` `fmtUsd` under $1. PnL/dollar amounts unchanged (2 decimals).
- Tests updated: `range.test.js` (26), `portfolio.test.js` (6), `portfolio-render.test.js` (1), `layout.test.js` (27), `data.test.js` (22), `chart.test.js` (17), `scanner-model.test.js` (14). Full suite 206 checks green.

## Gotchas
- Do not commit live files: `js/live-data.js`, `js/paper-state.js`, `data/paper-position.json`.
- `shots/` is gitignored; screenshots never get committed.
- Left: owner reviews and merges; not pushed per project rules.
