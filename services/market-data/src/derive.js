"use strict";

/* Deterministic transforms from raw API values to dashboard inputs.
   No network, no DOM. Every function either returns a finite number or throws. */

const HOURS_PER_YEAR = 24 * 365;

function num(value, what) {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error((what || "value") + " is not a finite number: " + String(value));
  return n;
}

function positive(value, what) {
  const n = num(value, what);
  if (n <= 0) throw new Error((what || "value") + " must be positive: " + n);
  return n;
}

function nonNegative(value, what) {
  const n = num(value, what);
  if (n < 0) throw new Error((what || "value") + " must be non-negative: " + n);
  return n;
}

function annualizeFunding(hourlyRate) {
  return num(hourlyRate, "funding rate") * HOURS_PER_YEAR;
}

function meanFundingApr(history) {
  if (!Array.isArray(history) || !history.length) throw new Error("fundingHistory: empty array");
  const rates = history.map((row) => num(row && row.fundingRate, "fundingRate"));
  if (!rates.length) throw new Error("fundingHistory: no rates");
  const mean = rates.reduce((a, b) => a + b, 0) / rates.length;
  return annualizeFunding(mean);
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

function annualizedVol(closes, periodsPerYear = HOURS_PER_YEAR) {
  if (!Array.isArray(closes) || closes.length < 3) throw new Error("annualizedVol: need at least 3 closes");
  const clean = closes.map((c, i) => positive(c, "close[" + i + "]"));
  return stdev(logReturns(clean)) * Math.sqrt(periodsPerYear);
}

function ratioCloses(fartCandles, solCandles) {
  if (!Array.isArray(fartCandles) || !Array.isArray(solCandles)) throw new Error("ratioCloses: candle arrays required");
  const solByTime = new Map();
  solCandles.forEach((c) => {
    const t = Number(c && c.t);
    const close = Number(c && c.c);
    if (Number.isFinite(t) && Number.isFinite(close) && close > 0) solByTime.set(t, close);
  });
  const rows = [];
  fartCandles.forEach((c) => {
    const t = Number(c && c.t);
    const close = Number(c && c.c);
    const sol = solByTime.get(t);
    if (Number.isFinite(t) && Number.isFinite(close) && close > 0 && Number.isFinite(sol) && sol > 0) {
      rows.push([t, close / sol]);
    }
  });
  rows.sort((a, b) => a[0] - b[0]);
  return rows.map((r) => r[1]);
}

function ratioVolAnnual(fartCandles, solCandles) {
  return annualizedVol(ratioCloses(fartCandles, solCandles));
}

/* Pool-wide daily fee yield. Our own concentrated share is a different
   number and needs the position NFT; see the README. */
function poolFeePerDay(volume24hUsd, feeRate, tvlUsd) {
  const volume = nonNegative(volume24hUsd, "volume24hUsd");
  const fee = nonNegative(feeRate, "feeRate");
  const tvl = positive(tvlUsd, "tvlUsd");
  if (fee > 0.2) throw new Error("feeRate above 20% is not credible: " + fee);
  return (volume * fee) / tvl;
}

module.exports = {
  HOURS_PER_YEAR,
  num,
  positive,
  nonNegative,
  annualizeFunding,
  meanFundingApr,
  logReturns,
  stdev,
  annualizedVol,
  ratioCloses,
  ratioVolAnnual,
  poolFeePerDay
};
