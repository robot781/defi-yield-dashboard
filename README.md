<img src="assets/brand/deltazero-a-gold.png" alt="DeltaZero logo" width="220">

# DeltaZero

A paper yield manager for DeFi strategies. One strategy today: the FART/SOL
concentrated LP on Orca, hedged with a Hyperliquid FART short.

The dashboard has three layers. The deterministic model turns strategy terms
into net yield and liquidation distance. A free-source market-data service
supplies the public marks, funding and pool fields. A paper engine applies
Jakub's real FART/SOL rules to the live marks and writes the deployed paper
position. Every displayed value carries a status: **LIVE** with source and
timestamp, **STALE**, **INPUT** for a hand-entered strategy term, **MOCK** for a
synthetic placeholder, or **MIXED** for a derived value whose inputs disagree.
No number changes status without a visible reason.

## Open it

```bash
# from the repo root, with network access: refresh marks and tick the paper engine
node services/paper-engine/run.js

# or only refresh the market snapshot
node services/market-data/snapshot.js

# refresh the pool scanner
node services/scanner/scan.js

# then open the static pages
start index.html          # Windows
# or double-click index.html
```

No build step, no server, no wallet. The pages load local CSS and classic
scripts, so they work from `file://`. If no snapshot has been generated, every
market figure falls back to a labelled mock and the data status page says why.
Use `?mock=1` to force mock mode for a deterministic demo.

Pages:

| File | What it is |
|---|---|
| `index.html` | Paper book. Market inputs, strategy table, the applied paper position, equity curve. |
| `strategy.html` | Strategy builder. Six-step wizard to pick a pool, split the money between the pool and Hyperliquid (default $3,333 / $1,667 on $5,000), pick a range and re-centre rule, review and start a paper position. The short is always 100% of the pool value; leverage follows from the split, capped at 3x, with per-coin Hyperliquid maintenance margin. The full lab, charts, P&L waterfall, fee-yield study, presets and provenance badges sit in one collapsed Details / research section. |
| `scanner.html` | Pool scanner. Hyperliquid-listed Solana Orca, Raydium CLMM and Meteora DLMM pools for meme tokens ranked by 24h volume over TVL, with ATH date, % below ATH, a dying-meme filter, funding, open interest and a FARTCOIN/SOL reference row. |
| `data.html` | Every tracked field: value, status, source, fetch time, age, note, source health and the refresh contract. |

## Live data

`services/market-data/` fetches from free public endpoints, with no key and no
wallet:

- **DexScreener** for the Orca FARTCOIN/SOL pool: identity, FART price, SOL
  price, TVL, 24h volume, 24h change.
- **Hyperliquid** for FART and SOL marks, max leverage per asset (the meta
  universe), current and 7-day funding, and 30-day hourly candles. Max leverage
  sets both the 3x builder cap and the per-coin maintenance margin
  `0.5 / maxLeverage` (10x -> 5%, 3x -> 16.7%). Volatility is computed from the
  candles.
- **Orca** for the pool fee tier. The adapter fails closed if the API shape is
  unknown. The derived pool-wide fee APR applies the base 0.16% rate, so it is
  a floor: realized fees include the adaptive component and run about 10%
  higher (measured in `docs/data-sources.md`).

Outputs:

- `js/live-data.js` is the committed snapshot the pages load.
- `data/market-snapshot.json` is an ignored audit copy.

Failure behavior:

- A source error carries the previous value forward as **STALE** and puts the
  error in the field note.
- With no previous value, the field stays **MOCK** and the error is attached.
- A live value older than its freshness budget becomes **STALE** in the UI.
- The snapshot script never writes a live value without a source and timestamp.

The browser scripts make no network calls. They read the generated snapshot, so
the pages stay deterministic and work offline.

```bash
node services/market-data/snapshot.js --dry-run
node services/market-data/snapshot.js --fixture services/market-data/test/fixtures --dry-run
node services/market-data/test/snapshot.test.js
node services/market-data/test/eval-live.js
```

## Pool scanner

`services/scanner/` answers the next-pool question for the same hedged-LP
strategy: where is a lot of volume trading through a small pool, for a token
that can be shorted on Hyperliquid?

- **Universe:** non-delisted Hyperliquid perps with open interest and at least
  $50k of 24h HL volume.
