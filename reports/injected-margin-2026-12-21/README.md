# Added margin made visible + USELESS book restart (2026-12-21)

Branch `robot781/injected-margin-visible`, based on `origin/master` at 89b86b1 (tick 04:00Z). Not pushed, not merged.

## What changed
- **Money in next to equity, everywhere.** Overview totals tile, every coin card, the strategy paper panel:
  `Money in = start capital + added margin`, `Net = equity - money in`, Net % measured against money in.
  Amber when added margin is above $0; a badge `ADDED MARGIN $1,503` on the card header.
- **Top-ups on the book history.** Each card has a "Book history" list: open, re-centres, margin top-ups (time,
  amount, how much was new money vs the book's own reserve, reason). Newest 12 shown, the rest are in the log.
- **Reserve vs fresh money.** The engine already drew the reserve first; it now also totals it
  (`reserveToMarginUsd`) and keeps every top-up on the state. The UI shows both numbers separately.
- **Sparkline** plots net PnL vs money in, so a top-up or a restart is not drawn as a jump.
- **One-book restart, config driven.** `services/paper-engine/config.json` sets `useless-sol` to `"run": 2`.
  Jakub's decision (2026-12-21): the old USELESS run disappears from the dashboard like it never happened.

## How the reset fires on merge
The VPS timer triggers the `paper-engine` GitHub Action every 10 min; the Action checks out `master` and runs
`node services/paper-engine/run.js`. On the first tick with this code, the USELESS state (no `run` = run 1) is below
config run 2, so the engine:
1. prints the old run's final numbers to the Action log (net, added margin, reason) and drops it,
2. opens a fresh $5,000 USELESS book at current marks; the new event log starts with a normal `open` event,
3. keeps only `run: 2` on the engine state so the reset never fires again. The number is not exported to the UI.

Nothing of the old run is written to `data/` (no archive folder, `.gitignore` and the workflow are unchanged
from master). Its state and events remain in git history: the last tick commit before the reset.
On the dashboard the book is a normal book opened 2026-12-21: no run badge, no archived line, no "All runs net",
book history starts at "Opened". FART and TRUMP tick as normal. The branch touches no live data file, so merging
cannot conflict with tick commits.

Local proof (real tick against public market data, 04:29Z, then reverted): log line
the USELESS reset line, then portfolio after the reset: money in $15,000, equity $14,749, net -$251; no `data/archive` created.

## Screenshots (looked at; layout check found no overflow or clipped text at 1440 and 390)
- `2-after-reset-*`: after the reset tick (retaken 04:29Z after the "like it never happened" change). `index` = whole overview page, `hero` = totals row, `card-useless-sol` = USELESS card.
- Re-shoot with `node scripts/screenshot.js --out <dir> --prefix <name>`. Add
  `--forbid "archiv|\brun ?[12]\b|all runs|restart, run|1,794"` to fail on leftover wording in the rendered text
  (all `<details>` opened, title/aria-label included). Ran on index, strategy, data and scanner at 1440 and 390:
  no hits. (scanner 390 reports its wide table, which scrolls inside its own box; page width is fine, not this branch.)

## Tests run
29/29 node test files (incl. `tests/added-margin.test.js` 10 checks: a restarted book renders with no run number,
no archive/restart wording and no old net even if a stale export still carries them; and
`services/paper-engine/test/reset.test.js` 8 checks: the reset writes no archive anywhere, the new state and log hold
nothing of the old run, it fires once, FART/TRUMP untouched, config/.gitignore/workflow carry no archive), pytest 5/5,
with `POOL_DATA_DIR`.
