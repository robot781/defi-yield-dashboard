/* Gate tests: node tests/model.test.js
   No dependencies. Asserts the identities the dashboard depends on. */
const assert = require("assert");
const M = require("../js/model.js");
const mock = require("../js/mock-data.js");

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

const P = mock.position;
const pos = M.makePosition({
  poolUsd: P.poolUsd,
  entryRatio: P.entryRatio,
  entryFartUsd: P.entryFartUsd,
  entrySolUsd: P.entrySolUsd,
  rangeLow: P.rangeLow,
  rangeHigh: P.rangeHigh
});

ok("pool value at entry equals the deposited $10,000", () => {
  near(M.poolValueUsd(pos, P.entryRatio, P.entrySolUsd), 10000, 1e-6);
});

ok("-2%/+8% range starts 79% FART / 21% SOL (matches Jakub's live setup)", () => {
  const c = M.composition(pos, P.entryRatio, P.entrySolUsd);
  near(c.fartPct, 0.79, 0.005, "FART share");
  near(c.solPct, 0.21, 0.005, "SOL share");
});

ok("CLMM value is continuous across the range edges", () => {
  const eps = 1e-9;
  near(M.clmmValueSol(P.rangeLow - eps, P.rangeLow, P.rangeHigh, 1),
       M.clmmValueSol(P.rangeLow + eps, P.rangeLow, P.rangeHigh, 1), 1e-6);
  near(M.clmmValueSol(P.rangeHigh - eps, P.rangeLow, P.rangeHigh, 1),
       M.clmmValueSol(P.rangeHigh + eps, P.rangeLow, P.rangeHigh, 1), 1e-6);
});

ok("short is liquidated at FART +26.98% with 33.3% margin and 5% maintenance", () => {
  const L = M.liquidation(P.shortNotional, P.margin, P.mm);
  near(L.liqMove, (1 + P.margin / P.shortNotional) / 1.05 - 1, 1e-12);
  near(L.liqMove * 100, 26.98, 0.01);
});

ok("2025-11-26 +22.5% hour survives at 33% margin but not at 25%", () => {
  assert.ok(M.hedgeBuffer(1 / 3, 0.225, P.mm) > 0, "33% margin should survive");
  assert.ok(M.hedgeBuffer(0.25, 0.225, P.mm) < 0, "25% margin should be liquidated");
  near(M.hedgeBuffer(0.4, 0.225, P.mm), 0.114, 0.001);
});

const simCfg = (fartMove, solMove) => ({
  baseFartUsd: mock.market.fartUsd, baseSolUsd: mock.market.solUsd,
  entryFartUsd: P.entryFartUsd,
  fartMove: fartMove, solMove: solMove,
  shortNotional: P.shortNotional, margin: P.margin, mm: P.mm
});

ok("scenario with zero moves is exactly flat", () => {
  near(M.scenario(pos, simCfg(0, 0)).pnl, 0, 1e-6);
});

ok("a +100% FART move from now liquidates and caps the loss at the margin", () => {
  const s = M.scenario(pos, simCfg(1, 0));
  assert.ok(s.liquidated);
  assert.ok(s.pnl < 0);
  near(s.buffer, 0, 1e-9);
});

ok("waterfall reproduces the calibrated LP edge ($4,940/yr) and net APR 38.3%", () => {
  const wf = M.waterfall({
    poolUsd: P.poolUsd, capitalUsd: P.capitalUsd,
    feePerDay: P.feePerDay, inRangePct: P.inRangePct, ilPerDay: P.ilPerDay,
    rebalancePerYearPct: P.rebalancePerYearPct, slippagePerYearPct: P.slippagePerYearPct,
    shortNotional: P.shortNotional, fundingApr: P.fundingApr,
    otherUsd: P.otherUsd, hedgePnlMemo: P.hedgePnlMemo
  });
  near(wf.steps[0].value, 23725, 1);
  near(wf.lpEdge, 4940, 5);
  near(wf.netBase, 5740, 5);
  near(wf.netBasePct, 0.383, 0.002);
  near(wf.netRealisedPct, 0.783, 0.002);
});

