/* Range desk checks: bar position, in-range flag, preset widths and the
   generated markup. No browser needed. Run: node tests/range.test.js */
const assert = require("assert");
const R = require("../js/range.js");

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps) { assert.ok(Math.abs(a - b) <= eps, "expected " + b + " got " + a); }

const LOW = 0.000928452;
const HIGH = 0.001023192;
const NOW = 0.0009406;
const ENTRY = 0.0009474;
const SOL = 57.92047629172868;

ok("pctOf maps the window ends and clamps outside it", () => {
  near(R.pctOf(10, 10, 20), 0, 1e-12);
  near(R.pctOf(20, 10, 20), 100, 1e-12);
  near(R.pctOf(15, 10, 20), 50, 1e-12);
  near(R.pctOf(5, 10, 20), 0, 1e-12);
  near(R.pctOf(25, 10, 20), 100, 1e-12);
  assert.strictEqual(R.pctOf(NaN, 10, 20), 0);
  assert.strictEqual(R.pctOf(10, 20, 20), 0);
});

ok("inRange is strict at both edges", () => {
  assert.strictEqual(R.inRange(NOW, LOW, HIGH), true);
  assert.strictEqual(R.inRange(LOW, LOW, HIGH), false);
  assert.strictEqual(R.inRange(HIGH, LOW, HIGH), false);
  assert.strictEqual(R.inRange(LOW * 0.99, LOW, HIGH), false);
  assert.strictEqual(R.inRange(HIGH * 1.01, LOW, HIGH), false);
});

ok("status reports in-range, below and above with the edge distance", () => {
  const inside = R.status(NOW, LOW, HIGH);
  assert.strictEqual(inside.inRange, true);
  assert.strictEqual(inside.side, "in");
  assert.ok(/above low/.test(inside.text), inside.text);
  assert.strictEqual(inside.nearEdge, true);

  const below = R.status(LOW * 0.98, LOW, HIGH);
  assert.strictEqual(below.inRange, false);
  assert.strictEqual(below.side, "low");
  near(below.edgePct, 0.02, 1e-9);

  const above = R.status(HIGH * 1.05, LOW, HIGH);
  assert.strictEqual(above.inRange, false);
  assert.strictEqual(above.side, "high");
  near(above.edgePct, 0.05, 1e-9);
});

ok("the preset chips carry the widths the lab expects", () => {
  assert.deepStrictEqual(
    R.PRESETS.map(p => [p.id, p.lowerPct, p.upperPct]),
    [["jakub", 2, 8], ["pm2", 2, 2], ["pm5", 5, 5], ["pm10", 10, 10], ["wide", 10, 20]]
  );
  assert.strictEqual(R.presetById("nope"), null);
});

ok("rangeFromWidths and widthsFromRange round-trip", () => {
  const r = R.rangeFromWidths(ENTRY, 2, 8);
  near(r.low, ENTRY * 0.98, 1e-15);
  near(r.high, ENTRY * 1.08, 1e-15);
  const w = R.widthsFromRange(ENTRY, r.low, r.high);
  near(w.lowerPct, 2, 1e-9);
  near(w.upperPct, 8, 1e-9);
});

ok("axisWindow contains the band, price and entry with finite padding", () => {
  const win = R.axisWindow(LOW * SOL, HIGH * SOL, NOW * SOL, ENTRY * SOL);
  assert.ok(isFinite(win.min) && isFinite(win.max));
  assert.ok(win.min < LOW * SOL && win.max > HIGH * SOL);
  assert.ok(win.min < NOW * SOL && win.max > NOW * SOL);
  assert.ok(R.pctOf(LOW * SOL, win.min, win.max) > 0);
  assert.ok(R.pctOf(HIGH * SOL, win.min, win.max) < 100);
});

