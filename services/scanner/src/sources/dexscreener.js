"use strict";

/* DexScreener public search API. No key.
   Given a Hyperliquid symbol, find its Solana token and its concentrated pools.
   The token mint is chosen by the Hyperliquid mark: a mint whose best pool
   trades outside 0.8x to 1.25x of the perp is rejected. Tight 0.9x to 1.1x
   matches come first, then the deepest 24h volume. Config can pin a known
   mint. Only Orca whirlpools, Raydium CLMM and Meteora DLMM are kept; a
   Raydium standard AMM is not a concentrated pool and is excluded. Reversed
   pairs (SOL/token) are normalised to the token side. */

const SOURCE = "DexScreener search";

/* A real DEX pool and the Hyperliquid perp can trade a few percent apart.
   A copy token is usually far away: HBAR and KAS copies traded at 0.25x and
   0.50x of the perp. Keep 0.8x to 1.25x, prefer a tight 0.9x to 1.1x match,
   then the deepest 24h volume. */
const IDENTITY_BAND = { min: 0.8, max: 1.25, tightMin: 0.9, tightMax: 1.1 };

function normalizeSymbol(value) {
  return String(value === null || value === undefined ? "" : value).trim().toUpperCase();
}

function labelsOf(pair) {
  const labels = pair && pair.labels;
  if (!Array.isArray(labels)) return [];
  return labels.map((l) => String(l).trim().toUpperCase());
}

/* Map a DexScreener pair to the scanner's pool family, or null. */
function poolKind(pair) {
  if (!pair) return null;
  const dex = String(pair.dexId || "").toLowerCase();
  const labels = labelsOf(pair);
  if (dex === "orca") return "orca";
  if (dex === "raydium") return labels.indexOf("CLMM") >= 0 ? "raydium" : null;
  if (dex === "meteora") {
    if (labels.indexOf("DLMM") >= 0) return "meteora";
    if (labels.indexOf("DAMM") >= 0) return null;
    // Older rows sometimes omit labels. The Meteora API confirms the pool
    // shape before a row is kept.
    return labels.length ? null : "meteora";
  }
  return null;
}

function quoteOk(pair, quotes) {
  const q = normalizeSymbol(pair && pair.quoteToken && pair.quoteToken.symbol);
  return (quotes || []).map(normalizeSymbol).indexOf(q) >= 0;
}

function symbolMatches(pair, tokenSymbol, aliases) {
  const base = normalizeSymbol(pair && pair.baseToken && pair.baseToken.symbol);
  const wanted = [tokenSymbol].concat(aliases || []).map(normalizeSymbol);
  return wanted.indexOf(base) >= 0;
}

function quoteHasSymbol(pair, tokenSymbol, aliases) {
  const quote = normalizeSymbol(pair && pair.quoteToken && pair.quoteToken.symbol);
  const wanted = [tokenSymbol].concat(aliases || []).map(normalizeSymbol);
  return wanted.indexOf(quote) >= 0;
}