- **Pools:** Solana Orca whirlpools, Raydium CLMM and Meteora DLMM, found
  through DexScreener search and confirmed by each DEX's pool API.
- **Identity:** the token mint is anchored on the Hyperliquid mark. A mint is
  kept only when its highest-volume pool trades within 0.8x to 1.25x of the
  perp price; tight 0.9x to 1.1x matches come first, then volume. This rejects
  the copy tokens that fill a symbol search (HBAR and KAS copies traded at
  0.25x and 0.50x). FARTCOIN is pinned to its known mint.
- **Score:** 24h volume / pool TVL. The implied fee APR is `volume * fee tier /
  TVL * 365`, pool-wide and before IL.
- **Dying:** only meme tokens count, classified from CoinGecko categories plus
  a config override list in both directions. The peak must be long gone
  (all-time high at least six months old and the price at least 75% below it),
  the 90d change must be at least -30%, and it must not be a 40%+ 7d crash.
  ATH and ATH date are shown as columns; non-memes are excluded, not ranked.
- **Risk:** HL open interest in USD, max leverage, funding, and a 3x short's
  liquidation distance in daily sigmas. The maintenance margin is the live
  per-token Hyperliquid rule, `0.5 / maxLeverage`, and the distance uses the
  exact isolated-margin formula from `js/model.js`. A 3x short liquidates at
  +31.7% on BTC (40x max), +27.0% on FARTCOIN (10x max) and +14.3% on a
  3x-max market.

The table labels every liquidity number `TVL`. In-range liquidity in USD is not
exposed by the free APIs; the active-liquidity integer cannot be converted to
dollars honestly without tick arrays. `services/scanner/test/measure-active-liquidity.js`
reproduces the check: on 2026-12-14 the naive conversion printed 1.43x TVL for
FART/SOL, 9.35x for JUP/SOL and 3.25x for BONK/SOL. TVL is the fallback, and
the page says so on every row. Our concentrated fee share, LVR and a net APR
are not modelled in the scanner.

Outputs:

- `js/scanner-data.js` is the committed snapshot the page loads.
- `data/scanner-snapshot.json` is the committed audit copy.

```bash
node services/scanner/scan.js
node services/scanner/scan.js --dry-run
node services/scanner/scan.js --limit 20
node services/scanner/scan.js --fixture services/scanner/test/fixtures --dry-run
node services/scanner/test/scanner.test.js
```

The collector throttles by host, caches successful responses, retries once and
never stops the run for one bad token. A failed pool API falls back to
DexScreener TVL and volume with a visibly missing fee tier.

## Historical fee yield

`services/yield-history/` turns public history into a distribution instead of
one APR number. It fetches GeckoTerminal hourly and daily volume and DefiLlama
daily TVL and APY, then writes `js/yield-history.js`, which the strategy page
reads for the "Fee yield waves" section.

The 90-day study (2026-09-13 to 2026-12-11) reports:

- Realized daily fee yield: p10 9.8% APR, median 30.1%, p90 74.2%.
- 39% of days at or above 0.10%/day (37% APR); 11% at or above 0.20%/day.
- Half of all fees came from 16 of the 90 days.
- Hourly fee-yield half-life 2.2 hours, volume-spike half-life 1.3 hours.
- No measurable TVL inflow after high-yield days. Volume is what decays.

`docs/data-sources.md` records every source tested, its limits and the tested
response. Hourly TVL has no free source, so `scripts/collect_pool_snapshots.py`
starts our own hourly record. It writes TVL, active liquidity, tick, token
balances and cumulative fee growth to SQLite every 10 minutes. It is not
scheduled by this repo.

```bash
node services/yield-history/fetch.js
node services/yield-history/build.js
node services/yield-history/test/stats.test.js
python scripts/collect_pool_snapshots.py --once
```

## What is paper, what is the engine

`data/paper-position.json` is the deployed paper state. It is produced by
`services/paper-engine/run.js`, not by hand. The engine opens the position at
the current live ratio, applies Jakub's re-centre rule, resizes the short and
accrues fees from Orca fee growth. `js/paper-state.js` is the generated file://
mirror; `tests/paper.test.js` fails if the mirror drifts.