ok("wider presets draw a wider band and shift its edges", () => {
  function geometry(preset) {
    const r = R.rangeFromWidths(ENTRY, preset.lowerPct, preset.upperPct);
    const win = R.axisWindow(r.low * SOL, r.high * SOL, NOW * SOL, ENTRY * SOL);
    return {
      left: R.pctOf(r.low * SOL, win.min, win.max),
      right: R.pctOf(r.high * SOL, win.min, win.max)
    };
  }
  const jakub = geometry(R.presetById("jakub"));
  const pm2 = geometry(R.presetById("pm2"));
  const pm5 = geometry(R.presetById("pm5"));
  const pm10 = geometry(R.presetById("pm10"));
  const wide = geometry(R.presetById("wide"));
  const width = g => g.right - g.left;
  assert.ok(width(pm2) < width(jakub), "±2 must be narrower than -2/+8");
  assert.ok(width(jakub) < width(pm10), "±10 must be wider than -2/+8");
  assert.ok(width(pm10) < width(wide), "the wide preset must be widest");
  assert.ok(Math.abs(pm5.left - jakub.left) > 1, "±5 must shift the band relative to -2/+8");
});

ok("quote direction and price steps stay finite", () => {
  assert.strictEqual(R.fmtQuote(NOW, "fart-sol"), "0.000941");
  assert.strictEqual(R.fmtQuote(NOW, "sol-fart"), "1,063.15");
  assert.strictEqual(R.fmtQuote(0, "sol-fart"), "n/a");
  near(R.stepPrice(0.05, 1, 0.0001), 0.0501, 1e-9);
  near(R.stepPrice(0.05, -1, 0.0001), 0.0499, 1e-9);
  assert.ok(R.stepPrice(0.00001, -1, 0.0001) > 0, "a step below zero must clamp");
});

function panel(extra) {
  return Object.assign({
    low: LOW, high: HIGH, now: NOW, entry: ENTRY, solUsd: SOL,
    quote: "fart-sol", lowerWidthPct: 2, upperWidthPct: 8,
    liqPrice: 0.1712, triggerHours: 3, recentres: [],
    interactive: true, showPresets: true,
    fartPct: 0.79, solPct: 0.21, feesUsd: 0.79, netApr: 0.343,
    hedgeCover: 1.26, liqDistance: 2.14
  }, extra || {});
}

ok("the desk renders the band, current price, events and position card", () => {
  const html = R.deskHtml(panel());
  assert.ok(/IN RANGE/.test(html));
  assert.ok(/rp-band/.test(html));
  assert.ok(/NOW \$0.05448/.test(html), "current price tag");
  assert.ok(/1\.3% above low/.test(html), "edge text");
  assert.ok(/HL liq \$0\.171/.test(html), "liquidation readout");
  assert.ok(/above the axis/.test(html), "off-scale liquidation should say so");
  assert.ok(/3h below re-centres/.test(html), "re-centre trigger legend");
  assert.ok(/Uncollected fees/.test(html));
  assert.ok(/Est\. net APR/.test(html));
  assert.ok(/34\.3%/.test(html));
  assert.ok(/rp-handle--low/.test(html) && /rp-handle--high/.test(html));
  assert.ok(/role="slider"/.test(html) && /aria-valuenow="0\.0\d+"/.test(html), "handles need slider semantics");
  assert.ok(/id="rp-low"/.test(html) && /id="rp-high"/.test(html));
  assert.ok(/data-range-preset="jakub"/.test(html));
  assert.ok(/is-active/.test(html), "Jakub preset should be active at -2/+8");
  assert.ok(/Liquidity by tick/.test(html), "the missing histogram is stated");
  assert.ok(!/NaN|undefined/.test(html), "no broken numbers");
});

ok("the lab strip can be labelled as a selected, unapplied config", () => {
  const html = R.deskHtml(panel({
    stripTitle: "Selected config / not applied",
    depositLabel: "Selected split",
    feesLabel: "Paper fees",
    feesSub: "applied position"
  }));
  assert.ok(/Selected config \/ not applied/.test(html));
  assert.ok(/Selected split/.test(html));
  assert.ok(/Paper fees/.test(html));
  assert.ok(/applied position/.test(html));
  assert.ok(!/Deposit now/.test(html));
});

ok("a read-only desk has no handles, inputs or presets", () => {
  const html = R.deskHtml(panel({ interactive: false, showPresets: false }));
  assert.ok(!/rp-handle/.test(html));
  assert.ok(!/rp-input/.test(html));
  assert.ok(!/data-range-preset/.test(html));
  assert.ok(/rp-band/.test(html));
});

ok("a past re-centre inside the window gets its own tick", () => {
  const html = R.deskHtml(panel({ recentres: [{ date: "2026-12-03", ratio: ENTRY, costUsd: 24.8 }] }));
  assert.ok(/rp-mark--recentre/.test(html));
  assert.ok(/1 past re-centre/.test(html));
  assert.ok(/2026-12-03/.test(html));
});

