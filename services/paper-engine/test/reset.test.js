/* Added margin and book restarts, offline.
   - every top-up is kept on the state with reserve vs fresh money split
   - equity = money in + net, money in = capital + added margin
   - the top-up backfill rebuilds history from the event log
   - a config run bump drops exactly one book's old run (no archive in data/,
     nothing of it on the new state) and opens it fresh, once
   node services/paper-engine/test/reset.test.js */
"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const E = require("../src/engine");
const S = require("../src/state");
const RS = require("../src/reset");
const cfg = require("../config.json");

const root = path.resolve(__dirname, "../../..");
const run = path.join(__dirname, "../run.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "yd-reset-"));

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

const T0 = Date.parse("2026-12-14T12:00:00Z");
function params() {
  return E.coinParams(cfg.params, { capitalUsd: 5000, maxLeverage: 3 }, 3);
}
function sample(ts, fartUsd, extra) {
  return Object.assign({ ts, fartUsd, solUsd: 50, hlFartUsd: fartUsd }, extra || {});
}

ok("a top-up drains the reserve first, then adds fresh money, and both are listed", () => {
  const p = params();
  const { state } = E.openPositionState(p, sample(T0, 0.08));
  const reserve0 = state.reserveUsd;
  assert.ok(reserve0 > 0, "3x book keeps a cash reserve");
  // Worst price +60% inside the interval: more than the reserve can cover.
  const res = E.tick(state, sample(T0 + 600000, 0.081, { fartHigh: 0.128 }), { mode: "live" });
  const ev = res.events.filter((e) => e.type === "topup");
  assert.strictEqual(ev.length, 1);
  assert.strictEqual(state.topups.length, 1);
  const t = state.topups[0];
  near(t.fromReserveUsd, reserve0, 1e-9, "reserve fully used");
  assert.ok(t.injectedUsd > 0, "fresh money added");
  near(t.amountUsd, t.fromReserveUsd + t.injectedUsd, 1e-9);
  near(state.reserveUsd, 0, 1e-9);
  near(state.accruals.reserveToMarginUsd, reserve0, 1e-9);
  near(state.accruals.injectedUsd, t.injectedUsd, 1e-9);
  assert.strictEqual(t.reason, E.TOPUP_REASON);
});

ok("equity = money in + net, and money in = capital + added margin (engine and export)", () => {
  const p = params();
  const { state } = E.openPositionState(p, sample(T0, 0.08));
  E.tick(state, sample(T0 + 600000, 0.081, { fartHigh: 0.128 }), { mode: "live" });
  E.tick(state, sample(T0 + 1200000, 0.09, { fartHigh: 0.15 }), { mode: "live" });
  const mark = sample(T0 + 1200000, 0.09);
  const snap = E.snapshot(state, mark);
  near(snap.moneyInUsd, 5000 + state.accruals.injectedUsd, 1e-9);
  near(snap.equityUsd, snap.moneyInUsd + snap.netPnlUsd, 1e-9);
  const last = state.daily[state.daily.length - 1];
  near(last.moneyInUsd, snap.moneyInUsd, 1e-9, "daily money in follows top-ups");
  const paper = S.paperStateFromEngine(state, mark, { coin: { id: "useless-sol", symbol: "USELESS", quote: "SOL" } });
  near(paper.accruals.moneyInUsd, 5000 + paper.accruals.injectedUsd, 0.011);
  assert.strictEqual(paper.topups.length, state.topups.length);
  near(paper.topups[0].addedMarginUsd + paper.topups[0].fromReserveUsd, paper.topups[0].amountUsd, 0.011);
  assert.strictEqual(paper.run, undefined, "no run number in the dashboard export");
  assert.strictEqual(paper.previousRuns, undefined, "no old runs in the dashboard export");
  assert.strictEqual(paper.history[paper.history.length - 1].moneyInUsd, Math.round(snap.moneyInUsd * 100) / 100);
});

ok("backfill rebuilds top-ups, reserve total and per-day money in from the event log", () => {
  const p = params();
  const { state } = E.openPositionState(p, sample(T0, 0.08));
  delete state.topups;
  delete state.accruals.reserveToMarginUsd;
  state.accruals.injectedUsd = 300;
  state.daily = [
    { date: "2026-12-14", equityUsd: 5000 },
    { date: "2026-12-15", equityUsd: 4900 },
    { date: "2026-12-16", equityUsd: 5100 }
  ];
  const log = [
    { at: "2026-12-14T13:00:00Z", type: "open" },
    { at: "2026-12-15T10:00:00Z", type: "topup", amountUsd: 100, fromReserveUsd: 100, injectedUsd: 0, fartHighUsd: 0.1, reason: "r" },
    { at: "2026-12-15T11:00:00Z", type: "topup", amountUsd: 120, fromReserveUsd: 20, injectedUsd: 100, fartHighUsd: 0.11, reason: "r" },
    { at: "2026-12-16T09:00:00Z", type: "topup", amountUsd: 200, fromReserveUsd: 0, injectedUsd: 200, fartHighUsd: 0.12, reason: "r" }
  ].map((e) => JSON.stringify(e)).join("\n") + "\nnot json\n";
  assert.strictEqual(RS.backfillTopups(state, log), true);
  assert.strictEqual(state.topups.length, 3);
  near(state.accruals.reserveToMarginUsd, 120, 1e-9);
  assert.deepStrictEqual(state.daily.map((d) => d.moneyInUsd), [5000, 5100, 5300]);
  assert.strictEqual(RS.backfillTopups(state, log), false, "runs once");
});

ok("the old run summary is for the tick log only: final money-in numbers add up", () => {
  const p = params();
  const { state } = E.openPositionState(p, sample(T0, 0.08));
  E.tick(state, sample(T0 + 600000, 0.081, { fartHigh: 0.128 }), { mode: "live" });
  const summary = RS.runSummary(state);
  assert.strictEqual(summary.run, 1);
  near(summary.moneyInUsd, summary.capitalUsd + summary.addedMarginUsd, 0.011);
  near(summary.equityUsd, summary.moneyInUsd + summary.netPnlUsd, 0.021);
  assert.strictEqual(summary.archiveDir, undefined);
  ["archiveRun", "readmeText", "resetEvent"].forEach((k) => assert.strictEqual(RS[k], undefined, k + " is gone"));
});

ok("no archive is wired into the repo: config, .gitignore and the workflow", () => {
  assert.strictEqual(cfg.archiveDir, undefined);
  const gi = fs.readFileSync(path.join(root, ".gitignore"), "utf8");
  assert.ok(!/archive/.test(gi), ".gitignore does not re-include an archive");
  const wf = fs.readFileSync(path.join(root, ".github/workflows/paper-engine.yml"), "utf8");
  assert.ok(!/archive/.test(wf), "workflow does not commit an archive");
  const useless = cfg.coins.find((c) => c.id === "useless-sol");
  assert.strictEqual(useless.run, 2, "the run bump that triggers the one-time reset stays");
});

/* ---- CLI: the reset as the scheduled tick will run it ---- */

function field(value) {
  return { path: "", value, status: "live", source: "Test source", sourceUrl: null,
    fetchedAt: new Date().toISOString(), maxAgeMs: 300000, note: null };
}
function writeSnapshot(file) {
  const fields = {
    "market.fartUsd": field(0.05), "market.solUsd": field(50), "market.hlFartUsd": field(0.0499),
    "market.hlSolUsd": field(50.1), "market.poolFeePerDay": field(0.00025), "market.poolTvlUsd": field(400000),
    "market.trumpUsd": field(0.82), "market.usdcUsd": field(1.0), "market.hlTrumpUsd": field(0.819),
    "market.uselessUsd": field(0.079), "market.uselessSolUsd": field(50), "market.hlUselessUsd": field(0.0789),
    "market.asOf": field(new Date().toISOString())
  };
  Object.keys(fields).forEach((k) => { fields[k].path = k; });
  fs.writeFileSync(file, "window.YD_LIVE = " + JSON.stringify({ schema: "yd.market-snapshot/1",
    generatedAt: new Date().toISOString(), venue: {}, fields, errors: [], warnings: [] }) + ";\n");
}
function writeConfig(file, uselessPatch) {
  const c = JSON.parse(JSON.stringify(cfg));
  c.funding = { enabled: false };
  c.feed.snapshotFile = path.join(tmp, "live-data.js");
  c.feed.marketDataCommand = null;
  c.feed.refresh = false;
  c.coins.forEach((coin) => {
    coin.orcaPoolUrl = null;
    coin.stateFile = path.join(tmp, "engine-" + coin.id + ".json");
    coin.eventsFile = path.join(tmp, "events-" + coin.id + ".jsonl");
    delete coin.run;
    delete coin.resetReason;
    if (coin.id === "useless-sol" && uselessPatch) Object.assign(coin, uselessPatch);
  });
  c.paperStateFile = path.join(tmp, "paper-position.json");
  c.paperScriptFile = path.join(tmp, "paper-state.js");
  c.lockFile = path.join(tmp, "engine.lock");
  fs.writeFileSync(file, JSON.stringify(c, null, 2));
}
function invoke(configFile, extra) {
  const res = spawnSync(process.execPath, [run, "--config", configFile].concat(extra || []), {
    cwd: root, encoding: "utf8", timeout: 60000
  });
  if (res.status !== 0) throw new Error("run.js exited " + res.status + "\n" + res.stdout + res.stderr);
  return res.stdout + res.stderr;
}
const read = (f) => JSON.parse(fs.readFileSync(path.join(tmp, f), "utf8"));
const lines = (f) => fs.readFileSync(path.join(tmp, f), "utf8").trim().split(/\r?\n/).map((l) => JSON.parse(l));

try {
  writeSnapshot(path.join(tmp, "live-data.js"));
  const cfgFile = path.join(tmp, "config.json");
  const resetCfg = path.join(tmp, "config-reset.json");
  writeConfig(cfgFile);
  writeConfig(resetCfg, { run: 2, resetReason: "Unlucky entry into the pump." });

  invoke(cfgFile);
  // Give the USELESS book the shape of the live one: fresh money went in.
  const u = read("engine-useless-sol.json");
  u.accruals.injectedUsd = 1500;
  u.position.injectedUsd = 1500;
  u.position.marginUsd += 1500;
  delete u.topups; // live states predate the top-up list; the backfill rebuilds it
  delete u.run;
  fs.writeFileSync(path.join(tmp, "engine-useless-sol.json"), JSON.stringify(u));
  fs.appendFileSync(path.join(tmp, "events-useless-sol.jsonl"),
    JSON.stringify({ at: u.openedAt, type: "topup", amountUsd: 1500, fromReserveUsd: 0, injectedUsd: 1500, fartHighUsd: 0.1, reason: E.TOPUP_REASON }) + "\n");
  const fartBefore = read("engine-fart-sol.json");
  const trumpBefore = read("engine-trump-usdc.json");

  const repoArchive = path.join(root, "data", "archive");
  const repoArchiveBefore = fs.existsSync(repoArchive);
  const tmpFiles = () => fs.readdirSync(tmp).sort();
  const filesBefore = tmpFiles();

  ok("--dry-run with a run bump writes nothing and leaves the book alone", () => {
    const before = fs.readFileSync(path.join(tmp, "engine-useless-sol.json"), "utf8");
    const out = invoke(resetCfg, ["--force", "--dry-run"]);
    assert.ok(/USELESS\/SOL RESET run 1 -> 2/.test(out), out);
    assert.deepStrictEqual(tmpFiles(), filesBefore);
    assert.strictEqual(fs.readFileSync(path.join(tmp, "engine-useless-sol.json"), "utf8"), before);
  });

  ok("a run bump drops only USELESS's old run, opens it fresh and keeps FART and TRUMP ticking", () => {
    const out = invoke(resetCfg, ["--force"]);
    assert.strictEqual((out.match(/RESET\+OPENED/g) || []).length, 1, out);
    assert.ok(/USELESS\/SOL RESET run 1 -> 2 \| old run dropped \| net -?\$[\d,.]+ incl\. \$1,?500\.00 added margin/.test(out), out);
    assert.strictEqual((out.match(/\] TICK /g) || []).length, 2, out);
    assert.deepStrictEqual(tmpFiles(), filesBefore, "no archive folder or extra file written");
    assert.strictEqual(fs.existsSync(repoArchive), repoArchiveBefore, "nothing written to data/archive");

    const fresh = read("engine-useless-sol.json");
    assert.strictEqual(fresh.run, 2);
    near(fresh.params.capitalUsd, 5000, 1e-9);
    near(fresh.accruals.injectedUsd, 0, 1e-9);
    assert.deepStrictEqual(fresh.topups, []);
    assert.strictEqual(fresh.daily.length, 1);
    assert.strictEqual(fresh.previousRuns, undefined, "nothing of the old run on the new state");
    const freshText = JSON.stringify(fresh);
    assert.ok(!/"type":"topup"|Unlucky|previousRun|archiv/.test(freshText), "old run leaves no trace in the state: " + freshText.match(/.{0,40}("type":"topup"|Unlucky|previousRun|archiv).{0,40}/));
    const ev = lines("events-useless-sol.jsonl");
    assert.deepStrictEqual(ev.map((e) => e.type), ["open"], "the new log starts like any new book");

    const fart = read("engine-fart-sol.json");
    const trump = read("engine-trump-usdc.json");
    assert.strictEqual(fart.status.tickCount, fartBefore.status.tickCount + 1);
    assert.strictEqual(trump.status.tickCount, trumpBefore.status.tickCount + 1);
    assert.strictEqual(fart.openedAt, fartBefore.openedAt);
    assert.strictEqual(trump.openedAt, trumpBefore.openedAt);

    const paper = read("paper-position.json");
    const uc = paper.portfolio.coins.find((c) => c.id === "useless-sol").state;
    assert.strictEqual(uc.run, undefined);
    assert.strictEqual(uc.previousRuns, undefined);
    near(uc.accruals.moneyInUsd, 5000, 1e-9);
    near(paper.portfolio.capitalUsd, 15000, 1e-9, "totals count three $5,000 books");
    const script = fs.readFileSync(path.join(tmp, "paper-state.js"), "utf8");
    assert.ok(!/previousRuns|archiv/i.test(script), "dashboard script carries no old run");
  });

  ok("the reset happens once: the next tick just ticks the fresh book", () => {
    const out = invoke(resetCfg, ["--force"]);
    assert.ok(!/RESET/.test(out), out);
    assert.strictEqual((out.match(/\] TICK /g) || []).length, 3, out);
    assert.deepStrictEqual(tmpFiles(), filesBefore);
    const fresh = read("engine-useless-sol.json");
    assert.strictEqual(fresh.run, 2);
    assert.strictEqual(fresh.status.tickCount, 1);
    assert.deepStrictEqual(lines("events-useless-sol.jsonl")[0].type, "open");
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log("\n" + n + " paper reset checks passed");
