# STATUS

Branch: `robot781/multi-coin` (worktree, not pushed). 2026-12-14.

## 2026-12-14 `robot781/multi-coin` - three-coin paper strategy
- Config: shared `params` (2/3 pool share, 3x, -2/+8, 3h recentre, swap/taker) plus `coins`: FARTCOIN/SOL, TRUMP/USDC, USELESS/SOL with Orca pool URLs, mints, quote token, capitalUsd 5000 each (poolUsd 3333.33).
- Engine runs all coins per tick. Per-coin state/events: FART keeps `data/paper-engine-state.json` and `data/paper-events.jsonl`; TRUMP/USELESS use `data/paper-engine-state-{trump-usdc,useless-sol}.json` and `data/paper-events-{trump-usdc,useless-sol}.jsonl`.
- FART migration: state stays in place, history survives. `pendingResize` + `resize_scheduled` event set on first run; open position keeps 15k/10k size until the next re-centre, then resizes to 5k capital (pool 3333.33), withdraws the capital difference (net PnL unchanged) and logs a resized re-centre.
- TRUMP and USELESS open fresh on the first engine run after merge. A missing coin's marks skip only that coin and keep its last paper state.
- Market-data snapshot fetches pool prices, HL marks and current/7d funding for all three coins (31 fields); schema, contract and UI manifest updated.
- Dashboard: `js/portfolio.js` + rewritten `js/overview.js` show portfolio totals (equity, realised, unrealised, net, yield, projected net APR) plus one compact card per coin with range desk, PnL stack and split. `data.js` manifest has the 12 new fields; range desk labels follow coin base/quote.
- Migration proof (copy of live state in temp dir, live snapshot): FART equity 14634.6151 and net -365.3849 before and after, history 2026-12-12..14 intact, resize scheduled; TRUMP opened 5000, USELESS opened 5000; portfolio net -365.38, 0 errors.
- Tests green: engine 17, state 10, feed 8, cli 5, replay 4, migration 5, market-data 15, portfolio 6, portfolio-render 1, plus model/paper/pages/data/presets/chart/render/layout/range/scanner-model, yield-history {stats,series,output}, scanner 28, python scripts/test_collect_pool_snapshots.py.
- Screenshot: `shots/multi.png` (untracked, do not commit).
- Left: none. Owner merges, then the Windows task `YieldDeskPaperEngine` picks up the new code and migrates on its next run.

## Gotchas
- Do not commit live files: `js/live-data.js`, `js/paper-state.js`, `data/paper-position.json`.
- `data/scanner-snapshot.json` and `js/scanner-data.js` stay committed and in sync.
- Portfolio paper state keeps the legacy FART single-state shape at top level for strategy/data pages; all coins live in `portfolio.coins`.
- On FART resize the daily equity history drops by the withdrawn capital (10000) because equity and capital fall together; net PnL is unchanged.
