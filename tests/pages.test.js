/* Static page integrity: links resolve, script hooks exist, no secrets or em dashes.
   Run: node tests/pages.test.js */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const pages = {
  "index.html": "js/overview.js",
  "strategy.html": "js/strategy.js",
  "scanner.html": "js/scanner.js"
};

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

ok("every getElementById hook exists in its page", () => {
  for (const [p, js] of Object.entries(pages)) {
    const src = read(js);
    const ids = [...src.matchAll(/getElementById\("([^"]+)"\)/g)].map(m => m[1]);
    for (const id of ids) {
      assert.ok(html[p].includes('id="' + id + '"') || src.includes('id="' + id + '"'),
        js + " needs #" + id + " in " + p);
    }
  }
});

ok("no em dashes, no obvious secrets, no real wallet patterns", () => {
  const files = Object.keys(pages).concat(["js/model.js", "js/mock-data.js", "js/ui.js", "js/charts.js", "js/overview.js", "js/strategy.js", "js/scanner.js", "README.md", "ROADMAP.md"]);
  for (const f of files) {
    const s = read(f);
    assert.ok(!s.includes("—"), f + " contains an em dash");
    assert.ok(!/(TELEGRAM_BOT_TOKEN|PRIVATE_KEY|API_KEY)\s*[:=]\s*["'][^"']{8,}/i.test(s), f + " looks like a secret assignment");
    assert.ok(!/0x[0-9a-fA-F]{20,}/.test(s), f + " contains a wallet-like hex address");
  }
});

ok("the mock label is present in the shared header", () => {
  const ui = read("js/ui.js");
  assert.ok(/Mock data/.test(ui));
  assert.ok(/mock-chip/.test(ui));
});

ok("the waterfall and risk sections exist on the strategy page", () => {
  const s = read("js/strategy.js");
  for (const needle of ["Headline to net", "Tail risks, priced", "If FART moves", "Hedge and liquidation", "How this page is built"]) {
    assert.ok(s.includes(needle), "strategy.js missing " + needle);
  }
});

ok("all three pages load the deterministic model where needed", () => {
  assert.ok(html["index.html"].includes('js/model.js'));
  assert.ok(html["strategy.html"].includes('js/model.js'));
});

ok("the test suite has no external network dependency", () => {
  for (const f of ["js/ui.js", "js/charts.js", "js/model.js", "js/overview.js", "js/strategy.js", "js/scanner.js"]) {
    const s = read(f);
    assert.ok(!/fetch\(|XMLHttpRequest|WebSocket/.test(s), f + " makes a network call");
  }
});

console.log("\n" + n + " page checks passed");
