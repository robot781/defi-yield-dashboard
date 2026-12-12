# STATUS

Branch: `robot781/yield-waves` (worktree `.../yield-waves`). Updated 2026-12-12.
Suites green: 153 offline checks (node + python) and 39 browser checks
(render 15, layout 24).

## This task, fee yield waves
- `docs/data-sources.md`: every source tested with real requests. Hourly TVL has
  no free source; hourly volume and price go back 208 days (GeckoTerminal),
  daily TVL 259 rows with gaps (DefiLlama).
- `services/yield-history/`: fetch + build + stats. Writes `js/yield-history.js`.
  90 days, 2026-09-13..2026-12-11, realized APR p10 9.8 / median 30.1 / p90 74.2.
  Half of fees from 16 of 90 days. Current 10.6% APR = 13th percentile.
- Crowding: hourly yield half-life 2.2h, volume-spike half-life 1.3h, daily
  yield half-life 1.5d. No measurable TVL inflow: +3d TVL +1.3% while volume
  -33%. Daily TVL vs FART price correlation 0.997.
- `scripts/collect_pool_snapshots.py`: Orca snapshot to SQLite every 10 min
  (TVL, liquidity, tick, balances, cumulative fee growth). One live row taken.
  NOT scheduled. Kurt should start it.

## Gotchas
- GeckoTerminal: 180-day cap, 1000 rows/page, 429s; fetch backs off. Do not
  hammer it. DefiLlama hourly chart is paid; daily only.
- Realized fees (DL apyBase) run ~10% above the dashboard's base-rate 8.8% APR.
  The strategy page still uses the base rate in the main projection.
- TVL history is mostly price, not flow. Only the collector can separate them.
- Refresh: `node services/yield-history/fetch.js` then `build.js`.
- `data/pool-snapshots.db` and `services/yield-history/cache/` are gitignored.

## Still open
- Start the collector and keep it running (Kurt).
- Switch the waterfall fee calibration to the realized rate (Jakub's call).
- Position share by tick range needs the position NFT.
