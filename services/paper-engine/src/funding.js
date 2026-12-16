"use strict";

/* Real Hyperliquid funding for the perp short legs.

   Every hourly settlement from Hyperliquid's public info API
   (POST {type:"fundingHistory", coin, startTime}) is applied to the short
   leg open at that hour:

     funding_received_usd = short_qty (base units) x HL mark at that hour x rate

   Hyperliquid's funding rate is positive when longs pay shorts, so a short
   RECEIVES a positive rate and PAYS a negative one. The mark at each settled
   hour is the open of that hour's 1h Hyperliquid candle (candleSnapshot); the
   live rate shown alongside comes from metaAndAssetCtxs and predictedFundings
   (HlPerp), but only settled hourly history is ever accrued.

   No key, no wallet. Fetched history and candles are cached (default
   data/hyperliquid-funding-cache.json) and each state stores its
   appliedThroughTs cursor, so a restart fetches only the hours it has not
   applied yet. Requests are paced and retried on 429/5xx. When a coin has no
   Hyperliquid perp, funding stays 0 and the state records reason "no HL perp".
   When a source fails, nothing is invented: the cursor does not move and the
   next tick retries. */

const fs = require("fs");
const path = require("path");

const CACHE_SCHEMA = "yd.hl-funding-cache/1";
const HISTORY_SOURCE = "Hyperliquid fundingHistory";
const MARK_SOURCE = "Hyperliquid candleSnapshot";
const LIVE_SOURCE = "Hyperliquid metaAndAssetCtxs";
const PREDICTED_SOURCE = "Hyperliquid predictedFundings";
const HOUR_MS = 60 * 60 * 1000;
const DEFAULT_INFO_URL = "https://api.hyperliquid.xyz/info";

function isFiniteNumber(v) {
  return typeof v === "number" && Number.isFinite(v);
}