function pairTvl(pair) {
  const n = Number(pair && pair.liquidity && pair.liquidity.usd);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function pairVolume(pair) {
  const n = Number(pair && pair.volume && pair.volume.h24);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/* The pair can be token/quote or quote/token. Return the token-side fields,
   always oriented with the token as base. */
function orientationOf(pair, tokenSymbol, aliases, quotes) {
  if (symbolMatches(pair, tokenSymbol, aliases) && quoteOk(pair, quotes)) return "base";
  if (quoteHasSymbol(pair, tokenSymbol, aliases)) {
    const baseSymbol = normalizeSymbol(pair && pair.baseToken && pair.baseToken.symbol);
    if ((quotes || []).map(normalizeSymbol).indexOf(baseSymbol) >= 0) return "quote";
  }
  return null;
}

function inverseChange(change) {
  if (!Number.isFinite(change) || change <= -1) return null;
  return 1 / (1 + change) - 1;
}

function tokenPriceOf(pair, orientation) {
  const priceUsd = Number(pair && pair.priceUsd);
  const priceNative = Number(pair && pair.priceNative);
  if (!Number.isFinite(priceUsd)) return null;
  if (orientation !== "quote") return priceUsd;
  return Number.isFinite(priceNative) && priceNative > 0 ? priceUsd / priceNative : null;
}

function normalizePool(pair, kind, orientation, candidateSymbol) {
  const base = pair.baseToken || {};
  const quote = pair.quoteToken || {};
  const reversed = orientation === "quote";
  const priceNative = Number(pair.priceNative);
  const priceChange = pair.priceChange && Number(pair.priceChange.h24);
  const change = Number.isFinite(priceChange) ? priceChange / 100 : null;
  return {
    address: pair.pairAddress || null,
    dex: kind,
    dexId: pair.dexId || null,
    name: candidateSymbol + "/" + (reversed ? normalizeSymbol(base.symbol) : normalizeSymbol(quote.symbol)),
    labels: labelsOf(pair),
    baseSymbol: candidateSymbol,
    baseMint: reversed ? (quote.address || null) : (base.address || null),
    quoteSymbol: reversed ? normalizeSymbol(base.symbol) : normalizeSymbol(quote.symbol),
    quoteMint: reversed ? (base.address || null) : (quote.address || null),
    tvlUsd: pairTvl(pair),
    volume24hUsd: pairVolume(pair),
    priceUsd: tokenPriceOf(pair, orientation),
    priceNative: Number.isFinite(priceNative) ? priceNative : null,
    priceChange24h: reversed ? inverseChange(change) : change,
    pairCreatedAt: pair.pairCreatedAt || null,
    url: pair.url || null,
    sourceUrl: pair.pairAddress
      ? "https://api.dexscreener.com/latest/dex/pairs/" + String(pair.chainId || "solana") + "/" + pair.pairAddress
      : null
  };
}

/* Pick the token mint and its concentrated pools.

   Symbol search is polluted by copy tokens with fake TVL (a search for "SOL"
   returns several fake SOL mints quoting billions of dollars). Identity is
   therefore anchored on the Hyperliquid mark: a mint group is kept only when
   its highest-volume pool trades within 5x of the perp price. Among matching
   groups the most 24h volume wins, then TVL. A Raydium standard pool counts
   toward identity but is not returned as a row. */
function candidatePools(pairs, opts) {
  const options = opts || {};
  const quotes = options.quoteSymbols || ["SOL", "WSOL", "USDC", "USDT"];
  const knownMint = options.knownMint || null;
  const maxPools = options.maxPools || 3;
  const referencePrice = Number(options.referencePriceUsd);
  const list = Array.isArray(pairs) ? pairs : [];

  const eligible = list
    .map((pair) => {
      if (!pair || String(pair.chainId || "").toLowerCase() !== "solana") return null;
      const orientation = orientationOf(pair, options.tokenSymbol, options.aliases, quotes);
      if (!orientation) return null;
      const reversed = orientation === "quote";
      const mint = reversed
        ? (pair.quoteToken && pair.quoteToken.address)
        : (pair.baseToken && pair.baseToken.address);
      if (!mint) return null;
      if (knownMint && String(mint) !== String(knownMint)) return null;
      const symbol = reversed
        ? normalizeSymbol(pair.quoteToken && pair.quoteToken.symbol)
        : normalizeSymbol(pair.baseToken && pair.baseToken.symbol);
      return { pair, orientation, mint, symbol, price: tokenPriceOf(pair, orientation) };
    })
    .filter(Boolean);
  if (!eligible.length) return null;

  const byMint = new Map();
  for (const item of eligible) {
    const row = byMint.get(item.mint) || {
      mint: item.mint, symbol: item.symbol, tvl: 0, volume: 0, best: null, items: []
    };
    row.tvl += pairTvl(item.pair);
    row.volume += pairVolume(item.pair);
    row.items.push(item);
    if (!row.best || pairVolume(item.pair) > pairVolume(row.best.pair)) row.best = item;
    byMint.set(item.mint, row);
  }

  const groups = Array.from(byMint.values()).map((row) => {
    const price = row.best ? row.best.price : null;
    const ratio = price !== null && Number.isFinite(referencePrice) && referencePrice > 0
      ? price / referencePrice
      : null;
    const inBand = ratio !== null && ratio >= IDENTITY_BAND.min && ratio <= IDENTITY_BAND.max;
    const tight = ratio !== null && ratio >= IDENTITY_BAND.tightMin && ratio <= IDENTITY_BAND.tightMax;
    return Object.assign(row, {
      price,
      priceRatio: ratio,
      priceMatch: ratio === null ? null : inBand,
      tightMatch: tight
    });
  });

  const matched = groups.filter((g) => g.priceMatch !== false);
  if (!matched.length) {
    return {
      mint: null,
      symbol: options.tokenSymbol,
      mintLiquidityUsd: 0,
      pools: [],
      reason: "no token mint trades within " + IDENTITY_BAND.min + "x to " + IDENTITY_BAND.max + "x of the HL mark"
    };
  }
  // Tier: tight price match, then loose band, then no price at all. Inside a
  // tier the deepest 24h volume wins; closeness breaks a volume tie.
  function tier(g) {
    if (g.priceMatch === true && g.tightMatch) return 3;
    if (g.priceMatch === true) return 2;
    if (g.priceMatch === null) return 1;
    return 0;
  }
  matched.sort((a, b) => {
    const td = tier(b) - tier(a);
    if (td !== 0) return td;
    const vd = b.volume - a.volume;
    if (vd !== 0) return vd;
    const ad = Math.abs(Math.log(a.priceRatio || 1)) - Math.abs(Math.log(b.priceRatio || 1));
    if (ad !== 0) return ad;
    return b.tvl - a.tvl;
  });
  const chosen = matched[0];

  function poolScore(p) {
    return p.tvlUsd > 0 ? p.volume24hUsd / p.tvlUsd : 0;
  }

  const minTvl = Number(options.minTvlUsd) || 0;
  const minVolume = Number(options.minVolumeUsd) || 0;
  const concentrated = chosen.items
    .map((item) => {
      const kind = poolKind(item.pair);
      return kind ? normalizePool(item.pair, kind, item.orientation, chosen.symbol) : null;
    })
    .filter(Boolean)
    .filter((pool) => pool.address);
  // Drop pools already below the DexScreener floors so a sub-floor pool with
  // a noisy pre-enrichment ratio cannot take a slot from a real one. The DEX
  // API gets the final word on TVL and volume after enrichment.
  const aboveFloor = concentrated.filter((pool) => pool.tvlUsd >= minTvl && pool.volume24hUsd >= minVolume);
  const preFiltered = concentrated.length - aboveFloor.length;

  // The cap is applied after ranking by the key score, not by TVL. A smaller
  // high-turnover pool must not lose its slot to a larger, slower pool.
  const pools = aboveFloor
    .sort((a, b) => (poolScore(b) - poolScore(a)) || (b.tvlUsd - a.tvlUsd))
    .slice(0, maxPools);

  return {
    mint: chosen.mint,
    symbol: chosen.symbol,
    mintLiquidityUsd: chosen.tvl,
    mintVolume24hUsd: chosen.volume,
    priceRatio: chosen.priceRatio,
    priceMatch: chosen.priceMatch,
    preFiltered,
    pools,
    reason: pools.length ? null : (concentrated.length ? "no pool above the DexScreener floor" : "no Solana Orca/Raydium CLMM/Meteora DLMM pool")
  };
}

async function search(http, baseUrl, query) {
  const url = baseUrl + "/search?q=" + encodeURIComponent(query);
  const payload = await http(url, { method: "GET" });
  if (!payload || !Array.isArray(payload.pairs)) return [];
  return payload.pairs;
}

module.exports = {
  SOURCE,
  IDENTITY_BAND,
  normalizeSymbol,
  labelsOf,
  poolKind,
  quoteOk,
  symbolMatches,
  quoteHasSymbol,
  orientationOf,
  normalizePool,
  candidatePools,
  search
};
