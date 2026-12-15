/* Range bar label geometry in a real browser: no text inside the bar, no
   overlapping labels, nothing outside the axis horizontally or clipped by the
   card, and the liquidation row clears the short summary. Exercises the real
   data shape plus forced edge cases. Run: node tests/range-labels.test.js
   (skips if Chrome is not installed) */
"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const { pathToFileURL } = require("url");

const root = path.resolve(__dirname, "..");
const candidates = [
  process.env.CHROME,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium"
].filter(Boolean);
const chrome = candidates.find((p) => fs.existsSync(p));

if (!chrome) {
  console.log("SKIP range label geometry: no Chrome binary found");
  process.exit(0);
}

const legacy = JSON.parse(fs.readFileSync(path.join(root, "services/paper-engine/test/fixtures/legacy-paper-state.json"), "utf8"));
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

const LOW = 0.000928;
const HIGH = 0.001023;
const ENTRY = 0.000947;
const SOL = 55.2;

function fixture(nowRatio, liqRatio) {
  const st = JSON.parse(JSON.stringify(legacy));
  const cfg = st.config;
  cfg.rangeLow = LOW;
  cfg.rangeHigh = HIGH;
  cfg.entryRatio = ENTRY;
  cfg.entrySolUsd = SOL;
  cfg.entryFartUsd = ENTRY * SOL;
  const liqPrice = liqRatio * SOL;
  const factor = (1 + cfg.marginUsd / cfg.shortNotionalUsd) / (1 + cfg.mm);
  cfg.entryHlFartUsd = liqPrice / factor;
  st.marks = Object.assign({}, st.marks, {
    solUsd: SOL,
    ratio: nowRatio,
    fartUsd: nowRatio * SOL,
    hlFartUsd: nowRatio * SOL,
    source: "Test fixture"
  });
  st.asOf = "2026-12-15 07:45 UTC";
  st.marks.asOf = st.asOf;
  st.priceSource = "MOCK";
  return st;
}

const cases = [
  { name: "now at range high, liquidation just above it", now: HIGH * 0.9998, liq: HIGH * 1.02 },
  { name: "liquidation near the bar's right edge", now: ENTRY, liq: HIGH * 1.13 },
  { name: "now near range low", now: LOW * 1.003, liq: HIGH * 1.02 },
  { name: "out of range above high, now pinned right", now: HIGH * 1.22, liq: HIGH * 1.02 },
  { name: "out of range below low, now pinned left", now: LOW * 0.97, liq: HIGH * 1.02 }
];

const GEOMETRY = "(function () {" +
  "var out = [];" +
  "document.querySelectorAll('.rp-axis').forEach(function (axis) {" +
  "  var ar = axis.getBoundingClientRect();" +
  "  var card = axis.closest('.yd-coin-card');" +
  "  var cr = card ? card.getBoundingClientRect() : null;" +
  "  var labels = Array.prototype.slice.call(axis.parentNode.querySelectorAll('.rp-limit, .rp-now-tag, .rp-entry-tag, .rp-mark-label'));" +
  "  var boxes = labels.map(function (el) {" +
  "    var r = el.getBoundingClientRect();" +
  "    return { cls: el.className, text: el.textContent.trim(), l: r.left, r: r.right, t: r.top, b: r.bottom };" +
  "  });" +
  "  var overlaps = [];" +
  "  for (var i = 0; i < boxes.length; i++) for (var j = i + 1; j < boxes.length; j++) {" +
  "    var a = boxes[i], b = boxes[j];" +
  "    if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) overlaps.push(a.text + ' x ' + b.text);" +
  "  }" +
  "  var outsideAxis = boxes.filter(function (b) { return b.l < ar.left - 1 || b.r > ar.right + 1; }).map(function (b) { return b.text; });" +
  "  var outsideCard = cr ? boxes.filter(function (b) { return b.l < cr.left - 1 || b.r > cr.right + 1 || b.t < cr.top - 1 || b.b > cr.bottom + 1; }).map(function (b) { return b.text; }) : [];" +
  "  var inBar = boxes.filter(function (b) { return b.t < ar.bottom - 1 && b.b > ar.top + 1 && b.l < ar.right && b.r > ar.left; }).map(function (b) { return b.text; });" +
  "  var shortEl = card ? card.querySelector('.yd-short-line') : null;" +
  "  var band = axis.querySelector('.rp-band');" +
  "  var br = band ? band.getBoundingClientRect() : null;" +
  "  var bandGaps = br ? { left: br.left - ar.left, right: ar.right - br.right } : null;" +
  "  out.push({" +
  "    labels: boxes.map(function (b) { return b.cls + '|' + b.text; })," +
  "    overlaps: overlaps, outsideAxis: outsideAxis, outsideCard: outsideCard, inBar: inBar," +
  "    liqMarks: axis.querySelectorAll('.rp-mark--liq').length," +
  "    liqZones: axis.querySelectorAll('.rp-liq-zone').length," +
  "    liqLabels: axis.parentNode.querySelectorAll('.rp-mark-label').length," +
  "    shortText: shortEl ? shortEl.textContent.trim() : null," +
  "    bandGaps: bandGaps" +
  "  });" +
  "});" +
  "var pre = document.createElement('pre');" +
  "pre.id = 'label-geometry';" +
  "pre.textContent = JSON.stringify(out);" +
  "document.body.appendChild(pre);" +
