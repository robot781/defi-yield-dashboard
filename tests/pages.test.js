/* Static page integrity: links resolve, script hooks exist, shared shell is wired,
   no secrets or em dashes. Run: node tests/pages.test.js */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const pages = {
  "index.html": { script: "js/overview.js", root: "overview-root", active: "overview" },
  "strategy.html": { script: "js/strategy.js", root: "strategy-root", active: "strategy" },
  "scanner.html": { script: "js/scanner.js", root: "scanner-root", active: "scanner" }
};
const scripts = ["js/ui.js", "js/model.js", "js/mock-data.js", "js/overview.js", "js/strategy.js", "js/scanner.js"];
const docs = ["README.md", "ROADMAP.md"];

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function read(p) { return fs.readFileSync(path.join(root, p), "utf8"); }

const html = {};
Object.keys(pages).forEach(p => { html[p] = read(p); });

ok("every page has a viewport meta and a title", () => {
  for (const p of Object.keys(pages)) {
    assert.ok(/<meta name="viewport"/.test(html[p]), p + " viewport");
    assert.ok(/<title>[^<]+<\/title>/.test(html[p]), p + " title");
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

ok("the mock label is present in the shared header and footer", () => {
  const ui = read("js/ui.js");
  assert.ok(/MOCK DATA/.test(ui));
  assert.ok(/tape-mock/.test(ui));
  assert.ok(/footer-mock/.test(ui));
});

ok("the strategy page still carries every risk section", () => {
  const s = read("js/strategy.js");
  for (const needle of ["Position now", "Hedge", "Annual return", "Fee regime", "Scenario grid", "Tail risks", "Re-centre log"]) {
    assert.ok(s.includes(needle), "strategy.js missing " + needle);
  }
});

ok("the overview exposes the book and the shared strategy contract", () => {
  const s = read("js/overview.js");
  for (const needle of ["book-row", "book-head", "The contract", "Phases", "strategy.html", "scanner.html"]) {
    assert.ok(s.includes(needle), "overview.js missing " + needle);
  }
});

ok("the scanner keeps its filters, table and research sections", () => {
  const s = read("js/scanner.js");
  for (const needle of ['id="f-ratio"', 'id="f-dn"', 'id="f-hedge"', "term-table", "step-grid", "Dying memecoin research", "phases"]) {
    assert.ok(s.includes(needle), "scanner.js missing " + needle);
  }
});

ok("all three pages load the deterministic model where needed", () => {
  assert.ok(html["index.html"].includes("js/model.js"));
  assert.ok(html["strategy.html"].includes("js/model.js"));
  assert.ok(!html["scanner.html"].includes("js/model.js"), "scanner does not use the model");
});

ok("the test suite has no external network dependency", () => {
  for (const f of scripts) {
    const s = read(f);
    assert.ok(!/fetch\(|XMLHttpRequest|WebSocket/.test(s), f + " makes a network call");
  }
});

console.log("\n" + n + " page checks passed");
