/* Render smoke: headless Chrome loads each page from file://, runs its classic
   scripts, and the DOM must come back populated and clean.
   Run: node tests/render.test.js  (skips if Chrome is not installed) */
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
const chrome = candidates.find(p => fs.existsSync(p));

if (!chrome) {
  console.log("SKIP render smoke: no Chrome binary found");
  process.exit(0);
}

const pages = {
  "index.html": ["Yield manager", "Paper position", "Paper equity", "Pool price", "Market inputs"],
  "strategy.html": ["FARTCOIN/SOL hedged LP", "Projected net APR", "Liquidation safety", "Presets and apply", "vs FART price", "Market marks"],
  "scanner.html": ["Pool scanner", "Where the next hedge lives", "Known reference", "FARTCOIN", "Vol / liq", "SHORTS PAY"],
  "data.html": ["Data status", "Field ledger", "Source health", "Legend", "Snapshot"]
};

// Mock mode makes the DOM deterministic whether or not a live snapshot has
// been generated. The live path is covered by tests/data.test.js instead.
function pageUrl(page) {
  return pathToFileURL(path.join(root, page)).href + "?mock=1";
}

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }

function render(page) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "yd-render-"));
  try {
    return execFileSync(chrome, [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--user-data-dir=" + profile,
      "--virtual-time-budget=5000",
      "--window-size=1440,900",
      "--dump-dom",
      pageUrl(page)
    ], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 45000 });
  } finally {
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch (e) { /* Chrome can hold the profile briefly on Windows */ }
  }
}

function mainOf(dom) {
  const m = dom.match(/<main[^>]*>([\s\S]*?)<\/main>/);
  assert.ok(m, "no <main> in rendered DOM");
  return m[1];
}

console.log("Chrome: " + chrome);

for (const [page, needles] of Object.entries(pages)) {
  const dom = render(page);
  const main = mainOf(dom);

  ok(page + " renders its script-built content", () => {
    assert.ok(main.length > 800, page + " main is nearly empty (" + main.length + " chars)");
    for (const needle of needles) {
      assert.ok(main.includes(needle), page + " main missing \"" + needle + "\"");
    }
  });

  ok(page + " injects the shared shell around the page", () => {
    assert.ok(dom.includes("DeltaZero"), page + " missing masthead brand");
    assert.ok(dom.includes('src="assets/brand/deltazero-icon.png"'), page + " missing masthead icon");
    const scannerBadge = /PUBLIC SNAPSHOT|STALE SNAPSHOT|OLD SNAPSHOT|NO SNAPSHOT/.test(dom);
    assert.ok(dom.includes("PAPER / MOCK") || (page === "scanner.html" && scannerBadge),
      page + " missing status badge");
    assert.ok(dom.includes('<footer class="footer"'), page + " missing footer");
    assert.ok(dom.includes('aria-current="page"'), page + " missing active nav state");
    assert.ok(/<nav class="mast-nav"/.test(dom), page + " missing primary nav");
  });

  ok(page + " renders no broken values or legacy classes", () => {
    assert.ok(!/\bNaN\b|>undefined<|\[object Object\]/.test(main), page + " main contains a broken value");
    assert.ok(!/class="(chip|card|kpis|stat)[ "]/i.test(main), page + " main still uses the old design classes");
  });
}

