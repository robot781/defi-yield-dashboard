/* Gate tests for the paper engine. No network, no files.
   node services/paper-engine/test/engine.test.js */
"use strict";

const assert = require("assert");
const path = require("path");
const E = require("../src/engine");
const cfg = require("../config.json");

const params = Object.assign(E.coinParams(cfg.params, cfg.coins[0], 10), { capitalUsd: 15000, poolUsd: 10000 });
const T0 = Date.parse("2026-12-12T00:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const MIN = 60 * 1000;

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

const SOL = 100;
const RATIO = 0.001;
const FART = RATIO * SOL;

function sample(ts, ratio, opts) {
  opts = opts || {};
  const sol = opts.solUsd === undefined ? SOL : opts.solUsd;
  const fart = ratio * sol;
  return Object.assign({
    ts,
    fartUsd: fart,
    solUsd: sol,
    hlFartUsd: fart,
    poolFartUsd: fart,
    poolSolUsd: sol,
    tokenDecimalsA: 9,
    tokenDecimalsB: 6,
    tokenDecimalsFart: 6,
    tokenDecimalsSol: 9,
    fartIsA: false,
    feeGrowthA: "0",
    feeGrowthB: "0",
    feeGrowthFart: "0",
    feeGrowthSol: "0",
    poolLiquidity: 4e12,
    poolFeePerDay: 0.00025,
    poolTvlUsd: 400000
  }, opts.sample || {});
}

function opened(ratio, ts) {
  return E.openPositionState(params, sample(ts === undefined ? T0 : ts, ratio));
}

function tickAt(state, ts, ratio, opts) {
  return E.tick(state, sample(ts, ratio, opts), Object.assign({ mode: "live", tickMinutes: 10, force: true }, opts || {}));
}

ok("first run opens at the current ratio, not a stale mock", () => {
  const { state } = opened(RATIO);
  near(state.position.entryRatio, RATIO, 1e-12);
  near(state.position.rangeLow, RATIO * 0.98, 1e-12);
  near(state.position.rangeHigh, RATIO * 1.08, 1e-12);
  near(state.position.poolUsd, 10000, 1e-9);
  near(state.position.qtyFart, 10000 / FART, 1e-6);
  near(state.position.marginUsd, 10000 / 3, 1e-6);
  near(state.reserveUsd, 15000 - 10000 - 10000 / 3, 1e-6);
  const eq = E.equityOf(state, sample(T0, RATIO));
  near(eq.equityUsd, 15000, 1e-6);
  near(eq.netPnlUsd, 0, 1e-9);
});

ok("in-range hours accrue fees, out-of-range hours do not", () => {
  const { state } = opened(RATIO);
  tickAt(state, T0 + HOUR, RATIO, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  const expected = 10000 * 0.30 / 8760;
  near(state.accruals.feesEarnedUsd, expected, 1e-9);
  tickAt(state, T0 + 2 * HOUR, RATIO * 1.10, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  near(state.accruals.feesEarnedUsd, expected, 1e-9);
  assert.strictEqual(state.below.side, "high");
});

ok("above the range waits: no re-centre after ten hours", () => {
  const { state } = opened(RATIO);
  for (let i = 1; i <= 10; i++) {
    tickAt(state, T0 + i * HOUR, RATIO * 1.10, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  }
  assert.strictEqual(state.recentres.length, 0);
  near(state.accruals.feesEarnedUsd, 0, 1e-12);
  assert.strictEqual(state.below.side, "high");
});

ok("two hours below does not fire", () => {
  const { state } = opened(RATIO);
  tickAt(state, T0 + HOUR, RATIO * 0.97, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  tickAt(state, T0 + 2 * HOUR, RATIO * 0.97, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  assert.strictEqual(state.recentres.length, 0);
  near(state.below.hours, 2, 1e-9);
  assert.strictEqual(state.below.side, "low");
});

ok("the third consecutive hour below re-centres at the current ratio", () => {
  const { state } = opened(RATIO);
  const below = RATIO * 0.97;
  tickAt(state, T0 + HOUR, below, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  tickAt(state, T0 + 2 * HOUR, below, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  tickAt(state, T0 + 3 * HOUR, below, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  assert.strictEqual(state.recentres.length, 1);
  const r = state.recentres[0];
  assert.ok(r.costUsd > 0, "re-centre must pay swap and taker cost");
  near(state.position.entryRatio, below, 1e-12);
  near(state.position.rangeLow, below * 0.98, 1e-12);
  near(state.position.rangeHigh, below * 1.08, 1e-12);
  near(state.position.qtyFart, (r.poolUsdBefore - r.swapCostUsd) / (below * SOL), 1e-6);
  near(r.shortNotionalAfter, state.position.qtyFart * state.position.shortEntryFartUsd, 1e-6);
  near(state.below.hours, 0, 1e-12);
  near(state.accruals.recentreCostUsd, r.costUsd, 1e-9);
  near(state.accruals.realisedPnlUsd, r.poolUsdBefore - 10000 + r.realisedShortPnlUsd, 1e-6);
});

ok("above the range resets the below counter instead of combining episodes", () => {
  const { state } = opened(RATIO);
  tickAt(state, T0 + HOUR, RATIO * 0.97, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  tickAt(state, T0 + 2 * HOUR, RATIO * 0.97, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  tickAt(state, T0 + 3 * HOUR, RATIO * 1.10, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  tickAt(state, T0 + 4 * HOUR, RATIO * 0.97, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  assert.strictEqual(state.recentres.length, 0);
  near(state.below.hours, 1, 1e-9);
});

ok("a gap does not invent fees or below-range hours", () => {
  const { state } = opened(RATIO);
  tickAt(state, T0 + 10 * MIN, RATIO * 0.97, { mode: "live", tickMinutes: 10 });
  const before = state.below.hours;
  const res = tickAt(state, T0 + 2 * HOUR, RATIO * 0.97, { mode: "live", tickMinutes: 10 });
  assert.ok(res.events.some((e) => e.type === "gap"), "gap event missing");
  assert.strictEqual(state.status.gaps, 1);
  near(state.below.hours, before + 10 / 60, 1e-9);
  near(state.accruals.feesEarnedUsd, 0, 1e-12);
});

ok("a repeated tick at the same timestamp is idempotent", () => {
  const { state } = opened(RATIO);
  tickAt(state, T0 + 10 * MIN, RATIO, { mode: "backtest", feeApr: 0.30, tickMinutes: 10 });
  const fees = state.accruals.feesEarnedUsd;
  const res = E.tick(state, sample(T0 + 10 * MIN, RATIO), { mode: "live", tickMinutes: 10 });
  assert.strictEqual(res.skipped, true);
  near(state.accruals.feesEarnedUsd, fees, 1e-12);
  assert.strictEqual(state.stats.ticks, 1);
});

ok("a top-up draws the reserve cash first and injects nothing while it lasts", () => {
  const { state } = opened(RATIO);
  const reserveBefore = state.reserveUsd;
  const res = tickAt(state, T0 + 10 * MIN, RATIO, {
    sample: { fartHigh: FART * 1.5 },
    mode: "live",
    tickMinutes: 10
  });
  const ev = res.events.find((e) => e.type === "topup");
  assert.ok(ev, "top-up event missing");
  // reserve 1666.67 > add 750, so all of it moves from reserve into margin.
  near(ev.amountUsd, 750, 1e-6);
  near(ev.fromReserveUsd, 750, 1e-6);
  near(ev.injectedUsd, 0, 1e-9);
  near(state.accruals.injectedUsd, 0, 1e-9);
  near(state.reserveUsd, reserveBefore - 750, 1e-6);
  near(state.position.marginUsd, 10000 / 3 + 750, 1e-6);
  const eq = E.equityOf(state, sample(T0 + 10 * MIN, RATIO));
  near(eq.netPnlUsd, eq.equityUsd - 15000 - state.accruals.injectedUsd, 1e-6);
});

ok("once the reserve is used up, a top-up injects outside money and tracks it", () => {
  const { state } = opened(RATIO);
  state.reserveUsd = 0;
  const res = tickAt(state, T0 + 10 * MIN, RATIO, {
    sample: { fartHigh: FART * 1.5 },
    mode: "live",
    tickMinutes: 10
  });
  const ev = res.events.find((e) => e.type === "topup");
  assert.ok(ev, "top-up event missing");
  assert.ok(state.accruals.injectedUsd > 0);
  near(ev.injectedUsd, ev.amountUsd, 1e-9);
  near(state.accruals.injectedUsd, ev.injectedUsd, 1e-9);
  near(state.position.marginUsd, 10000 / 3 + state.accruals.injectedUsd, 1e-6);
  const eq = E.equityOf(state, sample(T0 + 10 * MIN, RATIO));
  near(eq.netPnlUsd, eq.equityUsd - 15000 - state.accruals.injectedUsd, 1e-6);
});

ok("replay mode can opt out of cross-margin reserve for POOL backtest parity", () => {
  const replayParams = Object.assign({}, params, { reserveAsMargin: false });
  const { state } = E.openPositionState(replayParams, sample(T0, RATIO));
  const reserveBefore = state.reserveUsd;
  const res = tickAt(state, T0 + 10 * MIN, RATIO, {
    sample: { fartHigh: FART * 1.5 },
    mode: "live",
    tickMinutes: 10
  });
  const ev = res.events.find((e) => e.type === "topup");
  near(ev.fromReserveUsd, 0, 1e-9);
  near(ev.injectedUsd, 2416.6666667, 1e-6);
  near(state.reserveUsd, reserveBefore, 1e-9);
  near(state.accruals.injectedUsd, ev.injectedUsd, 1e-9);
});

ok("live fees come from the Orca fee-growth delta while in range", () => {
  const { state } = opened(RATIO);
  const delta = (2n ** 64n) / 1000n;
  const next = sample(T0 + 10 * MIN, RATIO, {
    sample: { feeGrowthFart: String(delta), feeGrowthSol: "0" }
  });
  const res = E.tick(state, next, { mode: "live", tickMinutes: 10, force: true });
  const expected = Number(delta) * state.position.Lraw / 2 ** 64 * 1e-6 * FART;
  near(state.accruals.feesEarnedUsd, expected, 1e-12);
  assert.strictEqual(state.lastTick.feeSource, "orca-fee-growth");
  assert.ok(res.events.length === 0 || res.events.every((e) => e.type !== "error"));
});

ok("chain metrics match the accounting identity", () => {
  const { state } = opened(RATIO);
  const below = RATIO * 0.97;
  tickAt(state, T0 + HOUR, RATIO, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  tickAt(state, T0 + 2 * HOUR, below, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  tickAt(state, T0 + 3 * HOUR, below, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  tickAt(state, T0 + 4 * HOUR, below, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  tickAt(state, T0 + 5 * HOUR, below, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  const snap = E.snapshot(state, sample(T0 + 5 * HOUR, below));
  const eq = E.equityOf(state, sample(T0 + 5 * HOUR, below));
  near(snap.equityUsd, eq.equityUsd, 1e-6);
  near(snap.netPnlUsd, eq.equityUsd - 15000 - state.accruals.injectedUsd, 1e-6);
  near(snap.ilUsd, state.accruals.realisedIlUsd + E.currentIl(state, sample(T0 + 5 * HOUR, below)), 1e-6);
});

ok("a transient Orca failure at open does not freeze fee accrual forever", () => {
  const noDecimals = sample(T0, RATIO, {
    sample: {
      tokenDecimalsA: undefined,
      tokenDecimalsB: undefined,
      tokenDecimalsFart: undefined,
      tokenDecimalsSol: undefined
    }
  });
  const { state } = E.openPositionState(params, noDecimals);
  assert.strictEqual(state.position.Lraw, null);
  const delta = (2n ** 64n) / 1000n;
  const next = sample(T0 + 10 * MIN, RATIO, {
    sample: { feeGrowthFart: String(delta), feeGrowthSol: "0" }
  });
  E.tick(state, next, { mode: "live", tickMinutes: 10, force: true });
  assert.ok(state.position.Lraw > 0, "Lraw was not rebuilt from the recovered decimals");
  const expected = Number(delta) * state.position.Lraw / 2 ** 64 * 1e-6 * FART;
  near(state.accruals.feesEarnedUsd, expected, 1e-12);
  assert.strictEqual(state.lastTick.feeSource, "orca-fee-growth");
});

ok("the first interval after a re-centre accrues fees, not zero", () => {
  const { state } = opened(RATIO);
  const below = RATIO * 0.97;
  for (let i = 1; i <= 3; i++) {
    tickAt(state, T0 + i * HOUR, below, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  }
  assert.strictEqual(state.recentres.length, 1);
  const delta = (2n ** 64n) / 1000n;
  const next = sample(T0 + 4 * HOUR, below, {
    sample: { feeGrowthFart: String(delta), feeGrowthSol: "0" }
  });
  E.tick(state, next, { mode: "live", tickMinutes: 60, force: true });
  assert.ok(state.accruals.feesEarnedUsd > 0, "the interval after the re-centre was dropped");
  assert.strictEqual(state.lastTick.feeSource, "orca-fee-growth");
});

ok("eighteen ten-minute ticks reach the 3h trigger without float drift", () => {
  const { state } = opened(RATIO);
  const below = RATIO * 0.97;
  for (let i = 1; i <= 17; i++) {
    tickAt(state, T0 + i * 10 * MIN, below, { mode: "live", tickMinutes: 10 });
  }
  assert.strictEqual(state.recentres.length, 0);
  tickAt(state, T0 + 18 * 10 * MIN, below, { mode: "live", tickMinutes: 10 });
  assert.strictEqual(state.recentres.length, 1, "the 18th 10-minute tick should fire");
});

ok("irregular GitHub cron ticks re-centre at 3h wall clock, not after 18 ticks", () => {
  const { state } = opened(RATIO);
  const below = RATIO * 0.97;
  // 6 late/jittery ticks, each <= 50 min apart: no gap is flagged, and the
  // cumulative wall-clock time below range passes 3h on the 6th tick.
  const offsets = [10, 40, 80, 105, 135, 185];
  for (let i = 0; i < offsets.length; i++) {
    tickAt(state, T0 + offsets[i] * MIN, below, { mode: "live", tickMinutes: 10 });
    if (i < offsets.length - 1) {
      assert.strictEqual(state.recentres.length, 0, "fired early at " + offsets[i] + " min");
    }
  }
  assert.strictEqual(state.recentres.length, 1, "should re-centre when 3h wall clock elapsed");
  assert.strictEqual(state.status.gaps, 0, "late cron ticks are not gaps");
  assert.strictEqual(state.recentres[0].at, new Date(T0 + 185 * MIN).toISOString());
});

ok("a late cron tick accrues fees over the full wall-clock interval", () => {
  const { state } = opened(RATIO);
  const delta = (2n ** 64n) / 1000n;
  const next = sample(T0 + 30 * MIN, RATIO, {
    sample: { feeGrowthFart: String(delta), feeGrowthSol: "0" }
  });
  E.tick(state, next, { mode: "live", tickMinutes: 10, force: true });
  assert.strictEqual(state.status.gaps, 0, "30-minute interval is not a gap");
  assert.strictEqual(state.lastTick.feeSource, "orca-fee-growth");
  assert.ok(state.accruals.feesEarnedUsd > 0, "late cron tick must still earn fees");
});

ok("fee pricing follows the pool's A/B orientation, not an assumed FART=B", () => {
  const reversed = sample(T0, RATIO, {
    sample: {
      fartIsA: true,
      tokenDecimalsA: 6,
      tokenDecimalsB: 9,
      tokenDecimalsFart: 6,
      tokenDecimalsSol: 9,
      feeGrowthA: "0",
      feeGrowthB: "0"
    }
  });
  const { state } = E.openPositionState(params, reversed);
  const delta = (2n ** 64n) / 1000n;
  const next = sample(T0 + 10 * MIN, RATIO, {
    sample: {
      fartIsA: true,
      tokenDecimalsA: 6,
      tokenDecimalsB: 9,
      tokenDecimalsFart: 6,
      tokenDecimalsSol: 9,
      feeGrowthFart: String(delta),
      feeGrowthSol: "0",
      feeGrowthA: String(delta),
      feeGrowthB: "0"
    }
  });
  E.tick(state, next, { mode: "live", tickMinutes: 10, force: true });
  const expected = Number(delta) * state.position.Lraw / 2 ** 64 * 1e-6 * FART;
  near(state.accruals.feesEarnedUsd, expected, 1e-12);
});

ok("coinParams gives every 5000 coin the same 2/3 pool size and rules", () => {
  const coin = cfg.coins.find((c) => c.id === "trump-usdc");
  const p = E.coinParams(cfg.params, coin);
  near(p.capitalUsd, 5000, 1e-9);
  near(p.poolUsd, 5000 * 2 / 3, 1e-6);
  near(p.leverage, 3, 1e-12);
  near(p.mm, 0.05, 1e-12);
  near(p.below, 0.02, 1e-12);
  near(p.above, 0.08, 1e-12);
  near(p.recentreHours, 3, 1e-12);
  near(p.taker, 0.00045, 1e-12);
  const { state } = E.openPositionState(p, sample(T0, RATIO));
  near(state.reserveUsd, 5000 - 5000 * 2 / 3 - 5000 * 2 / 9, 1e-6);
  const eq = E.equityOf(state, sample(T0, RATIO));
  near(eq.equityUsd, 5000, 1e-6);
});

ok("maintenance margin is per coin from Hyperliquid max leverage (10x -> 5%, 3x -> 16.7%)", () => {
  const fart = cfg.coins.find((c) => c.id === "fart-sol");
  const trump = cfg.coins.find((c) => c.id === "trump-usdc");
  const useless = cfg.coins.find((c) => c.id === "useless-sol");
  near(E.coinParams(cfg.params, fart).mm, 0.05, 1e-12);
  near(E.coinParams(cfg.params, trump).mm, 0.05, 1e-12);
  near(E.coinParams(cfg.params, useless).mm, 1 / 6, 1e-12);
  near(E.coinParams(cfg.params, fart).maxLeverage, 10, 1e-12);
  near(E.coinParams(cfg.params, useless).maxLeverage, 3, 1e-12);
  // A live snapshot maxLeverage overrides the config fallback.
  near(E.coinParams(cfg.params, fart, 3).mm, 1 / 6, 1e-12);
});

ok("a scheduled resize waits for the next re-centre and keeps net PnL", () => {
  const { state } = opened(RATIO);
  // Spend one in-range hour on fees, then move below the range.
  tickAt(state, T0 + HOUR, RATIO, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  state.pendingResize = { params: E.coinParams(cfg.params, cfg.coins[0]) };
  const historyBefore = JSON.parse(JSON.stringify(state.daily));
  const below = RATIO * 0.97;
  tickAt(state, T0 + 2 * HOUR, below, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  tickAt(state, T0 + 3 * HOUR, below, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  // Still open and full size before the third consecutive hour fires.
  assert.strictEqual(state.recentres.length, 0);
  near(state.params.capitalUsd, 15000, 1e-9);
  const eqBefore = E.equityOf(state, sample(T0 + 3 * HOUR, below)).equityUsd;
  const netBefore = eqBefore - 15000;
  const res = tickAt(state, T0 + 4 * HOUR, below, { mode: "backtest", feeApr: 0.30, tickMinutes: 60 });
  assert.strictEqual(state.recentres.length, 1);
  assert.strictEqual(state.recentres[0].resized, true);
  assert.ok(res.events.some((e) => e.type === "recentre" && e.resized));
  assert.strictEqual(state.pendingResize, undefined);
  near(state.params.capitalUsd, 5000, 1e-9);
  near(state.position.poolUsd, 5000 * 2 / 3, 1e-6);
  near(state.position.marginUsd, 5000 * 2 / 3 / 3, 1e-6);
  const eqAfter = E.equityOf(state, sample(T0 + 4 * HOUR, below)).equityUsd;
  const netAfter = eqAfter - 5000;
  const cost = state.recentres[0].costUsd;
  near(netAfter, netBefore - cost, 1e-6, "net PnL must only lose the re-centre cost");
  assert.strictEqual(state.daily[0].date, historyBefore[0].date, "history must survive the resize");
});

console.log("\n" + n + " paper engine checks passed");
