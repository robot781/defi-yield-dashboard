/* Strategy builder wizard in a real browser: one step per screen, defaults
   selected, plain explanations, advanced collapsed, live previews from the
   model, review numbers, start/reset persistence, and no clipping or overlap
   at 1440 and 390 with the three-coin paper book.
   Run: node tests/strategy-wizard.test.js  (skips if Chrome is not installed) */
"use strict";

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
const chrome = candidates.find((p) => fs.existsSync(p));

if (!chrome) {
  console.log("SKIP strategy wizard: no Chrome binary found");
  process.exit(0);
}

const legacy = JSON.parse(fs.readFileSync(path.join(root, "services/paper-engine/test/fixtures/legacy-paper-state.json"), "utf8"));

function coinState(meta) {
  const st = JSON.parse(JSON.stringify(legacy));
  st.strategy = {
    id: meta.id + "-hedged-lp",
    name: meta.symbol + "/" + meta.quote + " hedged LP",
    venue: "Orca Whirlpool + Hyperliquid " + meta.symbol + " short",
    structure: "Semi delta-neutral"
  };
  st.openedAt = "2026-12-14 10:00 UTC";
  st.asOf = "2026-12-15 07:55 UTC";
  const ratio = meta.base / meta.quote;
  st.config = Object.assign({}, st.config, {
    capitalUsd: meta.capitalUsd,
    poolUsd: meta.capitalUsd * 2 / 3,
    shortNotionalUsd: meta.capitalUsd * 2 / 3,
    marginUsd: meta.capitalUsd * 2 / 9,
    reserveUsd: meta.capitalUsd / 9,
    entryRatio: ratio * 1.001,
    entryFartUsd: meta.base * 1.001,
    entrySolUsd: meta.quote,
    entryHlFartUsd: meta.hl * 1.001,
    rangeLow: ratio * 1.001 * 0.98,
    rangeHigh: ratio * 1.001 * 1.08,
    baseRangeLow: ratio * 1.001 * 0.98,
    baseRangeHigh: ratio * 1.001 * 1.08,
    rule: "out",
    confirmHours: 3,
    autoDelever: false,
    liveFunding: false
  });
  st.marks = {
    fartUsd: meta.base,
    solUsd: meta.quote,
    ratio,
    poolFartUsd: meta.base,
    poolSolUsd: meta.quote,
    hlFartUsd: meta.hl,
    hlSolUsd: meta.quote,
    source: "Test snapshot",
    asOf: "2026-12-15 07:55 UTC",
    status: "live"
  };
  st.accruals = {
    feesEarnedUsd: meta.fees || 0,
    fundingReceivedUsd: 0,
    recentreCostUsd: 0,
    recentres: 0,
    realisedPnlUsd: 0,
    injectedUsd: 0
  };
  st.recentres = [];
  st.history = [{ date: "2026-12-14", equityUsd: meta.capitalUsd }];
  st.engine = {
    schema: "yd.paper-engine-state/1",
    mode: "live",
    tickMinutes: 10,
    triggerHours: 3,
    tickCount: 42,
    lastTickAt: "2026-12-15T07:55:00.000Z",
    below: { hours: 0, side: null, since: null }
  };
  return st;
}

const fart = coinState({ id: "fart-sol", symbol: "FARTCOIN", quote: "SOL", capitalUsd: 5000, base: 0.05315, quote: 55.02, hl: 0.05307 });
const trump = coinState({ id: "trump-usdc", symbol: "TRUMP", quote: "USDC", capitalUsd: 5000, base: 0.7193, quote: 1, hl: 0.7161 });
const useless = coinState({ id: "useless-sol", symbol: "USELESS", quote: "SOL", capitalUsd: 5000, base: 0.07603, quote: 55.05, hl: 0.076 });
const book = Object.assign({}, JSON.parse(JSON.stringify(fart)), {
  portfolio: {
    schema: "yd.paper-portfolio/1",
    asOf: "2026-12-15 07:55 UTC",
    priceSource: "LIVE",
    capitalUsd: 15000,
    coins: [
      { id: "fart-sol", strategyId: "fart-sol-hedged-lp", symbol: "FARTCOIN", quote: "SOL", name: "FARTCOIN/SOL hedged LP", marketFields: { baseUsd: "market.fartUsd", quoteUsd: "market.solUsd", hlBaseUsd: "market.hlFartUsd" }, state: fart },
      { id: "trump-usdc", strategyId: "trump-usdc-hedged-lp", symbol: "TRUMP", quote: "USDC", name: "TRUMP/USDC hedged LP", marketFields: { baseUsd: "market.trumpUsd", quoteUsd: "market.usdcUsd", hlBaseUsd: "market.hlTrumpUsd", hlQuoteUsd: "market.usdcUsd" }, state: trump },
      { id: "useless-sol", strategyId: "useless-sol-hedged-lp", symbol: "USELESS", quote: "SOL", name: "USELESS/SOL hedged LP", marketFields: { baseUsd: "market.uselessUsd", quoteUsd: "market.uselessSolUsd", hlBaseUsd: "market.hlUselessUsd", hlQuoteUsd: "market.uselessSolUsd" }, state: useless }
    ]
  }
});