ok("breakeven fee level is about 0.79%/day", () => {
  const wf = M.waterfall({
    poolUsd: P.poolUsd, capitalUsd: P.capitalUsd,
    feePerDay: P.feePerDay, inRangePct: P.inRangePct, ilPerDay: P.ilPerDay,
    rebalancePerYearPct: P.rebalancePerYearPct, slippagePerYearPct: P.slippagePerYearPct,
    shortNotional: P.shortNotional, fundingApr: P.fundingApr,
    otherUsd: P.otherUsd, hedgePnlMemo: 0
  });
  near(wf.breakevenFeePerDay, 0.00792, 0.0001);
});

ok("fee sensitivity is monotonic and negative below breakeven", () => {
  const base = {
    poolUsd: P.poolUsd, capitalUsd: P.capitalUsd, inRangePct: P.inRangePct,
    ilPerDay: P.ilPerDay, rebalancePerYearPct: P.rebalancePerYearPct,
    slippagePerYearPct: P.slippagePerYearPct, shortNotional: P.shortNotional,
    fundingApr: P.fundingApr, otherUsd: P.otherUsd
  };
  const a = M.netAtFee(base, 0.005);
  const b = M.netAtFee(base, 0.01);
  const c = M.netAtFee(base, 0.015);
  assert.ok(a < b && b < c, "net APR should rise with fee level");
  assert.ok(a < 0, "0.5%/day should be negative");
});

ok("current composition is FART-heavy after the ratio fell", () => {
  const c = M.composition(pos, mock.market.ratio, mock.market.solUsd);
  assert.ok(c.fartPct > 0.9, "FART share now should exceed 90%");
});

// --- engine additions: liquidation, allocation, triggers, projections ---------

// Fixed -2%/+8% golden state, kept as a fixture so the model identities stay
// pinned while the deployed paper position moves with the live ratio.
const paper = require("../services/paper-engine/test/fixtures/legacy-paper-state.json");

function baseCfg(overrides) {
  const c = paper.config;
  const p = M.makePosition(c);
  const e = M.composition(p, c.entryRatio, c.entrySolUsd);
  return Object.assign({
    capitalUsd: c.capitalUsd, poolUsd: c.poolUsd,
    entryRatio: c.entryRatio, entrySolUsd: c.entrySolUsd, entryFartUsd: c.entryFartUsd,
    rangeLow: c.rangeLow, rangeHigh: c.rangeHigh,
    markFartUsd: paper.marks.fartUsd, markSolUsd: paper.marks.solUsd, markRatio: paper.marks.ratio,
    hedgeRatio: c.shortNotionalUsd / e.fartUsd,
    leverage: c.shortNotionalUsd / c.marginUsd, mm: c.mm,
    feePerDayBase: c.feePerDayBase, ilPerDayBase: c.ilPerDayBase,
    baseRangeLow: c.baseRangeLow, baseRangeHigh: c.baseRangeHigh,
    baseInRangePct: c.baseInRangePct, avgHoursOutPerEvent: c.avgHoursOutPerEvent,
    slippagePerYearPct: c.slippagePerYearPct, otherUsd: c.otherUsd,
    fundingApr: c.fundingApr, recentreCostUsd: c.recentreCostUsd,
    rule: "out", outOfRangePct: 0, hoursOut: 0, confirmHours: 6, priceTriggerPct: 0.05,
    targetMarginRatio: c.targetMarginRatio, observedMaxHourMove: c.observedMaxHourMove,
    autoDelever: false
  }, overrides);
}

ok("liquidation price helper matches the paper config (+26.98% from entry)", () => {
  const price = M.liquidationPrice(P.entryFartUsd, P.shortNotional, P.margin, P.mm);
  near(price, 0.171192, 0.000001);
  near(price / P.entryFartUsd - 1, 0.26984, 0.00001);
});

ok("distance to liquidation from today's mock mark is +29.69%", () => {
  const d = M.liqDistance(mock.market.fartUsd, P.entryFartUsd, P.shortNotional, P.margin, P.mm);
  near(d.moveFromNow, 0.296909, 0.00001);
});