ok("past re-centres outside the axis are counted, not dropped", () => {
  const html = R.deskHtml(panel({ recentres: [
    { date: "2026-12-03", ratio: ENTRY, costUsd: 24.8 },
    { date: "2026-10-01", ratio: ENTRY * 3, costUsd: 22.1 }
  ] }));
  assert.strictEqual((html.match(/rp-mark--recentre/g) || []).length, 1, "only the on-axis tick is drawn");
  assert.ok(/2 past re-centres \(1 off axis\)/.test(html));
});

ok("a liquidation label near the right edge flips inside the axis", () => {
  const html = R.axisHtml(panel({
    window: { min: LOW * SOL * 0.985, max: HIGH * SOL * 1.07 },
    liqPrice: HIGH * SOL * 1.06,
    showLiqZone: true
  }));
  assert.ok(/rp-mark--liq/.test(html));
  assert.ok(/rp-mark-label--left/.test(html), "label should not overflow the right edge");
});

ok("a liquidation inside the window is drawn, not pushed off scale", () => {
  const html = R.deskHtml(panel({ liqPrice: HIGH * SOL * 1.02 }));
  assert.ok(/rp-mark--liq/.test(html));
  assert.ok(/LIQ \$/.test(html));
  assert.ok(!/above the axis/.test(html));
});

ok("the overview options fill the travelled band and shade the liquidation corridor", () => {
  const html = R.axisHtml(panel({
    window: { min: LOW * SOL * 0.985, max: HIGH * SOL * 1.09 },
    liqPrice: HIGH * SOL * 1.06,
    showOccupancy: true,
    showLiqZone: true
  }));
  assert.ok(/rp-fill/.test(html), "travelled band fill missing");
  assert.ok(/rp-liq-zone/.test(html), "liquidation corridor missing");
  assert.ok(/rp-mark--liq/.test(html), "liquidation line should stay inside the shaded corridor");
});

ok("a compact legend drops the width and NOW swatches it already shows elsewhere", () => {
  const html = R.axisHtml(panel({ compactLegend: true }));
  assert.ok(/Entry/.test(html), "entry marker still needs its legend");
  assert.ok(/HL liq/.test(html), "liquidation still needs its legend");
  assert.ok(!/rp-swatch--now/.test(html), "NOW is already tagged on the axis");
  assert.ok(!/rp-swatch--band/.test(html), "the width is already printed above the axis");
});

ok("the axis label carries the band width and the re-centre trigger", () => {
  const html = R.axisHtml(panel({ triggerHours: 3 }));
  const label = (html.match(/aria-label="([^"]+)"/) || [])[1] || "";
  assert.ok(/-2\.0% \/ \+8\.0%/.test(label), label);
  assert.ok(/3h below re-centres/.test(label), label);
  assert.ok(/Hyperliquid liquidation/.test(label), label);
});

ok("the axis is a group when interactive and an image when read-only", () => {
  const live = R.deskHtml(panel());
  assert.ok(/class="rp-axis" id="range-axis" role="group"/.test(live), "interactive axis should expose its buttons");
  const readOnly = R.deskHtml(panel({ interactive: false }));
  assert.ok(/class="rp-axis" id="range-axis" role="img"/.test(readOnly));
  const applied = R.axisHtml(panel({ axisId: null }));
  assert.ok(!/id="range-axis"/.test(applied), "the applied axis must not duplicate the desk id");
  assert.ok(/class="rp-axis" role="img"/.test(applied));
});

ok("a price-rule trigger is labelled without a 3h flag", () => {
  const html = R.deskHtml(panel({ triggerHours: null, triggerLabel: "Price trigger ±5.0% from centre" }));
  assert.ok(/Price trigger ±5\.0% from centre/.test(html));
  assert.ok(!/rp-flag/.test(html));
});

ok("out of range and missing data fail cleanly", () => {
  const out = R.deskHtml(panel({ now: LOW * 0.96 }));
  assert.ok(/OUT OF RANGE/.test(out));
  assert.ok(/below low/.test(out));
  const empty = R.deskHtml({});
  assert.ok(/Range data unavailable/.test(empty));
  assert.ok(!/NaN/.test(empty));
});

console.log("\n" + n + " range checks passed");
