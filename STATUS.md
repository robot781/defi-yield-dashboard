# STATUS

Branch: `robot781/scanner` (worktree, not pushed). 2026-12-14.

## 2026-12-14 `robot781/scanner`
- Built the pool scanner: Hyperliquid perps -> Solana Orca/Raydium CLMM/Meteora DLMM pools, ranked by 24h volume / TVL; fee tier, implied pool-wide fee APR, 7d/30d change, 90d drawdown, 30d vol, HL funding and OI, 3x liquidation buffer, dying filter, FARTCOIN/SOL reference row.
- First live snapshot: 235 HL perps, 56 delisted, 145 eligible, 29 rows across 16 tokens, 0 errors, 1 pool-API warning. Committed in `js/scanner-data.js` + `data/scanner-snapshot.json`.
- Critic pass fixed the important findings: token identity band tightened to 0.8x-1.25x (the HBAR and KAS 0.25x/0.50x wrong-mint rows are gone), the per-token pool cap now ranks by vol/TVL after a DexScreener floor pre-filter (PUMP Raydium 1.80x now included), and the 3x liquidation hint uses per-token HL MMR `0.5 / maxLeverage` with the exact `(1 + 1/lev) / (1 + MMR) - 1` formula. The regenerated snapshot is 33 rows across 20 tokens, 0 errors, 0 warnings; the 29/16 line above is the pre-fix run.
- Liquidity basis is total TVL, labelled on every row: free APIs do not expose in-range liquidity in USD. `services/scanner/test/measure-active-liquidity.js` reproduces the 1.43x/9.35x/3.25x naive-conversion check. Fee APR is pool-wide and before IL. No concentrated share or LVR is modelled in the scanner.
- Refresh: `node services/scanner/scan.js`. Offline gate: `node services/scanner/test/scanner.test.js`. Page model: `node tests/scanner-model.test.js`.
- Screenshot: `shots/scanner.png` (untracked, do not commit; `shots/` is ignored).

Branch: `robot781/pnl-split` (main checkout, not pushed). 2026-12-14.

## 2026-12-14 `robot781/pnl-split`
- Overview hero and "PnL since open" now split Realised / Unrealised / Net; `js/paper.js` snapshot exposes `realisedPnlUsd`, `unrealisedPnlUsd`, `collectedFeesUsd`, `uncollectedFeesUsd`, `currentIlUsd`; reconciliation test added (realised + unrealised === net within 0.01). No push.

## Previous (2026-12-14 `robot781/ui-redesign`)
- Overview: hero tiles, one range/liquidation axis with occupancy fill, reconciling PnL bars and an equity spark. Removed the strategy table, source badges and prose.

## Tests (green on this branch)
`node tests/{model,paper,pages,data,presets,chart,render,layout,range}.test.js`
`node services/paper-engine/test/{engine,state,feed,cli,replay}.test.js`
Screenshot: `shots/pnl-split.png` (untracked, do not commit; `shots/` is untracked).

## Gotchas
- Live records are gitignored: `data/paper-engine-state.json`, `data/paper-events.jsonl`, the lock and SQLite. `js/live-data.js`, `data/paper-position.json` and `js/paper-state.js` regenerate every run, so expect dirty files.
- The paper engine accrues fees but never collects/claims them: `collectedFeesUsd` is 0 and all accrued fees stay unrealised.
- Windows task `YieldDeskPaperEngine` runs the engine every 10 min; not created by this branch.
- The desk is anchored to the paper entry: dragging cannot cross it.

## Reference (restored after pnl-split trimmed it)
- Recreate the engine schedule: `schtasks /Create /SC MINUTE /MO 10 /TN "YieldDeskPaperEngine" /TR "cmd /c cd /d C:\Users\Jakub\Desktop\Bordel\defi-yield-dashboard && node services\paper-engine\run.js" /F`
- Extra suites: `node services/market-data/test/snapshot.test.js`, `node services/yield-history/test/{stats,series,output}.test.js`, `python -m unittest scripts/test_collect_pool_snapshots.py`.