ok("a +22.5% hour needs a 28.6% margin ratio, so max leverage is 3.49x", () => {
  near(M.requiredMarginRatio(0.225, P.mm), 0.28625, 1e-9);
  near(M.maxLeverageForMove(0.225, P.mm), 3.49345, 0.00001);
  assert.ok(M.maxLeverageForMove(0.225, P.mm) < 4, "a 4x short does not survive the observed hour");
});

ok("maintenance margin helper follows Hyperliquid 0.5 / maxLeverage per market", () => {
  near(M.maintenanceMarginFor(10), 0.05, 1e-12);
  near(M.maintenanceMarginFor(3), 1 / 6, 1e-12);
  near(M.maintenanceMarginFor(40), 0.0125, 1e-12);
  assert.strictEqual(M.maintenanceMarginFor(0), null);
  assert.strictEqual(M.maintenanceMarginFor("x"), null);
});

ok("allocation reproduces the paper config: $10k LP, $10k short, $3,333 margin", () => {
  const a = M.allocation(baseCfg());
  near(a.entryFartLegUsd, 7897.39, 0.5);
  near(a.entryFartPct, 0.79, 0.005);
  near(a.notionalUsd, 10000, 1e-6);
  near(a.marginUsd, 3333.33, 0.01);
  near(a.reserveUsd, 1666.67, 0.01);
  near(a.marginRatio, 1 / 3, 1e-6);
  near(a.liqMove, 0.26984, 0.00001);
  assert.ok(!a.overBudget);
});

ok("allocation flags an over-budget split instead of hiding it", () => {
  const a = M.allocation(baseCfg({ capitalUsd: 12000, leverage: 2 }));
  near(a.marginUsd, 5000, 1e-6);
  near(a.reserveUsd, -3000, 1e-6);
  assert.ok(a.overBudget, "reserve below zero must be flagged");
});

ok("re-centre rule: in range does not trigger", () => {
  const r = M.recenterState({
    ratio: 0.0021, rangeLow: 0.00208, rangeHigh: 0.0023,
    rule: "out", outOfRangePct: 0, hoursOut: 12, confirmHours: 6
  });
  assert.ok(r.inRange);
  assert.ok(!r.triggered);
  assert.strictEqual(r.reason, "In range");
});

ok("re-centre rule: out 0.5% for 7h triggers, 3h only pends", () => {
  const low = 0.00208;
  const ratio = low * 0.995;
  const fired = M.recenterState({
    ratio, rangeLow: low, rangeHigh: 0.0023,
    rule: "out", outOfRangePct: 0.0025, hoursOut: 7, confirmHours: 6
  });
  assert.ok(fired.triggered);
  assert.strictEqual(fired.side, "low");
  near(fired.outPct, 0.005, 1e-9);
  const pending = M.recenterState({
    ratio, rangeLow: low, rangeHigh: 0.0023,
    rule: "out", outOfRangePct: 0.0025, hoursOut: 3, confirmHours: 6
  });
  assert.ok(!pending.triggered);
  assert.ok(pending.pending);
});

ok("re-centre rule: price trigger fires on a 6% move from center", () => {
  const low = 0.00208;
  const high = 0.0023;
  const center = Math.sqrt(low * high);
  const r = M.recenterState({
    ratio: center * 1.06, rangeLow: low, rangeHigh: high,
    rule: "price", priceTriggerPct: 0.05
  });
  assert.ok(r.triggered, "6% from center should pass a 5% trigger");
});

ok("narrower range doubles fee and IL per day and cuts time in range", () => {
  const base = baseCfg();
  const half = baseCfg({
    rangeLow: base.entryRatio * 0.99,
    rangeHigh: base.entryRatio * 1.04
  });
  const a0 = M.assumptions(base);
  const a1 = M.assumptions(half);
  near(a0.feePerDay, 0.01, 1e-9);
  near(a1.feePerDay / a0.feePerDay, 2, 0.02);
  near(a1.ilPerDay / a0.ilPerDay, 2, 0.02);
  assert.ok(a1.inRangePct < a0.inRangePct, "narrow range should spend less time in range");
  assert.ok(a1.recentresPerYear > a0.recentresPerYear, "narrow range should re-centre more");
});

