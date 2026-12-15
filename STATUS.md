# STATUS

Branch: `robot781/pnl-breakdown` (off origin/master, committed locally, NOT pushed). 2026-12-15.

## PnL breakdown panel ("How this is calculated")
- Collapsed-by-default `<details>` per coin card and one in the hero PnL tile, placed near the PnL numbers. Closed unless opened.
- Every line is built in `js/portfolio.js` from the same `YDPaper.snapshot` the card renders: LP pool value change (with IL and price move sublines), short price leg, closed price legs, LP fees, funding, re-centre cost, not-tracked trading fees (open/close) and gas, then Realised / Unrealised / Net / Equity checks. Each group prints its formula and subtotal.
- Cards round to whole dollars; ledger is to the cent. Any cent rounding residual is shown as a "Rounding to cents" line so subtotals add up exactly as printed.
- Realised explains the per-coin difference: it is collected fees + closed price legs + funding - re-centre cost; open legs and uncollected LP fees sit in Unrealised. No engine changes, no new fields.

## Files touched
- `js/portfolio.js`: `breakdownLedger`, `breakdownHtml`, `portfolioBreakdownLedger`, `portfolioBreakdownHtml`, `statsFromPortfolio`; hooked into `coinCardHtml` and `totalsHtml`.
- `css/terminal.css`: `.yd-calc*` styles, compact table-like ledger, monospace right-aligned values, phone-safe grid.
- `tests/pnl-breakdown.test.js`: reconciles all ledger groups to displayed realised/unrealised/net/equity for `data/paper-position.json` per coin and portfolio total, checks closed-by-default HTML, not-tracked rows, and rounding line.

## Verification
- `node tests/pnl-breakdown.test.js` (6), `tests/paper.test.js` (18), `tests/portfolio.test.js` (8), `tests/portfolio-render.test.js` (1), `tests/layout.test.js` (27), `tests/render.test.js` (16), `tests/pages.test.js` (19) all passed.
- Open-panel CDP audit: no horizontal overflow or clipped text at 1440 and 390 (all 4 details open).
- Screenshots (gitignored `shots/` in this worktree):
  - `shots/pnl-breakdown-desktop-1440.png` (all 3 coin cards open)
  - `shots/pnl-breakdown-phone-390.png` (FART card open, 390px)
  - `shots/pnl-breakdown-hero-desktop-1440.png`, `shots/pnl-breakdown-hero-phone-390.png`
  - capture script: `shots/capture-pnl.cjs`

## Reconciliation result
- No mismatched numbers in committed fixture. All per-coin and portfolio lines reconcile exactly to cents; rounding residuals (when present) are explicit.
## Gotchas
- Do not hand-edit live files (`data/paper-position.json`, `js/paper-state.js`, `js/live-data.js`); engine commits them.
- `shots/` is gitignored; screenshots stay local. Project rule: do not push anywhere; Jakub approves merge first.
- Headless Chrome needs CDP `Emulation.setDeviceMetricsOverride` for true 390px width.
