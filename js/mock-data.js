/* Mock inputs, all clearly labelled in the UI.
   Basis: Jakub's live FART/SOL Orca position + Hyperliquid short (POOL/CONVERSATION_2026-10-09.md)
   and the Nov 2026 range optimizer (POOL/optimizer/README.md). Values are mock snapshots. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.YDMock = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var market = {
    asOf: "2026-12-11 14:20 UTC",
    poolDex: "Orca",
    poolName: "FARTCOIN/SOL",
    poolAddress: null,
    poolTvlUsd: 61000,
    poolVolume24hUsd: 52000,
    poolPriceChange24h: null,
    poolFeeTier: null,
    poolFeePerDay: 0.0034,
    // Pool-side marks drive range status and LP value.
    fartUsd: 0.132,
    solUsd: 62.857,
    ratio: 0.132 / 62.857,
    // Hyperliquid marks drive the short's PnL and liquidation distance.
    hlFartUsd: 0.132,
    hlSolUsd: 62.857,
    // Fallback Hyperliquid max leverage, checked 2026-12-15 with POST
    // https://api.hyperliquid.xyz/info {"type":"meta"}: FARTCOIN 10, TRUMP 10,
    // USELESS 3. The live market-data snapshot supplies the same fields.
    hlFartMaxLeverage: 10,
    hlTrumpMaxLeverage: 10,
    hlUselessMaxLeverage: 3,
    hlFundingHourly: 0.11 / 8760,
    fundingAprCurrent: 0.11,
    fundingApr7d: 0.11,
    fartVolAnnual: 1.42,
    solVolAnnual: 0.68,
    ratioVolAnnual: 1.02
  };

  // Legacy -2%/+8% fixture used by the model gate tests. The deployed paper
  // position is engine-owned and opens at the live ratio; no page reads this
  // object for the live view.
  var position = {
    name: "FART/SOL hedged LP",
    venue: "Orca Whirlpool + Hyperliquid FART short",
    poolUsd: 10000,
    entryRatio: 0.0021264,
    entrySolUsd: 63.4,
    entryFartUsd: 0.0021264 * 63.4,
    rangeLow: 0.0021264 * 0.98,
    rangeHigh: 0.0021264 * 1.08,
    shortNotional: 10000,
    margin: 3333.33,
    reserveUsd: 1666.67,
    capitalUsd: 15000,
    mm: 0.05,
    fundingApr: 0.11,
    feePerDay: 0.01,
    inRangePct: 0.65,
    ilPerDay: 0.007454,
    rebalancePerYearPct: 0.062,
    slippagePerYearPct: 0.0477,
    otherUsd: 300,
    hedgePnlMemo: 6000,
    recentres: 20,
    backtestDays: 153,
    observedMaxHourMove: 0.225
  };

  var scenarios = {
    fartMoves: [-0.5, -0.2, 0.2, 0.5, 1.0],
    solMoves: [-0.2, 0, 0.2]
  };

  var tailRisks = [
    {
      id: "orca-exploit",
      event: "Orca pool contract exploit",
      impactUsd: 10000,
      probPerYear: 0.005,
      note: "Pool value lost. Orca has run for years without a drain; base-rate assumption, not measured.",
      severity: "crit"
    },
    {
      id: "hl-failure",
      event: "Hyperliquid exchange failure",
      impactUsd: 3333,
      probPerYear: 0.005,
      note: "Margin and unrealised PnL stuck or lost. Withdrawal risk, not market risk.",
      severity: "crit"
    },
    {
      id: "usdc-depeg",
      event: "USDC depeg (10%)",
      impactUsd: 333,
      probPerYear: 0.05,
      note: "HL margin is USDC. A 10% depeg costs 10% of margin; a 50% depeg costs 50%.",
      severity: "serious"
    },
    {
      id: "sol-halt",
      event: "Solana halt / bridge failure (20% hit)",
      impactUsd: 2000,
      probPerYear: 0.02,
      note: "Both legs live on Solana. An outage can trap the pool while the HL short keeps marking.",
      severity: "serious"
    },
    {
      id: "fee-collapse",
      event: "FART volume collapse (yield, not loss)",
      impactUsd: 23725,
      probPerYear: 0.35,
      note: "Fees go to zero while out of range or as volume decays. No capital loss, but the whole gross yield disappears.",
      severity: "warn",
      yieldOnly: true
    },
    {
      id: "liquidation",
      event: "Short liquidation from a fast FART spike",
      impactUsd: 3333,
      probPerYear: 0.25,
      note: "Mock shock: FART +22.5% in one hour (2025-11-26 study). At 33% margin, the next move like that can liquidate.",
      severity: "crit"
    }
  ];

  var recentres = [
    { date: "2026-12-03", ratio: 0.002060, costUsd: 24.8, reason: "Below range 6h" },
    { date: "2026-11-21", ratio: 0.002212, costUsd: 22.1, reason: "Above range 6h" },
    { date: "2026-11-09", ratio: 0.002348, costUsd: 23.6, reason: "Above range 6h" },
    { date: "2026-10-28", ratio: 0.002119, costUsd: 25.2, reason: "Below range 6h" },
    { date: "2026-10-15", ratio: 0.002301, costUsd: 21.9, reason: "Above range 6h" }
  ];

  var scannerRows = [
    {
      pair: "FART/SOL", dex: "Orca", chain: "Solana",
      volume24h: 52000, tvl: 61000, feePerDay: 0.0034,
      hedge: "HL", fundingApr: 0.11, dn: "Semi",
      netApr: -0.12, flag: "WAIT", flagSeverity: "warn",
      note: "Live quiet-day check: fees 0.34%/day vs LVR 0.41%/day"
    },
    {
      pair: "WIF/SOL", dex: "Orca", chain: "Solana",
      volume24h: 2100000, tvl: 3400000, feePerDay: 0.0012,
      hedge: "HL", fundingApr: 0.08, dn: "Full",
      netApr: 0.18, flag: "OK", flagSeverity: "good",
      note: "Deep pool, hedgeable, funding pays the short"
    },
    {
      pair: "BONK/SOL", dex: "Raydium", chain: "Solana",
      volume24h: 8400000, tvl: 12000000, feePerDay: 0.0009,
      hedge: "HL", fundingApr: 0.06, dn: "Semi",
      netApr: 0.12, flag: "OK", flagSeverity: "good",
      note: "Volume/TVL modest; fees thin after LVR"
    },
    {
      pair: "POPCAT/SOL", dex: "Meteora", chain: "Solana",
      volume24h: 1200000, tvl: 900000, feePerDay: 0.0028,
      hedge: "HL", fundingApr: -0.03, dn: "Full",
      netApr: 0.09, flag: "COST", flagSeverity: "warn",
      note: "Negative funding: you pay to hold the short"
    },
    {
      pair: "MICHI/SOL", dex: "Raydium", chain: "Solana",
      volume24h: 430000, tvl: 620000, feePerDay: 0.0021,
      hedge: "None", fundingApr: 0, dn: "None",
      netApr: null, flag: "NO HEDGE", flagSeverity: "crit",
      note: "No perp market. Directional LP only, not eligible"
    },
    {
      pair: "GIGA/SOL", dex: "Meteora", chain: "Solana",
      volume24h: 210000, tvl: 980000, feePerDay: 0.0006,
      hedge: "HL", fundingApr: 0.04, dn: "Semi",
      netApr: -0.08, flag: "DECAY", flagSeverity: "crit",
      note: "Volume -78% in 30d, holders -22%: dying memecoin"
    }
  ];

  var dyingCoins = [
    { symbol: "GIGA", holders30d: -0.22, volume30d: -0.78, volRegime: 1.9, ageMonths: 14, flag: "Decaying" },
    { symbol: "MICHI", holders30d: -0.09, volume30d: -0.41, volRegime: 1.5, ageMonths: 11, flag: "Cooling" },
    { symbol: "POPCAT", holders30d: 0.06, volume30d: -0.12, volRegime: 1.2, ageMonths: 19, flag: "Stable" }
  ];

  return {
    market: market,
    position: position,
    scenarios: scenarios,
    tailRisks: tailRisks,
    recentres: recentres,
    scannerRows: scannerRows,
    dyingCoins: dyingCoins
  };
});
