# Roadmap

Working name: Yield Desk. A DeFi yield dashboard where every strategy shows the
headline number and the honest net number, and every risk has a price.

The first strategy is Jakub's own FART/SOL position: an Orca concentrated pool
hedged with a Hyperliquid FART short. It ran live for about five months, survived
one liquidation, and has a backtest and a range study behind it. That makes it the
right first subject: the numbers can be checked against something real.

## The four rules every phase follows

1. **The net number is the product.** Gross fee APR is never shown alone. Every
   strategy has a waterfall from headline to net, with each line traceable.
2. **A risk without a dollar impact is not shown.** Tail events get an impact, an
   assumed probability, and an expected annual cost. Probabilities are labelled as
   assumptions until they are measured.
3. **Mock is labelled, always.** A synthetic value carries a visible mock tag. In
   phase 1 each mock input is replaced by a sourced value or removed. No number
   quietly changes status.
4. **The deterministic part is code.** Pool math, liquidation, fees, funding and
   scenario grids live in tested functions, not in prose or a model's head. The
   language model writes the model; the model constrains the answer.

## Phase 0: UI and layout (December 2026, done)

Static HTML/CSS/JS prototype with realistic mock data. No backend, no build step.

Pages:
- `index.html`: paper book. Strategy table, applied paper position, equity curve.
- `strategy.html`: interactive strategy lab. Every model knob is a control,
  with live net APR, liquidation distance, P&L vs price, risk vs return,
  presets and a local paper apply.
- `scanner.html`: was parked in Phase 0. Phase 2 v1 landed 2026-12-14 (see
  below); the full fee/LVR gate is still open.
- `data.html`: added in Phase 1. Every tracked field, its status, source, fetch
  time, age and note, plus source health and the refresh commands.

Done when Jakub has reviewed the layout in a browser and picked what to keep.
Success is a clear list of layout changes, not a shipped data product.

## Phase 1: FART/SOL, fully modelled (current)

The goal is one strategy where every number on the page can be defended.

### Live layer landed (2026-12-12)

- `services/market-data/`: DexScreener pool fields, Hyperliquid marks, current
  and 7-day funding, 30-day hourly candles and the Orca fee tier. No key, no
  wallet. Offline fixture gate plus a live eval.
- `contracts/market-snapshot.schema.json` and the status contract.
- `js/live-data.js` is the generated snapshot. A real refresh landed on
  2026-12-12 (19 fields live, Orca FARTCOIN/SOL pool). Refresh with
  `node services/market-data/snapshot.js`; values past their freshness budget
  turn stale, and a failed source carries the previous value forward as stale.
- `js/data.js` overlays the snapshot on the paper state, validates every live
  field, carries a failure forward as stale, and records one provenance entry
  per displayed input.
- `data.html` is the full field ledger: value, status, source, fetch time, age
  and note, with source health and the refresh commands.
- The overview, strategy page and data page carry LIVE, STALE, INPUT, MOCK and
  MIXED badges. Live funding replaces the hand-entered assumption only while
  "follow live funding" is on.
- Separate pool and Hyperliquid marks: the LP uses the pool price, the short
  PnL and liquidation distance use the Hyperliquid mark.

### Fee yield waves (2026-12-12)

- `services/yield-history/` computes the pool's fee-yield distribution from
  GeckoTerminal hourly and daily volume plus DefiLlama daily TVL and APY.
- The strategy page shows the 90-day distribution, the percentile bands and the
  decay half-lives instead of one average APR.
- `docs/data-sources.md` records what each free source returns, tested. Hourly
  TVL is not available free, so `scripts/collect_pool_snapshots.py` starts our
  own 10-minute SQLite record of TVL, liquidity, tick and fee growth.
- Measured: median realized fee yield 30.1% APR over 90 days, hourly half-life
  2.2h, volume-spike half-life 1.3h, no measurable TVL response at daily
  resolution.

### Live paper engine (2026-12-12)

- `services/paper-engine/` runs Jakub's real rules on the live ratio: open at
  the current ratio, wait above the range, re-centre after 3 consecutive hours
  below, resize the short to the pool at every re-centre, fees not compounded.
- Fees accrue from Orca's cumulative fee-growth counters while in range; the
  fallback is our verified share of the pool's 24h fee yield. Gaps never invent
  fees or hours.
- `data/paper-position.json` and `js/paper-state.js` are engine-owned. The
  overview and strategy page show the live range, hours below vs the 3h trigger,
  fees, IL, hedge PnL, net and the re-centre log. The retired mock builder is
  kept only as a test fixture.
- `test/replay.test.js` reproduces `POOL/backtest_strategy.py` on two hourly
  slices: re-centre count exact, fees, costs, PnL and injected collateral within
  1e-6. The engine's `mm` is the backtest's 16.7%, not the old 5% placeholder.
- The strategy preset "Jakub's original" is the default: $10k pool, -2%/+8%,
  3x short, 3-hour confirmation.

Still open in Phase 1: our liquidity share by tick range (needs the position
NFT), the waterfall switch from study IL to vol-implied LVR, the alert path,
and start the paper-engine scheduled task (command in `STATUS.md`).

