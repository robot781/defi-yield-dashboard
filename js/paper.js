/* Paper position engine. Pure: state in, numbers out. No DOM, no fetch.
   The state is a JSON file (data/paper-position.json) mirrored into
   js/paper-state.js so the pages work from file:// without a server.
   Everything here is paper only. No wallet, no order, no exchange call. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./model.js"));
  else root.YDPaper = factory(root.YDModel);
})(typeof self !== "undefined" ? self : this, function (M) {
  "use strict";

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function reserveUsd(cfg) {
    return cfg.reserveUsd === undefined
      ? cfg.capitalUsd - cfg.poolUsd - cfg.marginUsd
      : cfg.reserveUsd;
  }

  // PnL vocabulary, one definition used by every screen:
  //   Realised PnL   = fees actually collected/claimed + funding received
  //                    + PnL locked in by closed trades/re-centres
  //                    (acc.realisedPnlUsd) - recentre costs.
  //   Unrealised PnL = open LP mark vs its entry cost (pool value - pool cost;
  //                    IL sits inside this) + the short mark (shortPnl)
  //                    + uncollected LP fees.
  //   Net PnL        = realised + unrealised = equity - capital - injected.
  //   Money in       = capital + added margin (acc.injectedUsd: fresh money
  //                    put in to keep the short above maintenance). Equity
  //                    always includes that money, so it is shown next to
  //                    equity and Net % is measured against money in.
  // The paper engine accrues fees from Orca fee growth but has no collect or
  // claim step, so collectedFeesUsd is 0 and every accrued fee is unrealised.
  // If a collect step is ever added it must raise collectedFeesUsd here, and
  // the identities above keep reconciling without touching the UI.
  //
  // Mark the whole paper book: pool, short, accruals, equity and liquidation.
  function snapshot(state) {
    var c = state.config;
    var m = state.marks;
    var acc = state.accruals || { feesEarnedUsd: 0, fundingReceivedUsd: 0, recentreCostUsd: 0, recentres: 0 };
    var pos = M.makePosition(c);
    var comp = M.composition(pos, m.ratio, m.solUsd);
    var entryComp = M.composition(pos, c.entryRatio, c.entrySolUsd);
    var poolValue = M.poolValueUsd(pos, m.ratio, m.solUsd);
    var poolPnl = poolValue - c.poolUsd;
    var entryHl = c.entryHlFartUsd === undefined ? c.entryFartUsd : c.entryHlFartUsd;
    var markHl = m.hlFartUsd === undefined ? m.fartUsd : m.hlFartUsd;
    var shortPnl = -c.shortNotionalUsd * (markHl / entryHl - 1);
    var fees = acc.feesEarnedUsd || 0;
    var funding = acc.fundingReceivedUsd || 0;
    var recost = acc.recentreCostUsd || 0;
    var realisedTrades = acc.realisedPnlUsd || 0;
    // No collect/claim step exists in the paper engine (see the vocabulary
    // comment above snapshot). All accrued fees stay uncollected.
    var collectedFees = acc.collectedFeesUsd || 0;
    var uncollectedFees = fees - collectedFees;
    var injected = acc.injectedUsd || 0;
    var equity = c.capitalUsd + poolPnl + shortPnl + fees + funding - recost + realisedTrades + injected;
    var currentIl = acc.currentIlUsd;
    if (currentIl === undefined || currentIl === null || !isFinite(currentIl)) {
      // Value the entry basket at today's marks; pool value minus this is the
      // open IL. The implied FART price follows the pool ratio so this splits
      // poolPnl exactly into IL and price move.
      var impliedFart = m.ratio * m.solUsd;
      var hodlNow = (entryComp.fartUsd / c.entryFartUsd) * impliedFart +
        (entryComp.solUsd / c.entrySolUsd) * m.solUsd;
      currentIl = poolValue - hodlNow;
    }
    var realisedPnl = collectedFees + funding + realisedTrades - recost;
    var unrealisedPnl = poolPnl + shortPnl + uncollectedFees;
    var liq = M.liqDistance(markHl, entryHl, c.shortNotionalUsd, c.marginUsd, c.mm);
    var marginRatio = c.marginUsd / c.shortNotionalUsd;
    var inRange = m.ratio > c.rangeLow && m.ratio < c.rangeHigh;
    var buffer = M.hedgeBuffer(marginRatio, c.observedMaxHourMove, c.mm);
    return {
      config: c,
      marks: m,
      pool: {
        pos: pos,
        valueUsd: poolValue,
        pnlUsd: poolPnl,
        composition: comp,
        fartPct: comp.fartPct,
        solPct: comp.solPct
      },
      short: {
        notionalUsd: c.shortNotionalUsd,
        marginUsd: c.marginUsd,
        entryFartUsd: entryHl,
        markFartUsd: markHl,
        unrealisedPnlUsd: shortPnl,
        equityUsd: c.marginUsd + shortPnl,
        marginRatio: marginRatio,
        liqPrice: liq.price,
        liqMoveFromEntry: liq.moveFromEntry,
        liqDistanceFromNow: liq.moveFromNow,
        bufferAfterObservedMove: buffer,
        survivesObservedMove: buffer > 0
      },
      feesEarnedUsd: fees,
      collectedFeesUsd: collectedFees,
      uncollectedFeesUsd: uncollectedFees,
      fundingReceivedUsd: funding,
      fundingMeta: state.funding || null,
      recentreCostUsd: recost,
      recentres: acc.recentres || 0,
      realisedTradesPnlUsd: realisedTrades,
      realisedPnlUsd: realisedPnl,
      unrealisedPnlUsd: unrealisedPnl,
      injectedUsd: injected,
      addedMarginUsd: injected,
      moneyInUsd: c.capitalUsd + injected,
      reserveToMarginUsd: acc.reserveToMarginUsd || 0,
      topups: Array.isArray(state.topups) ? state.topups : [],
      ilUsd: acc.ilUsd === undefined ? null : acc.ilUsd,
      currentIlUsd: currentIl,
      hedgePnlUsd: acc.hedgePnlUsd === undefined ? shortPnl : acc.hedgePnlUsd,
      hoursBelowRange: state.engine && state.engine.below ? state.engine.below.hours : (c.hoursOut || 0),
      recentreTriggerHours: state.engine ? state.engine.triggerHours : (c.confirmHours || 0),
      belowSide: state.engine && state.engine.below ? state.engine.below.side : null,
      engine: state.engine || null,
      netPnlUsd: equity - c.capitalUsd - injected,
      netPct: (equity - c.capitalUsd - injected) / (c.capitalUsd + injected),
      equityUsd: equity,
      reserveUsd: reserveUsd(c),
      inRange: inRange,
      toLowPct: m.ratio / c.rangeLow - 1,
      toHighPct: c.rangeHigh / m.ratio - 1,
      hedgeRatio: c.shortNotionalUsd / comp.fartUsd,
      entryHedgeRatio: c.shortNotionalUsd / entryComp.fartUsd,
      netFartUsd: c.shortNotionalUsd - comp.fartUsd,
      autoDeleveredFromNotional: c.autoDeleveredFromNotional || null,
      autoDeleveredFromCoverage: c.autoDeleveredFromCoverage || null
    };
  }

  // Mark the whole portfolio: every coin marked with snapshot(), plus the sum.
  // Realised + unrealised = net must hold per coin and for the total.
  function portfolioSnapshot(input) {
    var pf = input && input.portfolio ? input.portfolio : input;
    var entries = pf && Array.isArray(pf.coins) && pf.coins.length
      ? pf.coins
      : (input && input.config ? [{ id: input.strategy && input.strategy.id, symbol: "FARTCOIN", quote: "SOL", name: input.strategy && input.strategy.name, state: input }] : []);
    var coins = entries.map(function (e) {
      var st = e.state || e;
      var s = snapshot(st);
      return {
        id: e.id || (st.strategy && st.strategy.id) || "coin",
        symbol: e.symbol || "COIN",
        quote: e.quote || "USD",
        name: e.name || (st.strategy && st.strategy.name) || "Paper position",
        marketFields: e.marketFields || null,
        state: st,
        snapshot: s
      };
    });
    var totals = {
      capitalUsd: 0,
      equityUsd: 0,
      realisedPnlUsd: 0,
      unrealisedPnlUsd: 0,
      netPnlUsd: 0,
      feesEarnedUsd: 0,
      fundingReceivedUsd: 0,
      recentreCostUsd: 0,
      injectedUsd: 0,
      moneyInUsd: 0,
      reserveToMarginUsd: 0,
      topupCount: 0,
      freshTopupCount: 0,
      recentres: 0,
      inRangeCount: 0,
      coinCount: coins.length
    };
    coins.forEach(function (c) {
      var s = c.snapshot;
      totals.capitalUsd += s.config.capitalUsd;
      totals.equityUsd += s.equityUsd;
      totals.realisedPnlUsd += s.realisedPnlUsd;
      totals.unrealisedPnlUsd += s.unrealisedPnlUsd;
      totals.netPnlUsd += s.netPnlUsd;
      totals.feesEarnedUsd += s.feesEarnedUsd;
      totals.fundingReceivedUsd += s.fundingReceivedUsd;
      totals.recentreCostUsd += s.recentreCostUsd;
      totals.injectedUsd += s.injectedUsd;
      totals.moneyInUsd += s.moneyInUsd;
      totals.reserveToMarginUsd += s.reserveToMarginUsd;
      totals.topupCount += s.topups.length;
      totals.freshTopupCount += s.topups.filter(function (t) { return (t.addedMarginUsd || 0) > 0; }).length;
      totals.recentres += s.recentres;
      if (s.inRange) totals.inRangeCount += 1;
    });
    totals.netPct = totals.moneyInUsd > 0 ? totals.netPnlUsd / totals.moneyInUsd : 0;
    totals.yieldPct = totals.netPct;
    return {
      coins: coins,
      totals: totals,
      asOf: input.asOf || null,
      priceSource: (pf && pf.priceSource) || (input.priceSource) || "MOCK"
    };
  }

  // Capital-weighted forward projection across the coins.
  function portfolioProjection(input) {
    var res = portfolioSnapshot(input);
    var sumNetUsd = 0;
    var capital = 0;
    res.coins.forEach(function (c) {
      var p = projection(c.state);
      sumNetUsd += p.netUsd;
      capital += c.state.config.capitalUsd;
    });
    return {
      netUsd: sumNetUsd,
      netPct: capital > 0 ? sumNetUsd / capital : res.totals.netPct,
      capitalUsd: capital
    };
  }

  // Defaults for the strategy controls, derived from the paper config.
  function controls(state) {
    var c = state.config;
    var pos = M.makePosition(c);
    var comp = M.composition(pos, c.entryRatio, c.entrySolUsd);
    return {
      capitalUsd: c.capitalUsd,
      lpSharePct: c.poolUsd / c.capitalUsd * 100,
      leverage: c.shortNotionalUsd / c.marginUsd,
      hedgeRatioPct: c.shortNotionalUsd / comp.fartUsd * 100,
      lowerWidthPct: (1 - c.rangeLow / c.entryRatio) * 100,
      upperWidthPct: (c.rangeHigh / c.entryRatio - 1) * 100,
      rule: c.rule === "price" ? "price" : "out",
      outOfRangePct: (c.outOfRangePct === undefined ? 0 : c.outOfRangePct) * 100,
      confirmHours: c.confirmHours === undefined ? 6 : c.confirmHours,
      priceTriggerPct: (c.priceTriggerPct === undefined ? 0.05 : c.priceTriggerPct) * 100,
      hoursOut: c.hoursOut === undefined ? 0 : c.hoursOut,
      feePerDayPct: c.feePerDayBase * 100,
      fundingAprPct: c.fundingApr * 100,
      slippagePct: c.slippagePerYearPct * 100,
      otherUsd: c.otherUsd,
      recentreCostUsd: c.recentreCostUsd,
      avgHoursOutPerEvent: c.avgHoursOutPerEvent,
      hedgeRebalancePct: (c.hedgeRebalancePct === undefined ? 0.10 : c.hedgeRebalancePct) * 100,
      hedgeRebalancesPerYear: c.hedgeRebalancesPerYear === undefined ? 12 : c.hedgeRebalancesPerYear,
      targetMarginPct: c.targetMarginRatio * 100,
      autoDelever: !!c.autoDelever,
      liveFunding: c.liveFunding !== false,
      mm: c.mm
    };
  }

  // Map the UI controls onto the projection input. One place, so the page and
  // the tests cannot drift apart.
  function projectionConfig(state, overrides) {
    var c = state.config;
    var ctr = Object.assign({}, controls(state), overrides || {});
    var capital = ctr.capitalUsd;
    var lp = capital * ctr.lpSharePct / 100;
    var rangeLow = c.entryRatio * (1 - ctr.lowerWidthPct / 100);
    var rangeHigh = c.entryRatio * (1 + ctr.upperWidthPct / 100);
    return {
      capitalUsd: capital,
      poolUsd: lp,
      entryRatio: c.entryRatio,
      entrySolUsd: c.entrySolUsd,
      entryFartUsd: c.entryFartUsd,
      entryHlFartUsd: c.entryHlFartUsd === undefined ? c.entryFartUsd : c.entryHlFartUsd,
      rangeLow: rangeLow,
      rangeHigh: rangeHigh,
      hedgeRatio: ctr.hedgeRatioPct / 100,
      leverage: ctr.leverage,
      mm: ctr.mm === undefined ? c.mm : ctr.mm,
      feePerDayBase: ctr.feePerDayPct / 100,
      ilPerDayBase: c.ilPerDayBase,
      baseRangeLow: c.baseRangeLow,
      baseRangeHigh: c.baseRangeHigh,
      baseInRangePct: c.baseInRangePct,
      avgHoursOutPerEvent: ctr.avgHoursOutPerEvent,
      slippagePerYearPct: ctr.slippagePct / 100,
      otherUsd: ctr.otherUsd,
      fundingApr: ctr.fundingAprPct / 100,
      recentreCostUsd: ctr.recentreCostUsd,
      hedgeRebalancePct: ctr.hedgeRebalancePct / 100,
      hedgeRebalancesPerYear: ctr.hedgeRebalancesPerYear,
      hedgeCostBps: c.hedgeCostBps === undefined ? 10 : c.hedgeCostBps,
      hedgeFixedCostUsd: c.hedgeFixedCostUsd === undefined ? 2 : c.hedgeFixedCostUsd,
      rule: ctr.rule,
      outOfRangePct: ctr.outOfRangePct / 100,
      hoursOut: ctr.hoursOut,
      confirmHours: ctr.confirmHours,
      priceTriggerPct: ctr.priceTriggerPct / 100,
      targetMarginRatio: ctr.targetMarginPct / 100,
      observedMaxHourMove: c.observedMaxHourMove,
      autoDelever: !!ctr.autoDelever,
      liveFunding: !!ctr.liveFunding,
      markFartUsd: state.marks.fartUsd,
      markHlFartUsd: state.marks.hlFartUsd === undefined ? state.marks.fartUsd : state.marks.hlFartUsd,
      markSolUsd: state.marks.solUsd,
      markRatio: state.marks.ratio
    };
  }

  function projection(state, overrides) {
    return M.projection(projectionConfig(state, overrides));
  }

  // Build a fresh paper position from a control config, opened at today's marks.
  function openFromConfig(baseState, cfg, openedAt) {
    var s = clone(baseState);
    var marks = s.marks;
    s.asOf = openedAt;
    s.openedAt = openedAt;
    s.config = Object.assign({}, s.config, {
      capitalUsd: cfg.capitalUsd,
      poolUsd: cfg.poolUsd,
      shortNotionalUsd: cfg.shortNotionalUsd,
      marginUsd: cfg.marginUsd,
      reserveUsd: Math.abs(cfg.capitalUsd - cfg.poolUsd - cfg.marginUsd) < 1e-6
        ? 0
        : cfg.capitalUsd - cfg.poolUsd - cfg.marginUsd,
      entryRatio: marks.ratio,
      entryFartUsd: marks.fartUsd,
      entryHlFartUsd: cfg.entryHlFartUsd === undefined
        ? (marks.hlFartUsd === undefined ? marks.fartUsd : marks.hlFartUsd)
        : cfg.entryHlFartUsd,
      entrySolUsd: marks.solUsd,
      rangeLow: cfg.rangeLow,
      rangeHigh: cfg.rangeHigh,
      feePerDayBase: cfg.feePerDayBase,
      ilPerDayBase: cfg.ilPerDayBase,
      // baseRangeLow, baseRangeHigh and baseInRangePct stay at the original
      // paper calibration. The applied range must not become the new
      // calibration or the projection jumps after Apply.
      fundingApr: cfg.fundingApr,
      slippagePerYearPct: cfg.slippagePerYearPct,
      otherUsd: cfg.otherUsd,
      recentreCostUsd: cfg.recentreCostUsd,
      avgHoursOutPerEvent: cfg.avgHoursOutPerEvent === undefined ? s.config.avgHoursOutPerEvent : cfg.avgHoursOutPerEvent,
      hedgeRebalancePct: cfg.hedgeRebalancePct === undefined ? s.config.hedgeRebalancePct : cfg.hedgeRebalancePct,
      hedgeRebalancesPerYear: cfg.hedgeRebalancesPerYear === undefined ? s.config.hedgeRebalancesPerYear : cfg.hedgeRebalancesPerYear,
      hedgeCostBps: cfg.hedgeCostBps === undefined ? s.config.hedgeCostBps : cfg.hedgeCostBps,
      hedgeFixedCostUsd: cfg.hedgeFixedCostUsd === undefined ? s.config.hedgeFixedCostUsd : cfg.hedgeFixedCostUsd,
      targetMarginRatio: cfg.targetMarginRatio,
      mm: cfg.mm === undefined ? s.config.mm : cfg.mm,
      rule: cfg.rule === undefined ? (s.config.rule || "out") : cfg.rule,
      outOfRangePct: cfg.outOfRangePct === undefined ? (s.config.outOfRangePct || 0) : cfg.outOfRangePct,
      confirmHours: cfg.confirmHours === undefined ? (s.config.confirmHours === undefined ? 6 : s.config.confirmHours) : cfg.confirmHours,
      priceTriggerPct: cfg.priceTriggerPct === undefined ? (s.config.priceTriggerPct === undefined ? 0.05 : s.config.priceTriggerPct) : cfg.priceTriggerPct,
      hoursOut: cfg.hoursOut === undefined ? (s.config.hoursOut || 0) : cfg.hoursOut,
      autoDelever: cfg.autoDelever === undefined ? !!s.config.autoDelever : !!cfg.autoDelever,
      liveFunding: cfg.liveFunding === undefined
        ? (s.config.liveFunding === undefined ? true : !!s.config.liveFunding)
        : !!cfg.liveFunding,
      autoDeleveredFromNotional: cfg.autoDeleveredFromNotional === undefined
        ? (s.config.autoDeleveredFromNotional === undefined ? null : s.config.autoDeleveredFromNotional)
        : cfg.autoDeleveredFromNotional,
      autoDeleveredFromCoverage: cfg.autoDeleveredFromCoverage === undefined
        ? (s.config.autoDeleveredFromCoverage === undefined ? null : s.config.autoDeleveredFromCoverage)
        : cfg.autoDeleveredFromCoverage
    });
    s.accruals = {
      feesEarnedUsd: 0,
      fundingReceivedUsd: 0,
      recentreCostUsd: 0,
      recentres: 0,
      realisedPnlUsd: 0,
      injectedUsd: 0,
      ilUsd: 0,
      currentIlUsd: 0,
      hedgePnlUsd: 0
    };
    s.history = [{ date: openedAt.slice(0, 10), equityUsd: cfg.capitalUsd }];
    s.recentres = [];
    delete s.engine;
    // Derived data is rebuilt by js/data.js on every load. Never persist the
    // full ledger and provenance map into local storage.
    delete s.dataStatus;
    delete s.dataFields;
    return s;
  }

  // A stored paper position replaces the file only when it is structurally valid.
  function applyOverride(baseState, stored) {
    if (!stored || stored.schemaVersion !== baseState.schemaVersion) return baseState;
    if (!stored.config || !stored.marks) return baseState;
    return stored;
  }

  function validateState(state) {
    var errors = [];
    if (!state || typeof state !== "object") return ["state is not an object"];
    if (state.schemaVersion !== 1) errors.push("schemaVersion must be 1");
    if (!state.config) errors.push("missing config");
    if (!state.marks) errors.push("missing marks");
    if (state.config) {
      ["capitalUsd", "poolUsd", "shortNotionalUsd", "marginUsd", "entryRatio", "entryFartUsd", "entrySolUsd", "rangeLow", "rangeHigh", "mm"].forEach(function (k) {
        if (!isFinite(state.config[k])) errors.push("config." + k + " must be finite");
      });
      if (state.config.rangeLow >= state.config.rangeHigh) errors.push("rangeLow must be below rangeHigh");
      if (state.config.marginUsd > state.config.shortNotionalUsd) errors.push("margin cannot exceed notional");
      if (state.config.rule !== undefined && state.config.rule !== "out" && state.config.rule !== "price") {
        errors.push("config.rule must be out or price");
      }
      ["outOfRangePct", "confirmHours", "priceTriggerPct", "hoursOut"].forEach(function (k) {
        if (state.config[k] !== undefined && !isFinite(state.config[k])) errors.push("config." + k + " must be finite");
      });
      if (state.config.liveFunding !== undefined && typeof state.config.liveFunding !== "boolean") {
        errors.push("config.liveFunding must be a boolean");
      }
    }
    if (state.marks) {
      ["fartUsd", "solUsd", "ratio"].forEach(function (k) {
        if (!isFinite(state.marks[k])) errors.push("marks." + k + " must be finite");
      });
      ["poolFartUsd", "poolSolUsd", "hlFartUsd", "hlSolUsd"].forEach(function (k) {
        if (state.marks[k] !== undefined && !isFinite(state.marks[k])) errors.push("marks." + k + " must be finite");
      });
    }
    return errors;
  }

  return {
    snapshot: snapshot,
    portfolioSnapshot: portfolioSnapshot,
    portfolioProjection: portfolioProjection,
    reserveUsd: reserveUsd,
    controls: controls,
    projectionConfig: projectionConfig,
    projection: projection,
    openFromConfig: openFromConfig,
    applyOverride: applyOverride,
    validateState: validateState
  };
});