ok("wider range lowers risk and fee intensity", () => {
  const base = baseCfg();
  const wide = baseCfg({
    rangeLow: base.entryRatio * 0.9,
    rangeHigh: base.entryRatio * 1.2
  });
  const a0 = M.assumptions(base);
  const a1 = M.assumptions(wide);
  assert.ok(a1.inRangePct > a0.inRangePct);
  assert.ok(a1.feePerDay < a0.feePerDay);
  assert.ok(a1.recentresPerYear < a0.recentresPerYear);
});

ok("re-centre count derives from out-of-range time and episode length", () => {
  const a = M.assumptions(baseCfg());
  near(a.outOfRangePct, 0.35, 1e-9);
  near(a.recentresPerYear, 365 * 24 * 0.35 / 64, 1e-6);
});

ok("margin plan prices the top-up to 40% and shows reserve cover", () => {
  const p = M.projection(baseCfg());
  near(p.plan.topUpUsd, 666.67, 0.01);
  assert.ok(p.plan.topUpCovered, "the $1,667 reserve covers a $667 top-up");
  near(p.plan.requiredMarginRatioForMove, 0.28625, 1e-9);
  assert.ok(p.plan.survivesObservedMove, "33% margin survives the +22.5% hour");
});

ok("projection at the paper config nets $5,138/yr after re-centres and hedge costs", () => {
  const p = M.projection(baseCfg());
  near(p.feesUsd, 23725, 1);
  near(p.ilUsd, -17684.61, 1);
  near(p.fundingUsd, 1100, 0.01);
  near(p.rebalanceUsd, -1188.08, 0.1);
  near(p.hedgeCostUsd, -37.70, 0.02);
  near(p.netUsd, 5137.61, 1);
  near(p.netPct, 0.34251, 0.0001);
  near(p.recentresPerYear, 47.906, 0.001);
  near(p.breakevenFeePerDay, 0.008172, 0.00001);
});

ok("hedge plan finds the current coverage drift and prices a rebalance", () => {
  const p = M.projection(baseCfg());
  near(p.hedge.currentCoverage, 1.10916, 0.00001);
  near(p.hedge.targetCoverage, 1.26624, 0.00001);
  near(p.hedge.drift, -0.12406, 0.00001);
  assert.ok(p.hedge.needsRebalance, "a 12.4% drift must pass a 10% threshold");
  near(p.hedge.deltaNotional, 1416.25, 0.1);
  near(p.hedge.currentActionCostUsd, 3.42, 0.01);
  near(p.hedge.rebalancesPerYear, 12, 1e-9);
});

ok("a higher hedge threshold stops the trigger and lowers the fixed cost", () => {
  const base = M.projection(baseCfg());
  const wide = M.projection(baseCfg({ hedgeRebalancePct: 0.20 }));
  assert.ok(!wide.hedge.needsRebalance, "a 12.4% drift is inside a 20% threshold");
  assert.ok(wide.hedge.annualCostUsd < base.hedge.annualCostUsd, "fewer events should lower the fixed cost");
  assert.ok(wide.hedge.rebalancesPerYear < base.hedge.rebalancesPerYear);
});

ok("re-centre controls drive the projected count and cost", () => {
  const base = M.projection(baseCfg());
  const threshold = M.projection(baseCfg({ outOfRangePct: 0.05 }));
  assert.ok(threshold.recentresPerYear < base.recentresPerYear, "a 5% threshold must filter exits");
  const confirmed = M.projection(baseCfg({ confirmHours: 24 }));
  assert.ok(confirmed.recentresPerYear < base.recentresPerYear, "longer confirmation must reduce the count");
  const priceFast = M.projection(baseCfg({ rule: "price", priceTriggerPct: 0.02 }));
  const priceSlow = M.projection(baseCfg({ rule: "price", priceTriggerPct: 0.10 }));
  assert.ok(priceFast.recentresPerYear > priceSlow.recentresPerYear, "a smaller price trigger must fire more often");
  assert.ok(priceFast.netUsd !== base.netUsd, "the rule must reach the projection");
});

