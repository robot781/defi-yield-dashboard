"use strict";

/* Live inputs for the paper engine.

   Marks come from the existing market-data service's public output,
   js/live-data.js (the same contract the pages read). Fee accrual comes from
   the pool's cumulative fee-growth counters, which the repo already collects
   in scripts/collect_pool_snapshots.py. Both sources are free and keyless.

   No new API, no key, no wallet. When a source fails the sample carries the
   error and the engine earns nothing it cannot prove. */

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const DEX_SOURCE = "DexScreener token pairs";
const HL_SOURCE = "Hyperliquid metaAndAssetCtxs";
const ORCA_SOURCE = "Orca pools API";

function parseLiveScript(text) {
  const marker = "window.YD_LIVE =";
  const at = text.indexOf(marker);
  if (at < 0) throw new Error("js/live-data.js: window.YD_LIVE marker missing");
  let json = text.slice(at + marker.length).trim();
  if (json.endsWith(";")) json = json.slice(0, -1).trim();
  const parsed = JSON.parse(json);
  if (!parsed || !parsed.fields) throw new Error("js/live-data.js: fields missing");
  return parsed;
}

function readLiveSnapshot(file) {
  return parseLiveScript(fs.readFileSync(file, "utf8"));
}

function fieldValue(snapshot, key) {
  const f = snapshot.fields[key];
  if (!f) return null;
  return f;
}

function requireMark(snapshot, key, now, maxStaleMs) {
  const f = fieldValue(snapshot, key);
  if (!f) throw new Error("live snapshot missing " + key);
  if (f.status !== "live" && f.status !== "stale") throw new Error(key + " is " + f.status);
  const n = Number(f.value);
  if (!Number.isFinite(n) || n <= 0) throw new Error(key + " is not a positive number");
  const fetched = Date.parse(f.fetchedAt);
  if (!Number.isFinite(fetched)) throw new Error(key + " has no fetch timestamp");
  const age = now - fetched;
  if (age > maxStaleMs) {
    throw new Error(key + " is " + Math.round(age / 60000) + " minutes old; refusing to tick on stale marks");
  }
  const budget = Number(f.maxAgeMs) > 0 ? Number(f.maxAgeMs) : maxStaleMs;
  return {
    value: n,
    status: f.status,
    fetchedAt: f.fetchedAt,
    source: f.source,
    ageMs: age,
    maxAgeMs: budget,
    fresh: age <= budget
  };
}

