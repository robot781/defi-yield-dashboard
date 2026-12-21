# paper-engine

The live paper book for three hedged LPs: FARTCOIN/SOL, TRUMP/USDC and
USELESS/SOL on Orca Whirlpools, each hedged with a Hyperliquid short of the
same token equal to 100% of pool value. One command reads the current market,
applies the same rules to every coin, and writes each coin state plus the
portfolio dashboard state. No wallet, no order, no key.

## Rules, copied from POOL/backtest_strategy.py

- Orca Whirlpool CLMM per coin, range `[p * (1 - 0.02), p * (1 + 0.08)]`
  around the live ratio `p = base price / quote price` (SOL or USDC quote).
- Ratio **above** the range: wait. No fees, no re-centre, no action.
- Ratio **below** the range for **3 consecutive hours**: re-centre at the
  current ratio, pay the swap cost and the short-resize taker cost.
- Hyperliquid short of each base token equal to 100% of pool value, notional
  resized to the pool value at every re-centre.
- Cross margin: all Hyperliquid cash backs the short. The engine stores
  `position.marginUsd = poolUsd / leverage` plus any `reserveUsd`, counts both
  toward equity for liquidation and top-ups, and draws reserve cash first
  before injecting outside money. The dashboard export folds reserve into
  `marginUsd` and writes `reserveUsd: 0`, so leverage shown is short / all HL
  cash (default 2/3 pool at 2x). Replay keeps the old isolated-margin behavior
  with `reserveAsMargin: false` for POOL parity.
- Maintenance margin is per coin: Hyperliquid's `0.5 / maxLeverage`. The run
  reads max leverage from the market-data snapshot (`market.hl*MaxLeverage`)
  and falls back to the per-coin constant in `config.json` (checked 2026-12-15:
  FARTCOIN 10x, TRUMP 10x, USELESS 3x), giving 5% for FART/TRUMP and 16.7%
  for USELESS.
- Shared rules in `config.params`. Each coin in `config.coins` supplies its
  pool URL, mints, quote token and `capitalUsd: 5000`; `poolUsd` is 2/3 of
  capital ($3,333.33) to keep the original 10,000 / 15,000 ratio. Fees are
  **not** compounded.
- First run opens at the current live ratio. It never opens on the old mock
  range.

## Commands

```bash
# one tick (the scheduled command)
node services/paper-engine/run.js

# one tick without refreshing the market snapshot first
node services/paper-engine/run.js --no-refresh

# print what would happen, write nothing
node services/paper-engine/run.js --dry-run

# replay 30 days of POOL hourly data through the same engine
POOL_DATA_DIR=C:/Users/Jakub/Desktop/Bordel/POOL/data \
  node services/paper-engine/run.js --replay --start 0 --count 721 --fee-apr 0.30
```

To restart a coin, delete its state file (`data/paper-engine-state.json` for
FART/SOL, `data/paper-engine-state-<coin>.json` for the others) and run the
command again. Keep or archive its event log first: it is append-only.

Migration from the single-coin book: the existing FART state file is kept in
place, so position, accruals, events and daily history survive. If the
configured capital, pool size or leverage differs from the open state (FART
moves from $15,000 to $5,000), the run records `pendingResize` and a
`resize_scheduled` event, leaves the open position untouched, and applies the
new size at the next re-centre: the old book closes, the excess capital is
withdrawn so equity and capital fall by the same amount (net PnL unchanged)
and history stays intact. Maintenance margin is not a size change: the run
writes the per-coin `mm` and `maxLeverage` into the open state immediately
(`risk_params_updated` event) so the engine top-up check and the dashboard
liquidation/cover numbers use FART 5%, TRUMP 5% and USELESS 16.7% from the
first tick, not after the next re-centre. TRUMP and USELESS open on the first
run with $5,000 capital each.

`run.js` is idempotent. A run inside one quarter of the tick interval is a
no-op, and a lock file stops two overlapping scheduled runs from double-counting
a tick. Below-range time is measured from sample timestamps, not tick counts, so
late or jittery scheduled ticks (GitHub Actions cron is often 5-20 minutes late)
still re-centre at 3 hours of wall-clock time. An outage longer than 60 minutes
(machine asleep, network down, missed schedule) is a gap: it earns no invented
fees, below-range time is capped at one tick for that observation, and the event
log gets a `gap` row.

## Schedule (GitHub Actions)

