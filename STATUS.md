# STATUS

Branch: `robot781/strategy-split` (not pushed; bot-dd reviews and merges). 2026-12-15.

## Strategy wizard step 2 is the LP / Hyperliquid capital split
- Step 2 ("How much?") now splits the total between the pool and Hyperliquid: three chunky split cards ($3,750/$1,250 pool-heavy at 3x, $3,333/$1,667 default at 2x, $2,500/$2,500 even at 1x on $5,000) plus a Hyperliquid-share slider clamped to HL leverage <= 3x (HL money >= pool / 3, so minimum 25% Hyperliquid for a 3x cap). Total amount is still adjustable under Advanced ($1,000-$50,000, presets $1k/$5k/$10k).
- The short is always 100% of pool value. Leverage is short / Hyperliquid money and follows from the split; no leverage input anywhere in the wizard (removed from Advanced on step 4 too). The short step shows the 100% fixed size, the resulting leverage and a plain liquidation sentence.
- Four coloured stat tiles under the split cards: Pool, Hyperliquid, Liquidation (% price rise) and Est. yield (%/yr model). Step 6 review shows total, Pool/HL split, Short 100% at the split leverage, range and rule as compact chips.
- Per-coin maintenance margin: `mm = 0.5 / HL maxLeverage`. FARTCOIN 10x -> 5%, TRUMP 10x -> 5%, USELESS 3x -> 16.7%. The wizard reads `market.hl*MaxLeverage` from the snapshot (fallback constants in js/strategy.js, also mirrored in js/mock-data.js). Same split 3333/1667: FARTCOIN/TRUMP show +42.9% price to liquidation, USELESS shows +28.6%.
- Starting a strategy stores poolUsd 3333.33, marginUsd 1666.67, reserveUsd 0 and the coin's mm (0.05 FART/TRUMP, 1/6 USELESS). UI text stays short and chunky (Duolingo-like cards, coloured bottom edges), no owner name or "Jakub's rule" in the public UI.

## No idle reserve: all Hyperliquid cash is cross margin
- Paper engine keeps the cash bucket internally but counts it as cross margin behind the short (`worstEquity = margin + reserve + worst PnL`); top-ups draw reserve cash first and only inject outside money once it is exhausted (`fromReserveUsd` / `injectedUsd` on the topup event). Replay keeps `reserveAsMargin: false` for POOL parity.
- Dashboard export folds reserve into `marginUsd` and writes `reserveUsd: 0` (config and engine block), so the applied paper panel shows Reserve / idle $0 and leverage is short / all HL cash (default $3,333 pool / $1,667 HL = 2x).
- Wizard preview sets margin = HL money and reserve = 0 by construction; model overBudget tolerance fixed for floating point (`reserve < -1e-6`).

## Per-coin maintenance margin in the engine and dashboard
- Market-data: Hyperliquid `metaAndAssetCtxs` parser reads `asset.maxLeverage` from the meta universe; collector writes `market.hlFartMaxLeverage`, `market.hlTrumpMaxLeverage`, `market.hlUselessMaxLeverage` (schema, contract, data ledger, fixture updated). Paper-engine feed reads them into `sample.hlMaxLeverage`.
- Paper engine config: shared `mm` removed; each coin has `maxLeverage` fallback (10/10/3). `coinParams(shared, coin, maxLeverage)` sets `params.mm = 0.5 / maxLeverage` using the live snapshot value when present.
- Migration fix: maintenance margin is a risk parameter, not a position resize. An existing open state gets its per-coin `mm` / `maxLeverage` written immediately on the next tick (`risk_params_updated` event) and never schedules a resize; capital/pool/leverage changes still wait for the next re-centre (`pendingResize`, `resize_scheduled`).
- Dashboard: legacy resolve and non-legacy `stateWithLiveMarks` also apply `0.5 / maxLeverage` from the live snapshot max-leverage field immediately, with the verified per-coin fallback (10/10/3x) when the committed snapshot or paper state predates those fields (non-legacy entries without a `hlMaxLeverage` market field map by coin id). Both paths also read-time fold any legacy `reserveUsd` into `marginUsd` and zero the reserve, so existing committed states show FART 5% / TRUMP 5% / USELESS 16.7% and cross-margin liquidation/cover before the next engine tick. Data ledger notes updated (`position.mm` derived from live HL max leverage when present, labelled mock fallback otherwise, reserve note says cross margin).

## Files touched since master
- UI: js/strategy.js, css/terminal.css, js/model.js (`maintenanceMarginFor`), js/paper.js (mm propagation, reserve rounding), js/data.js (max leverage manifest, mm overlay, notes), js/portfolio.js (live max leverage overlay), js/mock-data.js, strategy.html, README.md.
- Services: services/market-data/{config.json,src/{collect,contract,schema,sources/hyperliquid}.js,test/{snapshot.test.js,eval-live.js,fixtures/hyperliquid-meta.json},README.md}; services/paper-engine/{config.json,run.js,src/{engine,feed,state,replay}.js,test/{engine,feed,state,migration}.test.js,package.json,README.md}.
- Tests: tests/{model,strategy-wizard,data,portfolio,layout}.test.js.

## Verification
- Command run: `node services/market-data/test/snapshot.test.js` -> 15 checks passed.
- Command run: `npm --prefix services/paper-engine test` -> engine 22, state 11, feed 8, cli 5, migration 6 passed; replay skips cleanly without POOL data.
- Root suites (all passed): model 34, strategy-wizard 115, paper 18, presets 10, chart 17, data 24, pages 19, render 16, layout 27, scanner-model 14, portfolio 8, portfolio-render 1, range 30, range-labels 10. Services scanner 28, yield-history stats 10 / series 7 / output 9; python script tests 5.
- Note: repo root has no package.json; commands are run per test file as listed in README.md.
- Screenshots (gitignored `shots/`, 390px wide, live page, 0 console errors):
  - `shots/split-step2-fart-390.png` wizard step 2, $3,333/$1,667 default at 2x, +42.9% liq.
  - `shots/split-step2-useless-390.png` same split on USELESS, 16.7% mm -> +28.6% liq.
  - `shots/split-step4-liq-fart-390.png` and `split-step4-liq-fart-why-390.png` short step, 5.0% mm text.
  - `shots/split-step4-liq-useless-why-390.png` USELESS 16.7% mm and +28.6% liquidation.
  - `shots/split-liq-cover-fart-390.png` applied paper position after starting the default split: margin $1,667 / 50.0%, liquidation +42.9%, hedge cover now/entry 127%, Reserve / idle $0.
- Measurable outcome: the builder now exposes the LP/HL split (3750/1250 or 2500/2500 examples on $5k), never shows an idle buffer, and all liquidation/cover numbers change with the coin's Hyperliquid max leverage (FART/TRUMP 5%, USELESS 16.7%) instead of the old shared 1/6.

## Gotchas
- Do not push per project rules; bot-dd merges to master.
- Never hand-edit or commit live files from the shared checkout (`data/paper-position.json`, `js/paper-state.js`, `js/live-data.js`); the GitHub Actions paper engine commits them. The next workflow tick after merge writes the per-coin mm and reserveUsd 0 into the live state; the dashboard also overlays live max leverage immediately.
- `shots/` is gitignored; screenshots stay local.
- Headless Chrome on Windows enforces ~500px min width with `--window-size=390`; use CDP `Emulation.setDeviceMetricsOverride` for true 390px screenshots.
- `.rp-axis` class attribute is matched literally by tests; attach state via `:has()` or attributes.
- Old lab widgets live inside #research-details; browser tests that drive them open the details first.
