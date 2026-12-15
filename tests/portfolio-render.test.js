/* Headless Chrome render of a three-coin portfolio state on the overview page.
   Run: node tests/portfolio-render.test.js (skips if Chrome is not installed) */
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
  console.log("SKIP portfolio render: no Chrome binary found");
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
  st.asOf = "2026-12-14 11:00 UTC";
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
    rangeLow: ratio * 0.98,
    rangeHigh: ratio * 1.08,
    baseRangeLow: ratio * 0.98,
    baseRangeHigh: ratio * 1.08
  });
  st.marks = {
    fartUsd: meta.base, solUsd: meta.quote, ratio, poolFartUsd: meta.base, poolSolUsd: meta.quote,
    hlFartUsd: meta.hl, hlSolUsd: meta.quote, source: "Test snapshot", asOf: "2026-12-14 11:00 UTC", status: "live"
  };
  st.accruals = {
    feesEarnedUsd: meta.fees, fundingReceivedUsd: 0, recentreCostUsd: 0, recentres: 0,
    realisedPnlUsd: meta.realised, injectedUsd: 0
  };
  st.recentres = [];
  st.history = [{ date: "2026-12-14", equityUsd: meta.capitalUsd + meta.realised + meta.fees }];
  st.engine = {
    schema: "yd.paper-engine-state/1", mode: "live", tickMinutes: 10, triggerHours: 3, tickCount: 1,
    lastTickAt: "2026-12-14T11:00:00.000Z", feeSource: "orca-fee-growth",
    below: { hours: 0, side: null, since: null }
  };
  return st;
}

const coins = [
  { id: "fart-sol", strategyId: "fart-sol-hedged-lp", symbol: "FARTCOIN", quote: "SOL", name: "FARTCOIN/SOL hedged LP", marketFields: { baseUsd: "market.fartUsd", quoteUsd: "market.solUsd", hlBaseUsd: "market.hlFartUsd" }, state: coinState({ id: "fart-sol", symbol: "FARTCOIN", quote: "SOL", capitalUsd: 15000, base: 0.05839, quote: 57.189, hl: 0.0585, fees: 135.68, realised: 0 }) },
  { id: "trump-usdc", strategyId: "trump-usdc-hedged-lp", symbol: "TRUMP", quote: "USDC", name: "TRUMP/USDC hedged LP", marketFields: { baseUsd: "market.trumpUsd", quoteUsd: "market.usdcUsd", hlBaseUsd: "market.hlTrumpUsd", hlQuoteUsd: "market.usdcUsd" }, state: coinState({ id: "trump-usdc", symbol: "TRUMP", quote: "USDC", capitalUsd: 5000, base: 0.82, quote: 1, hl: 0.819, fees: 3.2, realised: 8.5 }) },
  { id: "useless-sol", strategyId: "useless-sol-hedged-lp", symbol: "USELESS", quote: "SOL", name: "USELESS/SOL hedged LP", marketFields: { baseUsd: "market.uselessUsd", quoteUsd: "market.uselessSolUsd", hlBaseUsd: "market.hlUselessUsd", hlQuoteUsd: "market.uselessSolUsd" }, state: coinState({ id: "useless-sol", symbol: "USELESS", quote: "SOL", capitalUsd: 5000, base: 0.079, quote: 57.2, hl: 0.0789, fees: 4.1, realised: -2 }) }
];

const portfolio = Object.assign(JSON.parse(JSON.stringify(coins[0].state)), {
  portfolio: { schema: "yd.paper-portfolio/1", asOf: "2026-12-14 11:00 UTC", priceSource: "LIVE", capitalUsd: 25000, coins }
});

const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const injection = '<script>window.YDPaperState = ' + JSON.stringify(portfolio) + ';</script>';
const tempHtml = html.replace('<script src="js/data.js"></script>', injection + '\n  <script src="js/data.js"></script>');
const tempFile = path.join(root, "yd-portfolio-render-fixture.html");
fs.writeFileSync(tempFile, tempHtml, "utf8");

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }

try {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "yd-portfolio-render-"));
  let dom;
  try {
    dom = execFileSync(chrome, [
      "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
      "--user-data-dir=" + profile, "--virtual-time-budget=5000", "--window-size=1440,900",
      "--dump-dom", pathToFileURL(tempFile).href
    ], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 45000 });
  } finally {
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (e) { /* Windows may hold it briefly */ }
  }
  const m = dom.match(/<main[^>]*>([\s\S]*?)<\/main>/);
  const main = m ? m[1] : "";
  ok("the overview renders all three coin cards and the portfolio totals", () => {
    assert.ok(main.length > 1200, "overview main is nearly empty");
    assert.ok(/Paper equity/.test(main));
    assert.ok(/FARTCOIN\/SOL hedged LP/.test(main));
    assert.ok(/TRUMP\/USDC hedged LP/.test(main));
    assert.ok(/USELESS\/SOL hedged LP/.test(main));
    assert.strictEqual((main.match(/class="panel yd-coin-card"/g) || []).length, 3, "expected 3 coin cards");
    assert.ok(/Realised/.test(main) && /Unrealised/.test(main) && /Yield/.test(main));
    assert.ok(/IL estimate/.test(main) && /Hedge \/ short/.test(main));
    assert.ok(/rp-band/.test(main), "range desk missing");
    assert.ok(/yd-stack/.test(main), "PnL stack missing");
    assert.ok(!/rp-scale/.test(main), "floating tick row should be gone");
    assert.strictEqual((main.match(/rp-now-tag">NOW \$/g) || []).length, 3, "every card should price its NOW marker");
    assert.strictEqual((main.match(/rp-entry-tag">Entry \$/g) || []).length, 3, "every card should price its Entry marker");
    assert.strictEqual((main.match(/rp-limit-label">Range low</g) || []).length, 3, "every card should label its low bound");
    assert.strictEqual((main.match(/rp-limit-label">Range high</g) || []).length, 3, "every card should label its high bound");
    assert.ok(/FARTCOIN \/ SOL/.test(main), "FARTCOIN/SOL should keep its base/quote label");
    assert.ok(/USELESS \/ SOL/.test(main), "USELESS/SOL should keep its base/quote label");
    assert.ok(/TRUMP \/ USDC/.test(main), "TRUMP/USDC should keep its direct pair label");
    assert.ok(!/SOL \/ FARTCOIN/.test(main), "FARTCOIN/SOL must not auto-flip");
    assert.ok(!/SOL \/ USELESS/.test(main), "USELESS/SOL must not auto-flip");
    assert.ok(!/USDC \/ TRUMP/.test(main), "TRUMP/USDC must not flip");
    const subs = main.match(/class="rp-limit-sub"[^>]*>([^<]+)</g) || [];
    assert.strictEqual(subs.length, 6, "expected six range bound pair sublabels");
    subs.forEach((s) => {
      const body = s.replace(/^[^>]*>/, "").replace(/<$/, "");
      assert.ok(/ (FARTCOIN|USELESS|TRUMP) \/ (SOL|USDC)$/.test(body), "rendered label should be base/quote: " + body);
    });
    const nowPrices = main.match(/rp-now-tag">NOW \$([0-9.]+)</g) || [];
    assert.strictEqual(nowPrices.length, 3, "expected three NOW prices");
    nowPrices.forEach((p) => {
      const n = p.match(/\$([0-9.]+)</);
      const decimals = n ? (n[1].split(".")[1] || "").length : 99;
      assert.ok(decimals <= 3, "NOW price has more than 3 decimals: " + p);
    });
    assert.ok(!/\bNaN\b|\bInfinity\b|>undefined<|\[object Object\]/.test(main), "broken value in rendered overview");
  });
} finally {
  try { fs.unlinkSync(tempFile); } catch (e) { /* already gone */ }
}

console.log("\n" + n + " portfolio render checks passed");
