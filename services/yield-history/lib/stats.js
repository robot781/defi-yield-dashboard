"use strict";

/* Pure statistics for the fee-yield study. No network, no DOM, no dates in,
   numbers out. Every function ignores non-finite values and returns null or NaN
   on purpose rather than inventing a result. */

const HOURS_PER_YEAR = 24 * 365;
const DAYS_PER_YEAR = 365;

function clean(values) {
  return (values || []).filter((v) => Number.isFinite(v));
}

function mean(values) {
  const v = clean(values);
  if (!v.length) return NaN;
  return v.reduce((a, b) => a + b, 0) / v.length;
}

function quantile(values, p) {
  const v = clean(values).slice().sort((a, b) => a - b);
  if (!v.length) return NaN;
  const pos = (v.length - 1) * Math.max(0, Math.min(1, p));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return v[lo];
  return v[lo] + (v[hi] - v[lo]) * (pos - lo);
}

function median(values) {
  return quantile(values, 0.5);
}

function summary(values) {
  const v = clean(values);
  if (!v.length) {
    return { n: 0, mean: NaN, p10: NaN, p25: NaN, p50: NaN, p75: NaN, p90: NaN, min: NaN, max: NaN };
  }
  return {
    n: v.length,
    mean: mean(v),
    p10: quantile(v, 0.1),
    p25: quantile(v, 0.25),
    p50: quantile(v, 0.5),
    p75: quantile(v, 0.75),
    p90: quantile(v, 0.9),
    min: Math.min.apply(null, v),
    max: Math.max.apply(null, v)
  };
}

function shareAtLeast(values, threshold) {
  const v = clean(values);
  if (!v.length) return NaN;
  return v.filter((x) => x >= threshold).length / v.length;
}

/* Share of total mass carried by the top k values. Used for "a quarter of the
   days carry half the fees". */
function topShare(values, k) {
  const v = clean(values).slice().sort((a, b) => b - a);
  if (!v.length) return NaN;
  const total = v.reduce((a, b) => a + b, 0);
  if (total <= 0) return NaN;
  const top = v.slice(0, Math.max(0, Math.min(k, v.length))).reduce((a, b) => a + b, 0);
  return top / total;
}

function corr(a, b) {
  const n = Math.min(a.length, b.length);
  const x = [];
  const y = [];
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(a[i]) && Number.isFinite(b[i])) {
      x.push(a[i]);
      y.push(b[i]);
    }
  }
  if (x.length < 2) return NaN;
  const mx = mean(x);
  const my = mean(y);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < x.length; i++) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return NaN;
  return sxy / Math.sqrt(sxx * syy);
}

/* AR(1) on logs: log(x_t) = c + phi log(x_{t-1}). Half-life is the number of
   periods for a deviation from the mean to halve. phi outside (0, 1) means the
   fit has no usable half-life and we say so instead of returning a number. */
function logAr1(values) {
  const v = clean(values);
  const xs = [];
  const ys = [];
  for (let i = 1; i < v.length; i++) {
    if (v[i - 1] > 0 && v[i] > 0) {
      xs.push(Math.log(v[i - 1]));
      ys.push(Math.log(v[i]));
    }
  }
  if (xs.length < 3) return { phi: NaN, halfLife: null, n: xs.length };
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < xs.length; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) * (xs[i] - mx);
  }
  const phi = sxx === 0 ? NaN : sxy / sxx;
  const halfLife = Number.isFinite(phi) && phi > 0 && phi < 1 ? -Math.log(2) / Math.log(phi) : null;
  return { phi, halfLife, n: xs.length };
}

/* Median log volume above the trailing baseline, hour by hour. This removes the
   daily seasonality so a news burst stands out from the normal busy hour. */
function volumeResiduals(volumes, lookbackHours) {
  const lookback = lookbackHours === undefined ? 24 : lookbackHours;
  const v = clean(volumes);
  const logs = v.map((x) => (x > 0 ? Math.log(x) : NaN));
  const resid = [];
  for (let i = 0; i < logs.length; i++) {
    if (!Number.isFinite(logs[i])) {
      resid.push(NaN);
      continue;
    }
    const win = logs.slice(Math.max(0, i - lookback + 1), i + 1).filter(Number.isFinite).slice().sort((a, b) => a - b);
    if (!win.length) {
      resid.push(NaN);
      continue;
    }
    resid.push(logs[i] - win[Math.floor(win.length / 2)]);
  }
  return resid;
}

/* Event study on hourly volume. A spike is an hour whose volume is e^threshold
   times its trailing median (threshold 1 means about 2.7x). For each horizon we
   take the median ratio residual[t+h]/residual[t]. The half-life is where that
   median ratio crosses 0.5, interpolated linearly. */
function spikeStudy(volumes, opts) {
  opts = opts || {};
  const lookback = opts.lookbackHours === undefined ? 24 : opts.lookbackHours;
  const threshold = opts.threshold === undefined ? 1 : opts.threshold;
  const horizons = opts.horizons || [1, 2, 3, 4, 6, 8, 12, 24];
  const resid = volumeResiduals(volumes, lookback);
  const warm = lookback + 1;
  const events = [];
  for (let i = warm; i < resid.length; i++) {
    if (Number.isFinite(resid[i]) && resid[i] >= threshold) events.push(i);
  }
  const ratios = {};
  for (const h of horizons) {
    const vals = [];
    for (const i of events) {
      if (i + h >= resid.length) continue;
      const base = resid[i];
      const later = resid[i + h];
      if (base > 0 && Number.isFinite(later)) vals.push(later / base);
    }
    ratios[h] = median(vals);
  }
  let halfLife = null;
  let prevH = 0;
  let prevR = 1;
  for (const h of horizons) {
    const r = ratios[h];
    if (!Number.isFinite(r)) continue;
    if (r <= 0.5) {
      halfLife = prevH + (h - prevH) * ((prevR - 0.5) / (prevR - r));
      break;
    }
    prevH = h;
    prevR = r;
  }
  return { events: events.length, ratios, halfLifeHours: halfLife, threshold, lookbackHours: lookback };
}

/* Group hourly rows into UTC days and take the maximum. */
function dailyMax(rows, valueOf) {
  const byDay = new Map();
  for (const r of rows || []) {
    const key = new Date(r.t).toISOString().slice(0, 10);
    const v = valueOf(r);
    if (!Number.isFinite(v)) continue;
    if (!byDay.has(key) || v > byDay.get(key)) byDay.set(key, v);
  }
  return byDay;
}

module.exports = {
  HOURS_PER_YEAR,
  DAYS_PER_YEAR,
  clean,
  mean,
  median,
  quantile,
  summary,
  shareAtLeast,
  topShare,
  corr,
  logAr1,
  volumeResiduals,
  spikeStudy,
  dailyMax
};