function optionalNumber(snapshot, key) {
  const f = fieldValue(snapshot, key);
  if (!f) return null;
  const n = Number(f.value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const FART_MARKET_FIELDS = {
  baseUsd: "market.fartUsd",
  quoteUsd: "market.solUsd",
  hlBaseUsd: "market.hlFartUsd",
  hlMaxLeverage: "market.hlFartMaxLeverage",
  hlQuoteUsd: "market.hlSolUsd",
  poolFeePerDay: "market.poolFeePerDay",
  poolTvlUsd: "market.poolTvlUsd"
};

/* Engine field names are legacy: fartUsd is the pool base token price,
   solUsd is the quote token price (SOL or USDC), hlFartUsd is the base
   token Hyperliquid short mark. Keep them so saved state and the dashboard
   contract do not change shape across coins. */
function readCoinMarks(snapshot, fields, opts) {
  fields = fields || FART_MARKET_FIELDS;
  opts = opts || {};
  const now = opts.now || Date.now();
  const maxStaleMs = opts.maxStaleMs || 15 * 60 * 1000;
  const base = requireMark(snapshot, fields.baseUsd, now, maxStaleMs);
  const quote = requireMark(snapshot, fields.quoteUsd, now, maxStaleMs);
  const hl = requireMark(snapshot, fields.hlBaseUsd, now, maxStaleMs);
  const hlQuote = fields.hlQuoteUsd ? fieldValue(snapshot, fields.hlQuoteUsd) : null;
  const status = [base, quote, hl].every((m) => m.status === "live" && m.fresh) ? "live" : "stale";
  return {
    fartUsd: base.value,
    solUsd: quote.value,
    hlFartUsd: hl.value,
    hlSolUsd: hlQuote ? Number(hlQuote.value) : quote.value,
    poolFartUsd: base.value,
    poolSolUsd: quote.value,
    poolFeePerDay: fields.poolFeePerDay ? optionalNumber(snapshot, fields.poolFeePerDay) : null,
    poolTvlUsd: fields.poolTvlUsd ? optionalNumber(snapshot, fields.poolTvlUsd) : null,
    maxLeverage: fields.hlMaxLeverage ? optionalNumber(snapshot, fields.hlMaxLeverage) : null,
    asOf: snapshot.generatedAt || new Date(now).toISOString(),
    fetchedAt: base.fetchedAt,
    status,
    source: DEX_SOURCE + " + " + HL_SOURCE,
    fieldSources: {
      fartUsd: base.source,
      solUsd: quote.source,
      hlFartUsd: hl.source
    }
  };
}

function readMarks(snapshot, opts) {
  return readCoinMarks(snapshot, FART_MARKET_FIELDS, opts);
}

function numberFrom(obj, key, label) {
  const n = Number(obj[key]);
  if (!Number.isFinite(n)) throw new Error((label || key) + " is not a finite number");
  return n;
}

function bigintString(obj, key, label) {
  const raw = obj[key];
  if (raw === undefined || raw === null || raw === "") throw new Error((label || key) + " missing");
  try {
    BigInt(String(raw));
  } catch (err) {
    throw new Error((label || key) + " is not an integer: " + raw);
  }
  return String(raw);
}

/* Parse one Orca pool response into the fields the engine needs. Pure, used
   by the fixture test. */
function parseOrcaPool(payload, opts) {
  opts = opts || {};
  const data = payload && payload.data ? payload.data : payload;
  if (!data || typeof data !== "object") throw new Error("Orca: payload has no data object");
  const a = data.tokenA || {};
  const b = data.tokenB || {};
  const decA = Number(a.decimals);
  const decB = Number(b.decimals);
  if (!Number.isInteger(decA) || !Number.isInteger(decB)) {
    throw new Error("Orca: token decimals missing");
  }
  const mintA = String(data.tokenMintA || a.address || "");
  const mintB = String(data.tokenMintB || b.address || "");
  const baseMint = opts.baseMint;
  if (!baseMint) throw new Error("Orca: baseMint required");
  let fartIsA;
  if (mintA === baseMint) fartIsA = true;
  else if (mintB === baseMint) fartIsA = false;
  else throw new Error("Orca: neither token is the configured base mint");
  const feeGrowthA = bigintString(data, "feeGrowthGlobalA", "feeGrowthGlobalA");
  const feeGrowthB = bigintString(data, "feeGrowthGlobalB", "feeGrowthGlobalB");
  const liquidity = numberFrom(data, "liquidity", "liquidity");
  const tick = data.tickCurrentIndex === undefined || data.tickCurrentIndex === null
    ? null
    : numberFrom(data, "tickCurrentIndex", "tickCurrentIndex");
  const day = data.stats && data.stats["24h"] ? data.stats["24h"] : null;
  const yieldOverTvl = day && day.yieldOverTvl !== undefined ? Number(day.yieldOverTvl) : null;
  const tvlUsd = data.tvlUsdc !== undefined ? Number(data.tvlUsdc) : null;
  return {
    source: ORCA_SOURCE,
    address: data.address || null,
    updatedAt: data.updatedAt || null,
    updatedSlot: data.updatedSlot || null,
    tick,
    priceFartPerSol: data.price === undefined ? null : Number(data.price),
    tokenDecimalsA: decA,
    tokenDecimalsB: decB,
    tokenDecimalsFart: fartIsA ? decA : decB,
    tokenDecimalsSol: fartIsA ? decB : decA,
    fartIsA,
    feeGrowthA,
    feeGrowthB,
    feeGrowthFart: fartIsA ? feeGrowthA : feeGrowthB,
    feeGrowthSol: fartIsA ? feeGrowthB : feeGrowthA,
    poolLiquidity: liquidity,
    poolFeePerDay: Number.isFinite(yieldOverTvl) && yieldOverTvl >= 0 ? yieldOverTvl : null,
    poolTvlUsd: Number.isFinite(tvlUsd) && tvlUsd > 0 ? tvlUsd : null,
    baseDecimals: fartIsA ? decA : decB,
    quoteDecimals: fartIsA ? decB : decA
  };
}

async function fetchJson(url, opts) {
  opts = opts || {};
  const timeoutMs = opts.timeoutMs || 15000;
  const retries = opts.retries === undefined ? 1 : opts.retries;
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: { accept: "application/json", "user-agent": "yield-desk-paper-engine/0.1" },
        signal: controller.signal
      });
      const text = await res.text();
      if (!res.ok) throw new Error("HTTP " + res.status + " from " + url);
      return JSON.parse(text);
    } catch (err) {
      lastError = err.name === "AbortError" ? new Error("timeout after " + timeoutMs + "ms: " + url) : err;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 400 * Math.pow(2, attempt)));
        continue;
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("GET " + url + " failed: " + lastError.message);
}

