/* Layout smoke: headless Chrome at 1440 and 390, every page must have no
   horizontal page overflow. Run: node tests/layout.test.js
   Skips if Chrome is not installed. */
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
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
const chrome = candidates.find(p => fs.existsSync(p));

if (!chrome) {
  console.log("SKIP layout smoke: no Chrome binary found");
  process.exit(0);
}

const pages = ["index.html", "strategy.html", "scanner.html", "data.html"];
const widths = [1440, 860, 640, 390];

// Mock mode keeps every layout deterministic whether or not a snapshot exists.
function pageUrl(page) {
  return pathToFileURL(path.join(root, page)).href + "?mock=1";
}
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "yd-layout-"));
const port = 9400 + (process.pid % 200);

const proc = spawn(chrome, [
  "--headless=new",
  "--disable-gpu",
  "--no-first-run",
  "--no-default-browser-check",
  "--user-data-dir=" + profile,
  "--remote-debugging-port=" + port,
  "--window-size=1440,900",
  "about:blank"
], { stdio: ["ignore", "ignore", "pipe"] });

let stderr = "";
proc.stderr.on("data", d => { stderr += d.toString(); });

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function target() {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch("http://127.0.0.1:" + port + "/json/list");
      const list = await res.json();
      const page = list.find(t => t.type === "page");
      if (page) return page;
    } catch (e) { /* not up yet */ }
    await sleep(100);
  }
  throw new Error("Chrome DevTools did not start.\n" + stderr);
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.addEventListener("open", () => resolve(ws));
    ws.addEventListener("error", e => reject(new Error("WebSocket failed: " + e.message)));
  });
}

function client(ws) {
  let seq = 0;
  const pending = new Map();
  ws.addEventListener("message", ev => {
    const msg = JSON.parse(ev.data.toString());
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
    }
  });
  return function (method, params) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
  };
}

const MEASURE = "(() => {" +
  "var vw = document.documentElement.clientWidth;" +
  "var bad = Array.prototype.slice.call(document.querySelectorAll('body *')).filter(function (el) {" +
    "var s = getComputedStyle(el);" +
    "if (s.position === 'fixed' || s.display === 'none') return false;" +
    "var r = el.getBoundingClientRect();" +
    "return r.width > 0 && r.right > vw + 1;" +
  "}).map(function (el) {" +
    "var r = el.getBoundingClientRect();" +
    "return el.tagName.toLowerCase() + '.' + String(el.className || '').trim().split(/\\s+/).join('.') + ' right=' + Math.round(r.right) + ' w=' + Math.round(r.width);" +
  "}).slice(0, 12);" +
  "var clipped = Array.prototype.slice.call(document.querySelectorAll('body *')).filter(function (el) {" +
    "if (el.children.length || !(el.textContent || '').trim()) return false;" +
    "if (el.namespaceURI === 'http://www.w3.org/2000/svg') return false;" +
    "if (el.classList.contains('visually-hidden')) return false;" +
    "var s = getComputedStyle(el);" +
    "if (s.display === 'none' || s.overflowX === 'auto' || s.overflowX === 'scroll') return false;" +
    "return el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1;" +
  "}).map(function (el) {" +
    "return el.tagName.toLowerCase() + '.' + String(el.className || '').trim().split(/\\s+/).join('.') + ' client=' + el.clientWidth + ' scroll=' + el.scrollWidth + ' text=' + (el.textContent || '').trim().slice(0, 40);" +
  "}).slice(0, 12);" +
  "return JSON.stringify({ vw: vw, scrollW: document.documentElement.scrollWidth, bad: bad, clipped: clipped });" +
"})()";

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }

