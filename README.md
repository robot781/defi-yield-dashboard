# Yield Desk (prototype)

A dashboard for DeFi yield strategies where the net number is the product. Every
strategy shows the headline yield, then the waterfall that turns it into what you
actually keep after fees, IL, funding, rebalance and slippage. Every tail risk
gets a dollar impact and an explicit probability.

This repository is phase 0: a static HTML/CSS/JS prototype with mock data. No
backend, no build step, no live calls. The layout is the deliverable; the data is
labelled mock everywhere it appears.

## Open it

```bash
# from the repo root
start index.html          # Windows
# or just double-click index.html
```

No server is required. The pages load local CSS and classic scripts, so they work
from `file://`.

Pages:

| File | What it shows |
|---|---|
| `index.html` | Portfolio overview. One modelled strategy, space for many. |
| `strategy.html` | FART/SOL hedged LP: net APR waterfall, range vs price, liquidation distance, scenario grid, priced tail risks, re-centre log. |
| `scanner.html` | Phase 2 layout preview. Volume/TVL, fee level, hedge availability, semi vs full delta-neutral, net APR. Mock rows with working filters. |

`ROADMAP.md` has the phase plan and the acceptance tests for each phase.

## The first strategy

FART/SOL concentrated LP on Orca, hedged with a FART short on Hyperliquid.

- $10,000 pool, -2%/+8% range around the FART/SOL ratio, 79% FART / 21% SOL at
  entry.
- $10,000 short notional, $3,333 margin (33.3% margin ratio), 5% maintenance.
- Liquidation at FART +27.0% from entry, which is +29.7% from today's mock price.
- The observed +22.5% one-hour move on 2025-11-26 leaves a 4.7% buffer at 33%
  margin; at 25% margin it liquidates.
- Mock net APR: 38.3% base, 78.3% including the last six months' realised hedge
  direction. The gap between those two is the point: the short is insurance, not
  yield.

The numbers come from Jakub's live setup notes (`POOL/CONVERSATION_2026-10-09.md`)
and the Nov 2026 range study (`POOL/optimizer/README.md`). Those source folders are
read-only and are not part of this repo.

## The model

`js/model.js` is dependency-free and runs in the browser and in Node. It contains:

- CLMM token amounts and pool value for a concentrated range.
- Position composition from an entry state.
- Liquidation with margin ratio and maintenance margin, not a naive "3x" rule.
- Instant scenario shocks from the current price.
- The annual waterfall and fee-level sensitivity.

`js/mock-data.js` holds every input, clearly separated from the math.
`js/ui.js` builds the shared tape, masthead, navigation, footer and formatters on
every page. `css/terminal.css` is the single stylesheet; the rate meters, range
track and waterfall are plain HTML and CSS, with no chart library.

## Tests

```bash
node tests/model.test.js
node tests/pages.test.js
node tests/render.test.js   # headless Chrome DOM smoke; skips if Chrome is absent
node tests/layout.test.js   # 1440/390 overflow + scanner filter behaviour
```

`model.test.js` has 11 gate tests. They check the identities the dashboard depends on:

- The -2%/+8% range starts at 79% FART / 21% SOL, matching the live setup.
- The pool value at entry equals the deposited $10,000.
- Liquidation at 33.3% margin and 5% maintenance is +26.98% from entry.
- The observed +22.5% hour survives at 33% margin but liquidates at 25%.
- A zero-move scenario is exactly flat.
- The waterfall reaches $5,743 net (38.3% on $15k) and a 0.79%/day breakeven.
- Fee sensitivity is monotonic and negative below breakeven.

The tests are deterministic, local and fast. There is no eval suite in phase 0
because there is no model call; phase 1 adds evals for the data-to-page pipeline.

## Honesty rules in the UI

- A `MOCK DATA` tag sits in the header tape and the footer on every page.
- Mock inputs are named in the "How this page is built" note on the strategy page.
- The net APR is the hero. Gross fees are always paired with the drag that reduces
  them.
- Tail probabilities are labelled assumptions, never measurements.
- The scenario grid shows the liquidation cap and does not hide the worst cell.
- The page says what is not modelled: taxes, on-ramp cost, idle collateral yield,
  and the short's directional luck in the base case.

## Structure

```
index.html, strategy.html, scanner.html
css/terminal.css   single stylesheet, variant B risk-terminal design
js/model.js        deterministic math
js/mock-data.js    all mock inputs
js/ui.js           shared tape, masthead, nav, footer, formatters
js/overview.js, js/strategy.js, js/scanner.js
tests/model.test.js, tests/pages.test.js, tests/render.test.js
variants/A, variants/B, variants/C   design references, B is the deployed look
ROADMAP.md
```

Phase 1 moves the data adapters and the engine into `services/`, one concern per
directory, with contracts and independent test suites. The static UI stays a
separate app.

## Rules

- No secrets, keys, wallet seeds or real wallet addresses in this repo or the UI.
- Small commits.
- Do not push from this repository unless Jakub asks.
- Mock values stay labelled until a live source replaces them.
