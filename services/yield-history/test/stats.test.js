/* Statistics gate for the fee-yield study. Pure inputs, known answers.
   Run: node services/yield-history/test/stats.test.js */
const assert = require("assert");
const S = require("../lib/stats.js");

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps) { assert.ok(Math.abs(a - b) <= (eps === undefined ? 1e-9 : eps), "expected " + b + " got " + a); }

function lcg(seed) {
  let s = seed >>> 0;
  return function () {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

ok("quantile interpolates linearly and ignores non-finite values", () => {
  near(S.quantile([1, 2, 3, 4, 5], 0.5), 3);
  near(S.quantile([1, 2, 3, 4], 0.5), 2.5);
  near(S.quantile([0, 10, NaN, 20], 0.1), 2);
  assert.ok(Number.isNaN(S.quantile([], 0.5)));
});

ok("summary reports p10, median and p90", () => {
  const s = S.summary([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.strictEqual(s.n, 10);
  near(s.p50, 5.5);
  near(s.p10, 1.9);
  near(s.p90, 9.1);
  assert.strictEqual(S.summary([NaN, "x"]).n, 0);
});

ok("shareAtLeast counts at the threshold, not above it", () => {
  near(S.shareAtLeast([1, 2, 3, 4], 3), 0.5);
  near(S.shareAtLeast([1, 2], 99), 0);
});

ok("topShare reports the mass carried by the largest values", () => {
  near(S.topShare([5, 3, 1, 1], 2), 8 / 10);
  assert.ok(Number.isNaN(S.topShare([0, 0], 1)));
});

ok("corr is 1 for a rising line and NaN for a flat series", () => {
  near(S.corr([1, 2, 3, 4], [2, 4, 6, 8]), 1);
  assert.ok(Number.isNaN(S.corr([1, 1, 1], [1, 2, 3])));
});

ok("logAr1 recovers the phi of a simulated AR(1) and its half-life", () => {
  const rand = lcg(7);
  const phi = 0.8;
  const x = [Math.log(100)];
  for (let i = 1; i < 4000; i++) x.push(phi * x[i - 1] + (rand() - 0.5) * 0.2);
  const fit = S.logAr1(x.map((v) => Math.exp(v)));
  near(fit.phi, phi, 0.03);
  near(fit.halfLife, -Math.log(2) / Math.log(fit.phi), 1e-9);
  assert.ok(fit.n > 3900);
});

ok("logAr1 refuses a half-life when phi is not inside (0, 1)", () => {
  const exploding = [1, 2, 4, 8, 16, 32].map((v) => v);
  const fit = S.logAr1(exploding);
  assert.ok(fit.phi >= 1);
  assert.strictEqual(fit.halfLife, null);
});

ok("spikeStudy measures a constructed burst decaying by half an hour later", () => {
  const volumes = [];
  for (let i = 0; i < 60; i++) volumes.push(100 + (i % 3));
  volumes[40] = 1000;
  volumes[41] = 400;
  volumes[42] = 150;
  volumes[43] = 110;
  const r = S.spikeStudy(volumes, { threshold: 1 });
  assert.ok(r.events >= 1, "spike must be found");
  assert.ok(r.halfLifeHours > 0.8 && r.halfLifeHours < 1.6, "half-life landed at " + r.halfLifeHours);
  assert.ok(r.ratios[1] < 0.8, "one hour later the excess should be mostly gone");
});

ok("volumeResiduals removes the daily level", () => {
  const volumes = [];
  for (let d = 0; d < 3; d++) for (let h = 0; h < 24; h++) volumes.push(1000 + h);
  const r = S.volumeResiduals(volumes, 24);
  assert.ok(Math.abs(r[30]) < 0.02, "same-hour volumes have a near-zero residual");
  assert.ok(r.length === 72);
});

ok("dailyMax groups by UTC day and keeps the largest", () => {
  const rows = [
    { t: Date.parse("2026-01-01T01:00:00Z"), v: 2 },
    { t: Date.parse("2026-01-01T02:00:00Z"), v: 5 },
    { t: Date.parse("2026-01-02T01:00:00Z"), v: 3 }
  ];
  const m = S.dailyMax(rows, (r) => r.v);
  assert.strictEqual(m.get("2026-01-01"), 5);
  assert.strictEqual(m.get("2026-01-02"), 3);
});

console.log("\n" + n + " stats checks passed");
