# STATUS

Branch: `robot781/real-prices` (worktree `.../real-prices`). Verified 2026-12-12: 159 local checks pass, real snapshot fetched, live eval green.

## Live (js/live-data.js, 2026-12-12T03:18Z)
- Orca FARTCOIN/SOL pool `Tuy6gM...`: $400.6k TVL, $60.7k 24h volume, FART $0.05584.
- Fee tier 0.0016 (Orca feeRate 1600, adaptive tier 1030) = 0.0242%/day pool-wide, 8.84% APR. Eval cross-checks Orca's own 24h yield (4.5% apart, fails past 50%).
- Hyperliquid FART/SOL marks, current and 7d funding (8.13%/yr), 30d vols.

## Still mock
- Paper accruals, equity history, re-centre log, tail probabilities, scanner rows: no source exists, labelled MOCK.
- Inputs: deposit, entry, range, short, margin, fee/IL calibrations.
- Not wired: liquidity share by tick range (needs the NFT); vol-implied LVR in the waterfall (Jakub's decision).

## Refresh
node services/market-data/snapshot.js
node services/market-data/test/eval-live.js
node tests/data.test.js

## Gotchas
- DexScreener pads "Fartcoin "; upper() trims or the real Orca pool is lost.
- Script order: provenance, live-data, model, mock-data, paper, paper-state, data, ui, renderer.
- ?mock=1 ignores the snapshot (render/layout tests).
- data/market-snapshot.json is the ignored audit copy; only js/live-data.js ships.