ok("projection responds to the fee slider and to range width", () => {
  const base = M.projection(baseCfg());
  const richer = M.projection(baseCfg({ feePerDayBase: 0.015 }));
  assert.ok(richer.netUsd > base.netUsd, "more fees must raise net");
  const tight = M.projection(baseCfg({
    rangeLow: baseCfg().entryRatio * 0.99,
    rangeHigh: baseCfg().entryRatio * 1.04
  }));
  assert.ok(tight.assumptions.feePerDay > base.assumptions.feePerDay, "narrow range earns more per day in range");
  assert.ok(tight.assumptions.ilPerDay > base.assumptions.ilPerDay, "and loses more per day to IL");
  assert.ok(tight.assumptions.inRangePct < base.assumptions.inRangePct, "and spends less time in range");
});

ok("PnL series is flat at the current price, in range at the edges, liquidated on a spike", () => {
  const cfg = baseCfg();
  const pos = M.makePosition(cfg);
  const series = M.pnlSeries(pos, {
    baseFartUsd: cfg.markFartUsd, baseSolUsd: cfg.markSolUsd,
    entryFartUsd: cfg.entryFartUsd, shortNotional: 10000, margin: P.margin, mm: P.mm
  }, cfg.markFartUsd * 0.5, cfg.markFartUsd * 2.5, 80);
  const flat = series.filter(s => Math.abs(s.price - cfg.markFartUsd) / cfg.markFartUsd < 0.01)[0];
  assert.ok(flat, "series should contain the current price");
  near(flat.pnl, 0, 20, "near the current mark PnL is close to zero");
  assert.ok(series.some(s => s.liquidated), "a 2.5x price spike must liquidate the short");
  const edgePrice = cfg.rangeLow * cfg.markSolUsd;
  const edge = series.filter(s => Math.abs(s.price - edgePrice) / edgePrice < 0.03)[0];
  assert.ok(edge, "series should cover the range low");
});

ok("leverage sweep: liquidation distance falls as leverage rises", () => {
  const sweep = M.leverageSweep(baseCfg(), [2, 3, 5, 10]);
  assert.strictEqual(sweep.length, 4);
  for (let i = 1; i < sweep.length; i++) {
    assert.ok(sweep[i].liqMove < sweep[i - 1].liqMove, "higher leverage must liquidate sooner");
  }
  near(sweep[3].marginRatio, 0.1, 1e-9);
});

ok("width sweep: wider range lowers out-of-range risk", () => {
  const sweep = M.widthSweep(baseCfg(), [0.025, 0.05, 0.1, 0.2]);
  assert.strictEqual(sweep.length, 4);
  for (let i = 1; i < sweep.length; i++) {
    assert.ok(sweep[i].riskPct < sweep[i - 1].riskPct, "wider range must lower out-of-range time");
    assert.ok(isFinite(sweep[i].netPct), "net APR must be finite");
  }
});

ok("vol-implied LVR is about 1.43%/day at 100% vol for the paper range", () => {
  near(M.concentration(0.98, 1.08), 41.666, 0.01);
  near(M.lvrPerDay(1, 0.98, 1.08), 0.014269, 0.000003);
  near(M.lvrPerDay(1, 0.98, 1.08) * 100, 1.427, 0.003);
  assert.strictEqual(M.lvrPerDay(-1, 0.98, 1.08), null);
  assert.strictEqual(M.lvrPerDay(1, 1.08, 0.98), null);
});

ok("a separate short entry and Hyperliquid mark move only the hedge", () => {
  const cfg = baseCfg({ entryHlFartUsd: 0.14, markHlFartUsd: 0.15 });
  const a = M.allocation(cfg);
  near(a.liqPrice, 0.14 * (1 + a.liqMove), 1e-12);
  near(a.liqDistanceFromNow, a.liqPrice / 0.15 - 1, 1e-12);
  const p = M.projection(cfg);
  near(p.liq.moveFromNow, a.liqPrice / 0.15 - 1, 1e-12);
  near(p.allocation.entryFartLegUsd, a.entryFartLegUsd, 1e-9);
});

console.log("\n" + n + " tests passed");