function iso(ts) {
  return new Date(ts).toISOString();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function floorHour(ts) {
  return Math.floor(ts / HOUR_MS) * HOUR_MS;
}

function round(n, digits) {
  if (!isFiniteNumber(n)) return n;
  const f = Math.pow(10, digits === undefined ? 6 : digits);
  return Math.round(n * f) / f;
}

/* Positive rate = longs pay shorts, so the short leg receives it. */
function shortFundingUsd(qtyFart, markUsd, hourlyRate) {
  if (!isFiniteNumber(qtyFart) || !isFiniteNumber(markUsd) || !isFiniteNumber(hourlyRate)) {
    throw new Error("funding: qty, mark and rate must be finite numbers");
  }
  return qtyFart * markUsd * hourlyRate;
}

/* ---- parsers (pure, fixture-tested) ---- */

function parseFundingHistory(payload, coin) {
  if (!Array.isArray(payload)) throw new Error("fundingHistory: expected an array for " + (coin || "coin"));
  const out = [];
  for (let i = 0; i < payload.length; i++) {
    const row = payload[i];
    const t = Number(row && row.time);
    const r = Number(row && row.fundingRate);
    if (!isFiniteNumber(t) || t <= 0) throw new Error("fundingHistory[" + i + "].time is not epoch ms");
    if (!isFiniteNumber(r)) throw new Error("fundingHistory[" + i + "].fundingRate is not a number");
    out.push({ t, r });
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}

function parseMetaAndAssetCtxs(payload) {
  if (!Array.isArray(payload) || payload.length < 2) {
    throw new Error("metaAndAssetCtxs: expected [meta, assetCtxs]");
  }
  const meta = payload[0];
  const ctxs = payload[1];
  if (!meta || !Array.isArray(meta.universe) || !Array.isArray(ctxs)) {
    throw new Error("metaAndAssetCtxs: missing universe or assetCtxs");
  }
  const out = {};
  meta.universe.forEach((asset, index) => {
    const ctx = ctxs[index];
    if (!asset || !ctx || !asset.name) return;
    const funding = Number(ctx.funding);
    if (!isFiniteNumber(funding)) return;
    out[asset.name] = {
      coin: asset.name,
      fundingHourly: funding,
      markPx: Number.isFinite(Number(ctx.markPx)) && Number(ctx.markPx) > 0 ? Number(ctx.markPx) : null,
      oraclePx: Number.isFinite(Number(ctx.oraclePx)) && Number(ctx.oraclePx) > 0 ? Number(ctx.oraclePx) : null,
      maxLeverage: asset.maxLeverage === undefined || asset.maxLeverage === null ? null : Number(asset.maxLeverage)
    };
  });
  return out;
}

/* predictedFundings is [[coin, [["HlPerp", {fundingRate, nextFundingTime, ...}], ...]], ...].
   Returns coin -> predicted HlPerp hourly funding rate. */
function parsePredictedFundings(payload) {
  if (!Array.isArray(payload)) throw new Error("predictedFundings: expected an array");
  const out = {};
  payload.forEach((row) => {
    if (!Array.isArray(row) || !row[0] || !Array.isArray(row[1])) return;
    const coin = String(row[0]);
    const hl = row[1].find((v) => Array.isArray(v) && v[0] === "HlPerp");
    if (!hl || !hl[1]) return;
    const rate = Number(hl[1].fundingRate);
    if (!isFiniteNumber(rate)) return;
    out[coin] = {
      fundingHourly: rate,
      nextFundingTime: Number.isFinite(Number(hl[1].nextFundingTime)) ? Number(hl[1].nextFundingTime) : null,
      fundingIntervalHours: Number.isFinite(Number(hl[1].fundingIntervalHours)) ? Number(hl[1].fundingIntervalHours) : null
    };
  });
  return out;
}

function parseCandles(payload, coin) {
  if (!Array.isArray(payload)) throw new Error("candleSnapshot: expected an array for " + (coin || "coin"));
  const out = [];
  payload.forEach((c, i) => {
    const t = Number(c && c.t);
    const o = Number(c && c.o);
    const cl = Number(c && c.c);
    if (!isFiniteNumber(t) || t <= 0) return;
    if (!(isFiniteNumber(o) && o > 0) && !(isFiniteNumber(cl) && cl > 0)) return;
    out.push({ t: floorHour(t), o: isFiniteNumber(o) && o > 0 ? o : cl, c: isFiniteNumber(cl) && cl > 0 ? cl : o });
  });
  out.sort((a, b) => a.t - b.t);
  return out;
}

/* ---- marks ---- */

function candlesToMap(candles) {
  const map = new Map();
  (candles || []).forEach((c) => {
    if (c && isFiniteNumber(c.t) && isFiniteNumber(c.o) && c.o > 0) map.set(c.t, c);
  });
  return map;
}

/* Mark at a settled hour. Prefer the exact hour's candle open (the price at
   settlement), then the closest earlier close, then the closest later open.
   Fallback is only used when no candle at all covers the range. */
function markAtHour(candlesMap, hourTs, fallback) {
  const exact = candlesMap.get(hourTs);
  if (exact) return { mark: exact.o, source: "candle-open", exact: true };
  let before = null;
  let after = null;
  candlesMap.forEach((c, t) => {
    if (t < hourTs && (!before || t > before.t)) before = c;
    if (t > hourTs && (!after || t < after.t)) after = c;
  });
  if (before) return { mark: before.c, source: "prior-candle-close", exact: false };
  if (after) return { mark: after.o, source: "next-candle-open", exact: false };
  return { mark: fallback, source: "leg-fallback-mark", exact: false };
}

/* ---- legs ---- */

function parseTs(v, fallback) {
  const n = Date.parse(v);
  return Number.isFinite(n) ? n : fallback;
}

/* The short's size is constant between opens/re-centres. Current leg uses the
   exact state position.qtyFart. Historical legs store shortQtyAfter on new
   re-centres; legacy re-centre rows derive it from shortNotionalAfter divided
   by the HL mark at the re-centre hour (the same quantity the engine sized).
   Leg 0 derives from shortNotionalBefore and the mark at the initial open. */
function resolveLegs(state, candlesMap) {
  const recentres = Array.isArray(state.recentres) ? state.recentres : [];
  const initialOpen = parseTs(state.openedAt, state.lastTick && state.lastTick.ts);
  const stored = state.funding && Array.isArray(state.funding.legs) ? state.funding.legs : [];
  const storedByOpen = {};
  stored.forEach((l) => {
    if (l && isFiniteNumber(l.openedAt) && isFiniteNumber(l.qtyFart) && l.qtyFart > 0) storedByOpen[l.openedAt] = l.qtyFart;
  });
  const openTimes = [initialOpen];
  recentres.forEach((r) => {
    const ts = isFiniteNumber(r.ts) ? r.ts : parseTs(r.at, null);
    if (isFiniteNumber(ts) && ts > openTimes[openTimes.length - 1]) openTimes.push(ts);
  });
  const currentOpen = state.position && isFiniteNumber(parseTs(state.position.openedAt, NaN))
    ? parseTs(state.position.openedAt, NaN)
    : openTimes[openTimes.length - 1];
  // If the position is open at a time not yet in recentres, include it.
  if (isFiniteNumber(currentOpen) && currentOpen > openTimes[openTimes.length - 1]) openTimes.push(currentOpen);
  const fallbackMark = (state.lastTick && state.lastTick.hlFartUsd) ||
    (state.position && (state.position.shortEntryFartUsd || state.position.entryFartUsd)) || null;
  const legs = [];
  for (let i = 0; i < openTimes.length; i++) {
    const openedAt = openTimes[i];
    let qtyFart = storedByOpen[openedAt];
    if (!qtyFart) {
      if (i === 0) {
        if (!recentres.length) {
          qtyFart = state.position.qtyFart;
        } else {
          const mark = markAtHour(candlesMap, floorHour(openedAt), fallbackMark).mark;
          qtyFart = mark > 0 ? recentres[0].shortNotionalBefore / mark : state.position.qtyFart;
        }
      } else {
        const opening = recentres[i - 1];
        if (opening && isFiniteNumber(opening.shortQtyAfter) && opening.shortQtyAfter > 0) {
          qtyFart = opening.shortQtyAfter;
        } else if (opening && isFiniteNumber(opening.shortNotionalAfter)) {
          const mark = markAtHour(candlesMap, floorHour(openedAt), fallbackMark).mark;
          qtyFart = mark > 0 ? opening.shortNotionalAfter / mark : state.position.qtyFart;
        } else {
          qtyFart = state.position.qtyFart;
        }
      }
    }
    legs.push({ openedAt, qtyFart, fallbackMark });
  }
  // The open position always uses its exact stored quantity.
  if (legs.length) {
    const last = legs[legs.length - 1];
    if (isFiniteNumber(currentOpen) && last.openedAt === currentOpen && state.position && isFiniteNumber(state.position.qtyFart)) {
      last.qtyFart = state.position.qtyFart;
    }
  }
  return legs;
}

function legAt(legs, t) {
  let hit = null;
  for (let i = 0; i < legs.length; i++) {
    if (legs[i].openedAt < t) hit = legs[i];
  }
  return hit;
}

/* ---- pure accrual ---- */

/* Apply every hourly settlement in `history` newer than the state's cursor and
   not in the future. Mutates state (accruals, position.marginUsd, funding).
   Returns { hours, amountUsd, throughTs, legs }. */
function accrueHistory(state, opts) {
  const history = opts.history || [];
  const candlesMap = opts.candles instanceof Map ? opts.candles : candlesToMap(opts.candles);
  const nowTs = opts.nowTs;
  const coin = opts.coin || null;
  if (!isFiniteNumber(nowTs)) throw new Error("funding: nowTs required");
  state.accruals = state.accruals || {};
  if (!isFiniteNumber(state.accruals.fundingReceivedUsd)) state.accruals.fundingReceivedUsd = 0;
  const prev = state.funding && typeof state.funding === "object" ? state.funding : {};
  state.funding = prev;
  const legs = resolveLegs(state, candlesMap);
  prev.legs = legs.map((l) => ({ openedAt: l.openedAt, qtyFart: l.qtyFart }));
  let cursor = isFiniteNumber(prev.appliedThroughTs) ? prev.appliedThroughTs : null;
  let hours = 0;
  let amountUsd = 0;
  let throughTs = cursor;
  const sorted = history.slice().sort((a, b) => a.t - b.t);
  for (let i = 0; i < sorted.length; i++) {
    const row = sorted[i];
    if (cursor !== null && row.t <= cursor) continue;
    if (row.t > nowTs) continue;
    const leg = legAt(legs, row.t);
    if (leg) {
      const markInfo = markAtHour(candlesMap, floorHour(row.t), leg.fallbackMark);
      if (!(isFiniteNumber(markInfo.mark) && markInfo.mark > 0)) {
        throw new Error("funding: no HL mark for " + coin + " at " + iso(row.t));
      }
      const usd = shortFundingUsd(leg.qtyFart, markInfo.mark, row.r);
      state.accruals.fundingReceivedUsd += usd;
      if (state.position && isFiniteNumber(state.position.marginUsd)) {
        state.position.marginUsd += usd;
      }
      amountUsd += usd;
      hours += 1;
    }
    cursor = row.t;
    throughTs = row.t;
  }
  if (cursor !== null) prev.appliedThroughTs = cursor;
  prev.hours = (isFiniteNumber(prev.hours) ? prev.hours : 0) + hours;
  prev.totalUsd = state.accruals.fundingReceivedUsd;
  prev.coin = coin || prev.coin || null;
  return { hours, amountUsd, throughTs, legs };
}

/* ---- HTTP ---- */

function fundingDefaults(cfg) {
  const f = (cfg && cfg.funding) || {};
  return {
    enabled: f.enabled !== false,
    infoUrl: f.infoUrl || DEFAULT_INFO_URL,
    cacheFile: f.cacheFile || "data/hyperliquid-funding-cache.json",
    maxChunk: Number.isFinite(f.maxChunk) && f.maxChunk > 0 ? f.maxChunk : 500,
    pacingMs: Number.isFinite(f.pacingMs) && f.pacingMs >= 0 ? f.pacingMs : 150,
    timeoutMs: Number.isFinite(f.timeoutMs) && f.timeoutMs > 0 ? f.timeoutMs : 15000,
    retries: Number.isFinite(f.retries) && f.retries >= 0 ? f.retries : 2,
    liveTtlMs: Number.isFinite(f.liveTtlMs) && f.liveTtlMs >= 0 ? f.liveTtlMs : 5 * 60 * 1000,
    historyTtlMs: Number.isFinite(f.historyTtlMs) && f.historyTtlMs >= 0 ? f.historyTtlMs : 4 * 60 * 1000,
    maxPages: Number.isFinite(f.maxPages) && f.maxPages > 0 ? f.maxPages : 20
  };
}

function createClient(fc) {
  let lastAt = 0;
  return async function post(body) {
    const wait = lastAt + fc.pacingMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastAt = Date.now();
    let lastError = null;
    for (let attempt = 0; attempt <= fc.retries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), fc.timeoutMs);
      try {
        const res = await fetch(fc.infoUrl, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json", "user-agent": "yield-desk-paper-engine/0.1" },
          body: JSON.stringify(body),
          signal: controller.signal
        });
        const text = await res.text();
        if (res.status === 429 || res.status >= 500) {
          const err = new Error("HTTP " + res.status + " from " + fc.infoUrl + " (" + body.type + ")");
          err.retryable = true;
          err.retryAfterMs = Number(res.headers.get("retry-after")) > 0 ? Number(res.headers.get("retry-after")) * 1000 : 0;
          throw err;
        }
        if (!res.ok) throw new Error("HTTP " + res.status + " from " + fc.infoUrl + " (" + body.type + ")");
        return JSON.parse(text);
      } catch (err) {
        lastError = err.name === "AbortError" ? new Error("timeout after " + fc.timeoutMs + "ms (" + body.type + ")") : err;
        const retryable = lastError.retryable !== false && (lastError.retryable === true || err.name === "AbortError" || !/^HTTP 4\d\d/.test(lastError.message));
        if (attempt < fc.retries && retryable) {
          const backoff = err.retryAfterMs ? Math.min(err.retryAfterMs, 10000) : 500 * Math.pow(2, attempt);
          await sleep(backoff);
          continue;
        }
      } finally {
        clearTimeout(timer);
      }
    }
    throw new Error("POST " + fc.infoUrl + " " + body.type + " failed: " + lastError.message);
  };
}

