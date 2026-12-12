# STATUS

Branch: `robot781/live-strategy` (worktree `.../live-strategy`, based on
`robot781/yield-waves`). 2026-12-12. No push.
## This task
- `services/paper-engine/`: one-command live paper engine for Jakub's FART/SOL LP.
  Opens at the live ratio, waits above range, re-centres after 3 consecutive hours
  below, resizes the 3x short to the pool, fees not compounded.
- Fees from Orca fee growth while in range; fallback is our share of the pool 24h
  fee yield. Gaps invent no fees and cap below-range time.
- First run 2026-12-12 09:28 UTC: ratio 0.0009474, range 0.00092845..0.00102319;
  next tick fees $0.61, IL -$0.21, hedge +$23.74.
- Overview + strategy show in/out, below hours vs 3h, fees/IL/hedge/net, top-ups
  and the re-centre log. Mock position retired. Preset "Jakub's original" is default.
- Replay parity vs `POOL/backtest_strategy.py`: 2 slices, re-centres exact,
  fees/costs/PnL/injected within 1e-6. `mm` = 1/(2*3) = 16.7% (backtest).
## Tests (green)
`node tests/{model,paper,pages,data,presets,chart,render,layout}.test.js`
`node services/market-data/test/snapshot.test.js`
`node services/yield-history/test/{stats,series,output}.test.js`
`node services/paper-engine/test/{engine,state,feed,cli,replay}.test.js`
`python -m unittest scripts/test_collect_pool_snapshots.py`
195 offline, 39 browser.
## Schedule (Windows, every 10 min; not created by this branch)
schtasks /Create /SC MINUTE /MO 10 /TN "YieldDeskPaperEngine" /TR "cmd /c cd /d C:\Users\Jakub\Desktop\Bordel\defi-yield-dashboard && node services\paper-engine\run.js" /F

## Gotchas
- `data/paper-engine-state.json`, `data/paper-events.jsonl`, the lock and SQLite are
  gitignored. `js/live-data.js`, `data/paper-position.json` and `js/paper-state.js`
  are regenerated each run, so expect dirty files.
