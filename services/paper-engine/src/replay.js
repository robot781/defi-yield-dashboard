"use strict";

/* Hourly replay of Jakub's POOL data through the same engine the live loop
   uses. The parity test runs this next to POOL/backtest_strategy.py.

   Data is read-only: POOL/data/FARTCOINUSDT.1h.jsonl and SOLUSDT.1h.jsonl,
   one Binance kline per line: [openTime, open, high, low, close, volume]. */

const fs = require("fs");
const path = require("path");
const E = require("./engine");

const ROOT = path.resolve(__dirname, "../../..");

function loadCandles(file) {
  const out = new Map();
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    const t = Number(r[0]);
    out.set(t, {
      t,
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
      volume: r[5] === undefined ? null : Number(r[5])
    });
  }
  return out;
}

function aligned(fart, sol) {
  return Array.from(fart.keys()).filter((t) => sol.has(t)).sort((a, b) => a - b);
}

function sampleAt(fart, sol, t) {
  const f = fart.get(t);
  const s = sol.get(t);
  return {
    ts: t,
    fartUsd: f.close,
    solUsd: s.close,
    hlFartUsd: f.close,
    fartHigh: f.high,
    poolFartUsd: f.close,
    poolSolUsd: s.close
  };
}

function defaultParams(overrides) {
  return Object.assign({
    capitalUsd: 15000,
    poolUsd: 10000,
    leverage: 3,
    mm: 1 / 3 / 2,
    below: 0.02,
    above: 0.08,
    recentreHours: 3,
    swapCost: 0.003,
    taker: 0.00045,
    compound: false,
    fundingApr: 0,
    tickMinutes: 60,
    // POOL/backtest_strategy.py models an isolated margin bucket and keeps the
    // reserve idle, unlike the live cross-margin book. Opt out for parity.
    reserveAsMargin: false
  }, overrides || {});
}

function dataDir(override) {
  if (override) return path.resolve(override);
  if (process.env.POOL_DATA_DIR) return path.resolve(process.env.POOL_DATA_DIR);
  return path.resolve(ROOT, "../POOL/data");
}

function runReplay(opts) {
  opts = opts || {};
  const dir = dataDir(opts.dataDir);
  const fart = loadCandles(path.join(dir, "FARTCOINUSDT.1h.jsonl"));
  const sol = loadCandles(path.join(dir, "SOLUSDT.1h.jsonl"));
  const hours = aligned(fart, sol);
  if (hours.length < 2) throw new Error("replay: not enough aligned hours in " + dir);
  const start = opts.start === undefined ? 0 : opts.start;
  const count = opts.count === undefined ? hours.length - start : opts.count;
  const slice = hours.slice(start, start + count);
  if (slice.length < 2) throw new Error("replay: slice is too short");
  const params = defaultParams(opts.params);
  const first = sampleAt(fart, sol, slice[0]);
  const opened = E.openPositionState(params, first, { strategyId: opts.strategyId });
  const state = opened.state;
  const feeApr = opts.feeApr === undefined ? 0 : opts.feeApr;
  for (let i = 1; i < slice.length; i++) {
    const sample = sampleAt(fart, sol, slice[i]);
    E.tick(state, sample, { mode: "backtest", feeApr, fundingApr: params.fundingApr, tickMinutes: 60, force: true });
  }
  const last = sampleAt(fart, sol, slice[slice.length - 1]);
  const metrics = E.metrics(state, last);
  return {
    dataDir: dir,
    start: slice[0],
    end: slice[slice.length - 1],
    hours: slice.length,
    params,
    feeApr,
    state,
    metrics
  };
}

module.exports = { ROOT, loadCandles, aligned, sampleAt, defaultParams, dataDir, runReplay };