`.github/workflows/paper-engine.yml` runs every 10 minutes (`*/10 * * * *`) and
on manual `workflow_dispatch`, from the repo root on `master`:

```
node services/paper-engine/run.js
```

The workflow needs no npm install (Node built-ins only), has `contents: write`,
and uses one non-cancelling concurrency group so two ticks never overlap. When a
run changes any tracked output it commits only those files as
`github-actions[bot]` with message `data: paper tick <UTC time>` and pushes to
`master` with a `pull --rebase` retry loop (3 attempts). Everything it needs
between ticks is committed: the three coin state files, the three event logs,
`data/paper-position.json`, `js/live-data.js` and `js/paper-state.js`.
`data/paper-engine.lock` and `data/market-snapshot.json` stay gitignored.

The old Windows Task Scheduler task (`YieldDeskPaperEngine`) must be disabled
before relying on Actions, or the two will race on `master`.

If running on a Windows machine manually, run every 10 minutes from the repo
root:

```
schtasks /Create /SC MINUTE /MO 10 /TN "YieldDeskPaperEngine" ^
  /TR "cmd /c cd /d C:\path\to\defi-yield-dashboard && node services\paper-engine\run.js" /F
```

## Files

| File | Role |
|---|---|
| `data/paper-engine-state.json` | FARTCOIN/SOL canonical state, committed |
| `data/paper-events.jsonl` | FARTCOIN/SOL append-only event log |
| `data/paper-engine-state-trump-usdc.json` | TRUMP/USDC state, committed |
| `data/paper-events-trump-usdc.jsonl` | TRUMP/USDC event log |
| `data/paper-engine-state-useless-sol.json` | USELESS/SOL state, committed |
| `data/paper-events-useless-sol.jsonl` | USELESS/SOL event log |
| `data/paper-position.json` | dashboard contract: FART top level plus `portfolio.coins` for all three |
| `js/paper-state.js` | generated file:// mirror of the dashboard state |
| `js/live-data.js` | market snapshot written by `services/market-data` |

The engine keeps the dashboard state in the existing paper schema. `config`
describes the **current** position (entry, range, short notional, margin), and
`accruals` carry `feesEarnedUsd`, `ilUsd`, `hedgePnlUsd`, `recentreCostUsd`,
`realisedPnlUsd`, `injectedUsd`. The pages mark it with the same `js/paper.js`
math they already used.

## Added margin and book restarts

**Top-ups.** When the short's equity at the worst price of an interval falls
below maintenance, the engine tops the margin up so the paper short survives,
as a real trader would. It uses the book's own cash reserve first
(`accruals.reserveToMarginUsd`, not new money) and only then adds fresh money
(`accruals.injectedUsd`, shown as **added margin** in the UI). Every top-up is
kept on the state (`state.topups`, newest 500) and exported to the dashboard as
`topups[]`. Daily history carries `moneyInUsd` so charts can plot
`equity - money in` instead of raw equity, which jumps when money goes in.

`money in = capital + added margin` and `equity = money in + net`. The
dashboard shows money in next to every equity figure and measures Net % against
it. States written before the top-up list existed are backfilled once from the
event log (`src/reset.js` `backfillTopups`).

**Restarting one book.** Give the coin a higher `run` in `config.json` (states
without a `run` count as run 1) and optionally a `resetReason` for the tick log.
The next tick drops the old run and opens a fresh book at the configured capital
and current marks, with a new event log that starts with a normal `open` event.
Nothing of the old run is kept in `data/` or shown on the dashboard: the book
looks like any book opened that day. The old state and events stay in git
history (the tick commits). The new state keeps only its `run` number, so the
reset fires exactly once; the number is not exported to the dashboard.

