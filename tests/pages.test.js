/* Static page integrity: links resolve, script hooks exist, shared shell is wired,
   no secrets or em dashes. Run: node tests/pages.test.js */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const pages = {
  "index.html": { script: "js/overview.js", root: "overview-root", active: "overview" },
  "strategy.html": { script: "js/strategy.js", root: "strategy-root", active: "strategy" },
  "scanner.html": { script: "js/scanner.js", root: "scanner-root", active: "scanner" },
  "data.html": { script: "js/data-page.js", root: "data-root", active: "data" }
};
const scripts = [
  "js/ui.js", "js/model.js", "js/mock-data.js", "js/chart.js", "js/range.js", "js/portfolio.js", "js/paper.js",
  "js/presets.js", "js/paper-state.js", "js/provenance.js", "js/live-data.js",
  "js/yield-history.js", "js/data.js", "js/overview.js", "js/strategy.js",
  "js/scanner-data.js", "js/scanner-model.js", "js/scanner.js", "js/data-page.js"
];
const docs = ["README.md", "ROADMAP.md", "STATUS.md"];

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function read(p) { return fs.readFileSync(path.join(root, p), "utf8"); }

const html = {};
Object.keys(pages).forEach(p => { html[p] = read(p); });

ok("every page has a viewport meta and a title", () => {
  for (const p of Object.keys(pages)) {
    assert.ok(/<meta name="viewport"/.test(html[p]), p + " viewport");
    assert.ok(/<title>[^<]+<\/title>/.test(html[p]), p + " title");
    assert.ok(/<title>[^<]*DeltaZero[^<]*<\/title>/.test(html[p]), p + " title missing DeltaZero");
  }
});