async function fetchFundingHistory(post, fc, coin, startTime, nowTs) {
  const out = [];
  let start = startTime;
  for (let page = 0; page < fc.maxPages; page++) {
    const payload = await post({ type: "fundingHistory", coin, startTime: start });
    if (!Array.isArray(payload)) throw new Error("fundingHistory: expected an array for " + coin);
    const rows = parseFundingHistory(payload, coin).filter((r) => r.t >= start);
    rows.forEach((r) => out.push(r));
    if (payload.length < fc.maxChunk || !rows.length) break;
    const lastT = rows[rows.length - 1].t;
    if (lastT >= nowTs - HOUR_MS) break;
    if (lastT < start) break;
    start = lastT + 1;
  }
  return out;
}

async function fetchCandles(post, fc, coin, startTime, endTime) {
  const out = [];
  let start = floorHour(startTime);
  const end = endTime;
  const step = 4000 * HOUR_MS;
  while (start <= end) {
    const chunkEnd = Math.min(end, start + step - 1);
    const payload = await post({ type: "candleSnapshot", req: { coin, interval: "1h", startTime: start, endTime: chunkEnd } });
    const rows = parseCandles(payload, coin);
    rows.forEach((r) => out.push(r));
    start = chunkEnd + 1;
  }
  return out;
}

