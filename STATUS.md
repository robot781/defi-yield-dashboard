# STATUS

Repo: defi-yield-dashboard. Worktree:
`C:\Users\Jakub\.claude-worktrees\defi-yield-dashboard-1662362128\real-prices`
Branch: `robot781/real-prices`. No push.

## Done (live market-data port)

- `services/market-data/` ported from the old live-market-data worktree:
  DexScreener pool fields, Hyperliquid marks, current and 7-day funding, 30-day
  hourly candles, and the Orca fee tier. No key, no wallet.
- `contracts/market-snapshot.schema.json` and `contracts/README.md`.
- `js/provenance.js` is the status contract: live, stale, input, mock, mixed.
- `js/live-data.js` is the generated snapshot slot, committed as an honest
  placeholder with no values.
- `js/data.js` resolves the snapshot against `data/paper-position.json` and
  `js/mock-data.js`. It rejects a live value without a source or timestamp,
  turns old values stale, carries a failed source forward, and records one field
  record per displayed input.
- `data.html` and `js/data-page.js`: full field ledger, source health, errors,
  warnings, legend and refresh commands.
- Overview: market inputs strip with provenance badges, live mark source and
  timestamp on the paper position, dynamic PAPER / LIVE MARKS or MOCK PRICE
  label, and a data status link.
- Strategy lab: market marks strip, live 7d funding control ("follow live
  funding"), live portfolio funding in the projection, vol-implied LVR shown
  beside the study calibration, provenance badges on net APR and liquidation
  distance, live mark source on the applied paper panel.
- Separate pool and Hyperliquid marks in the model and paper engine. The LP
  uses the pool price; the short PnL and liquidation distance use the HL mark.
  `entryHlFartUsd` is stored when a paper position is applied.
- The shared shell gets a Data tab, dynamic status badge and footer counts. The
  browser makes no network call.
- Offline service gate with fixtures, plus a live eval.
- Tests added or updated: `tests/data.test.js`, model LVR and split-mark tests,
  paper split-mark and live-funding tests, page order and provenance checks,
  render/layout data page and deterministic mock mode.
- README, ROADMAP and this file updated.

## Snapshot state

`js/live-data.js` is the committed placeholder: `fields: {}` and one error that
says no snapshot has been generated. All market figures therefore show as mock
until the refresh runs. This is deliberate. No fake live values were written.

## Execution is blocked in this session

The harness rejected every Bash, WebFetch, WebSearch and Agent call with
"Auto mode is unavailable". The code is complete and reviewed by reading, but it
was not executed and the live snapshot was not fetched. Do not read the tests as
verified until they run.

First commands, in order:

```bash
node tests/model.test.js
node tests/paper.test.js
node tests/presets.test.js
node tests/chart.test.js
node tests/data.test.js
node tests/pages.test.js
node services/market-data/test/snapshot.test.js
node services/market-data/snapshot.js --fixture services/market-data/test/fixtures --dry-run
```

Then, with network access:

```bash
node services/market-data/snapshot.js
node services/market-data/test/eval-live.js
node tests/render.test.js
node tests/layout.test.js
```

The fixture dry run and offline gate use compact fixtures written for this port
(48 hourly candles per coin). The live eval prints every fetched value and fails
on a missing field, a stale value, a non-Orca venue or a source error.

## What is live, what is not

Live-capable: pool venue, pair and account, FART and SOL pool prices, pool TVL,
24h volume and 24h change, pool fee tier and pool-wide fee yield, Hyperliquid
FART and SOL marks, current and 7-day funding, 30-day volatility.

Input: pool deposit, entry prices, range, short notional, margin, reserve,
capital, maintenance margin, study window, observed move, tail probabilities,
fee and IL calibrations, re-centre and hedge assumptions.

Mock: paper accruals, the equity history, the re-centre log, every tail
probability and the scanner rows.

Not wired: our liquidity share by tick range (needs the position NFT) and the
vol-implied LVR in the waterfall (Jakub's decision).

## Next

1. Run the gate suites and fix anything they catch.
2. Run the snapshot and the live eval. Compare the parsed Orca fee tier with the
   pool page before trusting `market.poolFeePerDay`.
3. Decide whether the waterfall switches from the study IL calibration to the
   vol-implied LVR.
4. Phase 1 remainder: position read, append-only paper ledger, alerts, backtest
   identity.

## Gotchas

- Script order is load-bearing: provenance, live-data, model, mock-data, paper,
  paper-state, data, ui, then the page renderer. `data.js` needs `YDPaper`.
- `?mock=1` ignores the snapshot. The render and layout tests use it so a
  generated live snapshot cannot make them flaky.
- `js/data.js` derives `market.ratio` from the two pool prices. Do not add a
  live ratio field to the snapshot and expect it to win.
- A live field without `source` and `fetchedAt` is rejected on purpose.
- Live funding replaces `config.fundingApr` only while `config.liveFunding` is
  not false. The funding slider is disabled while follow-live is on.
- The short uses `marks.hlFartUsd` and `config.entryHlFartUsd`. Both fall back to
  the pool marks, so older paper state still prices exactly as before.
- Derived data and the ledger are rebuilt on every load. `openFromConfig`
  strips `dataStatus` and `dataFields` before writing to local storage.
- `js/paper-state.js` must be regenerated after editing
  `data/paper-position.json`, or `tests/paper.test.js` fails.
- The preset name `__paper` is reserved for the current paper config.
- No page loads the old `charts.js` or `styles.css`.