`data/paper-engine-state.json` and `data/paper-events.jsonl` are the gitignored
live records. The fixed -2%/+8% golden state used by the arithmetic tests is
kept in `services/paper-engine/test/fixtures/legacy-paper-state.json`. The old
mock builder was retired so a stray run cannot overwrite the live position.

`js/data.js` resolves the snapshot against the paper state. It rejects a live
field without a source or timestamp, turns an old value stale, keeps a failed
source on its labelled fallback, and records one provenance entry per displayed
input. It never overwrites a hand-entered strategy term, except live funding,
and only while "follow live funding" is on.

Live-capable: pool venue, pair and account, FART and SOL pool prices, pool TVL,
24h volume and 24h change, pool fee tier and pool-wide fee yield, Hyperliquid
FART and SOL marks, current and 7-day funding, 30-day volatility.

Input: pool deposit, entry prices, range, short notional, margin, capital,
maintenance margin, study window, observed move, tail probabilities, fee and IL
calibrations, re-centre and hedge assumptions. The paper engine treats any
reserve cash as cross margin behind the short and exports it inside margin
(reserveUsd 0), so the dashboard has no idle buffer.

Engine output: paper fees, IL, hedge PnL, re-centre cost, external top-ups,
hours below range, the re-centre log and the equity history since the engine
opened.

Mock: every tail probability and the forward fee/IL calibration used in the
projection waterfall. The scanner rows are a timestamped public snapshot, not
mock, but their fee APR is pool-wide and their liquidity denominator is TVL.

