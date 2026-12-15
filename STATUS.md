# STATUS

Branch: `robot781/strategy-cleanup` (rebased on master b7aa6f0; not pushed; bot-79 merges). 2026-12-15.

## Strategy page is a step-by-step paper strategy builder
- Six steps, one per screen: Which pool? / How much? / How wide? / How much to short? / When to move? / Ready? (js/strategy.js wizard). Short question + one short line, longer explanations behind the ? reveal. Back / Next, thick rounded progress bar, "1 / 6" counter. Works at 390px and 1440px.
- Prepared defaults come from the paper-engine rules for every coin: $5,000 capital, 2/3 of capital in the pool, 3x Hyperliquid short sized to 100% of pool value, -2% / +8% range, wait 3h outside to re-centre. Per-coin config capital still comes from the paper state. This resolves the old 2.38x display: the builder now shows the configured 3x and explains in the ? panel that margin is one third of the short ("liquides sooner"). The live paper position drifted below 3x through margin top-ups and re-centres.
- Choices are chunky rounded 3D cards with solid coloured bottom edges, per-step/per-choice palette on the dark site, press animation, one column on phones. Range presets show big value + 2-3 word label; the -2%/+8% card says "Default" only (no owner name in the UI: old preset labels renamed to "Original setup" / "-2 / +8", internal ids unchanged).
- Step 6 Ready?: three coloured tiles (estimated yearly yield %/yr, price rise to liquidation %, -$ if coin jumps +50%), setup summary as compact chips, big green Start paper strategy button, clean wallet slot (placeholder only, no wallet code). Per focus: 3x default gives margin $1,111 and +14.3% liquidation on $3,333 short for every coin.
- Start paper strategy applies through YDPaper.openFromConfig (math untouched). Legacy FARTCOIN/SOL uses yd.paperState.v1; TRUMP/USDC and USELESS/SOL use per-coin yd.coinPaperState.v1 (js/presets.js get/set/clearCoinOverride). Overview applies per-coin overrides and shows LOCAL OVERRIDE on the matching card (js/overview.js, js/portfolio.js). Reset to paper book clears only the selected coin.
- Old deep dive is preserved untouched in one collapsed Details / research section (#research-details): full lab, range desk, charts, PnL waterfall, fee yield waves, liquidation safety, applied paper position, presets, tail risks, what is real/mock.
- Status pill fix (js/ui.js): masthead and footer now compute the same label and colour from UI.statusLabel/statusKind (footer-mock--live/stale/mixed), so they can no longer contradict.
- Files: js/strategy.js, js/ui.js, js/presets.js, js/overview.js, js/portfolio.js, js/range.js (preset labels only), css/terminal.css (wizard block at end), strategy.html (loads js/portfolio.js, title/meta), tests/strategy-wizard.test.js + updates to layout/pages/presets/render/portfolio tests, README.md, STATUS.md.
- Tests (all green after rebase): strategy-wizard 112 browser checks (three-coin fixture: defaults, previews, over-budget guard, start/reset persistence, TRUMP/USDC units, header/footer status match, geometry at 390/1440 with ? and Advanced open for every step), layout 27, render 16, pages 19, presets 10, portfolio 7, portfolio-render 1, range-labels 10, range 30, data 22, model 33, paper 18, chart 17, scanner-model 14; services: paper-engine engine 19, state 10, feed 8, cli 5, migration 5, market-data 15, yield-history 10/7/9, scanner 28.
- Screenshots (gitignored `shots/`): after-<coin>-step<1..6>-{1440,390}.png for fart-sol, trump-usdc, useless-sol (36 files), report-{1440,390}.json geometry (0 overflow, 0 clipped, 0 label overlaps, 0 console errors). Before shots: before-strategy-{1440,390}.png. Every step inspected by eye at both widths.
- Measurable outcome: Strategy page is 6 short screens instead of one 5,543px / 10,528px data dump; the old lab is one click away collapsed.

## Gotchas
- Do not push per project rules; bot-79 merges to master.
- Never hand-edit or commit live files from the shared checkout (`data/paper-position.json`, `js/paper-state.js`, `js/live-data.js`); the GitHub Actions paper engine commits them.
- `shots/` is gitignored; screenshots stay local.
- Headless Chrome on Windows enforces ~500px min width with `--window-size=390`; use CDP `Emulation.setDeviceMetricsOverride` for true 390px screenshots.
- `.rp-axis` class attribute is matched literally by tests; attach state via `:has()` or attributes.
- Old lab widgets live inside #research-details; browser tests that drive them open the details first.