### Inputs, with the contract for each

| Input | Source | Cadence |
|---|---|---|
| Pool TVL, 24h volume, fee tier, fee APR | Orca Whirlpool API and on-chain tick arrays | 1 min snapshot |
| Our liquidity share by tick range | Orca tick arrays, own position NFT | on range change |
| FART and SOL marks | Hyperliquid `metaAndAssetCtxs` | 10 s |
| Funding rate and funding history | Hyperliquid `fundingHistory` | hourly |
| Short size, margin, unrealised PnL | Hyperliquid `clearinghouseState` | 10 s |
| Ratio volatility, backtest candles | Binance USD-M perps, 5m and 1h | daily refresh |
| Hourly pool volume | GeckoTerminal, 179-day window | daily |
| Re-centre log | our own paper/live ledger | on event |

No keys, no wallet, no seed phrase in this repo. Read-only public endpoints only.

### Engine

- CLMM value and composition for the live tick range.
- Fee share from our liquidity depth against other LPs, not the DEX headline APR.
- LVR (loss versus rebalancing) from ratio volatility and range width.
- Re-centre policy: the Nov 2026 study recommends -5%/+5%, 6-hour confirmation on
  both sides. The lab now exposes range width, threshold, confirmation time and
  a price trigger, so the live -2%/+8% setup and the study's -5%/+5% can be
  compared directly. The default preset still reproduces the live setup.
- Gate: enter only when expected fees >= 2x expected LVR. Log every GO/WAIT.
- Liquidation: maintenance 16.7% = `1 / (2 * 3x)` from the backtest, margin
  ratio rule >= 40%, top-up plan. The dashboard model can still price a 5% tier
  for other leverage choices. Reproduce the 2025-11-26 +22.5% one-hour move.
- Waterfall lines: fees, IL/LVR, rebalance, slippage, funding, transfers. The
  hedge PnL is a memo line, not yield.

### Deliverables

- `services/market-data/`: Orca, DexScreener and Hyperliquid adapters with typed
  outputs. Landed.
- `services/strategy-model/`: the deterministic engine, with the same identities
  as `POOL/backtest_strategy.py` and `POOL/optimizer/sim.py`. The engine is in
  `js/model.js` for now; moving it behind a service contract is next.
- `services/paper-engine/`: every re-centre, fee accrual, funding payment and
  margin change, append-only. Landed 2026-12-12 with a state file, event log and
  a single scheduled command.
- UI wired to the services. Mock tags removed only where a source is live.
- Alert path: margin ratio below 40%, price within 10% of liquidation, range exit.

### Acceptance and measurable outcomes

- Reproduce the POOL backtest P&L identity on the same window within 0.01%.
  Landed 2026-12-12: two slices, fees/costs/PnL/injected within 1e-6.
- Reproduce the observed +22.5% hour and show the liquidation buffer for any
  margin ratio, including the 25% case that dies.
- Zero displayed numbers without a source tag and timestamp.
- Gate decisions match the study's rule on every hourly bar of the test window.
- Alert from API event to delivered message in under 60 seconds.
- The dashboard's net APR for a closed 30-day window matches the ledger within
  2 percentage points, with the difference explained line by line.

## Phase 2: Opportunity scanner

The original March 2026 notebook ranked Hyperliquid tokens by 24h volume against
DEX liquidity and flagged FART/SOL because volume was high relative to locked
liquidity. Phase 2 turns that screen into a scored, hedge-aware scanner.

### Scanner v1 landed (2026-12-14)

`services/scanner/` is the sourced screen behind `scanner.html`. It scans the
non-delisted Hyperliquid perp universe, finds each token's Solana Orca,
Raydium CLMM and Meteora DLMM pools, and ranks them by 24h volume / TVL. Each
row carries the pool fee tier, implied pool-wide fee APR, ATH date, % below
ATH, 7d/30d/90d price change, drawdown from the 90d high, 30d realised vol, HL
funding, HL open interest and a 3x short liquidation buffer. Tokens are ranked
only if CoinGecko (or a config override) classifies them as memes; product
tokens such as BTC, ETH, SOL, PUMP, MET and JUP are excluded. The dying screen
needs an ATH at least six months old, a price at least 75% below it, a 90d
change of at least -30%, and no 40%+ 7d crash. The FARTCOIN/SOL Orca pool is a
pinned reference row.

Measured in the live snapshot after the critic pass: 235 HL perps, 56 delisted,
146 eligible, 33 pool rows across 20 tokens, 0 errors, 0 warnings. The full
output is `js/scanner-data.js` and `data/scanner-snapshot.json`.

Honest limits of v1:

- Liquidity is total pool TVL. In-range liquidity in USD is not exposed by the
  free APIs. The Orca active-liquidity integer is not converted to dollars
  without tick arrays. `services/scanner/test/measure-active-liquidity.js`
  reproduces the check: the naive conversion printed 1.43x TVL for FART/SOL,
  9.35x for JUP/SOL and 3.25x for BONK/SOL on 2026-12-14. Every row labels the
  basis `TVL`.
