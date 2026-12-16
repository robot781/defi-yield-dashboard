#!/usr/bin/env node
"use strict";

/* Live eval. Hits the real free endpoints and fails if the contract, the
   Orca venue or the values are not credible. Run before shipping a snapshot
   and nightly. This is the slow lane; tests/snapshot.test.js stays offline.

   Run: node services/market-data/test/eval-live.js
   Exit 0 = all checks passed. Exit 1 = a check failed, with the reason. */

const path = require("path");
const { loadConfig } = require("../src/config");
const { createHttp } = require("../src/http");
const { collect } = require("../src/collect");
const { validateSnapshot } = require("../src/schema");
const orca = require("../src/sources/orca");

const SERVICE = path.resolve(__dirname, "..");
const ESSENTIAL = [
  "market.fartUsd",
  "market.solUsd",
  "market.hlFartUsd",
  "market.hlFartMaxLeverage",
  "market.hlSolUsd",
  "market.fundingAprCurrent",
  "market.fundingApr7d",
  "market.ratioVolAnnual",
  "market.poolTvlUsd",
  "market.poolVolume24hUsd",
  "market.poolFeeTier",
  "market.poolFeePerDay",
  "market.trumpUsd",
  "market.usdcUsd",
  "market.hlTrumpUsd",
  "market.hlTrumpMaxLeverage",
  "market.trumpFundingAprCurrent",
  "market.trumpFundingApr7d",
  "market.uselessUsd",
  "market.uselessSolUsd",
  "market.hlUselessUsd",
  "market.hlUselessMaxLeverage",
  "market.uselessFundingAprCurrent",
  "market.uselessFundingApr7d"
];

function fail(lines) {
  lines.forEach((line) => console.error("FAIL " + line));
  process.exitCode = 1;
}

function pass(lines) {
  lines.forEach((line) => console.log("ok   " + line));
}

async function main() {
  const cfg = loadConfig(path.join(SERVICE, "config.json"));
  const http = createHttp(cfg.http);
  const started = Date.now();
  const snapshot = await collect(cfg, { http, now: () => Date.now() });
  const elapsed = Date.now() - started;

  const lines = [];
  const problems = [];

  const check = validateSnapshot(snapshot);
  if (!check.ok) problems.push("schema: " + check.errors.join("; "));

  if (snapshot.errors.length) {
    problems.push("source errors: " + snapshot.errors.map((e) => e.source + ": " + e.message).join(" | "));
  }

  ESSENTIAL.forEach((path) => {
    const field = snapshot.fields[path];
    if (!field) problems.push(path + " is missing");
    else if (field.status !== "live") problems.push(path + " is " + field.status + ", not live");
  });

  if (snapshot.venue && String(snapshot.venue.dex).toLowerCase() !== "orca") {
    problems.push("venue is " + snapshot.venue.dex + ", not Orca");
  }
  if (snapshot.warnings.some((w) => w.code === "venue-fallback")) {
    problems.push("pool lookup fell back to another venue");
  }

  const generated = Date.parse(snapshot.generatedAt);
  if (!Number.isFinite(generated) || Math.abs(Date.now() - generated) > 120000) {
    problems.push("snapshot timestamp is not fresh");
  }

  Object.keys(snapshot.fields).forEach((path) => {
    const f = snapshot.fields[path];
    lines.push(path + " = " + f.value + " [" + f.status + "] " + f.source);
  });

  // Cross-check the derived fee yield against the pool's own 24h number. This
  // is the check that catches a wrong fee-tier unit (for example 1600 parsed
  // as 1600% instead of 0.16%), which a live field alone cannot catch.
  const perDayField = snapshot.fields["market.poolFeePerDay"];
  if (perDayField) {
    lines.push("derived pool fee APR = " + (perDayField.value * 365 * 100).toFixed(2) + "% at today's volume/TVL");
  }
  if (snapshot.venue && snapshot.venue.poolAddress && perDayField) {
    try {
      const fee = await orca.fetchPoolFee(http, snapshot.venue.poolAddress, cfg.services.orca);
      if (fee.yieldOverTvl24h === null) {
        problems.push("fee cross-check: Orca response has no 24h yieldOverTvl");
      } else {
        const ours = perDayField.value;
        const theirs = fee.yieldOverTvl24h;
        const dev = Math.abs(ours - theirs) / theirs;
        const line = "fee cross-check: ours " + (ours * 100).toFixed(4) + "%/day vs Orca " +
          (theirs * 100).toFixed(4) + "%/day (" + (dev * 100).toFixed(1) + "% apart)";
        if (dev > 0.5) problems.push(line + " - more than 50% apart, check the fee tier unit");
        else pass([line]);
      }
    } catch (err) {
      problems.push("fee cross-check failed: " + err.message);
    }
  }

  // Cross-check each pool mark against the Hyperliquid mark for the same base
  // token. A stale DexScreener pair quote (USELESS/SOL at 0.09305 vs HL
  // 0.08306 on 2026-12-16, 12% apart) fails here instead of waiting for a
  // human to spot it in the PnL.
  const MARK_CROSS = [
    ["FARTCOIN", "market.fartUsd", "market.hlFartUsd"],
    ["TRUMP", "market.trumpUsd", "market.hlTrumpUsd"],
    ["USELESS", "market.uselessUsd", "market.hlUselessUsd"]
  ];
  MARK_CROSS.forEach(([label, poolPath, hlPath]) => {
    const pool = snapshot.fields[poolPath];
    const hl = snapshot.fields[hlPath];
    if (!pool || !hl || !(pool.value > 0) || !(hl.value > 0)) return;
    const dev = Math.abs(pool.value - hl.value) / hl.value;
    const line = "mark cross-check " + label + ": pool " + pool.value + " vs HL " + hl.value +
      " (" + (dev * 100).toFixed(2) + "% apart)";
    if (dev > 0.05) problems.push(line + " - more than 5% apart, check the pool price source");
    else pass([line]);
  });

  if (problems.length) {
    fail(problems);
    console.error("\ncollected in " + elapsed + " ms. " + lines.length + " field lines.");
    return;
  }

  pass([snapshot.fields["market.poolName"] ? "pool " + snapshot.fields["market.poolName"].value + " on " + snapshot.venue.dex : "pool found"]);
  pass(lines);
  console.log("\nlive eval passed in " + elapsed + " ms. " + lines.length + " live fields.");
  console.log("Human check: compare market.poolFeeTier above with the Orca pool page before trusting poolFeePerDay.");
}

main().catch((err) => {
  console.error("FAIL " + (err.stack || err.message));
  process.exitCode = 1;
});
