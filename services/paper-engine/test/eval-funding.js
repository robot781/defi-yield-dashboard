#!/usr/bin/env node
"use strict";

/* Live lane for real Hyperliquid funding. Network required; never writes state
   or cache.

   node services/paper-engine/test/eval-funding.js

   For every configured coin:
     - confirms the HL perp exists (metaAndAssetCtxs) or records "no HL perp",
     - checks the last 7 days of hourly funding rates parse and are sane,
     - replays the committed paper state through accrueForCoin on a clone and
       prints the per-coin total since open next to the independent sanity
       estimate: mean hourly rate x mean short notional x hours.
   Passes only when every fetch parses and any non-zero total has the sign of
   the summed hourly rates (short receives positive funding). */

const fs = require("fs");
const path = require("path");
const FND = require("../src/funding");
const S = require("../src/state");
const cfg = require("../config.json");

const root = path.resolve(__dirname, "../../..");
let failed = 0;
function fail(message) {
  failed += 1;
  console.error("[eval-funding] FAIL " + message);
}

(async function main() {
  const fcfg = Object.assign({}, cfg, { funding: Object.assign({}, cfg.funding, { pacingMs: 250 }) });
  const ctx = await FND.prepareFunding(fcfg, { root: root, now: Date.now(), dryRun: true });
  if (!ctx) {
    console.log("[eval-funding] funding disabled in config; nothing to check");
    return;
  }
  if (!ctx.live) {
    fail("HL metaAndAssetCtxs unavailable: " + ctx.liveError);
    return;
  }
  let checks = 0;
  for (const coin of cfg.coins) {
    const hlCoin = coin.hlCoin || coin.symbol;
    const live = ctx.live.coins ? ctx.live.coins[hlCoin] : null;
    checks += 1;
    if (!live) {
      console.log("[eval-funding] " + coin.symbol + " no HL perp (" + hlCoin + "): funding 0");
      continue;
    }
    console.log("[eval-funding] " + coin.symbol + " HL " + hlCoin + " perp live funding " +
      (live.fundingHourly * 100).toFixed(5) + "%/h predicted " +
      (live.predictedHourly === null ? "n/a" : (live.predictedHourly * 100).toFixed(5) + "%/h") +
      " mark $" + live.markPx + " oracle $" + live.oraclePx);

    const stateFile = path.resolve(root, coin.stateFile || cfg.stateFile);
    if (!fs.existsSync(stateFile)) {
      console.log("[eval-funding] " + coin.symbol + " no committed state yet");
      continue;
    }
    const state = S.loadState(stateFile);
    const clone = JSON.parse(JSON.stringify(state));
    // Full independent read of 7 days of history to prove the feed parses.
    const sevenDays = [];
    const now = Date.now();
    const post = FND.createClient(ctx.cfg);
    for (let start = now - 7 * 24 * FND.HOUR_MS; start < now; start += 499 * FND.HOUR_MS) {
      const rows = await FND.fetchFundingHistory(post, ctx.cfg, hlCoin, start, Math.min(now, start + 499 * FND.HOUR_MS));
      rows.forEach((r) => sevenDays.push(r));
    }
    const recent = sevenDays.filter((r) => r.t > now - 7 * 24 * FND.HOUR_MS);
    checks += 1;
    if (!recent.length) fail(coin.symbol + " fundingHistory returned no 7d rows");
    const bad = recent.filter((r) => !Number.isFinite(r.r) || Math.abs(r.r) > 0.01);
    if (bad.length) fail(coin.symbol + " fundingHistory has " + bad.length + " out-of-range rows");
    const sum7 = recent.reduce((s, r) => s + r.r, 0);
    const avg7 = recent.length ? sum7 / recent.length : 0;

    // Replay the committed state on the clone through the real accrual path.
    const res = await FND.accrueForCoin(clone, Object.assign({}, coin, { hlCoin }), ctx, { now: state.lastTick.ts || now });
    checks += 1;
    if (res.error) fail(coin.symbol + " accrual replay error: " + res.error);
    const hours = clone.funding && clone.funding.hours ? clone.funding.hours : 0;
    const total = clone.accruals.fundingReceivedUsd || 0;
    const stored = state.accruals.fundingReceivedUsd || 0;
    const notional = clone.position.qtyFart * (clone.lastTick.hlFartUsd || clone.position.shortEntryFartUsd);
    // Independent sanity: use the mean hourly rate over the position's own
    // settled window from cache (or 7d mean when the position is shorter than
    // that), times the current short notional times the hours accrued.
    const cc = ctx.cache.coins[hlCoin];
    const openedMs = Date.parse(clone.openedAt);
    const window = (cc.history || []).filter((r) => r.t > openedMs && r.t <= (state.lastTick.ts || now));
    const windowSum = window.reduce((s, r) => s + r.r, 0);
    const meanRate = window.length ? windowSum / window.length : avg7;
    const estimate = meanRate * notional * hours;
    console.log("[eval-funding] " + coin.symbol +
      " total since open $" + total.toFixed(2) + " (" + hours + "h, " + window.length + "h in window)" +
      " | sanity mean rate " + (meanRate * 100).toFixed(5) + "%/h x notional $" + notional.toFixed(2) +
      " x " + hours + "h = $" + estimate.toFixed(2) +
      " | stored $" + stored.toFixed(2) + " | 7d mean " + (avg7 * 100).toFixed(5) + "%/h");
    if (windowSum > 0 && total < 0) fail(coin.symbol + " summed positive rates but total is negative");
    if (windowSum < 0 && total > 0) fail(coin.symbol + " summed negative rates but total is positive");
    if (Math.abs(total - estimate) > Math.max(0.05, Math.abs(estimate) * 0.25)) {
      fail(coin.symbol + " total $" + total.toFixed(2) + " far from sanity estimate $" + estimate.toFixed(2));
    }
  }
  console.log("[eval-funding] " + checks + " live checks" + (failed ? ", " + failed + " failed" : " passed"));
  if (failed) process.exitCode = 1;
})().catch((err) => {
  console.error("[eval-funding] FAIL " + (err.stack || err.message));
  process.exitCode = 1;
});
