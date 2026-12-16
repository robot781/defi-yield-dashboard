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
/* Warn when DexScreener's pair ratio disagrees with the Orca pool's own
   on-chain price by more than this. The on-chain ratio is always the one used. */
const MAX_POOL_PRICE_DIVERGENCE = 0.05;

async function run(label, fn, errors, nowIso, affectsOverride) {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    errors.push({
      source: label,
      endpoint: null,
      message: err.message,
      at: nowIso,
      affects: affectsOverride || AFFECTS[label] || []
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

  /* Pool mark from the pool's own on-chain price, not from the aggregator's
     pair quote. DexScreener keeps the quote-token USD value; the base/quote
     ratio comes from the Orca pool object (fail closed if it is missing or
     the pool tokens do not match the configured mints). */
  function poolMark(label, venue, picked, orcaRun, basePath, quotePath) {
    if (!orcaRun || !orcaRun.ok) return null;
    let ratio;
    try {
      ratio = orca.orientPoolPrice(orcaRun.value.poolPrice, venue.baseMint, venue.quoteMint);
    } catch (err) {
      errors.push({
        source: orca.SOURCE,
        endpoint: orcaRun.value.sourceUrl || null,
        message: label + ": " + err.message,
        at: nowIso,
        affects: [basePath, quotePath]
      });
      return null;
    }
    const quoteUsd = picked.quoteUsd;
    const baseUsd = ratio * quoteUsd;
    if (picked.ratio && Math.abs(picked.ratio - ratio) / ratio > MAX_POOL_PRICE_DIVERGENCE) {
      const dev = Math.abs(picked.ratio - ratio) / ratio * 100;
      warnings.push({
        code: "pool-price-divergence",
        message: label + ": DexScreener pair ratio " + picked.ratio + " is " + dev.toFixed(1) +
          "% away from the Orca on-chain pool ratio " + ratio + ". Using the on-chain pool price."
      });
    }
    return {
      baseUsd,
      quoteUsd,
      ratio,
      baseSource: orca.SOURCE + " pool price x " + ds.SOURCE + " quote USD",
      baseSourceUrl: orcaRun.value.sourceUrl || picked.sourceUrl || null,
      note: "Pool ratio from the Orca pool on-chain price; DexScreener pair ratio ignored."
    };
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

  const extraCoins = (cfg.coins || []).filter((c) => !c.legacy && c.fields);
  const extraTasks = extraCoins.map((coin) => {
    const f = coin.fields;
    const coinVenue = {
      chain: cfg.venue.chain,
      dex: cfg.venue.dex,
      baseSymbol: coin.symbol,
      quoteSymbol: coin.quoteSymbol,
      baseAliases: coin.baseAliases,
      quoteAliases: coin.quoteAliases,
      baseMint: coin.baseMint,
      quoteMint: coin.quoteMint,
      fallbackDexes: cfg.venue.fallbackDexes
    };
    const coinCfg = Object.assign({}, cfg, { venue: coinVenue });
    const pool = run(
      "dexscreener.pool." + coin.id,
      () => ds.findPool(http, coinCfg),
      errors, nowIso, [f.baseUsd, f.quoteUsd]
    );
    const funding = run(
      "hyperliquid.funding." + coin.id,
      () => hl.fetchFundingHistory(
        http, infoUrl, coin.hlCoin,
        now - cfg.hyperliquid.fundingHistoryDays * DAY, now
      ),
      errors, nowIso, [f.fundingApr7d]
    );
    return Promise.all([pool, funding]).then(([p, fu]) => ({ coin, venue: coinVenue, pool: p, funding: fu }));
  });

  const [meta, funding, fartCandles, solCandles, pool, extras] = await Promise.all([
    metaR, fundingR, fartCandleR, solCandleR, poolR, Promise.all(extraTasks)
  ]);

  const legacyVenue = {
    baseSymbol: cfg.venue.baseSymbol,
    quoteSymbol: cfg.venue.quoteSymbol,
    baseMint: cfg.venue.baseMint,
    quoteMint: cfg.venue.quoteMint
  };
  const orcaTargets = [];
  if (pool.ok && pool.value.pairAddress) {
    orcaTargets.push({
      key: "fart-sol",
      address: pool.value.pairAddress,
      affects: ["market.fartUsd", "market.solUsd", "market.poolFeeTier", "market.poolFeePerDay"]
    });
  }
  for (const ex of extras) {
    if (ex.pool.ok && ex.pool.value.pairAddress) {
      orcaTargets.push({
        key: ex.coin.id,
        address: ex.pool.value.pairAddress,
        affects: [ex.coin.fields.baseUsd, ex.coin.fields.quoteUsd]
      });
    }
  }
  const orcaResults = {};
  await Promise.all(orcaTargets.map(async (t) => {
    const label = t.key === "fart-sol" ? "orca.pool" : "orca.pool." + t.key;
    orcaResults[t.key] = await run(
      label,
      () => orca.fetchPoolFee(http, t.address, cfg.services.orca),
      errors, nowIso, t.affects
    );
  }));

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
      addRange("market.hlFartMaxLeverage", fart.maxLeverage, 1, 100, {
        source: hl.SOURCE, sourceUrl: infoUrl, maxAgeMs: fresh.markMs,
        note: "Perp max leverage from the Hyperliquid meta universe. Maintenance margin is 0.5 / maxLeverage."
      });
    } catch (err) {
      errors.push({
        source: "hyperliquid.meta",
        endpoint: infoUrl,
        message: err.message,
        at: nowIso,
        affects: ["market.hlFartUsd", "market.hlFundingHourly", "market.fundingAprCurrent", "market.hlFartMaxLeverage"]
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

  for (const ex of extras) {
    const coin = ex.coin;
    const f = coin.fields;
    if (meta.ok) {
      try {
        const ctx = hl.perp(meta.value, coin.hlCoin);
        addRange(f.hlBaseUsd, ctx.markPx, limits.minPrice, 1e6, {
          source: hl.SOURCE, sourceUrl: infoUrl, maxAgeMs: fresh.markMs
        });
        addRange(f.hlFundingHourly, ctx.funding, -0.01, 0.01, {
          source: hl.SOURCE, sourceUrl: infoUrl, maxAgeMs: fresh.markMs
        });
        addRange(f.fundingAprCurrent, annualizeFunding(ctx.funding), limits.minFundingApr, limits.maxFundingApr, {
          source: hl.SOURCE, sourceUrl: infoUrl, maxAgeMs: fresh.markMs
        });
        if (f.hlMaxLeverage) {
          addRange(f.hlMaxLeverage, ctx.maxLeverage, 1, 100, {
            source: hl.SOURCE, sourceUrl: infoUrl, maxAgeMs: fresh.markMs,
            note: "Perp max leverage from the Hyperliquid meta universe. Maintenance margin is 0.5 / maxLeverage."
          });
        }
      } catch (err) {
        const affects = [f.hlBaseUsd, f.hlFundingHourly, f.fundingAprCurrent];
        if (f.hlMaxLeverage) affects.push(f.hlMaxLeverage);
        errors.push({
          source: "hyperliquid.meta",
          endpoint: infoUrl,
          message: coin.hlCoin + ": " + err.message,
          at: nowIso,
          affects
        });
      }
    }
    if (ex.funding.ok) {
      try {
        addRange(f.fundingApr7d, meanFundingApr(ex.funding.value), limits.minFundingApr, limits.maxFundingApr, {
          source: hl.FUNDING_SOURCE, sourceUrl: infoUrl, maxAgeMs: fresh.fundingMs
        });
      } catch (err) {
        errors.push({
          source: "hyperliquid.funding." + coin.id,
          endpoint: infoUrl,
          message: err.message,
          at: nowIso,
          affects: [f.fundingApr7d]
        });
      }
    }
    if (ex.pool.ok) {
      const p = ex.pool.value;
      const mark = poolMark(coin.id, ex.venue, p, orcaResults[coin.id], f.baseUsd, f.quoteUsd);
      if (mark) {
        addRange(f.baseUsd, mark.baseUsd, limits.minPrice, 1e6, {
          source: mark.baseSource, sourceUrl: mark.baseSourceUrl, maxAgeMs: fresh.poolMs, note: mark.note
        });
        addRange(f.quoteUsd, mark.quoteUsd, limits.minPrice, 1e6, {
          source: ds.SOURCE, sourceUrl: p.sourceUrl, maxAgeMs: fresh.poolMs
        });
      }
      if (p.venueFallback) {
        warnings.push({
          code: "venue-fallback",
          message: "No Orca " + coin.symbol + "/" + coin.quoteSymbol +
            " pool found. Using " + p.dexId + " pool " + p.pairAddress + "."
        });
      }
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
    const mark = poolMark("fart-sol", legacyVenue, p, orcaResults["fart-sol"], "market.fartUsd", "market.solUsd");
    if (mark) {
      addRange("market.fartUsd", mark.baseUsd, limits.minPrice, 1e6, {
        source: mark.baseSource, sourceUrl: mark.baseSourceUrl, maxAgeMs: fresh.poolMs, note: mark.note
      });
      addRange("market.solUsd", mark.quoteUsd, limits.minPrice, 1e6, {
        source: ds.SOURCE, sourceUrl: p.sourceUrl, maxAgeMs: fresh.poolMs
      });
    }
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
    const feeR = orcaResults["fart-sol"];
    if (feeR && feeR.ok) {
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