Not wired: our liquidity share by tick range (needs the position NFT) and the
vol-implied LVR in the waterfall (Jakub's decision).

The overview and the strategy lab share an Orca-style range desk (`js/range.js`):
the selected band, current-price line, entry, the 3-hour re-centre trigger and
the Hyperliquid liquidation level on one price axis, plus a position strip with
the deposit split, uncollected fees, estimated net APR, hedge cover and
liquidation distance. The lab adds draggable low/high handles, min/max price
inputs with +/- steps, preset chips and a FART/SOL versus SOL/FART quote toggle.
Everything is plain HTML/CSS from precomputed values: no chart library, no
polling, no new fetch. The tick-level liquidity histogram is still not drawn
because the repo has no on-chain tick arrays or position NFT; the panel states
that instead of inventing depth.

## The first strategy

FART/SOL concentrated LP on Orca, hedged with a FART short on Hyperliquid.

- $10,000 pool, -2%/+8% range around the **live** FART/SOL ratio, 79% FART /
  21% SOL at entry.
- $10,000 short notional, $3,333 margin (33.3% margin ratio). Maintenance is the
  backtest's `1 / (2 * leverage)` = 16.7%, not the old 5% dashboard placeholder.
- Liquidation at FART +14.3% from entry at 33% margin. Distance from now is
  measured against the Hyperliquid FART mark, not the pool price.
- The observed +22.5% one-hour move on 2025-11-26 breaches that maintenance
  buffer; the engine models the collateral top-up the backtest applies and
  labels it as an external injection. In the live cross-margin book a top-up
  draws reserve cash first and only injects outside money once that is used
  up. The backtest replay opts out of cross margin (`reserveAsMargin: false`)
  to keep parity with `POOL/backtest_strategy.py`.
- The position is opened at the live ratio on the first run. The forward net
  APR still uses the study's fee and IL calibration; the paper panel shows the
  engine's own fees, IL, hedge PnL and re-centre log.

The position terms come from Jakub's live setup notes
(`POOL/CONVERSATION_2026-10-09.md`), the Nov 2026 range study
(`POOL/optimizer/README.md`) and the rules in `POOL/backtest_strategy.py`.
Those source folders are read-only and are not part of this repo.

## The model

`js/model.js` is dependency-free and runs in the browser and in Node. It contains:

- CLMM token amounts and pool value for a concentrated range.
- Position composition from an entry state.
- Liquidation with margin ratio and maintenance margin, not a naive "3x" rule.
- Instant scenario shocks from the current price, with separate pool and
  Hyperliquid marks for the hedge.
- The annual waterfall and fee-level sensitivity.
- LVR from annual volatility and range width (`lvrPerDay`).
- Re-centre triggers, hedge coverage drift, budget split and margin plans.

`js/provenance.js` is the status contract. `js/data.js` overlays the generated
snapshot on the paper state and records one field record per displayed input.
`js/ui.js` builds the shared shell, navigation, footer and status badges on every
page. `css/terminal.css` is the single stylesheet.

## Tests

```bash
node tests/model.test.js       # identities, liquidation, projection, LVR
node tests/paper.test.js       # dashboard contract, split marks, engine mirror
node tests/presets.test.js     # presets and storage
node tests/chart.test.js       # SVG geometry
node tests/data.test.js        # overlay, freshness, rejection, split marks
node tests/pages.test.js       # links, order, provenance shell, no secrets
node tests/render.test.js      # headless Chrome DOM smoke, skips without Chrome
node tests/layout.test.js      # 1440/860/640/390 + browser controls/presets
node tests/scanner-model.test.js # scanner filters, sorting, why text, freshness
node services/scanner/test/scanner.test.js  # offline scanner gate, fixtures
node services/scanner/test/eval-live.js     # live scanner eval, network required
node services/scanner/test/measure-active-liquidity.js # TVL-basis measurement
node services/market-data/test/snapshot.test.js  # offline service gate
node services/market-data/test/eval-live.js      # live network eval
node services/yield-history/test/stats.test.js   # quantiles, AR(1), spike study
node services/yield-history/test/series.test.js  # daily/hourly joins and TVL interpolation
node services/yield-history/test/output.test.js  # committed history snapshot sanity
node services/paper-engine/test/engine.test.js   # rules, sizing, IL, top-ups
node services/paper-engine/test/state.test.js    # engine -> dashboard identity
node services/paper-engine/test/feed.test.js     # Orca parse, fee math, freshness
node services/paper-engine/test/cli.test.js      # one-command entry, offline
node services/paper-engine/test/migration.test.js # legacy migration, per-coin mm, cross margin
node services/paper-engine/test/replay.test.js   # parity with POOL/backtest_strategy.py
node services/paper-engine/test/eval-live.js     # live lane, network required
python -m unittest scripts/test_collect_pool_snapshots.py  # collector, offline
```

The browser suites use `?mock=1`, so a generated live snapshot cannot make them
flaky. The live path is covered by `tests/data.test.js` and the service evals.
The replay parity test needs `POOL_DATA_DIR` and Python; it skips cleanly when
POOL is absent. The frozen Python numbers still pin the engine when it runs.

## Structure

```
index.html, strategy.html, scanner.html, data.html
css/terminal.css                    single stylesheet, terminal design
js/provenance.js                    status contract and badges
js/live-data.js                     generated snapshot (committed)
js/yield-history.js                 generated fee-yield study (committed)
js/scanner-data.js                  generated pool-scanner snapshot (committed)
js/scanner-model.js                 scanner filters, sorting and why text
js/data.js                          overlay, fallback, derived views, ledger
js/model.js                         deterministic math
js/mock-data.js                     fallback inputs
js/paper.js                         paper engine and control mapping
js/paper-state.js                   generated mirror of data/paper-position.json
js/chart.js                         SVG charts
js/presets.js                       localStorage presets and paper override
js/ui.js                            shared shell, formatters, status helpers
js/overview.js, js/strategy.js, js/scanner.js, js/data-page.js
services/market-data/               fetch adapters, schema, CLI, tests, fixtures
services/scanner/                   HL + DEX pool screen, scoring, tests, fixtures
services/yield-history/             fee-yield study: fetch, build, stats, tests
services/paper-engine/              live paper rules, replay parity, dashboard export
scripts/collect_pool_snapshots.py   SQLite pool-state collector (not scheduled)
scripts/test_collect_pool_snapshots.py
docs/data-sources.md                tested free sources and the collect decision
contracts/                          snapshot JSON Schema and status contract
data/paper-position.json            engine-owned dashboard paper state
data/scanner-snapshot.json          committed pool-scanner audit copy
data/paper-engine-state.json        gitignored live engine state
data/paper-events.jsonl             gitignored append-only event log
tests/
variants/A, variants/B, variants/C   design references, B is the deployed look
ROADMAP.md, STATUS.md
```

## Rules

- No secrets, keys, wallet seeds or real wallet addresses in this repo or the UI.
- Public market identifiers only: token mints and pool accounts.
- Mock values stay labelled until a sourced value replaces them. Inputs stay
  labelled as inputs; they are not market data.
- Small commits. Do not push unless Jakub asks.
