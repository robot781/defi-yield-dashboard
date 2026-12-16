/* Migration of the single-coin FART state to the three-coin portfolio.
   Offline: temp dir, copied legacy state, synthetic live snapshot.
   node services/paper-engine/test/migration.test.js */
"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const cfg = require("../config.json");
const E = require("../src/engine");
const S = require("../src/state");
const P = require("../../../js/paper.js");

const root = path.resolve(__dirname, "../../..");
const run = path.join(__dirname, "../run.js");
const legacyStateFile = path.join(__dirname, "fixtures/legacy-engine-state.json");
const dashboardTemplate = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/legacy-paper-state.json"), "utf8"));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "yd-migrate-"));

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

function field(pathName, value, source) {
  return {
    path: pathName,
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
  const legacy = JSON.parse(fs.readFileSync(legacyStateFile, "utf8"));
  const last = legacy.lastTick;
  const now = new Date().toISOString();
  const fields = {};
  const add = (p, v, s) => { fields[p] = field(p, v, s); };
  add("market.fartUsd", last.fartUsd, "DexScreener token pairs");
  add("market.solUsd", last.solUsd, "DexScreener token pairs");
  add("market.hlFartUsd", last.hlFartUsd, "Hyperliquid metaAndAssetCtxs");
  add("market.hlSolUsd", last.solUsd, "Hyperliquid metaAndAssetCtxs");
  add("market.poolFeePerDay", last.poolFeePerDay);
  add("market.poolTvlUsd", last.poolTvlUsd);
  add("market.trumpUsd", 0.82, "DexScreener token pairs");
  add("market.usdcUsd", 1, "DexScreener token pairs");
  add("market.hlTrumpUsd", 0.819, "Hyperliquid metaAndAssetCtxs");
  add("market.trumpFundingAprCurrent", -0.1752, "Hyperliquid metaAndAssetCtxs");
  add("market.trumpFundingApr7d", -0.2, "Hyperliquid fundingHistory");
  add("market.uselessUsd", 0.079, "DexScreener token pairs");
  add("market.uselessSolUsd", 57.2, "DexScreener token pairs");
  add("market.hlUselessUsd", 0.0789, "Hyperliquid metaAndAssetCtxs");
  add("market.uselessFundingAprCurrent", 0.0876, "Hyperliquid metaAndAssetCtxs");
  add("market.uselessFundingApr7d", 0.1, "Hyperliquid fundingHistory");
  add("market.asOf", now, "Snapshot");
  fs.writeFileSync(file, "window.YD_LIVE = " + JSON.stringify({
    schema: "yd.market-snapshot/1",
    generatedAt: now,
    venue: { chain: "solana", dex: "orca", pair: "FARTCOIN/SOL", poolAddress: "TestPool", sourceUrl: null },
    fields,
    errors: [],
    warnings: []
  }, null, 2) + ";\n");
}

try {
  const fartStateFile = path.join(tmp, "engine.json");
  fs.copyFileSync(legacyStateFile, fartStateFile);
  const eventsFile = path.join(tmp, "events.jsonl");
  const snapFile = path.join(tmp, "live-data.js");
  writeSnapshot(snapFile);

  const config = JSON.parse(JSON.stringify(cfg));
  config.funding = { enabled: false };
  config.feed.snapshotFile = snapFile;
  config.feed.marketDataCommand = null;
  config.feed.refresh = false;
  config.coins.forEach((coin) => {
    coin.orcaPoolUrl = null;
    if (coin.legacy) {
      coin.stateFile = fartStateFile;
      coin.eventsFile = eventsFile;
    } else {
      coin.stateFile = path.join(tmp, "engine-" + coin.id + ".json");
      coin.eventsFile = path.join(tmp, "events-" + coin.id + ".jsonl");
    }
  });
  config.paperStateFile = path.join(tmp, "paper-position.json");
  config.paperScriptFile = path.join(tmp, "paper-state.js");
  config.lockFile = path.join(tmp, "engine.lock");
  const configFile = path.join(tmp, "config.json");
  fs.writeFileSync(configFile, JSON.stringify(config, null, 2));

  const legacyState = S.loadState(legacyStateFile);
  const beforePaper = S.paperStateFromEngine(legacyState, null, { template: dashboardTemplate, coin: config.coins[0] });
  const beforeSnap = P.snapshot(beforePaper);

  const res = spawnSync(process.execPath, [run, "--config", configFile, "--force"], {
    cwd: root, encoding: "utf8", timeout: 60000
  });
  const out = res.stdout + res.stderr;
  assert.strictEqual(res.status, 0, out);

  const paper = JSON.parse(fs.readFileSync(config.paperStateFile, "utf8"));
  const afterFartEntry = paper.portfolio.coins.find((c) => c.symbol === "FARTCOIN");
  const afterSnap = P.snapshot(afterFartEntry.state);

  ok("first run migrates FART in place and opens TRUMP and USELESS fresh", () => {
    assert.strictEqual((out.match(/OPENED/g) || []).length, 2, out);
    assert.ok(/TICK FARTCOIN\/SOL/.test(out), out);
    assert.ok(/resize scheduled/.test(out), out);
    assert.strictEqual(paper.portfolio.coins.length, 3);
    assert.deepStrictEqual(paper.portfolio.coins.map((c) => c.symbol), ["FARTCOIN", "TRUMP", "USELESS"]);
    [afterFartEntry, paper.portfolio.coins[1], paper.portfolio.coins[2]].forEach((c) => {
      assert.strictEqual(c.state.engine.mode, "live");
      assert.ok(c.state.recentres.length === 0);
    });
    near(paper.portfolio.coins[1].state.config.capitalUsd, 5000, 1e-9);
    near(paper.portfolio.coins[1].state.config.poolUsd, 3333.3333333333335, 0.01);
    near(paper.portfolio.coins[2].state.config.capitalUsd, 5000, 1e-9);
    near(paper.portfolio.coins[1].state.config.mm, 0.05, 1e-12);
    near(paper.portfolio.coins[2].state.config.mm, 1 / 6, 1e-12);
    near(paper.portfolio.coins[1].state.config.reserveUsd, 0, 1e-9);
    near(paper.portfolio.coins[1].state.config.marginUsd,
      paper.portfolio.coins[1].state.config.poolUsd / 3 + 5000 / 9, 0.02);
    assert.ok(fs.existsSync(path.join(tmp, "engine-trump-usdc.json")));
    assert.ok(fs.existsSync(path.join(tmp, "engine-useless-sol.json")));
  });

  ok("FART PnL, equity and history are unchanged by the migration tick", () => {
    near(afterSnap.equityUsd, beforeSnap.equityUsd, 0.02, "equity");
    near(afterSnap.netPnlUsd, beforeSnap.netPnlUsd, 0.02, "net PnL");
    near(afterSnap.realisedPnlUsd, beforeSnap.realisedPnlUsd, 0.02, "realised");
    near(afterSnap.unrealisedPnlUsd, beforeSnap.unrealisedPnlUsd, 0.02, "unrealised");
    near(afterFartEntry.state.accruals.feesEarnedUsd, legacyState.accruals.feesEarnedUsd, 0.01, "fees");
    assert.strictEqual(afterFartEntry.state.history[0].date, "2026-12-12");
    assert.strictEqual(afterFartEntry.state.history[2].date, "2026-12-14");
    assert.strictEqual(afterFartEntry.state.config.entryRatio, legacyState.position.entryRatio);
    assert.strictEqual(afterFartEntry.state.openedAt, S.displayTs(legacyState.openedAt));
  });

  ok("the legacy FART state keeps its old size until the next re-centre but takes the per-coin maintenance margin now", () => {
    const st = S.loadState(fartStateFile);
    near(st.params.capitalUsd, 15000, 1e-9);
    near(st.position.poolUsd, 10000, 1e-9);
    assert.ok(st.pendingResize && st.pendingResize.params);
    near(st.params.mm, 0.05, 1e-12, "FARTCOIN 10x -> 5% maintenance applies immediately");
    near(st.params.maxLeverage, 10, 1e-12);
    near(st.pendingResize.params.capitalUsd, 5000, 1e-9);
    near(st.pendingResize.params.poolUsd, 3333.3333333333335, 0.01);
    near(st.pendingResize.params.mm, 0.05, 1e-12);
    const events = fs.readFileSync(eventsFile, "utf8").trim().split(/\r?\n/).map((l) => JSON.parse(l));
    assert.ok(events.some((e) => e.type === "resize_scheduled"));
    const upd = events.find((e) => e.type === "risk_params_updated");
    assert.ok(upd, "risk_params_updated event missing");
    near(upd.mmBefore, 1 / 6, 1e-12);
    near(upd.mmAfter, 0.05, 1e-12);
    near(upd.maxLeverageAfter, 10, 1e-12);
  });

  ok("an mm-only change updates the open state and its liquidation price immediately with no resize", () => {
    const trumpStateFile = path.join(tmp, "engine-trump-usdc.json");
    const trumpEventsFile = path.join(tmp, "events-trump-usdc.jsonl");
    const st0 = S.loadState(trumpStateFile);
    st0.params.mm = 1 / 6;
    st0.params.maxLeverage = 3;
    delete st0.pendingResize;
    S.saveState(trumpStateFile, st0);
    fs.writeFileSync(trumpEventsFile, "");
    const config2 = JSON.parse(JSON.stringify(config));
    config2.coins = config2.coins.filter((c) => c.id === "trump-usdc");
    config2.paperStateFile = path.join(tmp, "paper2.json");
    config2.paperScriptFile = path.join(tmp, "paper2-state.js");
    config2.lockFile = path.join(tmp, "engine2.lock");
    const config2File = path.join(tmp, "config2.json");
    fs.writeFileSync(config2File, JSON.stringify(config2, null, 2));
    const res2 = spawnSync(process.execPath, [run, "--config", config2File, "--force"], {
      cwd: root, encoding: "utf8", timeout: 60000
    });
    const out2 = res2.stdout + res2.stderr;
    assert.strictEqual(res2.status, 0, out2);
    assert.ok(/mm 5\.0%/.test(out2), out2);
    const st = S.loadState(trumpStateFile);
    near(st.params.mm, 0.05, 1e-12, "TRUMP 10x -> 5% immediately");
    near(st.params.maxLeverage, 10, 1e-12);
    assert.strictEqual(st.pendingResize, undefined, "mm is not a resize");
    assert.strictEqual(st.recentres.length, 0);
    const evs = fs.readFileSync(trumpEventsFile, "utf8").trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
    assert.ok(evs.some((e) => e.type === "risk_params_updated"), JSON.stringify(evs));
    assert.ok(!evs.some((e) => e.type === "resize_scheduled"), JSON.stringify(evs));
    const paper2 = JSON.parse(fs.readFileSync(config2.paperStateFile, "utf8"));
    const entry = paper2.portfolio.coins[0].state;
    near(entry.config.mm, 0.05, 1e-12, "dashboard export uses the per-coin mm");
    near(entry.config.reserveUsd, 0, 1e-9);
    const snap = P.snapshot(entry);
    const c = entry.config;
    const expectedLiq = c.entryHlFartUsd * (1 + c.marginUsd / c.shortNotionalUsd) / (1 + 0.05);
    const oldLiq = c.entryHlFartUsd * (1 + c.marginUsd / c.shortNotionalUsd) / (1 + 1 / 6);
    near(snap.short.liqPrice, expectedLiq, 1e-6, "liquidation price uses the per-coin mm");
    assert.ok(snap.short.liqPrice > oldLiq + 0.01, "old 1/6 mm would liquidate sooner");
  });

  ok("the portfolio reconciles per coin and in total", () => {
    const sum = P.portfolioSnapshot(paper);
    assert.strictEqual(sum.coins.length, 3);
    sum.coins.forEach((c) => {
      near(c.snapshot.realisedPnlUsd + c.snapshot.unrealisedPnlUsd, c.snapshot.netPnlUsd, 0.02,
        c.symbol + " realised + unrealised");
    });
    near(sum.totals.realisedPnlUsd + sum.totals.unrealisedPnlUsd, sum.totals.netPnlUsd, 0.02, "total split");
    near(sum.totals.equityUsd - sum.totals.capitalUsd, sum.totals.netPnlUsd, 0.02, "total net identity");
    const sumEquity = sum.coins.reduce((s, c) => s + c.snapshot.equityUsd, 0);
    near(sum.totals.equityUsd, sumEquity, 1e-6, "total equity is the sum");
    near(sum.totals.capitalUsd, 15000 + 5000 + 5000, 0.01, "capital is 15k legacy FART + two 5k coins");
  });

  ok("FART resizes to 5000 capital on its next re-centre without losing history or net PnL", () => {
    const st = S.loadState(fartStateFile);
    const t0 = st.lastTick.ts;
    const HOUR = 60 * 60 * 1000;
    const solUsd = st.lastTick.solUsd;
    const below = st.position.rangeLow * 0.97;
    function belowSample(ts) {
      const base = below * solUsd;
      return {
        ts,
        fartUsd: base,
        solUsd,
        hlFartUsd: base,
        poolFartUsd: base,
        poolSolUsd: solUsd,
        tokenDecimalsA: 9,
        tokenDecimalsB: 6,
        tokenDecimalsFart: 6,
        tokenDecimalsSol: 9,
        fartIsA: false,
        feeGrowthA: "0",
        feeGrowthB: "0",
        feeGrowthFart: "0",
        feeGrowthSol: "0",
        source: "Migration test",
        status: "live"
      };
    }
    // Two below ticks arm the third-hour trigger.
    E.tick(st, belowSample(t0 + HOUR), { mode: "live", tickMinutes: 60, force: true });
    E.tick(st, belowSample(t0 + 2 * HOUR), { mode: "live", tickMinutes: 60, force: true });
    const preSample = belowSample(t0 + 2 * HOUR);
    const preEq = E.equityOf(st, preSample).equityUsd;
    const preNet = preEq - 15000 - st.accruals.injectedUsd;
    assert.strictEqual(st.recentres.length, 0);
    E.tick(st, belowSample(t0 + 3 * HOUR), { mode: "live", tickMinutes: 60, force: true });
    assert.strictEqual(st.recentres.length, 1);
    assert.strictEqual(st.recentres[0].resized, true);
    assert.strictEqual(st.pendingResize, undefined);
    near(st.params.capitalUsd, 5000, 1e-9);
    near(st.position.poolUsd, 3333.3333333333335, 0.01);
    near(st.position.marginUsd, 3333.3333333333335 / 3, 0.01);
    near(st.params.mm, 0.05, 1e-12, "per-coin mm migrates at the re-centre");
    const postEq = E.equityOf(st, belowSample(t0 + 3 * HOUR)).equityUsd;
    const postNet = postEq - 5000 - st.accruals.injectedUsd;
    near(postNet, preNet - st.recentres[0].costUsd, 0.02, "net PnL survives the capital withdrawal");
    assert.strictEqual(st.daily.find((d) => d.date === "2026-12-12").date, "2026-12-12");
    const exported = S.paperStateFromEngine(st, belowSample(t0 + 3 * HOUR), { template: dashboardTemplate, coin: config.coins[0] });
    const ps = P.snapshot(exported);
    near(ps.equityUsd, postEq, 0.05, "dashboard equity equals engine equity after resize");
    near(ps.realisedPnlUsd + ps.unrealisedPnlUsd, ps.netPnlUsd, 0.05, "dashboard split reconciles after resize");
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log("\n" + n + " paper migration checks passed");
