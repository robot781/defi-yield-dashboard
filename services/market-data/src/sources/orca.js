"use strict";

/* Orca public pool API: fee tier, 24h fee yield and the pool's own on-chain
   price. The exact response shape has changed between API versions, so this
   adapter walks the payload for an explicit fee field and fails closed when
   the unit is ambiguous. No fee tier is better than a wrong one.

   Pool price comes from here rather than from a third-party pair quote:
   DexScreener's price for a thin Orca pool can lag the pool's sqrtPrice by
   >10% (USELESS/SOL HsQG on 2026-12-16: 0.09305 vs 0.08295 on chain). */

const SOURCE = "Orca pools API";

const CANDIDATES = [
  (base, address) => base + "/pools/" + encodeURIComponent(address),
  (base, address) => base + "/pools?addresses=" + encodeURIComponent(address),
  (base, address) => base + "/whirlpools/" + encodeURIComponent(address)
];

function walk(node, visit, depth = 0, budget = { n: 0 }) {
  if (node === null || node === undefined) return;
  if (budget.n++ > 5000) return;
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit, depth + 1, budget);
    return;
  }
  if (typeof node !== "object") return;
  visit(node);
  if (depth >= 8) return;
  for (const key of Object.keys(node)) walk(node[key], visit, depth + 1, budget);
}

function addressOf(obj) {
  return obj.address || obj.poolAddress || obj.pubkey || obj.id || null;
}

/* Accept a fraction (0.01), an explicit bps field (100 -> 1%), or Orca's
   on-chain unit for feeRate (hundredths of a basis point: 3000 -> 0.3%).
   Reject anything outside a credible tier. The live eval prints the parsed
   tier next to the pool's advertised tier before the snapshot is trusted. */
function readFee(obj) {
  const explicit = [
    ["feeBps", 10000],
    ["fee_bps", 10000],
    ["feeRateBps", 10000],
    ["fee_rate_bps", 10000]
  ];
  for (const [key, divisor] of explicit) {
    if (obj[key] !== undefined && obj[key] !== null) {
      const n = Number(obj[key]);
      if (!Number.isFinite(n) || n < 0) continue;
      const rate = n / divisor;
      if (rate >= 0 && rate <= 0.2) return rate;
    }
  }
  const fractional = ["feeRate", "fee_rate", "feeRateFraction"];
  for (const key of fractional) {
    if (obj[key] === undefined || obj[key] === null) continue;
    const n = Number(obj[key]);
    if (!Number.isFinite(n) || n < 0) continue;
    let rate = n;
    // Values above 1 are in hundredths of a basis point (1e-6), the
    // Whirlpool account unit. Values at or below 1 are already fractions.
    if (rate > 1) rate = rate / 1e6;
    if (rate >= 0 && rate <= 0.2) return rate;
  }
  return null;
}

function findFeeRate(payload, address) {
  let hit = null;
  walk(payload, (obj) => {
    if (hit !== null) return;
    const addr = addressOf(obj);
    if (address && addr && String(addr) !== String(address)) return;
    const fee = readFee(obj);
    if (fee !== null) hit = fee;
  });
  return hit;
}

/* The pool object also reports its own 24h fee yield over TVL. The live eval
   compares our volume x fee tier / TVL with this number, so a wrong fee unit
   fails the eval instead of needing a human to spot it. Optional: return null
   when the response does not carry it. */
function readYieldOverTvl(payload) {
  const data = payload && payload.data ? payload.data : payload;
  const stats = data && (data.stats || data.statistics);
  const day = stats && (stats["24h"] || stats.h24 || stats.day);
  if (!day) return null;
  const raw = day.yieldOverTvl !== undefined ? day.yieldOverTvl : day.feeYieldOverTvl;
  if (raw === undefined || raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
}

function poolNode(payload, address) {
  let hit = null;
  walk(payload, (obj) => {
    if (hit !== null) return;
    const addr = addressOf(obj);
    if (address && addr && String(addr) !== String(address)) return;
    if (obj.tokenA && obj.tokenB) hit = obj;
  });
  return hit;
}

function mintOf(token) {
  if (typeof token === "string") return token;
  if (!token) return null;
  return token.address || token.mint || null;
}

/* Raw price block from the Orca pool object. Orca reports `price` in human
   units of tokenB per tokenA (SOL/USELESS pool: USELESS per SOL). */
function readPoolPriceInfo(payload, address) {
  const node = poolNode(payload, address);
  if (!node) return null;
  const price = Number(node.price);
  if (!Number.isFinite(price) || price <= 0) return null;
  return {
    address: addressOf(node) || address || null,
    price,
    tokenA: node.tokenA,
    tokenB: node.tokenB,
    updatedAt: node.updatedAt || null
  };
}

/* Convert the raw tokenB-per-tokenA price into the service's ratio: quote
   per base (for example SOL per USELESS, the number the paper engine calls
   ratio). Fails closed when the pool tokens are not the configured pair. */
function orientPoolPrice(info, baseMint, quoteMint) {
  if (!info) throw new Error("Orca: pool price unavailable");
  if (!baseMint || !quoteMint) throw new Error("Orca: baseMint and quoteMint required");
  const mintA = mintOf(info.tokenA);
  const mintB = mintOf(info.tokenB);
  if (!mintA || !mintB) throw new Error("Orca: pool token mints missing");
  if (mintA === baseMint && mintB === quoteMint) return info.price;
  if (mintA === quoteMint && mintB === baseMint) return 1 / info.price;
  throw new Error("Orca: pool tokens " + mintA + "/" + mintB + " do not match the configured base/quote mints");
}

function readPoolPrice(payload, opts) {
  opts = opts || {};
  const info = readPoolPriceInfo(payload, opts.address);
  if (!info) return null;
  return {
    address: info.address,
    price: info.price,
    ratio: orientPoolPrice(info, opts.baseMint, opts.quoteMint),
    updatedAt: info.updatedAt
  };
}

async function fetchPoolFee(http, address, baseUrl) {
  if (!address) throw new Error("Orca: no pool address");
  const errors = [];
  for (const build of CANDIDATES) {
    const url = build(baseUrl, address);
    try {
      const payload = await http(url, { method: "GET" });
      const feeRate = findFeeRate(payload, address);
      if (feeRate !== null) {
        return {
          feeRate,
          sourceUrl: url,
          yieldOverTvl24h: readYieldOverTvl(payload),
          poolPrice: readPoolPriceInfo(payload, address)
        };
      }
      errors.push(url + ": no fee field in response");
    } catch (err) {
      errors.push(url + ": " + err.message);
    }
  }
  throw new Error("Orca fee tier unavailable. " + errors.join(" | "));
}

module.exports = {
  SOURCE,
  readFee,
  findFeeRate,
  readYieldOverTvl,
  readPoolPriceInfo,
  orientPoolPrice,
  readPoolPrice,
  fetchPoolFee,
  CANDIDATES
};
