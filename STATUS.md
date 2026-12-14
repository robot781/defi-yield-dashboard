# STATUS

Branch: `robot781/scanner` (worktree, not pushed). 2026-12-14.

## 2026-12-14 `robot781/scanner` — meme-only dying definition
- `dying` now needs: meme token (CoinGecko `/coins/{id}` categories containing `Meme`, or config overrides in both directions `meme.memeOverrides`=["FARTCOIN","TRUMP"] and `meme.notMemeOverrides`=[BTC, ETH, SOL, PUMP, MET, JUP, PYTH, NEAR, RENDER, MORPHO, STRK, LIT, 2Z, CC, ME, SKR, HYPE, stables]); ATH at least 180d old and >=75% below ATH; 90d change <= -30%; 7d change > -40%.
- Non-memes are excluded with reason `not a meme`; a CoinGecko failure marks the token unknown and excludes it with a warning. The pinned FARTCOIN reference is kept even on a CoinGecko failure.
- Snapshot `tokens` caches classification source, categories, ATH and ATH date per token; rows carry `meme`, `ath`, `screen` blocks. Scanner page has ATH date, % below ATH and 90d columns plus a Memes only chip.
- Live snapshot 2026-12-14T10:33Z: 235 HL perps, 56 delisted, 145 eligible, 22 tokens classified, 17 `not a meme`, 5 meme tokens, 8 rows, 0 errors, 0 warnings. All 8 rows pass the dying screen. Regenerated with `node services/scanner/scan.js`.
- Tests green: `node services/scanner/test/scanner.test.js` (28), `node tests/scanner-model.test.js` (14), `node services/scanner/test/eval-live.js` (live, passed).
- Other suites green: `node tests/{model,paper,pages,data,presets,chart,render,layout,range}.test.js`, `node services/paper-engine/test/{engine,state,feed,cli,replay}.test.js`, `node services/market-data/test/snapshot.test.js`, `node services/yield-history/test/{stats,series,output}.test.js`, `python -m unittest scripts/test_collect_pool_snapshots.py`.
- Screenshot: `shots/scanner.png` (untracked, do not commit).
- Left: none for this task. Tunable decisions: `trend.dying90d` -30% and `memeOverrides` (only FARTCOIN and TRUMP; CoinGecko classifies USELESS/SPX/PENGU by category).

## Gotchas
- CoinGecko free API rate limits: classification is lazy (only tokens with a pool that survives floors/wash), throttled at `throttle.coingeckoMs` 4000ms, retried after 20s/40s on 429, cached 24h in `services/scanner/.cache/` (gitignored).
- Live records are gitignored and regenerate on test runs: `js/live-data.js`, `js/paper-state.js`, `data/paper-position.json`; do not commit them. `data/scanner-snapshot.json` and `js/scanner-data.js` ARE committed and must stay in sync.
- Windows task `YieldDeskPaperEngine` runs the paper engine every 10 min; not created by this branch.
- Desk is anchored to the paper entry: dragging cannot cross it.

## Reference
- Recreate engine schedule: `schtasks /Create /SC MINUTE /MO 10 /TN "YieldDeskPaperEngine" /TR "cmd /c cd /d C:\Users\Jakub\Desktop\Bordel\defi-yield-dashboard && node services\paper-engine\run.js" /F`
- Refresh scanner: `node services/scanner/scan.js`; offline gate: `node services/scanner/test/scanner.test.js`.