const strategy = render("strategy.html");
ok("strategy starts on the builder step with the old lab collapsed in details", () => {
  const main = mainOf(strategy);
  assert.ok(main.includes('id="wizard-host"'), "wizard host missing");
  assert.ok(main.includes("Which pool?"), "step 1 title missing");
  assert.ok(main.includes('role="progressbar"'), "progress bar missing");
  assert.ok(main.includes("1 / 6"), "step indicator missing");
  assert.ok(/class="wiz-why"/.test(main), "Why? reveal missing");
  assert.ok(/id="research-details">/.test(main), "research details should be closed by default");
  assert.ok(/data-coin-pick/.test(main), "pool choice cards missing");
});
ok("strategy controls render with values, outputs and charts", () => {
  const main = mainOf(strategy);
  for (const id of ["c-capital", "c-leverage", "c-hedge", "c-hedge-threshold", "c-hedge-rebalances", "c-lower", "c-upper", "c-rule", "c-confirm", "c-target", "c-autodelever"]) {
    assert.ok(main.includes('id="' + id + '"'), "strategy missing control #" + id);
  }
  assert.ok(/<output id="c-capital-out"/.test(main), "capital has no live output");
  assert.ok(/id="pnl-chart"[^>]*>\s*<svg/.test(main), "PnL chart did not render");
  assert.ok(/id="risk-chart"[^>]*>\s*<svg/.test(main), "risk chart did not render");
  assert.ok(/id="out-net-pct"[^>]*>[-0-9.]+</.test(main), "net APR did not render");
  assert.ok(/Original setup/.test(main), "Original setup preset missing");
  assert.ok(/Re-centre log/.test(main), "re-centre log missing");
  assert.ok(/Below range/.test(main), "below-range readout missing");
  assert.ok(!/\bNaN\b|>undefined</.test(main), "controls rendered a broken value");
});

const overview = render("index.html");
ok("overview renders the hero, range desk, PnL bars and equity chart", () => {
  const main = mainOf(overview);
  assert.ok(/class="yd-hero"/.test(main), "hero tiles missing");
  assert.ok(/FARTCOIN\/SOL hedged LP/.test(main), "strategy name missing");
  assert.ok(/class="panel yd-coin-card"/.test(main), "coin card missing");
  assert.ok(/rp-band/.test(main), "range desk missing");
  assert.ok(/class="yd-stack"/.test(main), "PnL stack missing");
  assert.ok(/Realised/.test(main) && /Unrealised/.test(main) && /Yield/.test(main), "portfolio PnL rows missing");
  assert.ok(/Below range/.test(main), "below-range readout missing");
  assert.ok(/IL estimate/.test(main) && /Hedge \/ short/.test(main), "engine PnL lines missing");
  assert.ok(/Re-centre log/.test(main), "re-centre log missing");
  assert.ok(/<svg/.test(main), "equity chart missing");
  assert.ok(/MOCK PRICE/.test(overview), "the one global mock status chip is missing");
  assert.ok(/Market inputs/.test(main), "market inputs strip missing");
  assert.ok(/Pool price/.test(main), "pool price in quote units missing");
  assert.ok(/Hyperliquid short: price \$/.test(main), "labeled short summary line missing");
  assert.ok(!/HL short liq|Short liq \$/.test(main), "USD short liquidation label and legend must stay out of the range bar");
  assert.ok(!/Marks [^<]*HL/.test(main), "marks line must not carry the short price");
  assert.ok(!/SOL \/ Orca|Position range \/ FARTCOIN/.test(main), "pool card still shows USD pool token prices");
  assert.ok(/id="data"|href="data.html"/.test(overview), "data page link missing");
  assert.ok(!/class="term-table strategy-table"/.test(main), "the duplicated strategy table is back");
  assert.ok(!/\bNaN\b|\bInfinity\b|>undefined</.test(main), "overview rendered a broken value");
});

const dataPage = render("data.html");
ok("data page renders the summary, sources and full ledger", () => {
  const main = mainOf(dataPage);
  assert.ok(/Data status/.test(main), "title missing");
  assert.ok(/live/.test(main) && /mock/.test(main), "status counts missing");
  assert.ok(/ledger-table/.test(main), "ledger table missing");
  assert.ok(/market\.fartUsd/.test(main), "ledger paths missing");
  assert.ok(/node services\/market-data\/snapshot\.js/.test(main), "refresh command missing");
  assert.ok(!/\bNaN\b|>undefined</.test(main), "data page rendered a broken value");
});

console.log("\n" + n + " render checks passed");
