"use strict";

/* Orca public pool API. No key. The pool object carries the fee rate, TVL,
   24h volume, token mints and the active liquidity integer.
   The API's feeRate is in hundredths of a basis point (1600 = 0.16%). */

const { num, finiteOrNull } = require("../derive");

const SOURCE = "Orca pools API";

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
    if (rate > 1) rate = rate / 1e6;
    if (rate >= 0 && rate <= 0.2) return rate;
  }
  return null;
}

/* The active liquidity integer is not USD. The collector does not turn it into
   a dollar figure; it keeps TVL as the documented liquidity basis. The raw
   value is retained so a later tick-aware model can use it. */
/* The raw active-liquidity value is returned for callers that need it; the
   collector keeps TVL as the documented USD liquidity basis, not the raw
   integer. */
function fetchPool(http, baseUrl, address, fetchedAt) {
  const url = baseUrl + "/pools/" + encodeURIComponent(address);
  return http(url, { method: "GET" }).then((payload) => {
    const d = payload && payload.data ? payload.data : payload;
    if (!d || typeof d !== "object") throw new Error("Orca: empty pool response");
    const stats = d.stats && d.stats["24h"] ? d.stats["24h"] : null;
    const volume = stats && stats.volume !== undefined ? finiteOrNull(stats.volume) : null;
    return {
      dex: "orca",
      concentrated: true,
      feeTier: readFee(d),
      tvlUsd: finiteOrNull(d.tvlUsdc),
      volume24hUsd: volume,
      liquidityRaw: finiteOrNull(d.liquidity),
      sqrtPriceX64: finiteOrNull(d.sqrtPrice),
      tickCurrentIndex: finiteOrNull(d.tickCurrentIndex),
      decimalsA: d.tokenA ? finiteOrNull(d.tokenA.decimals) : null,
      decimalsB: d.tokenB ? finiteOrNull(d.tokenB.decimals) : null,
      tokenMintA: d.tokenMintA || null,
      tokenMintB: d.tokenMintB || null,
      price: finiteOrNull(d.price),
      sourceUrl: url,
      fetchedAt: fetchedAt || new Date().toISOString()
    };
  });
}

module.exports = { SOURCE, readFee, fetchPool };