function emptyCache() {
  return { schema: CACHE_SCHEMA, updatedAt: null, live: null, coins: {} };
}

function readCache(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!parsed || typeof parsed !== "object" || !parsed.coins) return emptyCache();
    return parsed;
  } catch (err) {
    return emptyCache();
  }
}

function writeCache(file, cache) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = file + ".tmp-" + process.pid + "-" + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, file);
}

function mergeByKey(list, extra, key) {
  const map = new Map();
  (list || []).forEach((row) => { if (row && isFiniteNumber(row[key])) map.set(row[key], row); });
  (extra || []).forEach((row) => { if (row && isFiniteNumber(row[key])) map.set(row[key], row); });
  return Array.from(map.values()).sort((a, b) => a[key] - b[key]);
}

/* One shared funding context per run: cache + live rates (one meta call for
   every coin). Returns null when funding is disabled in config. */
async function prepareFunding(cfg, opts) {
  opts = opts || {};
  const fc = fundingDefaults(cfg);
  if (!fc.enabled) return null;
  const root = opts.root || path.resolve(__dirname, "../../..");
  const cacheFile = path.isAbsolute(fc.cacheFile) ? fc.cacheFile : path.resolve(root, fc.cacheFile);
  const cache = readCache(cacheFile);
  cache.coins = cache.coins || {};
  const nowTs = opts.now || Date.now();
  const post = createClient(fc);
  const ctx = {
    cfg: fc,
    cache,
    cacheFile,
    nowTs,
    post,
    live: null,
    liveError: null,
    dirty: false,
    writeCache: opts.dryRun ? false : true,
    async save() {
      if (!ctx.writeCache || !ctx.dirty) return;
      cache.updatedAt = iso(Date.now());
      writeCache(cacheFile, cache);
      ctx.dirty = false;
    }
  };
  const cachedLive = cache.live && isFiniteNumber(cache.live.fetchedAt) ? cache.live : null;
  if (cachedLive && nowTs - cachedLive.fetchedAt < fc.liveTtlMs) {
    ctx.live = cachedLive;
    return ctx;
  }
  try {
    const metaPayload = await post({ type: "metaAndAssetCtxs" });
    const meta = parseMetaAndAssetCtxs(metaPayload);
    let predicted = {};
    let predictedError = null;
    try {
      predicted = parsePredictedFundings(await post({ type: "predictedFundings" }));
    } catch (err) {
      predictedError = err.message;
    }
    const coins = {};
    Object.keys(meta).forEach((coin) => {
      const row = meta[coin];
      const pred = predicted[coin] || null;
      coins[coin] = {
        fundingHourly: row.fundingHourly,
        markPx: row.markPx,
        oraclePx: row.oraclePx,
        maxLeverage: row.maxLeverage,
        predictedHourly: pred ? pred.fundingHourly : null,
        nextFundingTime: pred ? pred.nextFundingTime : null
      };
    });
    cache.live = { fetchedAt: nowTs, source: LIVE_SOURCE + (predictedError ? "" : " + " + PREDICTED_SOURCE), coins, predictedError };
    ctx.live = cache.live;
    ctx.dirty = true;
  } catch (err) {
    ctx.liveError = err.message;
    ctx.live = cachedLive;
  }
  return ctx;
}

