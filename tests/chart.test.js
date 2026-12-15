/* Chart geometry checks. The browser tests confirm the charts render; these
   tests confirm the numbers going into the SVG are finite and scaled.
   Run: node tests/chart.test.js */
const assert = require("assert");
const C = require("../js/chart.js");

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps) { assert.ok(Math.abs(a - b) <= eps, "expected " + b + " got " + a); }

ok("scale maps both domain ends onto the range", () => {
  const s = C.scale(10, 20, 100, 200);
  near(s(10), 100, 1e-9);
  near(s(20), 200, 1e-9);
  near(s(15), 150, 1e-9);
});

ok("scale survives a zero-width domain", () => {
  const s = C.scale(5, 5, 0, 100);
  assert.ok(isFinite(s(5)));
});

ok("linePath starts with M and joins with L", () => {
  const p = C.linePath([{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 0 }], v => v, v => v);
  assert.strictEqual(p, "M1.00 2.00 L3.00 4.00 L5.00 0.00");
});

const points = [
  { price: 0.08, pnl: -900, liquidated: false, inRange: false },
  { price: 0.12, pnl: 0, liquidated: false, inRange: true },
  { price: 0.18, pnl: -700, liquidated: true, inRange: false },
  { price: 0.22, pnl: -700, liquidated: true, inRange: false }
];

ok("PnL chart has an SVG, a range band, a liquidation marker and no NaN", () => {
  const svg = C.pnlChart({
    points,
    band: { low: 0.1, high: 0.15 },
    markers: [
      { price: 0.12, label: "NOW", kind: "current" },
      { price: 0.17, label: "LIQ", kind: "liq" }
    ]
  });
  assert.ok(svg.indexOf("<svg") === 0);
  assert.ok(/LP RANGE/.test(svg));
  assert.ok(/NOW/.test(svg));
  assert.ok(/LIQ/.test(svg));
  assert.ok(!/NaN|undefined/.test(svg));
});

ok("PnL chart splits the line where liquidation starts", () => {
  const svg = C.pnlChart({ points, band: null, markers: [] });
  const paths = svg.match(/<path /g) || [];
  assert.strictEqual(paths.length, 2, "expected one normal path and one liquidation path");
  assert.ok(svg.includes("#dc3c3d"), "liquidation segment should be red");
});

ok("empty chart data returns a labelled placeholder, not a broken SVG", () => {
  const svg = C.pnlChart({ points: [] });
  assert.ok(/No chart data/.test(svg));
  assert.ok(!/NaN/.test(svg));
});

ok("risk chart plots the current marker and finite axes", () => {
  const svg = C.riskChart({
    points: [
      { riskPct: 0.1, netPct: 0.2 },
      { riskPct: 0.3, netPct: 0.33 },
      { riskPct: 0.6, netPct: 0.25 }
    ],
    current: { riskPct: 0.35, netPct: 0.345 }
  });
  assert.ok(svg.indexOf("<svg") === 0);
  assert.ok(/CURRENT/.test(svg));
  assert.ok(!/OUT-OF-RANGE TIME/.test(svg), "axis title must not share the tick baseline");
  assert.ok(!/NaN|undefined/.test(svg));
});

ok("yield chart draws a log axis, reference lines and per-day hover titles", () => {
  const pts = [];
  for (let i = 0; i < 90; i++) {
    const d = new Date(Date.UTC(2026, 8, 13 + i)).toISOString().slice(0, 10);
    pts.push({ date: d, apr: 0.05 + 0.25 * Math.abs(Math.sin(i / 4)) });
  }
  const svg = C.yieldChart({ points: pts, p10: 0.098, p50: 0.301, p90: 0.742, width: 720, height: 260 });
  assert.ok(svg.indexOf("<svg") === 0);
  assert.ok(/median 30% APR reference/.test(svg), "median reference title");
  assert.ok(/p10 10% APR reference/.test(svg), "p10 reference title");
  assert.ok(/(10|20|50)%<\/text>/.test(svg), "percent tick labels");
  const dayTitles = svg.match(/<title>2026-/g) || [];
  assert.strictEqual(dayTitles.length, 90, "one hover title per day");
  const refTitles = svg.match(/<title>(p10|median|p90)/g) || [];
  assert.strictEqual(refTitles.length, 3, "three reference titles");
  assert.ok(/2026-09-13: [\d.]+% APR/.test(svg));
  assert.ok(!/NaN|undefined/.test(svg));
});

ok("yield chart needs two points and does not invent one", () => {
  const svg = C.yieldChart({ points: [{ date: "2026-09-13", apr: 0.3 }], p10: 0.1, p50: 0.2, p90: 0.4 });
  assert.ok(/Not enough history/.test(svg));
  assert.ok(!/NaN/.test(svg));
});

