# Yield Desk (prototype)

A paper yield manager for DeFi strategies. One strategy today: the FART/SOL
concentrated LP on Orca, hedged with a Hyperliquid FART short.

Every number is either deterministic math or a labelled mock. The page never
pretends to be live: the header says PAPER / MOCK PRICE, every position panel
carries the same label, and the equity history says MOCK HISTORY.

## Open it

No build step, no server, no wallet.

```bash
start index.html          # Windows
# or double-click index.html
```

Pages:

| File | What it is |
|---|---|
| `index.html` | Paper book. Strategy table, the applied paper position, equity curve. |
| `strategy.html` | Strategy lab. Sliders and switches for every model knob, live net APR, liquidation distance, P&L and risk charts, presets and apply. |
| `scanner.html` | Parked. Work in progress while the first position gets honest. |

## What is paper, what is mock

`data/paper-position.json` is the paper state: config, marks, accruals and a
61-day mock equity history. It is the canonical file.

`js/paper-state.js` is a generated mirror of that JSON. A page opened from
`file://` cannot fetch a local JSON file, so the mirror is loaded as a classic
script. `node tools/build-paper-state.js` regenerates both files from one source
object, and `tests/paper.test.js` fails if they drift.

Real, deterministic math:

- CLMM token amounts, pool value and composition.
- Liquidation price and distance from margin, notional and maintenance margin.
- The required margin ratio for a given price move.
- Budget split from capital, LP share, hedge ratio and leverage.
- Re-centre trigger rules and their effect on the projected re-centre count.
- Hedge coverage drift, rebalance trigger and rebalance cost.
- Fee and IL assumptions scaled by range width from the paper calibration.
- The annual projection, margin plan and width/leverage sweeps.
- Paper mark-to-market.

Mock, labelled on screen:

- FART and SOL prices, the fixed mark timestamp and the 61-day equity history.
- Fee yield, funding, time in range, re-centre cost and other costs.
- Tail risk impacts and probabilities.
- The paper accruals (fees earned, funding, re-centre cost).

No keys, no wallet, no orders, no live API. Nothing in this repo can trade.

## The model

`js/model.js` is dependency-free and runs in the browser and in Node.

`js/paper.js` marks the paper state and opens a new paper position from the
controls. `js/chart.js` builds the three SVG charts. `js/presets.js` handles
named presets and the local paper override in `localStorage`.

The paper state and the strategy controls share one mapping
(`YDPaper.projectionConfig`), so the overview and the lab cannot disagree.

## One honest number change

The old prototype charged $620/yr for range re-centres. Its own mock log showed
20 re-centres in 153 days at about $23.60 each, which is roughly 48 re-centres
and $1,188 per year. The projection now uses the log and also prices hedge
rebalances: coverage has drifted from 127% at entry to 111% now, so a rebalance
is due and the forward cost is about $38/yr.

The default paper config therefore nets **34.3% / $5,138 per year**, not the old
38.3% / $5,743. The difference is the missing re-centre and hedge costs, now
priced. The projection is anchored to the paper -2%/+8% calibration and does not
re-base when a config is applied.

## Tests

```bash
node tests/model.test.js      # 31 gate tests
node tests/paper.test.js      # 14 paper engine checks, including the JSON mirror
node tests/presets.test.js    # 9 preset and storage checks
node tests/chart.test.js      # 11 SVG geometry checks
node tests/pages.test.js      # 14 static page and honesty checks
node tests/render.test.js     # 11 headless Chrome DOM checks, skips without Chrome
node tests/layout.test.js     # 20 browser checks at 1440/860/640/390 and controls
```

The model tests cover the identities the dashboard depends on, plus liquidation
helpers, allocation, re-centre triggers, hedge coverage and rebalance cost,
range-scaled assumptions, projection, margin plan, scenario paths and sweeps.
The browser tests move a real slider, check that the projection, chart path and
hedge action change, save a preset, apply the selected preset to the paper
position, verify auto-deleverage, reload the page and confirm the same
projection and trigger settings, check that the overview agrees, verify reset,
check 44px phone controls and read the current mock marks.

## How the strategy page is meant to be used

- Every control recalculates on input. There is no submit button.
- The top row is the projection; the applied paper position is a separate panel.
- Range and hedge trigger controls feed the projected re-centre count, hedge
  drift and annual cost, not just a label.
- The safety panel prices the failure that hurt before: a FART spike while the
  short is close to liquidation. Moving the LP range does not move the short
  liquidation price.
- The charts show instant P&L against FART price and the risk/return trade-off
  of range width. The overview shows the current FART and SOL mock marks.
- Presets live in this browser only. Apply uses the selected preset, or the
  current controls when "Current paper config" is selected, restarts the paper
  position at the current mock mark, applies auto-deleverage when enabled,
  records the cut with an AUTO-DELEVERAGED badge and writes the state locally.
  Reset restores `data/paper-position.json`.

## Structure

```
index.html, strategy.html, scanner.html
css/terminal.css          single stylesheet, variant B terminal look
js/model.js               deterministic math
js/paper.js               paper engine and control mapping
js/chart.js               SVG charts
js/presets.js             localStorage presets and paper override
js/paper-state.js         generated mirror of data/paper-position.json
js/ui.js                  shared masthead, nav, footer, formatters
js/overview.js, js/strategy.js, js/scanner.js
data/paper-position.json  canonical paper state
tools/build-paper-state.js
tests/
ROADMAP.md, STATUS.md
variants/A, variants/B, variants/C   design references, B is the deployed look
```

Phase 1 moves the data adapters and the engine into `services/`, one concern per
directory, with contracts and independent test suites. The static UI stays a
separate app.

## Rules

- No secrets, keys, wallet seeds or real wallet addresses in this repo or the UI.
- Mock values stay labelled until a live source replaces them.
- Small commits. Do not push unless Jakub asks.
