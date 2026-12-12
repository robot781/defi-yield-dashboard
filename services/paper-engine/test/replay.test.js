/* Replay parity against POOL/backtest_strategy.py.
   node services/paper-engine/test/replay.test.js

   POOL is read-only and lives outside this repo. Set POOL_DATA_DIR to its
   data folder, or keep it as a sibling of the repo (../POOL/data). If the data
   is absent the test skips cleanly; the frozen Python numbers below still
   pin the engine when it does run. */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const R = require("../src/replay");

const dir = R.dataDir(process.env.POOL_DATA_DIR);
const fartFile = path.join(dir, "FARTCOINUSDT.1h.jsonl");
const solFile = path.join(dir, "SOLUSDT.1h.jsonl");
const ref = path.join(__dirname, "backtest_ref.py");
const FEE_APR = 0.30;

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

if (!fs.existsSync(fartFile) || !fs.existsSync(solFile)) {
  console.log("SKIP replay parity: POOL data not found at " + dir);
  console.log("     set POOL_DATA_DIR to the POOL/data folder to run it");
  process.exit(0);
}

// Values printed by POOL/backtest_strategy.py on 2026-12-12 for these slices.
const CASES = [
  {
    name: "30 days", start: 0, count: 721,
    frozen: { recenters: 6, fees: 94.00688585305097, costs: 18.585550580444046, pnl: -221.50892060168007, injected: 0, inFrac: 0.6291666666666667, aboveFrac: 0.3388888888888889 }
  },
  {
    name: "30 days with top-ups", start: 72, count: 721,
    frozen: { recenters: 6, fees: 119.0229382672129, costs: 30.76500839558006, pnl: -1892.40751776113, injected: 1440.094688182, inFrac: 0.5305555555555556, aboveFrac: 0.4375 }
  },
  {
    name: "full year", start: 0, count: 8784,
    frozen: { recenters: 8, fees: 131.26271650827672, costs: 21.828196862396066, pnl: 108.53856273904603, injected: 0, inFrac: 0.10155983149265627, aboveFrac: 0.8944551975407037 }
  }
];

function pythonMetrics(start, count) {
  const python = process.env.PYTHON || "python";
  const res = spawnSync(python, [ref, dir, String(start), String(count), String(FEE_APR)], {
    encoding: "utf8",
    timeout: 120000
  });
  if (res.error && res.error.code === "ENOENT") return { skip: true, reason: "python not found" };
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error("backtest_ref.py exited " + res.status + ": " + (res.stderr || ""));
  return JSON.parse(res.stdout);
}

for (const testCase of CASES) {
  ok("replay " + testCase.name + ": the engine matches POOL/backtest_strategy.py", () => {
    const ours = R.runReplay({ dataDir: dir, start: testCase.start, count: testCase.count, feeApr: FEE_APR });
    const frozen = testCase.frozen;
    assert.strictEqual(ours.metrics.recentres, frozen.recenters);
    near(ours.metrics.fees, frozen.fees, 1e-6, "fees");
    near(ours.metrics.costs, frozen.costs, 1e-6, "costs");
    near(ours.metrics.pnl, frozen.pnl, 1e-6, "pnl");
    near(ours.metrics.injected, frozen.injected, 1e-6, "injected");
    near(ours.metrics.inFrac, frozen.inFrac, 1e-9, "in-range fraction");
    near(ours.metrics.aboveFrac, frozen.aboveFrac, 1e-9, "above-range fraction");

    const py = pythonMetrics(testCase.start, testCase.count);
    if (py.skip) {
      console.log("     (python unavailable: " + py.reason + "; frozen values still checked)");
      return;
    }
    assert.strictEqual(py.recenters, ours.metrics.recentres, "re-centre count drifted");
    near(py.fees, ours.metrics.fees, 1e-6, "fees vs python");
    near(py.costs, ours.metrics.costs, 1e-6, "costs vs python");
    near(py.pnl, ours.metrics.pnl, 1e-6, "pnl vs python");
    near(py.injected, ours.metrics.injected, 1e-6, "injected vs python");
    near(py.in_frac, ours.metrics.inFrac, 1e-9, "in-range fraction vs python");
    near(py.above_frac, ours.metrics.aboveFrac, 1e-9, "above-range fraction vs python");
  });
}

ok("the replay is deterministic", () => {
  const a = R.runReplay({ dataDir: dir, start: 0, count: 721, feeApr: FEE_APR });
  const b = R.runReplay({ dataDir: dir, start: 0, count: 721, feeApr: FEE_APR });
  assert.deepStrictEqual(a.metrics, b.metrics);
});

console.log("\n" + n + " paper replay parity checks passed");