ok("chart labels are large enough to read at phone width", () => {
  const charts = [
    C.pnlChart({ points: [{ price: 0.1, pnl: 0 }, { price: 0.2, pnl: -100 }] }),
    C.riskChart({ points: [{ riskPct: 0.1, netPct: 0.2 }, { riskPct: 0.5, netPct: 0.3 }] }),
    C.equityChart({ points: [{ date: "2026-10-12", equityUsd: 15000 }, { date: "2026-12-11", equityUsd: 15500 }] })
  ];
  for (const svg of charts) {
    const sizes = [...svg.matchAll(/font-size="([\d.]+)"/g)].map(m => Number(m[1]));
    assert.ok(sizes.length > 0, "chart has no text");
    assert.ok(sizes.every(s => s >= 9.5), "chart label below 9.5 SVG units: " + Math.min(...sizes));
  }
});

ok("equity chart plots dates and the current point", () => {
  const svg = C.equityChart({
    points: [
      { date: "2026-10-12", equityUsd: 15000 },
      { date: "2026-11-01", equityUsd: 15120 },
      { date: "2026-12-11", equityUsd: 15467.94 }
    ]
  });
  assert.ok(svg.indexOf("<svg") === 0);
  assert.ok(/Oct 12/.test(svg));
  assert.ok(/Dec 11/.test(svg));
  assert.ok(/PAPER \/ MOCK HISTORY/.test(svg));
  assert.ok(!/NaN|undefined/.test(svg));
});

ok("equity chart with one point returns a labelled placeholder", () => {
  const svg = C.equityChart({ points: [{ date: "2026-12-11", equityUsd: 15000 }] });
  assert.ok(/Not enough history/.test(svg));
});

ok("equity chart labels each day once and keeps dollar ticks distinct", () => {
  const svg = C.equityChart({
    points: [
      { date: "2026-12-12", equityUsd: 14699.6 },
      { date: "2026-12-13", equityUsd: 14777.55 },
      { date: "2026-12-14", equityUsd: 14733.08 }
    ]
  });
  const texts = [...svg.matchAll(/<text[^>]*>([^<]+)<\/text>/g)].map(m => m[1]);
  const dates = texts.filter(t => /^[A-Z][a-z]{2} \d+$/.test(t));
  assert.strictEqual(dates.length, 3, "three points should get three date labels");
  assert.strictEqual(new Set(dates).size, dates.length, "date labels repeated: " + dates.join(", "));
  const dollars = texts.filter(t => /^-?\$[\d,]+$/.test(t));
  assert.strictEqual(dollars.length, 4, "four dollar gridlines expected");
  assert.strictEqual(new Set(dollars).size, dollars.length, "dollar ticks repeated: " + dollars.join(", "));
});

ok("equity spark draws a line, a baseline and a last point without axes", () => {
  const svg = C.equitySpark({
    points: [
      { date: "2026-12-12", equityUsd: 14699.6 },
      { date: "2026-12-13", equityUsd: 14777.55 },
      { date: "2026-12-14", equityUsd: 14733.08 }
    ]
  });
  assert.ok(svg.indexOf("<svg") === 0);
  assert.ok(/<path /.test(svg), "spark line missing");
  assert.ok(/<circle /.test(svg), "last point missing");
  assert.ok(/2026-12-12 to 2026-12-14/.test(svg), "aria label should carry the window");
  assert.ok(!/NaN|undefined/.test(svg));
  assert.ok(!/<text/.test(svg), "a spark should not carry axis text");
});

ok("equity spark with one point returns a labelled empty frame", () => {
  const svg = C.equitySpark({ points: [{ date: "2026-12-14", equityUsd: 14733.08 }] });
  assert.ok(/<svg/.test(svg));
  assert.ok(/Not enough paper equity history/.test(svg));
  assert.ok(!/NaN/.test(svg));
});

ok("equity chart can label the engine history instead of mock history", () => {
  const svg = C.equityChart({
    points: [{ date: "2026-12-12", equityUsd: 14699.6 }, { date: "2026-12-14", equityUsd: 14733.08 }],
    historyLabel: "PAPER / ENGINE HISTORY"
  });
  assert.ok(/PAPER \/ ENGINE HISTORY/.test(svg));
  assert.ok(!/MOCK HISTORY/.test(svg));
});

ok("axis formatters keep signs and units", () => {
  assert.strictEqual(C.usdAxis(-1234), "-$1.2k");
  assert.strictEqual(C.usdAxis(0), "$0");
  assert.strictEqual(C.pctAxis(0.345), "35%");
  assert.strictEqual(C.priceAxis(0.132), "$0.132");
  assert.strictEqual(C.priceAxis(0.05273), "$0.053");
  assert.strictEqual(C.priceAxis(57.9204), "$57.92");
});

console.log("\n" + n + " chart checks passed");
