# STATUS

Branch: `robot781/injected-margin-visible` (2026-12-21), off `origin/master` 89b86b1. Committed, not pushed, not merged.
Report: `reports/injected-margin-2026-12-21/README.md` (what changed, how the reset fires, screenshots).

## On this branch
- Added margin visible everywhere: money in = capital + added margin next to every equity; Net % vs money in;
  card "Book history" lists the open, re-centres and top-ups (amount, reserve vs new money, reason).
- `services/paper-engine/src/reset.js`: a coin `run` bump in config.json drops the old run and opens a fresh book
  next tick. Nothing archived in data/ (old run stays in git history), new log starts with a plain `open` event,
  state keeps only `run` (not exported to the UI). `useless-sol` is set to run 2: fires once on the first Action tick
  after merge. Jakub's call: the old USELESS run must not appear anywhere on the dashboard.
- `.gitignore` and the workflow are identical to master (archive re-include was reverted).
- `scripts/screenshot.js`: full page + totals + one card at any widths, overflow/clipping check, and
  `--forbid <regex>` to fail on leftover wording in the rendered text.

## Left / decisions
- Merge + push need Jakub's go. Report folder trimmed: no run-1 numbers or before-reset shots.

## Local master (shared checkout) vs origin
- Local master holds 25 unpushed commits (wallet-connect, executor, research, merge record) and is ~112 tick
  commits behind origin. Plan: `git pull --no-rebase`, re-run the suite, `git push` (needs Jakub's go).
- Merging this branch into local master: `css/terminal.css`, `js/overview.js`, `js/strategy.js` conflict (CRLF
  rewrite on wallet-connect). With `-X ignore-space-at-eol` only `css/terminal.css` conflicts: keep both. STATUS.md: keep this.

## Tests
- No root npm test. Suite = `node` on every tracked `*.test.js`/`*.test.mjs` + pytest `test_*.py`, with
  `POOL_DATA_DIR=C:/Users/Jakub/Desktop/Bordel/POOL/data`. 29/29 + 5/5 green on this branch.

## Gotchas
- Never hand-edit or commit live files (`data/paper-*.json*`, `js/live-data.js`, `js/paper-state.js`): the Action rewrites them.
- Running `run.js` locally ticks the real state files; revert with `git checkout -- data/ js/live-data.js js/paper-state.js`.
- Engine files are LF; Windows Python `open().write` turns them CRLF. Write with `newline=''` or strip `\r`.
- Position-tracker WIP worktree `2d64845d` is uncommitted, never touch.
