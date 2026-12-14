# STATUS

Branch: `robot781/orca-ui` (worktree `.../orca-ui`, stacked on
`robot781/live-strategy`). 2026-12-12. No push.

## 2026-12-14 `robot781/ui-redesign`
- Overview: hero tiles, one range/liquidation axis with occupancy fill, reconciling PnL bars and an equity spark. Removed the strategy table, source badges and prose. No push.

## This task
- Orca-style range desk on the overview and the strategy lab: selected band,
  current-price line, entry, 3h re-centre flag, HL liquidation level and past
  re-centres on one price axis.
- Lab desk: draggable low/high handles, min/max price inputs with +/- steps,
  preset chips (Jakub -2/+8, ±2, ±5, ±10, -10/+20), quote toggle FART/SOL vs
  SOL/FART. Edits flow into the existing range sliders; Apply is still needed.
- Position strip: in/out badge, deposit split bar, uncollected fees, estimated
  net APR, hedge cover and liquidation distance. Overview card is read-only.
- No tick histogram: needs on-chain tick arrays and the position NFT; the panel
  says so rather than inventing depth. Plain HTML/CSS bars, no chart library,
  no polling, no new fetch. `js/range.js` is pure and tested.
## Tests (green)
`node tests/{model,paper,pages,data,presets,chart,render,layout,range}.test.js`
`node services/market-data/test/snapshot.test.js` + `node services/yield-history/test/{stats,series,output}.test.js`
`node services/paper-engine/test/{engine,state,feed,cli,replay}.test.js`
`python -m unittest scripts/test_collect_pool_snapshots.py`
209 offline, 41 browser; replay parity skips without POOL/data. Range math and
Chrome drag/preset/step covered.
## Schedule (Windows, every 10 min; not created by this branch)
schtasks /Create /SC MINUTE /MO 10 /TN "YieldDeskPaperEngine" /TR "cmd /c cd /d C:\Users\Jakub\Desktop\Bordel\defi-yield-dashboard && node services\paper-engine\run.js" /F
## Gotchas
- Live records are gitignored: `data/paper-engine-state.json`, `data/paper-events.jsonl`,
  the lock and SQLite. `js/live-data.js`, `data/paper-position.json` and
  `js/paper-state.js` regenerate each run, so expect dirty files.
- The desk is anchored to the paper entry: dragging cannot cross it, matching the lab's controls.
