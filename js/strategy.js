(function () {
  "use strict";

  var usd = function (n, o) { return UI.fmtUsd(n, o); };
  var pct = function (n, o) { return UI.fmtPct(n, o); };
  var ratio = UI.fmtRatio;
  var price = UI.fmtPrice;

  function byId(id) { return document.getElementById(id); }
  function num(id) { return parseFloat(byId(id).value); }
  function setText(id, text) { var el = byId(id); if (el) el.textContent = text; }
  function setHtml(id, html) { var el = byId(id); if (el) el.innerHTML = html; }
  function setClass(id, cls) { var el = byId(id); if (el) el.className = cls; }
  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function safeStore() {
    try {
      return YDPresets.create(window.localStorage);
    } catch (e) {
      return YDPresets.create({ getItem: function () { return null; }, setItem: function () {}, removeItem: function () {} });
    }
  }

  var store = safeStore();
  var baseState = window.YDPaperState;
  var override = store.getPaperOverride();
  var initial = YDData.resolve(YDPaper.applyOverride(baseState, override), window.YD_LIVE, {
    forceMock: YDData.forceMockRequested(),
    now: Date.now()
  });
  var data = initial;
  var paperState = initial.state;
  var defaults = YDPaper.controls(paperState);

  // Original setup, from POOL/backtest_strategy.py. The rest of the
  // controls stay at the live paper config so the fee/funding assumptions do
  // not silently change when the preset is loaded.
  var JAKUB_ORIGINAL = {
    capitalUsd: 15000,
    lpSharePct: 10000 / 15000 * 100,
    leverage: 3,
    lowerWidthPct: 2,
    upperWidthPct: 8,
    rule: "out",
    outOfRangePct: 0,
    confirmHours: 3,
    priceTriggerPct: 5,
    hoursOut: 0,
    autoDelever: false
  };
  var activeOverride = !!override;

  var CONTROL_KEYS = {
    capitalUsd: "c-capital",
    lpSharePct: "c-lp-share",
    leverage: "c-leverage",
    hedgeRatioPct: "c-hedge",
    hedgeRebalancePct: "c-hedge-threshold",
    hedgeRebalancesPerYear: "c-hedge-rebalances",
    lowerWidthPct: "c-lower",
    upperWidthPct: "c-upper",
    outOfRangePct: "c-out",
    confirmHours: "c-confirm",
    priceTriggerPct: "c-price-trigger",
    hoursOut: "c-hours-out",
    avgHoursOutPerEvent: "c-episode",
    feePerDayPct: "c-fee",
    fundingAprPct: "c-funding",
    slippagePct: "c-slip",
    otherUsd: "c-other",
    recentreCostUsd: "c-recost",
    targetMarginPct: "c-target"
  };

  function field(path) { return data.fields[path]; }
  function badge(path, opts) { return UI.provBadge(field(path), opts || { source: true }); }
  function value(path, kind) {
    var f = field(path);
    return f ? data.formatValue(kind || f.kind, f.value) : "n/a";
  }

  var DEFS = [
    { id: "c-capital", key: "capitalUsd", label: "Paper capital", min: 5000, max: 100000, step: 500, group: "size", note: "Total paper capital: LP + Hyperliquid margin + reserve." },
    { id: "c-lp-share", key: "lpSharePct", label: "LP share of capital", min: 20, max: 90, step: "any", group: "size", note: "The rest funds the short margin first, then the reserve." },
    { id: "c-leverage", key: "leverage", label: "HL leverage", min: 1, max: 10, step: "any", group: "size", note: "Margin = short notional / leverage. Lower leverage is safer." },
    { id: "c-hedge", key: "hedgeRatioPct", label: "Hedge ratio", min: 50, max: 200, step: "any", group: "size", note: "Target short notional as a percent of the entry FART leg. 100% matches the leg; above that over-hedges." },
    { id: "c-hedge-threshold", key: "hedgeRebalancePct", label: "Hedge rebalance threshold", min: 2, max: 50, step: 1, group: "size", note: "Rebalance the short when current coverage drifts this far from the entry target. 10% is the working assumption." },
    { id: "c-hedge-rebalances", key: "hedgeRebalancesPerYear", label: "Hedge rebalances / yr", min: 0, max: 60, step: 1, group: "size", note: "Assumed rebalances per year at a 10% threshold. The model scales the count with the threshold." },
    { id: "c-lower", key: "lowerWidthPct", label: "Range below entry", min: 0.5, max: 10, step: 0.1, group: "range", note: "Lower bound as a percent below the paper entry ratio." },
    { id: "c-upper", key: "upperWidthPct", label: "Range above entry", min: 0.5, max: 20, step: 0.1, group: "range", note: "Upper bound as a percent above the paper entry ratio." },
    { id: "c-rule", key: "rule", label: "Re-centre rule", type: "select", group: "range", options: [{ value: "out", label: "Out of range + confirmation" }, { value: "price", label: "Price move from center" }], note: "The rule decides when the paper range would be moved. It does not send anything." },
    { id: "c-out", key: "outOfRangePct", label: "Out-of-range threshold", min: 0, max: 5, step: 0.1, group: "range", note: "How far outside the bound before the clock starts." },
    { id: "c-confirm", key: "confirmHours", label: "Confirmation time", min: 0, max: 24, step: 1, group: "range", note: "Hours outside before a re-centre is allowed." },
    { id: "c-price-trigger", key: "priceTriggerPct", label: "Price trigger", min: 1, max: 20, step: 0.5, group: "range", note: "Used only by the price-move rule: distance from the range center." },
    { id: "c-hours-out", key: "hoursOut", label: "Paper hours outside", min: 0, max: 48, step: 1, group: "range", note: "A paper clock. The model ignores it while the mark is in range; move it only when the mark is outside." },
    { id: "c-episode", key: "avgHoursOutPerEvent", label: "Avg hours out per event", min: 6, max: 168, step: 2, group: "range", note: "Assumption used to turn out-of-range time into re-centre count." },
    { id: "c-fee", key: "feePerDayPct", label: "Fee yield at calibration", min: 0.1, max: 3, step: 0.05, group: "costs", note: "Mock fee yield at the paper -2%/+8% calibration width. The model scales it with the selected range width." },
    { id: "c-funding", key: "fundingAprPct", label: "Funding APR", min: -30, max: 50, step: 1, group: "costs", note: "Positive means the short is paid. Negative means the short pays. Disabled while follow-live is on." },
    { id: "c-live-funding", key: "liveFunding", label: "Follow live 7d funding", type: "check", group: "costs", wide: true, note: "When a snapshot exists, the Hyperliquid seven-day mean replaces the slider. Turn this off to use a hand-entered funding assumption." },
    { id: "c-slip", key: "slippagePct", label: "Slippage and gas", min: 0, max: 10, step: 0.01, group: "costs", note: "Percent of LP value per year. Mock assumption." },
    { id: "c-other", key: "otherUsd", label: "Other annual cost", min: 0, max: 2000, step: 50, group: "costs", note: "Transfers, gas, subscriptions. Flat USD per year." },
    { id: "c-recost", key: "recentreCostUsd", label: "Cost per re-centre", min: 5, max: 100, step: 0.1, group: "costs", note: "Swap fees, slippage and gas each time the range moves." },
    { id: "c-target", key: "targetMarginPct", label: "Target margin ratio", min: 20, max: 60, step: 1, group: "safety", note: "The top-up target. 40% is the working rule." },
    { id: "c-autodelever", key: "autoDelever", label: "Auto-deleverage at target", type: "check", group: "safety", note: "When margin is below target, cut the short instead of posting more cash." }
  ];

  var GROUPS = [
    { id: "size", index: "02", title: "Size and hedge", meta: "Capital / LP / short", open: true, footer: '<div class="control-readout" id="hedge-readout">Coverage now <b id="hedge-cover"></b>, entry basis <b id="hedge-target"></b>, drift <b id="hedge-drift"></b>. <b id="hedge-action"></b></div>' },
    { id: "range", index: "03", title: "Range and re-centre", meta: "When to move", open: true, footer: '<div class="control-readout" id="trigger-readout">Projected trigger: <b id="trigger-state">In range</b> <span id="trigger-note"></span></div>' },
    { id: "costs", index: "04", title: "Cost assumptions", meta: "Fees / funding / slippage", open: false, footer: '<div class="control-readout">At this width: fee <b id="eff-fee"></b> in range, IL <b id="eff-il"></b> per day, time in range <b id="eff-inrange"></b>. Funding <b id="eff-funding"></b>.</div>' },
    { id: "safety", index: "05", title: "Margin safety", meta: "Top-up / auto-deleverage", open: false, footer: "" }
  ];

  function controlHtml(def) {
    var v = defaults[def.key];
    var html = '<div class="control' + (def.wide ? " control--wide" : "") + '">';
    if (def.type === "check") {
      return html +
        '<label class="control-check"><input type="checkbox" id="' + def.id + '"' + (v ? " checked" : "") + ">" +
          "<span><b>" + def.label + "</b><small>" + def.note + "</small></span></label>" +
        "</div>";
    }
    if (def.type === "select") {
      return html +
        '<div class="control-head"><label for="' + def.id + '">' + def.label + "</label></div>" +
        '<select class="select" id="' + def.id + '">' +
          def.options.map(function (o) {
            return '<option value="' + o.value + '"' + (v === o.value ? " selected" : "") + ">" + o.label + "</option>";
          }).join("") +
        "</select>" +
        '<div class="control-note">' + def.note + "</div>" +
        "</div>";
    }
    return html +
      '<div class="control-head"><label for="' + def.id + '">' + def.label + '</label><output id="' + def.id + '-out" for="' + def.id + '"></output></div>' +
      '<input id="' + def.id + '" type="range" min="' + def.min + '" max="' + def.max + '" step="' + def.step + '" value="' + v + '">' +
      '<div class="control-note">' + def.note + "</div>" +
      "</div>";
  }

  function groupHtml(group) {
    var defs = DEFS.filter(function (d) { return d.group === group.id; });
    return '<details class="section control-group"' + (group.open ? " open" : "") + ">" +
      '<summary class="sec-head"><span class="sec-index">' + group.index + '</span><h2 id="group-' + group.id + '">' + group.title + '</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">' + group.meta + "</span></summary>" +
      '<div class="panel"><div class="control-grid">' + defs.map(controlHtml).join("") + "</div>" + group.footer + "</div>" +
      "</details>";
  }

  function read() {
    return {
      capitalUsd: num("c-capital"),
      lpSharePct: num("c-lp-share"),
      leverage: num("c-leverage"),
      hedgeRatioPct: num("c-hedge"),
      hedgeRebalancePct: num("c-hedge-threshold"),
      hedgeRebalancesPerYear: num("c-hedge-rebalances"),
      lowerWidthPct: num("c-lower"),
      upperWidthPct: num("c-upper"),
      rule: byId("c-rule").value,
      outOfRangePct: num("c-out"),
      confirmHours: num("c-confirm"),
      priceTriggerPct: num("c-price-trigger"),
      hoursOut: num("c-hours-out"),
      avgHoursOutPerEvent: num("c-episode"),
      feePerDayPct: num("c-fee"),
      fundingAprPct: num("c-funding"),
      slippagePct: num("c-slip"),
      otherUsd: num("c-other"),
      recentreCostUsd: num("c-recost"),
      targetMarginPct: num("c-target"),
      autoDelever: byId("c-autodelever").checked,
      liveFunding: byId("c-live-funding").checked
    };
  }

  function setControls(obj) {
    Object.keys(CONTROL_KEYS).forEach(function (key) {
      if (obj[key] !== undefined && obj[key] !== null) byId(CONTROL_KEYS[key]).value = obj[key];
    });
    if (obj.rule === "out" || obj.rule === "price") byId("c-rule").value = obj.rule;
    if (typeof obj.autoDelever === "boolean") byId("c-autodelever").checked = obj.autoDelever;
    if (typeof obj.liveFunding === "boolean") byId("c-live-funding").checked = obj.liveFunding;
    render();
  }

  function positionFrom(cfg) {
    return YDModel.makePosition({
      poolUsd: cfg.poolUsd,
      entryRatio: cfg.entryRatio,
      entryFartUsd: cfg.entryFartUsd,
      entrySolUsd: cfg.entrySolUsd,
      rangeLow: cfg.rangeLow,
      rangeHigh: cfg.rangeHigh
    });
  }

  function scenarioAt(cfg, p, move, solMove) {
    return YDModel.scenario(positionFrom(cfg), {
      baseFartUsd: cfg.markFartUsd,
      baseSolUsd: cfg.markSolUsd,
      baseHlFartUsd: cfg.markHlFartUsd,
      entryFartUsd: cfg.entryFartUsd,
      entryHlFartUsd: cfg.entryHlFartUsd,
      fartMove: move,
      solMove: solMove || 0,
      shortNotional: p.allocation.notionalUsd,
      margin: p.allocation.marginUsd,
      mm: cfg.mm
    });
  }

  function updateControlOutputs(ctr, cfg, p) {
    setText("c-capital-out", usd(ctr.capitalUsd));
    setText("c-lp-share-out", ctr.lpSharePct.toFixed(1) + "% / " + usd(cfg.poolUsd));
    setText("c-leverage-out", ctr.leverage.toFixed(2) + "x");
    setText("c-hedge-out", ctr.hedgeRatioPct.toFixed(1) + "%");
    setText("c-hedge-threshold-out", ctr.hedgeRebalancePct.toFixed(0) + "%");
    setText("c-hedge-rebalances-out", ctr.hedgeRebalancesPerYear.toFixed(0) + " / yr");
    setText("c-lower-out", "-" + ctr.lowerWidthPct.toFixed(1) + "%");
    setText("c-upper-out", "+" + ctr.upperWidthPct.toFixed(1) + "%");
    setText("c-out-out", ctr.outOfRangePct.toFixed(1) + "%");
    setText("c-confirm-out", ctr.confirmHours + "h");
    setText("c-price-trigger-out", ctr.priceTriggerPct.toFixed(1) + "%");
    setText("c-hours-out-out", ctr.hoursOut + "h");
    setText("c-episode-out", ctr.avgHoursOutPerEvent + "h");
    setText("c-fee-out", ctr.feePerDayPct.toFixed(2) + "%/day");
    setText("c-funding-out", (ctr.fundingAprPct >= 0 ? "+" : "") + ctr.fundingAprPct.toFixed(0) + "%/yr");
    setText("c-slip-out", ctr.slippagePct.toFixed(2) + "%/yr");
    setText("c-other-out", usd(ctr.otherUsd));
    setText("c-recost-out", usd(ctr.recentreCostUsd, { decimals: 2 }));
    setText("c-target-out", ctr.targetMarginPct.toFixed(0) + "%");
    setText("eff-fee", (p.assumptions.feePerDay * 100).toFixed(2) + "%/day");
    setText("eff-il", (p.assumptions.ilPerDay * 100).toFixed(3) + "%/day");
    setText("eff-inrange", pct(p.assumptions.inRangePct, { decimals: 0 }));
    var fundF = field("market.fundingApr7d");
    setText("eff-funding", ctr.liveFunding && fundF && (fundF.status === "live" || fundF.status === "stale")
      ? pct(ctr.fundingAprPct / 100) + " / live 7d"
      : pct(ctr.fundingAprPct / 100) + " / input");
  }

  function updateHero(cfg, p) {
    setText("out-net-pct", (p.netPct * 100).toFixed(1));
    setText("out-net-usd", usd(p.netUsd, { sign: true }));
    setClass("out-net-usd", p.netUsd >= 0 ? "green" : "red");
    setClass("out-net-2", p.netUsd >= 0 ? "green" : "red");
    setText("out-breakeven", pct(p.breakevenFeePerDay, { decimals: 2 }) + "/day");
    setText("out-liq-pct", (p.liq.moveFromNow * 100).toFixed(1));
    setText("out-liq-price", price(p.liq.price));
    setText("out-margin-now", (p.allocation.marginRatio * 100).toFixed(1) + "%");
    setText("out-buffer", pct(p.bufferAfterObservedMove));

    var stress20 = scenarioAt(cfg, p, 0.2);
    var stress50 = scenarioAt(cfg, p, 0.5);
    var stress100 = scenarioAt(cfg, p, 1.0);
    setText("out-stress", usd(stress100.pnl, { sign: true }) + (stress100.liquidated ? " (LIQ)" : ""));
    setClass("out-stress", "hero-big " + (stress100.pnl >= 0 ? "green" : "red"));
    setText("out-stress-50", usd(stress50.pnl, { sign: true }) + (stress50.liquidated ? " (LIQ)" : ""));
    setText("out-stress-20", usd(stress20.pnl, { sign: true }) + (stress20.liquidated ? " (LIQ)" : ""));

    setText("out-capital", usd(cfg.capitalUsd));
    setText("out-lp", usd(cfg.poolUsd));
    setText("out-hl-margin", usd(p.allocation.marginUsd));
    setText("out-reserve", usd(p.allocation.reserveUsd));
    setText("out-budget", p.allocation.overBudget ? "OVER BUDGET" : "covered");
    setClass("out-budget", p.allocation.overBudget ? "red" : "green");
  }

  function updateHedge(p) {
    setText("hedge-cover", pct(p.hedge.currentCoverage));
    setText("hedge-target", pct(p.hedge.targetCoverage));
    setText("hedge-drift", pct(p.hedge.drift, { sign: true }));
    var action = p.hedge.needsRebalance
      ? "Rebalance now: " + (p.hedge.deltaNotional >= 0 ? "buy " : "sell ") + usd(Math.abs(p.hedge.deltaNotional)) + " of short, cost " + usd(p.hedge.currentActionCostUsd, { decimals: 2 }) + "."
      : "Inside the threshold.";
    var cut = paperState.config.autoDeleveredFromNotional;
    if (cut) {
      action += " Auto-delevered from " + usd(cut) + " (" + pct(paperState.config.autoDeleveredFromCoverage) + " cover).";
    }
    setText("hedge-action", action);
    if (byId("hedge-action")) byId("hedge-action").style.color = p.hedge.needsRebalance ? "var(--amber)" : "var(--green)";
  }

  function updateTrigger(p) {
    var el = byId("trigger-state");
    if (el) {
      el.textContent = p.trigger.reason;
      el.className = p.trigger.triggered ? "red" : p.trigger.pending ? "amber" : "green";
    }
    var hero = byId("out-trigger-state");
    if (hero) {
      hero.textContent = p.trigger.reason;
      hero.className = p.trigger.triggered ? "red" : p.trigger.pending ? "amber" : "green";
    }
    setText("trigger-note", "To low " + (p.trigger.toLowPct * 100).toFixed(1) + "%, to high +" + (p.trigger.toHighPct * 100).toFixed(1) + "%. Rule: " + (p.trigger.rule === "price" ? "price move" : "out of range"));
  }

  function barW(v, max) {
    return Math.max(0.4, Math.abs(v) / Math.max(max, 1) * 50).toFixed(2) + "%";
  }

  function updateWaterfall(p) {
    var max = Math.max.apply(null, p.steps.map(function (s) { return Math.abs(s.value); }).concat([Math.abs(p.netUsd), 1]));
    var rows = p.steps.map(function (s) {
      var positive = s.value >= 0;
      return '<div class="wf-row">' +
        '<span class="wf-label">' + s.label + "</span>" +
        '<span class="wf-track"><i class="wf-bar ' + (positive ? "pos" : "neg") + '" style="width:' + barW(s.value, max) + '"></i></span>' +
        '<span class="wf-amount ' + (positive ? "pos" : "neg") + '">' + usd(s.value, { sign: true }) + "</span>" +
      "</div>";
    }).join("");
    setHtml("wf-rows", rows +
      '<div class="wf-net"><span class="wf-label">Net base</span><span class="wf-track"><i class="wf-bar net" style="width:' + barW(p.netUsd, max) + '"></i></span>' +
      '<span class="wf-amount net">' + usd(p.netUsd, { sign: true }) + '<span class="wf-pct">' + pct(p.netPct, { sign: true }) + " / yr</span></span></div>");

    setText("out-fees", usd(p.feesUsd, { sign: true }));
    setText("out-il", usd(p.ilUsd, { sign: true }));
    setText("out-rebal", usd(p.rebalanceUsd, { sign: true }));
    setText("out-hedge", usd(p.hedgeCostUsd, { sign: true }));
    setText("out-hedge-events", p.hedge.rebalancesPerYear.toFixed(1) + "/yr");
    setText("out-funding", usd(p.fundingUsd, { sign: true }));
    setText("out-inrange", pct(p.assumptions.inRangePct, { decimals: 0 }));
    setText("out-recentres", p.recentresPerYear.toFixed(1) + "/yr");
    setText("out-breakeven-2", pct(p.breakevenFeePerDay, { decimals: 2 }) + "/day");
    setText("out-net-2", usd(p.netUsd, { sign: true }));
    setText("projection-note", "Fees and IL accrue only while in range. Re-centres are " + p.recentresPerYear.toFixed(1) + " per year from " + pct(p.assumptions.effectiveOutOfRangePct, { decimals: 0 }) + " effective out-of-range time and " + p.assumptions.episodeHours.toFixed(0) + "h per episode. Hedge rebalances are " + p.hedge.rebalancesPerYear.toFixed(1) + " per year at a " + pct(p.hedge.thresholdPct, { decimals: 0 }) + " threshold. Funding is applied to " + usd(p.allocation.notionalUsd) + " of short at " + pct(p.steps[5].value / Math.max(p.allocation.notionalUsd, 1)) + " APR" + (read().liveFunding ? " from the live 7d mean" : " from the hand-entered assumption") + ".");
  }

  function aprPct(v) {
    return typeof v === "number" && isFinite(v) ? (v * 100).toFixed(1) + "%" : "n/a";
  }

  function perDayPct(v) {
    return typeof v === "number" && isFinite(v) ? (v * 100 / 365).toFixed(3) + "%" : "n/a";
  }

  function hoursText(v) {
    return typeof v === "number" && isFinite(v) ? v.toFixed(1) + "h" : "n/a";
  }

  function daysText(v) {
    return typeof v === "number" && isFinite(v) ? v.toFixed(1) + "d" : "n/a";
  }

  function signedPct(v, decimals) {
    if (typeof v !== "number" || !isFinite(v)) return "n/a";
    return (v >= 0 ? "+" : "") + (v * 100).toFixed(decimals) + "%";
  }

  function changePct(v) {
    if (typeof v !== "number" || !isFinite(v)) return "n/a";
    return (v * 100).toFixed(0) + "%";
  }

  function fixed3(v) {
    return typeof v === "number" && isFinite(v) ? v.toFixed(3) : "n/a";
  }

  function historyField() {
    var H = window.YD_HISTORY;
    if (!H || !YDProvenance) return null;
    return YDProvenance.withFreshness({
      path: "view.yieldHistory",
      status: "live",
      source: "GeckoTerminal + DefiLlama",
      fetchedAt: H.generatedAt,
      maxAgeMs: 7 * 86400000,
      note: "Historical fee-yield study. Rebuild with node services/yield-history/build.js."
    }, Date.now());
  }

  function yieldSectionHtml() {
    var H = window.YD_HISTORY;
    if (!H || !H.stats || !H.stats.daily) {
      return '<section class="section" aria-labelledby="waves-title">' +
        '<div class="sec-head"><span class="sec-index">08</span><h2 id="waves-title">Fee yield waves</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">No history snapshot</span></div>' +
        '<div class="panel pad"><div class="panel-note">js/yield-history.js is missing. Run <code>node services/yield-history/fetch.js</code> and <code>node services/yield-history/build.js</code>.</div></div>' +
        "</section>";
    }
    var d = H.stats.daily;
    var c = H.stats.crowding;
    var hr = H.stats.hourly;
    var badge = UI.provBadge(historyField(), { source: true });
    var maxBand = Math.max.apply(null, d.bands.map(function (b) { return b.share; }).concat([0.01]));
    var bands = d.bands.map(function (b) {
      var label = b.maxPerDay === null
        ? "over " + (b.minPerDay * 100).toFixed(2)
        : (b.minPerDay * 100).toFixed(2) + "-" + (b.maxPerDay * 100).toFixed(2);
      return '<div class="band-row"><span>' + label + "%/day</span>" +
        '<span class="band-track"><i class="band-bar" style="width:' + (b.share / maxBand * 100).toFixed(1) + '%"></i></span>' +
        "<b>" + (b.share * 100).toFixed(0) + "%</b></div>";
    }).join("");
    var above = function (t) {
      var row = d.shares.filter(function (s) { return Math.abs(s.perDay - t) < 1e-12; })[0];
      return row ? (row.share * 100).toFixed(0) + "%" : "n/a";
    };
    var spent = d.concentration.daysForHalf;
    var current = d.current;
    var spikeH = hoursText(hr.spikeHalfLifeHours);
    var yieldH = hoursText(hr.yieldHalfLifeHours);
    var dailyH = daysText(c.yieldHalfLifeDaysRealized);
    var tvl3 = c.afterTopQuartile3d.tvlLog;
    var vol3 = c.afterTopQuartile3d.volumeLog;
    var decayNote = "A volume burst is mostly gone in about " + spikeH +
      "; the hourly fee yield itself reverts with a half-life of " + yieldH +
      ". After a top-quartile day the median day kept " + changePct(c.medianYieldRatio1d) +
      " of its fee yield the next day and " + changePct(c.medianYieldRatio3d) +
      " after three days. Almost all of that decay is volume (" + changePct(vol3) +
      "), not TVL (" + signedPct(tvl3, 0) +
      "): daily TVL moves with FART price at " + fixed3(c.tvlPriceCorr) +
      ", so flow is not separable at this resolution. That is what the collector exists to fix.";
    return '<section class="section" aria-labelledby="waves-title">' +
      '<div class="sec-head"><span class="sec-index">08</span><h2 id="waves-title">Fee yield waves</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Realized pool fees / ' + d.n + ' completed days ' + badge + '</span></div>' +
      '<div class="chart-grid">' +
        '<div class="panel chart-panel">' +
          '<div class="chart-head"><h3>Daily fee yield</h3><span class="sec-meta">APR / log scale</span></div>' +
          '<div class="chart-wrap" id="yield-chart"></div>' +
          '<div class="chart-legend"><span><i class="legend-line" style="background:var(--blue)"></i>Daily realized</span><span><i class="legend-rule"></i>p10 ' + aprPct(d.realized.p10) + " / p90 " + aprPct(d.realized.p90) + '</span><span><i class="legend-line" style="background:var(--muted)"></i>median ' + aprPct(d.realized.p50) + "</span></div>" +
          '<div class="chart-note">One point per completed UTC day, ' + esc(H.window.start) + " to " + esc(H.window.end) + ". Realized yield is DefiLlama's apyBase for this pool, which includes the adaptive fee. The same days priced with the pool's base 0.16% fee alone give a median of " + aprPct(d.conservative.p50) + " APR (" + perDayPct(d.conservative.p50) + "/day), so the base rate is a floor, not the fee LPs actually receive. This is the recent regime; earlier months had days above 2%/day." +
          "</div>" +
        "</div>" +
        '<div class="panel pad">' +
          '<div class="label">Distribution / ' + d.n + ' days</div>' +
          '<div class="wave-stats">' +
            '<div class="wave-stat"><span class="label">p10</span><b>' + aprPct(d.realized.p10) + '</b><small>' + perDayPct(d.realized.p10) + "/day</small></div>" +
            '<div class="wave-stat"><span class="label">Median</span><b>' + aprPct(d.realized.p50) + '</b><small>' + perDayPct(d.realized.p50) + "/day</small></div>" +
            '<div class="wave-stat"><span class="label">p90</span><b>' + aprPct(d.realized.p90) + '</b><small>' + perDayPct(d.realized.p90) + "/day</small></div>" +
          "</div>" +
          '<div class="band-list">' + bands + "</div>" +
          '<div class="panel-note">' + above(0.001) + " of days earned at least 0.10%/day (37% APR) and " + above(0.002) + " at least 0.20%/day (73% APR). Half of the fees came from " + spent + " of the " + d.n + " days. The last completed day, " + esc(current.asOf) + ", was " + aprPct(current.realizedApr) + " APR, the " + Math.round(current.percentile * 100) + "th percentile of this window. Seven-day mean " + aprPct(d.last7RealizedApr) + ".</div>" +
        "</div>" +
      "</div>" +
      '<div class="panel pad wave-crowd">' +
        '<div class="label">How the wave decays</div>' +
        '<div class="mini-grid">' +
          "<div><span>Hourly fee-yield half-life</span><b>" + yieldH + "</b></div>" +
          "<div><span>Volume spike half-life</span><b>" + spikeH + "</b></div>" +
          "<div><span>Daily yield half-life</span><b>" + dailyH + "</b></div>" +
          "<div><span>TVL 3d after a top-quartile day</span><b>" + signedPct(tvl3, 1) + "</b></div>" +
          "<div><span>Volume 3d after a top-quartile day</span><b class=\"red\">" + changePct(vol3) + "</b></div>" +
          "<div><span>TVL vs FART price, 90d</span><b>" + fixed3(c.tvlPriceCorr) + "</b></div>" +
        "</div>" +
        '<div class="panel-note">' + decayNote + "</div>" +
      "</div>" +
    "</section>";
  }

  function renderYieldChart() {
    var H = window.YD_HISTORY;
    var el = byId("yield-chart");
    if (!H || !H.daily || !el) return;
    var mobile = window.innerWidth < 640;
    setHtml("yield-chart", YDChart.yieldChart({
      points: H.daily.map(function (r) { return { date: r.d, apr: r.apyBase / 100 }; }),
      p10: H.stats.daily.realized.p10,
      p50: H.stats.daily.realized.p50,
      p90: H.stats.daily.realized.p90,
      width: mobile ? 360 : 720,
      height: mobile ? 250 : 260,
      label: "Daily realized fee yield for the Orca FARTCOIN/SOL pool, " + H.window.start + " to " + H.window.end + ", with p10, median and p90 reference lines."
    }));
  }

  function updateCharts(cfg, p) {
    var pos = positionFrom(cfg);
    var series = YDModel.pnlSeries(pos, {
      baseFartUsd: cfg.markFartUsd,
      baseSolUsd: cfg.markSolUsd,
      baseHlFartUsd: cfg.markHlFartUsd,
      entryFartUsd: cfg.entryFartUsd,
      entryHlFartUsd: cfg.entryHlFartUsd,
      shortNotional: p.allocation.notionalUsd,
      margin: p.allocation.marginUsd,
      mm: cfg.mm
    }, cfg.markFartUsd * 0.85, cfg.markFartUsd * 1.6, 90);

    var mobile = window.innerWidth < 640;
    setHtml("pnl-chart", YDChart.pnlChart({
      points: series,
      width: mobile ? 360 : 720,
      height: mobile ? 250 : 240,
      band: { low: cfg.rangeLow * cfg.markSolUsd, high: cfg.rangeHigh * cfg.markSolUsd },
      markers: [
        { price: cfg.markFartUsd, label: "NOW " + price(cfg.markFartUsd), kind: "current" },
        { price: p.liq.price, label: "LIQ " + price(p.liq.price), kind: "liq" }
      ],
      label: "Instant P&L against FART price, with SOL at " + price(cfg.markSolUsd) + ". Liquidation at " + price(p.liq.price) + "."
    }));

    var widths = [0.01, 0.015, 0.02, 0.03, 0.04, 0.05, 0.07, 0.1, 0.13, 0.16, 0.2];
    var sweep = YDModel.widthSweep(cfg, widths);
    setHtml("risk-chart", YDChart.riskChart({
      points: sweep.map(function (pt) { return { riskPct: pt.riskPct, netPct: pt.netPct }; }),
      current: { riskPct: p.assumptions.outOfRangePct, netPct: p.netPct },
      width: mobile ? 360 : 720,
      height: 220,
      label: "Out-of-range time against projected net APR for symmetric range widths from 1 to 20 percent."
    }));

    var rows = [0.2, 0.5, 1.0].map(function (move) {
      var s = scenarioAt(cfg, p, move);
      return '<div class="stress-row">' +
        "<span>FART +" + Math.round(move * 100) + "%</span>" +
        '<b class="' + (s.pnl >= 0 ? "green" : "red") + '">' + usd(s.pnl, { sign: true }) + "</b>" +
        "<span>" + pct(s.pnl / cfg.capitalUsd, { decimals: 0 }) + "</span>" +
        "<span>" + (s.liquidated ? UI.tag("LIQ", "crit") : UI.tag("SOLVENT", "good")) + "</span>" +
      "</div>";
    }).join("");
    setHtml("stress-cells", '<div class="stress-head"><span>Move</span><span>P&L</span><span>Of paper capital</span><span>State</span></div>' + rows);
  }

  function updateSafety(p) {
    setText("safety-liq", "+" + (p.liq.moveFromNow * 100).toFixed(1) + "%");
    setText("safety-liq-sub", price(p.liq.price) + " / margin " + (p.allocation.marginRatio * 100).toFixed(1) + "%");
    setText("safety-topup", usd(p.plan.topUpUsd));
    setText("safety-topup-sub", "to reach " + (p.plan.targetMarginRatio * 100).toFixed(0) + "%; reserve " + (p.plan.topUpCovered ? "covers it" : "does not cover it"));
    setText("safety-observed", (p.plan.requiredMarginRatioForMove * 100).toFixed(1) + "%");
    setText("safety-observed-sub", "minimum margin / max " + p.plan.maxLeverageForMove.toFixed(2) + "x");
    setText("safety-delever", p.plan.autoDelever ? (p.plan.deleverNotionalUsd < p.allocation.notionalUsd ? usd(p.plan.deleverNotionalUsd) : "not needed") : "off");
    setText("safety-delever-sub", p.plan.autoDelever ? "notional after auto-deleverage" : "enable auto-deleverage to see the cut");

    var parts = [];
    if (!p.plan.survivesObservedMove) {
      parts.push("A repeat of the <strong>+22.5% one-hour move</strong> liquidates this short. You need at least <b>" + (p.plan.requiredMarginRatioForMove * 100).toFixed(1) + "%</b> margin, which is max <b>" + p.plan.maxLeverageForMove.toFixed(2) + "x</b>.");
    } else {
      parts.push("A repeat of the <strong>+22.5% one-hour move</strong> leaves <b>" + pct(p.bufferAfterObservedMove) + "</b> of notional buffer at this leverage.");
    }
    if (p.plan.topUpUsd > 0) {
      parts.push("Top up <b>" + usd(p.plan.topUpUsd) + "</b> to reach " + (p.plan.targetMarginRatio * 100).toFixed(0) + "% margin. The reserve " + (p.plan.topUpCovered ? "covers it" : "does not cover it") + ".");
    }
    if (p.allocation.overBudget) {
      parts.push("<b>The split is over budget</b> by " + usd(-p.allocation.reserveUsd) + ". Cut the LP share or raise capital.");
    }
    if (p.plan.autoDelever && p.plan.deleverNotionalUsd < p.allocation.notionalUsd) {
      parts.push("Auto-deleverage would cut the short to <b>" + usd(p.plan.deleverNotionalUsd) + "</b>.");
    }
    var alert = byId("safety-alert");
    if (alert) {
      alert.innerHTML = parts.join(" ");
      alert.className = "alert-box" + (p.plan.survivesObservedMove && !p.allocation.overBudget ? "" : " bad");
    }
  }

  var rangeQuote = YDRange.autoQuote(paperState.marks.ratio);
  var rangeView = null;
  var drag = null;
  var dragRaf = 0;
  var pendingPrice = null;

  function renderRangeDesk(cfg, p, ctr) {
    var host = byId("range-desk");
    if (!host) return;
    var comp = YDModel.composition(positionFrom(cfg), cfg.markRatio, cfg.markSolUsd);
    var lowPrice = cfg.rangeLow * cfg.markSolUsd;
    var highPrice = cfg.rangeHigh * cfg.markSolUsd;
    var nowPrice = cfg.markRatio * cfg.markSolUsd;
    var entryPrice = cfg.entryRatio * cfg.markSolUsd;
    var win = drag && drag.window ? drag.window : YDRange.axisWindow(lowPrice, highPrice, nowPrice, entryPrice);
    rangeView = { window: win, lowPrice: lowPrice, highPrice: highPrice, solUsd: cfg.markSolUsd };
    var rule = ctr && ctr.rule === "price" ? "price" : "out";
    var triggerHours = rule === "out" && ctr && isFinite(ctr.confirmHours) ? ctr.confirmHours : null;
    var triggerLabel = rule === "out"
      ? (triggerHours + "h below re-centres")
      : ("Price trigger ±" + Number(ctr.priceTriggerPct).toFixed(1) + "% from centre");
    host.innerHTML = YDRange.deskHtml({
      low: cfg.rangeLow,
      high: cfg.rangeHigh,
      now: cfg.markRatio,
      entry: cfg.entryRatio,
      solUsd: cfg.markSolUsd,
      quote: rangeQuote,
      window: win,
      lowerWidthPct: (1 - cfg.rangeLow / cfg.entryRatio) * 100,
      upperWidthPct: (cfg.rangeHigh / cfg.entryRatio - 1) * 100,
      paper: { low: paperState.config.rangeLow, high: paperState.config.rangeHigh },
      liqPrice: p.liq.price,
      triggerHours: triggerHours,
      triggerLabel: triggerLabel,
      recentres: paperState.recentres || [],
      interactive: true,
      showPresets: true,
      fartPct: comp.fartPct,
      solPct: comp.solPct,
      feesUsd: paperState.accruals ? paperState.accruals.feesEarnedUsd : null,
      netApr: p.netPct,
      hedgeCover: p.hedge.currentCoverage,
      liqDistance: p.liq.moveFromNow,
      stripTitle: "Selected config / not applied",
      depositLabel: "Selected split",
      feesLabel: "Paper fees",
      feesSub: "applied position",
      aprSub: "selected config"
    });
  }

  // The desk is rebuilt from innerHTML on every change, so the focused
  // slider or button would be replaced and keyboard stepping would stop after
  // one press. Remember what had focus, rebuild, put focus back.
  function focusKey() {
    var el = document.activeElement;
    if (!el || !el.getAttribute) return null;
    if (el.hasAttribute("data-edge")) return { edge: el.getAttribute("data-edge") };
    if (el.hasAttribute("data-step")) return { step: el.getAttribute("data-step") };
    if (el.hasAttribute("data-range-preset")) return { preset: el.getAttribute("data-range-preset") };
    if (el.hasAttribute("data-quote-toggle")) return { quote: true };
    if (el.id === "rp-low" || el.id === "rp-high") return { input: el.id };
    return null;
  }

  function restoreFocus(key) {
    if (!key) return;
    var selector = key.edge ? '[data-edge="' + key.edge + '"]'
      : key.step ? '[data-step="' + key.step + '"]'
        : key.preset ? '[data-range-preset="' + key.preset + '"]'
          : key.quote ? "[data-quote-toggle]"
            : key.input ? "#" + key.input : null;
    var el = selector ? root.querySelector(selector) : null;
    if (el) el.focus();
  }

  function renderKeepingFocus() {
    var key = focusKey();
    render();
    restoreFocus(key);
  }

  function setRangeWidths(lower, upper) {
    byId("c-lower").value = String(Number(YDRange.clamp(lower, 0.5, 10).toFixed(2)));
    byId("c-upper").value = String(Number(YDRange.clamp(upper, 0.5, 20).toFixed(2)));
    renderKeepingFocus();
  }

  function setRangeEdge(edge, priceUsd) {
    if (!isFinite(priceUsd) || priceUsd <= 0) return;
    var sol = rangeView ? rangeView.solUsd : paperState.marks.solUsd;
    var entry = paperState.config.entryRatio;
    var ratio = priceUsd / sol;
    if (edge === "low") setRangeWidths((1 - ratio / entry) * 100, num("c-upper"));
    else setRangeWidths(num("c-lower"), (ratio / entry - 1) * 100);
  }

  function scheduleEdge(edge, price) {
    pendingPrice = price;
    if (dragRaf) return;
    dragRaf = requestAnimationFrame(function () {
      dragRaf = 0;
      var value = pendingPrice;
      pendingPrice = null;
      if (value !== null) setRangeEdge(edge, value);
    });
  }

  function endDrag() {
    if (!drag) return;
    drag = null;
    document.documentElement.classList.remove("rp-dragging");
  }

  function render() {
    var ctr = read();
    var fundField = field("market.fundingApr7d");
    if (ctr.liveFunding && fundField && (fundField.status === "live" || fundField.status === "stale")) {
      ctr.fundingAprPct = fundField.value * 100;
      byId("c-funding").value = ctr.fundingAprPct;
    }
    byId("c-funding").disabled = !!ctr.liveFunding;
    var cfg = YDPaper.projectionConfig(paperState, ctr);
    var p = YDModel.projection(cfg);
    updateControlOutputs(ctr, cfg, p);
    updateHero(cfg, p);
    updateHedge(p);
    updateTrigger(p);
    updateWaterfall(p);
    updateCharts(cfg, p);
    renderRangeDesk(cfg, p, ctr);
    renderYieldChart();
    updateSafety(p);
  }

  function renderPaper() {
    var s = YDPaper.snapshot(paperState);
    var ratioDir = rangeQuote;
    var local = !!store.getPaperOverride();
    var cut = paperState.config.autoDeleveredFromNotional;
    var engine = paperState.engine || null;
    var engineAt = engine && engine.lastTickAt ? engine.lastTickAt.slice(0, 16).replace("T", " ") + " UTC" : null;
    var recentreLog = (paperState.recentres || []).slice().reverse().slice(0, 8);
    var markStatus = paperState.marks.status || "mock";
    var priceBadge = markStatus === "live" ? "LIVE PRICE"
      : markStatus === "stale" ? "STALE PRICE"
      : markStatus === "mixed" ? "MIXED PRICE" : "MOCK PRICE";
    var priceBadgeClass = markStatus === "live" ? "paper-badge--live"
      : markStatus === "stale" ? "paper-badge--stale"
      : markStatus === "mixed" ? "paper-badge--mixed" : "paper-badge--price";

    setHtml("paper-position-body",
      '<div class="paper-head">' +
        '<span class="paper-badge">PAPER</span>' +
        '<span class="paper-badge ' + priceBadgeClass + '">' + priceBadge + "</span>" +
        (local ? '<span class="paper-badge paper-badge--local">LOCAL OVERRIDE</span>' : "") +
        (cut ? '<span class="paper-badge paper-badge--delever">AUTO-DELEVERAGED</span>' : "") +
        '<span class="paper-head-note">' + esc(paperState.strategy.name) + " / opened " + esc((paperState.openedAt || "").slice(0, 10)) + " / pool FART " + price(paperState.marks.poolFartUsd === undefined ? paperState.marks.fartUsd : paperState.marks.poolFartUsd, 5) + " / SOL " + price(paperState.marks.solUsd, 2) + " / HL FART " + price(paperState.marks.hlFartUsd === undefined ? paperState.marks.fartUsd : paperState.marks.hlFartUsd, 5) + " / " + esc(paperState.marks.asOf) + " / " + esc(paperState.marks.source || "MOCK") + (engineAt ? " / engine " + esc(engineAt) : "") + "</span>" +
      "</div>" +
      '<div class="paper-grid">' +
        '<div class="paper-cell paper-cell--wide">' +
          '<div class="label">LP range vs current ratio</div>' +
          '<div id="paper-range-axis"></div>' +
          '<div class="paper-kv-row">' +
            '<span><b>' + usd(s.pool.valueUsd) + '</b><small>LP value</small></span>' +
            '<span><b>' + (s.pool.fartPct * 100).toFixed(0) + " / " + (s.pool.solPct * 100).toFixed(0) + '</b><small>FART / SOL</small></span>' +
            '<span><b class="' + (s.pool.pnlUsd >= 0 ? "green" : "red") + '">' + usd(s.pool.pnlUsd, { sign: true }) + '</b><small>LP unrealised</small></span>' +
          "</div>" +
        "</div>" +
        '<div class="paper-cell">' +
          '<div class="label">Hyperliquid short</div>' +
          '<div class="paper-figure">' + usd(s.short.notionalUsd) + "<small>notional</small></div>" +
          '<div class="kv"><span>Margin</span><b>' + usd(s.short.marginUsd) + " / " + (s.short.marginRatio * 100).toFixed(1) + "%</b></div>" +
          '<div class="kv"><span>Liquidation</span><b class="red">' + price(s.short.liqPrice) + "</b></div>" +
          '<div class="kv"><span>Distance now</span><b class="red">+' + (s.short.liqDistanceFromNow * 100).toFixed(1) + "%</b></div>" +
          '<div class="kv"><span>HL mark</span><b>' + price(s.short.markFartUsd, 5) + "</b></div>" +
          '<div class="kv"><span>Hedge cover now</span><b>' + (isFinite(s.hedgeRatio) ? (s.hedgeRatio * 100).toFixed(0) + "%" : "n/a, no FART leg") + "</b></div>" +
          '<div class="kv"><span>Cover at entry</span><b>' + (isFinite(s.entryHedgeRatio) ? (s.entryHedgeRatio * 100).toFixed(0) + "%" : "n/a") + "</b></div>" +
          (cut ? '<div class="kv"><span>Cut from</span><b>' + usd(cut) + " / " + (paperState.config.autoDeleveredFromCoverage * 100).toFixed(0) + "% cover</b></div>" : "") +
          '<div class="kv"><span>Short mark</span><b class="' + (s.short.unrealisedPnlUsd >= 0 ? "green" : "red") + '">' + usd(s.short.unrealisedPnlUsd, { sign: true }) + "</b></div>" +
        "</div>" +
        '<div class="paper-cell">' +
          '<div class="label">Paper PnL</div>' +
          '<div class="paper-figure ' + (s.netPnlUsd >= 0 ? "green" : "red") + '">' + usd(s.netPnlUsd, { sign: true, decimals: 2 }) + "<small>" + pct(s.netPct, { sign: true }) + " of money in since open</small></div>" +
          '<div class="kv"><span>Equity</span><b>' + usd(s.equityUsd, { decimals: 2 }) + "</b></div>" +
          '<div class="kv"><span>Money in</span><b' + (s.addedMarginUsd > 0 ? ' class="warn"' : "") + ">" + usd(s.moneyInUsd, { decimals: 2 }) + (s.addedMarginUsd > 0 ? " incl. " + usd(s.addedMarginUsd, { decimals: 2 }) + " added margin" : "") + "</b></div>" +
          '<div class="kv"><span>Pool mark</span><b>' + usd(s.pool.pnlUsd, { sign: true, decimals: 2 }) + "</b></div>" +
          '<div class="kv"><span>Short mark</span><b>' + usd(s.short.unrealisedPnlUsd, { sign: true, decimals: 2 }) + "</b></div>" +
          '<div class="kv"><span>Fees earned</span><b class="green">' + usd(s.feesEarnedUsd, { sign: true, decimals: 2 }) + "</b></div>" +
          '<div class="kv"><span>IL estimate</span><b class="red">' + usd(s.ilUsd, { sign: true, decimals: 2 }) + "</b></div>" +
          '<div class="kv"><span>Hedge total</span><b class="' + (s.hedgePnlUsd >= 0 ? "green" : "red") + '">' + usd(s.hedgePnlUsd, { sign: true, decimals: 2 }) + "</b></div>" +
          '<div class="kv"><span>Funding</span><b class="green">' + (s.fundingMeta && s.fundingMeta.available !== true ? esc(s.fundingMeta.reason || "funding unavailable") : usd(s.fundingReceivedUsd, { sign: true, decimals: 2 })) + "</b></div>" +
          '<div class="kv"><span>Re-centre cost</span><b class="red">' + usd(-s.recentreCostUsd, { sign: true, decimals: 2 }) + " / " + s.recentres + " events</b></div>" +
          (engine ? '<div class="kv"><span>Below range</span><b class="' + (engine.below && engine.below.side === "low" ? "red" : "green") + '">' + s.hoursBelowRange.toFixed(1) + "h / " + s.recentreTriggerHours + "h trigger</b></div>" : "") +
          '<div class="kv"><span>Added margin</span><b' + (s.addedMarginUsd > 0 ? ' class="warn"' : "") + ">" + usd(s.addedMarginUsd, { decimals: 2 }) + " / " + s.topups.filter(function (t) { return t.addedMarginUsd > 0; }).length + " top-ups</b></div>" +
          '<div class="kv"><span>Reserve to margin</span><b>' + usd(s.reserveToMarginUsd, { decimals: 2 }) + "</b></div>" +
          '<div class="kv"><span>Reserve / idle</span><b>' + usd(s.reserveUsd) + "</b></div>" +
        "</div>" +
      "</div>" +
      (engine
        ? '<div class="recentre-log"><div class="label">Re-centre log</div>' +
          (recentreLog.length
            ? '<div class="term-table-wrap"><table class="term-table"><thead><tr><th>Date</th><th>Rule</th><th class="num">Ratio ' +
              (ratioDir === "sol-fart" ? "SOL / FART" : "FART / SOL") + '</th><th class="num">Cost</th></tr></thead><tbody>' +
              recentreLog.map(function (r) {
                return "<tr><td>" + esc(r.date) + '</td><td data-label="Rule">' + esc(r.reason) + '</td><td class="num" data-label="Ratio">' + YDRange.fmtQuote(r.ratio, ratioDir) + '</td><td class="num" data-label="Cost">' + usd(r.costUsd, { decimals: 2 }) + "</td></tr>";
              }).join("") +
              "</tbody></table></div>"
            : '<p class="panel-note">No re-centres yet. The engine re-centres only after three consecutive hours below the range; while the ratio is above it, the engine waits.</p>') +
          "</div>"
        : "") +
      (engine && typeof YDPortfolio !== "undefined" ? YDPortfolio.bookHistoryHtml(s, paperState) : "") +
      (s.short.survivesObservedMove ? "" : '<div class="alert-box bad">This applied paper short does not survive a repeat of the mock +22.5% one-hour shock. The strategy controls above show the margin needed.</div>') +
      '<div class="panel-foot">' + (engine && data.hasLiveSnapshot
        ? "Marked from a timestamped public snapshot, refreshed on each engine tick (10 min); between ticks the badge turns stale. Fees accrue from Orca fee growth, IL and the hedge are marked from the same snapshot, and every re-centre is logged with its cost. No order, wallet or exchange call."
        : engine
          ? "Mock mode requested. Market marks are labelled mock; the accruals and re-centre log are from the last live engine tick."
          : "Marked from " + (markStatus === "mock" ? "the fixed mock snapshot" : "a timestamped public snapshot") + " at " + esc(paperState.marks.asOf) + " (" + esc(paperState.marks.source || "MOCK") + "). No order, wallet or exchange call.") +
        " <b>Apply selected config</b> restarts this paper position at the current marks with the selected control values. <a class=\"blue\" href=\"data.html\">Data ledger</a></div>");

    renderPaperAxis(s);
  }

  function renderPaperAxis(s) {
    var host = byId("paper-range-axis");
    if (!host) return;
    var sol = paperState.marks.solUsd;
    var entry = s.config.entryRatio;
    host.innerHTML = YDRange.axisHtml({
      low: s.config.rangeLow,
      high: s.config.rangeHigh,
      now: paperState.marks.ratio,
      entry: entry,
      solUsd: sol,
      quote: rangeQuote,
      window: YDRange.axisWindow(s.config.rangeLow * sol, s.config.rangeHigh * sol, paperState.marks.ratio * sol, entry * sol),
      lowerWidthPct: (1 - s.config.rangeLow / entry) * 100,
      upperWidthPct: (s.config.rangeHigh / entry - 1) * 100,
      liqPrice: s.short.liqPrice,
      triggerHours: s.recentreTriggerHours,
      triggerLabel: s.recentreTriggerHours + "h below re-centres",
      axisId: null,
      recentres: paperState.recentres || []
    });
  }

  function presetStatus(text, kind) {
    var el = byId("preset-status");
    if (!el) return;
    el.textContent = text;
    el.className = "preset-status" + (kind ? " " + kind : "");
  }

  function refreshPresetOptions(selected) {
    var select = byId("preset-select");
    if (!select) return;
    var opts = [
      '<option value="__jakub">Original setup</option>',
      '<option value="__paper">Current paper config</option>'
    ];
    store.list().forEach(function (preset) {
      opts.push('<option value="' + esc(preset.name) + '">' + esc(preset.name) + "</option>");
    });
    select.innerHTML = opts.join("");
    if (selected) select.value = selected;
  }

  function loadPreset() {
    var name = byId("preset-select").value;
    if (name === "__jakub") {
      setControls(Object.assign({}, YDPaper.controls(paperState), JAKUB_ORIGINAL));
      presetStatus("Loaded the original setup: $10k pool, -2%/+8%, 3x short, re-centre after 3h below. Nothing is applied yet.", "good");
      return;
    }
    if (name === "__paper") {
      setControls(YDPaper.controls(paperState));
      presetStatus("Loaded the current paper config.", "good");
      return;
    }
    var cfg = store.load(name);
    if (!cfg) {
      presetStatus("That preset is no longer in browser storage.", "bad");
      refreshPresetOptions("__paper");
      return;
    }
    setControls(cfg);
    presetStatus("Loaded " + name + ". Nothing is applied yet.", "good");
  }

  function savePreset() {
    var name = byId("preset-name").value.trim();
    if (!name) {
      var selected = byId("preset-select").value;
      name = selected === "__paper" || selected === "__jakub" ? "" : selected;
    }
    if (!name) {
      presetStatus("Give the preset a name in the box first.", "bad");
      return;
    }
    var res = store.save(name, read());
    if (!res.ok) {
      presetStatus(res.error, "bad");
      return;
    }
    byId("preset-name").value = "";
    refreshPresetOptions(name);
    presetStatus("Saved " + name + " in this browser.", "good");
  }

  function deletePreset() {
    var name = byId("preset-select").value;
    if (name === "__paper" || name === "__jakub") {
      presetStatus("Built-in presets cannot be deleted.", "bad");
      return;
    }
    store.remove(name);
    refreshPresetOptions("__paper");
    presetStatus("Deleted " + name + ".", "good");
  }

  function applyToPaper() {
    var selected = byId("preset-select").value;
    var ctr = read();
    var label = "the current controls";
    if (selected === "__jakub") {
      ctr = Object.assign({}, ctr, JAKUB_ORIGINAL);
      label = "the original setup";
      setControls(ctr);
    } else if (selected !== "__paper") {
      var preset = store.load(selected);
      if (!preset) {
        presetStatus("That preset is no longer in browser storage.", "bad");
        refreshPresetOptions("__paper");
        return;
      }
      ctr = Object.assign({}, ctr, preset);
      label = "preset " + selected;
      setControls(ctr);
    }

    // The applied position opens at today's mark, so its range is built around
    // that mark, not around the old paper entry.
    var applyState = JSON.parse(JSON.stringify(paperState));
    applyState.config.entryRatio = applyState.marks.ratio;
    applyState.config.entryFartUsd = applyState.marks.poolFartUsd === undefined ? applyState.marks.fartUsd : applyState.marks.poolFartUsd;
    applyState.config.entryHlFartUsd = applyState.marks.hlFartUsd === undefined ? applyState.marks.fartUsd : applyState.marks.hlFartUsd;
    applyState.config.entrySolUsd = applyState.marks.poolSolUsd === undefined ? applyState.marks.solUsd : applyState.marks.poolSolUsd;
    var cfg = YDPaper.projectionConfig(applyState, ctr);
    var p = YDModel.projection(cfg);
    if (p.allocation.overBudget) {
      presetStatus("The split is over budget by " + usd(-p.allocation.reserveUsd) + ". Cut the LP share or raise capital before applying.", "bad");
      return;
    }

    var applyNotional = p.allocation.notionalUsd;
    var delevered = false;
    if (ctr.autoDelever && p.allocation.marginRatio < p.plan.targetMarginRatio) {
      applyNotional = p.plan.deleverNotionalUsd;
      delevered = true;
    }

    var openedAt = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
    var next = YDPaper.openFromConfig(paperState, {
      capitalUsd: ctr.capitalUsd,
      poolUsd: cfg.poolUsd,
      shortNotionalUsd: applyNotional,
      marginUsd: p.allocation.marginUsd,
      rangeLow: cfg.rangeLow,
      rangeHigh: cfg.rangeHigh,
      feePerDayBase: cfg.feePerDayBase,
      ilPerDayBase: cfg.ilPerDayBase,
      fundingApr: cfg.fundingApr,
      slippagePerYearPct: cfg.slippagePerYearPct,
      otherUsd: cfg.otherUsd,
      recentreCostUsd: cfg.recentreCostUsd,
      avgHoursOutPerEvent: cfg.avgHoursOutPerEvent,
      hedgeRebalancePct: cfg.hedgeRebalancePct,
      hedgeRebalancesPerYear: cfg.hedgeRebalancesPerYear,
      hedgeCostBps: cfg.hedgeCostBps,
      hedgeFixedCostUsd: cfg.hedgeFixedCostUsd,
      targetMarginRatio: cfg.targetMarginRatio,
      entryHlFartUsd: cfg.entryHlFartUsd,
      liveFunding: ctr.liveFunding,
      rule: cfg.rule,
      outOfRangePct: cfg.outOfRangePct,
      confirmHours: cfg.confirmHours,
      priceTriggerPct: cfg.priceTriggerPct,
      hoursOut: cfg.hoursOut,
      autoDelever: cfg.autoDelever,
      autoDeleveredFromNotional: delevered ? p.allocation.notionalUsd : null,
      autoDeleveredFromCoverage: delevered ? p.allocation.hedgeRatio : null
    }, openedAt);
    var stored = store.setPaperOverride(next);
    paperState = next;
    renderPaper();
    // Re-sync the lab to the applied state so the hero cannot show the
    // pre-deleverage position while the paper panel shows the cut one.
    setControls(YDPaper.controls(paperState));

    var detail = "Applied " + label + " locally. Paper capital " + usd(ctr.capitalUsd) + ".";
    if (delevered) {
      detail += " Auto-deleverage cut the short to " + usd(applyNotional) + " to reach " + (p.plan.targetMarginRatio * 100).toFixed(0) + "% margin.";
    }
    detail += " The paper position restarted at the current marks. The live engine log is hidden until Reset.";
    if (!stored) detail += " Browser storage refused the write, so the overview will not see it.";
    presetStatus(detail, stored ? "good" : "bad");
  }

  function resetPaper() {
    store.clearPaperOverride();
    var resolved = YDData.resolve(baseState, window.YD_LIVE, {
      forceMock: YDData.forceMockRequested(),
      now: Date.now()
    });
    data = resolved;
    paperState = resolved.state;
    renderPaper();
    setControls(YDPaper.controls(paperState));
    presetStatus("Paper position reset to data/paper-position.json.", "good");
  }

  var liveMarks = !!(data && data.hasLiveSnapshot);
  function marksLabel() {
    if (!liveMarks) return "PAPER / MOCK PRICE";
    if (data.status.mode === "live-stale" || (paperState.marks && paperState.marks.status === "stale")) return "PAPER / STALE MARKS";
    if (paperState.marks && paperState.marks.status === "mixed") return "PAPER / MIXED MARKS";
    return "PAPER / LIVE MARKS";
  }
  function marksMeta() {
    if (!liveMarks) return "Mock marks";
    if (data.status.mode === "live-stale" || (paperState.marks && paperState.marks.status === "stale")) return "Stale marks";
    if (paperState.marks && paperState.marks.status === "mixed") return "Mixed marks";
    return "Live marks";
  }
  var statusKind = liveMarks ? (data.status.mode === "live-stale" ? "stale" : "live") : "mock";
  var snapshotLine = liveMarks
    ? "Snapshot " + (field("market.asOf") ? data.formatValue("timestamp", field("market.asOf").value) : "n/a") +
      " / " + data.counts.live + " live, " + data.counts.stale + " stale, " + data.counts.mock + " mock"
    : "No live snapshot loaded. Every market mark on this page is mock.";

  UI.init("strategy", {
    data: data,
    meta: ["Strategy builder", marksMeta()],
    footer: {
      right: "Orca + Hyperliquid / local controls"
    }
  });

  var root = document.getElementById("strategy-root");
  root.innerHTML =
    '<section class="identity wiz-identity" aria-labelledby="strategy-title">' +
      '<div class="identity-main">' +
        '<div class="eyebrow">Strategy builder / paper</div>' +
        '<h1 id="strategy-title">Build a paper strategy</h1>' +
        '<p class="identity-sub">Pick a pool, set a few things, start the paper position. Nothing here sends an order.</p>' +
      "</div>" +
    "</section>" +

    '<div id="wizard-host"></div>' +

    '<details class="about wiz-research" id="research-details">' +
      '<summary>Details / research: full lab, charts, cost breakdown and yield study</summary>' +
      '<div class="about-body">' +

    '<section class="section" aria-labelledby="marks-title">' +
      '<div class="sec-head"><span class="sec-index">00</span><h2 id="marks-title">Market marks</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">' + esc(snapshotLine) + '</span></div>' +
      '<div class="panel"><div class="live-strip"><div class="live-strip-grid">' +
        '<div class="live-stat"><span class="label">Pool FART</span><b class="live-stat-value">' + price(paperState.marks.poolFartUsd === undefined ? paperState.marks.fartUsd : paperState.marks.poolFartUsd, 5) + "</b>" + badge("market.fartUsd") + "</div>" +
        '<div class="live-stat"><span class="label">Pool SOL</span><b class="live-stat-value">' + price(paperState.marks.solUsd, 2) + "</b>" + badge("market.solUsd") + "</div>" +
        '<div class="live-stat"><span class="label">' + (rangeQuote === "sol-fart" ? "SOL/FART ratio" : "FART/SOL ratio") + '</span><b class="live-stat-value">' + YDRange.fmtQuote(paperState.marks.ratio, rangeQuote) + "</b>" + badge("market.ratio") + "</div>" +
        '<div class="live-stat"><span class="label">HL FART mark</span><b class="live-stat-value">' + price(paperState.marks.hlFartUsd === undefined ? paperState.marks.fartUsd : paperState.marks.hlFartUsd, 5) + "</b>" + badge("market.hlFartUsd") + "</div>" +
        '<div class="live-stat"><span class="label">Funding APR 7d</span><b class="live-stat-value">' + value("market.fundingApr7d", "pct") + "</b>" + badge("market.fundingApr7d") + "</div>" +
        '<div class="live-stat"><span class="label">Ratio vol 30d</span><b class="live-stat-value">' + value("market.ratioVolAnnual", "pct") + "</b>" + badge("market.ratioVolAnnual") + "</div>" +
      "</div>" +
      '<p class="live-strip-note">' + esc(snapshotLine) + ". Vol-implied LVR at the current range: <b>" + (field("position.ilPerDayLive") ? data.formatValue("pct", field("position.ilPerDayLive").value) : "n/a") + "</b> per day " + badge("position.ilPerDayLive") + ". The waterfall still uses the study IL calibration. <a class=\"blue\" href=\"data.html\">Source ledger</a></p>" +
      "</div></div>" +
    "</section>" +

    '<section class="hero" aria-label="Live projection, liquidation distance and stress">' +
      '<div class="hero-net">' +
        '<div class="label">Projected net APR / controls</div>' +
        '<div class="net-figure"><span id="out-net-pct">34.3</span><span class="pct">%</span><span class="per">/yr</span></div>' +
        '<div class="net-line"><strong id="out-net-usd" class="green">+$5,138</strong><span class="muted">net per year on the paper capital above</span></div>' +
        '<p class="net-desc">After fees, IL/LVR, re-centres, hedge rebalances, slippage, funding and other costs. Funding follows the live 7d mean when a snapshot exists and follow-live is on. Fee and IL stay study calibrations. ' + badge("view.netApr", { text: "MIXED" }) + "</p>" +
        '<div class="net-break"><span>Fee breakeven</span><b id="out-breakeven">0.82%/day</b><span class="muted">before funding</span></div>' +
      "</div>" +
      '<div class="hero-basis">' +
        '<div class="hero-cell">' +
          '<div class="label">Liquidation distance</div>' +
          '<div class="hero-big red">+<span id="out-liq-pct">29.7</span><span class="unit">%</span></div>' +
          '<div class="hero-caption">FART at <b id="out-liq-price">$0.1712</b> liquidates the short ' + badge("view.liqDistance") + "</div>" +
          '<div class="kv"><span>Margin now</span><b id="out-margin-now">33.3%</b></div>' +
          '<div class="kv"><span>After observed +22.5% hour</span><b id="out-buffer">+4.7%</b></div>' +
          '<div class="kv"><span>Trigger</span><b id="out-trigger-state">In range</b></div>' +
        "</div>" +
        '<div class="hero-cell">' +
          '<div class="label">Stress / FART +100%</div>' +
          '<div class="hero-big red" id="out-stress">-$0</div>' +
          '<div class="hero-caption">Instant mark, before fees and funding</div>' +
          '<div class="kv"><span>At +50%</span><b id="out-stress-50">n/a</b></div>' +
          '<div class="kv"><span>At +20%</span><b id="out-stress-20">n/a</b></div>' +
          '<div class="kv"><span>Cap</span><b>short margin</b></div>' +
        "</div>" +
        '<div class="hero-cell">' +
          '<div class="label">Capital split</div>' +
          '<div class="hero-big" id="out-capital">' + usd(defaults.capitalUsd) + "</div>" +
          '<div class="hero-caption">LP then margin, reserve last</div>' +
          '<div class="kv"><span>LP</span><b id="out-lp">n/a</b></div>' +
          '<div class="kv"><span>HL margin</span><b id="out-hl-margin">n/a</b></div>' +
          '<div class="kv"><span>Reserve</span><b id="out-reserve">n/a</b> <b id="out-budget" class="green">covered</b></div>' +
        "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="rangedesk-title">' +
      '<div class="sec-head"><span class="sec-index">01</span><h2 id="rangedesk-title">Range desk</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Selected band / event markers / price axis</span></div>' +
      '<div class="panel pad"><div id="range-desk"></div></div>' +
    "</section>" +

    GROUPS.map(groupHtml).join("") +

    '<section class="section" aria-labelledby="projection-title">' +
      '<div class="sec-head"><span class="sec-index">06</span><h2 id="projection-title">Annual projection</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Live / mock assumptions</span></div>' +
      '<div class="projection-grid">' +
        '<div class="panel pad">' +
          '<div class="wf">' +
            '<div class="wf-head"><span>Line item</span><span>Scale</span><span>Annual USD</span></div>' +
            '<div id="wf-rows"></div>' +
          "</div>" +
          '<div class="panel-note" id="projection-note"></div>' +
        "</div>" +
        '<div class="panel pad">' +
          '<div class="label">Key numbers</div>' +
          '<div class="mini-grid">' +
            '<div><span>Fees / yr</span><b id="out-fees" class="green">n/a</b></div>' +
            '<div><span>IL / LVR</span><b id="out-il" class="red">n/a</b></div>' +
            '<div><span>Re-centres</span><b id="out-rebal" class="red">n/a</b></div>' +
            '<div><span>Hedge rebalance</span><b id="out-hedge" class="red">n/a</b></div>' +
            '<div><span>Funding</span><b id="out-funding">n/a</b></div>' +
            '<div><span>Hedge events / yr</span><b id="out-hedge-events">n/a</b></div>' +
            '<div><span>Time in range</span><b id="out-inrange">n/a</b></div>' +
            '<div><span>Re-centres / yr</span><b id="out-recentres">n/a</b></div>' +
            '<div><span>Fee breakeven</span><b id="out-breakeven-2">n/a</b></div>' +
            '<div><span>Net / yr</span><b id="out-net-2" class="green">n/a</b></div>' +
          "</div>" +
          '<div class="panel-note">The waterfall is the product. A gross fee number without IL, re-centres and funding is not shown alone anywhere.</div>' +
        "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="charts-title">' +
      '<div class="sec-head"><span class="sec-index">07</span><h2 id="charts-title">Charts</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">P&L vs price / risk vs return</span></div>' +
      '<div class="chart-grid">' +
        '<div class="panel chart-panel">' +
          '<div class="chart-head"><h3>P&L vs FART price</h3><span class="sec-meta">Instant / before fees</span></div>' +
          '<div class="chart-wrap" id="pnl-chart"></div>' +
          '<div class="chart-legend"><span><i class="legend-line legend-range"></i>LP range</span><span><i class="legend-line legend-liq"></i>Liquidation</span><span><i class="legend-line legend-now"></i>Current price</span></div>' +
          '<div class="chart-note">SOL is held at its current mark. The short loss is capped once the label says LIQ; the pool still marks.</div>' +
          '<div class="stress" id="stress-cells"></div>' +
        "</div>" +
        '<div class="panel chart-panel">' +
          '<div class="chart-head"><h3>Risk vs return</h3><span class="sec-meta">Range width sweep</span></div>' +
          '<div class="chart-wrap" id="risk-chart"></div>' +
          '<div class="chart-note">The x-axis is out-of-range time; the y-axis is projected net APR. Each point is a symmetric range width from 1% to 20%. Narrower ranges earn more per day in range but spend more time out and pay more IL. The marker is your current controls.</div>' +
        "</div>" +
      "</div>" +
    "</section>" +

    yieldSectionHtml() +

    '<section class="section" aria-labelledby="safety-title">' +
      '<div class="sec-head"><span class="sec-index">09</span><h2 id="safety-title">Liquidation safety</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">The number that matters when FART spikes</span></div>' +
      '<div class="panel">' +
        '<div class="safety-grid">' +
          '<div class="safety-cell"><span class="label">Liq distance</span><span class="safety-value red" id="safety-liq">n/a</span><span class="safety-sub" id="safety-liq-sub"></span></div>' +
          '<div class="safety-cell"><span class="label">Top up to target</span><span class="safety-value" id="safety-topup">n/a</span><span class="safety-sub" id="safety-topup-sub"></span></div>' +
          '<div class="safety-cell"><span class="label">Margin needed for +22.5%</span><span class="safety-value amber" id="safety-observed">n/a</span><span class="safety-sub" id="safety-observed-sub"></span></div>' +
          '<div class="safety-cell"><span class="label">Auto-deleverage</span><span class="safety-value" id="safety-delever">off</span><span class="safety-sub" id="safety-delever-sub"></span></div>' +
        "</div>" +
        '<div class="alert-box" id="safety-alert" role="status">Move a control to price the margin risk.</div>' +
        '<div class="panel-note">Moving the LP range does not move the short liquidation price. The short is marked against its entry, so a re-centre during a FART spike can leave the hedge closer to liquidation than the range chart suggests. That is the failure this panel exists to show.</div>' +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="applied-title">' +
      '<div class="sec-head"><span class="sec-index">10</span><h2 id="applied-title">Applied paper position</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">' + marksLabel() + '</span></div>' +
      '<div class="panel" id="paper-position-body"></div>' +
    "</section>" +

    '<section class="section" aria-labelledby="presets-title">' +
      '<div class="sec-head"><span class="sec-index">11</span><h2 id="presets-title">Presets and apply</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Browser storage only</span></div>' +
      '<div class="panel">' +
        '<div class="preset-bar">' +
          '<div class="preset-field"><label class="label" for="preset-select">Saved config</label><select class="select" id="preset-select"></select></div>' +
          '<button class="btn" id="preset-load" type="button">Load</button>' +
          '<button class="btn btn-danger" id="preset-delete" type="button">Delete</button>' +
          '<div class="preset-field"><label class="label" for="preset-name">Save as</label><input class="text-input" id="preset-name" type="text" maxlength="40" placeholder="e.g. wider range, 2x leverage"></div>' +
          '<button class="btn" id="preset-save" type="button">Save</button>' +
          '<button class="btn btn-primary" id="preset-apply" type="button">Apply selected config</button>' +
          '<button class="btn" id="preset-reset" type="button">Reset paper</button>' +
        "</div>" +
        '<div class="preset-status" id="preset-status" role="status"></div>' +
        '<div class="panel-foot">Presets and the applied paper state live in this browser only. There is no server, no account and no order. <b>Apply selected config</b> uses the saved preset, or the current controls when "Current paper config" is selected, and restarts the paper position at the current marks. Auto-deleverage is applied when it is on; the top-up is advisory.</div>' +
      "</div>" +
    "</section>" +

    '<details class="about">' +
      '<summary>Tail risks / what is priced</summary>' +
      '<div class="about-body">' +
        '<table class="term-table risk-compact" aria-label="Mock tail risks with dollar impact and assumed annual probability.">' +
          '<colgroup><col style="width:42%"><col style="width:16%"><col style="width:14%"><col style="width:14%"><col style="width:14%"></colgroup>' +
          '<thead><tr><th scope="col">Event</th><th scope="col" class="num">Impact</th><th scope="col" class="num">Assumed /yr</th><th scope="col" class="num">Expected /yr</th><th scope="col">Type</th></tr></thead>' +
          "<tbody>" + YDMock.tailRisks.map(function (r) {
            return '<tr><td class="pool-cell"><div class="pool-name">' + r.event + '</div><div class="pool-note">' + r.note + "</div></td>" +
              '<td class="num" data-label="Impact">' + usd(r.impactUsd) + "</td>" +
              '<td class="num" data-label="Assumed /yr">' + (r.probPerYear * 100).toFixed(1) + "%</td>" +
              '<td class="num" data-label="Expected /yr">' + usd(r.impactUsd * r.probPerYear) + "</td>" +
              '<td data-label="Type">' + UI.tag(r.yieldOnly ? "Yield" : "Capital", r.yieldOnly ? "yield" : "capital") + "</td></tr>";
          }).join("") + "</tbody>" +
        "</table>" +
        '<p class="about-links">Probabilities are assumptions, not measured base rates. Every figure in this table is mock. <a class="blue" href="ROADMAP.md">ROADMAP</a></p>' +
      "</div>" +
    "</details>" +

    '<details class="about">' +
      '<summary>What is real, what is mock</summary>' +
      '<div class="about-body">' +
        '<div class="about-grid">' +
          "<div><h3>Real math</h3><p>CLMM value and composition, liquidation from margin and maintenance, the annual waterfall, instant shocks, re-centre and hedge trigger logic, budget split, vol-implied LVR and the paper mark-to-market. All deterministic and unit tested.</p></div>" +
          "<div><h3>Live inputs</h3><p>Pool FART and SOL marks, the Hyperliquid FART mark, 7d funding, pool TVL, 24h volume, fee tier, pool-wide fee yield and 30d ratio volatility. Each carries a source and a fetch time; a stale value is labelled stale.</p></div>" +
          "<div><h3>Input or mock</h3><p>Position terms are inputs. Fee and IL calibrations, time in range, re-centre and hedge costs, paper accruals, the equity history and every tail probability are mock. Our concentrated fee share needs the position NFT and stays an assumption.</p></div>" +
        "</div>" +
        '<p class="about-links"><a class="blue" href="index.html">Paper book</a> / <a class="blue" href="data.html">Data status</a> / <a class="blue" href="scanner.html">Scanner (work in progress)</a> / <a class="blue" href="README.md">README</a></p>' +
      "</div>" +
    "</details>"
      "</div>" +
    "</details>";

  root.addEventListener("input", function (e) {
    if (e.target && String(e.target.id || "").indexOf("c-") === 0) render();
  });

  root.addEventListener("change", function (e) {
    if (!e.target) return;
    if (String(e.target.id || "").indexOf("c-") === 0) render();
    if (e.target.classList && e.target.classList.contains("rp-input")) {
      var edge = e.target.id === "rp-low" ? "low" : "high";
      var value = parseFloat(e.target.value);
      if (isFinite(value) && value > 0) setRangeEdge(edge, value);
      else renderKeepingFocus();
    }
  });

  root.addEventListener("click", function (e) {
    var target = e.target;
    if (!target || !target.closest) return;
    var quoteBtn = target.closest("[data-quote-toggle]");
    if (quoteBtn) {
      rangeQuote = rangeQuote === "fart-sol" ? "sol-fart" : "fart-sol";
      renderKeepingFocus();
      renderPaper();
      return;
    }
    var presetBtn = target.closest("[data-range-preset]");
    if (presetBtn) {
      var preset = YDRange.presetById(presetBtn.getAttribute("data-range-preset"));
      if (preset) setRangeWidths(preset.lowerPct, preset.upperPct);
      return;
    }
    var stepBtn = target.closest("[data-step]");
    if (stepBtn && rangeView) {
      var spec = String(stepBtn.getAttribute("data-step")).split(":");
      var edge = spec[0];
      var direction = Number(spec[1]);
      var current = edge === "low" ? rangeView.lowPrice : rangeView.highPrice;
      setRangeEdge(edge, YDRange.stepPrice(current, direction, 0.0001));
    }
  });

  root.addEventListener("pointerdown", function (e) {
    var handle = e.target && e.target.closest ? e.target.closest("[data-edge]") : null;
    if (!handle || !rangeView) return;
    e.preventDefault();
    drag = { edge: handle.getAttribute("data-edge"), window: rangeView.window };
    document.documentElement.classList.add("rp-dragging");
    if (handle.setPointerCapture) {
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* browser refused */ }
    }
  });

  root.addEventListener("keydown", function (e) {
    var handle = e.target && e.target.closest ? e.target.closest("[data-edge]") : null;
    if (!handle || !rangeView) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    var edge = handle.getAttribute("data-edge");
    var current = edge === "low" ? rangeView.lowPrice : rangeView.highPrice;
    setRangeEdge(edge, YDRange.stepPrice(current, e.key === "ArrowRight" ? 1 : -1, 0.0001));
  });

  window.addEventListener("pointermove", function (e) {
    if (!drag) return;
    var axis = byId("range-axis");
    if (!axis) return;
    var rect = axis.getBoundingClientRect();
    if (!(rect.width > 0)) return;
    var fraction = (e.clientX - rect.left) / rect.width;
    fraction = Math.max(0, Math.min(1, fraction));
    var price = drag.window.min + fraction * (drag.window.max - drag.window.min);
    if (e.cancelable) e.preventDefault();
    scheduleEdge(drag.edge, price);
  }, { passive: false });

  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);

  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(render, 150);
  });

  byId("preset-load").addEventListener("click", loadPreset);
  byId("preset-save").addEventListener("click", savePreset);
  byId("preset-delete").addEventListener("click", deletePreset);
  byId("preset-apply").addEventListener("click", applyToPaper);
  byId("preset-reset").addEventListener("click", resetPaper);

  // ---------- Strategy builder (step-by-step wizard) ----------
  // Display layer only: every preview comes from the same YDPaper/YModel math
  // as the full lab below. The old lab, charts, PnL waterfall and yield-wave
  // study stay in the collapsed "Details / research" section untouched.

  var WIZ_STEPS = [
    { key: "coin", title: "Which pool?" },
    { key: "amount", title: "How much?" },
    { key: "range", title: "How wide?" },
    { key: "hedge", title: "How much to short?" },
    { key: "rule", title: "When to move?" },
    { key: "review", title: "Ready?" }
  ];

  var wiz = { step: 0, coins: [], coinId: null, w: null, host: null };

  function cloneWiz(o) { return JSON.parse(JSON.stringify(o)); }

  function isLegacyEntry(entry) {
    return entry.id === "fart-sol" ||
      (entry.strategyId && baseState.strategy && entry.strategyId === baseState.strategy.id) ||
      entry.symbol === "FARTCOIN";
  }

  // Resolve every coin in the paper book with the same live marks rules the
  // Overview uses, plus any locally started builder override.
  function buildCoins() {
    var forceMock = YDData.forceMockRequested();
    var now = Date.now();
    var legacyResolved = YDData.resolve(YDPaper.applyOverride(baseState, store.getPaperOverride()), window.YD_LIVE, {
      forceMock: forceMock,
      now: now
    });
    var entries = (baseState.portfolio && Array.isArray(baseState.portfolio.coins) && baseState.portfolio.coins.length)
      ? baseState.portfolio.coins
      : [{
          id: "fart-sol",
          strategyId: baseState.strategy && baseState.strategy.id,
          symbol: "FARTCOIN",
          quote: "SOL",
          name: baseState.strategy && baseState.strategy.name,
          marketFields: { baseUsd: "market.fartUsd", quoteUsd: "market.solUsd", hlBaseUsd: "market.hlFartUsd" },
          state: baseState
        }];
    return entries.map(function (entry) {
      var legacy = isLegacyEntry(entry);
      var id = entry.id || "fart-sol";
      var st;
      var overrideActive = false;
      if (legacy) {
        st = legacyResolved.state;
        overrideActive = !!store.getPaperOverride();
      } else {
        var ov = store.getCoinOverride ? store.getCoinOverride(id) : null;
        overrideActive = !!ov;
        var baseSt = ov ? YDPaper.applyOverride(entry.state, ov) : entry.state;
        st = YDPortfolio.stateWithLiveMarks({
          id: id,
          marketFields: entry.marketFields,
          state: baseSt
        }, window.YD_LIVE, { forceMock: forceMock, now: now });
      }
      var symbol = entry.symbol || "FARTCOIN";
      var quote = entry.quote || "SOL";
      return {
        id: id,
        symbol: symbol,
        quote: quote,
        name: entry.name || (symbol + "/" + quote + " hedged LP"),
        state: st,
        legacy: legacy,
        overrideActive: overrideActive
      };
    });
  }

  function activeCoin() {
    for (var i = 0; i < wiz.coins.length; i++) if (wiz.coins[i].id === wiz.coinId) return wiz.coins[i];
    return wiz.coins[0] || null;
  }

  // Hyperliquid max leverage per coin. Live values come from the market-data
  // snapshot (POST /info {"type":"meta"}); these constants are the fallback,
  // checked 2026-12-15: FARTCOIN 10, TRUMP 10, USELESS 3. Max leverage is
  // capped at 3x for the builder (Jakub's limit), lower if HL allows less.
  var WIZ_MAX_LEVERAGE = 3;
  var WIZ_HL_MAX_LEVERAGE_FIELD = {
    "fart-sol": "market.hlFartMaxLeverage",
    "trump-usdc": "market.hlTrumpMaxLeverage",
    "useless-sol": "market.hlUselessMaxLeverage"
  };
  var WIZ_HL_MAX_LEVERAGE_FALLBACK = {
    "fart-sol": 10,
    "trump-usdc": 10,
    "useless-sol": 3
  };

  function coinHlMaxLeverage(coin) {
    var path = coin ? WIZ_HL_MAX_LEVERAGE_FIELD[coin.id] : null;
    var f = path ? field(path) : null;
    var v = f && f.value !== null && f.value !== undefined ? Number(f.value) : NaN;
    if (isFinite(v) && v > 0) return v;
    var fb = coin ? WIZ_HL_MAX_LEVERAGE_FALLBACK[coin.id] : null;
    return fb > 0 ? fb : 3;
  }

  function coinLeverageCap(coin) {
    return Math.min(WIZ_MAX_LEVERAGE, coinHlMaxLeverage(coin));
  }

  function coinMaintenanceMargin(coin) {
    var mm = YDModel.maintenanceMarginFor(coinHlMaxLeverage(coin));
    return mm === null ? coin.state.config.mm : mm;
  }

  function splitLimits(coin) {
    var cap = coinLeverageCap(coin);
    var minHlSharePct = 100 / (1 + cap);
    var maxHlSharePct = 75;
    if (maxHlSharePct < minHlSharePct) maxHlSharePct = minHlSharePct;
    return {
      capLeverage: cap,
      minHlSharePct: minHlSharePct,
      maxHlSharePct: maxHlSharePct,
      maxPoolSharePct: 100 - minHlSharePct,
      minPoolSharePct: 100 - maxHlSharePct
    };
  }

  // Prepared defaults for each step come from the paper config of the coin.
  function defaultsForCoin(coin) {
    var ctr = YDPaper.controls(coin.state);
    return {
      capitalUsd: Math.round(ctr.capitalUsd),
      // Default split: two thirds of the money in the pool, one third on
      // Hyperliquid (short = 100% of pool value, so 2x). The live paper
      // position drifts from this after top-ups and re-centres; a new
      // strategy starts clean.
      lpSharePct: 200 / 3,
      shortPctPool: 100,
      lowerWidthPct: ctr.lowerWidthPct,
      upperWidthPct: ctr.upperWidthPct,
      rule: ctr.rule === "price" ? "price" : "out",
      confirmHours: isFinite(ctr.confirmHours) ? ctr.confirmHours : 3,
      outOfRangePct: isFinite(ctr.outOfRangePct) ? ctr.outOfRangePct : 0,
      priceTriggerPct: isFinite(ctr.priceTriggerPct) ? ctr.priceTriggerPct : 5,
      avgHoursOutPerEvent: isFinite(ctr.avgHoursOutPerEvent) ? ctr.avgHoursOutPerEvent : 58
    };
  }

  // A new paper strategy opens at today's marks, so previews use the same
  // entry-at-marks state the Start button writes.
  function withEntryAtMarks(st) {
    var s = cloneWiz(st);
    var m = s.marks;
    s.config.entryRatio = m.ratio;
    s.config.entryFartUsd = m.poolFartUsd === undefined ? m.fartUsd : m.poolFartUsd;
    s.config.entryHlFartUsd = m.hlFartUsd === undefined ? s.config.entryFartUsd : m.hlFartUsd;
    s.config.entrySolUsd = m.poolSolUsd === undefined ? m.solUsd : m.poolSolUsd;
    return s;
  }

  function entryFartLegUsd(cfg) {
    var pos = YDModel.makePosition({
      poolUsd: cfg.poolUsd,
      entryRatio: cfg.entryRatio,
      entryFartUsd: cfg.entryFartUsd,
      entrySolUsd: cfg.entrySolUsd,
      rangeLow: cfg.rangeLow,
      rangeHigh: cfg.rangeHigh
    });
    return YDModel.composition(pos, cfg.entryRatio, cfg.entrySolUsd).fartUsd;
  }

  function wizardOverrides(w) {
    return {
      capitalUsd: w.capitalUsd,
      lpSharePct: w.lpSharePct,
      lowerWidthPct: w.lowerWidthPct,
      upperWidthPct: w.upperWidthPct,
      rule: w.rule,
      confirmHours: w.confirmHours,
      outOfRangePct: w.outOfRangePct,
      priceTriggerPct: w.priceTriggerPct,
      avgHoursOutPerEvent: w.avgHoursOutPerEvent
    };
  }

  // Preview one split for a coin. The short is always 100% of the pool value
  // and all Hyperliquid money backs it as cross margin, so leverage follows
  // from the split (short / HL money). Maintenance margin is per coin from
  // Hyperliquid max leverage (0.5 / maxLeverage).
  function previewForCoin(coin, w) {
    if (!coin || !w) return null;
    var lim = splitLimits(coin);
    var lpShare = Math.max(lim.minPoolSharePct, Math.min(lim.maxPoolSharePct, w.lpSharePct));
    var previewState = withEntryAtMarks(coin.state);
    var ctrDef = YDPaper.controls(coin.state);
    var poolUsd = w.capitalUsd * lpShare / 100;
    var hlMoney = Math.max(w.capitalUsd - poolUsd, 0);
    var shortPct = 100;
    var notionalTarget = poolUsd * shortPct / 100;
    var leverage = hlMoney > 0 ? notionalTarget / hlMoney : Infinity;
    var overrides = wizardOverrides(Object.assign({}, w, { lpSharePct: lpShare, shortPctPool: shortPct }));
    overrides.mm = coinMaintenanceMargin(coin);
    overrides.leverage = leverage;
    overrides.hedgeRatioPct = ctrDef.hedgeRatioPct;
    var cfg0 = YDPaper.projectionConfig(previewState, overrides);
    var leg = entryFartLegUsd(cfg0);
    overrides.hedgeRatioPct = leg > 0
      ? notionalTarget / leg * 100
      : ctrDef.hedgeRatioPct;
    var cfg = YDPaper.projectionConfig(previewState, overrides);
    var p = YDModel.projection(cfg);
    return {
      coin: coin,
      state: previewState,
      overrides: overrides,
      cfg: cfg,
      p: p,
      capitalUsd: w.capitalUsd,
      poolUsd: poolUsd,
      hlMoneyUsd: hlMoney,
      lpSharePct: lpShare,
      hlSharePct: 100 - lpShare,
      leverage: leverage,
      mm: overrides.mm,
      capLeverage: lim.capLeverage,
      hlMaxLeverage: coinHlMaxLeverage(coin),
      limits: lim
    };
  }

  function wizardPreview() {
    return previewForCoin(activeCoin(), wiz.w);
  }

  function wizAxisHtml(coin, cfg) {
    var sol = cfg.markSolUsd;
    var low = cfg.rangeLow;
    var high = cfg.rangeHigh;
    var now = cfg.markRatio;
    return YDRange.axisHtml({
      low: low,
      high: high,
      now: now,
      entry: null,
      solUsd: sol,
      quote: "fart-sol",
      window: YDRange.axisWindow(low * sol, high * sol, now * sol, cfg.entryRatio * sol),
      lowerWidthPct: wiz.w.lowerWidthPct,
      upperWidthPct: wiz.w.upperWidthPct,
      liqPrice: null,
      recentres: [],
      baseSymbol: coin.symbol,
      quoteSymbol: coin.quote,
      quotePrices: true,
      compactLegend: true,
      showOccupancy: true,
      showLiqZone: false,
      axisId: null
    });
  }

  function marksTime(st) {
    var e = st.engine;
    return e && e.lastTickAt ? e.lastTickAt.slice(0, 16).replace("T", " ") + " UTC" : (st.marks.asOf || "mock");
  }

  function liqMoveText(preview) {
    var move = preview.p.liq.moveFromNow;
    if (move === null || !isFinite(move)) return "n/a";
    return (move >= 0 ? "+" : "") + (move * 100).toFixed(1) + "%";
  }

  function splitStatsHtml(preview) {
    var netPct = preview.p.netPct * 100;
    return '<div class="wiz-split-stats">' +
      '<div class="wiz-split-stat tone-teal"><span class="label">Pool</span><b id="w-split-pool">' + usd(preview.poolUsd) + '</b><small>earns fees</small></div>' +
      '<div class="wiz-split-stat tone-violet"><span class="label">Hyperliquid</span><b id="w-split-hl">' + usd(preview.hlMoneyUsd) + '</b><small>backs the short</small></div>' +
      '<div class="wiz-split-stat tone-amber"><span class="label">Liquidation</span><b id="w-split-liq">' + liqMoveText(preview) + '</b><small>price rise</small></div>' +
      '<div class="wiz-split-stat tone-green"><span class="label">Est. yield</span><b id="w-split-yield">' + netPct.toFixed(1) + '<span class="unit">%</span><span class="per">/yr</span></b><small>model</small></div>' +
      "</div>";
  }

  function hedgeReadout(preview) {
    var p = preview.p;
    return "Short " + usd(p.allocation.notionalUsd) + " · HL money " + usd(preview.hlMoneyUsd) +
      " · " + preview.leverage.toFixed(2) + "x";
  }

  function liqSentence(preview) {
    var coin = preview.coin;
    var p = preview.p;
    var m = coin.state.marks;
    var mark = m.hlFartUsd === undefined ? m.fartUsd : m.hlFartUsd;
    var move = p.liq.moveFromNow;
    if (move === null || !isFinite(move)) return "No liquidation price at these settings.";
    if (move <= 0) return "At these settings the short is already past its liquidation price.";
    return "If " + coin.symbol + " rises " + (move * 100).toFixed(1) + "% (from " + price(mark) +
      " to " + price(p.liq.price) + "), the short is liquidated and its margin (" +
      usd(p.allocation.marginUsd) + ") is lost.";
  }

  function whyHtml(text) {
    return '<details class="wiz-why"><summary aria-label="Why?">?</summary><div class="wiz-why-body">' + esc(text) + "</div></details>";
  }

  function progressHtml() {
    var total = WIZ_STEPS.length;
    var pct = Math.round((wiz.step + 1) / total * 100);
    return '<div class="wiz-top">' +
      '<div class="wiz-progress" role="progressbar" aria-label="Step progress" aria-valuemin="1" aria-valuemax="' + total +
        '" aria-valuenow="' + (wiz.step + 1) + '"><i style="width:' + pct + '%"></i></div>' +
      '<span class="wiz-step">' + (wiz.step + 1) + " / " + total + "</span>" +
    "</div>";
  }

  function wizIntroHtml(title, lede, why) {
    return progressHtml() +
      '<h2 class="wiz-title" id="wiz-title">' + esc(title) + "</h2>" +
      '<p class="wiz-lede">' + esc(lede) + "</p>" +
      whyHtml(why);
  }

  function stepClass() {
    return "wiz-step-" + WIZ_STEPS[wiz.step].key;
  }

  function wizFootHtml(preview) {
    var bad = !!(preview && preview.p.allocation.overBudget);
    var left = wiz.step > 0 ? '<button class="btn wiz-btn wiz-btn-back" type="button" id="wiz-back">Back</button>' : "";
    var right;
    if (wiz.step === WIZ_STEPS.length - 1) {
      right = '<button class="btn wiz-btn wiz-btn-primary" type="button" id="wiz-start"' +
        (bad ? " disabled" : "") + ">Start paper strategy</button>";
    } else {
      right = '<button class="btn wiz-btn wiz-btn-primary" type="button" id="wiz-next"' +
        (bad ? " disabled" : "") + ">Next</button>";
    }
    return '<div class="wiz-foot"><div class="wiz-foot-left">' + left + '</div><div class="wiz-foot-right">' + right + "</div></div>";
  }

  function wizWarnHtml(preview) {
    var bad = preview && preview.p.allocation.overBudget;
    return '<p class="wiz-warn"' + (bad ? "" : " hidden") + ' id="wiz-warn" role="alert">' +
      (bad ? "This split uses more than the paper amount. Lower the pool share or raise the amount." : "") + "</p>";
  }

  function advHtml(inner) {
    return '<details class="wiz-adv"><summary>Advanced</summary><div class="wiz-adv-body">' + inner + "</div></details>";
  }

  function sliderBlock(id, label, outId, outText, min, max, step, value, hint) {
    return '<div class="wiz-adv-row">' +
      '<div class="wiz-field-head"><label for="' + id + '">' + label + '</label><output id="' + outId + '" for="' + id + '">' + outText + "</output></div>" +
      '<input type="range" id="' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '">' +
      (hint ? '<p class="wiz-hint">' + hint + "</p>" : "") +
      "</div>";
  }

  function coinTone(coin) {
    if (coin.id === "fart-sol") return "blue";
    if (coin.id === "trump-usdc") return "amber";
    return "violet";
  }

  function coinCardHtml(coin, selected) {
    var st = coin.state;
    var nowRatio = st.marks.ratio;
    var inRange = nowRatio > st.config.rangeLow && nowRatio < st.config.rangeHigh;
    return '<button type="button" class="wiz-coin tone-' + coinTone(coin) + (selected ? " is-selected" : "") +
      '" role="radio" aria-checked="' + (selected ? "true" : "false") + '" data-coin-pick="' + esc(coin.id) +
      '" title="Marks ' + esc(marksTime(st)) + '">' +
      '<span class="wiz-coin-top"><span class="wiz-coin-name">' + esc(coin.symbol) + " / " + esc(coin.quote) + "</span>" +
        '<span class="yd-pill yd-pill--' + (inRange ? "good" : "crit") + '"><span class="yd-pill-dot" aria-hidden="true"></span>' +
          (inRange ? "IN RANGE" : "OUT OF RANGE") + "</span></span>" +
      (coin.overrideActive ? '<span class="paper-badge paper-badge--local">LOCAL OVERRIDE</span>' : "") +
      '<span class="wiz-coin-price">' + YDRange.fmtQuote(nowRatio, "fart-sol") + "</span>" +
      '<span class="wiz-opt-label">Pool price</span>' +
    "</button>";
  }

  function stepCoinHtml() {
    var cards = wiz.coins.map(function (c) {
      return coinCardHtml(c, c.id === wiz.coinId);
    }).join("");
    return wizIntroHtml(WIZ_STEPS[0].title, "Pick one of the three paper pools.",
      "Each pool pairs a meme coin with SOL or USDC; TRUMP stays paired with USDC on purpose. The dashboard shorts the meme coin so a price drop hurts the pool less. All three use the same rules and $5,000 of paper money.") +
      '<div class="wiz-coins' + (wiz.coins.length === 1 ? " wiz-coins--single" : "") + '" role="radiogroup" aria-labelledby="wiz-title">' + cards + "</div>" +
      wizFootHtml(null);
  }

  var SPLIT_PRESETS = [
    { id: "75-25", lpSharePct: 75, tone: "teal", label: "Pool heavy" },
    { id: "3333-1667", lpSharePct: 200 / 3, tone: "amber", label: "Default" },
    { id: "50-50", lpSharePct: 50, tone: "violet", label: "Even split" }
  ];

  function splitPresetsHtml(coin, w) {
    var current = previewForCoin(coin, w);
    return SPLIT_PRESETS.map(function (preset) {
      var pw = Object.assign({}, w, { lpSharePct: preset.lpSharePct });
      var pv = previewForCoin(coin, pw);
      var on = !!current && Math.abs(current.lpSharePct - preset.lpSharePct) < 0.05;
      var net = pv.p.netPct * 100;
      return '<button type="button" class="wiz-option wiz-split-card tone-' + preset.tone + (on ? " is-selected" : "") +
        '" data-split-preset="' + preset.id + '" aria-pressed="' + (on ? "true" : "false") + '">' +
        '<span class="wiz-split-amounts"><span class="wiz-opt-value">' + usd(pv.poolUsd) + '</span><span class="wiz-split-slash">/</span><span class="wiz-opt-value">' + usd(pv.hlMoneyUsd) + "</span></span>" +
        '<span class="wiz-opt-label">Pool / Hyperliquid' + (preset.id === "3333-1667" ? " · Default" : "") + "</span>" +
        '<span class="wiz-split-mini">Liq ' + liqMoveText(pv) + " · " + (net >= 0 ? "+" : "") + net.toFixed(1) + "%/yr</span>" +
      "</button>";
    }).join("");
  }

  function stepAmountHtml(preview) {
    var w = wiz.w;
    var lim = preview.limits;
    var amountChips = [1000, 5000, 10000].map(function (v) {
      return '<button type="button" class="wiz-chip' + (w.capitalUsd === v ? " is-selected" : "") + '" data-amount-preset="' + v +
        '" aria-pressed="' + (w.capitalUsd === v ? "true" : "false") + '">' + usd(v) + "</button>";
    }).join("");
    return wizIntroHtml(WIZ_STEPS[1].title, "Split it between the pool and Hyperliquid.",
      "Nothing real is spent. The short is always 100% of the pool value, and all the Hyperliquid money backs it as cross margin. Leverage is short / Hyperliquid money, capped at " + lim.capLeverage.toFixed(0) + "x, so at least " + lim.minHlSharePct.toFixed(0) + "% goes to Hyperliquid. More in the pool earns more fees and liquidates sooner; more on Hyperliquid is safer and earns less.") +
      '<div class="wiz-choice">' +
        '<div class="wiz-big-row"><span class="label">Total to split</span><span class="wiz-big" id="w-amount-big">' + usd(w.capitalUsd) + "</span></div>" +
        '<div class="wiz-split-presets" id="w-split-presets" role="group" aria-label="Split presets">' + splitPresetsHtml(preview.coin, w) + "</div>" +
        '<div id="w-split-stats">' + splitStatsHtml(preview) + "</div>" +
        '<div class="wiz-adv-row wiz-split-slider">' +
          '<div class="wiz-field-head"><label for="w-hl-share">Hyperliquid share</label><output id="w-hl-share-out" for="w-hl-share">' + preview.hlSharePct.toFixed(1) + "% · " + usd(preview.hlMoneyUsd) + "</output></div>" +
          '<input type="range" id="w-hl-share" min="' + lim.minHlSharePct + '" max="' + lim.maxHlSharePct + '" step="any" value="' + Number(preview.hlSharePct.toFixed(1)) + '">' +
          '<p class="wiz-hint">Minimum ' + lim.minHlSharePct.toFixed(0) + "% on Hyperliquid keeps leverage at " + lim.capLeverage.toFixed(0) + "x or less.</p>" +
        "</div>" +
        wizWarnHtml(preview) +
      "</div>" +
      advHtml(
        sliderBlock("w-amount", "Total paper amount", "w-amount-out", usd(w.capitalUsd), 1000, 50000, 500, w.capitalUsd, "Paper money for the test. Quick splits scale with the total.") +
        '<div class="wiz-chips">' + amountChips + "</div>"
      ) +
      wizFootHtml(preview);
  }

  function rangePresetLabel(p) {
    return p.id === "jakub" ? "-2% / +8%" : p.label;
  }

  function rangePresetSub(p) {
    if (p.id === "jakub") return "Default";
    if (p.id === "wide") return "Very wide";
    return p.note;
  }

  function activeRangePresetId(w) {
    var list = YDRange.PRESETS;
    for (var i = 0; i < list.length; i++) {
      if (Math.abs(list[i].lowerPct - w.lowerWidthPct) < 0.06 && Math.abs(list[i].upperPct - w.upperWidthPct) < 0.06) return list[i].id;
    }
    return null;
  }

  function stepRangeHtml(preview) {
    var w = wiz.w;
    var activeId = activeRangePresetId(w);
    var tones = ["teal", "blue", "amber", "violet", "coral"];
    var presets = YDRange.PRESETS.map(function (p, i) {
      var on = p.id === activeId;
      return '<button type="button" class="wiz-option wiz-range-card tone-' + tones[i % tones.length] + (on ? " is-selected" : "") +
        '" data-wiz-range="' + p.id + '" aria-pressed="' + (on ? "true" : "false") + '">' +
        '<span class="wiz-opt-value">' + esc(rangePresetLabel(p)) + "</span>" +
        '<span class="wiz-opt-label">' + esc(rangePresetSub(p)) + "</span></button>";
    }).join("");
    return wizIntroHtml(WIZ_STEPS[2].title, "Narrow bands earn more and move more often.",
      "The pool only earns fees while the coin's price is inside the band. A narrower band earns more fees while price is inside, but leaves the band more often, which pauses fees and can trigger a move.") +
      '<div class="wiz-choice">' +
        '<div class="wiz-options wiz-options--range" role="group" aria-label="Range presets">' + presets + "</div>" +
        '<div class="wiz-axis" id="wiz-range-axis">' + wizAxisHtml(preview.coin, preview.cfg) + "</div>" +
        wizWarnHtml(preview) +
      "</div>" +
      advHtml(
        sliderBlock("w-lower", "Range below today's price", "w-lower-out", "-" + w.lowerWidthPct.toFixed(1) + "%", 0.5, 10, 0.1, w.lowerWidthPct, "") +
        sliderBlock("w-upper", "Range above today's price", "w-upper-out", "+" + w.upperWidthPct.toFixed(1) + "%", 0.5, 20, 0.1, w.upperWidthPct, "Set exact widths if a preset is not what you want.")
      ) +
      wizFootHtml(preview);
  }

  function stepHedgeHtml(preview) {
    return wizIntroHtml(WIZ_STEPS[3].title, "Always 100% of the pool value.",
      "A short profits when the coin falls and loses when it rises. Shorting the same value as the pool offsets the pool's losses if the coin drops, so the short is always 100% of the pool value. All the Hyperliquid money backs it as cross margin: leverage is short / Hyperliquid money, capped at " + preview.capLeverage.toFixed(0) + "x, and it comes from your split. Liquidation means the short is closed automatically when losses use up the margin. Maintenance margin is 0.5 / Hyperliquid max leverage: " + (preview.mm * 100).toFixed(1) + "% for " + preview.coin.symbol + " (" + preview.hlMaxLeverage.toFixed(0) + "x market).") +
      '<div class="wiz-choice">' +
        '<div class="wiz-big-row"><span class="label">Short size / of pool value</span><span class="wiz-big" id="w-hedge-big">100%</span></div>' +
        '<p class="wiz-out" id="w-hedge-out">' + hedgeReadout(preview) + "</p>" +
        '<p class="wiz-liq" id="w-hedge-liq">' + esc(liqSentence(preview)) + "</p>" +
        wizWarnHtml(preview) +
      "</div>" +
      wizFootHtml(preview);
  }

  function stepRuleHtml(preview) {
    var w = wiz.w;
    var outOn = w.rule !== "price";
    var priceOn = w.rule === "price";
    var hrs = Math.round(w.confirmHours);
    return wizIntroHtml(WIZ_STEPS[4].title, "Move the band when price leaves it.",
      "The pool only earns fees while the coin's price is inside your band. If price stays outside, the band is moved around the new price, which costs a small swap fee. The default waits " + hrs + " hours so a quick spike that comes back does not trigger a move.") +
      '<div class="wiz-choice">' +
        '<div class="wiz-options wiz-options--rule" role="radiogroup" aria-labelledby="wiz-title">' +
          '<button type="button" class="wiz-option wiz-option--rule tone-amber' + (outOn ? " is-selected" : "") + '" role="radio" aria-checked="' + (outOn ? "true" : "false") + '" data-wiz-rule="out">' +
            '<span class="wiz-opt-value" id="w-rule-out-value">' + hrs + (hrs === 1 ? " hour" : " hours") + "</span>" +
            '<span class="wiz-opt-label">Outside the band</span></button>' +
          '<button type="button" class="wiz-option wiz-option--rule tone-coral' + (priceOn ? " is-selected" : "") + '" role="radio" aria-checked="' + (priceOn ? "true" : "false") + '" data-wiz-rule="price">' +
            '<span class="wiz-opt-value" id="w-rule-price-value">' + w.priceTriggerPct.toFixed(1) + "% move</span>" +
            '<span class="wiz-opt-label">From the middle</span></button>' +
        "</div>" +
        wizWarnHtml(preview) +
      "</div>" +
      advHtml(
        sliderBlock("w-confirm", "Hours outside before moving", "w-confirm-out", hrs + "h", 0, 24, 1, w.confirmHours, "Used by the wait-outside rule.") +
        sliderBlock("w-out", "Extra distance outside before the clock starts", "w-out-out", w.outOfRangePct.toFixed(1) + "%", 0, 5, 0.1, w.outOfRangePct, "How far past the band price has to be before the wait starts.") +
        sliderBlock("w-trigger", "Price move from the middle that triggers a move", "w-trigger-out", w.priceTriggerPct.toFixed(1) + "%", 1, 20, 0.5, w.priceTriggerPct, "Used only by the price-move rule.") +
        sliderBlock("w-episode", "Assumed hours outside each time", "w-episode-out", Math.round(w.avgHoursOutPerEvent) + "h", 6, 168, 2, w.avgHoursOutPerEvent, "Used to estimate how many moves happen per year.")
      ) +
      wizFootHtml(preview);
  }

  function ruleSummary(w) {
    if (w.rule === "price") return "Move at " + w.priceTriggerPct.toFixed(1) + "% move";
    return "Wait " + Math.round(w.confirmHours) + "h outside";
  }

  function stepReviewHtml(preview) {
    var w = wiz.w;
    var coin = preview.coin;
    var cfg = preview.cfg;
    var p = preview.p;
    var s50 = scenarioAt(cfg, p, 0.5);
    var netPctNum = p.netPct * 100;
    var liqMove = p.liq.moveFromNow;
    var liqOk = liqMove !== null && isFinite(liqMove) && liqMove > 0;
    var liqValue = liqOk ? "+" + (liqMove * 100).toFixed(1) + '<span class="unit">%</span>' : "n/a";
    var pumpValue = usd(s50.pnl, { sign: true });
    var chipItems = [
      { cls: "tone-blue", text: coin.symbol + " / " + coin.quote },
      { cls: "", text: usd(w.capitalUsd) + " total" },
      { cls: "tone-teal", text: "Pool " + usd(preview.poolUsd) + " · HL " + usd(preview.hlMoneyUsd) },
      { cls: "tone-violet", text: "Short 100% · " + preview.leverage.toFixed(2) + "x" },
      { cls: "tone-teal", text: "Range -" + w.lowerWidthPct.toFixed(1) + "% / +" + w.upperWidthPct.toFixed(1) + "%" },
      { cls: "tone-amber", text: ruleSummary(w) }
    ];
    var chips = chipItems.map(function (c) {
      return '<span class="wiz-sum-chip' + (c.cls ? " " + c.cls : "") + '">' + esc(c.text) + "</span>";
    }).join("");
    return wizIntroHtml(WIZ_STEPS[5].title, "Check the numbers, then start.",
      "The yearly yield is a model estimate after pool fees, impermanent loss (the pool's loss when price moves), range-move costs, short costs, funding and slippage. It follows from the split: more in the pool earns more fees and moves the liquidation price closer. The liquidation and +50% numbers are instant moves from today's price, before fees and funding. Starting only changes this browser's paper position.") +
      '<div class="wiz-results">' +
        '<div class="wiz-result tone-green">' +
          '<div class="wiz-result-value">' + netPctNum.toFixed(1) + '<span class="unit">%</span><span class="per">/yr</span></div>' +
          '<div class="wiz-result-label">Estimated yearly yield</div>' +
        "</div>" +
        '<div class="wiz-result tone-amber">' +
          '<div class="wiz-result-value">' + liqValue + "</div>" +
          '<div class="wiz-result-label">Price rise to liquidation</div>' +
        "</div>" +
        '<div class="wiz-result tone-coral">' +
          '<div class="wiz-result-value">' + esc(pumpValue) + "</div>" +
          '<div class="wiz-result-label">If coin jumps +50%</div>' +
        "</div>" +
      "</div>" +
      '<div class="wiz-summary" aria-label="Your setup">' + chips + "</div>" +
      wizWarnHtml(preview) +
      '<div class="wiz-status" id="wiz-status" role="status"></div>' +
      (coin.overrideActive
        ? '<div class="wiz-override"><span class="paper-badge paper-badge--local">LOCAL OVERRIDE</span>' +
          "<span>This coin is using settings started in this browser.</span>" +
          '<button class="btn wiz-btn wiz-btn-reset" type="button" id="wiz-reset">Reset to paper book</button></div>'
        : "") +
      '<div class="wiz-slot" id="wiz-wallet-slot">' +
        '<div class="label">Next step / not built yet</div>' +
        "<p>Real money plugs in here later: connect a wallet, then choose Safe (you confirm each move) or Auto (the rule runs on its own). No wallet is connected now.</p>" +
      "</div>" +
      wizFootHtml(preview);
  }

  function renderWizard() {
    var host = wiz.host || byId("wizard-host");
    if (!host) return;
    wiz.host = host;
    var coin = activeCoin();
    if (!coin) return;
    if (!wiz.w) wiz.w = defaultsForCoin(coin);
    var preview = wizardPreview();
    var step = WIZ_STEPS[wiz.step];
    var body;
    if (step.key === "coin") body = stepCoinHtml();
    else if (step.key === "amount") body = stepAmountHtml(preview);
    else if (step.key === "range") body = stepRangeHtml(preview);
    else if (step.key === "hedge") body = stepHedgeHtml(preview);
    else if (step.key === "rule") body = stepRuleHtml(preview);
    else body = stepReviewHtml(preview);
    host.innerHTML = '<section class="wiz panel wiz-panel ' + stepClass() + '" aria-labelledby="wiz-title">' + body + "</section>";
  }

  function wizById(id) { return document.getElementById(id); }
  function setWizText(id, text) {
    var el = wizById(id);
    if (el) el.textContent = text;
  }
  function setWizHtml(id, html) {
    var el = document.getElementById(id);
    if (el) el.innerHTML = html;
  }

  function syncPresetButtons(groupAttr, matchFn) {
    var host = wiz.host;
    if (!host) return;
    var buttons = host.querySelectorAll("[" + groupAttr + "]");
    for (var i = 0; i < buttons.length; i++) {
      var on = matchFn(buttons[i]);
      buttons[i].classList.toggle("is-selected", on);
      buttons[i].setAttribute("aria-pressed", on ? "true" : "false");
      if (buttons[i].getAttribute("role") === "radio") buttons[i].setAttribute("aria-checked", on ? "true" : "false");
    }
  }

  function applyPreviewToStep() {
    if (!activeCoin() || !wiz.w) return;
    var stepKey = WIZ_STEPS[wiz.step].key;
    if (stepKey === "review") { renderWizard(); return; }
    var preview = wizardPreview();
    if (!preview) return;
    var w = wiz.w;
    var bad = preview.p.allocation.overBudget;
    if (stepKey === "amount") {
      setWizText("w-amount-big", usd(w.capitalUsd));
      setWizText("w-amount-out", usd(w.capitalUsd));
      setWizText("w-hl-share-out", preview.hlSharePct.toFixed(1) + "% · " + usd(preview.hlMoneyUsd));
      setWizHtml("w-split-stats", splitStatsHtml(preview));
      setWizHtml("w-split-presets", splitPresetsHtml(preview.coin, w));
      var hlSlider = wizById("w-hl-share");
      if (hlSlider) hlSlider.value = preview.hlSharePct.toFixed(1);
      var amtSlider = wizById("w-amount");
      if (amtSlider) amtSlider.value = w.capitalUsd;
      syncPresetButtons("data-amount-preset", function (b) { return Number(b.getAttribute("data-amount-preset")) === w.capitalUsd; });
    } else if (stepKey === "range") {
      setWizText("w-lower-out", "-" + w.lowerWidthPct.toFixed(1) + "%");
      setWizText("w-upper-out", "+" + w.upperWidthPct.toFixed(1) + "%");
      setWizHtml("wiz-range-axis", wizAxisHtml(preview.coin, preview.cfg));
      var activeId = activeRangePresetId(w);
      syncPresetButtons("data-wiz-range", function (b) { return b.getAttribute("data-wiz-range") === activeId; });
    } else if (stepKey === "hedge") {
      setWizText("w-hedge-big", "100%");
      setWizText("w-hedge-out", hedgeReadout(preview));
      setWizText("w-hedge-liq", liqSentence(preview));
    } else if (stepKey === "rule") {
      var hrs = Math.round(w.confirmHours);
      setWizText("w-confirm-out", hrs + "h");
      setWizText("w-out-out", w.outOfRangePct.toFixed(1) + "%");
      setWizText("w-trigger-out", w.priceTriggerPct.toFixed(1) + "%");
      setWizText("w-episode-out", Math.round(w.avgHoursOutPerEvent) + "h");
      setWizText("w-rule-out-value", hrs + (hrs === 1 ? " hour" : " hours"));
      setWizText("w-rule-price-value", w.priceTriggerPct.toFixed(1) + "% move");
    }
    var warn = document.getElementById("wiz-warn");
    if (warn) {
      warn.hidden = !bad;
      warn.textContent = bad ? "This split uses more than the paper amount. Lower the pool share or raise the amount." : "";
    }
    var next = document.getElementById("wiz-next");
    if (next) next.disabled = bad;
  }

  function startWizardPaper() {
    var coin = activeCoin();
    if (!coin) return;
    var preview = wizardPreview();
    if (!preview) return;
    var w = wiz.w;
    var cfg = preview.cfg;
    var p = preview.p;
    var statusEl = document.getElementById("wiz-status");
    if (p.allocation.overBudget) {
      if (statusEl) {
        statusEl.textContent = "This split uses more than the paper amount. Lower the pool share or raise the amount.";
        statusEl.className = "wiz-status bad";
      }
      return;
    }
    var ctrDef = YDPaper.controls(coin.state);
    var applyNotional = p.allocation.notionalUsd;
    var delevered = false;
    if (ctrDef.autoDelever && p.allocation.marginRatio < p.plan.targetMarginRatio) {
      applyNotional = p.plan.deleverNotionalUsd;
      delevered = true;
    }
    var openedAt = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
    var next = YDPaper.openFromConfig(preview.state, {
      capitalUsd: cfg.capitalUsd,
      poolUsd: cfg.poolUsd,
      shortNotionalUsd: applyNotional,
      marginUsd: p.allocation.marginUsd,
      rangeLow: cfg.rangeLow,
      rangeHigh: cfg.rangeHigh,
      feePerDayBase: cfg.feePerDayBase,
      ilPerDayBase: cfg.ilPerDayBase,
      fundingApr: cfg.fundingApr,
      slippagePerYearPct: cfg.slippagePerYearPct,
      otherUsd: cfg.otherUsd,
      recentreCostUsd: cfg.recentreCostUsd,
      avgHoursOutPerEvent: cfg.avgHoursOutPerEvent,
      hedgeRebalancePct: cfg.hedgeRebalancePct,
      hedgeRebalancesPerYear: cfg.hedgeRebalancesPerYear,
      hedgeCostBps: cfg.hedgeCostBps,
      hedgeFixedCostUsd: cfg.hedgeFixedCostUsd,
      targetMarginRatio: cfg.targetMarginRatio,
      mm: cfg.mm,
      entryHlFartUsd: cfg.entryHlFartUsd,
      liveFunding: ctrDef.liveFunding,
      rule: cfg.rule,
      outOfRangePct: cfg.outOfRangePct,
      confirmHours: cfg.confirmHours,
      priceTriggerPct: cfg.priceTriggerPct,
      hoursOut: ctrDef.hoursOut,
      autoDelever: ctrDef.autoDelever,
      autoDeleveredFromNotional: delevered ? p.allocation.notionalUsd : null,
      autoDeleveredFromCoverage: delevered ? p.allocation.hedgeRatio : null
    }, openedAt);

    var stored;
    if (coin.legacy) {
      stored = store.setPaperOverride(next);
      paperState = next;
      renderPaper();
      setControls(YDPaper.controls(paperState));
    } else {
      stored = store.setCoinOverride(coin.id, next);
    }
    wiz.coins = buildCoins();
    var message = "Paper strategy started for " + coin.symbol + "/" + coin.quote + ": " + usd(w.capitalUsd) +
      " paper capital, range -" + w.lowerWidthPct.toFixed(1) + "% / +" + w.upperWidthPct.toFixed(1) + "% around today's price.";
    if (delevered) message += " Auto-deleverage cut the short to " + usd(applyNotional) + ".";
    if (!stored) message += " Browser storage refused the write, so this resets on reload.";
    renderWizard();
    statusEl = document.getElementById("wiz-status");
    if (statusEl) {
      statusEl.textContent = message;
      statusEl.className = "wiz-status " + (stored ? "good" : "bad");
    }
  }

  function resetWizardCoin() {
    var coin = activeCoin();
    if (!coin) return;
    if (coin.legacy) {
      resetPaper();
    } else if (store.clearCoinOverride) {
      store.clearCoinOverride(coin.id);
    }
    wiz.coins = buildCoins();
    wiz.w = defaultsForCoin(activeCoin());
    renderWizard();
    var statusEl = document.getElementById("wiz-status");
    if (statusEl) {
      statusEl.textContent = "Reset " + coin.symbol + "/" + coin.quote + " to the paper book settings.";
      statusEl.className = "wiz-status good";
    }
  }

  function pickCoin(id) {
    var found = null;
    for (var i = 0; i < wiz.coins.length; i++) if (wiz.coins[i].id === id) found = wiz.coins[i];
    if (!found) return;
    wiz.coinId = found.id;
    wiz.w = defaultsForCoin(found);
    renderWizard();
  }

  function initWizard() {
    var host = byId("wizard-host");
    if (!host) return;
    wiz.host = host;
    wiz.coins = buildCoins();
    if (!wiz.coins.length) return;
    wiz.coinId = wiz.coins[0].id;
    wiz.w = defaultsForCoin(activeCoin());
    wiz.step = 0;

    host.addEventListener("input", function (e) {
      var t = e.target;
      if (!t || !t.id || !wiz.w) return;
      var v = parseFloat(t.value);
      if (!isFinite(v)) return;
      if (t.id === "w-amount") wiz.w.capitalUsd = v;
      else if (t.id === "w-hl-share") {
        var lim = splitLimits(activeCoin());
        var hl = Math.max(lim.minHlSharePct, Math.min(lim.maxHlSharePct, v));
        wiz.w.lpSharePct = 100 - hl;
        t.value = hl.toFixed(1);
      }
      else if (t.id === "w-lower") wiz.w.lowerWidthPct = v;
      else if (t.id === "w-upper") wiz.w.upperWidthPct = v;
      else if (t.id === "w-confirm") wiz.w.confirmHours = v;
      else if (t.id === "w-out") wiz.w.outOfRangePct = v;
      else if (t.id === "w-trigger") wiz.w.priceTriggerPct = v;
      else if (t.id === "w-episode") wiz.w.avgHoursOutPerEvent = v;
      else return;
      applyPreviewToStep();
    });

    host.addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.closest || !wiz.w) return;
      var coinBtn = t.closest("[data-coin-pick]");
      if (coinBtn) { pickCoin(coinBtn.getAttribute("data-coin-pick")); return; }
      var rangeBtn = t.closest("[data-wiz-range]");
      if (rangeBtn) {
        var preset = YDRange.presetById(rangeBtn.getAttribute("data-wiz-range"));
        if (preset) {
          wiz.w.lowerWidthPct = preset.lowerPct;
          wiz.w.upperWidthPct = preset.upperPct;
          var lo = wizById("w-lower");
          var up = wizById("w-upper");
          if (lo) lo.value = preset.lowerPct;
          if (up) up.value = preset.upperPct;
          applyPreviewToStep();
        }
        return;
      }
      var ruleBtn = t.closest("[data-wiz-rule]");
      if (ruleBtn) {
        var r = ruleBtn.getAttribute("data-wiz-rule");
        wiz.w.rule = r === "price" ? "price" : "out";
        syncPresetButtons("data-wiz-rule", function (b) { return b.getAttribute("data-wiz-rule") === wiz.w.rule; });
        applyPreviewToStep();
        return;
      }
      var amtBtn = t.closest("[data-amount-preset]");
      if (amtBtn) {
        wiz.w.capitalUsd = Number(amtBtn.getAttribute("data-amount-preset"));
        var slider = wizById("w-amount");
        if (slider) slider.value = wiz.w.capitalUsd;
        applyPreviewToStep();
        return;
      }
      var splitBtn = t.closest("[data-split-preset]");
      if (splitBtn) {
        var splitId = splitBtn.getAttribute("data-split-preset");
        var split = SPLIT_PRESETS.filter(function (p) { return p.id === splitId; })[0];
        if (split) {
          wiz.w.lpSharePct = split.lpSharePct;
          applyPreviewToStep();
        }
        return;
      }
      if (t.closest("#wiz-back")) {
        if (wiz.step > 0) { wiz.step--; renderWizard(); }
        return;
      }
      if (t.closest("#wiz-next")) {
        var prev = wizardPreview();
        if (prev && !prev.p.allocation.overBudget && wiz.step < WIZ_STEPS.length - 1) {
          wiz.step++;
          renderWizard();
        }
        return;
      }
      if (t.closest("#wiz-start")) { startWizardPaper(); return; }
      if (t.closest("#wiz-reset")) { resetWizardCoin(); return; }
    });

    renderWizard();
  }

  refreshPresetOptions("__jakub");
  renderPaper();
  render();
  initWizard();
})();
