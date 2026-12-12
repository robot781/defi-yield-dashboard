"use strict";

/* Join the two public sources into yield series.
   GeckoTerminal: hourly and daily OHLCV (volume and price).
   DefiLlama: daily TVL and reported APY for the same pool.
   The fee yield is volume * feeRate / TVL, or the reported APY when present.
   No network, no DOM. */

const HOURS_PER_YEAR = 24 * 365;

function utcDay(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function ohlcvRows(rows) {
  return (rows || [])
    .map((r) => ({
      t: Number(r[0]) * 1000,
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
      volumeUsd: Number(r[5])
    }))
    .filter((r) => Number.isFinite(r.t) && Number.isFinite(r.volumeUsd));
}

function llamaPoints(rows) {
  return (rows || [])
    .map((r) => ({
      t: Date.parse(r.timestamp),
      day: String(r.timestamp || "").slice(0, 10),
      tvlUsd: Number(r.tvlUsd),
      apyBase: Number(r.apyBase)
    }))
    .filter((r) => Number.isFinite(r.t) && Number.isFinite(r.tvlUsd) && r.tvlUsd > 0)
    .sort((a, b) => a.t - b.t);
}

/* Linear TVL between the two DefiLlama daily points that enclose t. Outside the
   range, return null rather than extrapolating. */
function tvlAt(points, t) {
  if (!points || points.length < 2) return null;
  if (t < points[0].t || t > points[points.length - 1].t) return null;
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  if (b.t === a.t) return a.tvlUsd;
  return a.tvlUsd + (b.tvlUsd - a.tvlUsd) * (t - a.t) / (b.t - a.t);
}

/* Daily rows for complete UTC days only. `endBefore` is the current UTC date:
   the day still in progress never enters the study. */
function dailySeries(gtDaily, llama, feeRate, opts) {
  opts = opts || {};
  const endBefore = opts.endBefore || "9999-12-31";
  const byDay = new Map();
  for (const r of ohlcvRows(gtDaily)) {
    const d = utcDay(r.t);
    byDay.set(d, r);
  }
  const out = [];
  for (const p of llamaPoints(llama)) {
    if (p.day >= endBefore) continue;
    const g = byDay.get(p.day);
    if (!g || !(g.volumeUsd >= 0)) continue;
    if (!Number.isFinite(p.apyBase)) continue;
    out.push({
      d: p.day,
      volumeUsd: g.volumeUsd,
      tvlUsd: p.tvlUsd,
      price: g.close,
      feeYieldBase: (g.volumeUsd * feeRate) / p.tvlUsd,
      apyBase: p.apyBase
    });
  }
  out.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  return out;
}

/* Hourly rows with TVL linearly interpolated from the daily DefiLlama points.
   This is a proxy: the hourly volume is real, the hourly TVL is not. */
function hourlySeries(gtHourly, llama, feeRate, opts) {
  opts = opts || {};
  const clampStart = opts.startMs === undefined ? -Infinity : opts.startMs;
  const points = llamaPoints(llama);
  const out = [];
  for (const g of ohlcvRows(gtHourly)) {
    if (g.t < clampStart) continue;
    const tvl = tvlAt(points, g.t);
    if (tvl === null || tvl <= 0) continue;
    const feeYield = (g.volumeUsd * feeRate) / tvl;
    out.push({
      t: g.t,
      d: utcDay(g.t),
      volumeUsd: g.volumeUsd,
      tvlUsd: tvl,
      feeYield,
      aprEq: feeYield * HOURS_PER_YEAR
    });
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

/* Mean log change of one field h steps after the rows selected by pred.
   Returns null when there is nothing to measure. */
function forwardLogChange(rows, pred, field, h) {
  const vals = [];
  for (let i = 0; i + h < rows.length; i++) {
    if (!pred(rows[i])) continue;
    const a = rows[i][field];
    const b = rows[i + h][field];
    if (a > 0 && b > 0) vals.push(Math.log(b / a));
  }
  if (!vals.length) return null;
  return vals.reduce((x, y) => x + y, 0) / vals.length;
}

/* Median ratio of one field h steps after the selected rows. */
function forwardMedianRatio(rows, pred, field, h) {
  const vals = [];
  for (let i = 0; i + h < rows.length; i++) {
    if (!pred(rows[i])) continue;
    const a = rows[i][field];
    const b = rows[i + h][field];
    if (a > 0 && b > 0) vals.push(b / a);
  }
  if (!vals.length) return null;
  vals.sort((x, y) => x - y);
  const pos = (vals.length - 1) / 2;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return vals[lo] + (vals[hi] - vals[lo]) * (pos - lo);
}

module.exports = {
  HOURS_PER_YEAR,
  utcDay,
  ohlcvRows,
  llamaPoints,
  tvlAt,
  dailySeries,
  hourlySeries,
  forwardLogChange,
  forwardMedianRatio
};
