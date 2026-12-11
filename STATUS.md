# STATUS

Repo: defi-yield-dashboard. Worktree:
C:\Users\Jakub\.claude-worktrees\defi-yield-dashboard-1662362128\28294c9a
Branch: robot781/yield-manager-28294c9a (task 3). No push.

## Done

- Overview rebuilt as a yield manager home:
  - hero: projected net APR, paper equity, liquidation distance, range and
    hedge cover (current and target at entry)
  - strategy table built for more rows: equity, net PnL, net APR, liq distance,
    range state, hedge cover and target
  - applied paper position: current FART and SOL mock marks, LP range vs ratio,
    LP value, composition, HL short/margin/liq price, hedge cover now and at
    entry, unrealised PnL, fees, funding, re-centre cost, reserve
  - mock equity curve
  - old tape alerts, phase blocks and contract block removed; a collapsed
    "what is real" note remains.
- Strategy page rebuilt as an interactive lab:
  - sliders/steppers/switches for capital, LP share, leverage, hedge ratio,
    hedge rebalance threshold, hedge rebalances per year, range widths,
    re-centre rule, out-of-range threshold, confirmation time, price trigger,
    hours outside, episode length, fee yield, funding, slippage, other cost,
    re-centre cost, target margin, auto-deleverage
  - live projection, waterfall, key numbers, liquidation safety, P&L vs price
    chart, risk vs return chart, +20/+50/+100 stress rows
  - the re-centre rule, threshold, confirmation time and price trigger feed the
    projected re-centre count and cost
  - hedge coverage drift, rebalance trigger and annual cost are modelled
  - current FART and SOL marks are shown on the paper position
  - presets in localStorage, "current paper config", save/load/delete, apply
    the selected config, reset paper
  - auto-deleverage is applied when enabled; the top-up is advisory
  - responsive at 1440 and 390, with 44px phone touch targets
- Scanner stripped to a work-in-progress state. No mock table, no filters.
- Paper engine:
  - `data/paper-position.json` is the canonical state
  - `js/paper-state.js` is a generated mirror for file:// pages
  - `tools/build-paper-state.js` regenerates both
  - `js/paper.js` marks the position and opens a new one from controls
  - apply keeps the original -2%/+8% calibration, so the post-apply projection
    matches the pre-apply projection
  - apply persists the re-centre rule, threshold, confirmation time, price
    trigger, hours-out clock and auto-deleverage flag, so a reload and the
    overview see the same projection
  - apply re-syncs the lab controls and hero to the applied position, including
    an auto-deleveraged short
  - an auto-delevered apply records the original notional and cover; the lab
    readout and both paper panels show an AUTO-DELEVERAGED badge, the cut and
    "cover at entry" instead of calling the achieved cover a target
  - apply writes a local paper state; overview reads it on the next load.
- Shared shell slimmed: masthead with PAPER / MOCK PRICE, one footer line, no
  decorative tape.
- Charts use larger labels and a smaller viewBox under 640px. The overlapping
  risk-chart axis title was removed.
- The retired variant component CSS was removed. The working stylesheet went
  from 2,849 to 1,267 lines; the variant references are self-contained.
- ARIA live regions are limited to the status panels, not the constantly
  changing APR and trigger figures.

## Numbers that changed

The old waterfall charged $620/yr for re-centres while its own mock log showed
20 events in 153 days at about $23.60 each. That is about 48 events and $1,188
per year. The projection also prices hedge rebalances: coverage has drifted from
127% at entry to 111% now, so a rebalance is due and the forward cost is about
$38/yr.

- Old default: 38.3% net APR, $5,743/yr on $15,000.
- New default: 34.3% net APR, $5,138/yr on $15,000.
- The rest of the paper position is unchanged: pool $10,000, short $10,000,
  margin $3,333.33, entry ratio 0.0021264, range -2%/+8%, liquidation +26.98%
  from entry, +29.69% from the mock mark.

## Tests (green)

```
node tests/model.test.js      31
node tests/paper.test.js      14
node tests/presets.test.js     9
node tests/chart.test.js      11
node tests/pages.test.js      14
node tests/render.test.js     11  (Chrome)
node tests/layout.test.js     20  (Chrome, 1440/860/640/390 + controls/presets)
```

The browser suite moves a real slider, checks the projection, chart path and
hedge action change, saves a preset, applies the selected preset, verifies
auto-deleverage, checks 44px phone controls and reads the current mock marks.
Screenshots used for the visual pass are under `_shots/` (gitignored).

## Mock

- Every price, fee yield, funding rate, time-in-range input, re-centre cost,
  hedge rebalance assumption, tail probability and the 61-day equity history.
- The paper accruals: fees $412.60, funding $186.30, re-centre cost $148.80.
- The mark is a fixed snapshot at 2026-12-11 14:20 UTC.
- The +22.5% one-hour shock is a mock scenario from the 2025-11-26 study, not a
  live feed.
- No live API, no wallet, no order path.

## Next

1. Wire the paper ledger to sourced Orca and Hyperliquid reads.
2. Replace the fixed mark and history with timestamped snapshots.
3. Add an alert path for margin below target, price near liquidation and range
   exit.
4. Revisit the scanner only when it can price fees, LVR, hedge availability and
   the gate from sourced data.

## Gotchas

- `js/paper-state.js` must be regenerated after editing
  `data/paper-position.json`, or `tests/paper.test.js` fails.
- The fee and IL model is anchored to the original `baseRangeLow` and
  `baseRangeHigh`. Never overwrite them in `openFromConfig`; the apply
  regression test will fail.
- `openFromConfig` must persist `rule`, `outOfRangePct`, `confirmHours`,
  `priceTriggerPct`, `hoursOut` and `autoDelever`, or a reload resets the
  trigger settings and the lab/overview projections disagree.
- Charts use a smaller viewBox at widths under 640 so labels stay readable.
  A resize listener re-renders them.
- The preset name `__paper` is reserved for the current paper config.
- `UI.init(active, {meta, footer})` no longer renders tape alerts. Alerts now
  live in the page-specific risk panels.
- No page loads the old `charts.js` or `styles.css`.
