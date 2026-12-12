"use strict";

/* One refresh: fetch every source in parallel where possible, turn raw values
   into contract fields, and carry the previous value forward as stale when a
   source fails. No field is invented and no failure is silent. */

const hl = require("./sources/hyperliquid");
const ds = require("./sources/dexscreener");
const orca = require("./sources/orca");
const { LIVE_PATHS, AFFECTS } = require("./contract");
const {
  annualizeFunding,
  meanFundingApr,
  annualizedVol,
  ratioVolAnnual,
  poolFeePerDay
} = require("./derive");

const DAY = 24 * 60 * 60 * 1000;

async function run(label, fn, errors, nowIso) {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    errors.push({
      source: label,
      endpoint: null,
      message: err.message,
      at: nowIso,
      affects: AFFECTS[label] || []
    });
    return { ok: false, error: err };
  }
}

function checkSamples(candles, min, label) {
  if (!Array.isArray(candles) || candles.length < min) {
    throw new Error(label + ": needs at least " + min + " candles, got " + (candles ? candles.length : 0));
  }
}

async function collect(cfg, deps = {}) {
  if (!deps.http) throw new Error("collect: deps.http is required");
  const http = deps.http;
  const now = deps.now ? deps.now() : Date.now();
  const nowIso = new Date(now).toISOString();
  const errors = [];
  const warnings = [];
  const fields = {};
  const infoUrl = cfg.hyperliquid.infoUrl;
  const limits = cfg.limits;
  const fresh = cfg.freshness;

  function add(path, value, meta) {
    fields[path] = {
      path,
      value,
      status: "live",
      source: meta.source,
      sourceUrl: meta.sourceUrl || null,
      fetchedAt: nowIso,
      maxAgeMs: meta.maxAgeMs === undefined ? null : meta.maxAgeMs,
      note: meta.note || null
    };
  }

  function addRange(path, value, min, max, meta) {
    if (!Number.isFinite(Number(value))) {
      errors.push({ source: meta.source, endpoint: meta.sourceUrl || null, message: path + " is not finite", at: nowIso, affects: [path] });
      return;
    }
    const n = Number(value);
    if (n < min || n > max) {
      errors.push({
        source: meta.source,
        endpoint: meta.sourceUrl || null,
        message: path + " outside credible range [" + min + ", " + max + "]: " + n,
        at: nowIso,
        affects: [path]
      });
      return;
    }
    add(path, n, meta);
  }

  function addText(path, value, meta) {
    if (typeof value !== "string" || !value) {
      errors.push({ source: meta.source, endpoint: meta.sourceUrl || null, message: path + " is not non-empty text", at: nowIso, affects: [path] });
      return;
    }
    add(path, value, meta);
  }

  const metaR = run(
    "hyperliquid.meta",
    () => hl.fetchMetaAndAssetCtxs(http, infoUrl),
    errors, nowIso
  );
  const fundingR = run(
    "hyperliquid.funding",
    () => hl.fetchFundingHistory(
      http, infoUrl, cfg.hyperliquid.coins.fart,
      now - cfg.hyperliquid.fundingHistoryDays * DAY, now
    ),
    errors, nowIso
  );
  const fartCandleR = run(
    "hyperliquid.candles.fart",
    () => hl.fetchCandles(
      http, infoUrl, cfg.hyperliquid.coins.fart, cfg.hyperliquid.candleInterval,
      now - cfg.hyperliquid.candleDays * DAY, now
    ),
    errors, nowIso
  );
  const solCandleR = run(
    "hyperliquid.candles.sol",
    () => hl.fetchCandles(
      http, infoUrl, cfg.hyperliquid.coins.sol, cfg.hyperliquid.candleInterval,
      now - cfg.hyperliquid.candleDays * DAY, now
    ),
    errors, nowIso
  );
  const poolR = run(
    "dexscreener.pool",
    () => ds.findPool(http, cfg),
    errors, nowIso
  );

  const [meta, funding, fartCandles, solCandles, pool] = await Promise.all([
    metaR, fundingR, fartCandleR, solCandleR, poolR
  ]);

  if (meta.ok) {
    try {
      const fart = hl.perp(meta.value, cfg.hyperliquid.coins.fart);
      addRange("market.hlFartUsd", fart.markPx, limits.minPrice, 1e6, {
        source: hl.SOURCE, sourceUrl: infoUrl, maxAgeMs: fresh.markMs
      });
      addRange("market.hlFundingHourly", fart.funding, -0.01, 0.01, {
        source: hl.SOURCE, sourceUrl: infoUrl, maxAgeMs: fresh.markMs
      });
      addRange("market.fundingAprCurrent", annualizeFunding(fart.funding), limits.minFundingApr, limits.maxFundingApr, {
        source: hl.SOURCE, sourceUrl: infoUrl, maxAgeMs: fresh.markMs
      });
    } catch (err) {
      errors.push({
        source: "hyperliquid.meta",
        endpoint: infoUrl,
        message: err.message,
        at: nowIso,
        affects: ["market.hlFartUsd", "market.hlFundingHourly", "market.fundingAprCurrent"]
      });
    }
    try {
      const sol = hl.perp(meta.value, cfg.hyperliquid.coins.sol);
      addRange("market.hlSolUsd", sol.markPx, limits.minPrice, 1e6, {
        source: hl.SOURCE, sourceUrl: infoUrl, maxAgeMs: fresh.markMs
      });
    } catch (err) {
      errors.push({
        source: "hyperliquid.meta",
        endpoint: infoUrl,
        message: err.message,
        at: nowIso,
        affects: ["market.hlSolUsd"]
      });
    }
  }

  if (funding.ok) {
    try {
      addRange("market.fundingApr7d", meanFundingApr(funding.value), limits.minFundingApr, limits.maxFundingApr, {
        source: hl.FUNDING_SOURCE, sourceUrl: infoUrl, maxAgeMs: fresh.fundingMs
      });
    } catch (err) {
      errors.push({
        source: "hyperliquid.funding",
        endpoint: infoUrl,
        message: err.message,
        at: nowIso,
        affects: AFFECTS["hyperliquid.funding"]
      });
    }
  }

  if (fartCandles.ok) {
    try {
      checkSamples(fartCandles.value, limits.minCandleSamples, "FART candles");
      addRange("market.fartVolAnnual", annualizedVol(fartCandles.value.map((c) => c.c)), 0, limits.maxVolAnnual, {
        source: hl.CANDLE_SOURCE, sourceUrl: infoUrl, maxAgeMs: fresh.volMs
      });
    } catch (err) {
      errors.push({
        source: "hyperliquid.candles.fart",
        endpoint: infoUrl,
        message: err.message,
        at: nowIso,
        affects: AFFECTS["hyperliquid.candles.fart"]
      });
    }
  }

  if (solCandles.ok) {
    try {
      checkSamples(solCandles.value, limits.minCandleSamples, "SOL candles");
      addRange("market.solVolAnnual", annualizedVol(solCandles.value.map((c) => c.c)), 0, limits.maxVolAnnual, {
        source: hl.CANDLE_SOURCE, sourceUrl: infoUrl, maxAgeMs: fresh.volMs
      });
    } catch (err) {
      errors.push({
        source: "hyperliquid.candles.sol",
        endpoint: infoUrl,
        message: err.message,
        at: nowIso,
        affects: AFFECTS["hyperliquid.candles.sol"]
      });
    }
  }

  if (fartCandles.ok && solCandles.ok) {
    try {
      checkSamples(fartCandles.value, limits.minCandleSamples, "ratio candles");
      addRange("market.ratioVolAnnual", ratioVolAnnual(fartCandles.value, solCandles.value), 0, limits.maxVolAnnual, {
        source: hl.CANDLE_SOURCE, sourceUrl: infoUrl, maxAgeMs: fresh.volMs,
        note: "FART and SOL hourly closes aligned by timestamp."
      });
    } catch (err) {
      errors.push({
        source: "hyperliquid.candles.ratio",
        endpoint: infoUrl,
        message: err.message,
        at: nowIso,
        affects: ["market.ratioVolAnnual"]
      });
    }
  }

  if (pool.ok) {
    const p = pool.value;
    addText("market.poolDex", p.dexId, {
      source: ds.SOURCE, sourceUrl: p.sourceUrl, maxAgeMs: fresh.poolMs
    });
    addText("market.poolName", p.baseSymbol + "/" + p.quoteSymbol, {
      source: ds.SOURCE, sourceUrl: p.sourceUrl, maxAgeMs: fresh.poolMs
    });
    if (p.pairAddress) {
      addText("market.poolAddress", p.pairAddress, {
        source: ds.SOURCE, sourceUrl: p.sourceUrl, maxAgeMs: fresh.poolMs
      });
    }
    addRange("market.fartUsd", p.baseUsd, limits.minPrice, 1e6, {
      source: ds.SOURCE, sourceUrl: p.sourceUrl, maxAgeMs: fresh.poolMs
    });
    addRange("market.solUsd", p.quoteUsd, limits.minPrice, 1e6, {
      source: ds.SOURCE, sourceUrl: p.sourceUrl, maxAgeMs: fresh.poolMs
    });
    if (p.tvlUsd !== null) {
      addRange("market.poolTvlUsd", p.tvlUsd, 0, 1e12, {
        source: ds.SOURCE, sourceUrl: p.sourceUrl, maxAgeMs: fresh.poolMs
      });
    } else {
      errors.push({ source: ds.SOURCE, endpoint: p.sourceUrl, message: "Pool TVL missing from the DexScreener pair", at: nowIso, affects: ["market.poolTvlUsd"] });
    }
    if (p.volume24hUsd !== null) {
      addRange("market.poolVolume24hUsd", p.volume24hUsd, 0, 1e12, {
        source: ds.SOURCE, sourceUrl: p.sourceUrl, maxAgeMs: fresh.poolMs
      });
    } else {
      errors.push({ source: ds.SOURCE, endpoint: p.sourceUrl, message: "24h volume missing from the DexScreener pair", at: nowIso, affects: ["market.poolVolume24hUsd"] });
    }
    if (p.priceChange24h !== null) {
      addRange("market.poolPriceChange24h", p.priceChange24h, -10, 10, {
        source: ds.SOURCE, sourceUrl: p.sourceUrl, maxAgeMs: fresh.poolMs
      });
    } else {
      errors.push({ source: ds.SOURCE, endpoint: p.sourceUrl, message: "24h price change missing from the DexScreener pair", at: nowIso, affects: ["market.poolPriceChange24h"] });
    }
    if (p.venueFallback) {
      warnings.push({
        code: "venue-fallback",
        message: "No Orca " + cfg.venue.baseSymbol + "/" + cfg.venue.quoteSymbol +
          " pool found. Using " + p.dexId + " pool " + p.pairAddress + "."
      });
    }
  }

  if (pool.ok && pool.value.pairAddress) {
    const p = pool.value;
    const feeR = await run(
      "orca.pool",
      () => orca.fetchPoolFee(http, p.pairAddress, cfg.services.orca),
      errors, nowIso
    );
    if (feeR.ok) {
      addRange("market.poolFeeTier", feeR.value.feeRate, 0, limits.maxFeeTier, {
        source: orca.SOURCE, sourceUrl: feeR.value.sourceUrl, maxAgeMs: fresh.poolMs
      });
      if (p.volume24hUsd !== null && p.tvlUsd !== null && p.tvlUsd > 0) {
        try {
          addRange("market.poolFeePerDay", poolFeePerDay(p.volume24hUsd, feeR.value.feeRate, p.tvlUsd), 0, 1, {
            source: "Derived: volume x fee tier / TVL",
            sourceUrl: feeR.value.sourceUrl,
            maxAgeMs: fresh.poolMs,
            note: "Pool-wide fee yield, not the concentrated position's share."
          });
        } catch (err) {
          errors.push({
            source: "orca.pool",
            endpoint: feeR.value.sourceUrl,
            message: err.message,
            at: nowIso,
            affects: ["market.poolFeePerDay"]
          });
        }
      } else {
        errors.push({
          source: "orca.pool",
          endpoint: feeR.value.sourceUrl,
          message: "Pool fee yield not derived: 24h volume or TVL unavailable",
          at: nowIso,
          affects: ["market.poolFeePerDay"]
        });
      }
    }
  } else if (pool.ok) {
    warnings.push({ code: "no-pool-address", message: "Pool address missing; fee tier not attempted." });
  } else {
    warnings.push({ code: "no-pool", message: "Pool lookup failed; fee tier not attempted." });
  }

  addText("market.asOf", nowIso, { source: "Snapshot", sourceUrl: null, maxAgeMs: null });

  // Carry every failed path forward as stale, so a refresh error cannot make
  // a value disappear or quietly turn into a mock value.
  const previousFields = deps.previous && deps.previous.fields ? deps.previous.fields : {};
  LIVE_PATHS.forEach((path) => {
    if (fields[path]) return;
    const prev = previousFields[path];
    if (!prev || prev.value === undefined || prev.value === null) return;
    const related = errors.filter((e) => (e.affects || []).indexOf(path) >= 0);
    const reason = related.length
      ? related.map((e) => e.message).join(" | ")
      : "Source did not return this field this refresh.";
    fields[path] = {
      path,
      value: prev.value,
      status: "stale",
      source: prev.source || "Previous snapshot",
      sourceUrl: prev.sourceUrl || null,
      fetchedAt: prev.fetchedAt || (deps.previous && deps.previous.generatedAt) || nowIso,
      maxAgeMs: prev.maxAgeMs === undefined ? null : prev.maxAgeMs,
      note: "Last successful value carried forward. " + reason
    };
  });

  const snapshot = {
    schema: cfg.schema,
    generatedAt: nowIso,
    venue: pool.ok ? {
      chain: cfg.venue.chain,
      dex: pool.value.dexId,
      pair: pool.value.baseSymbol + "/" + pool.value.quoteSymbol,
      poolAddress: pool.value.pairAddress,
      sourceUrl: pool.value.sourceUrl
    } : (deps.previous && deps.previous.venue) || null,
    fields,
    errors,
    warnings
  };
  return snapshot;
}

module.exports = { collect };
