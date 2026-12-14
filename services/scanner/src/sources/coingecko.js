"use strict";

/* CoinGecko free API: token classification and all-time high.

   Two requests per token at most:
     GET /search?query=SYMBOL          exact ticker matches, best rank first
     GET /coins/{id}                   categories, ATH, ATH date, Solana mint

   A config known id (FARTCOIN) skips the search. A Solana mint on the coin
   must match the pool mint when both exist; otherwise the candidate is
   rejected so a same-ticker coin on another chain cannot supply the ATH.

   No key. The collector throttles and caches this host. Nothing is invented:
   a missing field stays null and the caller excludes the token. */

const SOURCE = "CoinGecko coins API";
const DAY_MS = 24 * 60 * 60 * 1000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* The free endpoint returns 429 in bursts. One extra wait of 20s/40s on a
   rate limit is much cheaper than losing the token and writing an unknown
   row. Any other error propagates at once. */
async function fetchJson(http, url, attempts) {
  const tries = attempts === undefined ? 2 : attempts;
  let last = null;
  for (let i = 0; i <= tries; i++) {
    try {
      return await http(url);
    } catch (err) {
      last = err;
      if (i === tries || !/HTTP 429|Rate Limit/i.test(err.message || "")) throw err;
      await sleep(20000 * (i + 1));
    }
  }
  throw last;
}

function finite(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function positive(value) {
  const n = finite(value);
  return n !== null && n > 0 ? n : null;
}

function searchUrl(baseUrl, symbol) {
  return String(baseUrl).replace(/\/$/, "") + "/search?query=" + encodeURIComponent(symbol);
}

function coinUrl(baseUrl, id) {
  return String(baseUrl).replace(/\/$/, "") + "/coins/" + encodeURIComponent(id);
}

/* Exact ticker only. CoinGecko search is fuzzy and returns same-prefix coins
   first; a symbol match ranked by market cap is the honest pick. */
function pickCandidates(payload, symbol, max) {
  const target = String(symbol).toUpperCase();
  const coins = payload && Array.isArray(payload.coins) ? payload.coins : [];
  const rank = (c) => {
    const n = Number(c && c.market_cap_rank);
    return Number.isFinite(n) ? n : Infinity;
  };
  return coins
    .filter((c) => c && String(c.symbol || "").toUpperCase() === target && c.id)
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, max || 3)
    .map((c) => String(c.id));
}

/* Categories contain the matcher as a case-insensitive substring, so "Meme",
   "Solana Meme" and "AI Meme" all count. */
function isMemeCategories(categories, matchers) {
  const list = Array.isArray(matchers) && matchers.length ? matchers : ["meme"];
  if (!Array.isArray(categories)) return false;
  return categories.some((cat) => {
    const lower = String(cat).toLowerCase();
    return list.some((m) => lower.indexOf(String(m).toLowerCase()) >= 0);
  });
}

function parseCoin(payload, nowMs) {
  if (!payload || typeof payload !== "object" || !payload.id) return null;
  const md = payload.market_data || {};
  const athUsd = positive(md.ath && md.ath.usd);
  const currentPriceUsd = positive(md.current_price && md.current_price.usd);
  const rawAthDate = md.ath_date && md.ath_date.usd ? md.ath_date.usd : null;
  const athTs = rawAthDate === null ? NaN : Date.parse(rawAthDate);
  const athDate = Number.isFinite(athTs) ? new Date(athTs).toISOString() : null;
  const athAgeDays = Number.isFinite(athTs) ? Math.floor((nowMs - athTs) / DAY_MS) : null;
  const categories = Array.isArray(payload.categories)
    ? payload.categories.filter((c) => typeof c === "string")
    : [];
  const platforms = payload.platforms || {};
  const solanaMint = platforms.solana ? String(platforms.solana) : null;
  return {
    id: String(payload.id),
    symbol: payload.symbol ? String(payload.symbol) : null,
    name: payload.name ? String(payload.name) : null,
    categories,
    solanaMint,
    athUsd,
    athDate,
    athAgeDays,
    currentPriceUsd
  };
}

/* Resolve one HL symbol to a CoinGecko coin. Returns null when the search has
   no exact ticker. Throws when a request fails; the collector records it. */
async function resolve(http, baseUrl, symbol, opts) {
  const options = opts || {};
  const nowMs = options.nowMs === undefined ? Date.now() : options.nowMs;
  const maxCandidates = options.maxCandidates || 3;
  let ids;
  if (options.knownId) {
    ids = [String(options.knownId)];
  } else {
    const search = await fetchJson(http, searchUrl(baseUrl, symbol), 2);
    ids = pickCandidates(search, symbol, maxCandidates);
  }
  if (!ids.length) return null;

  const poolMint = options.poolMint ? String(options.poolMint).toLowerCase() : null;
  let fallback = null;
  for (const id of ids) {
    const payload = await fetchJson(http, coinUrl(baseUrl, id), 2);
    const parsed = parseCoin(payload, nowMs);
    if (!parsed) continue;
    if (poolMint && parsed.solanaMint) {
      if (parsed.solanaMint.toLowerCase() === poolMint) return parsed;
      continue; // same ticker, wrong Solana mint; try the next candidate
    }
    if (!fallback) fallback = parsed; // no Solana mint on CoinGecko to check
    if (options.knownId) return parsed;
  }
  return fallback;
}

module.exports = {
  SOURCE,
  DAY_MS,
  searchUrl,
  coinUrl,
  pickCandidates,
  isMemeCategories,
  parseCoin,
  resolve
};
