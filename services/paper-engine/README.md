# paper-engine

The live paper book for three hedged LPs: FARTCOIN/SOL, TRUMP/USDC and
USELESS/SOL on Orca Whirlpools, each hedged with a 3x Hyperliquid short of the
same token. One command reads the current market, applies the same rules to
every coin, and writes each coin state plus the portfolio dashboard state. No
wallet, no order, no key.

## Rules, copied from POOL/backtest_strategy.py

- Orca Whirlpool CLMM per coin, range `[p * (1 - 0.02), p * (1 + 0.08)]`
  around the live ratio `p = base price / quote price` (SOL or USDC quote).
- Ratio **above** the range: wait. No fees, no re-centre, no action.
- Ratio **below** the range for **3 consecutive hours**: re-centre at the
  current ratio, pay the swap cost and the short-resize taker cost.
- Hyperliquid 3x short of each base token, notional resized to the pool value
  at every re-centre. Maintenance margin is the backtest's
  `1 / (2 * leverage)` = 16.7%.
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
configured capital differs from the open state (FART moves from $15,000 to
$5,000), the run records `pendingResize` and a `resize_scheduled` event, leaves
the open position untouched, and applies the new size at the next re-centre:
the old book closes, the excess capital is withdrawn so equity and capital fall
by the same amount (net PnL unchanged) and history stays intact. TRUMP and
USELESS open on the first run with $5,000 capital each.

`run.js` is idempotent. A run inside one quarter of the tick interval is a
no-op, and a lock file stops two overlapping scheduled runs from double-counting
a tick. A gap (machine asleep, network down) earns no invented fees; below-range
time is capped at one observation, and the event log gets a `gap` row.

## Schedule (Windows Task Scheduler)

Run every 10 minutes, from the repo root:

```
schtasks /Create /SC MINUTE /MO 10 /TN "YieldDeskPaperEngine" ^
  /TR "cmd /c cd /d C:\path\to\defi-yield-dashboard && node services\paper-engine\run.js" /F
```

The task is not created by the repo. The exact command is repeated in
`STATUS.md`. `js/live-data.js` and the dashboard state files are rewritten each
run; `data/paper-engine-state.json` and `data/paper-events.jsonl` are the
gitignored live records.

## Files

| File | Role |
|---|---|
| `data/paper-engine-state.json` | FARTCOIN/SOL canonical state, gitignored |
| `data/paper-events.jsonl` | FARTCOIN/SOL append-only event log |
| `data/paper-engine-state-trump-usdc.json` | TRUMP/USDC state, gitignored |
| `data/paper-events-trump-usdc.jsonl` | TRUMP/USDC event log |
| `data/paper-engine-state-useless-sol.json` | USELESS/SOL state, gitignored |
| `data/paper-events-useless-sol.jsonl` | USELESS/SOL event log |
| `data/paper-position.json` | dashboard contract: FART top level plus `portfolio.coins` for all three |
| `js/paper-state.js` | generated file:// mirror of the dashboard state |
| `js/live-data.js` | market snapshot written by `services/market-data` |

The engine keeps the dashboard state in the existing paper schema. `config`
describes the **current** position (entry, range, short notional, margin), and
`accruals` carry `feesEarnedUsd`, `ilUsd`, `hedgePnlUsd`, `recentreCostUsd`,
`realisedPnlUsd`, `injectedUsd`. The pages mark it with the same `js/paper.js`
math they already used.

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
node services/paper-engine/test/replay.test.js   # parity with the Python backtest
node services/paper-engine/test/eval-live.js     # live lane, network required
```

The gate suites are offline. The replay suite needs `POOL_DATA_DIR` (or a
sibling `../POOL/data`) and Python; it skips cleanly when POOL is absent.
