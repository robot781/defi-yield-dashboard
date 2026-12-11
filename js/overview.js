(function () {
  "use strict";

  var P = YDMock.position;
  var mk = YDMock.market;
  var pos = YDModel.makePosition(P);
  var comp = YDModel.composition(pos, mk.ratio, mk.solUsd);
  var poolNow = YDModel.poolValueUsd(pos, mk.ratio, mk.solUsd);
  var liq = YDModel.liquidation(P.shortNotional, P.margin, P.mm);
  var liqPrice = liq.liqPrice(P.entryFartUsd);
  var wf = YDModel.waterfall(P);
  var liqFromNow = liqPrice / mk.fartUsd - 1;
  var toLow = mk.ratio / P.rangeLow - 1;
  var toHigh = P.rangeHigh / mk.ratio - 1;
  var inRange = mk.ratio > P.rangeLow && mk.ratio < P.rangeHigh;
  var nearEdge = inRange && Math.min(toLow, toHigh) < 0.02;

  var tailCapital = YDMock.tailRisks
    .filter(function (r) { return !r.yieldOnly; })
    .reduce(function (s, r) { return s + r.impactUsd * r.probPerYear; }, 0);
  var hedgeable = YDMock.scannerRows.filter(function (r) { return r.hedge !== "None"; }).length;
  var bestScanner = Math.max.apply(null, YDMock.scannerRows
    .filter(function (r) { return r.netApr !== null; })
    .map(function (r) { return r.netApr; }));

  var usd = function (n, o) { return UI.fmtUsd(n, o); };
  var pct = function (n, o) { return UI.fmtPct(n, o); };
  var ratio = UI.fmtRatio;
  var price = UI.fmtPrice;

  UI.init("overview", {
    meta: ["Book 01", "1 modelled + 3 planned", UI.asOf],
    alerts: [
      { text: inRange ? "In range, " + (toLow * 100).toFixed(1) + "% above low" : "Out of range", kind: inRange ? (nearEdge ? "warn" : "good") : "bad" },
      { text: "Margin " + (liq.marginRatio * 100).toFixed(1) + "% below 40% rule", kind: "warn" },
      { text: "Liq +" + (liqFromNow * 100).toFixed(1) + "%", kind: "bad" },
      { text: "Gate wait 22 Nov 2026", kind: "warn" }
    ],
    footer: {
      left: "Static phase 1 prototype. No backend, live data or wallet connection.",
      right: "Book 01 / Mock snapshot"
    }
  });

  // --- book rows --------------------------------------------------------------
  function bookRow(cfg) {
    var tag = cfg.href ? "a" : "div";
    var cls = "book-row" + (cfg.href ? "" : " book-row--empty");
    var open = cfg.href
      ? '<span class="book-open">' + cfg.open + "</span>"
      : '<span class="book-open">' + (cfg.open || "No data") + "</span>";
    return "<" + tag + ' class="' + cls + '"' + (cfg.href ? ' href="' + cfg.href + '"' : "") + ">" +
      '<span class="book-name"><b>' + cfg.name + "</b><small>" + cfg.sub + "</small></span>" +
      '<span class="book-cell" data-label="Venue">' + cfg.venue + "</span>" +
      '<span class="book-cell" data-label="Phase">' + cfg.phase + "</span>" +
      '<span class="book-num" data-label="Net APR">' + cfg.net + "</span>" +
      '<span class="book-num" data-label="Tail cost">' + cfg.tail + "</span>" +
      open +
    "</" + tag + ">";
  }

  var bookRows =
    bookRow({
      name: "FART/SOL hedged LP",
      sub: "First fully modelled strategy",
      venue: "Orca Whirlpool + HL short",
      phase: "Phase 1 mock",
      net: '<span class="green">' + pct(wf.netBasePct, { sign: true }) + "</span>",
      tail: usd(tailCapital) + "/yr",
      href: "strategy.html",
      open: "Open"
    }) +
    bookRow({
      name: "Opportunity scanner",
      sub: "Screen, score, gate",
      venue: "6 mock pools",
      phase: "Phase 2 preview",
      net: '<span class="green">best ' + pct(bestScanner, { sign: true }) + "</span>",
      tail: "n/a",
      href: "scanner.html",
      open: "Preview"
    }) +
    bookRow({
      name: "Funding basis",
      sub: "Long spot, short perp",
      venue: "6 perp venues",
      phase: "Phase 4",
      net: "n/a",
      tail: "n/a",
      open: "Planned"
    }) +
    bookRow({
      name: "Stablecoin lending",
      sub: "Net after borrow cost",
      venue: "Lending markets",
      phase: "Phase 4",
      net: "n/a",
      tail: "n/a",
      open: "Planned"
    });

  // --- page -------------------------------------------------------------------
  var root = document.getElementById("overview-root");
  root.innerHTML =
    '<section class="identity" aria-labelledby="overview-title">' +
      '<div class="identity-main">' +
        '<div class="eyebrow">Book 01 / Portfolio</div>' +
        '<h1 id="overview-title">Strategies after every cost</h1>' +
        '<p class="identity-sub">One modelled strategy. The rest are named, not decorated.</p>' +
      "</div>" +
      '<div class="identity-status">' +
        '<div class="status-line"><span class="status-dot" aria-hidden="true"></span>' +
          "<span>" + (inRange ? 'In range, <span class="amber">' + (toLow * 100).toFixed(1) + "% above low</span>" : "Out of range") + "</span>" +
        "</div>" +
        '<div class="mock-status">Mock snapshot</div>' +
      "</div>" +
    "</section>" +

    '<section class="hero" aria-label="Portfolio return, capital and risk">' +
      '<div class="hero-net">' +
        '<div class="label">Net APR / base case</div>' +
        '<div class="net-figure">' + (wf.netBasePct * 100).toFixed(1) + '<span class="pct">%</span><span class="per">/yr</span></div>' +
        '<div class="net-line"><strong class="green">' + usd(wf.netBase, { sign: true }) + '</strong><span class="muted">net per year on ' + usd(P.capitalUsd) + " capital</span></div>" +
        '<p class="net-desc">After fees, IL/LVR, rebalance, slippage, funding and transfers. Hedge PnL is assumed zero. Gross fee APR is ' + pct(wf.grossFeeAnnualPct, { decimals: 0 }) + ".</p>" +
        '<div class="net-break"><span>Breakeven</span><b>' + pct(wf.breakevenFeePerDay, { decimals: 2 }) + '/day</b><span class="muted">on this fee base</span></div>' +
      "</div>" +
      '<div class="hero-basis">' +
        '<div class="hero-cell">' +
          '<div class="label">Capital basis</div>' +
          '<div class="hero-big">' + usd(P.capitalUsd) + "</div>" +
          '<div class="hero-caption">Total deployed capital</div>' +
          '<div class="alloc-bar" role="img" aria-label="Capital split: pool ' + usd(P.poolUsd) + ", Hyperliquid margin " + usd(P.margin) + ", reserve " + usd(P.reserveUsd) + '. ">' +
            '<span class="alloc-pool" style="width:' + (P.poolUsd / P.capitalUsd * 100).toFixed(1) + '%"></span>' +
            '<span class="alloc-margin" style="width:' + (P.margin / P.capitalUsd * 100).toFixed(1) + '%"></span>' +
            '<span class="alloc-reserve" style="width:' + (P.reserveUsd / P.capitalUsd * 100).toFixed(1) + '%"></span>' +
          "</div>" +
          '<div class="alloc-legend"><span><i class="alloc-swatch alloc-pool"></i>Pool <b>' + usd(P.poolUsd) + "</b></span>" +
            '<span><i class="alloc-swatch alloc-margin"></i>Margin <b>' + usd(P.margin) + "</b></span>" +
            '<span><i class="alloc-swatch alloc-reserve"></i>Reserve <b>' + usd(P.reserveUsd) + "</b></span></div>" +
        "</div>" +
        '<div class="hero-cell">' +
          '<div class="label">Position now</div>' +
          '<div class="hero-big">' + ratio(mk.ratio) + "</div>" +
          '<div class="hero-caption">FART / SOL ratio</div>' +
          '<div class="kv"><span>Pool value</span><b>' + usd(poolNow) + "</b></div>" +
          '<div class="kv"><span>To range low</span><b class="warn">' + (toLow * 100).toFixed(1) + "%</b></div>" +
          '<div class="kv"><span>To range high</span><b>+' + (toHigh * 100).toFixed(1) + "%</b></div>" +
          '<div class="kv"><span>Full detail</span><b><a class="blue" href="strategy.html">Open strategy &rarr;</a></b></div>' +
        "</div>" +
        '<div class="hero-cell">' +
          '<div class="label">Risk / capital tail</div>' +
          '<div class="hero-big">' + usd(tailCapital) + '<span class="unit">/yr</span></div>' +
          '<div class="hero-caption">Expected cost, assumed probabilities</div>' +
          '<div class="kv"><span>Liquidation</span><b class="red">' + price(liqPrice) + "</b></div>" +
          '<div class="kv"><span>From now</span><b class="red">+' + (liqFromNow * 100).toFixed(1) + "%</b></div>" +
          '<div class="kv"><span>Live gate</span><b class="amber">WAIT</b></div>' +
        "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="book-title">' +
      '<div class="sec-head"><span class="sec-index">01</span><h2 id="book-title">Book</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Same contract for every strategy</span></div>' +
      '<div class="panel">' +
        '<div class="book-head"><span>Strategy</span><span>Venue</span><span>Phase</span><span>Net APR</span><span>Tail cost</span><span></span></div>' +
        bookRows +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="position-title">' +
      '<div class="sec-head"><span class="sec-index">02</span><h2 id="position-title">Position now</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta"><a class="blue" href="strategy.html">Full strategy &rarr;</a></span></div>' +
      '<div class="panel">' +
        '<div class="position-grid">' +
          '<div class="range-wrap">' +
            '<div class="range-labels"><span>Range low <b>' + ratio(P.rangeLow) + '</b></span><span>Range high <b>' + ratio(P.rangeHigh) + "</b></span></div>" +
            '<div class="range-track" role="img" aria-label="Current ratio ' + ratio(mk.ratio) + ". Range low " + ratio(P.rangeLow) + ", entry " + ratio(P.entryRatio) + ", range high " + ratio(P.rangeHigh) + ". Current is " + (toLow * 100).toFixed(1) + " percent above the low and " + (toHigh * 100).toFixed(1) + ' percent below the high.">' +
              '<span class="range-zone"></span>' +
              '<span class="marker marker-entry" style="left:' + ((P.entryRatio - P.rangeLow) / (P.rangeHigh - P.rangeLow) * 100).toFixed(2) + '%" aria-hidden="true"></span>' +
              '<span class="marker marker-now" style="left:' + ((mk.ratio - P.rangeLow) / (P.rangeHigh - P.rangeLow) * 100).toFixed(2) + '%" aria-hidden="true"><span class="now-tag">Now</span></span>' +
            "</div>" +
            '<div class="range-foot"><span class="foot-entry">Entry ratio <b>' + ratio(P.entryRatio) + '</b></span><span><b class="warn">' + (toLow * 100).toFixed(1) + '%</b> to lower bound</span><span><b>+' + (toHigh * 100).toFixed(1) + "%</b> to upper bound</span></div>" +
          "</div>" +
          '<div class="position-facts">' +
            '<div class="fact"><span class="label">Value now</span><strong class="fact-value">' + ratio(mk.ratio) + '</strong><span class="fact-sub">FART / SOL ratio</span></div>' +
            '<div class="fact"><span class="label">Pool value</span><strong class="fact-value">' + usd(poolNow) + '</strong><span class="fact-sub">Mock mark</span></div>' +
            '<div class="fact"><span class="label">Composition</span><strong class="fact-value smaller">' + (comp.fartPct * 100).toFixed(0) + " / " + (comp.solPct * 100).toFixed(0) + '</strong><span class="fact-sub">FART / SOL by value</span></div>' +
            '<div class="fact"><span class="label">Hedge cover</span><strong class="fact-value smaller">' + (P.shortNotional / comp.fartUsd * 100).toFixed(0) + '%</strong><span class="fact-sub">short vs FART leg</span></div>' +
          "</div>" +
        "</div>" +
        '<div class="composition">' +
          '<div class="comp-main">' +
            '<div class="label">Pool composition now</div>' +
            '<div class="comp-bar" role="img" aria-label="Pool composition: ' + (comp.fartPct * 100).toFixed(1) + " percent FART, " + (comp.solPct * 100).toFixed(1) + ' percent SOL.">' +
              '<span class="comp-fart" style="width:' + (comp.fartPct * 100).toFixed(2) + '%"></span>' +
              '<span class="comp-sol" style="width:' + (comp.solPct * 100).toFixed(2) + '%"></span>' +
            "</div>" +
            '<div class="comp-legend"><span><i class="swatch swatch-fart"></i>FART <b>' + (comp.fartPct * 100).toFixed(1) + "%</b> / " + usd(comp.fartUsd) + '</span><span><i class="swatch swatch-sol"></i>SOL <b>' + (comp.solPct * 100).toFixed(1) + "%</b> / " + usd(comp.solUsd) + "</span></div>" +
          "</div>" +
          '<div class="entry-comp"><span>At entry: <b>79% FART / 21% SOL</b></span><span>The ratio fell, so the pool converted SOL into FART. The short covers ' + (P.shortNotional / comp.fartUsd * 100).toFixed(0) + "% of the FART leg.</span></div>" +
        "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="contract-title">' +
      '<div class="sec-head"><span class="sec-index">03</span><h2 id="contract-title">The contract</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">What the engine will not do</span></div>' +
      '<div class="panel pad">' +
        '<div class="contract-grid">' +
          '<div><h3>Lead with gross yield</h3><p>Every strategy shows the headline and the net. The gap is the story: IL, funding, rebalance, slippage.</p></div>' +
          '<div><h3>Hide the tail</h3><p>Hacks, depegs and exchange failure get a dollar impact and an assumed probability. Tail cost is a line, not a footnote.</p></div>' +
          '<div><h3>Launder mock into fact</h3><p>Every synthetic number is labelled mock. Phase 1 replaces each one with a sourced value or removes it.</p></div>' +
        "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="phases-title">' +
      '<div class="sec-head"><span class="sec-index">04</span><h2 id="phases-title">Phases</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Layout first, data second</span></div>' +
      '<div class="phase-grid">' +
        '<article class="phase"><div class="phase-top"><div><div class="label">Phase 2</div><h3>Scanner</h3></div><span class="tag tag-warn">Preview</span></div>' +
          '<p>Live volume and TVL, perp availability and funding, then the fee/LVR gate. The mock layout and its filters already work.</p>' +
          '<p><a class="blue" href="scanner.html">Open scanner &rarr;</a></p></article>' +
        '<article class="phase"><div class="phase-top"><div><div class="label">Phase 3</div><h3>Decay research</h3></div><span class="tag tag-planned">Planned</span></div>' +
          '<p>Holder growth, unique traders, volume trend and volatility regime. Warnings attached to every memecoin pool.</p></article>' +
        '<article class="phase"><div class="phase-top"><div><div class="label">Phase 4</div><h3>More strategies</h3></div><span class="tag tag-planned">Planned</span></div>' +
          '<p>Funding basis, stablecoin lending, cross-venue basis. Each one gets the same waterfall, scenario grid and priced tail risks.</p></article>' +
      "</div>" +
    "</section>";
})();
