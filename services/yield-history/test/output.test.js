/* Sanity gate for the committed js/yield-history.js snapshot. The numbers are
   generated from live public data, so this checks shape and internal
   consistency, not exact values.
   Run: node services/yield-history/test/output.test.js */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const sandbox = { window: {} };
const src = fs.readFileSync(path.resolve(__dirname, "../../../js/yield-history.js"), "utf8");
new Function("window", src)(sandbox.window);
const H = sandbox.window.YD_HISTORY;

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }

ok("the history schema and window are present", () => {
  assert.strictEqual(H.schema, "yd.yield-history/1");
  assert.ok(H.generatedAt && !Number.isNaN(Date.parse(H.generatedAt)));
  assert.ok(H.window.start < H.window.end);
  assert.ok(H.daily.length >= 60, "need at least 60 daily rows");
});

ok("daily rows are sorted, complete and carry both yields", () => {
  for (let i = 0; i < H.daily.length; i++) {
    const r = H.daily[i];
    if (i) assert.ok(r.d > H.daily[i - 1].d, "daily rows must be strictly increasing");
    assert.ok(r.volumeUsd >= 0);
    assert.ok(r.tvlUsd > 0);
    assert.ok(r.feeYieldBase >= 0);
    assert.ok(Number.isFinite(r.apyBase));
  }
  assert.strictEqual(H.daily[H.daily.length - 1].d, H.window.end);
});

ok("percentiles are ordered and positive", () => {
  for (const key of ["realized", "conservative"]) {
    const s = H.stats.daily[key];
    assert.ok(s.n === H.daily.length);
    assert.ok(s.p10 > 0 && s.p10 <= s.p50 && s.p50 <= s.p90, key + " percentiles out of order");
    assert.ok(s.p90 < 20, key + " p90 APR looks impossible");
  }
});

ok("threshold shares sit between 0 and 1 and fall as the bar rises", () => {
  const shares = H.stats.daily.shares;
  for (let i = 0; i < shares.length; i++) {
    assert.ok(shares[i].share >= 0 && shares[i].share <= 1);
    if (i) assert.ok(shares[i].share <= shares[i - 1].share, "share must fall as the threshold rises");
  }
});

ok("band days add up to the window", () => {
  const total = H.stats.daily.bands.reduce((a, b) => a + b.days, 0);
  assert.strictEqual(total, H.daily.length);
});

ok("hourly half-lives and spike study are finite and plausible", () => {
  const h = H.stats.hourly;
  assert.ok(h.n > 1000);
  assert.ok(h.yieldHalfLifeHours > 0 && h.yieldHalfLifeHours < 48);
  assert.ok(h.spikeHalfLifeHours > 0 && h.spikeHalfLifeHours < 24);
  assert.ok(h.spikeEvents > 10);
  assert.ok(h.maxAprEq >= h.aprEq.p90);
});

ok("crowding numbers are finite and the TVL-price correlation is reported", () => {
  const c = H.stats.crowding;
  for (const key of ["yieldHalfLifeDaysRealized", "yieldHalfLifeDaysProxy", "tvlGrowthCorr1d", "tvlGrowthCorr3d", "tvlPriceCorr"]) {
    assert.ok(Number.isFinite(c[key]), key + " is not finite");
  }
  assert.ok(c.yieldHalfLifeDaysRealized > 0 && c.yieldHalfLifeDaysRealized < 30);
});

ok("current yield is inside the window distribution", () => {
  const cur = H.stats.daily.current;
  assert.ok(cur.realizedApr >= 0);
  assert.ok(cur.percentile >= 0 && cur.percentile <= 1);
  const min = Math.min.apply(null, H.daily.map((r) => r.apyBase / 100));
  const max = Math.max.apply(null, H.daily.map((r) => r.apyBase / 100));
  assert.ok(cur.realizedApr >= min && cur.realizedApr <= max);
});

ok("the file carries no mock or placeholder numbers", () => {
  assert.ok(!/MOCK|mock|placeholder|undefined|NaN/.test(src));
});

console.log("\n" + n + " output checks passed");
