/* Gate tests for the engine -> dashboard contract and the state files.
   node services/paper-engine/test/state.test.js */
"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const E = require("../src/engine");
const S = require("../src/state");
const P = require("../../../js/paper.js");
const cfg = require("../config.json");

const root = path.resolve(__dirname, "../../..");
const legacy = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/legacy-paper-state.json"), "utf8"));
const params = Object.assign(E.coinParams(cfg.params, cfg.coins[0], 10), { capitalUsd: 15000, poolUsd: 10000 });
const T0 = Date.parse("2026-12-12T00:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const SOL = 100;
const RATIO = 0.001;
const FART = RATIO * SOL;

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

function sample(ts, ratio) {
  return {
    ts,
    fartUsd: ratio * SOL,
    solUsd: SOL,
    hlFartUsd: ratio * SOL,
    poolFartUsd: ratio * SOL,
    poolSolUsd: SOL,
    tokenDecimalsA: 9,
    tokenDecimalsB: 6,
    tokenDecimalsFart: 6,
    tokenDecimalsSol: 9,
    fartIsA: false,
    feeGrowthA: "0",
    feeGrowthB: "0",
    feeGrowthFart: "0",
    feeGrowthSol: "0",
    source: "Test snapshot",
    status: "live"
  };
}

function fresh() {
  return E.openPositionState(params, sample(T0, RATIO)).state;
}

ok("an opened engine exports a valid dashboard state at exactly capital", () => {
  const state = fresh();
  const paper = S.paperStateFromEngine(state, sample(T0, RATIO), { template: legacy });
  assert.deepStrictEqual(P.validateState(paper), []);
  assert.strictEqual(paper.priceSource, "LIVE");
  assert.strictEqual(paper.engine.mode, "live");
  assert.strictEqual(paper.engine.triggerHours, 3);
  assert.strictEqual(paper.config.confirmHours, 3);
  assert.strictEqual(paper.config.mm, params.mm);
  assert.strictEqual(paper.recentres.length, 0);
  const snap = P.snapshot(paper);
  near(snap.equityUsd, 15000, 0.01);
  near(snap.netPnlUsd, 0, 0.01);
  assert.strictEqual(snap.inRange, true);
});

ok("the dashboard export counts reserve cash as short margin and shows no idle buffer", () => {
  const state = fresh();
  const paper = S.paperStateFromEngine(state, sample(T0, RATIO), { template: legacy });
  near(paper.config.marginUsd, state.position.marginUsd + state.reserveUsd, 0.02);
  near(paper.config.reserveUsd, 0, 1e-9);
  assert.strictEqual(paper.engine.reserveUsd, 0);
  const snap = P.snapshot(paper);
  // Total Hyperliquid cash is the margin, so leverage = short / all HL cash.
  const leverage = paper.config.shortNotionalUsd / paper.config.marginUsd;
  near(leverage, 10000 / (10000 / 3 + 15000 - 10000 - 10000 / 3), 0.001);
});

ok("the generated mirror is the same object the pages load", () => {
  const state = fresh();
  const paper = S.paperStateFromEngine(state, sample(T0, RATIO), { template: legacy });
  const script = S.toPaperScript(paper);
  const m = script.match(/window\.YDPaperState = ([\s\S]*);\s*$/);
  assert.ok(m, "mirror is not a window.YDPaperState assignment");
  assert.deepStrictEqual(JSON.parse(m[1]), paper);
});

ok("after an in-range tick the dashboard reproduces engine equity and fees", () => {
  const state = fresh();
  E.tick(state, sample(T0 + HOUR, RATIO), { mode: "backtest", feeApr: 0.30, tickMinutes: 60, force: true });
  const paper = S.paperStateFromEngine(state, sample(T0 + HOUR, RATIO), { template: legacy });
  assert.deepStrictEqual(P.validateState(paper), []);
  const snap = P.snapshot(paper);
  const eq = E.equityOf(state, sample(T0 + HOUR, RATIO));
  near(snap.equityUsd, eq.equityUsd, 0.011);
  near(snap.netPnlUsd, eq.netPnlUsd, 0.011);
  near(snap.feesEarnedUsd, state.accruals.feesEarnedUsd, 0.011);
  near(snap.hedgePnlUsd, eq.shortPnlUsd, 0.02);
});

ok("after a re-centre the dashboard reproduces equity, cost, IL and the log", () => {
  const state = fresh();
  const below = RATIO * 0.97;
  for (let i = 1; i <= 3; i++) {
    E.tick(state, sample(T0 + i * HOUR, below), { mode: "backtest", feeApr: 0.30, tickMinutes: 60, force: true });
  }
  const paper = S.paperStateFromEngine(state, sample(T0 + 3 * HOUR, below), { template: legacy });
  assert.deepStrictEqual(P.validateState(paper), []);
  assert.strictEqual(paper.recentres.length, 1);
  assert.ok(paper.recentres[0].costUsd > 0);
  assert.ok(/Below range 3h/.test(paper.recentres[0].reason));
  const snap = P.snapshot(paper);
  const eq = E.equityOf(state, sample(T0 + 3 * HOUR, below));
  near(snap.equityUsd, eq.equityUsd, 0.03);
  near(snap.recentreCostUsd, state.accruals.recentreCostUsd, 0.011);
  near(snap.ilUsd, E.snapshot(state, sample(T0 + 3 * HOUR, below)).ilUsd, 0.011);
  assert.strictEqual(snap.recentres, 1);
  near(paper.config.hoursOut, 0, 1e-9);
});

ok("state save, load and event append round-trip", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "yd-paper-"));
  try {
    const state = fresh();
    const file = path.join(tmp, "state.json");
    S.saveState(file, state);
    const loaded = S.loadState(file);
    assert.deepStrictEqual(loaded, state);
    const events = path.join(tmp, "events.jsonl");
    S.appendEvents(events, [{ at: "a", type: "open" }, { at: "b", type: "tick" }]);
    S.appendEvents(events, [{ at: "c", type: "recentre" }]);
    const lines = fs.readFileSync(events, "utf8").trim().split(/\r?\n/).map((l) => JSON.parse(l));
    assert.strictEqual(lines.length, 3);
    assert.strictEqual(lines[2].type, "recentre");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

ok("the writer lock stops a second overlapping run", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "yd-lock-"));
  try {
    const file = path.join(tmp, "engine.lock");
    const a = S.acquireLock(file);
    assert.ok(a, "first lock refused");
    const b = S.acquireLock(file);
    assert.strictEqual(b, null);
    S.releaseLock(a);
    const c = S.acquireLock(file);
    assert.ok(c, "lock was not released");
    S.releaseLock(c);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

ok("the export keeps the forward-model calibration from the template", () => {
  const state = fresh();
  const paper = S.paperStateFromEngine(state, sample(T0, RATIO), { template: legacy });
  assert.strictEqual(paper.config.feePerDayBase, legacy.config.feePerDayBase);
  assert.strictEqual(paper.config.ilPerDayBase, legacy.config.ilPerDayBase);
  assert.strictEqual(paper.config.baseInRangePct, legacy.config.baseInRangePct);
  assert.strictEqual(paper.config.avgHoursOutPerEvent, legacy.config.avgHoursOutPerEvent);
});

ok("a corrupt state file fails closed instead of silently reopening", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "yd-corrupt-"));
  try {
    const file = path.join(tmp, "state.json");
    fs.writeFileSync(file, '{"schema":"yd.paper-engine-state/1","position":');
    assert.throws(() => S.loadState(file), /unreadable/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

ok("multi-coin portfolio export keeps FART on top and every coin in portfolio.coins", () => {
  const P2 = P;
  const coins = cfg.coins;
  const entries = coins.map((coin, i) => {
    const p = E.coinParams(cfg.params, coin);
    const ratio = coin.id === "fart-sol" ? RATIO : coin.id === "trump-usdc" ? 0.82 : 0.0014;
    const st = E.openPositionState(p, sample(T0, ratio), { strategyId: coin.strategyId || coin.id }).state;
    const paper = S.paperStateFromEngine(st, sample(T0, ratio), { template: legacy, coin });
    return { coin, state: st, paper, ratio };
  });
  const portfolio = S.portfolioStateFromCoins(entries.map((e) => ({ coin: e.coin, paper: e.paper })));
  assert.deepStrictEqual(P.validateState(portfolio), []);
  assert.strictEqual(portfolio.strategy.id, "fart-sol-hedged-lp");
  assert.strictEqual(portfolio.portfolio.schema, "yd.paper-portfolio/1");
  assert.strictEqual(portfolio.portfolio.coins.length, 3);
  assert.deepStrictEqual(portfolio.portfolio.coins.map((c) => c.symbol), ["FARTCOIN", "TRUMP", "USELESS"]);
  assert.strictEqual(portfolio.portfolio.coins[1].state.strategy.name, "TRUMP/USDC hedged LP");
  assert.strictEqual(portfolio.config.capitalUsd, 5000);
  near(portfolio.portfolio.capitalUsd, 15000, 1e-6);
  const sum = P2.portfolioSnapshot(portfolio);
  assert.strictEqual(sum.coins.length, 3);
  near(sum.totals.equityUsd, 15000, 0.02);
  near(sum.totals.capitalUsd, 15000, 0.02);
  sum.coins.forEach((c) => {
    near(c.state.config.capitalUsd, 5000, 1e-9);
    near(c.snapshot.equityUsd, 5000, 0.02);
  });
  sum.coins.forEach((c) => {
    near(c.snapshot.realisedPnlUsd + c.snapshot.unrealisedPnlUsd, c.snapshot.netPnlUsd, 1e-6);
  });
  near(sum.totals.realisedPnlUsd + sum.totals.unrealisedPnlUsd, sum.totals.netPnlUsd, 1e-6);
});

ok("old single-coin FART states stay readable without a portfolio block", () => {
  const legacyState = E.openPositionState(params, sample(T0, RATIO), { strategyId: "fart-sol-hedged-lp" }).state;
  const paper = S.paperStateFromEngine(legacyState, sample(T0, RATIO), { template: legacy });
  assert.strictEqual(paper.portfolio, undefined);
  assert.deepStrictEqual(P.validateState(paper), []);
  const sum = P.portfolioSnapshot(paper);
  assert.strictEqual(sum.coins.length, 1);
  near(sum.totals.equityUsd, 15000, 0.02);
});

console.log("\n" + n + " paper state checks passed");
