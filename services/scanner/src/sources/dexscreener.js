"use strict";

/* DexScreener public search API. No key.
   Given a Hyperliquid symbol, find its Solana token and its concentrated pools.
   The token mint is chosen by total Solana liquidity for that symbol, unless
   config pins a known mint. Only Orca whirlpools, Raydium CLMM and Meteora DLMM
   are kept; a Raydium standard AMM is not a concentrated pool and is excluded.
   Reversed pairs (SOL/token) are normalised to the token side. */

const SOURCE = "DexScreener search";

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
    return Object.assign(row, {
      price,
      priceRatio: ratio,
      priceMatch: ratio === null ? null : (ratio >= 0.2 && ratio <= 5)
    });
  });

  const matched = groups.filter((g) => g.priceMatch !== false);
  if (!matched.length) {
    return {
      mint: null,
      symbol: options.tokenSymbol,
      mintLiquidityUsd: 0,
      pools: [],
      reason: "no token mint trades within 5x of the HL mark"
    };
  }
  matched.sort((a, b) => (b.volume - a.volume) || (b.tvl - a.tvl));
  const chosen = matched[0];

  const pools = chosen.items
    .map((item) => {
      const kind = poolKind(item.pair);
      return kind ? normalizePool(item.pair, kind, item.orientation, chosen.symbol) : null;
    })
    .filter(Boolean)
    .filter((pool) => pool.address)
    .sort((a, b) => b.tvlUsd - a.tvlUsd)
    .slice(0, maxPools);

  return {
    mint: chosen.mint,
    symbol: chosen.symbol,
    mintLiquidityUsd: chosen.tvl,
    mintVolume24hUsd: chosen.volume,
    priceRatio: chosen.priceRatio,
    pools,
    reason: pools.length ? null : "no Solana Orca/Raydium CLMM/Meteora DLMM pool"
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
