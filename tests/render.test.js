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
  "index.html": ["Strategies after every cost", "FART/SOL hedged LP", "The contract", "Book"],
  "strategy.html": ["FART/SOL hedged LP", "Position now", "Tail risks", "Re-centre log"],
  "scanner.html": ["Find the next pool before it dies", "Candidate pools", "Dying memecoin research", "No perp market"]
};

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
      "--virtual-time-budget=4000",
      "--window-size=1440,900",
      "--dump-dom",
      pathToFileURL(path.join(root, page)).href
    ], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 45000 });
  } finally {
    fs.rmSync(profile, { recursive: true, force: true });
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
    assert.ok(main.length > 2000, page + " main is nearly empty (" + main.length + " chars)");
    for (const needle of needles) {
      assert.ok(main.includes(needle), page + " main missing \"" + needle + "\"");
    }
  });

  ok(page + " injects the shared shell around the page", () => {
    assert.ok(dom.includes("YIELD DESK"), page + " missing masthead");
    assert.ok(dom.includes("MOCK DATA"), page + " missing mock tape");
    assert.ok(dom.includes("footer-grid"), page + " missing footer");
    assert.ok(dom.includes('aria-current="page"'), page + " missing active nav state");
    assert.ok(/<nav class="mast-nav"/.test(dom), page + " missing primary nav");
  });

  ok(page + " renders no broken values or legacy classes", () => {
    assert.ok(!/\bNaN\b|>undefined<|\[object Object\]/.test(main), page + " main contains a broken value");
    assert.ok(!/class="(chip|card|kpis|stat)[ "]/i.test(main), page + " main still uses the old design classes");
  });
}

console.log("\n" + n + " render checks passed");
