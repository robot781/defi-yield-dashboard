(function () {
  "use strict";
  UI.init("overview");

  var P = YDMock.position;
  var mk = YDMock.market;
  var pos = YDModel.makePosition(P);
  var poolNow = YDModel.poolValueUsd(pos, mk.ratio, mk.solUsd);
  var liq = YDModel.liquidation(P.shortNotional, P.margin, P.mm);
  var liqPrice = liq.liqPrice(P.entryFartUsd);
  var wf = YDModel.waterfall(P);
  var liqFromNow = liqPrice / mk.fartUsd - 1;
  var toLow = mk.ratio / P.rangeLow - 1;
  var toHigh = P.rangeHigh / mk.ratio - 1;

  var tailExpected = YDMock.tailRisks
    .filter(function (r) { return !r.yieldOnly; })
    .reduce(function (s, r) { return s + r.impactUsd * r.probPerYear; }, 0);

  // --- top row: hero + capital -------------------------------------------------
  var top = document.getElementById("top-row");
  top.innerHTML =
    '<article class="card card--hero">' +
      '<div class="card-head">' +
        '<div>' +
          '<div class="eyebrow">Net APR · base case</div>' +
          '<div class="hero-figure">' + (wf.netBasePct * 100).toFixed(1) + '<span class="unit">%/yr</span></div>' +
          '<p class="hero-caption">On <strong>' + UI.fmtUsd(P.capitalUsd) + '</strong> capital. Hedge PnL assumed zero, because the short is insurance, not yield. Annualised, including the last 6 months\' realised hedge direction: <strong>' + (wf.netRealisedPct * 100).toFixed(1) + '%</strong>, and that part is not repeatable.</p>' +
        '</div>' +
        '<span class="chip ' + (toLow < 0.02 ? "chip--warn" : "chip--good") + '"><span class="dot"></span>' +
          (toLow >= 0 && toHigh >= 0 ? "In range · " + (toLow * 100).toFixed(1) + "% above low" : "Out of range") +
        "</span>" +
      "</div>" +
      '<div class="hero-row">' +
        '<a class="chip chip--info" href="strategy.html">Open FART/SOL strategy →</a>' +
        '<span class="small muted">Gross fee APR ' + UI.fmtPct(wf.grossFeeAnnualPct, { decimals: 0 }) + '/yr before IL. The hero is after everything.</span>' +
      "</div>" +
    "</article>" +
    '<article class="card">' +
      '<div class="card-head">' +
        "<div><h3>Capital</h3><div class=\"card-sub\">" + UI.fmtUsd(P.capitalUsd) + " total. " + UI.fmtUsd(P.poolUsd + P.margin) + " deployed.</div></div>" +
        '<span class="chip chip--plain">Mock</span>' +
      "</div>" +
      '<div class="alloc" aria-label="Capital allocation">' +
        '<span style="width:' + (P.poolUsd / P.capitalUsd * 100) + '%;background:var(--s1)"></span>' +
        '<span style="width:' + (P.margin / P.capitalUsd * 100) + '%;background:var(--s7)"></span>' +
        '<span style="width:' + (P.reserveUsd / P.capitalUsd * 100) + '%;background:var(--surface-3)"></span>' +
      "</div>" +
      '<div class="alloc-legend">' +
        allocRow("var(--s1)", "Orca pool", P.poolUsd) +
        allocRow("var(--s7)", "Hyperliquid margin", P.margin) +
        allocRow("var(--surface-3)", "Reserve", P.reserveUsd) +
      "</div>" +
      '<div class="card-foot">Reserve exists to top up margin. Reaching the 40% margin rule costs <strong>$667</strong> today and buys about 6.5 points of liquidation distance.</div>' +
    "</article>";

  function allocRow(color, name, value) {
    return '<div class="alloc-row"><span class="name"><span class="swatch" style="background:' + color + '"></span>' + name + "</span>" +
      '<span class="val">' + UI.fmtUsd(value) + " · " + (value / P.capitalUsd * 100).toFixed(0) + "%</span></div>";
  }

  // --- KPI row ----------------------------------------------------------------
  document.getElementById("kpis").innerHTML =
    '<div class="kpis">' +
      stat("Gross fee APR", UI.fmtPct(wf.grossFeeAnnualPct, { decimals: 0 }), "/yr", "365%/yr while in range × 65% in range") +
      stat("Time in range", "65%", "of hours", "153-day backtest, 20 re-centres") +
      stat("Liquidation", "+" + (liqFromNow * 100).toFixed(1) + "%", "from now", "FART " + UI.fmtPrice(liqPrice) + " vs " + UI.fmtPrice(mk.fartUsd) + " now") +
      stat("Expected tail cost", UI.fmtUsd(tailExpected), "/yr", "Capital risks only. Assumed probabilities, not measured.") +
    "</div>";

  function stat(label, value, unit, sub) {
    return '<div class="stat"><div class="stat-label">' + label + '</div>' +
      '<div class="stat-value">' + value + '<span class="unit">' + unit + "</span></div>" +
      '<div class="stat-sub">' + sub + "</div></div>";
  }

  // --- strategy card + placeholders -------------------------------------------
  var section = document.getElementById("strategy-section");
  section.innerHTML =
    '<article class="card strategy-card">' +
      '<div class="strategy-top">' +
        '<div class="strategy-name">' +
          '<span class="pair-mark" aria-hidden="true">F/S</span>' +
          "<div><h3>FART/SOL hedged LP</h3><div class=\"strategy-meta\">Orca Whirlpool + Hyperliquid FART short</div></div>" +
        "</div>" +
        '<span class="chip chip--warn"><span class="dot"></span>In range</span>' +
      "</div>" +
      '<div class="strategy-metrics">' +
        '<div class="m"><div class="k">Net APR</div><div class="v up">' + (wf.netBasePct * 100).toFixed(1) + "%</div></div>" +
        '<div class="m"><div class="k">Gross fee APR</div><div class="v">' + (wf.grossFeeAnnualPct * 100).toFixed(0) + "%</div></div>" +
        '<div class="m"><div class="k">Liq distance</div><div class="v down">+' + (liqFromNow * 100).toFixed(1) + "%</div></div>" +
      "</div>" +
      '<div id="overview-range"></div>' +
      '<div class="range-status">' +
        '<span class="small muted">Ratio <span class="num">' + UI.fmtRatio(mk.ratio) + "</span> · pool " + UI.fmtUsd(poolNow) + "</span>" +
        '<span class="small num muted">' + (toLow * 100).toFixed(1) + "% to low · +" + (toHigh * 100).toFixed(1) + "% to high</span>" +
      "</div>" +
      '<div class="card-foot" style="margin-top:0;border-top:0;padding-top:0">' +
        '<a class="link-arrow" href="strategy.html">Open detail: waterfall, scenarios, tail risks</a>' +
      "</div>" +
    "</article>" +
    '<div class="stack">' +
      placeholder("Opportunity scanner", "Volume/TVL, fee APR, hedge availability, semi vs full delta-neutral. Phase 2.", "Scanner preview", "scanner.html") +
      placeholder("Funding basis", "Long spot, short perp, collect funding. A different risk shape, same honesty contract. Phase 4.", "Planned", null) +
      placeholder("Stablecoin lending", "Real net yield after borrow cost and protocol risk. Phase 4.", "Planned", null) +
    "</div>";

  Charts.rangeMeter(document.getElementById("overview-range"), {
    current: mk.ratio, low: P.rangeLow, high: P.rangeHigh, entry: P.entryRatio, compact: true
  });

  function placeholder(title, text, chipText, href) {
    return '<article class="placeholder">' +
      '<div class="strategy-top"><h3>' + title + "</h3>" + UI.chip("planned", chipText) + "</div>" +
      "<p>" + text + "</p>" +
      (href ? '<a class="small link-arrow" href="' + href + '">Preview the layout</a>' : '<span class="tiny faint">No data yet</span>') +
    "</article>";
  }

  // --- promises ---------------------------------------------------------------
  document.getElementById("promises").innerHTML =
    '<div class="card">' +
      '<div class="card-head"><div><div class="eyebrow">The contract</div><h2>What the engine will not do</h2></div></div>' +
      '<div class="grid cols-3">' +
        promise("Lead with gross yield", "Every strategy shows the headline and the net. The gap is the story: IL, funding, rebalance, slippage.") +
        promise("Hide the tail", "Hacks, depegs and exchange failure get a dollar impact and an assumed probability. Tail cost is a line, not a footnote.") +
        promise("Launder mock into fact", "Every synthetic number is labelled mock. Phase 1 replaces each one with a sourced value or removes it.") +
      "</div>" +
    "</div>";

  function promise(title, text) {
    return '<div><h3 style="margin-bottom:6px">' + title + "</h3><p class=\"small muted\">" + text + "</p></div>";
  }
})();
