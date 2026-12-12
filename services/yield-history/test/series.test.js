/* Series join gate: daily and hourly rows built from tiny fixtures with known
   answers. Run: node services/yield-history/test/series.test.js */
const assert = require("assert");
const SER = require("../lib/series.js");

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps) { assert.ok(Math.abs(a - b) <= (eps === undefined ? 1e-9 : eps), "expected " + b + " got " + a); }

const FEE = 0.0016;
const day = (iso) => Date.parse(iso + "T00:00:00Z") / 1000;

const gtDaily = [
  [day("2026-01-01"), 1, 2, 0.5, 1.5, 100000],
  [day("2026-01-02"), 1, 2, 0.5, 1.2, 50000],
  [day("2026-01-03"), 1, 2, 0.5, 1.1, 10000]
];
const llama = [
  { timestamp: "2026-01-01T03:00:00Z", tvlUsd: 1000000, apyBase: 36.5 },
  { timestamp: "2026-01-02T03:00:00Z", tvlUsd: 500000, apyBase: 0 },
  { timestamp: "2026-01-03T03:00:00Z", tvlUsd: 1000000, apyBase: 10 },
  { timestamp: "2026-01-04T03:00:00Z", tvlUsd: 1000000, apyBase: 20 }
];

ok("dailySeries joins volume to TVL and drops the in-progress day", () => {
  const rows = SER.dailySeries(gtDaily, llama, FEE, { endBefore: "2026-01-04" });
  assert.strictEqual(rows.length, 3);
  assert.strictEqual(rows[0].d, "2026-01-01");
  near(rows[0].feeYieldBase, 100000 * FEE / 1000000);
  near(rows[0].apyBase, 36.5);
  assert.strictEqual(rows[0].price, 1.5);
});

ok("dailySeries skips a day with no volume or no usable TVL", () => {
  const rows = SER.dailySeries(gtDaily, llama.concat([{ timestamp: "2026-01-05T03:00:00Z", tvlUsd: 0, apyBase: 5 }]), FEE, { endBefore: "2026-01-06" });
  assert.strictEqual(rows.length, 3);
  assert.ok(!rows.some((r) => r.d === "2026-01-05"));
});

ok("tvlAt interpolates between daily points and refuses to extrapolate", () => {
  const points = SER.llamaPoints(llama);
  near(SER.tvlAt(points, Date.parse("2026-01-01T15:00:00Z")), 750000);
  assert.strictEqual(SER.tvlAt(points, Date.parse("2025-12-31T23:00:00Z")), null);
  assert.strictEqual(SER.tvlAt(points, Date.parse("2026-01-05T00:00:00Z")), null);
});

ok("hourlySeries uses real volume and interpolated TVL", () => {
  const h = (iso, vol) => [Date.parse(iso) / 1000, 1, 1, 1, 1, vol];
  const gtHourly = [
    h("2026-01-01T12:00:00Z", 1000),
    h("2026-01-01T13:00:00Z", 2000)
  ];
  const rows = SER.hourlySeries(gtHourly, llama, FEE);
  assert.strictEqual(rows.length, 2);
  const tvl = 1000000 + (500000 - 1000000) * ((12 - 3) / 24);
  near(rows[0].tvlUsd, tvl);
  near(rows[0].feeYield, 1000 * FEE / tvl);
  near(rows[0].aprEq, rows[0].feeYield * 8760);
});

ok("hourlySeries honours a start cutoff", () => {
  const h = (iso, vol) => [Date.parse(iso) / 1000, 1, 1, 1, 1, vol];
  const rows = SER.hourlySeries([h("2026-01-01T12:00:00Z", 1000), h("2026-01-02T12:00:00Z", 1000)], llama, FEE, {
    startMs: Date.parse("2026-01-02T00:00:00Z")
  });
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].d, "2026-01-02");
});

ok("forwardLogChange measures the selected rows only", () => {
  const rows = [
    { v: 100, tvl: 1000, vol: 10 },
    { v: 50, tvl: 1100, vol: 5 },
    { v: 25, tvl: 1210, vol: 2.5 }
  ];
  near(SER.forwardLogChange(rows, (r) => r.v === 100, "tvl", 1), Math.log(1.1));
  near(SER.forwardLogChange(rows, (r) => r.v === 100, "vol", 2), Math.log(0.25));
  assert.strictEqual(SER.forwardLogChange(rows, () => false, "tvl", 1), null);
});

ok("forwardMedianRatio returns the middle ratio", () => {
  const rows = [
    { v: 1, x: 100 },
    { v: 2, x: 50 },
    { v: 3, x: 200 },
    { v: 4, x: 100 }
  ];
  near(SER.forwardMedianRatio(rows, (r) => true, "x", 1), 0.5);
});

console.log("\n" + n + " series checks passed");
