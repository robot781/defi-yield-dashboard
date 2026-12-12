# STATUS

Branch: `robot781/yield-waves` (worktree `.../yield-waves`). 2026-12-12.
Suites green: 153 offline checks (node + python), 39 browser checks.

## This task
- `docs/data-sources.md` (new): every source tested with real requests. No free
  hourly TVL anywhere. Hourly volume/price 208 days (GeckoTerminal); daily TVL
  259 rows with gaps (DefiLlama).
- `services/yield-history/` (new): fetch + build + stats -> `js/yield-history.js`.
  90 days 2026-09-13..2026-12-11: realized APR p10 9.8 / median 30.1 / p90 74.2.
  Half the fees from 16 of 90 days; last complete day 10.6% = 13th percentile.
- Crowding: hourly yield half-life 2.2h, volume-spike half-life 1.3h, daily 1.5d.
  TVL +1.3% over 3d after high-yield days while volume -33%. TVL vs FART price
  correlation 0.997, so daily flow is not separable.
- `scripts/collect_pool_snapshots.py` (new): Orca -> SQLite every 10 min (TVL,
  liquidity, tick, balances, fee growth). One live row taken. NOT scheduled.
- Strategy page section 07 "Fee yield waves": plain chart + distribution + decay.

## Gotchas
- GeckoTerminal 180-day cap, 1000 rows/page, 429s. DL hourly is paid.
- Realized fees run about 10% above the 8.8% base-rate APR on the page.
- `data/pool-snapshots.db` and `services/yield-history/cache/` are gitignored.
- Refresh: `node services/yield-history/fetch.js` then `build.js`.

## Still open
- Start the collector and keep it running (Kurt).
- Move the waterfall fee calibration to the realized rate (Jakub's call).
- Position share by tick range needs the position NFT.
