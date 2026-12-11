/* Regenerate the paper state files from one source object.
   data/paper-position.json is the canonical state.
   js/paper-state.js is the same object wrapped for file:// pages, because a
   browser cannot fetch a local JSON file without a server.
   Run: node tools/build-paper-state.js */
"use strict";

const fs = require("fs");
const path = require("path");
const M = require("../js/model.js");

const root = path.resolve(__dirname, "..");
const entryRatio = 0.0021264;
const entrySolUsd = 63.4;
const entryFartUsd = entryRatio * entrySolUsd;
const rangeLow = entryRatio * 0.98;
const rangeHigh = entryRatio * 1.08;
const capitalUsd = 15000;
const poolUsd = 10000;
const shortNotionalUsd = 10000;
const marginUsd = 3333.33;
const fartUsd = 0.132;
const solUsd = 62.857;
const ratio = fartUsd / solUsd;
const feesEarnedUsd = 412.6;
const fundingReceivedUsd = 186.3;
const recentreCostUsd = 148.8;

const pos = M.makePosition({ poolUsd, entryRatio, entryFartUsd, entrySolUsd, rangeLow, rangeHigh });
const poolNow = M.poolValueUsd(pos, ratio, solUsd);
const shortPnl = -shortNotionalUsd * (fartUsd / entryFartUsd - 1);
const equityNow = capitalUsd + (poolNow - poolUsd) + shortPnl + feesEarnedUsd + fundingReceivedUsd - recentreCostUsd;

function round(n, digits) {
  const f = Math.pow(10, digits);
  return Math.round(n * f) / f;
}

function history() {
  const days = 61;
  const start = Date.UTC(2026, 9, 12); // 2026-10-12
  const out = [];
  for (let i = 0; i < days; i++) {
    const t = i / (days - 1);
    const date = new Date(start + i * 86400000).toISOString().slice(0, 10);
    const trend = capitalUsd + (equityNow - capitalUsd) * t;
    const wave = 120 * Math.sin(t * Math.PI * 3.3) * Math.sin(t * Math.PI) + 48 * Math.sin(t * Math.PI * 8.1);
    const equity = i === days - 1 ? equityNow : trend + wave;
    out.push({ date, equityUsd: round(equity, 2) });
  }
  return out;
}

const state = {
  schemaVersion: 1,
  asOf: "2026-12-11 14:20 UTC",
  openedAt: "2026-10-12 09:00 UTC",
  label: "PAPER",
  priceSource: "MOCK",
  strategy: {
    id: "fart-sol-hedged-lp",
    name: "FART/SOL hedged LP",
    venue: "Orca Whirlpool + Hyperliquid FART short",
    structure: "Semi delta-neutral: full pool value short, re-hedged when the FART leg moves"
  },
  config: {
    capitalUsd,
    poolUsd,
    shortNotionalUsd,
    marginUsd,
    reserveUsd: round(capitalUsd - poolUsd - marginUsd, 2),
    entryRatio,
    entryFartUsd: round(entryFartUsd, 8),
    entrySolUsd,
    rangeLow: round(rangeLow, 9),
    rangeHigh: round(rangeHigh, 9),
    mm: 0.05,
    feePerDayBase: 0.01,
    ilPerDayBase: 0.007454,
    baseRangeLow: round(rangeLow, 9),
    baseRangeHigh: round(rangeHigh, 9),
    baseInRangePct: 0.65,
    fundingApr: 0.11,
    slippagePerYearPct: 0.0477,
    otherUsd: 300,
    recentreCostUsd: 24.8,
    avgHoursOutPerEvent: 58,
    hedgeRebalancePct: 0.10,
    hedgeRebalancesPerYear: 12,
    hedgeCostBps: 10,
    hedgeFixedCostUsd: 2,
    targetMarginRatio: 0.4,
    rule: "out",
    outOfRangePct: 0,
    confirmHours: 6,
    priceTriggerPct: 0.05,
    hoursOut: 0,
    autoDelever: false,
    autoDeleveredFromNotional: null,
    autoDeleveredFromCoverage: null,
    observedMaxHourMove: 0.225
  },
  marks: {
    fartUsd,
    solUsd,
    ratio: round(ratio, 10),
    source: "MOCK",
    asOf: "2026-12-11 14:20 UTC"
  },
  accruals: {
    feesEarnedUsd,
    fundingReceivedUsd,
    recentreCostUsd,
    recentres: 6
  },
  history: history(),
  recentres: [
    { date: "2026-12-03", ratio: 0.002060, costUsd: 24.8, reason: "Below range 6h" },
    { date: "2026-11-30", ratio: 0.002158, costUsd: 31.2, reason: "Above range 6h" },
    { date: "2026-11-21", ratio: 0.002212, costUsd: 22.1, reason: "Above range 6h" },
    { date: "2026-11-09", ratio: 0.002348, costUsd: 23.6, reason: "Above range 6h" },
    { date: "2026-10-28", ratio: 0.002119, costUsd: 25.2, reason: "Below range 6h" },
    { date: "2026-10-15", ratio: 0.002301, costUsd: 21.9, reason: "Above range 6h" }
  ]
};

const json = JSON.stringify(state, null, 2) + "\n";
fs.mkdirSync(path.join(root, "data"), { recursive: true });
fs.writeFileSync(path.join(root, "data", "paper-position.json"), json);
fs.writeFileSync(path.join(root, "js", "paper-state.js"), "window.YDPaperState = " + json.trim() + ";\n");

console.log("paper state written");
console.log("equity now: " + round(equityNow, 2));
console.log("history points: " + state.history.length);
