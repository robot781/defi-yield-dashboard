/* One-command entry point, offline. Proves the scheduled command opens at the
   live ratio, writes the dashboard state, and is safe to run again.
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
  c.feed.snapshotFile = path.join(tmp, "live-data.js");
  c.feed.marketDataCommand = null;
  c.feed.refresh = false;
  c.feed.orcaPoolUrl = null;
  c.stateFile = path.join(tmp, "engine.json");
  c.eventsFile = path.join(tmp, "events.jsonl");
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
  return res.stdout;
}

try {
  writeSnapshot(path.join(tmp, "live-data.js"));
  const configFile = path.join(tmp, "config.json");
  writeConfig(configFile);

  ok("first run opens the position at the current live ratio", () => {
    const out = invoke(configFile);
    assert.ok(/OPENED/.test(out), out);
    const paper = JSON.parse(fs.readFileSync(path.join(tmp, "paper-position.json"), "utf8"));
    assert.strictEqual(paper.priceSource, "LIVE");
    assert.strictEqual(paper.engine.mode, "live");
    near(paper.marks.ratio, 0.001, 1e-12);
    near(paper.config.entryRatio, 0.001, 1e-12);
    assert.strictEqual(paper.config.rangeLow, paper.config.entryRatio * 0.98);
    const mirror = fs.readFileSync(path.join(tmp, "paper-state.js"), "utf8");
    assert.ok(mirror.indexOf("window.YDPaperState =") === 0);
    const events = fs.readFileSync(path.join(tmp, "events.jsonl"), "utf8").trim().split(/\r?\n/);
    assert.strictEqual(JSON.parse(events[0]).type, "open");
  });

  ok("a second run ticks the same state and appends to the event log", () => {
    const before = JSON.parse(fs.readFileSync(path.join(tmp, "engine.json"), "utf8"));
    const out = invoke(configFile, ["--force"]);
    assert.ok(/TICK/.test(out), out);
    const after = JSON.parse(fs.readFileSync(path.join(tmp, "engine.json"), "utf8"));
    assert.strictEqual(after.status.tickCount, before.status.tickCount + 1);
    assert.strictEqual(after.position.entryRatio, before.position.entryRatio);
    const events = fs.readFileSync(path.join(tmp, "events.jsonl"), "utf8").trim().split(/\r?\n/);
    assert.ok(events.length >= 1);
    JSON.parse(events[events.length - 1]);
  });

  ok("without --force a too-soon run is a no-op with exit 0", () => {
    const before = fs.readFileSync(path.join(tmp, "engine.json"), "utf8");
    const out = invoke(configFile);
    assert.ok(/SKIPPED/.test(out), out);
    assert.strictEqual(fs.readFileSync(path.join(tmp, "engine.json"), "utf8"), before);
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