async function fetchOrcaPool(url, opts) {
  const payload = await fetchJson(url, opts);
  return parseOrcaPool(payload, opts);
}

function refreshMarketData(command, cwd, timeoutMs) {
  if (!command || !command.length) return { ok: false, error: "no market-data command configured" };
  const res = spawnSync(command[0], command.slice(1), {
    cwd: cwd,
    timeout: timeoutMs || 60000,
    encoding: "utf8"
  });
  if (res.error) return { ok: false, error: res.error.message, stdout: res.stdout || "", stderr: res.stderr || "" };
  if (res.status !== 0) return { ok: false, error: "exit " + res.status, stdout: res.stdout || "", stderr: res.stderr || "" };
  return { ok: true, stdout: res.stdout || "", stderr: res.stderr || "" };
}

function legacyCoin(cfg) {
  return {
    id: "fart-sol",
    strategyId: cfg.strategyId || "fart-sol-hedged-lp",
    symbol: "FARTCOIN",
    quote: "SOL",
    baseMint: cfg.feed.baseMint,
    orcaPoolUrl: cfg.feed.orcaPoolUrl,
    market: FART_MARKET_FIELDS
  };
}

async function collectSample(cfg, coin, opts) {
  if (!opts && coin && (coin.root !== undefined || coin.now !== undefined || coin.refresh !== undefined || coin.marketDataCommand)) {
    opts = coin;
    coin = null;
  }
  opts = opts || {};
  if (!coin) {
    if (cfg.coins && cfg.coins.length) coin = cfg.coins[0];
    else coin = legacyCoin(cfg);
  }
  const root = opts.root || path.resolve(__dirname, "../../..");
  const now = opts.now || Date.now();
  const snapshotFile = path.resolve(root, cfg.feed.snapshotFile);
  let refresh = opts.refreshResult || null;
  if (opts.refresh && cfg.feed.marketDataCommand) {
    refresh = refreshMarketData(cfg.feed.marketDataCommand, root, cfg.feed.refreshTimeoutMs);
  }
  const snapshot = readLiveSnapshot(snapshotFile);
  const marks = readCoinMarks(snapshot, coin.market || FART_MARKET_FIELDS, { now, maxStaleMs: cfg.feed.maxStaleMs });
  let orca = null;
  let orcaError = null;
  const orcaUrl = coin.orcaPoolUrl || cfg.feed.orcaPoolUrl;
  const baseMint = coin.baseMint || cfg.feed.baseMint;
  if (orcaUrl) {
    try {
      orca = await fetchOrcaPool(orcaUrl, {
        baseMint,
        timeoutMs: cfg.feed.timeoutMs,
        retries: cfg.feed.retries
      });
    } catch (err) {
      orcaError = err.message;
    }
  }
  const sample = {
    ts: now,
    fartUsd: marks.fartUsd,
    solUsd: marks.solUsd,
    hlFartUsd: marks.hlFartUsd,
    hlSolUsd: marks.hlSolUsd,
    poolFartUsd: marks.poolFartUsd,
    poolSolUsd: marks.poolSolUsd,
    poolFeePerDay: orca && orca.poolFeePerDay !== null ? orca.poolFeePerDay : marks.poolFeePerDay,
    poolTvlUsd: orca && orca.poolTvlUsd !== null ? orca.poolTvlUsd : marks.poolTvlUsd,
    hlMaxLeverage: marks.maxLeverage,
    source: marks.source + (orca ? " + " + ORCA_SOURCE : ""),
    status: marks.status,
    asOf: marks.asOf,
    refresh,
    orcaError
  };
  if (orca) Object.assign(sample, {
    tokenDecimalsA: orca.tokenDecimalsA,
    tokenDecimalsB: orca.tokenDecimalsB,
    tokenDecimalsFart: orca.tokenDecimalsFart,
    tokenDecimalsSol: orca.tokenDecimalsSol,
    fartIsA: orca.fartIsA,
    feeGrowthA: orca.feeGrowthA,
    feeGrowthB: orca.feeGrowthB,
    feeGrowthFart: orca.feeGrowthFart,
    feeGrowthSol: orca.feeGrowthSol,
    poolLiquidity: orca.poolLiquidity,
    orcaUpdatedAt: orca.updatedAt
  });
  return { sample, orca, orcaError, refresh };
}

module.exports = {
  DEX_SOURCE,
  HL_SOURCE,
  ORCA_SOURCE,
  parseLiveScript,
  readLiveSnapshot,
  FART_MARKET_FIELDS,
  readCoinMarks,
  readMarks,
  legacyCoin,
  parseOrcaPool,
  fetchOrcaPool,
  refreshMarketData,
  collectSample
};