The reset is config-driven so the change that asks for it never edits the live
state files the 10-minute tick rewrites: no merge conflict, and it fires once.
`--dry-run` prints the reset (with the old run's final net) and writes nothing.

## Fee accrual

The live source is Orca's cumulative `feeGrowthGlobalA/B`, read from the free
pool endpoint. Fees while in range:

```
feesToken = L_raw * ΔfeeGrowthGlobal / 2^64
L_raw = L_model * sqrt(10^decA * 10^decB)
```

The raw-liquidity conversion is checked against both token legs in
`test/feed.test.js`. If the fee-growth counters are unavailable, the engine
falls back to the pool's 24h fee yield times our verified share of active
liquidity. If neither is available, it accrues nothing and records the reason.
Fees are never invented across a gap or across an interval that left the range.

## Real Hyperliquid funding

Each short leg accrues the hourly funding Hyperliquid actually settled, from
the public info API (`POST https://api.hyperliquid.xyz/info`, no key):

```
funding_received_usd = short_qty (base units) x HL mark at that hour x hourly rate
```

Hyperliquid's rate is positive when longs pay shorts, so a **short receives a
positive rate and pays a negative one**. `test/funding.test.js` pins both
signs with exact numbers. The rate comes from `fundingHistory`; the mark at
each settled hour is the open of that hour's 1h `candleSnapshot` candle. The
live rate shown in state metadata is the current `metaAndAssetCtxs` funding
and `predictedFundings` HlPerp rate, but only settled hourly history is
accrued. Funding is added to `accruals.fundingReceivedUsd` and
`position.marginUsd` (same accounting as a real HL account balance), so
equity and the PnL breakdown stay reconciled.

- Backfill: on the first tick after this ships, each coin state replays every
  hourly settlement from `state.openedAt` (and assigns each hour to the short
  leg open at that hour across re-centres). A stored `appliedThroughTs` cursor
  plus the fetched-history cache (`data/hyperliquid-funding-cache.json`,
  gitignored) mean a restart fetches only hours not yet applied. The cache is
  local; on a fresh GitHub runner the state cursor still bounds the fetch to
  the hours since the last tick.
- Rate limits: requests are sequential, paced (`pacingMs`), retried with
  backoff on 429/5xx, and `fundingHistory` is paginated at HL's 500-row limit.
- No HL perp for a coin: `metaAndAssetCtxs` has no market for it, so funding
  stays 0, `state.funding.available = false`, reason `"no HL perp"`, and the
  PnL breakdown/card show "no HL perp" instead of a fake number.
- Failure: a fetch or parse error leaves the cursor where it was and records
  `funding.lastError`; nothing is invented and the next tick retries.
- The legacy `config.params.fundingApr` override is removed. The strategy
  page's forward projection still takes a funding APR input for what-if math;
  it is separate from the realised ledger.

## Replay parity

`test/replay.test.js` runs the engine on slices of POOL's hourly FART and SOL
candles and compares it with the real `POOL/backtest_strategy.py`:
re-centre count exact, fees, costs, PnL and injected collateral within 1e-6.
Three slices are pinned: a normal 30-day window (6 re-centres, no top-up), a
30-day window with margin top-ups, and the full 8,784-hour history (8
re-centres). An independent scan of all 336 daily-start 30-day windows also
found zero mismatches.

The backtest's below counter is not reset by an above-range hour. The engine
uses the stricter consecutive rule. No slice in the data has a
below-above-below sequence inside three hours, so the counts agree; this is
called out because a future dataset could expose the difference.

## Known limits

- Live top-ups use the mark at each tick. The replay uses the hourly high,
  exactly like the backtest. A wick that reverts inside one 5-10 minute tick is
  not seen live, so live `injectedUsd` can be lower than the hourly backtest.
- A failed market-data refresh can leave marks up to 15 minutes old. The engine
  still applies the rule but writes `marks.status = "stale"`, and the dashboard
  badge and the engine outputs go stale after three missed ticks. It never
  relabels an old mark as live.
- The forward net-APR projection on the strategy page still uses the study fee
  and IL calibration. The live paper panel uses the engine's real accruals; the
  two are labelled separately.

## Tests

```bash
node services/paper-engine/test/engine.test.js   # rules, sizing, IL, top-ups
node services/paper-engine/test/state.test.js    # engine -> dashboard identity
node services/paper-engine/test/feed.test.js     # Orca parse, fee math, freshness
node services/paper-engine/test/cli.test.js      # one-command multi-coin entry, offline
node services/paper-engine/test/migration.test.js # old FART state migration and resize, offline
node services/paper-engine/test/funding.test.js  # HL funding signs, legs, cache, pagination, mock-server CLI
node services/paper-engine/test/replay.test.js   # parity with the Python backtest
node services/paper-engine/test/reset.test.js    # top-up list, money-in identity, backfill, one-book restart via run.js
node services/paper-engine/test/eval-live.js     # live lane, network required
node services/paper-engine/test/eval-funding.js  # live funding lane: perp exists, rates sane, total vs mean x notional x hours
```

The gate suites are offline. The replay suite needs `POOL_DATA_DIR` (or a
sibling `../POOL/data`) and Python; it skips cleanly when POOL is absent.
