/* Gate tests for the live feed adapters. Offline: uses the saved Orca
   response and synthetic snapshots.
   node services/paper-engine/test/feed.test.js */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const C = require("../src/clmm");
const F = require("../src/feed");

const root = path.resolve(__dirname, "../../..");
const fixture = JSON.parse(fs.readFileSync(path.join(root, "scripts/fixtures/orca-pool.json"), "utf8"));

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

ok("parses the saved Orca response without guessing decimals or orientation", () => {
  const p = F.parseOrcaPool(fixture, { baseMint: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump" });
  assert.strictEqual(p.fartIsA, false);
  assert.strictEqual(p.tokenDecimalsA, 9);
  assert.strictEqual(p.tokenDecimalsB, 6);
  assert.strictEqual(p.tokenDecimalsFart, 6);
  assert.strictEqual(p.tokenDecimalsSol, 9);
  assert.ok(p.feeGrowthFart);
  assert.ok(p.feeGrowthSol);
  assert.ok(p.poolLiquidity > 0);
  assert.ok(p.poolFeePerDay > 0 && p.poolFeePerDay < 0.01);
  assert.ok(p.poolTvlUsd > 0);
});

ok("raw liquidity reconciles the human CLMM amounts on both legs", () => {
  const p = F.parseOrcaPool(fixture, { baseMint: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump" });
  const solUsd = 57.42;
  const humanRatio = 1 / p.priceFartPerSol; // SOL per FART
  const op = C.openPosition(10000 / solUsd, humanRatio, 0.02, 0.08);
  const Lraw = C.rawLiquidityFromModel(op.L, p.tokenDecimalsA, p.tokenDecimalsB);
  const comp = C.composition(op.L, humanRatio, op.rangeLow, op.rangeHigh, solUsd);
  // Whirlpool A is SOL, B is FART; raw price is B_raw/A_raw.
  const rawPrice = Math.pow(10, p.tokenDecimalsB - p.tokenDecimalsA) / humanRatio;
  const rawLow = Math.pow(10, p.tokenDecimalsB - p.tokenDecimalsA) / op.rangeHigh;
  const rawHigh = Math.pow(10, p.tokenDecimalsB - p.tokenDecimalsA) / op.rangeLow;
  const raw = C.clmmAmounts(rawPrice, rawLow, rawHigh, Lraw);
  near(raw.fart, comp.sol * Math.pow(10, p.tokenDecimalsA), comp.sol * Math.pow(10, p.tokenDecimalsA) * 1e-9, "SOL leg");
  near(raw.sol, comp.fart * Math.pow(10, p.tokenDecimalsB), comp.fart * Math.pow(10, p.tokenDecimalsB) * 1e-9, "FART leg");
  assert.ok(Lraw > 0);
});

ok("fee growth converts Q64.64 raw fees into USD on both tokens", () => {
  const Lraw = 1e12;
  const dA = (2n ** 64n) / 1000000n;
  const dB = (2n ** 64n) / 1000000n;
  const f = C.feesFromFeeGrowth(Lraw, String(dA), String(dB), 9, 6, "0", "0", 50, 0.05);
  near(f.feesAUsd, 0.05, 1e-12);
  near(f.feesBUsd, 0.05, 1e-12);
  near(f.totalUsd, 0.10, 1e-12);
});

ok("the pool-yield fallback is our verified share of real pool fees", () => {
  const fee = C.feesFromPoolYield(1e12, 4e12, 0.00025, 400000, 24);
  near(fee, 0.00025 * 400000 * 0.25, 1e-12);
});

function snapshot(opts) {
  const now = opts.now;
  const field = (value, status, ageMs, source) => ({
    value,
    status: status || "live",
    source: source || "Test source",
    fetchedAt: new Date(now - (ageMs || 0)).toISOString(),
    maxAgeMs: 300000
  });
  return {
    schema: "yd.market-snapshot/1",
    generatedAt: new Date(now).toISOString(),
    fields: {
      "market.fartUsd": field(0.05),
      "market.solUsd": field(50),
      "market.hlFartUsd": field(0.0499, "live", 0, "Hyperliquid metaAndAssetCtxs"),
      "market.hlFartMaxLeverage": field(10, "live", 0, "Hyperliquid metaAndAssetCtxs"),
      "market.hlSolUsd": field(50.1),
      "market.poolFeePerDay": field(0.00025),
      "market.poolTvlUsd": field(400000)
    },
    errors: [],
    warnings: []
  };
}

ok("marks are read only when they are fresh enough to tick on", () => {
  const now = Date.parse("2026-12-12T10:00:00.000Z");
  const m = F.readMarks(snapshot({ now }), { now, maxStaleMs: 15 * 60000 });
  near(m.fartUsd, 0.05, 1e-12);
  near(m.solUsd, 50, 1e-12);
  near(m.hlFartUsd, 0.0499, 1e-12);
  assert.strictEqual(m.maxLeverage, 10);
  assert.strictEqual(m.status, "live");
  assert.throws(() => F.readMarks(snapshot({ now }), { now: now + 20 * 60000, maxStaleMs: 15 * 60000 }), /minutes old/);
});

ok("a stale status is surfaced, not silently treated as live", () => {
  const now = Date.parse("2026-12-12T10:00:00.000Z");
  const snap = snapshot({ now });
  snap.fields["market.fartUsd"].status = "stale";
  const m = F.readMarks(snap, { now, maxStaleMs: 15 * 60000 });
  assert.strictEqual(m.status, "stale");
});

ok("the generated live script parses", () => {
  const live = F.readLiveSnapshot(path.join(root, "js/live-data.js"));
  assert.ok(live.fields["market.fartUsd"]);
  assert.ok(live.fields["market.solUsd"]);
  assert.ok(live.fields["market.hlFartUsd"]);
});

ok("a failed refresh command is reported, not thrown", () => {
  const res = F.refreshMarketData(["node", "-e", "process.exit(3)"], root, 5000);
  assert.strictEqual(res.ok, false);
  assert.ok(/exit 3/.test(res.error));
});

console.log("\n" + n + " paper feed checks passed");
