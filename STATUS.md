# STATUS

Repo: defi-yield-dashboard. Worktree:
C:\Users\Jakub\.claude-worktrees\defi-yield-dashboard-1662362128\28294c9a
Branch: robot781/yield-manager-28294c9a (task 3). No push.

## Done

- Overview rebuilt as a yield manager home:
  - hero: projected net APR, paper equity, liquidation distance, range/hedge
  - strategy table built for more rows: equity, net PnL, net APR, liq distance,
    range state, hedge cover
  - applied paper position: LP range vs current ratio, LP value, composition,
    HL short/margin/liq price, unrealised PnL, fees, funding, re-centre cost
  - mock equity curve
  - old tape alerts, phase blocks and contract block removed; a collapsed
    "what is real" note remains.
- Strategy page rebuilt as an interactive lab:
  - sliders/steppers/switches for capital, LP share, leverage, hedge ratio,
    range widths, re-centre rule, out-of-range threshold, confirmation time,
    price trigger, hours outside, episode length, fee yield, funding, slippage,
    other cost, re-centre cost, target margin, auto-deleverage
  - live projection, waterfall, key numbers, liquidation safety, P&L vs price
    chart, risk vs return chart, +20/+50/+100 stress rows
  - presets in localStorage, "current paper config", save/load/delete,
    apply to paper position, reset paper
  - responsive at 1440 and 390.
- Scanner stripped to a work-in-progress state. No mock table, no filters.
- Paper engine:
  - `data/paper-position.json` is the canonical state
  - `js/paper-state.js` is a generated mirror for file:// pages
  - `tools/build-paper-state.js` regenerates both
  - `js/paper.js` marks the position and opens a new one from controls
  - Apply writes a local paper state; overview reads it on the next load.
- Shared shell slimmed: masthead with PAPER / MOCK PRICE, one footer line, no
  decorative tape.

## Numbers that changed

The old waterfall charged $620/yr for re-centres while its own mock log showed
20 events in 153 days at about $23.60 each. That is about 48 events and $1,188
per year. The projection now prices the log.

- Old default: 38.3% net APR, $5,743/yr on $15,000.
- New default: 34.5% net APR, $5,175/yr on $15,000.
- The rest of the paper position is unchanged: pool $10,000, short $10,000,
  margin $3,333.33, entry ratio 0.0021264, range -2%/+8%, liquidation +26.98%
  from entry, +29.69% from the mock mark.

## Tests (green)

```
node tests/model.test.js      28
node tests/paper.test.js      13
node tests/presets.test.js     8
node tests/chart.test.js      10
node tests/pages.test.js      14
node tests/render.test.js     11  (Chrome)
node tests/layout.test.js     14  (Chrome, 1440/860/640/390 + controls/presets)
```

The browser suite moves a real slider, checks the projection and chart path
change, saves a preset and applies it to the paper position. Screenshots used
for the visual pass are under `_shots/` (gitignored).

## Mock

- Every price, fee yield, funding rate, time-in-range input, re-centre cost,
  tail probability and the 61-day equity history.
- The paper accruals: fees $412.60, funding $186.30, re-centre cost $148.80.
- The mark is a fixed snapshot at 2026-12-11 14:20 UTC.
- No live API, no wallet, no order path.

## Next

1. Wire the paper ledger to sourced Orca and Hyperliquid reads (phase 1).
2. Replace the fixed mark and history with timestamped snapshots.
3. Add an alert path for margin below target, price near liquidation and range
   exit.
4. Revisit the scanner only when it can price fees, LVR, hedge availability and
   the gate from sourced data.

## Gotchas

- `js/paper-state.js` must be regenerated after editing
  `data/paper-position.json`, or `tests/paper.test.js` fails.
- Charts use a smaller viewBox at widths under 640 so labels stay readable.
  A resize listener re-renders them.
- `UI.init(active, {meta, footer})` no longer renders tape alerts. Alerts now
  live in the page-specific risk panels.
- No page loads the old `charts.js` or `styles.css`.
