/* Paper checks: node tests/paper.test.js
   data/paper-position.json is engine-owned and mirrored into js/paper-state.js
   for file:// pages. These tests keep the mirror honest and the mark-to-market
   arithmetic exact, with the fixed -2%/+8% golden state pinned as a fixture. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const M = require("../js/model.js");
const P = require("../js/paper.js");

const root = path.resolve(__dirname, "..");
// The deployed position is engine-owned; these numeric checks stay pinned to
// the fixed -2%/+8% golden state.
const liveState = JSON.parse(fs.readFileSync(path.join(root, "data", "paper-position.json"), "utf8"));
const state = JSON.parse(fs.readFileSync(path.join(root, "services", "paper-engine", "test", "fixtures", "legacy-paper-state.json"), "utf8"));
const mirror = fs.readFileSync(path.join(root, "js", "paper-state.js"), "utf8");

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

ok("js/paper-state.js is the same object as data/paper-position.json", () => {
  const m = mirror.match(/window\.YDPaperState = ([\s\S]*);\s*$/);
  assert.ok(m, "mirror is not a window.YDPaperState assignment");
  assert.deepStrictEqual(JSON.parse(m[1]), liveState);
});

ok("paper state validates", () => {
  assert.deepStrictEqual(P.validateState(state), []);
  assert.deepStrictEqual(P.validateState(liveState), []);
});

ok("the deployed paper state is engine-owned and marked live", () => {
  assert.ok(liveState.engine, "live state has no engine block");
  assert.strictEqual(liveState.engine.mode, "live");
  assert.strictEqual(liveState.engine.triggerHours, 3);
  assert.ok(["LIVE", "STALE"].indexOf(liveState.priceSource) >= 0, liveState.priceSource);
  assert.strictEqual(liveState.config.confirmHours, 3);
  near(liveState.config.rangeLow, liveState.config.entryRatio * 0.98, 1e-12);
  near(liveState.config.rangeHigh, liveState.config.entryRatio * 1.08, 1e-12);
});

ok("the deployed paper state marks to the engine equity identity", () => {
  const s = P.snapshot(liveState);
  const a = liveState.accruals || {};
  const eq = liveState.config.capitalUsd +
    (s.pool.valueUsd - liveState.config.poolUsd) +
    s.short.unrealisedPnlUsd +
    (a.feesEarnedUsd || 0) + (a.fundingReceivedUsd || 0) -
    (a.recentreCostUsd || 0) + (a.realisedPnlUsd || 0) + (a.injectedUsd || 0);
  near(s.equityUsd, eq, 0.02);
  near(s.netPnlUsd, eq - liveState.config.capitalUsd - (a.injectedUsd || 0), 0.02);
  near(s.hoursBelowRange, liveState.engine.below.hours, 1e-12);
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
  // Unrealised now includes the uncollected fees, per the snapshot definitions.
  near(s.unrealisedPnlUsd, 430.43, 0.02);
  near(s.feesEarnedUsd, 412.6, 1e-9);
  near(s.fundingReceivedUsd, 186.3, 1e-9);
  near(s.netPnlUsd, 467.94, 0.02);
  near(s.equityUsd, 15467.94, 0.02);
  near(s.netPct, 0.0312, 0.0001);
});

ok("realised and unrealised split the net PnL and reconcile exactly", () => {
  // The identity must hold for the fixed golden state, the deployed engine
  // state, and a synthetic state with collected fees, closed trades and a
  // top-up (so the future collect step cannot silently break the split).
  const collected = JSON.parse(JSON.stringify(state));
  collected.accruals.realisedPnlUsd = -120;
  collected.accruals.injectedUsd = 500;
  collected.accruals.collectedFeesUsd = 40;
  for (const st of [state, liveState, collected]) {
    const s = P.snapshot(st);
    near(s.realisedPnlUsd + s.unrealisedPnlUsd, s.netPnlUsd, 0.01);
    near(s.realisedPnlUsd,
      s.collectedFeesUsd + s.fundingReceivedUsd + s.realisedTradesPnlUsd - s.recentreCostUsd, 1e-9);
    near(s.unrealisedPnlUsd,
      s.pool.pnlUsd + s.short.unrealisedPnlUsd + s.uncollectedFeesUsd, 1e-9);
    near(s.collectedFeesUsd + s.uncollectedFeesUsd, s.feesEarnedUsd, 1e-9);
  }
  for (const st of [state, liveState]) {
    assert.strictEqual(P.snapshot(st).collectedFeesUsd, 0, "no collect step exists, collected must stay 0");
  }
  const s = P.snapshot(state);
  near(s.realisedPnlUsd, 186.3 - 148.8, 0.01);
  near(s.unrealisedPnlUsd, 412.6 - 190.88 + 208.71, 0.02);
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
  assert.strictEqual(c.liveFunding, true);
  near(c.capitalUsd, 15000, 1e-9);
  near(c.lpSharePct, 66.6667, 0.001);
  near(c.leverage, 3.000003, 0.00001);
  near(c.hedgeRatioPct, 126.624, 0.001);
  near(c.lowerWidthPct, 2, 1e-9);
  near(c.upperWidthPct, 8, 1e-9);
  near(c.feePerDayPct, 1, 1e-9);
  near(c.fundingAprPct, 11, 1e-9);
  near(c.targetMarginPct, 40, 1e-9);
  near(c.hedgeRebalancePct, 10, 1e-9);
  near(c.hedgeRebalancesPerYear, 12, 1e-9);
  near(c.avgHoursOutPerEvent, 58, 1e-9);
  assert.strictEqual(c.rule, "out");
  near(c.outOfRangePct, 0, 1e-9);
  near(c.confirmHours, 6, 1e-9);
  near(c.priceTriggerPct, 5, 1e-9);
  near(c.hoursOut, 0, 1e-9);
  assert.strictEqual(c.autoDelever, false);
});

ok("projection wrapper reproduces the paper defaults from the controls", () => {
  const p = P.projection(state);
  near(p.allocation.notionalUsd, 10000, 1e-6);
  near(p.allocation.marginUsd, 3333.33, 0.01);
  near(p.allocation.reserveUsd, 1666.67, 0.01);
  near(p.netUsd, 5137.61, 1);
  near(p.netPct, 0.34251, 0.0001);
  near(p.liq.price, 0.171192, 0.000001);
  assert.ok(p.hedge.needsRebalance);
  near(p.hedge.drift, -0.12406, 0.00001);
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
    recentreCostUsd: 24.8, avgHoursOutPerEvent: 58, targetMarginRatio: 0.4,
    hedgeRebalancePct: 0.1, hedgeRebalancesPerYear: 12, hedgeCostBps: 10, hedgeFixedCostUsd: 2,
    rule: "price", outOfRangePct: 0.03, confirmHours: 24, priceTriggerPct: 0.015,
    hoursOut: 4, autoDelever: true,
    autoDeleveredFromNotional: 10000, autoDeleveredFromCoverage: 1.266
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
  near(opened.config.baseRangeLow, state.config.baseRangeLow, 1e-12);
  near(opened.config.baseRangeHigh, state.config.baseRangeHigh, 1e-12);
  assert.strictEqual(opened.config.rule, "price");
  near(opened.config.outOfRangePct, 0.03, 1e-12);
  near(opened.config.confirmHours, 24, 1e-12);
  near(opened.config.priceTriggerPct, 0.015, 1e-12);
  near(opened.config.hoursOut, 4, 1e-12);
  assert.strictEqual(opened.config.autoDelever, true);
  const ctr = P.controls(opened);
  assert.strictEqual(ctr.rule, "price");
  near(ctr.outOfRangePct, 3, 1e-9);
  near(ctr.confirmHours, 24, 1e-9);
  near(ctr.priceTriggerPct, 1.5, 1e-9);
  near(ctr.hoursOut, 4, 1e-9);
  assert.strictEqual(ctr.autoDelever, true);
  near(s.autoDeleveredFromNotional, 10000, 1e-9);
  near(s.autoDeleveredFromCoverage, 1.266, 1e-12);
});

ok("apply must not re-base the fee and IL model", () => {
  const ctr = P.controls(state);
  const applyState = JSON.parse(JSON.stringify(state));
  applyState.config.entryRatio = applyState.marks.ratio;
  applyState.config.entryFartUsd = applyState.marks.fartUsd;
  applyState.config.entrySolUsd = applyState.marks.solUsd;
  const narrow = Object.assign({}, ctr, {
    lowerWidthPct: 1, upperWidthPct: 1,
    rule: "price", outOfRangePct: 3, confirmHours: 24, priceTriggerPct: 1.5,
    hoursOut: 4, autoDelever: true
  });
  const cfg = P.projectionConfig(applyState, narrow);
  const before = require("../js/model.js").projection(cfg);
  const opened = P.openFromConfig(state, {
    capitalUsd: cfg.capitalUsd, poolUsd: cfg.poolUsd,
    shortNotionalUsd: before.allocation.notionalUsd,
    marginUsd: before.allocation.marginUsd,
    rangeLow: cfg.rangeLow, rangeHigh: cfg.rangeHigh,
    feePerDayBase: cfg.feePerDayBase, ilPerDayBase: cfg.ilPerDayBase,
    fundingApr: cfg.fundingApr, slippagePerYearPct: cfg.slippagePerYearPct,
    otherUsd: cfg.otherUsd, recentreCostUsd: cfg.recentreCostUsd,
    avgHoursOutPerEvent: cfg.avgHoursOutPerEvent,
    hedgeRebalancePct: cfg.hedgeRebalancePct,
    hedgeRebalancesPerYear: cfg.hedgeRebalancesPerYear,
    hedgeCostBps: cfg.hedgeCostBps, hedgeFixedCostUsd: cfg.hedgeFixedCostUsd,
    targetMarginRatio: cfg.targetMarginRatio,
    rule: cfg.rule, outOfRangePct: cfg.outOfRangePct,
    confirmHours: cfg.confirmHours, priceTriggerPct: cfg.priceTriggerPct,
    hoursOut: cfg.hoursOut, autoDelever: cfg.autoDelever
  }, "2026-12-11 15:00 UTC");
  const after = P.projection(opened);
  near(after.assumptions.feePerDay, before.assumptions.feePerDay, 1e-9);
  near(after.assumptions.ilPerDay, before.assumptions.ilPerDay, 1e-9);
  near(after.assumptions.inRangePct, before.assumptions.inRangePct, 1e-9);
  near(after.assumptions.recentresPerYear, before.assumptions.recentresPerYear, 1e-9);
  near(after.netPct, before.netPct, 0.01, "post-apply projection drifted");
  assert.ok(after.netPct < 0.10, "a 1% range must not project a healthy 30% APR");
  assert.strictEqual(P.controls(opened).rule, "price");
  near(P.controls(opened).confirmHours, 24, 1e-9);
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

ok("pool and Hyperliquid marks are kept separate", () => {
  // Pool marks stay exactly as stored (the ratio is rounded to 8 significant
  // digits, so recomputing it from the two prices shifts the pool value by
  // ~1e-4 USD). Only the Hyperliquid marks move.
  const split = JSON.parse(JSON.stringify(state));
  split.marks.poolFartUsd = state.marks.fartUsd;
  split.marks.poolSolUsd = state.marks.solUsd;
  split.marks.hlFartUsd = 0.1386;
  split.marks.hlSolUsd = 70;
  const s = P.snapshot(split);
  const expected = -split.config.shortNotionalUsd * (0.1386 / split.config.entryFartUsd - 1);
  near(s.short.unrealisedPnlUsd, expected, 0.01, "short must use the HL mark");
  near(s.short.markFartUsd, 0.1386, 1e-12);
  near(s.pool.valueUsd, P.snapshot(state).pool.valueUsd, 1e-9, "pool must use the pool mark");
  const p = P.projection(split);
  near(p.liq.moveFromNow, P.snapshot(split).short.liqDistanceFromNow, 1e-9);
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
