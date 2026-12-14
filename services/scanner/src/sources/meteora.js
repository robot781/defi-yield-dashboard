"use strict";

/* Meteora DLMM data API. No key.
   base_fee_pct and dynamic_fee_pct are percentages: 0.2 means 0.20%.
   TVL and 24h volume are USD. The active bin reserves are not in this REST
   response, so TVL is the liquidity basis and the page says so. */

const { finiteOrNull } = require("../derive");

const SOURCE = "Meteora DLMM API";

function fetchPool(http, baseUrl, address, fetchedAt) {
  const url = baseUrl + "/pools/" + encodeURIComponent(address);
  return http(url, { method: "GET" }).then((payload) => {
    if (!payload || typeof payload !== "object") throw new Error("Meteora: empty pool response");
    const config = payload.pool_config || {};
    const basePct = config.base_fee_pct === undefined ? null : finiteOrNull(config.base_fee_pct);
    const dynamicPct = payload.dynamic_fee_pct === undefined ? null : finiteOrNull(payload.dynamic_fee_pct);
    let feeTier = null;
    if (basePct !== null) {
      const dynamic = dynamicPct === null ? 0 : dynamicPct;
      const pct = basePct + dynamic;
      if (pct >= 0 && pct <= 20) feeTier = pct / 100;
    }
    const volume = payload.volume && payload.volume["24h"] !== undefined
      ? finiteOrNull(payload.volume["24h"])
      : null;
    return {
      dex: "meteora",
      concentrated: true,
      feeTier,
      baseFeePct: basePct,
      dynamicFeePct: dynamicPct,
      binStep: config.bin_step === undefined ? null : finiteOrNull(config.bin_step),
      tvlUsd: finiteOrNull(payload.tvl),
      volume24hUsd: volume,
      currentPrice: finiteOrNull(payload.current_price),
      sourceUrl: url,
      fetchedAt: fetchedAt || new Date().toISOString()
    };
  });
}

module.exports = { SOURCE, fetchPool };
