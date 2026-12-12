"use strict";

/* DexScreener public pairs API. No key.
   Gives pool identity, prices, liquidity and 24h volume. */

const { num, positive, nonNegative } = require("../derive");

const SOURCE = "DexScreener token pairs";

function pairsFrom(payload) {
  if (!payload || !Array.isArray(payload.pairs)) return [];
  return payload.pairs;
}

function upper(value) {
  // DexScreener pads some token symbols with a trailing space ("Fartcoin "),
  // which silently dropped the real Orca FARTCOIN/SOL pool ($400k TVL) and
  // let a $537 fallback pool win. Trim before comparing.
  return String(value === null || value === undefined ? "" : value).trim().toUpperCase();
}

function aliases(primary, list) {
  return [primary].concat(list || []).map(upper);
}

function isBase(symbol, cfg) {
  return aliases(cfg.venue.baseSymbol, cfg.venue.baseAliases).indexOf(upper(symbol)) >= 0;
}

function isQuote(symbol, cfg) {
  return aliases(cfg.venue.quoteSymbol, cfg.venue.quoteAliases).indexOf(upper(symbol)) >= 0;
}

function dexRank(pair, cfg) {
  const preferred = upper(cfg.venue.dex);
  const fallbacks = (cfg.venue.fallbackDexes || []).map(upper);
  const dex = upper(pair.dexId);
  if (dex === preferred) return 0;
  const fallbackIndex = fallbacks.indexOf(dex);
  if (fallbackIndex >= 0) return 1 + fallbackIndex;
  return 100;
}

/* Pick the Orca FARTCOIN/SOL pool. A fallback venue is allowed but the
   collector records a warning, so the page never claims Orca silently. */
function pickPool(pairs, cfg) {
  const candidates = pairs.filter((pair) => {
    if (!pair || upper(pair.chainId) !== upper(cfg.venue.chain)) return false;
    const a = upper(pair.baseToken && pair.baseToken.symbol);
    const b = upper(pair.quoteToken && pair.quoteToken.symbol);
    const oriented = (isBase(a, cfg) && isQuote(b, cfg)) || (isQuote(a, cfg) && isBase(b, cfg));
    if (!oriented) return false;
    const usd = Number(pair.priceUsd);
    const native = Number(pair.priceNative);
    return Number.isFinite(usd) && usd > 0 && Number.isFinite(native) && native > 0;
  });
  if (!candidates.length) return null;
  candidates.sort((a, b) => {
    const rank = dexRank(a, cfg) - dexRank(b, cfg);
    if (rank !== 0) return rank;
    const la = Number(a.liquidity && a.liquidity.usd);
    const lb = Number(b.liquidity && b.liquidity.usd);
    return (Number.isFinite(lb) ? lb : 0) - (Number.isFinite(la) ? la : 0);
  });
  return candidates[0];
}

/* Normalise FARTCOIN/SOL and SOL/FARTCOIN orientations into the same
   pool-side fields: FART USD, SOL USD, and the FART/SOL ratio. */
function normalizePair(pair, cfg) {
  if (!pair) throw new Error("normalizePair: no pair");
  const pairBase = upper(pair.baseToken && pair.baseToken.symbol);
  const pairQuote = upper(pair.quoteToken && pair.quoteToken.symbol);
  const priceUsd = positive(pair.priceUsd, "priceUsd");
  const priceNative = positive(pair.priceNative, "priceNative");

  let baseUsd;
  let quoteUsd;
  let ratio;
  if (isBase(pairBase, cfg) && isQuote(pairQuote, cfg)) {
    baseUsd = priceUsd;
    quoteUsd = priceUsd / priceNative;
    ratio = priceNative;
  } else if (isQuote(pairBase, cfg) && isBase(pairQuote, cfg)) {
    quoteUsd = priceUsd;
    baseUsd = priceUsd / priceNative;
    ratio = 1 / priceNative;
  } else {
    throw new Error("normalizePair: pair is not " + cfg.venue.baseSymbol + "/" + cfg.venue.quoteSymbol);
  }

  const tvl = pair.liquidity && pair.liquidity.usd !== undefined
    ? nonNegative(pair.liquidity.usd, "liquidity.usd")
    : null;
  const volume = pair.volume && pair.volume.h24 !== undefined
    ? nonNegative(pair.volume.h24, "volume.h24")
    : null;
  const change = pair.priceChange && pair.priceChange.h24 !== undefined
    ? num(pair.priceChange.h24, "priceChange.h24") / 100
    : null;

  return {
    dexId: pair.dexId || null,
    pairAddress: pair.pairAddress || null,
    name: pairBase + "/" + pairQuote,
    baseSymbol: pairBase,
    quoteSymbol: pairQuote,
    baseUsd,
    quoteUsd,
    ratio,
    tvlUsd: tvl,
    volume24hUsd: volume,
    priceChange24h: change,
    pairCreatedAt: pair.pairCreatedAt || null,
    url: pair.url || null
  };
}

async function fetchTokenPairs(http, baseUrl, mint) {
  const payload = await http(baseUrl + "/tokens/" + encodeURIComponent(mint), { method: "GET" });
  return pairsFrom(payload);
}

async function searchPairs(http, baseUrl, query) {
  const payload = await http(baseUrl + "/search?q=" + encodeURIComponent(query), { method: "GET" });
  return pairsFrom(payload);
}

async function findPool(http, cfg) {
  const baseUrl = cfg.services.dexscreener;
  const query = cfg.venue.baseSymbol;
  let pairs = [];
  let sourceUrl = baseUrl + "/tokens/" + encodeURIComponent(cfg.venue.baseMint);

  try {
    pairs = await fetchTokenPairs(http, baseUrl, cfg.venue.baseMint);
  } catch (err) {
    pairs = [];
  }

  let pick = pickPool(pairs, cfg);

  // The token endpoint returns a limited set of pairs. If it did not surface
  // the preferred venue, search once and merge before falling back.
  if (!pick || dexRank(pick, cfg) > 0) {
    try {
      const searched = await searchPairs(http, baseUrl, query);
      sourceUrl = baseUrl + "/search?q=" + encodeURIComponent(query);
      const merged = pickPool(searched.concat(pairs), cfg);
      if (merged) pick = merged;
    } catch (err) {
      if (!pick) throw err;
    }
  }

  if (!pick) throw new Error("No " + cfg.venue.baseSymbol + "/" + cfg.venue.quoteSymbol + " pool on " + cfg.venue.chain);

  const normalized = normalizePair(pick, cfg);
  normalized.sourceUrl = pick.pairAddress
    ? baseUrl + "/pairs/" + encodeURIComponent(cfg.venue.chain) + "/" + encodeURIComponent(pick.pairAddress)
    : sourceUrl;
  normalized.venueFallback = upper(pick.dexId) !== upper(cfg.venue.dex);
  return normalized;
}

module.exports = {
  SOURCE,
  pairsFrom,
  pickPool,
  normalizePair,
  findPool
};
