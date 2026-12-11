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

const pages = ["index.html", "strategy.html", "scanner.html"];
const widths = [1440, 860, 640, 390];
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

    for (const width of widths) {
      await send("Emulation.setDeviceMetricsOverride", {
        width: width, height: 900, deviceScaleFactor: 1, mobile: false
      });
      for (const page of pages) {
        await send("Page.navigate", { url: pathToFileURL(path.join(root, page)).href });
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
    await send("Page.navigate", { url: pathToFileURL(path.join(root, "strategy.html")).href });
    let state2 = "";
    for (let i = 0; i < 50 && state2 !== "complete"; i++) {
      await sleep(100);
      const r = await send("Runtime.evaluate", { expression: "document.readyState", returnByValue: true });
      state2 = r.result.value;
    }
    await sleep(200);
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
      "    path: path ? path.getAttribute('d') : ''" +
      "  };" +
      "}" +
      "var out = [snap()];" +
      "setRange('c-lower', '6'); out.push(snap());" +
      "setRange('c-leverage', '6'); out.push(snap());" +
      "var d = document.getElementById('c-autodelever'); d.checked = true; d.dispatchEvent(new Event('change', { bubbles: true })); out.push(snap());" +
      "document.getElementById('c-rule').value = 'price'; document.getElementById('c-rule').dispatchEvent(new Event('change', { bubbles: true }));" +
      "setRange('c-price-trigger', '1.5'); out.push(snap());" +
      "document.getElementById('preset-name').value = 'Browser test';" +
      "press('preset-save');" +
      "var options = Array.prototype.map.call(document.getElementById('preset-select').options, function (o) { return o.value; });" +
      "var saveStatus = document.getElementById('preset-status').textContent;" +
      "press('preset-apply');" +
      "var applyStatus = document.getElementById('preset-status').textContent;" +
      "var appliedHasOverride = /LOCAL OVERRIDE/.test(document.getElementById('paper-position-body').textContent);" +
      "press('preset-reset');" +
      "var resetStatus = document.getElementById('preset-status').textContent;" +
      "var afterResetHasOverride = /LOCAL OVERRIDE/.test(document.getElementById('paper-position-body').textContent);" +
      "return JSON.stringify({ snaps: out, options: options, saveStatus: saveStatus, applyStatus: applyStatus, appliedHasOverride: appliedHasOverride, resetStatus: resetStatus, afterResetHasOverride: afterResetHasOverride });" +
    "})()";
    const fr = await send("Runtime.evaluate", { expression: uiScript, returnByValue: true });
    const ui = JSON.parse(fr.result.value);
    const snaps = ui.snaps;

    ok("strategy controls recalculate the projection, charts and safety live", () => {
      assert.ok(snaps.every(s => s.net !== "" && s.path !== ""), "a control update left an output empty");
      assert.notStrictEqual(snaps[0].net, snaps[1].net, "range width did not move the net APR");
      assert.notStrictEqual(snaps[0].path, snaps[1].path, "range width did not move the PnL chart");
      assert.notStrictEqual(snaps[1].liq, snaps[2].liq, "leverage did not move the liquidation distance");
      assert.strictEqual(snaps[2].safety, "+" + snaps[2].liq + "%");
      assert.notStrictEqual(snaps[2].delever, snaps[3].delever, "auto-deleverage did not change the plan");
      assert.ok(/Ratio moved/.test(snaps[4].trigger), snaps[4].trigger);
    });

    ok("strategy presets and apply work in the browser", () => {
      if (ui.options.includes("Browser test")) {
        assert.ok(/Saved Browser test/.test(ui.saveStatus), ui.saveStatus);
      } else {
        assert.ok(/storage|refused/i.test(ui.saveStatus), ui.saveStatus);
      }
      assert.ok(/Applied/.test(ui.applyStatus), ui.applyStatus);
      assert.ok(/reset/i.test(ui.resetStatus), ui.resetStatus);
      assert.ok(!ui.afterResetHasOverride, "reset left the local override badge in place");
    });

    ws.close();
    console.log("\n" + n + " browser checks passed");
  } finally {
    proc.kill();
    await sleep(200);
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch(err => {
  console.error(err.stack || err.message);
  proc.kill();
  process.exit(1);
});
