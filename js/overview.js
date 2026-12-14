(function () {
  "use strict";

  var store;
  try {
    store = YDPresets.create(window.localStorage);
  } catch (e) {
    store = YDPresets.create({ getItem: function () { return null; }, setItem: function () {}, removeItem: function () {} });
  }

  var baseState = window.YDPaperState;
  var override = store.getPaperOverride();
  var overridden = YDPaper.applyOverride(baseState, override);
  var resolved = YDData.resolve(overridden, window.YD_LIVE, {
    forceMock: YDData.forceMockRequested(),
    now: Date.now()
  });
  var data = resolved;
  var state = resolved.state;
  var s = YDPaper.snapshot(state);
  var proj = YDPaper.projection(state);
  var activeOverride = !!override;
  var cut = state.config.autoDeleveredFromNotional;
  var engine = state.engine || null;
  var engineAt = engine && engine.lastTickAt ? engine.lastTickAt.slice(0, 16).replace("T", " ") + " UTC" : null;

  var usd = function (n, o) { return UI.fmtUsd(n, o); };
  var pct = function (n, o) { return UI.fmtPct(n, o); };
  var price = UI.fmtPrice;

  function esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function field(path) { return data.fields[path]; }
  function value(path, kind) {
    var f = field(path);
    return f ? data.formatValue(kind || f.kind, f.value) : "n/a";
  }
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  var poolFart = state.marks.poolFartUsd === undefined ? state.marks.fartUsd : state.marks.poolFartUsd;
  var poolSol = state.marks.solUsd;
  var hlFart = state.marks.hlFartUsd === undefined ? state.marks.fartUsd : state.marks.hlFartUsd;
  var started = (state.openedAt || state.asOf || "").slice(0, 10);
  var structure = String(state.strategy.structure || "").split(":")[0].trim();
  var inRange = s.inRange;
  var nearEdge = inRange && Math.min(s.toLowPct, s.toHighPct) < 0.02;
  var rangeTone = inRange ? (nearEdge ? "warn" : "good") : "crit";
  var rangeText = inRange ? "IN RANGE" : "OUT OF RANGE";
  var aboveLow = (state.marks.ratio / s.config.rangeLow - 1) * 100;
  var toHigh = (s.config.rangeHigh / state.marks.ratio - 1) * 100;
  var bandUsed = clamp((state.marks.ratio - s.config.rangeLow) / (s.config.rangeHigh - s.config.rangeLow) * 100, 0, 100);
  function signed(v, digits) {
    return (v > 0 ? "+" : "") + v.toFixed(digits === undefined ? 1 : digits) + "%";
  }

  var fees = s.feesEarnedUsd || 0;
  var collectedFees = s.collectedFeesUsd || 0;
  var funding = s.fundingReceivedUsd || 0;
  var closedTrades = s.realisedTradesPnlUsd || 0;
  var recost = s.recentreCostUsd || 0;
  var realisedPnl = s.realisedPnlUsd;
  var unrealisedPnl = s.unrealisedPnlUsd;
  var il = s.currentIlUsd === null || s.currentIlUsd === undefined ? 0 : s.currentIlUsd;
  // The unrealised group uses the open short mark; realised hedge PnL already
  // sits in "Closed trades".
  var hedge = s.short.unrealisedPnlUsd || 0;
  // IL is already inside the pool mark. Split it out so fees, IL, hedge and
  // the remaining price move reconcile to the net PnL instead of double-counting.
  var priceMove = s.pool.pnlUsd - il;
  var maxAbs = Math.max(Math.abs(fees), Math.abs(il), Math.abs(hedge), Math.abs(priceMove), Math.abs(s.netPnlUsd), 1);
  var totalAbs = Math.abs(fees) + Math.abs(il) + Math.abs(hedge) + Math.abs(priceMove) || 1;

  var liq = s.short.liqDistanceFromNow;
  var liqMax = 0.20;
  var liqPct = clamp(liq / liqMax * 100, 1, 100);
  var liqTone = liq < 0.04 ? "red" : liq < 0.10 ? "amber" : "green";
  var liqText = (liq > 0 ? "+" : "") + (liq * 100).toFixed(1) + "%";
  var observedMove = state.config.observedMaxHourMove;
  var observedText = observedMove ? "A +" + (observedMove * 100).toFixed(1) + "% hour " + (s.short.survivesObservedMove ? "survives" : "liquidates") : "";
  var coverPct = s.hedgeRatio * 100;
  var coverFinite = isFinite(coverPct);
  var coverBar = coverFinite ? clamp(coverPct, 0, 100) : 0;
  var coverText = coverFinite ? coverPct.toFixed(0) + "%" : "n/a";
  var entryCoverText = isFinite(s.entryHedgeRatio) ? (s.entryHedgeRatio * 100).toFixed(0) + "% at entry" : "n/a at entry";
  var coverNote = coverFinite
    ? (coverPct / 100).toFixed(1) + "x the FART leg / " + entryCoverText
    : "No FART leg at this price; the short is fully residual";
  var fartPct = Math.round(s.pool.fartPct * 100);
  var solPct = Math.round(s.pool.solPct * 100);
  var lastRecent = (state.recentres || []).slice(-1)[0];
  var recentText = lastRecent ? esc(lastRecent.date) + " / " + usd(lastRecent.costUsd, { decimals: 2 }) : "None yet";

  function secHead(id, title, meta) {
    return '<div class="sec-head"><h2 id="' + id + '">' + esc(title) +
      '</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">' + meta + "</span></div>";
  }

  function stackHtml() {
    var parts = [
      { key: "fees", cls: "green", label: "fees", value: fees },
      { key: "il", cls: "red-dim", label: "IL", value: il },
      { key: "hedge", cls: "red", label: "hedge", value: hedge },
      { key: "price", cls: priceMove >= 0 ? "blue" : "red", label: "price move", value: priceMove }
    ].filter(function (p) { return Math.abs(p.value) > 0.005; });
    var segs = parts.map(function (p) {
      return '<span class="' + p.cls + '" style="width:' + (Math.abs(p.value) / totalAbs * 100).toFixed(2) + '%"></span>';
    }).join("");
    var words = parts.map(function (p) {
      return p.label + " " + usd(p.value, { sign: true, decimals: 0 });
    }).join(", ");
    return '<div class="yd-stack" role="img" aria-label="Unrealised PnL build: ' + esc(words) + '">' + segs + "</div>";
  }

  function contribHtml() {
    return '<div class="yd-contrib">' +
      '<span><i class="yd-dot green"></i>Fees</span>' +
      '<span><i class="yd-dot red-dim"></i>IL</span>' +
      '<span><i class="yd-dot red"></i>Hedge</span>' +
      '<span><i class="yd-dot ' + (priceMove >= 0 ? "blue" : "red") + '"></i>Price</span>' +
    "</div>";
  }

  function pnlRow(label, amount, kind, isNet, hint) {
    var cls = amount >= 0 ? "pos" : "neg";
    var fillCls = kind === "price" && amount >= 0 ? "price" : cls;
    var width = Math.abs(amount) / maxAbs * 50;
    return '<div class="yd-pnl-row' + (isNet ? " yd-pnl-row--net" : "") + '">' +
      '<span class="yd-pnl-label"' + (hint ? ' title="' + esc(hint) + '"' : "") + ">" + esc(label) + "</span>" +
      '<span class="yd-pnl-track" aria-hidden="true"><i class="yd-pnl-zero"></i>' +
        '<i class="yd-pnl-fill ' + fillCls + '" style="width:' + width.toFixed(2) + '%"></i></span>' +
      '<b class="yd-pnl-amount ' + (amount >= 0 ? (kind === "price" ? "blue" : "green") : "red") + '">' +
        usd(amount, { sign: true }) + "</b>" +
    "</div>";
  }

  function pnlMiniRow(label, amount, isNet, delta) {
    var tone = amount > 0 ? "green" : amount < 0 ? "red" : "";
    return '<div class="yd-pnl-mini-row' + (isNet ? " yd-pnl-mini-row--net" : "") + '">' +
      "<span>" + esc(label) + "</span>" +
      '<b class="' + tone + '">' + usd(amount, { sign: true }) +
        (delta ? '<span class="yd-delta">' + delta + "</span>" : "") + "</b>" +
    "</div>";
  }

  function pnlGroupHead(label, amount, note) {
    return '<div class="yd-pnl-group-head"><span>' + esc(label) +
      (note ? "<small>" + esc(note) + "</small>" : "") + "</span>" +
      '<b class="' + (amount > 0 ? "green" : amount < 0 ? "red" : "") + '">' + usd(amount, { sign: true }) + "</b></div>";
  }

  function metric(label, main, sub, tone) {
    return '<div class="yd-metric"><span>' + esc(label) + "</span><b" + (tone ? ' class="' + tone + '"' : "") + ">" +
      main + "</b>" + (sub ? "<small>" + sub + "</small>" : "") + "</div>";
  }

  function marketTile(label, main, sub) {
    return '<div class="yd-market-tile"><span>' + esc(label) + "</span><b>" + main + "</b><small>" + sub + "</small></div>";
  }

  UI.init("overview", {
    data: data,
    meta: [],
    footer: {
      badge: false,
      copy: "Paper book. Market marks follow the public snapshot; strategy terms are manual inputs.",
      left: "Static prototype / no wallet / no orders",
      right: engineAt ? "Marks " + engineAt : "Marks mock"
    }
  });

  var root = document.getElementById("overview-root");
  root.innerHTML =
    '<section class="identity yd-identity" aria-labelledby="overview-title">' +
      '<div class="identity-main">' +
        '<div class="eyebrow">Yield manager / paper book</div>' +
        '<h1 id="overview-title">' + esc(state.strategy.name) + "</h1>" +
        '<p class="identity-sub">' + esc(state.strategy.venue) + (structure ? " / " + esc(structure) : "") + " / paper since " + esc(started) + "</p>" +
      "</div>" +
    "</section>" +

    '<section class="yd-hero" aria-label="Paper book equity, return and risk">' +
      '<div class="yd-tile">' +
        '<div class="yd-tile-label">Paper equity</div>' +
        '<div class="yd-tile-value">' + usd(s.equityUsd) + "</div>" +
        '<div class="yd-tile-sub">Started ' + usd(s.config.capitalUsd) + " on " + esc(started) + "</div>" +
        '<div class="yd-spark">' + YDChart.equitySpark({ points: state.history || [], width: 240, height: 44 }) + "</div>" +
        '<div class="yd-spark-note">' + (state.history || []).length + " daily marks</div>" +
      "</div>" +
      '<div class="yd-tile">' +
        '<div class="yd-tile-label">PnL since open</div>' +
        '<div class="yd-pnl-mini">' +
          pnlMiniRow("Realised", realisedPnl) +
          pnlMiniRow("Unrealised", unrealisedPnl) +
          pnlMiniRow("Net", s.netPnlUsd, true, pct(s.netPct, { sign: true })) +
        "</div>" +
        '<div class="yd-stack-note">Unrealised breakdown</div>' +
        stackHtml() +
        contribHtml() +
      "</div>" +
      '<div class="yd-tile hero-net">' +
        '<div class="yd-tile-label">Projected net APR</div>' +
        '<div class="yd-tile-value net-figure">' + (proj.netPct * 100).toFixed(1) +
          '<span class="pct">%</span><span class="per">/yr</span></div>' +
        '<div class="yd-tile-sub">' + usd(proj.netUsd, { sign: true }) + "/yr after every modelled cost</div>" +
      "</div>" +
      '<div class="yd-tile">' +
        '<div class="yd-tile-label">Liquidation distance</div>' +
        '<div class="yd-tile-value ' + liqTone + '">' + liqText + "</div>" +
        '<div class="yd-gauge" role="img" aria-label="Liquidation distance ' + esc(liqText) + ' of a 20 percent move">' +
          '<span class="zone red" style="width:20%"></span>' +
          '<span class="zone amber" style="width:30%"></span>' +
          '<span class="zone green" style="width:50%"></span>' +
          '<i class="yd-gauge-mark" style="left:' + liqPct.toFixed(2) + '%"></i>' +
        "</div>" +
        '<div class="yd-tile-sub">FART ' + price(s.short.liqPrice, 5) + " liquidates</div>" +
        (observedText ? '<div class="yd-tile-sub ' + (s.short.survivesObservedMove ? "green" : "red") + '">' + esc(observedText) + "</div>" : "") +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="position-title">' +
      secHead("position-title", "Paper position", "Paper since " + esc(started)) +
      '<div class="panel yd-range-panel">' +
        '<div class="yd-range-head">' +
          '<div class="yd-range-quote">' +
            '<span class="yd-label">Position range / FART</span>' +
            '<b class="yd-range-price">' + price(poolFart, 5) + "</b>" +
            '<span class="yd-pill yd-pill--' + rangeTone + '"><span class="yd-pill-dot" aria-hidden="true"></span>' + esc(rangeText) + "</span>" +
            (activeOverride ? '<span class="paper-badge paper-badge--local">LOCAL OVERRIDE</span>' : "") +
            (cut ? '<span class="paper-badge paper-badge--delever">AUTO-DELEVERAGED</span>' : "") +
          "</div>" +
          '<div class="yd-range-stats">' +
            "<span>" + (aboveLow >= 0 ? "Above low" : "Below low") + ' <b class="' + (aboveLow >= 0 ? "green" : "red") + '">' + signed(Math.abs(aboveLow)) + "</b></span>" +
            "<span>" + (toHigh >= 0 ? "To high" : "Over high") + ' <b class="' + (toHigh < 0 ? "red" : toHigh < 2 ? "amber" : "") + '">' + signed(Math.abs(toHigh)) + "</b></span>" +
            '<span>Band used <b class="blue">' + bandUsed.toFixed(0) + "%</b></span>" +
          "</div>" +
          '<div class="yd-range-tools">' +
            '<span class="yd-ratio"><b id="range-ratio"></b> <span id="range-unit"></span></span>' +
            '<button class="rp-toggle" type="button" data-quote-toggle id="range-toggle"></button>' +
          "</div>" +
        "</div>" +
        '<div class="yd-range-body" id="range-card"></div>' +
        '<div class="yd-marks"><span class="paper-head-note">Marks FART ' + price(poolFart, 5) + " / SOL " + price(poolSol, 2) + " / " +
          esc(engineAt || state.marks.asOf || "mock") + "</span></div>" +
      "</div>" +

      '<div class="yd-split">' +
        '<div class="panel yd-pnl-panel">' +
          '<div class="yd-panel-head"><div class="yd-panel-title"><h2>PnL since open</h2></div></div>' +
          '<div class="yd-pnl">' +
            '<div class="yd-pnl-group">' +
              pnlGroupHead("Realised", realisedPnl, "cash locked in") +
              pnlRow("Collected fees", collectedFees, "fees", false, "The paper engine never claims fees, so collected stays $0; accrued fees are unrealised.") +
              pnlRow("Funding received", funding, "funding") +
              pnlRow("Closed trades", closedTrades, "hedge", false, "Pool and short PnL locked in at each re-centre.") +
              pnlRow("Re-centre costs", -recost, "cost") +
            "</div>" +
            '<div class="yd-pnl-group">' +
              pnlGroupHead("Unrealised", unrealisedPnl, "open marks, not cash") +
              pnlRow("LP price move", priceMove, "price", false, "Pool value change after the IL estimate") +
              pnlRow("IL estimate", il, "il") +
              pnlRow("Hedge / short", hedge, "hedge", false, "Current short mark; realised hedge PnL sits in Closed trades.") +
              pnlRow("Uncollected fees", fees, "fees", false, "Accrued from Orca fee growth but never claimed, so still unrealised.") +
            "</div>" +
            pnlRow("Net PnL", s.netPnlUsd, "net", true) +
          "</div>" +
        "</div>" +

        '<div class="panel yd-position-panel">' +
          '<div class="yd-panel-head"><div class="yd-panel-title"><h2>Position</h2></div></div>' +
          '<div class="yd-composition">' +
            '<div class="yd-row-label"><span>Pool composition</span><b>' + fartPct + "% FART / " + solPct + "% SOL</b></div>" +
            '<div class="yd-split-bar" role="img" aria-label="Pool composition ' + fartPct + " percent FART, " + solPct + ' percent SOL">' +
              '<span class="fart" style="width:' + fartPct + '%"></span>' +
              '<span class="sol" style="width:' + solPct + '%"></span>' +
            "</div>" +
          "</div>" +
          '<div class="yd-meter-row">' +
            '<div class="yd-row-label"><span>Hedge cover</span><b>' + coverText + "</b></div>" +
            '<div class="yd-meter" role="img" aria-label="Hedge cover ' +
              (coverFinite ? coverPct.toFixed(0) + " percent of the FART leg" : "not defined because the pool has no FART leg") + '">' +
              '<span style="width:' + coverBar.toFixed(1) + '%"></span>' +
              (coverFinite ? '<i style="left:' + coverBar.toFixed(1) + '%"></i>' : "") +
            "</div>" +
            '<div class="yd-meter-note">' + coverNote + "</div>" +
          "</div>" +
          '<div class="yd-metrics">' +
            metric("Uncollected fees", usd(fees, { decimals: 2 }), "paper, not compounded") +
            metric("Funding received", usd(s.fundingReceivedUsd, { decimals: 2 }), "7d mean " + value("market.fundingApr7d", "pct")) +
            metric("Short notional", usd(s.short.notionalUsd), "Hyperliquid FART short") +
            metric("Margin", usd(s.short.marginUsd), (s.short.marginRatio * 100).toFixed(1) + "% of notional") +
          "</div>" +
          '<div class="yd-engine">' +
            "<span><b>Re-centre log</b> " + recentText + "</span>" +
            "<span><b>Below range</b> " + s.hoursBelowRange.toFixed(1) + "h / " + s.recentreTriggerHours + "h trigger</span>" +
            "<span><b>HL mark</b> " + price(s.short.markFartUsd, 5) + "</span>" +
            (engine ? "<span><b>Engine</b> " + engine.tickMinutes + " min / " + engine.tickCount + " ticks</span>" : "") +
          "</div>" +
        "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="market-title">' +
      secHead("market-title", "Market inputs", '<a class="blue" href="data.html">Sources</a> / ' + esc(engineAt || state.marks.asOf || "mock")) +
      '<div class="panel yd-market">' +
        '<div class="yd-market-grid">' +
          marketTile("FART / Orca", price(poolFart, 5), "pool mark") +
          marketTile("SOL / Orca", price(poolSol, 2), "pool mark") +
          marketTile("HL FART", price(hlFart, 5), "short mark") +
          marketTile("Funding 7d", value("market.fundingApr7d", "pct"), "annualised mean") +
        "</div>" +
      "</div>" +
    "</section>" +

    '<details class="about">' +
      '<summary>What is real, what is mock, what is next</summary>' +
      '<div class="about-body">' +
        '<div class="about-grid">' +
          "<div><h3>Real math</h3><p>CLMM value and composition, liquidation from margin, the cost waterfall, shocks, LVR and paper mark-to-market. Deterministic and unit tested.</p></div>" +
          "<div><h3>Live inputs</h3><p>FART and SOL pool marks, the Hyperliquid mark, 7d funding, TVL, volume and 30d ratio volatility. Every field carries a source and fetch time on the Data page.</p></div>" +
          (engine
            ? "<div><h3>Paper engine</h3><p>Range and re-centres from the FART/SOL ratio, fees from Orca fee growth, the short resized at each re-centre, IL and hedge marked from the same snapshot. The forward APR stays a model assumption.</p></div>"
            : "<div><h3>Input or mock</h3><p>Position terms are inputs. Fee and IL calibration, accruals, history and tail probabilities are mock. The fee share needs the position NFT and stays an assumption.</p></div>") +
        "</div>" +
        '<p class="about-links"><a class="blue" href="strategy.html">Strategy lab</a> / <a class="blue" href="data.html">Data status</a> / <a class="blue" href="scanner.html">Scanner (work in progress)</a> / <a class="blue" href="README.md">README</a> / <a class="blue" href="ROADMAP.md">ROADMAP</a></p>' +
      "</div>" +
    "</details>";

  var rangeQuote = "fart-sol";
  function rangeHtml() {
    // A read-only range desk has one job: show where price sits inside the
    // band. The lab's entry +/-25% window makes the band a sliver, so the
    // overview crops to the band plus a little air. When the liquidation wall
    // is close enough to read, the window extends to include it.
    var lowPrice = s.config.rangeLow * state.marks.solUsd;
    var highPrice = s.config.rangeHigh * state.marks.solUsd;
    var zoomMin = lowPrice * 0.985;
    var zoomMax = highPrice * 1.025;
    // Keep the liquidation wall on the same axis when it is close enough to
    // read; past about 15% above the high it would flatten the band.
    if (s.short.liqPrice > zoomMax && s.short.liqPrice <= highPrice * 1.15) {
      zoomMax = s.short.liqPrice * 1.02;
    }
    return YDRange.axisHtml({
      low: s.config.rangeLow,
      high: s.config.rangeHigh,
      now: state.marks.ratio,
      entry: s.config.entryRatio,
      solUsd: state.marks.solUsd,
      window: { min: zoomMin, max: zoomMax },
      quote: rangeQuote,
      lowerWidthPct: (1 - s.config.rangeLow / s.config.entryRatio) * 100,
      upperWidthPct: (s.config.rangeHigh / s.config.entryRatio - 1) * 100,
      liqPrice: s.short.liqPrice,
      recentres: state.recentres || [],
      compactLegend: true,
      showOccupancy: true,
      showLiqZone: true
    });
  }

  function renderRange() {
    var host = document.getElementById("range-card");
    if (!host) return;
    host.innerHTML = rangeHtml();
    var ratioEl = document.getElementById("range-ratio");
    var unitEl = document.getElementById("range-unit");
    var toggle = document.getElementById("range-toggle");
    if (ratioEl) ratioEl.textContent = YDRange.fmtQuote(state.marks.ratio, rangeQuote);
    if (unitEl) unitEl.textContent = YDRange.quoteUnit(rangeQuote);
    if (toggle) {
      toggle.textContent = "Show " + YDRange.quoteUnit(rangeQuote === "fart-sol" ? "sol-fart" : "fart-sol");
      toggle.setAttribute("aria-label", "Switch the quote direction");
    }
  }

  root.addEventListener("click", function (e) {
    var btn = e.target && e.target.closest ? e.target.closest("[data-quote-toggle]") : null;
    if (!btn) return;
    rangeQuote = rangeQuote === "fart-sol" ? "sol-fart" : "fart-sol";
    renderRange();
  });

  renderRange();
})();
