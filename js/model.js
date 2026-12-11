/* Pure math for the FART/SOL hedged LP. No DOM, no fetch.
   Browser: window.YDModel. Node tests: module.exports.
   All ratios are FART price / SOL price. All money in USD. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.YDModel = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var MM = 0.05; // Hyperliquid FARTCOIN maintenance margin, 10x tier (5% of notional)

  // Concentrated liquidity: token amounts for liquidity L at ratio p in range [pa, pb].
  function clmmAmounts(p, pa, pb, L) {
    L = L === undefined ? 1 : L;
    var sp = Math.sqrt(p), sa = Math.sqrt(pa), sb = Math.sqrt(pb);
    if (p <= pa) return { fart: L * (1 / sa - 1 / sb), sol: 0 };
    if (p >= pb) return { fart: 0, sol: L * (sb - sa) };
    return { fart: L * (1 / sp - 1 / sb), sol: L * (sp - sa) };
  }

  // Value of the position measured in SOL at ratio p.
  function clmmValueSol(p, pa, pb, L) {
    var a = clmmAmounts(p, pa, pb, L);
    return a.fart * p + a.sol;
  }

  // Build a position from its entry state.
  // entryRatio inside [low, high] is required for a sensible composition.
  function makePosition(cfg) {
    var L = (cfg.poolUsd / cfg.entrySolUsd) / clmmValueSol(cfg.entryRatio, cfg.rangeLow, cfg.rangeHigh, 1);
    return {
      poolUsd: cfg.poolUsd,
      entryRatio: cfg.entryRatio,
      entryFartUsd: cfg.entryFartUsd,
      entrySolUsd: cfg.entrySolUsd,
      rangeLow: cfg.rangeLow,
      rangeHigh: cfg.rangeHigh,
      L: L
    };
  }

  function poolValueUsd(pos, ratio, solUsd) {
    return clmmValueSol(ratio, pos.rangeLow, pos.rangeHigh, pos.L) * solUsd;
  }

  // Current split of the pool by dollar value.
  function composition(pos, ratio, solUsd) {
    var a = clmmAmounts(ratio, pos.rangeLow, pos.rangeHigh, pos.L);
    var fartVal = a.fart * ratio * solUsd;
    var solVal = a.sol * solUsd;
    var total = fartVal + solVal;
    return {
      fartUsd: fartVal,
      solUsd: solVal,
      fartPct: total ? fartVal / total : 0,
      solPct: total ? solVal / total : 0
    };
  }

  // Liquidation mechanics. marginRatio = margin / notional.
  // equityRatio after move m = marginRatio - m; maintenance = MM * (1 + m).
  function liquidation(notional, margin, mm) {
    mm = mm === undefined ? MM : mm;
    var marginRatio = margin / notional;
    var liqMultiple = (1 + marginRatio) / (1 + mm);
    return {
      marginRatio: marginRatio,
      mm: mm,
      liqMultiple: liqMultiple,
      liqMove: liqMultiple - 1,
      liqPrice: function (fartUsd) { return fartUsd * liqMultiple; }
    };
  }

  // Equity buffer (fraction of notional) left after a FART move. <= 0 means liquidated.
  function hedgeBuffer(marginRatio, fartMove, mm) {
    mm = mm === undefined ? MM : mm;
    return marginRatio - fartMove - mm * (1 + fartMove);
  }

  // Instant shock from the CURRENT price. Fees and funding excluded,
  // same convention as POOL/hl_orca_model.py.
  // baseFartUsd/baseSolUsd = now; entryFartUsd = short entry price.
  function scenario(pos, cfg) {
    var fartNow = cfg.baseFartUsd * (1 + cfg.fartMove);
    var solNow = cfg.baseSolUsd * (1 + cfg.solMove);
    var ratioNow = fartNow / solNow;
    var poolNow = poolValueUsd(pos, ratioNow, solNow);
    var baseRatio = cfg.baseFartUsd / cfg.baseSolUsd;
    var poolThen = poolValueUsd(pos, baseRatio, cfg.baseSolUsd);
    var priceMultiple = fartNow / cfg.entryFartUsd;
    var shortPnl = -cfg.shortNotional * (priceMultiple - 1);
    var equity = cfg.margin + shortPnl;
    var notionalNow = cfg.shortNotional * priceMultiple;
    var maintenance = (cfg.mm === undefined ? MM : cfg.mm) * notionalNow;
    var liquidated = equity <= maintenance;
    var equityKept = liquidated ? 0 : equity; // conservative: liquidated margin is gone
    var totalNow = poolNow + equityKept;
    var baseEquity = cfg.margin - cfg.shortNotional * ((cfg.baseFartUsd / cfg.entryFartUsd) - 1);
    var totalThen = poolThen + baseEquity;
    return {
      ratioNow: ratioNow,
      inRange: ratioNow > pos.rangeLow && ratioNow < pos.rangeHigh,
      poolUsd: poolNow,
      poolPnl: poolNow - poolThen,
      shortPnl: shortPnl,
      equity: equity,
      maintenance: maintenance,
      liquidated: liquidated,
      buffer: liquidated ? 0 : (equity - maintenance) / notionalNow,
      pnl: totalNow - totalThen,
      pct: (totalNow - totalThen) / totalThen,
      basePnl: (poolThen + baseEquity) - totalThen
    };
  }

  // Annual waterfall. Fees and LVR accrue only while in range.
  function waterfall(cfg) {
    var inRangeDays = 365 * cfg.inRangePct;
    var fees = cfg.poolUsd * cfg.feePerDay * inRangeDays;
    var il = -cfg.poolUsd * cfg.ilPerDay * inRangeDays;
    var rebalance = -cfg.poolUsd * cfg.rebalancePerYearPct;
    var slippage = -cfg.poolUsd * cfg.slippagePerYearPct;
    var lpEdge = fees + il + rebalance + slippage;
    var funding = cfg.shortNotional * cfg.fundingApr;
    var other = -cfg.otherUsd;
    var netBase = lpEdge + funding + other;
    var netRealised = netBase + cfg.hedgePnlMemo;
    return {
      steps: [
        { key: "fees", label: "Pool fees", value: fees },
        { key: "il", label: "IL / LVR", value: il },
        { key: "rebalance", label: "Rebalance costs", value: rebalance },
        { key: "slippage", label: "Slippage", value: slippage },
        { key: "funding", label: "Funding received", value: funding },
        { key: "other", label: "Transfers, gas", value: other }
      ],
      lpEdge: lpEdge,
      netBase: netBase,
      netRealised: netRealised,
      netBasePct: netBase / cfg.capitalUsd,
      netRealisedPct: netRealised / cfg.capitalUsd,
      grossFeePct: cfg.feePerDay * 365,
      grossFeeAnnualPct: cfg.feePerDay * inRangeDays,
      breakevenFeePerDay: cfg.ilPerDay + (cfg.rebalancePerYearPct + cfg.slippagePerYearPct) / inRangeDays
    };
  }

  // Net APR at an alternate fee level, everything else fixed.
  function netAtFee(cfg, feePerDay) {
    var wf = waterfall(Object.assign({}, cfg, { feePerDay: feePerDay, hedgePnlMemo: 0 }));
    return wf.netBase / cfg.capitalUsd;
  }

  function concentration(rangeLow, rangeHigh) {
    // Geometric width of the range and capital efficiency vs full range.
    var r = Math.sqrt(rangeHigh / rangeLow) - 1;
    return 1 / (1 - Math.pow(1 / (1 + r), 0.5));
  }

  return {
    MM: MM,
    clmmAmounts: clmmAmounts,
    clmmValueSol: clmmValueSol,
    makePosition: makePosition,
    poolValueUsd: poolValueUsd,
    composition: composition,
    liquidation: liquidation,
    hedgeBuffer: hedgeBuffer,
    scenario: scenario,
    waterfall: waterfall,
    netAtFee: netAtFee,
    concentration: concentration
  };
});
