/* One-command entry point, offline. Proves the scheduled command opens all
   three coins at the live ratios, writes the portfolio dashboard state, and
   is safe to run again.
   node services/paper-engine/test/cli.test.js */
"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const cfg = require("../config.json");

const root = path.resolve(__dirname, "../../..");
const run = path.join(__dirname, "../run.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "yd-cli-"));

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

function field(value, source) {
  return {
    path: "",
    value,
    status: "live",
    source: source || "Test source",
    sourceUrl: null,
    fetchedAt: new Date().toISOString(),
    maxAgeMs: 300000,
    note: null
  };
}

function writeSnapshot(file) {
  const now = new Date().toISOString();
  const fields = {
    "market.fartUsd": field(0.05, "DexScreener token pairs"),
    "market.solUsd": field(50, "DexScreener token pairs"),
    "market.hlFartUsd": field(0.0499, "Hyperliquid metaAndAssetCtxs"),
    "market.hlSolUsd": field(50.1, "Hyperliquid metaAndAssetCtxs"),
    "market.poolFeePerDay": field(0.00025),
    "market.poolTvlUsd": field(400000),
    "market.trumpUsd": field(0.82, "DexScreener token pairs"),
    "market.usdcUsd": field(1.0, "DexScreener token pairs"),
    "market.hlTrumpUsd": field(0.819, "Hyperliquid metaAndAssetCtxs"),
    "market.hlTrumpFundingHourly": field(-0.00002, "Hyperliquid metaAndAssetCtxs"),
    "market.trumpFundingAprCurrent": field(-0.1752, "Hyperliquid metaAndAssetCtxs"),
    "market.trumpFundingApr7d": field(-0.2, "Hyperliquid fundingHistory"),
    "market.uselessUsd": field(0.079, "DexScreener token pairs"),
    "market.uselessSolUsd": field(50, "DexScreener token pairs"),
    "market.hlUselessUsd": field(0.0789, "Hyperliquid metaAndAssetCtxs"),
    "market.hlUselessFundingHourly": field(0.00001, "Hyperliquid metaAndAssetCtxs"),
    "market.uselessFundingAprCurrent": field(0.0876, "Hyperliquid metaAndAssetCtxs"),
    "market.uselessFundingApr7d": field(0.1, "Hyperliquid fundingHistory"),
    "market.asOf": field(now, "Snapshot")
  };
  Object.keys(fields).forEach((k) => { fields[k].path = k; });
  const snap = {
    schema: "yd.market-snapshot/1",
    generatedAt: now,
    venue: { chain: "solana", dex: "orca", pair: "FARTCOIN/SOL", poolAddress: "TestPool", sourceUrl: null },
    fields,
    errors: [],
    warnings: []
  };
  fs.writeFileSync(file, "window.YD_LIVE = " + JSON.stringify(snap, null, 2) + ";\n");
}

function writeConfig(file) {
  const c = JSON.parse(JSON.stringify(cfg));
  c.funding = { enabled: false };
  c.feed.snapshotFile = path.join(tmp, "live-data.js");
  c.feed.marketDataCommand = null;
  c.feed.refresh = false;
  c.coins.forEach((coin) => {
    coin.orcaPoolUrl = null;
    coin.stateFile = coin.id === "fart-sol" ? path.join(tmp, "engine.json") : path.join(tmp, "engine-" + coin.id + ".json");
    coin.eventsFile = coin.id === "fart-sol" ? path.join(tmp, "events.jsonl") : path.join(tmp, "events-" + coin.id + ".jsonl");
  });
  c.paperStateFile = path.join(tmp, "paper-position.json");
  c.paperScriptFile = path.join(tmp, "paper-state.js");
  c.lockFile = path.join(tmp, "engine.lock");
  fs.writeFileSync(file, JSON.stringify(c, null, 2));
}

function invoke(configFile, extra) {
  const res = spawnSync(process.execPath, [run, "--config", configFile].concat(extra || []), {
    cwd: root,
    encoding: "utf8",
    timeout: 60000
  });
  if (res.status !== 0) throw new Error("run.js exited " + res.status + "\n" + res.stdout + res.stderr);
  return res.stdout + res.stderr;
}

try {
  writeSnapshot(path.join(tmp, "live-data.js"));
  const configFile = path.join(tmp, "config.json");
  writeConfig(configFile);

  ok("first run opens all three positions at the live ratios with 5000 each", () => {
    const out = invoke(configFile);
    assert.strictEqual((out.match(/OPENED/g) || []).length, 3, out);
    const paper = JSON.parse(fs.readFileSync(path.join(tmp, "paper-position.json"), "utf8"));
    assert.strictEqual(paper.priceSource, "LIVE");
    assert.strictEqual(paper.engine.mode, "live");
    assert.strictEqual(paper.strategy.id, "fart-sol-hedged-lp");
    near(paper.marks.ratio, 0.001, 1e-12);
    near(paper.config.capitalUsd, 5000, 1e-9);
    near(paper.config.poolUsd, 5000 * 2 / 3, 0.01);
    assert.strictEqual(paper.config.rangeLow, paper.config.entryRatio * 0.98);
    assert.strictEqual(paper.portfolio.coins.length, 3);
    assert.deepStrictEqual(paper.portfolio.coins.map((c) => c.symbol), ["FARTCOIN", "TRUMP", "USELESS"]);
    paper.portfolio.coins.forEach((c) => {
      near(c.state.config.capitalUsd, 5000, 1e-9);
      near(c.state.config.poolUsd, 5000 * 2 / 3, 0.01);
      near(c.state.marks.ratio, c.symbol === "TRUMP" ? 0.82 : c.symbol === "USELESS" ? 0.00158 : 0.001, 1e-9);
    });
    const mirror = fs.readFileSync(path.join(tmp, "paper-state.js"), "utf8");
    assert.ok(mirror.indexOf("window.YDPaperState =") === 0);
    const events = fs.readFileSync(path.join(tmp, "events.jsonl"), "utf8").trim().split(/\r?\n/);
    assert.strictEqual(JSON.parse(events[0]).type, "open");
    assert.ok(fs.existsSync(path.join(tmp, "engine-trump-usdc.json")));
    assert.ok(fs.existsSync(path.join(tmp, "engine-useless-sol.json")));
    const trumpEvents = fs.readFileSync(path.join(tmp, "events-trump-usdc.jsonl"), "utf8").trim().split(/\r?\n/);
    assert.strictEqual(JSON.parse(trumpEvents[0]).type, "open");
  });

  ok("a second run ticks every state and appends to each event log", () => {
    const before = JSON.parse(fs.readFileSync(path.join(tmp, "engine.json"), "utf8"));
    const trumpBefore = JSON.parse(fs.readFileSync(path.join(tmp, "engine-trump-usdc.json"), "utf8"));
    const out = invoke(configFile, ["--force"]);
    assert.strictEqual((out.match(/TICK/g) || []).length, 3, out);
    const after = JSON.parse(fs.readFileSync(path.join(tmp, "engine.json"), "utf8"));
    const trumpAfter = JSON.parse(fs.readFileSync(path.join(tmp, "engine-trump-usdc.json"), "utf8"));
    assert.strictEqual(after.status.tickCount, before.status.tickCount + 1);
    assert.strictEqual(trumpAfter.status.tickCount, trumpBefore.status.tickCount + 1);
    assert.strictEqual(after.position.entryRatio, before.position.entryRatio);
    const events = fs.readFileSync(path.join(tmp, "events.jsonl"), "utf8").trim().split(/\r?\n/);
    assert.ok(events.length >= 1);
    JSON.parse(events[events.length - 1]);
    const paper = JSON.parse(fs.readFileSync(path.join(tmp, "paper-position.json"), "utf8"));
    assert.strictEqual(paper.portfolio.coins.length, 3);
  });

  ok("without --force a too-soon run is a no-op with exit 0", () => {
    const before = fs.readFileSync(path.join(tmp, "engine.json"), "utf8");
    const out = invoke(configFile);
    assert.strictEqual((out.match(/SKIPPED/g) || []).length, 3, out);
    assert.strictEqual(fs.readFileSync(path.join(tmp, "engine.json"), "utf8"), before);
  });

  ok("one missing coin's marks skips only that coin", () => {
    const snapFile = path.join(tmp, "live-data.js");
    const original = fs.readFileSync(snapFile, "utf8");
    const parsed = JSON.parse(original.slice(original.indexOf("=") + 1).trim().replace(/;$/, ""));
    delete parsed.fields["market.hlUselessUsd"];
    fs.writeFileSync(snapFile, "window.YD_LIVE = " + JSON.stringify(parsed, null, 2) + ";\n");
    try {
      const out = invoke(configFile, ["--force"]);
      assert.ok(/TRUMP\/USDC/.test(out), out);
      assert.ok(/USELESS\/SOL skipped/.test(out), out);
      const paper = JSON.parse(fs.readFileSync(path.join(tmp, "paper-position.json"), "utf8"));
      assert.strictEqual(paper.portfolio.coins.length, 3, "last USELESS paper state should survive");
    } finally {
      fs.writeFileSync(snapFile, original);
    }
  });

  ok("the replay command is a single self-contained call", () => {
    const res = spawnSync(process.execPath, [run, "--help"], { cwd: root, encoding: "utf8" });
    assert.strictEqual(res.status, 0);
    assert.ok(/--replay/.test(res.stdout));
    assert.ok(/--no-refresh/.test(res.stdout));
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log("\n" + n + " paper CLI checks passed");