"})();";

let tempIndex = 0;
function render(state, width) {
  const file = path.join(root, "yd-range-labels-fixture-" + process.pid + "-" + (tempIndex++) + ".html");
  const injection = '<script>window.YDPaperState = ' + JSON.stringify(state) + ';</script>';
  let page = html.replace('<script src="js/data.js"></script>', injection + '\n  <script src="js/data.js"></script>');
  page = page.replace('<script src="js/overview.js"></script>',
    '<script src="js/overview.js"></script>\n  <script>' + GEOMETRY + "</script>");
  fs.writeFileSync(file, page, "utf8");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "yd-range-labels-"));
  let dom;
  try {
    dom = execFileSync(chrome, [
      "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
      "--user-data-dir=" + profile, "--virtual-time-budget=3000",
      "--window-size=" + width + ",1600",
      "--dump-dom", pathToFileURL(file).href + "?mock=1"
    ], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 45000 });
  } finally {
    try { fs.unlinkSync(file); } catch (e) { /* already gone */ }
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (e) { /* Windows may hold it briefly */ }
  }
  const m = dom.match(/<pre id="label-geometry">([\s\S]*?)<\/pre>/);
  assert.ok(m, "geometry probe missing from rendered page");
  const body = m[1]
    .replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  const data = JSON.parse(body);
  assert.ok(data.length > 0, "no range axis rendered");
  return data[0];
}

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }

for (const width of [390, 1440]) {
  for (const c of cases) {
    const data = render(fixture(c.now, c.liq), width);
    const where = c.name + " at " + width + "px";
    ok("range labels never overlap, clip or enter the bar: " + where, () => {
      const texts = data.labels;
      assert.ok(texts.some(t => /rp-limit-label|^rp-limit/.test(t) || /Range low/.test(t)), "range low missing: " + texts.join(" | "));
      assert.ok(texts.some(t => /Range high/.test(t)), "range high missing: " + texts.join(" | "));
      assert.ok(texts.some(t => /^rp-now-tag\|NOW 0\.\d{6} /.test(t)), "NOW label missing: " + texts.join(" | "));
      assert.ok(texts.some(t => /^rp-entry-tag\|Entry 0\.\d{6} /.test(t)), "Entry label missing: " + texts.join(" | "));
      assert.ok(!texts.some(t => /Short liq|rp-mark-label/.test(t)), "liquidation label must stay off the overview bar: " + texts.join(" | "));
      assert.ok(texts.every(t => t.indexOf("$") === -1), "USD price leaked into pool card: " + texts.join(" | "));
      assert.strictEqual(data.liqMarks, 0, "no dashed liquidation line on the overview bar");
      assert.strictEqual(data.liqZones, 0, "no liquidation zone shading on the overview bar");
      assert.strictEqual(data.liqLabels, 0, "no liquidation label on the overview bar");
      assert.ok(/^Hyperliquid short: price \$[0-9.]+, liquidation \$[0-9.]+ \([+-]?\d+%\)$/.test(data.shortText || ""), "short summary line missing: " + data.shortText);
      assert.ok(data.bandGaps && Math.abs(data.bandGaps.left - data.bandGaps.right) < 1.5, "range band should sit centered in the axis: " + JSON.stringify(data.bandGaps));
      assert.deepStrictEqual(data.overlaps, [], "overlapping labels: " + data.overlaps.join(", "));
      assert.deepStrictEqual(data.outsideAxis, [], "labels outside axis horizontally: " + data.outsideAxis.join(", "));
      assert.deepStrictEqual(data.outsideCard, [], "labels outside card: " + data.outsideCard.join(", "));
      assert.deepStrictEqual(data.inBar, [], "text drawn inside the range bar: " + data.inBar.join(", "));
    });
  }
}

console.log("\n" + n + " range label geometry checks passed");
