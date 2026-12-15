/* Pure math for the FART/SOL hedged LP. No DOM, no fetch.
   Browser: window.YDModel. Node tests: module.exports.
   All ratios are FART price / SOL price. All money in USD. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.YDModel = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var MM = 0.05; // Hyperliquid FARTCOIN maintenance margin, 10x tier (5% of notional)

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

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

  // Price at which a short opened at entryFartUsd is liquidated.
  function liquidationPrice(entryFartUsd, notionalUsd, marginUsd, mm) {
    return entryFartUsd * (1 + marginUsd / notionalUsd) / (1 + (mm === undefined ? MM : mm));
  }

  // Distance to liquidation from today's mark and from the short entry.
  function liqDistance(currentFartUsd, entryFartUsd, notionalUsd, marginUsd, mm) {
    var price = liquidationPrice(entryFartUsd, notionalUsd, marginUsd, mm);
    return {
      price: price,
      marginRatio: marginUsd / notionalUsd,
      moveFromEntry: price / entryFartUsd - 1,
      moveFromNow: currentFartUsd > 0 ? price / currentFartUsd - 1 : null
    };
  }

  // Equity buffer (fraction of notional) left after a FART move. <= 0 means liquidated.
  function hedgeBuffer(marginRatio, fartMove, mm) {
    mm = mm === undefined ? MM : mm;
    return marginRatio - fartMove - mm * (1 + fartMove);
  }

  // Margin ratio that survives a move of fartMove. The inverse is max leverage.
  function requiredMarginRatio(fartMove, mm) {
    mm = mm === undefined ? MM : mm;
    return fartMove + mm * (1 + fartMove);
  }

  function maxLeverageForMove(fartMove, mm) {
    var r = requiredMarginRatio(fartMove, mm);
    return r > 0 ? 1 / r : Infinity;
  }

  // Hyperliquid maintenance margin is half the initial margin at the
  // market's max leverage: 0.5 / maxLeverage (40x -> 1.25%, 10x -> 5%, 3x -> 16.7%).
  // Same rule as services/scanner/src/derive.js.
  function maintenanceMarginFor(maxLeverage) {
    var lev = Number(maxLeverage);
    if (!isFinite(lev) || lev <= 0) return null;
    var mm = 0.5 / lev;
    return mm > 0 && mm < 1 ? mm : null;
  }

  // Capital split and short sizing. hedgeRatio is short notional / entry FART leg.
  // leverage is short notional / margin. The reserve absorbs top-ups and idle cash.
  function allocation(cfg) {
    var mm = cfg.mm === undefined ? MM : cfg.mm;
    var pos = makePosition(cfg);
    var entryComp = composition(pos, cfg.entryRatio, cfg.entrySolUsd);
    var notional = entryComp.fartUsd * cfg.hedgeRatio;
    var margin = notional / cfg.leverage;
    var reserve = cfg.capitalUsd - cfg.poolUsd - margin;
    var marginRatio = margin / notional;
    var liqMove = (1 + marginRatio) / (1 + mm) - 1;
    var entryHl = cfg.entryHlFartUsd === undefined ? cfg.entryFartUsd : cfg.entryHlFartUsd;
    var markHl = cfg.markHlFartUsd === undefined ? cfg.markFartUsd : cfg.markHlFartUsd;
    var liqPrice = entryHl * (1 + liqMove);
    return {
      entryFartLegUsd: entryComp.fartUsd,
      entrySolLegUsd: entryComp.solUsd,
      entryFartPct: entryComp.fartPct,
      notionalUsd: notional,
      marginUsd: margin,
      reserveUsd: reserve,
      marginRatio: marginRatio,
      leverage: cfg.leverage,
      hedgeRatio: cfg.hedgeRatio,
      liqMove: liqMove,
      liqPrice: liqPrice,
      liqDistanceFromNow: markHl ? liqPrice / markHl - 1 : null,
      lpShare: cfg.poolUsd / cfg.capitalUsd,
      overBudget: reserve < -1e-6
    };
  }

  // Geometric width of a range, used to scale fee and IL assumptions.
  function geometricWidth(low, high) {
    return Math.sqrt(high / low) - 1;
  }

  // When does the range get re-centred? Two rules, both live in the UI.
  function recenterState(cfg) {
    var ratio = cfg.ratio;
    var low = cfg.rangeLow;
    var high = cfg.rangeHigh;
    var center = Math.sqrt(low * high);
    var inRange = ratio > low && ratio < high;
    var side = inRange ? "in" : ratio <= low ? "low" : "high";
    var outPct = 0;
    if (side === "low") outPct = (low - ratio) / low;
    if (side === "high") outPct = (ratio - high) / high;
    var priceMove = ratio / center - 1;
    var rule = cfg.rule === "price" ? "price" : "out";
    var triggerPct = cfg.priceTriggerPct || 0;
    var outThreshold = cfg.outOfRangePct || 0;
    var hoursOut = cfg.hoursOut || 0;
    var confirmHours = cfg.confirmHours || 0;
    var triggered;
    var pending;
    var reason;
    if (rule === "price") {
      triggered = Math.abs(priceMove) >= triggerPct;
      pending = !triggered;
      reason = triggered
        ? "Ratio moved " + (priceMove * 100).toFixed(1) + "% from center"
        : "Price trigger " + (triggerPct * 100).toFixed(1) + "% not reached";
    } else {
      triggered = outPct >= outThreshold && hoursOut >= confirmHours && side !== "in";
      pending = !triggered && side !== "in" && outPct >= outThreshold;
      reason = triggered
        ? "Out of range " + (outPct * 100).toFixed(2) + "% for " + hoursOut + "h"
        : side === "in"
          ? "In range"
          : pending
            ? "Out " + (outPct * 100).toFixed(2) + "%, waiting for " + confirmHours + "h"
            : "Out " + (outPct * 100).toFixed(2) + "%, below trigger";
    }
    return {
      inRange: inRange,
      side: side,
      center: center,
      outPct: outPct,
      priceMove: priceMove,
      toLowPct: ratio / low - 1,
      toHighPct: high / ratio - 1,
      triggered: triggered,
      pending: pending,
      reason: reason,
      rule: rule,
      thresholdPct: outThreshold,
      confirmHours: confirmHours
    };
  }

  // Fee and IL assumptions respond to the range width.
  // Narrower range: more fees per dollar, more IL per day, less time in range.
  // Wider range: the reverse. The paper range is the calibration point.
  // The re-centre count also responds to the trigger settings: a wider threshold
  // filters shallow exits, confirmation time extends each episode, and the
  // price rule fires on a move from the range center.
  function assumptions(cfg) {
    var baseWidth = geometricWidth(cfg.baseRangeLow, cfg.baseRangeHigh);
    var width = geometricWidth(cfg.rangeLow, cfg.rangeHigh);
    var widthMultiple = width > 0 ? baseWidth / width : 1;
    var inRangePct = clamp(1 - (1 - cfg.baseInRangePct) * widthMultiple, 0.03, 0.97);
    var outOfRangePct = 1 - inRangePct;
    var confirmHours = cfg.confirmHours || 0;
    var avgHoursOut = cfg.avgHoursOutPerEvent || 58;
    var rule = cfg.rule === "price" ? "price" : "out";
    var effectiveOut = outOfRangePct;
    var episodeHours = avgHoursOut + confirmHours;
    if (rule === "price") {
      var halfWidth = width / 2;
      var trigger = cfg.priceTriggerPct || 0.05;
      var factor = halfWidth > 0 ? clamp(halfWidth / trigger, 0.1, 5) : 1;
      effectiveOut = clamp(outOfRangePct * factor, 0, 0.97);
      episodeHours = avgHoursOut;
    } else {
      var threshold = cfg.outOfRangePct || 0;
      var damp = width > 0 ? clamp(1 - threshold / width, 0.1, 1) : 1;
      effectiveOut = outOfRangePct * damp;
    }
    var recentresPerYear = cfg.recentresPerYear !== undefined
      ? cfg.recentresPerYear
      : 365 * 24 * effectiveOut / Math.max(episodeHours, 1);
    return {
      baseWidth: baseWidth,
      width: width,
      widthMultiple: widthMultiple,
      feePerDay: cfg.feePerDayBase * widthMultiple,
      ilPerDay: cfg.ilPerDayBase * widthMultiple,
      inRangePct: inRangePct,
      outOfRangePct: outOfRangePct,
      effectiveOutOfRangePct: effectiveOut,
      recentresPerYear: recentresPerYear,
      avgHoursOutPerEvent: avgHoursOut,
      confirmHours: confirmHours,
      episodeHours: episodeHours,
      rule: rule
    };
  }

  // Hedge drift and rebalance cost. The short is sized against the entry FART
  // leg. As the pool ratio moves, the FART leg changes and coverage drifts.
  // A rebalance trades the gap back to the target and pays a cost.
  function hedgePlan(cfg) {
    var notional = cfg.notionalUsd;
    var entryLeg = cfg.entryFartLegUsd;
    var currentLeg = cfg.currentFartLegUsd;
    var targetCoverage = cfg.targetCoverage !== undefined
      ? cfg.targetCoverage
      : (entryLeg > 0 ? notional / entryLeg : 0);
    var currentCoverage = currentLeg > 0 ? notional / currentLeg : 0;
    var drift = targetCoverage > 0 ? currentCoverage / targetCoverage - 1 : 0;
    var threshold = cfg.thresholdPct === undefined ? 0.10 : cfg.thresholdPct;
    var costBps = cfg.costBps === undefined ? 10 : cfg.costBps;
    var fixedCost = cfg.fixedCostUsd === undefined ? 2 : cfg.fixedCostUsd;
    var baseRebalances = cfg.rebalancesPerYear === undefined ? 12 : cfg.rebalancesPerYear;
    var baseThreshold = 0.10;
    var rebalancesPerYear = baseRebalances * (baseThreshold / Math.max(threshold, 0.01));
    var needsRebalance = Math.abs(drift) >= threshold;
    var targetNotionalNow = targetCoverage * currentLeg;
    var deltaNotional = targetNotionalNow - notional;
    var tradeCost = Math.abs(deltaNotional) * costBps / 10000 + fixedCost;
    var avgTradeNotional = Math.abs(targetNotionalNow * threshold);
    var annualCost = rebalancesPerYear * (avgTradeNotional * costBps / 10000 + fixedCost);
    return {
      targetCoverage: targetCoverage,
      currentCoverage: currentCoverage,
      drift: drift,
      thresholdPct: threshold,
      needsRebalance: needsRebalance,
      targetNotionalNow: targetNotionalNow,
      deltaNotional: deltaNotional,
      currentActionCostUsd: needsRebalance ? tradeCost : 0,
      avgTradeNotionalUsd: avgTradeNotional,
      rebalancesPerYear: rebalancesPerYear,
      baseRebalancesPerYear: baseRebalances,
      costBps: costBps,
      fixedCostUsd: fixedCost,
      annualCostUsd: annualCost
    };
  }

  // Can the reserve top the short up to the target margin ratio?
  function marginPlan(cfg) {
    var mm = cfg.mm === undefined ? MM : cfg.mm;
    var marginRatio = cfg.marginUsd / cfg.notionalUsd;
    var target = cfg.targetMarginRatio;
    var topUp = Math.max(0, target * cfg.notionalUsd - cfg.marginUsd);
    var reserve = cfg.reserveUsd;
    var move = cfg.observedMaxHourMove === undefined ? 0.225 : cfg.observedMaxHourMove;
    var required = requiredMarginRatio(move, mm);
    var deleverNotional = marginRatio < target ? cfg.marginUsd / target : cfg.notionalUsd;
    return {
      currentMarginRatio: marginRatio,
      targetMarginRatio: target,
      requiredMarginRatioForMove: required,
      maxLeverageForMove: maxLeverageForMove(move, mm),
      survivesObservedMove: marginRatio >= required,
      topUpUsd: topUp,
      reserveUsd: reserve,
      topUpCovered: reserve >= topUp,
      autoDelever: !!cfg.autoDelever,
      deleverNotionalUsd: deleverNotional,
      deleverDeltaUsd: cfg.notionalUsd - deleverNotional
    };
  }

  // Full forward projection from the live controls. All inputs explicit.
  function projection(cfg) {
    var mm = cfg.mm === undefined ? MM : cfg.mm;
    var a = assumptions(cfg);
    var alloc = allocation(cfg);
    var pos = makePosition(cfg);
    var markComp = composition(pos, cfg.markRatio, cfg.markSolUsd);
    var hedge = hedgePlan({
      notionalUsd: alloc.notionalUsd,
      marginUsd: alloc.marginUsd,
      entryFartLegUsd: alloc.entryFartLegUsd,
      currentFartLegUsd: markComp.fartUsd,
      targetCoverage: alloc.hedgeRatio,
      thresholdPct: cfg.hedgeRebalancePct,
      costBps: cfg.hedgeCostBps,
      fixedCostUsd: cfg.hedgeFixedCostUsd,
      rebalancesPerYear: cfg.hedgeRebalancesPerYear
    });
    var fees = cfg.poolUsd * a.feePerDay * a.inRangePct * 365;
    var il = -cfg.poolUsd * a.ilPerDay * a.inRangePct * 365;
    var rebalance = -a.recentresPerYear * (cfg.recentreCostUsd || 0);
    var hedgeCost = -hedge.annualCostUsd;
    var slippage = -cfg.poolUsd * (cfg.slippagePerYearPct || 0);
    var funding = alloc.notionalUsd * (cfg.fundingApr || 0);
    var other = -(cfg.otherUsd || 0);
    var net = fees + il + rebalance + hedgeCost + slippage + funding + other;
    var inRangeDays = 365 * a.inRangePct;
    var rebalancePct = cfg.poolUsd > 0 ? -rebalance / cfg.poolUsd : 0;
    var hedgePct = cfg.poolUsd > 0 ? -hedgeCost / cfg.poolUsd : 0;
    var breakeven = a.ilPerDay + (rebalancePct + hedgePct + (cfg.slippagePerYearPct || 0)) / Math.max(inRangeDays, 1);
    var liq = liqDistance(
      cfg.markHlFartUsd === undefined ? cfg.markFartUsd : cfg.markHlFartUsd,
      cfg.entryHlFartUsd === undefined ? cfg.entryFartUsd : cfg.entryHlFartUsd,
      alloc.notionalUsd, alloc.marginUsd, mm
    );
    var trigger = recenterState({
      ratio: cfg.markRatio,
      rangeLow: cfg.rangeLow,
      rangeHigh: cfg.rangeHigh,
      rule: cfg.rule,
      outOfRangePct: cfg.outOfRangePct,
      hoursOut: cfg.hoursOut,
      confirmHours: cfg.confirmHours,
      priceTriggerPct: cfg.priceTriggerPct
    });
    var plan = marginPlan({
      notionalUsd: alloc.notionalUsd,
      marginUsd: alloc.marginUsd,
      reserveUsd: alloc.reserveUsd,
      targetMarginRatio: cfg.targetMarginRatio,
      observedMaxHourMove: cfg.observedMaxHourMove,
      mm: mm,
      autoDelever: cfg.autoDelever
    });
    var buffer = hedgeBuffer(alloc.marginRatio, cfg.observedMaxHourMove || 0.225, mm);
    return {
      assumptions: a,
      allocation: alloc,
      hedge: hedge,
      liq: liq,
      trigger: trigger,
      plan: plan,
      bufferAfterObservedMove: buffer,
      steps: [
        { key: "fees", label: "Pool fees", value: fees },
        { key: "il", label: "IL / LVR", value: il },
        { key: "rebalance", label: "Re-centres", value: rebalance },
        { key: "hedge", label: "Hedge rebalance", value: hedgeCost },
        { key: "slippage", label: "Slippage / gas", value: slippage },
        { key: "funding", label: "Funding", value: funding },
        { key: "other", label: "Other", value: other }
      ],
      feesUsd: fees,
      ilUsd: il,
      rebalanceUsd: rebalance,
      hedgeCostUsd: hedgeCost,
      slippageUsd: slippage,
      fundingUsd: funding,
      otherUsd: other,
      netUsd: net,
      netPct: net / cfg.capitalUsd,
      grossFeePct: a.feePerDay * 365,
      grossFeeAnnualPct: a.feePerDay * inRangeDays,
      breakevenFeePerDay: breakeven,
      recentresPerYear: a.recentresPerYear
    };
  }

  // Instant shock from the CURRENT price. Fees and funding excluded,
  // same convention as POOL/hl_orca_model.py.
  // baseFartUsd/baseSolUsd = now; entryFartUsd = short entry price.
  function scenario(pos, cfg) {
    var entryHl = cfg.entryHlFartUsd === undefined ? cfg.entryFartUsd : cfg.entryHlFartUsd;
    var baseHl = cfg.baseHlFartUsd === undefined ? cfg.baseFartUsd : cfg.baseHlFartUsd;
    var fartNow = cfg.baseFartUsd * (1 + cfg.fartMove);
    var solNow = cfg.baseSolUsd * (1 + cfg.solMove);
    var hlNow = baseHl * (1 + cfg.fartMove);
    var ratioNow = fartNow / solNow;
    var poolNow = poolValueUsd(pos, ratioNow, solNow);
    var baseRatio = cfg.baseFartUsd / cfg.baseSolUsd;
    var poolThen = poolValueUsd(pos, baseRatio, cfg.baseSolUsd);
    var priceMultiple = hlNow / entryHl;
    var shortPnl = -cfg.shortNotional * (priceMultiple - 1);
    var equity = cfg.margin + shortPnl;
    var notionalNow = cfg.shortNotional * priceMultiple;
    var maintenance = (cfg.mm === undefined ? MM : cfg.mm) * notionalNow;
    var liquidated = equity <= maintenance;
    var equityKept = liquidated ? 0 : equity; // conservative: liquidated margin is gone
    var totalNow = poolNow + equityKept;
    var baseEquity = cfg.margin - cfg.shortNotional * ((baseHl / entryHl) - 1);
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

  // PnL series against the FART price, SOL held at its current mark.
  function pnlSeries(pos, cfg, priceMin, priceMax, steps) {
    steps = steps || 64;
    var out = [];
    for (var i = 0; i <= steps; i++) {
      var price = priceMin + (priceMax - priceMin) * i / steps;
      var s = scenario(pos, {
        baseFartUsd: cfg.baseFartUsd,
        baseSolUsd: cfg.baseSolUsd,
        baseHlFartUsd: cfg.baseHlFartUsd,
        entryFartUsd: cfg.entryFartUsd,
        entryHlFartUsd: cfg.entryHlFartUsd,
        fartMove: price / cfg.baseFartUsd - 1,
        solMove: 0,
        shortNotional: cfg.shortNotional,
        margin: cfg.margin,
        mm: cfg.mm
      });
      out.push({ price: price, pnl: s.pnl, pct: s.pct, liquidated: s.liquidated, inRange: s.inRange });
    }
    return out;
  }

  // Sweep leverage: expected return is flat, liquidation distance is not.
  function leverageSweep(baseCfg, leverages) {
    return leverages.map(function (lev) {
      var cfg = Object.assign({}, baseCfg, { leverage: lev });
      var p = projection(cfg);
      return {
        leverage: lev,
        marginRatio: p.allocation.marginRatio,
        liqMove: p.allocation.liqMove,
        liqFromNow: p.liq.liqDistanceFromNow,
        netPct: p.netPct,
        reserveUsd: p.allocation.reserveUsd
      };
    });
  }

  // Sweep range width around the entry ratio. Risk on x, net APR on y.
  function widthSweep(baseCfg, widths) {
    return widths.map(function (w) {
      var low = baseCfg.entryRatio * (1 - w);
      var high = baseCfg.entryRatio * (1 + w);
      var cfg = Object.assign({}, baseCfg, { rangeLow: low, rangeHigh: high });
      var p = projection(cfg);
      return {
        width: w,
        riskPct: p.assumptions.outOfRangePct,
        netPct: p.netPct,
        feesUsd: p.feesUsd,
        ilUsd: p.ilUsd,
        recentresPerYear: p.recentresPerYear
      };
    });
  }

  // Annual waterfall. Kept for the calibrated paper-config check.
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

  // Loss versus rebalancing for a concentrated range, per day.
  // sigma^2 / 8 x concentration / 365. This is an estimate, not the study
  // calibration used in the waterfall. The data layer shows it beside the
  // calibration so the two can be compared before one replaces the other.
  function lvrPerDay(annualVol, rangeLow, rangeHigh) {
    var v = Number(annualVol);
    if (!isFinite(v) || v < 0) return null;
    if (!(rangeLow > 0) || !(rangeHigh > rangeLow)) return null;
    return (v * v / 8) * concentration(rangeLow, rangeHigh) / 365;
  }

  return {
    MM: MM,
    clamp: clamp,
    clmmAmounts: clmmAmounts,
    clmmValueSol: clmmValueSol,
    makePosition: makePosition,
    poolValueUsd: poolValueUsd,
    composition: composition,
    liquidation: liquidation,
    liquidationPrice: liquidationPrice,
    liqDistance: liqDistance,
    hedgeBuffer: hedgeBuffer,
    requiredMarginRatio: requiredMarginRatio,
    maxLeverageForMove: maxLeverageForMove,
    maintenanceMarginFor: maintenanceMarginFor,
    allocation: allocation,
    geometricWidth: geometricWidth,
    recenterState: recenterState,
    assumptions: assumptions,
    hedgePlan: hedgePlan,
    marginPlan: marginPlan,
    projection: projection,
    scenario: scenario,
    pnlSeries: pnlSeries,
    leverageSweep: leverageSweep,
    widthSweep: widthSweep,
    waterfall: waterfall,
    netAtFee: netAtFee,
    concentration: concentration,
    lvrPerDay: lvrPerDay
  };
});