(async function main() {
  try {
    const t = await target();
    const ws = await connect(t.webSocketDebuggerUrl);
    const send = client(ws);
    await send("Page.enable");
    await send("Runtime.enable");

    async function goto(page) {
      await send("Page.navigate", { url: pageUrl(page) });
      for (let i = 0; i < 50; i++) {
        await sleep(100);
        const r = await send("Runtime.evaluate", { expression: "document.readyState", returnByValue: true });
        if (r.result.value === "complete") break;
      }
      await sleep(200);
    }

    for (const width of widths) {
      await send("Emulation.setDeviceMetricsOverride", {
        width: width, height: 900, deviceScaleFactor: 1, mobile: false
      });
      for (const page of pages) {
        await send("Page.navigate", { url: pageUrl(page) });
        let state = "";
        for (let i = 0; i < 50 && state !== "complete"; i++) {
          await sleep(100);
          const r = await send("Runtime.evaluate", { expression: "document.readyState", returnByValue: true });
          state = r.result.value;
        }
        await sleep(150);
        const r = await send("Runtime.evaluate", { expression: MEASURE, returnByValue: true });
        const m = JSON.parse(r.result.value);
        ok(page + " has no horizontal overflow at " + width, () => {
          assert.ok(Math.abs(m.vw - width) <= 16, page + " viewport is " + m.vw + ", expected about " + width + " (scrollbar allowed)");
          assert.ok(m.scrollW <= m.vw + 1,
            page + " scrollWidth " + m.scrollW + " > viewport " + m.vw + "\n  " + m.bad.join("\n  "));
          assert.ok(!m.clipped.length,
            page + " has clipped text at " + width + "\n  " + m.clipped.join("\n  "));
        });
      }
    }

    // Strategy controls, charts and presets behave in a real browser.
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1440, height: 900, deviceScaleFactor: 1, mobile: false
    });
    await send("Page.navigate", { url: pageUrl("strategy.html") });
    let state2 = "";
    for (let i = 0; i < 50 && state2 !== "complete"; i++) {
      await sleep(100);
      const r = await send("Runtime.evaluate", { expression: "document.readyState", returnByValue: true });
      state2 = r.result.value;
    }
    await sleep(200);
    await send("Runtime.evaluate", { expression: "var d = document.getElementById('research-details'); if (d) d.open = true;" });
    const uiScript = "(() => {" +
      "function setRange(id, value) { var el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); }" +
      "function press(id) { document.getElementById(id).click(); }" +
      "function snap() {" +
      "  var svg = document.querySelector('#pnl-chart svg');" +
      "  var path = svg ? svg.querySelector('path') : null;" +
      "  return {" +
      "    net: document.getElementById('out-net-pct').textContent," +
      "    fees: document.getElementById('out-fees').textContent," +
      "    liq: document.getElementById('out-liq-pct').textContent," +
      "    safety: document.getElementById('safety-liq').textContent," +
      "    trigger: document.getElementById('trigger-state').textContent," +
      "    delever: document.getElementById('safety-delever').textContent," +
      "    capital: document.getElementById('out-capital').textContent," +
      "    recentres: document.getElementById('out-recentres').textContent," +
      "    hedge: document.getElementById('hedge-action').textContent," +
      "    drift: document.getElementById('hedge-drift').textContent," +
      "    path: path ? path.getAttribute('d') : ''" +
      "  };" +
      "}" +
      "var out = [snap()];" +
      "var presetDefault = document.getElementById('preset-select').value;" +
      "setRange('c-lower', '6'); out.push(snap());" +
      "setRange('c-leverage', '6'); out.push(snap());" +
      "var d = document.getElementById('c-autodelever'); d.checked = true; d.dispatchEvent(new Event('change', { bubbles: true })); out.push(snap());" +
      "document.getElementById('c-rule').value = 'price'; document.getElementById('c-rule').dispatchEvent(new Event('change', { bubbles: true }));" +
      "setRange('c-price-trigger', '1.5');" +
      "setRange('c-out', '3');" +
      "setRange('c-confirm', '24'); out.push(snap());" +
      "setRange('c-capital', '20000'); out.push(snap());" +
      "setRange('c-hedge-threshold', '50'); out.push(snap());" +
      "setRange('c-hedge-threshold', '5'); out.push(snap());" +
      "setRange('c-hedge-threshold', '10');" +
      "document.getElementById('preset-name').value = '__paper';" +
      "press('preset-save');" +
      "var reservedStatus = document.getElementById('preset-status').textContent;" +
      "document.getElementById('preset-name').value = 'Browser test';" +
      "press('preset-save');" +
      "var options = Array.prototype.map.call(document.getElementById('preset-select').options, function (o) { return o.value; });" +
      "var saveStatus = document.getElementById('preset-status').textContent;" +
      "setRange('c-capital', '15000');" +
      "document.getElementById('preset-select').value = 'Browser test';" +
      "press('preset-apply');" +
      "var applyStatus = document.getElementById('preset-status').textContent;" +
      "var appliedHasOverride = /LOCAL OVERRIDE/.test(document.getElementById('paper-position-body').textContent);" +
      "var appliedNet = document.getElementById('out-net-pct').textContent;" +
      "var appliedRecentres = document.getElementById('out-recentres').textContent;" +
      "var appliedLiq = document.getElementById('out-liq-pct').textContent;" +
      "var appliedLeverage = document.getElementById('c-leverage-out').textContent;" +
      "var appliedDelever = /AUTO-DELEVERAGED/.test(document.getElementById('paper-position-body').textContent);" +
      "var appliedHedgeNote = document.getElementById('hedge-action').textContent;" +
      "return JSON.stringify({ snaps: out, options: options, presetDefault: presetDefault, reservedStatus: reservedStatus, saveStatus: saveStatus, applyStatus: applyStatus, appliedNet: appliedNet, appliedRecentres: appliedRecentres, appliedLiq: appliedLiq, appliedLeverage: appliedLeverage, appliedDelever: appliedDelever, appliedHedgeNote: appliedHedgeNote, appliedHasOverride: appliedHasOverride });" +
    "})()";
    const fr = await send("Runtime.evaluate", { expression: uiScript, returnByValue: true });
    const ui = JSON.parse(fr.result.value);
    const snaps = ui.snaps;
    const storageWorks = ui.options.includes("Browser test");

    ok("strategy controls recalculate the projection, charts, hedge and safety live", () => {
      assert.ok(snaps.every(s => s.net !== "" && s.path !== ""), "a control update left an output empty");
      assert.notStrictEqual(snaps[0].net, snaps[1].net, "range width did not move the net APR");
      assert.notStrictEqual(snaps[0].path, snaps[1].path, "range width did not move the PnL chart");
      assert.notStrictEqual(snaps[1].liq, snaps[2].liq, "leverage did not move the liquidation distance");
      assert.strictEqual(snaps[2].safety, "+" + snaps[2].liq + "%");
      assert.notStrictEqual(snaps[2].delever, snaps[3].delever, "auto-deleverage did not change the plan");
      assert.ok(/Ratio moved|Price trigger/.test(snaps[4].trigger), snaps[4].trigger);
      assert.notStrictEqual(snaps[0].recentres, snaps[4].recentres, "the re-centre rule did not reach the projection");
      assert.strictEqual(snaps[5].capital, "$20,000");
      assert.notStrictEqual(snaps[4].capital, snaps[5].capital, "the capital headline stayed static");
      // The deployed paper position opens at the current mark, so hedge drift
      // starts near zero. The threshold mechanics are pinned in model.test.js;
      // here we only require the control to reach a concrete hedge readout.
      assert.ok(/Inside the threshold|Rebalance now/.test(snaps[6].hedge), snaps[6].hedge);
      assert.ok(/Inside the threshold|Rebalance now/.test(snaps[7].hedge), snaps[7].hedge);
      assert.ok(/^[+-]?\d/.test(snaps[6].drift), "hedge drift did not render: " + snaps[6].drift);
    });

    ok("strategy presets and apply work in the browser", () => {
      assert.strictEqual(ui.presetDefault, "__jakub", "original setup preset is not selected by default");
      if (storageWorks) {
        assert.ok(/reserved/i.test(ui.reservedStatus), ui.reservedStatus);
        assert.ok(/Saved Browser test/.test(ui.saveStatus), ui.saveStatus);
        assert.ok(/Applied preset Browser test/.test(ui.applyStatus), ui.applyStatus);
        assert.ok(/20,000/.test(ui.applyStatus), ui.applyStatus);
        assert.ok(/Auto-deleverage/.test(ui.applyStatus), ui.applyStatus);
        assert.ok(ui.appliedHasOverride, "apply did not mark the local override");
      } else {
        assert.ok(/storage|refused/i.test(ui.reservedStatus), ui.reservedStatus);
        assert.ok(/storage|refused/i.test(ui.saveStatus), ui.saveStatus);
        assert.ok(/Applied the current controls/.test(ui.applyStatus), ui.applyStatus);
        assert.ok(/15,000/.test(ui.applyStatus), ui.applyStatus);
        assert.ok(/Auto-deleverage/.test(ui.applyStatus), ui.applyStatus);
      }
    });

    ok("auto-deleverage re-syncs the lab hero to the applied position", () => {
      // The liquidation distance follows the per-coin maintenance margin,
      // 0.5 / Hyperliquid max leverage (FARTCOIN 10x -> 5%, not the old shared 1/6).
      const paperState = JSON.parse(fs.readFileSync(path.join(root, "data/paper-position.json"), "utf8"));
      const mockMarket = require("../js/mock-data.js").market;
      const expectedMm = 0.5 / mockMarket.hlFartMaxLeverage;
      const expectedLiq = ((1 + paperState.config.targetMarginRatio) / (1 + expectedMm) - 1) * 100;
      assert.strictEqual(ui.appliedLiq, expectedLiq.toFixed(1), "hero still shows the pre-deleverage liquidation distance");
      assert.ok(/2.50x/.test(ui.appliedLeverage), "leverage control still shows the pre-deleverage leverage: " + ui.appliedLeverage);
      assert.ok(ui.appliedDelever, "the applied panel has no AUTO-DELEVERAGED badge");
      assert.ok(/Auto-delevered from/.test(ui.appliedHedgeNote), ui.appliedHedgeNote);
    });

    if (storageWorks) {
      await goto("strategy.html");
      const reloadR = await send("Runtime.evaluate", {
        expression: "JSON.stringify({" +
          "net: document.getElementById('out-net-pct').textContent," +
          "recentres: document.getElementById('out-recentres').textContent," +
          "rule: document.getElementById('c-rule').value," +
          "out: document.getElementById('c-out').value," +
          "confirm: document.getElementById('c-confirm').value," +
          "price: document.getElementById('c-price-trigger').value," +
          "override: /LOCAL OVERRIDE/.test(document.getElementById('paper-position-body').textContent)," +
          "delever: /AUTO-DELEVERAGED/.test(document.getElementById('paper-position-body').textContent)," +
          "hedgeAction: document.getElementById('hedge-action').textContent" +
        "})",
        returnByValue: true
      });
      const reload = JSON.parse(reloadR.result.value);
      ok("apply persists the trigger settings and reloads the same projection", () => {
        assert.strictEqual(reload.net, ui.appliedNet, "lab APR changed after reload");
        assert.strictEqual(reload.recentres, ui.appliedRecentres, "re-centre count changed after reload");
        assert.strictEqual(reload.rule, "price");
        assert.strictEqual(reload.out, "3");
        assert.strictEqual(reload.confirm, "24");
        assert.strictEqual(reload.price, "1.5");
        assert.ok(reload.override, "the paper override badge disappeared after reload");
        assert.ok(reload.delever, "the AUTO-DELEVERAGED badge disappeared after reload");
        assert.ok(/Auto-delevered from/.test(reload.hedgeAction), reload.hedgeAction);
      });

      await goto("index.html");
      const overviewR = await send("Runtime.evaluate", {
        expression: "JSON.stringify({" +
          "net: document.querySelector('.hero-net .net-figure') ? document.querySelector('.hero-net .net-figure').textContent : ''," +
          "coinCount: document.querySelectorAll('.yd-coin-card').length," +
          "fartCard: (document.querySelector('.yd-coin-card[data-coin=\"fart-sol\"]') || {}).textContent || ''," +
          "delever: /AUTO-DELEVERAGED/.test(document.body.textContent)" +
        "})",
        returnByValue: true
      });
      const overview = JSON.parse(overviewR.result.value);
      ok("overview agrees with the applied lab projection", () => {
        // The overview hero is capital-weighted across every coin in the book;
        // the lab applies to FARTCOIN/SOL only, so compare its card. With a
        // single-coin book the hero must match directly.
        assert.ok(/LOCAL OVERRIDE/.test(overview.fartCard), "overview lost the FART LOCAL OVERRIDE badge");
        assert.ok(overview.fartCard.includes("Projected net APR") && overview.fartCard.includes(ui.appliedNet),
          "overview FART card does not match lab " + ui.appliedNet + ": " + overview.fartCard.slice(0, 400));
        if (overview.coinCount === 1) {
          assert.ok(overview.net.includes(ui.appliedNet),
            "overview says " + overview.net + ", lab said " + ui.appliedNet);
        }
        assert.ok(overview.delever, "overview lost the AUTO-DELEVERAGED badge");
      });

      await goto("strategy.html");
      const resetR = await send("Runtime.evaluate", {
        expression: "document.getElementById('preset-reset').click(); JSON.stringify({status: document.getElementById('preset-status').textContent, override: /LOCAL OVERRIDE/.test(document.getElementById('paper-position-body').textContent)})",
        returnByValue: true
      });
      const reset = JSON.parse(resetR.result.value);
      ok("reset clears the local paper override", () => {
        assert.ok(/reset/i.test(reset.status), reset.status);
        assert.ok(!reset.override, "reset left the local override badge in place");
      });
    } else {
      const resetR = await send("Runtime.evaluate", {
        expression: "document.getElementById('preset-reset').click(); JSON.stringify({status: document.getElementById('preset-status').textContent, override: /LOCAL OVERRIDE/.test(document.getElementById('paper-position-body').textContent)})",
        returnByValue: true
      });
      const reset = JSON.parse(resetR.result.value);
      ok("reset clears the in-tab paper state", () => {
        assert.ok(/reset/i.test(reset.status), reset.status);
        assert.ok(!reset.override);
      });
    }

    // Phone-width touch targets and the home-screen current price.
    await send("Emulation.setDeviceMetricsOverride", {
      width: 390, height: 900, deviceScaleFactor: 1, mobile: false
    });
    await send("Page.navigate", { url: pageUrl("strategy.html") });
    for (let i = 0; i < 50; i++) {
      await sleep(100);
      const r = await send("Runtime.evaluate", { expression: "document.readyState", returnByValue: true });
      if (r.result.value === "complete") break;
    }
    await sleep(200);
    const sizeScript = "(() => {" +
      "var rd = document.getElementById('research-details'); if (rd) rd.open = true;" +
      "document.querySelectorAll('details.control-group').forEach(function (d) { d.open = true; });" +
      "return JSON.stringify({" +
      "nav: document.querySelector('.mast-nav a').getBoundingClientRect().height," +
      "btn: document.getElementById('preset-save').getBoundingClientRect().height," +
      "range: document.getElementById('c-capital').getBoundingClientRect().height," +
      "check: document.getElementById('c-autodelever').getBoundingClientRect().height," +
      "select: document.getElementById('c-rule').getBoundingClientRect().height," +
      "rpChip: document.querySelector('.rp-chip') ? document.querySelector('.rp-chip').getBoundingClientRect().height : 0," +
      "rpToggle: document.querySelector('[data-quote-toggle]') ? document.querySelector('[data-quote-toggle]').getBoundingClientRect().height : 0," +
      "rpHandle: (function () { var h = document.querySelector('.rp-handle'); if (!h) return 0; var s = getComputedStyle(h, '::before'); return Math.min(parseFloat(s.width) || 0, parseFloat(s.height) || 0); })()" +
    "});" +
    "})()";
    const sr = await send("Runtime.evaluate", { expression: sizeScript, returnByValue: true });
    const sizes = JSON.parse(sr.result.value);
    ok("phone controls meet 44px touch targets", () => {
      assert.ok(sizes.nav >= 44, "nav link is " + sizes.nav + "px");
      assert.ok(sizes.btn >= 44, "button is " + sizes.btn + "px");
      assert.ok(sizes.range >= 44, "slider is " + sizes.range + "px");
      assert.ok(sizes.select >= 44, "select is " + sizes.select + "px");
      assert.ok(sizes.check >= 20, "checkbox is " + sizes.check + "px");
      assert.ok(sizes.rpChip >= 44, "range preset chip is " + sizes.rpChip + "px");
      assert.ok(sizes.rpToggle >= 44, "quote toggle is " + sizes.rpToggle + "px");
      assert.ok(sizes.rpHandle >= 44, "range handle hit area is " + sizes.rpHandle + "px");
    });

    await send("Page.navigate", { url: pageUrl("index.html") });
    for (let i = 0; i < 50; i++) {
      await sleep(100);
      const r = await send("Runtime.evaluate", { expression: "document.readyState", returnByValue: true });
      if (r.result.value === "complete") break;
    }
    await sleep(150);
    const markR = await send("Runtime.evaluate", {
      expression: "JSON.stringify({ note: document.querySelector('.paper-head-note') ? document.querySelector('.paper-head-note').textContent : '', short: document.querySelector('.yd-short-line') ? document.querySelector('.yd-short-line').textContent : '' })",
      returnByValue: true
    });
    ok("overview marks show only the pool ratio and date; short info sits under the bar", () => {
      const copy = JSON.parse(markR.result.value);
      assert.ok(/^Marks FARTCOIN\/SOL 0\.\d{6} \/ \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$/.test(copy.note), copy.note);
      assert.ok(copy.note.indexOf("$") === -1 && !/HL/i.test(copy.note), "marks line must not carry the short price: " + copy.note);
      assert.ok(/^Hyperliquid short: price \$[0-9.]+, liquidation \$[0-9.]+ \([+-]?\d+%\)$/.test(copy.short), copy.short);
    });

    const labelChecks = [];
    for (const labelWidth of [390, 1440]) {
      await send("Emulation.setDeviceMetricsOverride", {
        width: labelWidth, height: 900, deviceScaleFactor: 1, mobile: false
      });
      await goto("index.html");
      const labelR = await send("Runtime.evaluate", {
        expression: "(() => {" +
          "var out = { scale: document.querySelectorAll('.rp-scale').length, axes: [] };" +
          "document.querySelectorAll('.rp-axis').forEach(function (axis) {" +
          "  var ar = axis.getBoundingClientRect();" +
          "  var labels = Array.prototype.slice.call(axis.parentNode.querySelectorAll('.rp-limit, .rp-now-tag, .rp-entry-tag, .rp-mark-label'));" +
          "  var boxes = labels.map(function (el) { var r = el.getBoundingClientRect(); return { cls: el.className, text: el.textContent.trim(), l: r.left, r: r.right, t: r.top, b: r.bottom }; });" +
          "  var overlaps = [];" +
          "  for (var i = 0; i < boxes.length; i++) for (var j = i + 1; j < boxes.length; j++) {" +
          "    var a = boxes[i], b = boxes[j];" +
          "    if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) overlaps.push(a.text + ' x ' + b.text);" +
          "  }" +
          "  var outside = boxes.filter(function (b) { return b.l < ar.left - 1 || b.r > ar.right + 1; }).map(function (b) { return b.text; });" +
          "  out.axes.push({ labels: boxes.map(function (b) { return b.text; }), overlaps: overlaps, outside: outside });" +
          "});" +
          "return JSON.stringify(out);" +
        "})()",
        returnByValue: true
      });
      labelChecks.push({ width: labelWidth, data: JSON.parse(labelR.result.value) });
    }
    ok("overview range labels are anchored, unclipped and never overlap", () => {
      labelChecks.forEach(({ width, data }) => {
        assert.strictEqual(data.scale, 0, "the old floating tick row is still rendered");
        assert.ok(data.axes.length > 0, "no range axis found at " + width);
        data.axes.forEach((ax) => {
          assert.ok(ax.labels.some(t => /^Range low/i.test(t)), "range low label missing at " + width + ": " + ax.labels.join(" | "));
          assert.ok(ax.labels.some(t => /^Range high/i.test(t)), "range high label missing at " + width);
          assert.ok(ax.labels.some(t => /^NOW 0\.\d{6} /.test(t)), "now label with ratio missing at " + width);
          assert.ok(!ax.labels.some(t => /Short liq/.test(t)), "liquidation label must stay off the overview bar at " + width + ": " + ax.labels.join(" | "));
          assert.ok(ax.labels.every(t => t.indexOf("$") === -1), "USD token price leaked into pool range axis at " + width + ": " + ax.labels.join(" | "));
          assert.deepStrictEqual(ax.overlaps, [], "overlapping labels at " + width + ": " + ax.overlaps.join(", "));
          assert.deepStrictEqual(ax.outside, [], "labels outside the axis at " + width + ": " + ax.outside.join(", "));
        });
      });
    });

    // Orca-style range desk: presets, quote direction, price steps and drag.
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1440, height: 900, deviceScaleFactor: 1, mobile: false
    });
    await goto("strategy.html");
    await send("Runtime.evaluate", { expression: "var d = document.getElementById('research-details'); if (d) d.open = true;" });
    const rangeScript = "(() => {" +
      "function val(id) { return document.getElementById(id).value; }" +
      "function band() { var b = document.querySelector('.rp-band'); return b ? b.style.left + '|' + b.style.width : ''; }" +
      "var out = { low0: val('c-lower'), up0: val('c-upper'), band0: band() };" +
      "document.querySelector('[data-range-preset=pm5]').click();" +
      "out.low5 = val('c-lower'); out.up5 = val('c-upper'); out.band5 = band();" +
      "var active = document.querySelector('.rp-chip.is-active');" +
      "out.active = active ? active.textContent : '';" +
      "out.quote0 = document.querySelector('.rp-current-ratio').textContent;" +
      "document.querySelector('[data-quote-toggle]').click();" +
      "out.quote1 = document.querySelector('.rp-current-ratio').textContent;" +
      "var input = document.getElementById('rp-low');" +
      "input.value = String(Number(input.value) + 0.0001);" +
      "input.dispatchEvent(new Event('change', { bubbles: true }));" +
      "out.lowStep = val('c-lower');" +
      "var high = document.querySelector('[data-edge=high]');" +
      "high.focus();" +
      "out.keyBefore = val('c-upper');" +
      "high.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));" +
      "out.keyAfter = val('c-upper');" +
      "out.activeAfter = document.activeElement && document.activeElement.getAttribute ? document.activeElement.getAttribute('data-edge') : '';" +
      "var high2 = document.querySelector('[data-edge=high]');" +
      "high2.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));" +
      "out.keyAfter2 = val('c-upper');" +
      "var stepBtn = document.querySelector('[data-step=\"high:1\"]');" +
      "stepBtn.focus();" +
      "stepBtn.click();" +
      "out.stepActive = document.activeElement && document.activeElement.getAttribute ? document.activeElement.getAttribute('data-step') : '';" +
      "out.keyAfter3 = val('c-upper');" +
      "return JSON.stringify(out);" +
    "})()";
    const rangeR = await send("Runtime.evaluate", { expression: rangeScript, returnByValue: true });
    const rd = JSON.parse(rangeR.result.value);

    ok("range desk presets, quote direction and price steps drive the lab", () => {
      assert.strictEqual(rd.low5, "5", "the ±5% preset did not set the lower width");
      assert.strictEqual(rd.up5, "5", "the ±5% preset did not set the upper width");
      assert.ok(/±5%/.test(rd.active), "the active chip is " + rd.active);
      assert.notStrictEqual(rd.quote0, rd.quote1, "the quote toggle did not change the readout");
      assert.ok(/FART \/ SOL/.test(rd.quote0), "FART/SOL should default to the base/quote readout: " + rd.quote0);
      assert.ok(/SOL \/ FART/.test(rd.quote1), "toggle should switch to the flipped SOL/FART readout: " + rd.quote1);
      assert.notStrictEqual(rd.lowStep, rd.low5, "the min price step did not move the range");
      assert.notStrictEqual(rd.band5, rd.band0, "the preset did not move the drawn band");
      assert.ok(Number(rd.keyAfter) > Number(rd.keyBefore), "arrow keys did not step the high handle");
      assert.strictEqual(rd.activeAfter, "high", "focus left the high handle after a keyboard step");
      assert.ok(Number(rd.keyAfter2) > Number(rd.keyAfter), "the second arrow press did nothing");
      assert.strictEqual(rd.stepActive, "high:1", "focus left the step button after activation");
      assert.ok(Number(rd.keyAfter3) > Number(rd.keyAfter2), "the step button did not move the range");
    });

    const dragScript = "(async () => {" +
      "function val(id) { return document.getElementById(id).value; }" +
      "function pe(type, x) { return new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: r.top + r.height / 2, pointerId: 7, pointerType: 'mouse', isPrimary: true }); }" +
      "var before = val('c-upper');" +
      "var axis = document.getElementById('range-axis');" +
      "var handle = document.querySelector('[data-edge=high]');" +
      "var handleBefore = handle.style.left;" +
      "var r = axis.getBoundingClientRect();" +
      "var hr = handle.getBoundingClientRect();" +
      "handle.dispatchEvent(pe('pointerdown', hr.left + hr.width / 2));" +
      "await new Promise(function (res) { requestAnimationFrame(function () { requestAnimationFrame(res); }); });" +
      "window.dispatchEvent(pe('pointermove', r.left + r.width * 0.85));" +
      "await new Promise(function (res) { requestAnimationFrame(function () { requestAnimationFrame(res); }); });" +
      "window.dispatchEvent(pe('pointerup', r.left + r.width * 0.85));" +
      "var moved = document.querySelector('[data-edge=high]');" +
      "return JSON.stringify({ before: before, after: val('c-upper'), handleBefore: handleBefore, handleAfter: moved ? moved.style.left : '' });" +
    "})()";
    const dragR = await send("Runtime.evaluate", { expression: dragScript, returnByValue: true, awaitPromise: true });
    const dragged = JSON.parse(dragR.result.value);

    ok("dragging the high handle moves the upper range control", () => {
      assert.ok(Number(dragged.before) > 0, "upper width missing before drag");
      assert.notStrictEqual(dragged.after, dragged.before, "drag did not change the upper width");
      assert.ok(Number(dragged.after) > Number(dragged.before), "dragging right should widen the upper range");
      assert.notStrictEqual(dragged.handleAfter, dragged.handleBefore, "the high handle did not follow the pointer");
    });

    ws.close();
    console.log("\n" + n + " browser checks passed");
  } finally {
    proc.kill();
    await sleep(200);
    // Chrome on Windows can hold the profile for a moment after kill().
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch (e) { /* leave it to the OS temp cleanup rather than fail a green run */ }
  }
})().catch(err => {
  console.error(err.stack || err.message);
  proc.kill();
  process.exit(1);
});
