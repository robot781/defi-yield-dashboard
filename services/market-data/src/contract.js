"use strict";

/* The snapshot contract. Every path here can be produced by the service and
   consumed by js/data.js. A path that fails and has a previous value is
   carried forward as stale; it never disappears silently. */

const LIVE_PATHS = [
  "market.asOf",
  "market.poolDex",
  "market.poolName",
  "market.poolAddress",
  "market.fartUsd",
  "market.solUsd",
  "market.poolTvlUsd",
  "market.poolVolume24hUsd",
  "market.poolPriceChange24h",
  "market.poolFeeTier",
  "market.poolFeePerDay",
  "market.hlFartUsd",
  "market.hlFartMaxLeverage",
  "market.hlSolUsd",
  "market.hlFundingHourly",
  "market.fundingAprCurrent",
  "market.fundingApr7d",
  "market.fartVolAnnual",
  "market.solVolAnnual",
  "market.ratioVolAnnual",
  "market.trumpUsd",
  "market.usdcUsd",
  "market.hlTrumpUsd",
  "market.hlTrumpMaxLeverage",
  "market.hlTrumpFundingHourly",
  "market.trumpFundingAprCurrent",
  "market.trumpFundingApr7d",
  "market.uselessUsd",
  "market.uselessSolUsd",
  "market.hlUselessUsd",
  "market.hlUselessMaxLeverage",
  "market.hlUselessFundingHourly",
  "market.uselessFundingAprCurrent",
  "market.uselessFundingApr7d"
];

const AFFECTS = {
  "hyperliquid.meta": [
    "market.hlFartUsd",
    "market.hlFartMaxLeverage",
    "market.hlSolUsd",
    "market.hlFundingHourly",
    "market.fundingAprCurrent"
  ],
  "hyperliquid.funding": ["market.fundingApr7d"],
  "hyperliquid.candles.fart": ["market.fartVolAnnual", "market.ratioVolAnnual"],
  "hyperliquid.candles.sol": ["market.solVolAnnual", "market.ratioVolAnnual"],
  "dexscreener.pool": [
    "market.poolDex",
    "market.poolName",
    "market.poolAddress",
    "market.fartUsd",
    "market.solUsd",
    "market.poolTvlUsd",
    "market.poolVolume24hUsd",
    "market.poolPriceChange24h",
    "market.poolFeeTier",
    "market.poolFeePerDay"
  ],
  "orca.pool": ["market.fartUsd", "market.solUsd", "market.poolFeeTier", "market.poolFeePerDay"]
};

module.exports = { LIVE_PATHS, AFFECTS };
