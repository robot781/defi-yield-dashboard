"use strict";

/* Deterministic scanner math. No network, no DOM.
   Every function either returns a finite number or throws. A missing input is
   represented by null at the caller, never by a made-up zero. */

const DAYS_PER_YEAR = 365;
const HOURS_PER_YEAR = 24 * 365;

function num(value, what) {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error((what || "value") + " is not a finite number: " + String(value));
  return n;
}

function nonNegative(value, what) {
  const n = num(value, what);
  if (n < 0) throw new Error((what || "value") + " must be non-negative: " + n);
  return n;
}

function positive(value, what) {
  const n = num(value, what);
  if (n <= 0) throw new Error((what || "value") + " must be positive: " + n);
  return n;
}

function annualizeFunding(hourlyRate) {
  return num(hourlyRate, "funding rate") * HOURS_PER_YEAR;
}

function logReturns(values) {
  const out = [];
  for (let i = 1; i < values.length; i++) {
    if (values[i - 1] > 0 && values[i] > 0) out.push(Math.log(values[i] / values[i - 1]));
  }
  return out;
}

function stdev(values) {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function annualizedVol(closes, periodsPerYear = DAYS_PER_YEAR) {
  if (!Array.isArray(closes) || closes.length < 3) throw new Error("annualizedVol: need at least 3 closes");
  const clean = closes.map((c, i) => positive(c, "close[" + i + "]"));
  return stdev(logReturns(clean)) * Math.sqrt(periodsPerYear);
}

/* Daily candles from Hyperliquid, oldest first. A short history yields null
   for the window it cannot cover, with the sample count kept for the UI. A
   token listed 10 days ago has no 30d change and no 30d realised vol; the
   drawdown is still reported from its available high and labelled with the
   actual history length. */
function computeTrend(candles, thresholds) {
  const t = thresholds || {};
  if (!Array.isArray(candles) || !candles.length) {
    return { flag: "unknown", samples: 0, historyDays: 0, reason: "no candle history" };
  }
  const rows = candles
    .map((c) => ({ t: num(c.t, "candle.t"), c: positive(c.c, "candle.c"), h: positive(c.h, "candle.h") }))
    .sort((a, b) => a.t - b.t);
  const closes = rows.map((r) => r.c);
  const last = closes[closes.length - 1];
  const high = Math.max.apply(null, rows.map((r) => r.h));
  const change7d = closes.length >= 8 ? last / closes[closes.length - 8] - 1 : null;
  const change30d = closes.length >= 31 ? last / closes[closes.length - 31] - 1 : null;
  const drawdown90d = high > 0 ? last / high - 1 : null;
  let vol30d = null;
  if (closes.length >= 31) {
    try {
      vol30d = annualizedVol(closes.slice(closes.length - 31));
    } catch (err) {
      vol30d = null;
    }
  }
  return {
    flag: classifyTrend(change7d, change30d, drawdown90d, t),
    samples: rows.length,
    historyDays: rows.length,
    lastClose: last,
    high,
    change7d,
    change30d,
    drawdown90d,
    vol30d
  };
}

/* "Dying" is the strategy's sweet spot: down over 30 days, at least 20% below
   the 90-day high, but not a 40%+ one-week crash. A crash is its own flag. */
function classifyTrend(change7d, change30d, drawdown90d, thresholds) {
  const t = thresholds || {};
  const dying30d = t.dying30d === undefined ? -0.10 : t.dying30d;
  const crash7d = t.crash7d === undefined ? -0.40 : t.crash7d;
  const dyingDrawdown = t.dyingDrawdown90d === undefined ? -0.20 : t.dyingDrawdown90d;
  const falling30d = t.falling30d === undefined ? -0.05 : t.falling30d;
  const up30d = t.up30d === undefined ? 0.10 : t.up30d;
  if (change7d === null || change30d === null || drawdown90d === null) return "unknown";
  if (change7d <= crash7d) return "crash";
  if (change30d <= dying30d && drawdown90d <= dyingDrawdown) return "dying";
  if (change30d <= falling30d) return "falling";
  if (change30d >= up30d) return "up";
  return "flat";
}

/* The key screen: 24h volume against the money locked in the pool. The peer
   brief calls it volume / in-range liquidity. Free APIs do not expose in-range
   liquidity in USD, so the collector passes pool TVL here and labels the basis.
   A value above the wash threshold is excluded by the collector. */
function scorePool(volume24hUsd, liquidityUsd) {
  const v = nonNegative(volume24hUsd, "volume24hUsd");
  const l = positive(liquidityUsd, "liquidityUsd");
  return v / l;
}

/* Pool-wide fee yield if every dollar of TVL earned the fee tier. This is an
   upper bound for a concentrated position, not our share, and the UI says so. */
function feeApr(volume24hUsd, feeTier, liquidityUsd) {
  const v = nonNegative(volume24hUsd, "volume24hUsd");
  const f = nonNegative(feeTier, "feeTier");
  const l = positive(liquidityUsd, "liquidityUsd");
  if (f > 0.2) throw new Error("feeTier above 20% is not credible: " + f);
  return (v * f / l) * DAYS_PER_YEAR;
}

function volToTvl(volume24hUsd, tvlUsd) {
  return scorePool(volume24hUsd, tvlUsd);
}

function isWashScore(score, maxVolumeToTvl) {
  return nonNegative(score, "score") > nonNegative(maxVolumeToTvl, "maxVolumeToTvl");
}

/* Hyperliquid maintenance margin is half the initial margin at the market's
   max leverage: 0.5 / maxLeverage. A 40x market uses 1.25%, a 10x market 5%,
   a 3x market 16.7%. */
function maintenanceMarginFor(maxLeverage) {
  const lev = positive(maxLeverage, "maxLeverage");
  const mm = 0.5 / lev;
  if (!(mm > 0 && mm < 1)) throw new Error("maintenance margin out of range: " + mm);
  return mm;
}

/* Exact isolated-margin short liquidation move, matching js/model.js:
   equity after a rise m is marginRatio - m, maintenance is mm * (1 + m),
   so liquidation is at (1 + marginRatio) / (1 + mm) - 1 with
   marginRatio = 1 / leverage. A 3x short on a 10x max-leverage market
   (5% MMR) liquidates at +26.98%, not +16.3%. */
function shortLiquidationDistance(leverage, maintenanceMargin) {
  const lev = positive(leverage, "leverage");
  const mm = nonNegative(maintenanceMargin, "maintenanceMargin");
  if (mm >= 1) throw new Error("maintenance margin must be below 100%");
  const distance = (1 + 1 / lev) / (1 + mm) - 1;
  if (distance <= 0) throw new Error("liquidation distance is not positive");
  return distance;
}

function sigmaDaily(volAnnual) {
  return nonNegative(volAnnual, "volAnnual") / Math.sqrt(DAYS_PER_YEAR);
}

/* How many daily standard deviations the liquidation wall sits away. */
function bufferSigmas(distance, dailySigma) {
  const d = positive(1 + distance, "1 + distance");
  const s = positive(dailySigma, "dailySigma");
  return Math.log(d) / s;
}

function moveAtSigmas(dailySigma, sigmas) {
  return Math.exp(num(dailySigma, "dailySigma") * num(sigmas, "sigmas")) - 1;
}

function fundingTone(apr) {
  if (apr === null || apr === undefined || !Number.isFinite(Number(apr))) return "unknown";
  const n = Number(apr);
  if (n <= -0.15) return "negative";
  if (n < 0) return "negative-mild";
  if (n > 0) return "positive";
  return "neutral";
}

function finiteOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

module.exports = {
  DAYS_PER_YEAR,
  HOURS_PER_YEAR,
  num,
  positive,
  nonNegative,
  annualizeFunding,
  logReturns,
  stdev,
  annualizedVol,
  computeTrend,
  classifyTrend,
  scorePool,
  feeApr,
  volToTvl,
  isWashScore,
  maintenanceMarginFor,
  shortLiquidationDistance,
  sigmaDaily,
  bufferSigmas,
  moveAtSigmas,
  fundingTone,
  finiteOrNull
};
