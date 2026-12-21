#!/usr/bin/env node
/* Screenshots of the dashboard from the committed data, plus an overlap and
   clipping check, with headless Chrome over the DevTools protocol (no npm
   dependency; Node 22 has fetch and WebSocket built in).

   node scripts/screenshot.js --out reports/x --prefix before [--widths 1440,390]
        [--coin useless-sol] [--page index.html] [--mock] [--forbid "archiv|\\brun \\d"]

   For every width it writes:
     <prefix>-<page>-<width>.png        full page
     <prefix>-hero-<width>.png          portfolio totals row (index only)
     <prefix>-card-<coin>-<width>.png   one coin card, book history opened
   and prints any element that overflows the viewport or clips its text.
   --forbid <regex> (case-insensitive) fails the run when the rendered page
   text, or any title/aria-label attribute, matches: e.g. leftover wording. */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { pathToFileURL } = require("url");

const root = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const a = { out: null, prefix: "shot", widths: [1440, 390], coin: "useless-sol", page: "index.html", mock: false, forbid: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--out") a.out = argv[++i];
    else if (k === "--prefix") a.prefix = argv[++i];
    else if (k === "--widths") a.widths = argv[++i].split(",").map(Number);
    else if (k === "--coin") a.coin = argv[++i];
    else if (k === "--page") a.page = argv[++i];
    else if (k === "--mock") a.mock = true;
    else if (k === "--forbid") a.forbid = new RegExp(argv[++i], "i");
    else throw new Error("Unknown argument: " + k);
  }
  if (!a.out) throw new Error("--out <dir> is required");
  return a;
}

const candidates = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium"
].filter(Boolean);

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

const MEASURE = "(() => {" +
  "var vw = document.documentElement.clientWidth;" +
  "var all = Array.prototype.slice.call(document.querySelectorAll('body *'));" +
  "var bad = all.filter(function (el) { var s = getComputedStyle(el); if (s.position === 'fixed' || s.display === 'none') return false;" +
    "var r = el.getBoundingClientRect(); return r.width > 0 && r.right > vw + 1; })" +
    ".map(function (el) { return el.tagName.toLowerCase() + '.' + String(el.className || '').trim().split(/\\s+/).join('.'); }).slice(0, 12);" +
  "var clipped = all.filter(function (el) { if (el.children.length || !(el.textContent || '').trim()) return false;" +
    "if (el.namespaceURI === 'http://www.w3.org/2000/svg' || el.classList.contains('visually-hidden')) return false;" +
    "var s = getComputedStyle(el); if (s.display === 'none' || s.overflowX === 'auto' || s.overflowX === 'scroll') return false;" +
    "return el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1; })" +
    ".map(function (el) { return el.tagName.toLowerCase() + '.' + String(el.className || '').trim().split(/\\s+/).join('.') + ' text=' + (el.textContent || '').trim().slice(0, 40); }).slice(0, 12);" +
  "return JSON.stringify({ vw: vw, scrollW: document.documentElement.scrollWidth, bad: bad, clipped: clipped });" +
