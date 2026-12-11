/* Paper engine checks: node tests/paper.test.js
   The paper state is the only live-looking object in phase 1. It is a JSON file,
   mirrored into js/paper-state.js for file:// pages. These tests keep the mirror
   honest and the mark-to-market arithmetic exact. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const M = require("../js/model.js");
const P = require("../js/paper.js");

const root = path.resolve(__dirname, "..");
const state = JSON.parse(fs.readFileSync(path.join(root, "data", "paper-position.json"), "utf8"));
const mirror = fs.readFileSync(path.join(root, "js", "paper-state.js"), "utf8");

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

ok("js/paper-state.js is the same object as data/paper-position.json", () => {
  const m = mirror.match(/window\.YDPaperState = ([\s\S]*);\s*$/);
  assert.ok(m, "mirror is not a window.YDPaperState assignment");
  assert.deepStrictEqual(JSON.parse(m[1]), state);
});

ok("paper state validates", () => {
  assert.deepStrictEqual(P.validateState(state), []);
});

ok("validateState names a broken range instead of silently pricing it", () => {
  const broken = JSON.parse(JSON.stringify(state));
  broken.config.rangeLow = broken.config.rangeHigh * 2;
  const errors = P.validateState(broken);
  assert.ok(errors.some(e => /rangeLow must be below rangeHigh/.test(e)), errors.join("; "));
});

ok("mark-to-market reproduces the paper book at the mock marks", () => {
  const s = P.snapshot(state);
  near(s.pool.valueUsd, 9809.12, 0.02);
  near(s.pool.pnlUsd, -190.88, 0.02);
  near(s.short.unrealisedPnlUsd, 208.71, 0.01);
  near(s.unrealisedPnlUsd, 17.84, 0.02);
  near(s.feesEarnedUsd, 412.6, 1e-9);
  near(s.fundingReceivedUsd, 186.3, 1e-9);
  near(s.netPnlUsd, 467.94, 0.02);
  near(s.equityUsd, 15467.94, 0.02);
  near(s.netPct, 0.0312, 0.0001);
});

ok("paper position is in range, 0.77% above the low", () => {
  const s = P.snapshot(state);
  assert.ok(s.inRange);
  near(s.toLowPct, 0.007742, 0.000001);
  near(s.toHighPct, 0.093575, 0.000001);
});

ok("liquidation and hedge cover are marked from the short entry", () => {
  const s = P.snapshot(state);
  near(s.short.liqPrice, 0.171192, 0.000001);
  near(s.short.liqDistanceFromNow, 0.296909, 0.00001);
  near(s.short.marginRatio, 1 / 3, 1e-6);
  near(s.hedgeRatio, 1.10916, 0.00001);
  near(s.short.bufferAfterObservedMove, 0.047083, 0.00001);
  assert.ok(s.short.survivesObservedMove);
});

ok("control defaults come from the paper config", () => {
  const c = P.controls(state);
  near(c.capitalUsd, 15000, 1e-9);
  near(c.lpSharePct, 66.6667, 0.001);
  near(c.leverage, 3.000003, 0.00001);
  near(c.hedgeRatioPct, 126.624, 0.001);
  near(c.lowerWidthPct, 2, 1e-9);
  near(c.upperWidthPct, 8, 1e-9);
  near(c.feePerDayPct, 1, 1e-9);
  near(c.fundingAprPct, 11, 1e-9);
  near(c.targetMarginPct, 40, 1e-9);
});

ok("projection wrapper reproduces the paper defaults from the controls", () => {
  const p = P.projection(state);
  near(p.allocation.notionalUsd, 10000, 1e-6);
  near(p.allocation.marginUsd, 3333.33, 0.01);
  near(p.allocation.reserveUsd, 1666.67, 0.01);
  near(p.netUsd, 5175.31, 1);
  near(p.netPct, 0.34502, 0.0001);
  near(p.liq.price, 0.171192, 0.000001);
});

ok("overrides move the projection without mutating the paper config", () => {
  const before = JSON.stringify(state);
  const p = P.projection(state, { leverage: 2, lpSharePct: 50 });
  near(p.allocation.notionalUsd, 7500, 1e-6);
  near(p.allocation.marginUsd, 3750, 1e-6);
  near(p.allocation.reserveUsd, 3750, 1e-6);
  assert.strictEqual(JSON.stringify(state), before);
});

ok("opening a config at today's marks starts exactly at capital", () => {
  const cfg = {
    capitalUsd: 12000, poolUsd: 8000, shortNotionalUsd: 8000, marginUsd: 4000,
    rangeLow: state.config.entryRatio * 0.97,
    rangeHigh: state.config.entryRatio * 1.05,
    feePerDayBase: 0.01, ilPerDayBase: 0.007454,
    fundingApr: 0.11, slippagePerYearPct: 0.0477, otherUsd: 300,
    recentreCostUsd: 24.8, avgHoursOutPerEvent: 64, targetMarginRatio: 0.4
  };
  const opened = P.openFromConfig(state, cfg, "2026-12-11 15:00 UTC");
  const s = P.snapshot(opened);
  near(s.equityUsd, 12000, 1e-6);
  near(s.netPnlUsd, 0, 1e-6);
  near(s.pool.valueUsd, 8000, 1e-6);
  near(s.short.unrealisedPnlUsd, 0, 1e-9);
  assert.strictEqual(opened.accruals.feesEarnedUsd, 0);
  assert.strictEqual(opened.history.length, 1);
  assert.strictEqual(opened.recentres.length, 0);
  near(opened.config.reserveUsd, 0, 1e-9);
});

ok("a stored override replaces the file only when it is structurally valid", () => {
  const stored = JSON.parse(JSON.stringify(state));
  stored.marks.fartUsd = state.marks.fartUsd * 1.01;
  assert.strictEqual(P.applyOverride(state, stored), stored);
  assert.strictEqual(P.applyOverride(state, null), state);
  assert.strictEqual(P.applyOverride(state, { schemaVersion: 99 }), state);
  assert.strictEqual(P.applyOverride(state, { schemaVersion: 1 }), state);
});

ok("history ends at the marked equity and is all mock dates", () => {
  const s = P.snapshot(state);
  const last = state.history[state.history.length - 1];
  near(last.equityUsd, s.equityUsd, 0.01);
  assert.strictEqual(state.history[0].date, "2026-10-12");
  assert.strictEqual(last.date, "2026-12-11");
  state.history.forEach(h => assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(h.date), h.date));
});

ok("paper state config matches the mock position used by the old model tests", () => {
  const mock = require("../js/mock-data.js").position;
  near(state.config.poolUsd, mock.poolUsd, 1e-9);
  near(state.config.shortNotionalUsd, mock.shortNotional, 1e-9);
  near(state.config.marginUsd, mock.margin, 0.01);
  near(state.config.entryRatio, mock.entryRatio, 1e-12);
  near(state.config.rangeLow, mock.rangeLow, 1e-12);
  near(state.config.rangeHigh, mock.rangeHigh, 1e-12);
  near(state.config.mm, mock.mm, 1e-12);
});

console.log("\n" + n + " paper checks passed");