- Fee APR is pool-wide and before IL. Our concentrated share and LVR are not
  modelled in the scanner.
- Token identity is anchored on the HL mark with a 0.8x to 1.25x band (tight
  0.9x to 1.1x first, then volume). This drops copy tokens like the HBAR and
  KAS 0.25x/0.50x copies; it also drops real tokens when the symbol search
  cannot find a pool near the perp price. Perps with a non-1:1 contract unit
  (for example a 1000x quote) can be skipped until a mapping exists.
- Liquidation uses Hyperliquid's live per-token maintenance margin,
  `0.5 / maxLeverage`, and the exact isolated-margin formula from `js/model.js`.
  The paper position still carries the backtest's legacy 16.7% assumption, so
  its FART wall differs from the scanner's 5% MMR wall.

Still open from the Phase 2 pipeline: the fee-share and LVR estimate, the
full gate (fees >= 2x LVR and margin >= 40%), and the 30-day paper record for
every candidate that passes.

### Pipeline

1. **Universe.** Orca, Raydium and Meteora pools with liquidity above $50k and
   volume above $10k, found through DexScreener and GeckoTerminal. Keep the
   original filters visible.
2. **Fee estimate.** Fee tier times our expected share of pool liquidity. Never
   the advertised full-range APR.
3. **IL estimate.** LVR from ratio volatility and the proposed range.
4. **Hedge check.** Does a perp exist on Hyperliquid or a major CEX? What is the
   funding sign and level? Can we short the full notional?
5. **Structure.** Semi delta-neutral (short the pool value, net short the ratio)
   versus full delta-neutral (short both legs, re-hedged in a band). Show which
   one the row assumes.
6. **Gate.** Net edge after LVR and costs, plus fees >= 2x LVR and margin >= 40%.
   WAIT is a first-class result.

### Deliverables

- Scanner service with a stable contract, its own tests and a daily eval.
- Scanner UI with filters that map to the pipeline, not to decoration.
- A 30-day paper record for every candidate that passed the gate.

### Measurable outcomes

- Precision of the "hedgeable" flag above 95% against manual checks.
- 30-day realized net APR within 3 percentage points of the estimate for top-20
  rows, with misses attributed to fees, LVR or funding.
- At least one full fee/LVR cycle captured in the paper record before any real
  capital is discussed.

## Phase 3: Dying memecoin research

A memecoin pool can show a great headline yield on the day the token starts
dying. This phase is research only. No trading, no shorts. The output is a
warning attached to a pool, not a signal to act.

### Signals

- Holder count growth and decay, 7d and 30d.
- Unique traders and trade count, 7d and 30d.
- Volume trend against its own 30-day and 90-day baseline.
- Volatility regime change, realized versus implied if available.
- Age, unlock or emissions schedule where public.
- Liquidity depth and how fast it is thinning.

### Deliverables

- A research notebook and a data service for the signals above.
- Warning flags rendered on scanner rows and strategy pages.
- A written study of past memecoin collapses with lead times and false positives.

### Measurable outcomes

- For a set of known collapses, at least 70% flagged before volume fell 50%
  from its 30-day median.
- False-positive rate stated openly, with the cost of being wrong.
- No trading action anywhere in the phase.

## Phase 4: More strategies

Each new strategy enters through the same contract: headline, net waterfall,
scenario grid, priced tail risks, paper record. No exceptions.

Candidates, in rough order:
- Funding basis: long spot, short perp, collect funding, price the basis and the
  exchange risk.
- Cross-venue basis: same asset, different venues, with withdrawal and custody
  risk priced.
- Stablecoin lending: real net yield after borrow cost and protocol risk.
- Full delta-neutral LP: short both pool legs, re-hedged in a band, compared with
  the current semi-neutral structure.

## Architecture and working rules

- One concern per directory under `services/`. Each service has its own README,
  tests and evals. Contracts live in `contracts/` and are imported by both sides.
- The UI is a separate static app. It never reaches into a service's internals.
- Gate tests are deterministic and run on every commit. Evals are slower, measure
  quality, and have a pass threshold.
- No secrets, no wallet addresses, no personal data in the repo or the UI.
- Every strategy page carries a "what is modelled vs mock" note.

## Open decisions for Jakub

1. **Real fee history.** The model's IL/LVR is calibrated to the study, not
   measured. Exporting the Orca fee history would pin the biggest unknown.
2. **Range policy.** Keep the live -2%/+8% or adopt the study's -5%/+5% with a
   6-hour rule? The lab runs both: set the widths and the confirmation time, then
   compare net APR, time in range and re-centre count.
3. **Margin policy.** Move to the 40% margin rule now, or keep 33% and top up?
   The lab prices the trade-off: the target-margin control shows the top-up and
   the margin ratio needed to survive the observed +22.5% hour.
4. **Capital size.** The prototype uses $15,000 total. If the real size changes,
   every dollar line scales, but the tail probabilities do not.
5. **Public repo.** This will be shown to employers. Decide what account data,
   if any, appears in screenshots or the README.