"})()";

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const chrome = candidates.find((p) => fs.existsSync(p));
  if (!chrome) throw new Error("No Chrome binary found (set CHROME_PATH)");
  const outDir = path.resolve(root, args.out);
  fs.mkdirSync(outDir, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "yd-shot-"));
  const port = 9600 + (process.pid % 200);
  const proc = spawn(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--user-data-dir=" + profile, "--remote-debugging-port=" + port, "--window-size=1440,900", "about:blank"],
  { stdio: ["ignore", "ignore", "ignore"] });
  let failures = 0;
  try {
    let t = null;
    for (let i = 0; i < 80 && !t; i++) {
      try {
        const list = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
        t = list.find((x) => x.type === "page") || null;
      } catch (e) { /* not up yet */ }
      if (!t) await sleep(100);
    }
    if (!t) throw new Error("Chrome DevTools did not start");
    const ws = new WebSocket(t.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener("open", res); ws.addEventListener("error", rej); });
    let seq = 0;
    const pending = new Map();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data.toString());
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
      }
    });
    const send = (method, params) => new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
    const evaluate = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true })).result.value;
    await send("Page.enable");
    await send("Runtime.enable");
    const url = pathToFileURL(path.join(root, args.page)).href + (args.mock ? "?mock=1" : "");
    const base = args.page.replace(/\.html$/, "");

    async function shoot(file, clip) {
      const res = await send("Page.captureScreenshot", Object.assign({ format: "png", captureBeyondViewport: true }, clip ? { clip } : {}));
      fs.writeFileSync(path.join(outDir, file), Buffer.from(res.data, "base64"));
      console.log("wrote " + path.join(args.out, file));
    }

    for (const width of args.widths) {
      const mobile = width < 600;
      await send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile });
      await send("Page.navigate", { url });
      for (let i = 0; i < 50; i++) {
        await sleep(100);
        if (await evaluate("document.readyState") === "complete") break;
      }
      await sleep(400);
      // Open the book history of the chosen coin so the top-up list is visible.
      await evaluate("(function(){var c=document.querySelector('[data-coin=\"" + args.coin + "\"] details.yd-history');if(c)c.open=true;})()");
      await sleep(150);
      const m = JSON.parse(await evaluate(MEASURE));
      const problems = m.bad.length || m.clipped.length || m.scrollW > m.vw + 1;
      if (problems) failures++;
      console.log((problems ? "LAYOUT PROBLEM " : "layout ok ") + width + "px " + JSON.stringify(m));
      if (args.forbid) {
        // Open every <details> so collapsed lists are checked too.
        const text = await evaluate("(function(){document.querySelectorAll('details').forEach(function(d){d.open=true;});" +
          "var t=document.body.innerText;document.querySelectorAll('[title],[aria-label]').forEach(function(e){" +
          "t+='\\n'+(e.getAttribute('title')||'')+' '+(e.getAttribute('aria-label')||'');});return t;})()");
        const hits = String(text).split(/\n/).filter((line) => args.forbid.test(line)).slice(0, 12);
        if (hits.length) failures++;
        console.log((hits.length ? "FORBIDDEN TEXT " : "text ok ") + width + "px /" + args.forbid.source + "/" +
          (hits.length ? "\n  " + hits.map((l) => l.trim().slice(0, 160)).join("\n  ") : ""));
        await evaluate("(function(){document.querySelectorAll('details').forEach(function(d){d.open=false;});" +
          "var c=document.querySelector('[data-coin=\"" + args.coin + "\"] details.yd-history');if(c)c.open=true;})()");
        await sleep(150);
      }
      const h = await evaluate("Math.ceil(document.documentElement.scrollHeight)");
      await send("Emulation.setDeviceMetricsOverride", { width, height: Math.min(h, 16000), deviceScaleFactor: 1, mobile });
      await sleep(250);
      await shoot(args.prefix + "-" + base + "-" + width + ".png");
      const rect = async (sel) => JSON.parse(await evaluate("(function(){var e=document.querySelector('" + sel.replace(/'/g, "\\'") +
        "');if(!e)return 'null';var r=e.getBoundingClientRect();return JSON.stringify({x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height,scale:1});})()"));
      const hero = await rect(".yd-hero");
      if (hero) await shoot(args.prefix + "-hero-" + width + ".png", hero);
      const card = await rect("[data-coin=\"" + args.coin + "\"]");
      if (card) await shoot(args.prefix + "-card-" + args.coin + "-" + width + ".png", card);
    }
    ws.close();
  } finally {
    proc.kill();
    await sleep(300);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* Chrome may still hold files */ }
  }
  if (failures) {
    console.error(failures + " check(s) failed (layout or forbidden text)");
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err.stack || err.message);
  process.exitCode = 1;
});
