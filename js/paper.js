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
    return cfg.capitalUsd - cfg.poolUsd - cfg.marginUsd;
  }

  // Mark the whole paper book: pool, short, accruals, equity and liquidation.
  function snapshot(state) {
    var c = state.config;
    var m = state.marks;
    var acc = state.accruals || { feesEarnedUsd: 0, fundingReceivedUsd: 0, recentreCostUsd: 0, recentres: 0 };
    var pos = M.makePosition(c);
    var comp = M.composition(pos, m.ratio, m.solUsd);
    var poolValue = M.poolValueUsd(pos, m.ratio, m.solUsd);
    var poolPnl = poolValue - c.poolUsd;
    var shortPnl = -c.shortNotionalUsd * (m.fartUsd / c.entryFartUsd - 1);
    var fees = acc.feesEarnedUsd || 0;
    var funding = acc.fundingReceivedUsd || 0;
    var recost = acc.recentreCostUsd || 0;
    var equity = c.capitalUsd + poolPnl + shortPnl + fees + funding - recost;
    var liq = M.liqDistance(m.fartUsd, c.entryFartUsd, c.shortNotionalUsd, c.marginUsd, c.mm);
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
        entryFartUsd: c.entryFartUsd,
        markFartUsd: m.fartUsd,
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
      fundingReceivedUsd: funding,
      recentreCostUsd: recost,
      recentres: acc.recentres || 0,
      unrealisedPnlUsd: poolPnl + shortPnl,
      netPnlUsd: equity - c.capitalUsd,
      netPct: (equity - c.capitalUsd) / c.capitalUsd,
      equityUsd: equity,
      reserveUsd: reserveUsd(c),
      inRange: inRange,
      toLowPct: m.ratio / c.rangeLow - 1,
      toHighPct: c.rangeHigh / m.ratio - 1,
      hedgeRatio: c.shortNotionalUsd / comp.fartUsd,
      netFartUsd: c.shortNotionalUsd - comp.fartUsd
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
      rule: "out",
      outOfRangePct: 0,
      confirmHours: 6,
      priceTriggerPct: 5,
      hoursOut: 0,
      feePerDayPct: c.feePerDayBase * 100,
      fundingAprPct: c.fundingApr * 100,
      slippagePct: c.slippagePerYearPct * 100,
      otherUsd: c.otherUsd,
      recentreCostUsd: c.recentreCostUsd,
      avgHoursOutPerEvent: c.avgHoursOutPerEvent,
      targetMarginPct: c.targetMarginRatio * 100,
      autoDelever: false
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
      rangeLow: rangeLow,
      rangeHigh: rangeHigh,
      hedgeRatio: ctr.hedgeRatioPct / 100,
      leverage: ctr.leverage,
      mm: c.mm,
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
      rule: ctr.rule,
      outOfRangePct: ctr.outOfRangePct / 100,
      hoursOut: ctr.hoursOut,
      confirmHours: ctr.confirmHours,
      priceTriggerPct: ctr.priceTriggerPct / 100,
      targetMarginRatio: ctr.targetMarginPct / 100,
      observedMaxHourMove: c.observedMaxHourMove,
      autoDelever: !!ctr.autoDelever,
      markFartUsd: state.marks.fartUsd,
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
      reserveUsd: cfg.capitalUsd - cfg.poolUsd - cfg.marginUsd,
      entryRatio: marks.ratio,
      entryFartUsd: marks.fartUsd,
      entrySolUsd: marks.solUsd,
      rangeLow: cfg.rangeLow,
      rangeHigh: cfg.rangeHigh,
      feePerDayBase: cfg.feePerDayBase,
      ilPerDayBase: cfg.ilPerDayBase,
      baseRangeLow: cfg.rangeLow,
      baseRangeHigh: cfg.rangeHigh,
      fundingApr: cfg.fundingApr,
      slippagePerYearPct: cfg.slippagePerYearPct,
      otherUsd: cfg.otherUsd,
      recentreCostUsd: cfg.recentreCostUsd,
      avgHoursOutPerEvent: cfg.avgHoursOutPerEvent,
      targetMarginRatio: cfg.targetMarginRatio
    });
    s.accruals = { feesEarnedUsd: 0, fundingReceivedUsd: 0, recentreCostUsd: 0, recentres: 0 };
    s.history = [{ date: openedAt.slice(0, 10), equityUsd: cfg.capitalUsd }];
    s.recentres = [];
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
    }
    if (state.marks) {
      ["fartUsd", "solUsd", "ratio"].forEach(function (k) {
        if (!isFinite(state.marks[k])) errors.push("marks." + k + " must be finite");
      });
    }
    return errors;
  }

  return {
    snapshot: snapshot,
    reserveUsd: reserveUsd,
    controls: controls,
    projectionConfig: projectionConfig,
    projection: projection,
    openFromConfig: openFromConfig,
    applyOverride: applyOverride,
    validateState: validateState
  };
});