ok("every page carries the DeltaZero brand assets", () => {
  for (const p of Object.keys(pages)) {
    assert.ok(html[p].includes('rel="icon"'), p + " has no favicon link");
    assert.ok(html[p].includes("assets/brand/deltazero-icon.svg"), p + " missing SVG favicon");
    assert.ok(html[p].includes("assets/brand/favicon-32.png"), p + " missing 32px favicon");
    assert.ok(html[p].includes("assets/brand/favicon-64.png"), p + " missing 64px favicon");
  }
  const ui = read("js/ui.js");
  assert.ok(ui.includes("assets/brand/deltazero-icon.png"), "masthead icon missing");
  assert.ok(ui.includes("DeltaZero"), "masthead brand name missing");
  const readme = read("README.md");
  assert.ok(readme.includes("assets/brand/deltazero-a-gold.png"), "README logo missing");
  assert.ok(/^# DeltaZero$/m.test(readme), "README title missing");
  for (const f of ["deltazero-a-gold.png", "deltazero-icon.png", "deltazero-icon.svg", "favicon-32.png", "favicon-64.png", "make_logo.py", "make_favicons.py"]) {
    assert.ok(fs.existsSync(path.join(root, "assets/brand", f)), "assets/brand/" + f + " missing");
  }
});

ok("every local stylesheet and script resolves", () => {
  for (const p of Object.keys(pages)) {
    const refs = [...html[p].matchAll(/(?:href|src)="([^"]+)"/g)].map(m => m[1]);
    for (const ref of refs) {
      if (/^(https?:|#|mailto:)/.test(ref)) continue;
      assert.ok(fs.existsSync(path.join(root, ref)), p + " missing " + ref);
    }
  }
});

ok("every page uses the shared terminal shell", () => {
  for (const [p, cfg] of Object.entries(pages)) {
    assert.ok(html[p].includes('css/terminal.css'), p + " does not load css/terminal.css");
    assert.ok(html[p].includes('id="site-top"'), p + " has no #site-top");
    assert.ok(html[p].includes("data-footer"), p + " has no [data-footer]");
    assert.ok(html[p].includes('id="' + cfg.root + '"'), p + " has no #" + cfg.root);
    assert.ok(html[p].includes("js/ui.js"), p + " does not load js/ui.js");
    assert.ok(html[p].includes(cfg.script), p + " does not load " + cfg.script);
    const pageScript = read(cfg.script);
    assert.ok(new RegExp('UI\\.init\\("' + cfg.active + '"').test(pageScript),
      cfg.script + " does not call UI.init(\"" + cfg.active + "\")");
  }
});

ok("the old stylesheet and chart library are gone", () => {
  assert.ok(!fs.existsSync(path.join(root, "css/styles.css")), "css/styles.css still exists");
  assert.ok(!fs.existsSync(path.join(root, "js/charts.js")), "js/charts.js still exists");
  for (const f of Object.keys(pages).concat(scripts)) {
    assert.ok(!/styles\.css|charts\.js/.test(read(f)), f + " still references the old stylesheet or charts");
  }
});

ok("every getElementById hook exists in its page or its script", () => {
  for (const [p, cfg] of Object.entries(pages)) {
    const src = read(cfg.script);
    const ids = [...src.matchAll(/getElementById\("([^"]+)"\)/g)].map(m => m[1]);
    for (const id of ids) {
      assert.ok(html[p].includes('id="' + id + '"') || src.includes('id="' + id + '"'),
        cfg.script + " needs #" + id + " in " + p);
    }
  }
});

ok("no em dashes, no obvious secrets, no real wallet patterns", () => {
  const files = Object.keys(pages).concat(scripts, docs);
  for (const f of files) {
    const s = read(f);
    assert.ok(!s.includes("—"), f + " contains an em dash");
    assert.ok(!/(TELEGRAM_BOT_TOKEN|PRIVATE_KEY|API_KEY)\s*[:=]\s*["'][^"']{8,}/i.test(s), f + " looks like a secret assignment");
    assert.ok(!/0x[0-9a-fA-F]{20,}/.test(s), f + " contains a wallet-like hex address");
  }
});

ok("the mock and paper labels are present in the shared header and footer", () => {
  const ui = read("js/ui.js");
  assert.ok(/PAPER \/ MOCK/.test(ui));
  assert.ok(/paper-badge/.test(ui));
  assert.ok(/footer-mock/.test(ui));
  assert.ok(/MOCK PRICE/.test(ui));
});

ok("the overview is a yield manager with hero tiles, a range desk and paper position", () => {
  const s = read("js/overview.js");
  for (const needle of ["Yield manager", "YDPortfolio.totalsHtml", "Paper position", "What is real"]) {
    assert.ok(s.includes(needle), "overview.js missing " + needle);
  }
  const p = read("js/portfolio.js");
  for (const needle of ["YDPortfolio", "yd-coin-card", "Paper equity", "Realised", "Unrealised", "Yield"]) {
    assert.ok(p.includes(needle), "portfolio.js missing " + needle);
  }
  assert.ok(html["index.html"].includes("js/portfolio.js"), "index.html does not load js/portfolio.js");
  assert.ok(!/strategy-table/.test(s), "overview still carries the duplicated strategy table");
  assert.ok(!/Phases/.test(s), "overview still carries the old phase block");
  assert.ok(!/The contract/.test(s), "overview still carries the old contract block");
});

ok("the strategy page exposes live controls, charts and presets", () => {
  const s = read("js/strategy.js");
  for (const needle of [
    "Projected net APR", "Liquidation safety", "Presets and apply", "Tail risks",
    "P&L vs FART price", "Risk vs return", "Apply selected config",
    "c-hedge", "c-hedge-threshold", "c-leverage", "c-lower", "c-upper",
    "c-confirm", "c-target", "Hedge rebalance threshold"
  ]) {
    assert.ok(s.includes(needle), "strategy.js missing " + needle);
  }
  assert.ok(!/id="submit"/.test(s), "strategy page must recalculate without a submit button");
});

ok("the strategy page is a step-by-step builder with the old lab collapsed", () => {
  const s = read("js/strategy.js");
  for (const needle of [
    "Which pool?", "How much?", "How wide?", "How much to short?",
    "When to move?", "Ready?", "Start paper strategy",
    "Advanced", "Details / research", "wiz-wallet-slot", "wiz-why", "wiz-progress"
  ]) {
    assert.ok(s.includes(needle), "strategy.js missing wizard copy: " + needle);
  }
  assert.ok(html["strategy.html"].includes("js/portfolio.js"), "strategy.html does not load js/portfolio.js");
  assert.ok(/id="research-details"/.test(s), "research details container missing");
  assert.ok(!/Default · Jakub/.test(s), "owner name must not appear on the public default preset");
  assert.ok(s.includes("lpSharePct: 200 / 3") && s.includes("leverage: 3"), "builder defaults should follow the 2/3 pool, 3x rule");
});

ok("the scanner is a sourced pool screen with filters and a reference row", () => {
  const s = read("js/scanner.js");
  for (const needle of [
    "Pool scanner", "Where the next hedge lives", "HL listed", "Solana only",
    "Dying only", "Vol / liq", "Known reference", "node services/scanner/scan.js",
    "data-min-tvl"
  ]) {
    assert.ok(s.includes(needle), "scanner.js missing " + needle);
  }
  assert.ok(!/One strategy first|parked|scannerRows|f-ratio|f-dn|f-hedge/.test(s), "scanner still carries the parked page or the old mock table");
  const html = read("scanner.html");
  const order = ["js/ui.js", "js/scanner-data.js", "js/scanner-model.js", "js/scanner.js"];
  let at = -1;
  for (const script of order) {
    const next = html.indexOf(script);
    assert.ok(next > at, "scanner.html loads " + script + " out of order or missing");
    at = next;
  }
  assert.ok(html.includes("Hyperliquid-listed Solana pools"), "scanner meta description missing");
});

ok("the scanner model is pure and its data is presorted by score", () => {
  const model = read("js/scanner-model.js");
  assert.ok(!/document\.|window\.localStorage|fetch\(|XMLHttpRequest|WebSocket/.test(model), "scanner-model reaches outside pure code");
  const data = read("js/scanner-data.js");
  assert.ok(data.includes("window.YD_SCANNER"), "scanner-data.js does not expose the snapshot");
  const body = data.slice(data.indexOf("window.YD_SCANNER = ") + "window.YD_SCANNER = ".length).replace(/;\s*$/, "");
  const snapshot = JSON.parse(body);
  assert.strictEqual(snapshot.schema, "yd.scanner-snapshot/1");
  assert.ok(snapshot.rows.length > 0, "the committed scanner snapshot has no rows");
  for (let i = 1; i < snapshot.rows.length; i++) {
    assert.ok(snapshot.rows[i - 1].pool.score >= snapshot.rows[i].pool.score, "rows are not sorted by score");
  }
  assert.ok(snapshot.rows.some((row) => row.token === "FARTCOIN"), "the FARTCOIN reference row is missing");
  const audit = JSON.parse(read("data/scanner-snapshot.json"));
  assert.deepStrictEqual(snapshot, audit, "js/scanner-data.js and data/scanner-snapshot.json drifted");
});

ok("the pages load the deterministic model and paper state where needed", () => {
  assert.ok(html["index.html"].includes("js/model.js"));
  assert.ok(html["index.html"].includes("js/paper-state.js"));
  assert.ok(html["index.html"].includes("js/range.js"));
  assert.ok(html["strategy.html"].includes("js/model.js"));
  assert.ok(html["strategy.html"].includes("js/paper-state.js"));
  assert.ok(html["strategy.html"].includes("js/range.js"));
  assert.ok(!html["scanner.html"].includes("js/model.js"), "scanner does not use the model");
  assert.ok(!html["scanner.html"].includes("js/paper-state.js"), "scanner does not use the paper state");
});

ok("the data layer loads in dependency order on every page that uses it", () => {
  for (const p of ["index.html", "strategy.html", "data.html"]) {
    const order = ["js/provenance.js", "js/live-data.js", "js/model.js", "js/mock-data.js", "js/paper.js", "js/data.js", "js/ui.js"];
    let at = -1;
    for (const script of order) {
      const next = html[p].indexOf(script);
      assert.ok(next > at, p + " loads " + script + " out of order or missing");
      at = next;
    }
  }
  assert.ok(!html["scanner.html"].includes("js/data.js"), "scanner does not use the resolved data layer yet");
});

ok("the data status page exposes the ledger and the refresh contract", () => {
  const s = read("js/data-page.js");
  for (const needle of ["Data status", "Field ledger", "Source health", "Snapshot age", "node services/market-data/snapshot.js", "Legend"]) {
    assert.ok(s.includes(needle), "data-page.js missing " + needle);
  }
  assert.ok(html["data.html"].includes("js/data-page.js"));
  assert.ok(html["data.html"].includes("js/live-data.js"));
});

ok("the paper state file parses and carries the paper labels", () => {
  const state = JSON.parse(fs.readFileSync(path.join(root, "data/paper-position.json"), "utf8"));
  assert.strictEqual(state.schemaVersion, 1);
  assert.strictEqual(state.label, "PAPER");
  assert.ok(["LIVE", "STALE", "MOCK"].indexOf(state.priceSource) >= 0, state.priceSource);
  assert.ok(Array.isArray(state.history) && state.history.length >= 1);
  if (state.engine) {
    assert.ok(state.engine, "live paper state needs an engine block");
    assert.strictEqual(state.engine.triggerHours, 3);
    assert.ok(state.marks.ratio > 0);
  }
});

ok("the deterministic modules do not touch the DOM or the network", () => {
  for (const f of ["js/model.js", "js/chart.js", "js/range.js", "js/portfolio.js", "js/paper.js", "js/presets.js", "js/provenance.js", "js/data.js", "js/scanner-model.js"]) {
    const s = read(f);
    assert.ok(!/document\.|window\.localStorage|fetch\(|XMLHttpRequest|WebSocket/.test(s), f + " reaches outside pure code");
  }
});

ok("the test suite has no external network dependency", () => {
  for (const f of scripts) {
    const s = read(f);
    assert.ok(!/fetch\(|XMLHttpRequest|WebSocket/.test(s), f + " makes a network call");
  }
});

console.log("\n" + n + " page checks passed");
