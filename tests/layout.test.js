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

    // Scanner filters behave on the mock rows.
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1440, height: 900, deviceScaleFactor: 1, mobile: false
    });
    await send("Page.navigate", { url: pathToFileURL(path.join(root, "scanner.html")).href });
    let state2 = "";
    for (let i = 0; i < 50 && state2 !== "complete"; i++) {
      await sleep(100);
      const r = await send("Runtime.evaluate", { expression: "document.readyState", returnByValue: true });
      state2 = r.result.value;
    }
    await sleep(150);
    const filterScript = "(() => {" +
      "function set(id, value, check) { var el = document.getElementById(id); if (check) el.checked = value; else el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); }" +
      "function snap(name) { var cell = document.getElementById('scanner-rows'); return {" +
        "step: name," +
        "count: document.getElementById('filter-count').textContent," +
        "rows: cell.querySelectorAll('tr').length," +
        "pools: Array.prototype.map.call(cell.querySelectorAll('.pool-name'), function (e) { return e.textContent; })," +
        "empty: /No mock pool matches/.test(cell.textContent)" +
      "}; }" +
      "var out = [snap('initial')];" +
      "set('f-hedge', true, true); out.push(snap('hedge'));" +
      "set('f-ratio', '1.0'); out.push(snap('hedge+ratio1'));" +
      "set('f-hedge', false, true); set('f-ratio', '0'); set('f-dn', 'Full'); out.push(snap('full'));" +
      "set('f-ratio', '2.0'); out.push(snap('ratio2'));" +
      "return JSON.stringify(out);" +
    "})()";
    const fr = await send("Runtime.evaluate", { expression: filterScript, returnByValue: true });
    const steps = JSON.parse(fr.result.value);
    const byStep = {};
    steps.forEach(s => { byStep[s.step] = s; });

    ok("scanner filters act on the mock rows", () => {
      assert.strictEqual(byStep.initial.count, "6 of 6 shown");
      assert.deepStrictEqual(byStep.initial.pools, ["FART/SOL", "WIF/SOL", "BONK/SOL", "POPCAT/SOL", "MICHI/SOL", "GIGA/SOL"]);
      assert.strictEqual(byStep.hedge.count, "5 of 6 shown");
      assert.ok(!byStep.hedge.pools.includes("MICHI/SOL"), "hedge-only still shows MICHI/SOL");
      assert.strictEqual(byStep["hedge+ratio1"].count, "1 of 6 shown");
      assert.deepStrictEqual(byStep["hedge+ratio1"].pools, ["POPCAT/SOL"]);
      assert.deepStrictEqual(byStep.full.pools, ["WIF/SOL", "POPCAT/SOL"]);
      assert.strictEqual(byStep.ratio2.count, "0 of 6 shown");
      assert.ok(byStep.ratio2.empty, "empty state did not render");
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