const html = fs.readFileSync(path.join(root, "strategy.html"), "utf8");
const tempFile = path.join(root, "yd-wizard-fixture-" + process.pid + ".html");
const injection = "<script>window.YDPaperState = " + JSON.stringify(book) + ";</script>";
let page = html.replace('<script src="js/data.js"></script>', injection + '\n  <script src="js/data.js"></script>');
fs.writeFileSync(tempFile, page, "utf8");
const pageUrl = pathToFileURL(tempFile).href + "?mock=1";

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "yd-wizard-"));
const port = 9600 + (process.pid % 200);
const proc = spawn(chrome, [
  "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
  "--user-data-dir=" + profile, "--remote-debugging-port=" + port,
  "--window-size=1440,900", "about:blank"
], { stdio: ["ignore", "ignore", "pipe"] });
let stderr = "";
proc.stderr.on("data", d => { stderr += d.toString(); });

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

const MEASURE = "(() => {" +
  "var host = document.getElementById('wizard-host');" +
  "if (!host) return JSON.stringify({ error: 'no wizard host' });" +
  "var vw = document.documentElement.clientWidth;" +
  "var overflow = Array.from(host.querySelectorAll('*')).filter(function (el) {" +
  "  var s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden') return false;" +
  "  var r = el.getBoundingClientRect(); if (!(r.width > 0)) return false;" +
  "  return r.right > vw + 1 || r.left < -1;" +
  "}).map(function (el) { return el.tagName + '.' + String(el.className || '') + ' R' + Math.round(el.getBoundingClientRect().right); }).slice(0, 8);" +
  "var clipped = Array.from(host.querySelectorAll('*')).filter(function (el) {" +
  "  if (el.children.length || !(el.textContent || '').trim()) return false;" +
  "  var s = getComputedStyle(el); if (s.display === 'none' || s.overflowX === 'auto' || s.overflowX === 'scroll') return false;" +
  "  return el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1;" +
  "}).map(function (el) { return el.tagName + '.' + String(el.className || '') + ' c=' + el.clientWidth + ' s=' + el.scrollWidth; }).slice(0, 8);" +
  "var axes = [];" +
  "host.querySelectorAll('.rp-axis').forEach(function (axis) {" +
  "  var ar = axis.getBoundingClientRect();" +
  "  var labels = Array.from(axis.parentNode.querySelectorAll('.rp-limit, .rp-now-tag, .rp-entry-tag, .rp-mark-label'));" +
  "  var boxes = labels.map(function (el) { var r = el.getBoundingClientRect(); return { cls: el.className, text: el.textContent.trim(), l: r.left, r: r.right, t: r.top, b: r.bottom }; });" +
  "  var overlaps = [];" +
  "  for (var i = 0; i < boxes.length; i++) for (var j = i + 1; j < boxes.length; j++) {" +
  "    var a = boxes[i], b = boxes[j];" +
  "    if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) overlaps.push(a.text + ' x ' + b.text);" +
  "  }" +
  "  var outside = boxes.filter(function (b) { return b.l < ar.left - 1 || b.r > ar.right + 1; }).map(function (b) { return b.text; });" +
  "  axes.push({ labels: boxes.map(function (b) { return b.text; }), overlaps: overlaps, outside: outside });" +
  "});" +
  "return JSON.stringify({ vw: vw, scrollW: document.documentElement.scrollWidth, overflow: overflow, clipped: clipped, axes: axes });" +
"})()";

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }

(async function main() {
  try {
    let target = null;
    for (let i = 0; i < 80 && !target; i++) {
      try {
        const list = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
        target = list.find(t => t.type === "page");
      } catch (e) { /* wait */ }
      if (!target) await sleep(100);
    }
    if (!target) throw new Error("Chrome DevTools did not start.\n" + stderr);
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener("open", res); ws.addEventListener("error", rej); });
    let seq = 0;
    const pending = new Map();
    ws.addEventListener("message", ev => {
      const msg = JSON.parse(ev.data.toString());
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
      }
    });
    function send(method, params) {
      const id = ++seq;
      ws.send(JSON.stringify({ id, method, params: params || {} }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    }
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

    async function evalJs(expr) {
      const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
      if (r.exceptionDetails) throw new Error("page error: " + JSON.stringify(r.exceptionDetails));
      return r.result.value;
    }
    async function waitReady() {
      for (let i = 0; i < 80; i++) {
        await sleep(100);
        if (await evalJs("document.readyState") === "complete") break;
      }
      await sleep(300);
    }
    async function open(clear) {
      await send("Page.navigate", { url: pageUrl });
      await waitReady();
      if (clear) {
        await evalJs("localStorage.clear()");
        await send("Page.navigate", { url: pageUrl });
        await waitReady();
      }
    }
    async function click(sel) {
      const res = await evalJs("(function(){ var el = document.querySelector(" + JSON.stringify(sel) + "); if (!el) return 'missing'; el.click(); return 'ok'; })()");
      assert.strictEqual(res, "ok", "could not click " + sel);
      await sleep(120);
    }
    async function nextSteps(k) {
      for (let i = 0; i < k; i++) await click("#wiz-next");
    }
    async function setRange(id, value) {
      await evalJs("(function(){ var el = document.getElementById(" + JSON.stringify(id) + "); el.value = " + JSON.stringify(String(value)) + "; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()");
      await sleep(100);
    }
    async function text(sel) {
      return await evalJs("(function(){ var el = document.querySelector(" + JSON.stringify(sel) + "); return el ? el.textContent.trim() : null; })()");
    }

    // ---- Step 1: pick a pool ----
    await open(true);
    const step1 = JSON.parse(await evalJs("JSON.stringify({" +
      "step: document.querySelector('.wiz-step').textContent," +
      "progress: document.querySelector('.wiz-progress').getAttribute('aria-valuenow')," +
      "title: document.getElementById('wiz-title').textContent," +
      "lede: document.querySelector('.wiz-lede').textContent," +
      "whyOpen: document.querySelector('.wiz-why').open," +
      "whySummary: document.querySelector('.wiz-why summary').textContent," +
      "why: document.querySelector('.wiz-why-body').textContent," +
      "cards: Array.from(document.querySelectorAll('[data-coin-pick]')).map(function (b) { return { id: b.getAttribute('data-coin-pick'), text: b.textContent.replace(/\\s+/g, ' ').trim(), checked: b.getAttribute('aria-checked'), tone: b.className }; })," +
      "detailsOpen: document.getElementById('research-details').open," +
      "detailsText: document.getElementById('research-details').textContent," +
      "back: !!document.getElementById('wiz-back')," +
      "next: !!document.getElementById('wiz-next')" +
    "})"));
    ok("step 1 offers the three pools with the first one selected by default", () => {
      assert.strictEqual(step1.step, "1 / 6");
      assert.strictEqual(step1.progress, "1");
      assert.strictEqual(step1.title, "Which pool?");
      assert.ok(step1.lede.split(/\s+/).length <= 9, "lede should be one short line: " + step1.lede);
      assert.strictEqual(step1.cards.length, 3);
      assert.deepStrictEqual(step1.cards.map(c => c.id), ["fart-sol", "trump-usdc", "useless-sol"]);
      assert.ok(step1.cards.every(c => c.text.indexOf("$") === -1), "pool card shows a USD price: " + JSON.stringify(step1.cards));
      assert.ok(step1.cards[0].text.includes("FARTCOIN / SOL") && step1.cards[1].text.includes("TRUMP / USDC") && step1.cards[2].text.includes("USELESS / SOL"));
      assert.ok(step1.cards.every(c => /wiz-coin/.test(c.tone) && /tone-/.test(c.tone)), "choice cards should carry a colour tone");
      assert.strictEqual(step1.cards[0].checked, "true");
      assert.strictEqual(step1.cards[1].checked, "false");
      assert.strictEqual(step1.whyOpen, false, "the long explanation hides behind the ? tap");
      assert.strictEqual(step1.whySummary.trim(), "?");
      assert.ok(/shorts the meme coin so a price drop hurts the pool less/i.test(step1.why), step1.why);
      assert.ok(/TRUMP stays paired with USDC/i.test(step1.why), step1.why);
      assert.strictEqual(step1.back, false);
      assert.strictEqual(step1.next, true);
    });
    ok("the old deep dive lives in one collapsed Details / research section", () => {
      assert.strictEqual(step1.detailsOpen, false, "research section must start collapsed");
      for (const needle of ["Projected net APR", "P&L vs FART price", "Risk vs return", "Fee yield waves", "Annual projection", "Tail risks", "Applied paper position", "Presets and apply"]) {
        assert.ok(step1.detailsText.includes(needle), "details missing " + needle);
      }
    });

    // ---- Step 2: pool vs Hyperliquid split ----
    await click("#wiz-next");
    const amount = JSON.parse(await evalJs("JSON.stringify({" +
      "step: document.querySelector('.wiz-step').textContent," +
      "title: document.getElementById('wiz-title').textContent," +
      "big: document.getElementById('w-amount-big').textContent," +
      "presets: Array.from(document.querySelectorAll('[data-split-preset]')).map(function (b) { return { id: b.getAttribute('data-split-preset'), text: b.textContent.replace(/\\s+/g, ' ').trim(), selected: b.classList.contains('is-selected') }; })," +
      "pool: document.getElementById('w-split-pool').textContent," +
      "hl: document.getElementById('w-split-hl').textContent," +
      "liq: document.getElementById('w-split-liq').textContent," +
      "yield: document.getElementById('w-split-yield').textContent.replace(/\\s+/g, '')," +
      "sliderMin: document.getElementById('w-hl-share').min," +
      "sliderMax: document.getElementById('w-hl-share').max," +
      "sliderValue: document.getElementById('w-hl-share').value," +
      "sliderOut: document.getElementById('w-hl-share-out').textContent," +
      "advOpen: document.querySelector('.wiz-adv').open," +
      "back: !!document.getElementById('wiz-back')," +
      "wizardText: document.querySelector('.wiz').textContent," +
      "levInput: !!document.getElementById('w-lev')" +
    "})"));
    ok("step 2 asks for the money split with 3750/1250, 3333/1667 default and 2500/2500", () => {
      assert.strictEqual(amount.step, "2 / 6");
      assert.strictEqual(amount.title, "How much?");
      assert.strictEqual(amount.big, "$5,000");
      assert.deepStrictEqual(amount.presets.map(p => p.id), ["75-25", "3333-1667", "50-50"]);
      assert.ok(/\$3,750\s*\/\s*\$1,250/.test(amount.presets[0].text), amount.presets[0].text);
      assert.ok(/\$3,333\s*\/\s*\$1,667/.test(amount.presets[1].text), amount.presets[1].text);
      assert.ok(/\$2,500\s*\/\s*\$2,500/.test(amount.presets[2].text), amount.presets[2].text);
      assert.strictEqual(amount.presets[1].selected, true, "3333/1667 default should be selected");
      assert.strictEqual(amount.presets[0].selected, false);
      assert.strictEqual(amount.pool, "$3,333");
      assert.strictEqual(amount.hl, "$1,667");
      assert.strictEqual(amount.liq, "+42.9%");
      assert.ok(/^[-+]?[0-9.]+%\/yr$/.test(amount.yield), amount.yield);
      assert.strictEqual(amount.sliderMin, "25");
      assert.strictEqual(amount.sliderMax, "75");
      assert.strictEqual(amount.sliderValue, "33.3");
      assert.strictEqual(amount.sliderOut, "33.3% · $1,667");
      assert.strictEqual(amount.advOpen, false, "advanced should start collapsed");
      assert.strictEqual(amount.back, true);
      assert.strictEqual(amount.levInput, false, "no leverage input in the wizard");
      assert.ok(!/buffer|reserve/i.test(amount.wizardText), "wizard must not mention buffer or reserve: " + amount.wizardText);
    });
    await click('[data-split-preset="75-25"]');
    const split1 = JSON.parse(await evalJs("JSON.stringify({" +
      "pool: document.getElementById('w-split-pool').textContent," +
      "hl: document.getElementById('w-split-hl').textContent," +
      "liq: document.getElementById('w-split-liq').textContent," +
      "yield: document.getElementById('w-split-yield').textContent.replace(/\\s+/g, '')," +
      "sliderOut: document.getElementById('w-hl-share-out').textContent," +
      "selected: (document.querySelector('[data-split-preset].is-selected') || {}).getAttribute('data-split-preset')" +
    "})"));
    ok("3750/1250 is 3x with +27.0% liquidation and a higher estimated yield", () => {
      assert.strictEqual(split1.selected, "75-25");
      assert.strictEqual(split1.pool, "$3,750");
      assert.strictEqual(split1.hl, "$1,250");
      assert.strictEqual(split1.liq, "+27.0%");
      assert.strictEqual(split1.sliderOut, "25.0% · $1,250");
      assert.ok(parseFloat(split1.yield) > parseFloat(amount.yield), "more pool should model more yield");
    });
    await click('[data-split-preset="50-50"]');
    const split2 = JSON.parse(await evalJs("JSON.stringify({" +
      "pool: document.getElementById('w-split-pool').textContent," +
      "hl: document.getElementById('w-split-hl').textContent," +
      "liq: document.getElementById('w-split-liq').textContent," +
      "yield: document.getElementById('w-split-yield').textContent.replace(/\\s+/g, '')," +
      "sliderOut: document.getElementById('w-hl-share-out').textContent" +
    "})"));
    ok("2500/2500 is 1x with +90.5% liquidation and less yield", () => {
      assert.strictEqual(split2.pool, "$2,500");
      assert.strictEqual(split2.hl, "$2,500");
      assert.strictEqual(split2.liq, "+90.5%");
      assert.strictEqual(split2.sliderOut, "50.0% · $2,500");
      assert.ok(parseFloat(split2.yield) < parseFloat(amount.yield), "less pool should model less yield");
    });
    await setRange("w-hl-share", 10);
    const split3 = JSON.parse(await evalJs("JSON.stringify({" +
      "pool: document.getElementById('w-split-pool').textContent," +
      "hl: document.getElementById('w-split-hl').textContent," +
      "liq: document.getElementById('w-split-liq').textContent," +
      "value: document.getElementById('w-hl-share').value," +
      "out: document.getElementById('w-hl-share-out').textContent," +
      "warn: !!document.querySelector('#wiz-warn:not([hidden])')," +
      "nextDisabled: document.getElementById('wiz-next').disabled" +
    "})"));
    ok("the free slider clamps at 25% Hyperliquid so leverage never passes 3x", () => {
      assert.strictEqual(split3.value, "25");
      assert.strictEqual(split3.pool, "$3,750");
      assert.strictEqual(split3.hl, "$1,250");
      assert.strictEqual(split3.liq, "+27.0%");
      assert.strictEqual(split3.out, "25.0% · $1,250");
      assert.strictEqual(split3.warn, false);
      assert.strictEqual(split3.nextDisabled, false);
    });
    await setRange("w-hl-share", 40);
    const split4 = JSON.parse(await evalJs("JSON.stringify({" +
      "pool: document.getElementById('w-split-pool').textContent," +
      "hl: document.getElementById('w-split-hl').textContent," +
      "liq: document.getElementById('w-split-liq').textContent," +
      "out: document.getElementById('w-hl-share-out').textContent" +
    "})"));
    ok("the free slider moves the split and updates all four big numbers", () => {
      assert.strictEqual(split4.pool, "$3,000");
      assert.strictEqual(split4.hl, "$2,000");
      assert.strictEqual(split4.liq, "+58.7%");
      assert.strictEqual(split4.out, "40.0% · $2,000");
    });
    await evalJs("document.querySelector('.wiz-adv').open = true");
    await click('[data-amount-preset="10000"]');
    const amount2 = JSON.parse(await evalJs("JSON.stringify({" +
      "big: document.getElementById('w-amount-big').textContent," +
      "pool: document.getElementById('w-split-pool').textContent," +
      "hl: document.getElementById('w-split-hl').textContent," +
      "preset0: document.querySelector('[data-split-preset=\"75-25\"]').textContent.replace(/\\s+/g, ' ').trim()" +
    "})"));
    ok("total amount presets scale the split and the quick split cards", () => {
      assert.strictEqual(amount2.big, "$10,000");
      assert.strictEqual(amount2.pool, "$6,000");
      assert.strictEqual(amount2.hl, "$4,000");
      assert.ok(/\$7,500\s*\/\s*\$2,500/.test(amount2.preset0), amount2.preset0);
    });
    await setRange("w-amount", 5000);
    await click('[data-split-preset="3333-1667"]');

    // ---- Step 3: range ----
    await click("#wiz-next");
    const range0 = JSON.parse(await evalJs("JSON.stringify({" +
      "title: document.getElementById('wiz-title').textContent," +
      "selected: (document.querySelector('[data-wiz-range].is-selected') || {}).getAttribute('data-wiz-range')," +
      "labels: Array.from(document.querySelectorAll('#wiz-range-axis .rp-limit, #wiz-range-axis .rp-now-tag')).map(function (el) { return el.textContent.replace(/\\s+/g, ' ').trim(); })," +
      "band: (function(){ var b=document.querySelector('#wiz-range-axis .rp-band'); return b ? b.style.left + '|' + b.style.width : ''; })()," +
      "lede: document.querySelector('.wiz-lede').textContent," +
      "why: document.querySelector('.wiz-why-body').textContent," +
      "wizardText: document.querySelector('.wiz').textContent," +
      "presetText: Array.from(document.querySelectorAll('[data-wiz-range]')).map(function (b) { return b.textContent.replace(/\\s+/g, ' ').trim(); }).join(' | ')" +
    "})"));
    ok("step 3 presets the -2% / +8% band and draws it in pool units", () => {
      assert.strictEqual(range0.title, "How wide?");
      assert.strictEqual(range0.selected, "jakub");
      assert.ok(range0.labels.some(t => /^Range low0\.0\d+FARTCOIN \/ SOL$/.test(t)), range0.labels.join(" | "));
      assert.ok(range0.labels.some(t => /^Range high0\.0\d+FARTCOIN \/ SOL$/.test(t)), range0.labels.join(" | "));
      assert.ok(range0.labels.some(t => /^NOW 0\.0\d+ FARTCOIN \/ SOL$/.test(t)), range0.labels.join(" | "));
      assert.ok(range0.labels.every(t => t.indexOf("$") === -1), "USD leaked into pool range: " + range0.labels.join(" | "));
      assert.ok(/narrow bands earn more/i.test(range0.lede) && /move more often/i.test(range0.lede), range0.lede);
      assert.ok(/narrower band earns more fees/i.test(range0.why) && /leaves the band more often/i.test(range0.why), range0.why);
      assert.ok(!/Jakub/i.test(range0.wizardText), "owner name must not appear in the public builder: " + range0.wizardText);
      assert.ok(/^-2% \/ \+8%Default$/.test(range0.presetText.split(" | ")[0]), range0.presetText);
      assert.ok(/Default/.test(range0.presetText), range0.presetText);
    });
    await click('[data-wiz-range="pm5"]');
    const range1 = JSON.parse(await evalJs("JSON.stringify({" +
      "selected: (document.querySelector('[data-wiz-range].is-selected') || {}).getAttribute('data-wiz-range')," +
      "low: document.getElementById('w-lower-out').textContent," +
      "up: document.getElementById('w-upper-out').textContent," +
      "band: (function(){ var b=document.querySelector('#wiz-range-axis .rp-band'); return b ? b.style.left + '|' + b.style.width : ''; })()" +
    "})"));
    ok("range presets update the outputs and the drawn band", () => {
      assert.strictEqual(range1.selected, "pm5");
      assert.strictEqual(range1.low, "-5.0%");
      assert.strictEqual(range1.up, "+5.0%");
      assert.notStrictEqual(range1.band, range0.band);
    });
    await evalJs("document.querySelector('.wiz-adv').open = true");
    await setRange("w-lower", 3);
    const range2 = JSON.parse(await evalJs("JSON.stringify({" +
      "low: document.getElementById('w-lower-out').textContent," +
      "selected: (function(){ var el = document.querySelector('[data-wiz-range].is-selected'); return el ? el.getAttribute('data-wiz-range') : null; })()" +
    "})"));
    ok("advanced custom range widths update the axis and drop the preset highlight", () => {
      assert.strictEqual(range2.low, "-3.0%");
      assert.strictEqual(range2.selected, null);
    });
    await click('[data-wiz-range="jakub"]');

    // ---- Step 4: short is always 100% of the pool ----
    await click("#wiz-next");
    const hedge0 = JSON.parse(await evalJs("JSON.stringify({" +
      "title: document.getElementById('wiz-title').textContent," +
      "big: document.getElementById('w-hedge-big').textContent," +
      "out: document.getElementById('w-hedge-out').textContent," +
      "liq: document.getElementById('w-hedge-liq').textContent," +
      "why: document.querySelector('.wiz-why-body').textContent," +
      "hedgeSlider: !!document.getElementById('w-hedge')," +
      "hedgeChip: !!document.querySelector('[data-hedge-preset]')," +
      "levInput: !!document.getElementById('w-lev')," +
      "adv: !!document.querySelector('.wiz-adv')," +
      "wizardText: document.querySelector('.wiz').textContent" +
    "})"));
    ok("step 4 keeps the 100% short wording and shows the split leverage, not a leverage input", () => {
      assert.strictEqual(hedge0.title, "How much to short?");
      assert.strictEqual(hedge0.big, "100%");
      assert.strictEqual(hedge0.out, "Short $3,333 · HL money $1,667 · 2.00x");
      assert.ok(/^If FARTCOIN rises 42\.9% \(from \$[0-9.]+ to \$[0-9.]+\), the short is liquidated and its margin \(\$[0-9,]+\) is lost\.$/.test(hedge0.liq), hedge0.liq);
      assert.ok(/cross margin/i.test(hedge0.why), hedge0.why);
      assert.ok(/5\.0%/.test(hedge0.why), "FARTCOIN 10x market should show 5% maintenance margin: " + hedge0.why);
      assert.strictEqual(hedge0.hedgeSlider, false);
      assert.strictEqual(hedge0.hedgeChip, false);
      assert.strictEqual(hedge0.levInput, false, "leverage must not be a user input");
      assert.strictEqual(hedge0.adv, false, "the short step has no advanced leverage control");
      assert.ok(!/buffer|reserve/i.test(hedge0.wizardText), "wizard must not mention buffer or reserve");
    });

    // ---- Step 5: rule ----
    await open(true);
    await nextSteps(4);
    const rule0 = JSON.parse(await evalJs("JSON.stringify({" +
      "title: document.getElementById('wiz-title').textContent," +
      "selected: (document.querySelector('[data-wiz-rule].is-selected') || {}).getAttribute('data-wiz-rule')," +
      "outValue: document.getElementById('w-rule-out-value').textContent," +
      "outLabel: document.querySelector('[data-wiz-rule=\"out\"] .wiz-opt-label').textContent," +
      "priceValue: document.getElementById('w-rule-price-value').textContent," +
      "priceLabel: document.querySelector('[data-wiz-rule=\"price\"] .wiz-opt-label').textContent" +
    "})"));
    ok("step 5 defaults to waiting 3 hours outside the band", () => {
      assert.strictEqual(rule0.title, "When to move?");
      assert.strictEqual(rule0.selected, "out");
      assert.strictEqual(rule0.outValue, "3 hours");
      assert.strictEqual(rule0.outLabel, "Outside the band");
      assert.strictEqual(rule0.priceValue, "5.0% move");
      assert.strictEqual(rule0.priceLabel, "From the middle");
    });
    await evalJs("document.querySelector('.wiz-adv').open = true");
    await setRange("w-confirm", 6);
    const rule1 = JSON.parse(await evalJs("JSON.stringify({ outValue: document.getElementById('w-rule-out-value').textContent, out: document.getElementById('w-confirm-out').textContent })"));
    ok("confirmation hours in advanced update the plain option label", () => {
      assert.strictEqual(rule1.out, "6h");
      assert.strictEqual(rule1.outValue, "6 hours");
    });
    await click('[data-wiz-rule="price"]');
    const rule2 = JSON.parse(await evalJs("JSON.stringify({ selected: (document.querySelector('[data-wiz-rule].is-selected') || {}).getAttribute('data-wiz-rule') })"));
    assert.strictEqual(rule2.selected, "price");
    await click('[data-wiz-rule="out"]');

    // ---- Step 6: review + start + persistence ----
    await click("#wiz-next");
    const review = JSON.parse(await evalJs("JSON.stringify({" +
      "title: document.getElementById('wiz-title').textContent," +
      "text: document.querySelector('.wiz').textContent.replace(/\\s+/g, ' ').trim()," +
      "why: document.querySelector('.wiz-why-body').textContent," +
      "tiles: Array.from(document.querySelectorAll('.wiz-result')).map(function (el) { return { value: el.querySelector('.wiz-result-value').textContent.replace(/\\s+/g, ''), label: el.querySelector('.wiz-result-label').textContent.trim(), tone: el.className }; })," +
      "summary: Array.from(document.querySelectorAll('.wiz-summary .wiz-sum-chip')).map(function (el) { return el.textContent.trim(); }).join(' | ')," +
      "slot: document.getElementById('wiz-wallet-slot').textContent.replace(/\\s+/g, ' ').trim()," +
      "slotButtons: document.querySelectorAll('#wiz-wallet-slot button').length," +
      "start: !!document.getElementById('wiz-start')" +
    "})"));
    ok("step 6 shows only the numbers that matter with units", () => {
      assert.strictEqual(review.title, "Ready?");
      assert.ok(review.tiles.length === 3, "expected 3 review tiles");
      assert.ok(review.tiles.every(t => /tone-/.test(t.tone)), "review tiles should be coloured");
      assert.ok(/^[-0-9.]+%\/yr$/.test(review.tiles[0].value), review.tiles[0].value);
      assert.strictEqual(review.tiles[0].label, "Estimated yearly yield");
      assert.strictEqual(review.tiles[1].value, "+42.9%");
      assert.strictEqual(review.tiles[1].label, "Price rise to liquidation");
      assert.ok(/^[+-]?\$[0-9,]+$/.test(review.tiles[2].value), review.tiles[2].value);
      assert.strictEqual(review.tiles[2].label, "If coin jumps +50%");
      assert.ok(/impermanent loss/i.test(review.why), review.why);
      assert.ok(review.summary.includes("FARTCOIN / SOL"));
      assert.ok(review.summary.includes("$5,000 total"), review.summary);
      assert.ok(review.summary.includes("Pool $3,333 · HL $1,667"), review.summary);
      assert.ok(review.summary.includes("Range -2.0% / +8.0%"));
      assert.ok(review.summary.includes("Short 100% · 2.00x"), review.summary);
      assert.ok(review.summary.includes("Wait 6h outside"), review.summary);
      assert.ok(!/3\.00x|2\.38x/.test(review.text), "old leverage numbers leaked into step 6");
      assert.strictEqual(review.start, true);
    });
    ok("review leaves a clean slot for the future wallet step and adds no wallet code", () => {
      assert.ok(/Connect wallet|connect a wallet/.test(review.slot), review.slot);
      assert.ok(/Safe/.test(review.slot) && /Auto/.test(review.slot), review.slot);
      assert.strictEqual(review.slotButtons, 0, "wallet slot must not carry a button yet");
    });
    await click("#wiz-start");
    const started = JSON.parse(await evalJs("JSON.stringify({" +
      "status: document.getElementById('wiz-status').textContent," +
      "cls: document.getElementById('wiz-status').className," +
      "override: !!document.getElementById('wiz-reset')," +
      "overrideText: (document.querySelector('.wiz-override') || {}).textContent || ''," +
      "stored: localStorage.getItem('yd.paperState.v1')" +
    "})"));
    ok("Start paper strategy applies the legacy FARTCOIN/SOL position locally", () => {
      assert.ok(/Paper strategy started for FARTCOIN\/SOL/.test(started.status), started.status);
      assert.ok(/good/.test(started.cls), started.cls);
      assert.ok(started.stored, "legacy paper override was not stored");
      assert.ok(/LOCAL OVERRIDE/.test(started.overrideText), started.overrideText);
      const cfg = JSON.parse(started.stored).config;
      assert.ok(Math.abs(cfg.poolUsd - 3333.33) < 1, "pool " + cfg.poolUsd);
      assert.ok(Math.abs(cfg.marginUsd - 1666.67) < 1, "margin " + cfg.marginUsd);
      assert.strictEqual(cfg.reserveUsd, 0, "no idle reserve");
      assert.ok(Math.abs(cfg.mm - 0.05) < 1e-9, "FARTCOIN mm " + cfg.mm);
      assert.ok(Math.abs(cfg.shortNotionalUsd / cfg.marginUsd - 2) < 0.01, "2.00x default");
    });
    await click("#wiz-reset");
    const reset1 = JSON.parse(await evalJs("JSON.stringify({ status: document.getElementById('wiz-status').textContent, stored: localStorage.getItem('yd.paperState.v1'), resetBtn: !!document.getElementById('wiz-reset') })"));
    ok("Reset to paper book clears the local override", () => {
      assert.ok(/Reset FARTCOIN\/SOL/.test(reset1.status), reset1.status);
      assert.ok(!reset1.stored, "override still in storage");
      assert.strictEqual(reset1.resetBtn, false);
    });

    // Start TRUMP/USDC from step 1 and make sure it persists per coin.
    await open(true);
    await click('[data-coin-pick="trump-usdc"]');
    await nextSteps(2);
    const trumpRange = JSON.parse(await evalJs("JSON.stringify({" +
      "labels: Array.from(document.querySelectorAll('#wiz-range-axis .rp-limit, #wiz-range-axis .rp-now-tag')).map(function (el) { return el.textContent.replace(/\\s+/g, ' ').trim(); })" +
    "})"));
    await click("#wiz-next");
    const trumpHedge = JSON.parse(await evalJs("JSON.stringify({" +
      "liq: document.getElementById('w-hedge-liq').textContent," +
      "out: document.getElementById('w-hedge-out').textContent" +
    "})"));
    await nextSteps(2);
    const trumpReview = JSON.parse(await evalJs("JSON.stringify({" +
      "summary: Array.from(document.querySelectorAll('.wiz-summary .wiz-sum-chip')).map(function (el) { return el.textContent.trim(); }).join(' | ')," +
      "headerPill: (document.querySelector('.mast-meta .paper-badge') || {}).textContent || ''," +
      "footerPill: (document.querySelector('.footer-mock') || {}).textContent || ''" +
    "})"));
    ok("switching to TRUMP/USDC keeps the same steps and USDC pool units", () => {
      assert.ok(trumpRange.labels.some(t => /^NOW 0\.\d+ TRUMP \/ USDC$/.test(t)), trumpRange.labels.join(" | "));
      assert.ok(trumpRange.labels.every(t => t.indexOf("$") === -1), "USD leaked into pool axis: " + trumpRange.labels.join(" | "));
      assert.ok(/If TRUMP rises 42\.9% \(from \$[0-9.]+ to \$[0-9.]+\), the short is liquidated/.test(trumpHedge.liq), trumpHedge.liq);
      assert.strictEqual(trumpHedge.out, "Short $3,333 · HL money $1,667 · 2.00x");
      assert.ok(trumpReview.summary.includes("TRUMP / USDC"));
      assert.ok(trumpReview.summary.includes("Short 100% · 2.00x"));
    });
    ok("header and footer show the same paper status", () => {
      assert.ok(trumpReview.headerPill.length > 0, "header status pill missing");
      assert.strictEqual(trumpReview.footerPill, trumpReview.headerPill);
    });
    await click("#wiz-start");
    const trumpStart = JSON.parse(await evalJs("JSON.stringify({" +
      "status: document.getElementById('wiz-status').textContent," +
      "map: localStorage.getItem('yd.coinPaperState.v1')," +
      "legacy: localStorage.getItem('yd.paperState.v1')" +
    "})"));
    ok("Start paper strategy on TRUMP stores a per-coin override without touching FART", () => {
      assert.ok(/Paper strategy started for TRUMP\/USDC/.test(trumpStart.status), trumpStart.status);
      assert.ok(trumpStart.map && /trump-usdc/.test(trumpStart.map), "coin override missing");
      assert.ok(!trumpStart.legacy, "legacy slot should stay untouched");
    });
    await send("Page.navigate", { url: pageUrl });
    await waitReady();
    const reloaded = JSON.parse(await evalJs("JSON.stringify({ trump: document.querySelector('[data-coin-pick=\"trump-usdc\"]').textContent, fart: document.querySelector('[data-coin-pick=\"fart-sol\"]').textContent })"));
    ok("the per-coin override survives a reload and marks only that coin", () => {
      assert.ok(/LOCAL OVERRIDE/.test(reloaded.trump), reloaded.trump);
      assert.ok(!/LOCAL OVERRIDE/.test(reloaded.fart), reloaded.fart);
    });
    await click('[data-coin-pick="trump-usdc"]');
    await nextSteps(5);
    await click("#wiz-reset");
    const reset2 = JSON.parse(await evalJs("JSON.stringify({ status: document.getElementById('wiz-status').textContent, map: localStorage.getItem('yd.coinPaperState.v1') })"));
    ok("Reset on TRUMP clears only its override", () => {
      assert.ok(/Reset TRUMP\/USDC/.test(reset2.status), reset2.status);
      assert.ok(!reset2.map || reset2.map.indexOf("trump-usdc") === -1, reset2.map);
    });

    // USELESS has 3x HL max leverage -> 16.7% maintenance margin and +28.6% liq at 3333/1667.
    await open(true);
    await click('[data-coin-pick="useless-sol"]');
    await nextSteps(3);
    const uselessHedge = JSON.parse(await evalJs("JSON.stringify({" +
      "liq: document.getElementById('w-hedge-liq').textContent," +
      "out: document.getElementById('w-hedge-out').textContent," +
      "why: document.querySelector('.wiz-why-body').textContent" +
    "})"));
    ok("USELESS keeps its own 3x-market maintenance margin of 16.7%", () => {
      assert.ok(/16\.7%/.test(uselessHedge.why), uselessHedge.why);
      assert.ok(/If USELESS rises 28\.6% /.test(uselessHedge.liq), uselessHedge.liq);
      assert.strictEqual(uselessHedge.out, "Short $3,333 · HL money $1,667 · 2.00x");
    });
    await click("#wiz-next");
    await click("#wiz-next");
    await click("#wiz-start");
    const uselessStart = JSON.parse(await evalJs("JSON.stringify({" +
      "status: document.getElementById('wiz-status').textContent," +
      "map: localStorage.getItem('yd.coinPaperState.v1')" +
    "})"));
    ok("starting USELESS stores its own maintenance margin and zero reserve", () => {
      assert.ok(/Paper strategy started for USELESS\/SOL/.test(uselessStart.status), uselessStart.status);
      const cfg = JSON.parse(uselessStart.map)["useless-sol"].config;
      assert.ok(Math.abs(cfg.mm - 1 / 6) < 1e-9, "USELESS mm " + cfg.mm);
      assert.strictEqual(cfg.reserveUsd, 0);
      assert.ok(Math.abs(cfg.marginUsd - 1666.67) < 1, "margin " + cfg.marginUsd);
    });

    // ---- Geometry at both widths, every coin and step, advanced open too ----
    for (const width of [390, 1440]) {
      await send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 720 });
      for (const coinId of ["fart-sol", "trump-usdc", "useless-sol"]) {
        await open(true);
        await click('[data-coin-pick="' + coinId + '"]');
        for (let step = 0; step < 6; step++) {
          let m = JSON.parse(await evalJs(MEASURE));
          ok(coinId + " step " + (step + 1) + " fits without overflow, clipping or label overlap at " + width, () => {
            assert.ok(!m.error, m.error);
            assert.ok(m.scrollW <= m.vw + 1, "scrollWidth " + m.scrollW + " > " + m.vw);
            assert.deepStrictEqual(m.overflow, [], "overflow: " + m.overflow.join(", "));
            assert.deepStrictEqual(m.clipped, [], "clipped: " + m.clipped.join(", "));
            m.axes.forEach((ax) => {
              assert.deepStrictEqual(ax.overlaps, [], "label overlaps: " + ax.overlaps.join(", "));
              assert.deepStrictEqual(ax.outside, [], "label outside axis: " + ax.outside.join(", "));
              ax.labels.forEach((t) => assert.ok(t.indexOf("$") === -1, "USD leaked into pool axis: " + t));
            });
          });
          await evalJs("Array.from(document.querySelectorAll('#wizard-host .wiz-why')).forEach(function (d) { d.open = true; });");
          await sleep(80);
          const mw = JSON.parse(await evalJs(MEASURE));
          ok(coinId + " step " + (step + 1) + " why open fits at " + width, () => {
            assert.ok(mw.scrollW <= mw.vw + 1, "scrollWidth " + mw.scrollW + " > " + mw.vw);
            assert.deepStrictEqual(mw.overflow, [], "overflow why: " + mw.overflow.join(", "));
            assert.deepStrictEqual(mw.clipped, [], "clipped why: " + mw.clipped.join(", "));
          });
          if (step === 2 || step === 3 || step === 4) {
            await evalJs("Array.from(document.querySelectorAll('#wizard-host .wiz-adv')).forEach(function (d) { d.open = true; });");
            await sleep(80);
            const ma = JSON.parse(await evalJs(MEASURE));
            ok(coinId + " step " + (step + 1) + " advanced open fits at " + width, () => {
              assert.ok(ma.scrollW <= ma.vw + 1, "scrollWidth " + ma.scrollW + " > " + ma.vw);
              assert.deepStrictEqual(ma.overflow, [], "overflow advanced: " + ma.overflow.join(", "));
              assert.deepStrictEqual(ma.clipped, [], "clipped advanced: " + ma.clipped.join(", "));
            });
          }
          if (step < 5) await click("#wiz-next");
        }
      }
    }

    ws.close();
    console.log("\n" + n + " strategy wizard checks passed");
  } finally {
    proc.kill();
    await sleep(200);
    try { fs.unlinkSync(tempFile); } catch (e) { /* already gone */ }
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (e) { /* Windows may hold it */ }
  }
})().catch(err => {
  console.error(err.stack || err.message);
  proc.kill();
  try { fs.unlinkSync(tempFile); } catch (e) { /* ignore */ }
  process.exit(1);
});
