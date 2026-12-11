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

console.log("\n" + n + " tests passed");
