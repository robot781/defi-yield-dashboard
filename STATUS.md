# STATUS

Branch: `master` (commit not pushed; project rule). 2026-12-15.

## Paper engine now runs on GitHub Actions
- `.github/workflows/paper-engine.yml`: cron `*/10 * * * *` + `workflow_dispatch`, `contents: write`, concurrency group `paper-engine` (`cancel-in-progress: false`), Node 20, no npm install (built-ins only), runs `node services/paper-engine/run.js`, then commits only engine outputs as `github-actions[bot]` with `data: paper tick <UTC>` and pushes to `master` with a `pull --rebase` retry loop (3 attempts).
- Committed live paper book: `data/paper-engine-state.json`, `data/paper-engine-state-trump-usdc.json`, `data/paper-engine-state-useless-sol.json`, `data/paper-events.jsonl`, `data/paper-events-trump-usdc.jsonl`, `data/paper-events-useless-sol.jsonl`, plus tracked `data/paper-position.json`, `js/live-data.js`, `js/paper-state.js`. `.gitignore` now un-ignores the state/events globs; `paper-engine.lock` and `market-snapshot.json` stay ignored.
- Engine timing fix (`services/paper-engine/src/engine.js`): below-range time accrues real wall-clock elapsed time between sample timestamps for intervals up to 60 min, so late GitHub cron ticks (5-20 min) still re-centre at 3h. Intervals over `max(2 ticks, 60 min)` are outages/gaps and still cap below-range time at one tick and drop fees. Two new engine tests cover irregular ticks and late-tick fee accrual.
- Tests: paper-engine engine 19, state 10, feed 8, cli 5, replay 4, migration 5, market-data 15 all pass. Root tests pass except pre-existing `tests/layout.test.js` check 21 (live-file overview assertion, documented before).
- Restart: disable Windows task `YieldDeskPaperEngine` (`schtasks /Change /TN "YieldDeskPaperEngine" /DISABLE`) or it will race Actions on `master`.

## Gotchas
- Do not push per project rules; workflow only runs once the repo is on GitHub with Actions enabled.
- `data/paper-engine.lock` is transient and ignored; never commit it.
- Headless Chrome on Windows enforces ~500px min width with `--window-size=390`; use CDP for true 390px screenshots.
- `.claude/` is untracked local tool state; leave it out of commits.