function ensureCoinCache(cache, hlCoin) {
  if (!cache.coins[hlCoin]) cache.coins[hlCoin] = {};
  const cc = cache.coins[hlCoin];
  if (!Array.isArray(cc.history)) cc.history = [];
  if (!Array.isArray(cc.candles)) cc.candles = [];
  return cc;
}

/* Apply real funding to one coin state. Returns
   { available, reason, hours, amountUsd, totalUsd, event, error, note }. */
async function accrueForCoin(state, coin, ctx, opts) {
  opts = opts || {};
  const nowTs = opts.now || ctx.nowTs || Date.now();
  const coinId = coin.id || (coin.symbol ? String(coin.symbol).toLowerCase() : "coin");
  const hlCoin = coin.hlCoin || coin.symbol;
  const result = { available: null, reason: null, hours: 0, amountUsd: 0, totalUsd: state.accruals.fundingReceivedUsd || 0, event: null, error: null, note: "" };
  if (!hlCoin) {
    result.available = false;
    result.reason = "no HL perp";
    state.funding = { coin: null, available: false, reason: result.reason, hours: 0, totalUsd: 0, appliedThroughTs: null, legs: [], live: null, lastError: null };
    result.note = "funding no HL perp";
    return result;
  }
  if (!ctx.live) {
    // No perp metadata at all. Keep whatever was accrued before; do not invent.
    const prev = state.funding && typeof state.funding === "object" ? state.funding : {};
    prev.coin = hlCoin;
    prev.lastError = ctx.liveError ? "HL funding unavailable: " + ctx.liveError : "HL funding unavailable";
    if (prev.available === undefined) prev.available = null;
    if (prev.reason === undefined) prev.reason = "funding unavailable";
    state.funding = prev;
    result.available = prev.available;
    result.reason = prev.reason;
    result.error = prev.lastError;
    result.note = "funding unavailable";
    return result;
  }
  const liveInfo = ctx.live.coins ? ctx.live.coins[hlCoin] : null;
  if (!liveInfo) {
    const prev = state.funding && typeof state.funding === "object" ? state.funding : {};
    state.funding = {
      coin: hlCoin,
      available: false,
      reason: "no HL perp",
      hours: isFiniteNumber(prev.hours) ? prev.hours : 0,
      totalUsd: state.accruals.fundingReceivedUsd || 0,
      appliedThroughTs: isFiniteNumber(prev.appliedThroughTs) ? prev.appliedThroughTs : null,
      legs: Array.isArray(prev.legs) ? prev.legs : [],
      live: null,
      lastError: null
    };
    result.available = false;
    result.reason = "no HL perp";
    result.note = "funding no HL perp";
    return result;
  }
  const cc = ensureCoinCache(ctx.cache, hlCoin);
  const prevFunding = state.funding && typeof state.funding === "object" ? state.funding : {};
  const applied = isFiniteNumber(prevFunding.appliedThroughTs) ? prevFunding.appliedThroughTs : null;
  const openedAtMs = parseTs(state.openedAt, state.lastTick && state.lastTick.ts);
  if (!isFiniteNumber(openedAtMs)) {
    result.error = "state.openedAt missing";
    return result;
  }
  const needFrom = applied !== null ? applied + 1 : openedAtMs + 1;
  const historyFresh = isFiniteNumber(cc.historyCheckedAt) && nowTs - cc.historyCheckedAt < ctx.cfg.historyTtlMs;
  const covered = isFiniteNumber(cc.historyCoveredFrom) && isFiniteNumber(cc.historyCoveredThrough);
  if (!(historyFresh && covered && cc.historyCoveredFrom <= needFrom)) {
    let fetchFrom = needFrom;
    if (covered && cc.historyCoveredFrom <= needFrom && cc.historyCoveredThrough >= needFrom) {
      fetchFrom = Math.max(needFrom, cc.historyCoveredThrough + 1);
    }
    try {
      const fetched = await fetchFundingHistory(ctx.post, ctx.cfg, hlCoin, fetchFrom, nowTs);
      cc.history = mergeByKey(cc.history, fetched, "t");
      cc.historyCoveredFrom = isFiniteNumber(cc.historyCoveredFrom) ? Math.min(cc.historyCoveredFrom, fetchFrom) : fetchFrom;
      const lastFetched = fetched.length ? fetched[fetched.length - 1].t : null;
      const complete = fetched.length < ctx.cfg.maxChunk;
      if (complete) cc.historyCoveredThrough = Math.max(nowTs, isFiniteNumber(cc.historyCoveredThrough) ? cc.historyCoveredThrough : 0);
      else cc.historyCoveredThrough = Math.max(isFiniteNumber(cc.historyCoveredThrough) ? cc.historyCoveredThrough : 0, lastFetched || 0);
      cc.historyCheckedAt = nowTs;
      ctx.dirty = true;
    } catch (err) {
      result.error = err.message;
      state.funding = Object.assign({}, prevFunding, {
        coin: hlCoin,
        available: true,
        reason: null,
        hours: isFiniteNumber(prevFunding.hours) ? prevFunding.hours : 0,
        totalUsd: state.accruals.fundingReceivedUsd || 0,
        appliedThroughTs: applied,
        legs: Array.isArray(prevFunding.legs) ? prevFunding.legs : [],
        live: livePayload(liveInfo, ctx.live),
        lastError: "fundingHistory: " + err.message
      });
      result.available = true;
      result.note = "funding error";
      return result;
    }
  }
  const pending = cc.history.filter((r) => (applied === null || r.t > applied) && r.t <= nowTs && r.t > openedAtMs);
  if (pending.length) {
    // Candles from the initial open (leg quantities) through the current hour.
    const candleFrom = floorHour(Math.min(openedAtMs, pending[0].t));
    const candleThrough = floorHour(nowTs);
    const needCandles = !(isFiniteNumber(cc.candlesCoveredFrom) && isFiniteNumber(cc.candlesCoveredThrough) &&
      cc.candlesCoveredFrom <= candleFrom && cc.candlesCoveredThrough >= candleThrough);
    if (needCandles) {
      let fetchFrom = candleFrom;
      if (isFiniteNumber(cc.candlesCoveredFrom) && isFiniteNumber(cc.candlesCoveredThrough) &&
          cc.candlesCoveredFrom <= candleFrom && cc.candlesCoveredThrough >= candleFrom) {
        fetchFrom = cc.candlesCoveredThrough + HOUR_MS;
      }
      try {
        const fetched = await fetchCandles(ctx.post, ctx.cfg, hlCoin, fetchFrom, nowTs);
        cc.candles = mergeByKey(cc.candles, fetched, "t");
        cc.candlesCoveredFrom = isFiniteNumber(cc.candlesCoveredFrom) ? Math.min(cc.candlesCoveredFrom, floorHour(fetchFrom)) : floorHour(fetchFrom);
        cc.candlesCoveredThrough = Math.max(isFiniteNumber(cc.candlesCoveredThrough) ? cc.candlesCoveredThrough : 0, candleThrough);
        ctx.dirty = true;
      } catch (err) {
        result.error = err.message;
        state.funding = Object.assign({}, prevFunding, {
          coin: hlCoin,
          available: true,
          reason: null,
          hours: isFiniteNumber(prevFunding.hours) ? prevFunding.hours : 0,
          totalUsd: state.accruals.fundingReceivedUsd || 0,
          appliedThroughTs: applied,
          legs: Array.isArray(prevFunding.legs) ? prevFunding.legs : [],
          live: livePayload(liveInfo, ctx.live),
          lastError: "candleSnapshot: " + err.message
        });
        result.available = true;
        result.note = "funding error";
        return result;
      }
    }
  } else {
    // No new settled hour: only refresh metadata. Do not resolve/estimate leg
    // quantities yet; they are derived once candles for the pending hours are
    // fetched, so an approximation can never be frozen into the state.
    state.funding = Object.assign({}, prevFunding, {
      coin: hlCoin,
      available: true,
      reason: null,
      source: HISTORY_SOURCE,
      markSource: MARK_SOURCE,
      hours: isFiniteNumber(prevFunding.hours) ? prevFunding.hours : 0,
      totalUsd: state.accruals.fundingReceivedUsd || 0,
      appliedThroughTs: applied,
      legs: Array.isArray(prevFunding.legs) ? prevFunding.legs : [],
      live: livePayload(liveInfo, ctx.live),
      lastError: null
    });
    result.available = true;
    result.note = "funding " + (state.funding.hours || 0) + "h total $" + (state.funding.totalUsd || 0).toFixed(2);
    return result;
  }
  const pendingCandles = candlesToMap(cc.candles);
  if (!pendingCandles.size) {
    result.error = "no HL candles for " + hlCoin;
    state.funding = Object.assign({}, prevFunding, {
      coin: hlCoin,
      available: true,
      reason: null,
      hours: isFiniteNumber(prevFunding.hours) ? prevFunding.hours : 0,
      totalUsd: state.accruals.fundingReceivedUsd || 0,
      appliedThroughTs: applied,
      legs: Array.isArray(prevFunding.legs) ? prevFunding.legs : [],
      live: livePayload(liveInfo, ctx.live),
      lastError: "candleSnapshot: " + result.error
    });
    result.available = true;
    result.note = "funding error";
    return result;
  }
  let appliedRes;
  try {
    appliedRes = accrueHistory(state, {
      history: cc.history,
      candles: pendingCandles,
      nowTs,
      coin: hlCoin
    });
  } catch (err) {
    result.error = err.message;
    state.funding = Object.assign({}, prevFunding, {
      coin: hlCoin,
      available: true,
      reason: null,
      hours: isFiniteNumber(prevFunding.hours) ? prevFunding.hours : 0,
      totalUsd: state.accruals.fundingReceivedUsd || 0,
      appliedThroughTs: applied,
      legs: Array.isArray(prevFunding.legs) ? prevFunding.legs : [],
      live: livePayload(liveInfo, ctx.live),
      lastError: err.message
    });
    result.available = true;
    result.note = "funding error";
    return result;
  }
  state.funding = Object.assign({}, state.funding, {
    coin: hlCoin,
    available: true,
    reason: null,
    source: HISTORY_SOURCE,
    markSource: MARK_SOURCE,
    hours: state.funding.hours || 0,
    totalUsd: state.accruals.fundingReceivedUsd,
    lastError: null,
    live: livePayload(liveInfo, ctx.live)
  });
  if (appliedRes.hours > 0) {
    const ev = {
      at: iso(opts.atTs || nowTs),
      type: "funding",
      coin: coinId,
      hlCoin,
      hours: appliedRes.hours,
      amountUsd: round(appliedRes.amountUsd, 6),
      totalUsd: round(state.accruals.fundingReceivedUsd, 6),
      appliedThrough: iso(appliedRes.throughTs)
    };
    state.funding.lastAppliedAt = ev.at;
    state.funding.lastAppliedAmountUsd = round(appliedRes.amountUsd, 6);
    result.event = ev;
  }
  result.available = true;
  result.hours = appliedRes.hours;
  result.amountUsd = appliedRes.amountUsd;
  result.totalUsd = state.accruals.fundingReceivedUsd;
  if (appliedRes.hours > 0) {
    result.note = "funding " + (result.amountUsd >= 0 ? "+" : "-") + "$" + Math.abs(result.amountUsd).toFixed(4) +
      " new " + appliedRes.hours + "h (" + (state.funding.hours || 0) + "h total $" + (state.funding.totalUsd || 0).toFixed(2) + ")";
  } else {
    result.note = "funding " + (state.funding.hours || 0) + "h total $" + (state.funding.totalUsd || 0).toFixed(2);
  }
  return result;
}

