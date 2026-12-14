#!/usr/bin/env node
"use strict";

/* Live scanner eval. Network required, no cache. Not part of the gate suite.
   Run: node services/scanner/test/eval-live.js

   Passes when the live universe produces a scored screen with a FARTCOIN
   reference row, a fee tier on the rows that have one, finite arithmetic and
   no source errors. Warnings are allowed but printed. */

const path = require("path");
const { loadConfig } = require("../src/config");
const { createHttp } = require("../src/http");
const { collect } = require("../src/collect");

const CONFIG = path.join(__dirname, "..", "config.json");
const NOW = Date.now();

function fmtUsd(n) {
  if (!Number.isFinite(n)) return "n/a";
  if (Math.abs(n) >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (Math.abs(n) >= 1e3) return "$" + (n / 1e3).toFixed(1) + "k";
  return "$" + n.toFixed(0);
}
function fmtPct(n) {
  return Number.isFinite(n) ? (n * 100).toFixed(1) + "%" : "n/a";
}

function fail(msg) {
  console.error("FAIL " + msg);
  process.exitCode = 1;
}

async function main() {
  const cfg = loadConfig(CONFIG);
  const throttle = (url) => {
    if (url.indexOf("dexscreener") >= 0) return cfg.throttle.dexscreenerMs;
    if (url.indexOf("hyperliquid") >= 0) return cfg.throttle.hyperliquidMs;
    if (url.indexOf("api.coingecko.com") >= 0) return cfg.throttle.coingeckoMs;
    return cfg.throttle.poolApiMs;
  };
  const http = createHttp(Object.assign({}, cfg.http, { throttle }));

  console.log("live scanner eval, no cache");
  const snapshot = await collect(cfg, {
    http,
    now: () => Date.now(),
    log: (line) => console.log(line)
  });

  console.log("\nuniverse: " + snapshot.universe.hlPerps + " perps, " +
    snapshot.universe.delisted + " delisted, " + snapshot.universe.eligible + " eligible");
  console.log("rows: " + snapshot.rows.length + " across " + snapshot.universe.tokensWithPools + " tokens");
  console.log("errors: " + snapshot.errors.length + ", warnings: " + snapshot.warnings.length);
  snapshot.warnings.slice(0, 10).forEach((w) => console.log("  warning " + (w.code || "") + " " + (w.token || "") + ": " + w.message));

  if (snapshot.rows.length === 0) fail("no rows produced");
  if (snapshot.errors.length > 0) fail("source errors recorded: " + snapshot.errors.map((e) => e.source).join(", "));

  const age = Date.now() - Date.parse(snapshot.generatedAt);
  if (!(age >= 0 && age < 10 * 60 * 1000)) fail("snapshot is not fresh: age " + age + "ms");

  const sorted = snapshot.rows.every((row, i) => i === 0 || snapshot.rows[i - 1].pool.score >= row.pool.score);
  if (!sorted) fail("rows are not sorted by score desc");

  const fart = snapshot.rows.find((row) => row.token === "FARTCOIN");
  if (!fart) fail("FARTCOIN reference row missing");
  if (fart && fart.mint !== cfg.universe.knownMints.FARTCOIN) fail("FARTCOIN mint is not the pinned mint");
  if (fart && !(fart.pool.tvlUsd > 0 && fart.pool.volume24hUsd > 0 && fart.pool.score > 0)) fail("FARTCOIN row has no usable pool numbers");
  if (fart && !fart.ath) fail("FARTCOIN has no ATH from CoinGecko");

  const nonMeme = snapshot.rows.filter((row) => !row.meme || row.meme.isMeme !== true);
  if (nonMeme.length) fail(nonMeme.length + " ranked rows are not classified as memes");
  const unknownScreen = snapshot.rows.filter((row) => !row.screen || row.screen.status === "unknown");
  if (unknownScreen.length) fail(unknownScreen.length + " ranked rows have an unknown dying screen");

  let arithmeticBad = 0;
  let feeMissing = 0;
  let trendShort = 0;
  snapshot.rows.forEach((row) => {
    const p = row.pool;
    if (!Number.isFinite(p.score) || !Number.isFinite(p.tvlUsd) || !Number.isFinite(p.volume24hUsd)) {
      arithmeticBad += 1;
      console.log("  bad numbers " + row.token + " " + p.name);
      return;
    }
    if (Math.abs(p.score - p.volume24hUsd / p.tvlUsd) > 1e-9) {
      arithmeticBad += 1;
      console.log("  score mismatch " + row.token + " " + p.name);
    }
    if (p.feeTier === null) feeMissing += 1;
    else if (Math.abs(p.feeApr - (p.volume24hUsd * p.feeTier / p.tvlUsd) * 365) > 1e-6) {
      arithmeticBad += 1;
      console.log("  fee APR mismatch " + row.token + " " + p.name);
    }
    if (row.trend && row.trend.samples < 60) trendShort += 1;
  });
  if (arithmeticBad > 0) fail(arithmeticBad + " rows have broken arithmetic");

  console.log("\ntop rows");
  snapshot.rows.slice(0, 12).forEach((r) => {
    console.log("  " + String(r.rank).padStart(2) + " " + r.token.padEnd(10) + " " +
      (r.pool.dex + " " + r.pool.name).padEnd(30) + " " +
      "score " + r.pool.score.toFixed(3) + "x  " +
      "feeAPR " + fmtPct(r.pool.feeApr) + "  " +
      "TVL " + fmtUsd(r.pool.tvlUsd) + "  " +
      "vol " + fmtUsd(r.pool.volume24hUsd) + "  " +
      "fund " + fmtPct(r.hl.fundingApr) + "  " +
      "ATH " + (r.ath ? r.ath.date.slice(0, 10) + " " + fmtPct(r.ath.belowAth) : "n/a") + "  " +
      "90d " + (r.trend && Number.isFinite(r.trend.change90d) ? fmtPct(r.trend.change90d) : "n/a") + "  " +
      "trend " + (r.trend ? r.trend.flag : "unknown"));
  });
  if (fart) {
    console.log("\nreference FARTCOIN/SOL: score " + fart.pool.score.toFixed(3) + "x, " +
      "fee tier " + fmtPct(fart.pool.feeTier) + ", fee APR " + fmtPct(fart.pool.feeApr) + ", " +
      "TVL " + fmtUsd(fart.pool.tvlUsd) + ", vol " + fmtUsd(fart.pool.volume24hUsd) + ", " +
      "trend " + fart.trend.flag);
  }
  console.log("\nquality: fee tier missing on " + feeMissing + "/" + snapshot.rows.length + " rows, " +
    "trend history under 60 samples on " + trendShort + "/" + snapshot.rows.length + " rows");

  if (snapshot.rows.length < 5) fail("fewer than 5 rows; the screen is not usable");
  if (feeMissing > Math.floor(snapshot.rows.length / 2)) fail("fee tier missing on more than half the rows");

  if (process.exitCode) {
    console.error("\nlive eval FAILED");
  } else {
    console.log("\nlive eval passed");
  }
}

main().catch((err) => {
  console.error(err.stack || err.message);
  process.exitCode = 1;
});
