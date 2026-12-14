"use strict";

/* One scanner refresh.

   Universe: Hyperliquid perps that are not delisted, have open interest and
   enough 24h volume. For each one, DexScreener search finds its Solana token
   and concentrated pools. Orca, Raydium and Meteora APIs supply the fee tier
   and a second read of TVL and volume. Hyperliquid daily candles supply the
   trend.

   A failed token is recorded and skipped. A failed pool falls back to
   DexScreener data with a missing fee tier. No value is invented. */

const hl = require("./sources/hyperliquid");
const ds = require("./sources/dexscreener");
const orca = require("./sources/orca");
const raydium = require("./sources/raydium");
const meteora = require("./sources/meteora");
const derive = require("./derive");

const DAY = 24 * 60 * 60 * 1000;

function finite(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function positiveOrNull(value) {
  const n = finite(value);
  return n !== null && n > 0 ? n : null;
}

/* Prefer the DEX API's richer number when it is usable, then DexScreener. */
function pickUsd(primary, fallback) {
  const p = positiveOrNull(primary);
  if (p !== null) return p;
  const f = positiveOrNull(fallback);
  return f === null ? 0 : f;
}

function poolSourceName(dex) {
  if (dex === "orca") return orca.SOURCE;
  if (dex === "raydium") return raydium.SOURCE;
  if (dex === "meteora") return meteora.SOURCE;
  return null;
}

function emptySnapshot(cfg, nowIso, errors) {
  return {
    schema: cfg.schema,
    generatedAt: nowIso,
    universe: { hlPerps: 0, delisted: 0, eligible: 0, tokensWithPools: 0, rows: 0, excluded: 0 },
    thresholds: thresholdsOf(cfg),
    rows: [],
    excluded: { counts: {}, samples: [] },
    errors,
    warnings: []
  };
}

function thresholdsOf(cfg) {
  return {
    minHlDayVolumeUsd: cfg.hyperliquid.minDayVolumeUsd,
    minPoolTvlUsd: cfg.filters.minPoolTvlUsd,
    minPoolVolume24hUsd: cfg.filters.minPoolVolume24hUsd,
    maxVolumeToTvl: cfg.filters.maxVolumeToTvl,
    dying30d: cfg.trend.dying30d,
    crash7d: cfg.trend.crash7d,
    dyingDrawdown90d: cfg.trend.dyingDrawdown90d,
    shortLeverage: cfg.risk.shortLeverage,
    maintenanceMarginRule: "0.5 / maxLeverage"
  };
}

function skipName(name, cfg) {
  const needles = cfg.universe.skipNameContains || [];
  return needles.some((n) => String(name).indexOf(n) >= 0);
}

async function enrichPool(http, cfg, pool, fetchedAt) {
  if (pool.dex === "orca") return orca.fetchPool(http, cfg.orca.baseUrl, pool.address, fetchedAt);
  if (pool.dex === "raydium") return raydium.fetchPool(http, cfg.raydium.baseUrl, pool.address, fetchedAt);
  if (pool.dex === "meteora") return meteora.fetchPool(http, cfg.meteora.baseUrl, pool.address, fetchedAt);
  throw new Error("unknown pool family: " + pool.dex);
}

async function collect(cfg, deps = {}) {
  if (!deps.http) throw new Error("collect: deps.http is required");
  const http = deps.http;
  const now = deps.now ? deps.now() : Date.now();
  const nowIso = new Date(now).toISOString();
  const log = deps.log || function () {};
  const errors = [];
  const warnings = [];
  const excluded = [];
  const rows = [];
  let preFilteredDex = 0;

  function skip(token, reason, extra) {
    excluded.push(Object.assign({ token, reason }, extra || {}));
  }

  // 1. Hyperliquid universe.
  let meta;
  try {
    const payload = await http(cfg.hyperliquid.infoUrl, {
      method: "POST",
      body: { type: "metaAndAssetCtxs" }
    });
    meta = hl.parseMetaAndAssetCtxs(payload);
  } catch (err) {
    errors.push({ source: "hyperliquid.meta", endpoint: cfg.hyperliquid.infoUrl, message: err.message, at: nowIso });
    return emptySnapshot(cfg, nowIso, errors);
  }

  const all = Object.keys(meta).map((k) => meta[k]);
  const delisted = all.filter((a) => a.isDelisted).length;
  let universe = all.filter((a) =>
    !a.isDelisted &&
    a.markPx > 0 &&
    a.dayNtlVlm !== null && a.dayNtlVlm >= cfg.hyperliquid.minDayVolumeUsd &&
    a.openInterestUsd !== null && a.openInterestUsd > 0 &&
    !skipName(a.name, cfg) &&
    String(a.name).trim().length >= 2
  );
  if (Array.isArray(deps.onlyTokens) && deps.onlyTokens.length) {
    const wanted = deps.onlyTokens.map((s) => String(s).trim().toUpperCase());
    universe = universe.filter((a) => wanted.indexOf(String(a.name).toUpperCase()) >= 0);
  }
  if (deps.limit && deps.limit > 0) {
    // Sort before slicing so --limit N means the top N by 24h volume, not the
    // first N in the meta universe order.
    universe = universe.slice().sort((a, b) => (b.dayNtlVlm || 0) - (a.dayNtlVlm || 0)).slice(0, deps.limit);
  } else {
    universe = universe.slice().sort((a, b) => (b.dayNtlVlm || 0) - (a.dayNtlVlm || 0));
  }

  log("HL universe: " + all.length + " perps, " + delisted + " delisted, " + universe.length + " scanned");

  const referenceTokens = (cfg.universe.referenceTokens || []).map((s) => String(s).toUpperCase());
  const knownMints = cfg.universe.knownMints || {};

  // 2. Per token: one search, one candle call, then the pools.
  for (let i = 0; i < universe.length; i++) {
    const coin = universe[i];
    const symbol = coin.name;
    const label = "[" + (i + 1) + "/" + universe.length + "] " + symbol;

    const aliases = cfg.universe.tokenAliases ? cfg.universe.tokenAliases[symbol] : null;
    const queries = [symbol].concat(aliases || []).filter((q, i, all) => all.indexOf(q) === i);
    let pairs = [];
    const searchFailures = [];
    for (const query of queries) {
      try {
        pairs = pairs.concat(await ds.search(http, cfg.dexscreener.baseUrl, query));
      } catch (err) {
        searchFailures.push({ query, message: err.message });
      }
    }
    if (searchFailures.length === queries.length) {
      searchFailures.forEach((f) => {
        errors.push({ source: "dexscreener.search", token: symbol, query: f.query, message: f.message, at: nowIso });
      });
      skip(symbol, "DexScreener search failed");
      log(label + " search failed");
      continue;
    }
    // An alias query is a bonus. If the main symbol search worked, a failed
    // alias is a warning, not a source error.
    searchFailures.forEach((f) => {
      warnings.push({ code: "search-alias", token: symbol, query: f.query, message: f.message, at: nowIso });
    });
    // Merging a symbol search and alias searches can return the same pair twice.
    const seenPairs = new Set();
    pairs = pairs.filter((pair) => {
      const key = pair && pair.pairAddress;
      if (!key) return true;
      if (seenPairs.has(key)) return false;
      seenPairs.add(key);
      return true;
    });

    const candidate = ds.candidatePools(pairs, {
      tokenSymbol: symbol,
      aliases,
      quoteSymbols: cfg.universe.quoteSymbols,
      knownMint: knownMints[symbol] || null,
      maxPools: cfg.filters.maxPoolsPerToken,
      minTvlUsd: cfg.filters.minPoolTvlUsd,
      minVolumeUsd: cfg.filters.minPoolVolume24hUsd,
      referencePriceUsd: coin.markPx
    });
    if (candidate && candidate.preFiltered) preFilteredDex += candidate.preFiltered;
    if (!candidate || !candidate.pools.length) {
      skip(symbol, candidate && candidate.reason ? candidate.reason : "no Solana Orca/Raydium CLMM/Meteora DLMM pool", {
        priceRatio: candidate && candidate.priceRatio !== undefined ? candidate.priceRatio : null
      });
      log(label + " " + (candidate && candidate.reason ? candidate.reason : "no pool"));
      continue;
    }

    // Token identity check: a same-symbol copy usually trades far from the
    // perp. The candidate picker already keeps 0.8x to 1.25x; this is the
    // final guard on the deepest kept pool.
    const deepest = candidate.pools.slice().sort((a, b) => (b.tvlUsd || 0) - (a.tvlUsd || 0))[0];
    if (deepest && deepest.priceUsd && Number.isFinite(deepest.priceUsd) && coin.markPx > 0) {
      const ratio = deepest.priceUsd / coin.markPx;
      if (ratio < ds.IDENTITY_BAND.min || ratio > ds.IDENTITY_BAND.max) {
        skip(symbol, "price mismatch vs HL mark", {
          dex: deepest.dex,
          pool: deepest.address,
          poolPriceUsd: deepest.priceUsd,
          hlMarkPx: coin.markPx,
          priceRatio: ratio
        });
        log(label + " price mismatch " + deepest.priceUsd + " vs " + coin.markPx);
        continue;
      }
    }

    let trend = null;
    try {
      const candles = await hl.fetchCandles(
        http, cfg.hyperliquid.infoUrl, symbol,
        cfg.hyperliquid.candleInterval, cfg.hyperliquid.candleDays, now
      );
      trend = derive.computeTrend(candles, cfg.trend);
    } catch (err) {
      warnings.push({ code: "candles", token: symbol, message: err.message, at: nowIso });
    }

    const fundingApr = derive.annualizeFunding(coin.funding);
    const leverageAvailable = coin.maxLeverage !== null && coin.maxLeverage >= cfg.risk.shortLeverage;
    let maintenanceMargin = null;
    let liqDistance = null;
    try {
      if (coin.maxLeverage !== null && coin.maxLeverage > 0) {
        maintenanceMargin = derive.maintenanceMarginFor(coin.maxLeverage);
      }
      if (leverageAvailable && maintenanceMargin !== null) {
        liqDistance = derive.shortLiquidationDistance(cfg.risk.shortLeverage, maintenanceMargin);
      }
    } catch (err) {
      warnings.push({ code: "liquidation", token: symbol, message: err.message, at: nowIso });
    }
    const sigma1d = trend && trend.vol30d !== null ? derive.sigmaDaily(trend.vol30d) : null;
    const bufferSigma = liqDistance !== null && sigma1d !== null && sigma1d > 0
      ? derive.bufferSigmas(liqDistance, sigma1d)
      : null;
    const move2sigma = sigma1d !== null ? derive.moveAtSigmas(sigma1d, 2) : null;

    let tokenRows = 0;
    for (const pool of candidate.pools) {
      let enriched = null;
      let enrichError = null;
      try {
        enriched = await enrichPool(http, cfg, pool, nowIso);
      } catch (err) {
        enrichError = err;
        warnings.push({
          code: "pool-api",
          token: symbol,
          pool: pool.address,
          dex: pool.dex,
          message: err.message,
          at: nowIso
        });
      }

      if (enriched && enriched.concentrated === false) {
        skip(symbol, "not a concentrated pool", { dex: pool.dex, pool: pool.address });
        continue;
      }

      const tvlUsd = pickUsd(enriched && enriched.tvlUsd, pool.tvlUsd);
      const volume24hUsd = pickUsd(enriched && enriched.volume24hUsd, pool.volume24hUsd);
      const feeTier = enriched && enriched.feeTier !== null && enriched.feeTier !== undefined
        ? finite(enriched.feeTier)
        : null;

      if (!(tvlUsd >= cfg.filters.minPoolTvlUsd)) {
        skip(symbol, "TVL below floor", { dex: pool.dex, pool: pool.address, tvlUsd });
        continue;
      }
      if (!(volume24hUsd >= cfg.filters.minPoolVolume24hUsd)) {
        skip(symbol, "24h volume below floor", { dex: pool.dex, pool: pool.address, volume24hUsd });
        continue;
      }

      let score;
      try {
        score = derive.scorePool(volume24hUsd, tvlUsd);
      } catch (err) {
        skip(symbol, "score not computable", { dex: pool.dex, pool: pool.address, detail: err.message });
        continue;
      }
      if (derive.isWashScore(score, cfg.filters.maxVolumeToTvl)) {
        skip(symbol, "wash filter: volume/TVL above " + cfg.filters.maxVolumeToTvl + "x", {
          dex: pool.dex,
          pool: pool.address,
          tvlUsd,
          volume24hUsd,
          score
        });
        continue;
      }

      let impliedFeeApr = null;
      if (feeTier !== null) {
        try {
          impliedFeeApr = derive.feeApr(volume24hUsd, feeTier, tvlUsd);
        } catch (err) {
          warnings.push({ code: "fee-apr", token: symbol, pool: pool.address, message: err.message, at: nowIso });
        }
      } else if (!enrichError) {
        warnings.push({
          code: "fee-tier",
          token: symbol,
          pool: pool.address,
          dex: pool.dex,
          message: "fee tier missing from " + poolSourceName(pool.dex),
          at: nowIso
        });
      }

      const flags = [];
      if (referenceTokens.indexOf(String(symbol).toUpperCase()) >= 0) flags.push("reference");
      if (trend && trend.flag === "dying") flags.push("dying");
      if (feeTier === null) flags.push("fee-missing");
      if (!trend || trend.flag === "unknown") flags.push("trend-unknown");
      if (!leverageAvailable) flags.push("leverage-below-3x");

      const notes = [];
      if (!trend) notes.push("No Hyperliquid candle history; price trend is unknown.");
      else if (trend.flag === "unknown") {
        notes.push("Only " + trend.samples + " daily candles; too short for the 30d trend window.");
      }
      if (trend && trend.samples < 90) {
        notes.push("Drawdown uses the " + trend.samples + "-day available history, not a full 90 days.");
      }
      if (!leverageAvailable) {
        notes.push("Hyperliquid max leverage is " + (coin.maxLeverage === null ? "unknown" : coin.maxLeverage + "x") +
          "; a 3x short is not available on this market.");
      }
      if (feeTier === null) notes.push("Fee tier unavailable; implied fee APR not computed.");
      if (enrichError) notes.push("Pool API failed; TVL and volume fall back to DexScreener.");

      rows.push({
        token: symbol,
        mint: candidate.mint,
        hl: {
          markPx: coin.markPx,
          fundingHourly: coin.funding,
          fundingApr,
          fundingTone: derive.fundingTone(fundingApr),
          openInterestUsd: coin.openInterestUsd,
          dayNtlVlmUsd: coin.dayNtlVlm,
          maxLeverage: coin.maxLeverage,
          szDecimals: coin.szDecimals
        },
        trend: trend ? {
          flag: trend.flag,
          samples: trend.samples,
          historyDays: trend.historyDays === undefined ? trend.samples : trend.historyDays,
          change7d: trend.change7d,
          change30d: trend.change30d,
          drawdown90d: trend.drawdown90d,
          vol30d: trend.vol30d,
          lastClose: trend.lastClose,
          high: trend.high
        } : null,
        pool: {
          dex: pool.dex,
          dexId: pool.dexId,
          name: candidate.symbol + "/" + pool.quoteSymbol,
          address: pool.address,
          baseMint: pool.baseMint,
          quoteSymbol: pool.quoteSymbol,
          quoteMint: pool.quoteMint,
          tvlUsd,
          volume24hUsd,
          feeTier,
          feeTierStatus: feeTier === null ? "missing" : "live",
          feeTierSource: feeTier === null ? null : poolSourceName(pool.dex),
          liquidityUsd: tvlUsd,
          liquidityBasis: "tvl",
          liquidityNote: "Total pool TVL. Free APIs do not expose in-range liquidity in USD.",
          score,
          feeApr: impliedFeeApr,
          volToTvl: score,
          priceUsd: pool.priceUsd,
          priceRatioVsHl: candidate.priceRatio,
          priceChange24h: pool.priceChange24h,
          labels: pool.labels,
          sourceUrl: enriched && enriched.sourceUrl ? enriched.sourceUrl : pool.sourceUrl,
          pairUrl: pool.url,
          fetchedAt: enriched && enriched.fetchedAt ? enriched.fetchedAt : nowIso,
          enrichError: enrichError ? enrichError.message : null
        },
        risk: {
          shortLeverage: cfg.risk.shortLeverage,
          maxLeverage: coin.maxLeverage,
          maintenanceMargin,
          leverageAvailable,
          liquidationDistance: liqDistance,
          sigma1d,
          bufferSigmas: bufferSigma,
          move2sigma1d: move2sigma
        },
        flags,
        notes
      });
      tokenRows += 1;
    }

    log(label + " " + tokenRows + " row(s), trend " + (trend ? trend.flag : "unknown"));
  }

  rows.sort((a, b) =>
    (b.pool.score - a.pool.score) ||
    ((b.pool.feeApr === null ? -1 : b.pool.feeApr) - (a.pool.feeApr === null ? -1 : a.pool.feeApr)) ||
    (b.pool.tvlUsd - a.pool.tvlUsd)
  );
  rows.forEach((row, index) => { row.rank = index + 1; });

  const counts = {};
  excluded.forEach((e) => { counts[e.reason] = (counts[e.reason] || 0) + 1; });
  if (preFilteredDex > 0) counts["pool below floor on DexScreener"] = preFilteredDex;
  const finishedIso = new Date(deps.now ? deps.now() : Date.now()).toISOString();

  return {
    schema: cfg.schema,
    generatedAt: finishedIso,
    universe: {
      hlPerps: all.length,
      delisted,
      eligible: universe.length,
      tokensWithPools: new Set(rows.map((r) => r.token)).size,
      rows: rows.length,
      excluded: excluded.length + preFilteredDex
    },
    thresholds: thresholdsOf(cfg),
    sources: {
      hyperliquid: cfg.hyperliquid.infoUrl,
      dexscreener: cfg.dexscreener.baseUrl,
      orca: cfg.orca.baseUrl,
      raydium: cfg.raydium.baseUrl,
      meteora: cfg.meteora.baseUrl
    },
    rows,
    excluded: {
      counts,
      samples: excluded.slice(0, 25)
    },
    errors,
    warnings
  };
}

module.exports = {
  DAY,
  collect,
  finite,
  positiveOrNull,
  pickUsd,
  poolSourceName,
  thresholdsOf
};