function livePayload(liveInfo, liveBlock) {
  if (!liveInfo) return null;
  return {
    fundingHourly: liveInfo.fundingHourly,
    predictedHourly: liveInfo.predictedHourly === undefined ? null : liveInfo.predictedHourly,
    markPx: liveInfo.markPx === undefined ? null : liveInfo.markPx,
    oraclePx: liveInfo.oraclePx === undefined ? null : liveInfo.oraclePx,
    at: liveBlock && isFiniteNumber(liveBlock.fetchedAt) ? iso(liveBlock.fetchedAt) : null,
    source: liveBlock && liveBlock.source ? liveBlock.source : LIVE_SOURCE
  };
}

module.exports = {
  CACHE_SCHEMA,
  HISTORY_SOURCE,
  MARK_SOURCE,
  LIVE_SOURCE,
  PREDICTED_SOURCE,
  DEFAULT_INFO_URL,
  HOUR_MS,
  shortFundingUsd,
  parseFundingHistory,
  parseMetaAndAssetCtxs,
  parsePredictedFundings,
  parseCandles,
  candlesToMap,
  markAtHour,
  resolveLegs,
  accrueHistory,
  fundingDefaults,
  createClient,
  fetchFundingHistory,
  fetchCandles,
  prepareFunding,
  accrueForCoin
};
