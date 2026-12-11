(function () {
  "use strict";

  var P = YDMock.position;
  var mk = YDMock.market;
  var pos = YDModel.makePosition(P);
  var comp = YDModel.composition(pos, mk.ratio, mk.solUsd);
  var poolNow = YDModel.poolValueUsd(pos, mk.ratio, mk.solUsd);
  var liq = YDModel.liquidation(P.shortNotional, P.margin, P.mm);
  var liqPrice = liq.liqPrice(P.entryFartUsd);
  var liq40 = YDModel.liquidation(P.shortNotional, 4000, P.mm);
  var liq40Price = liq40.liqPrice(P.entryFartUsd);
  var wf = YDModel.waterfall(P);
  var liqFromNow = liqPrice / mk.fartUsd - 1;
  var liq40FromNow = liq40Price / mk.fartUsd - 1;
  var toLow = mk.ratio / P.rangeLow - 1;
  var toHigh = P.rangeHigh / mk.ratio - 1;
  var inRange = mk.ratio > P.rangeLow && mk.ratio < P.rangeHigh;
  var nearEdge = inRange && Math.min(toLow, toHigh) < 0.02;
  var hedgeRatio = P.shortNotional / comp.fartUsd;
  var netFart = P.shortNotional - comp.fartUsd;
  var shortPnl = -P.shortNotional * (mk.fartUsd / P.entryFartUsd - 1);
  var openMark = (poolNow - P.poolUsd) + shortPnl;
  var topUp = 4000 - P.margin;
  var bufferAfterObserved = YDModel.hedgeBuffer(P.margin / P.shortNotional, P.observedMaxHourMove, P.mm);
  var tailCapital = YDMock.tailRisks.filter(function (r) { return !r.yieldOnly; }).reduce(function (s, r) { return s + r.impactUsd * r.probPerYear; }, 0);
  var tailYield = YDMock.tailRisks.filter(function (r) { return r.yieldOnly; }).reduce(function (s, r) { return s + r.impactUsd * r.probPerYear; }, 0);

  var usd = function (n, o) { return UI.fmtUsd(n, o); };
  var pct = function (n, o) { return UI.fmtPct(n, o); };
  var ratio = UI.fmtRatio;
  var price = UI.fmtPrice;
  var pctMove = function (m) { return m === 0 ? "0%" : (m > 0 ? "+" : "-") + Math.abs(m * 100).toFixed(0) + "%"; };
  var barW = function (v, max) { return Math.max(0.4, Math.abs(v) / max * 50).toFixed(2) + "%"; };

  // --- tape -------------------------------------------------------------------
  UI.init("strategy", {
    meta: ["Book 01", "Strategy 014", UI.asOf],
    alerts: [
      { text: inRange ? "In range, " + (toLow * 100).toFixed(1) + "% above low" : "Out of range", kind: inRange ? (nearEdge ? "warn" : "good") : "bad" },
      { text: "Margin " + (liq.marginRatio * 100).toFixed(1) + "% below 40% rule", kind: "warn" },
      { text: "Liq +" + (liqFromNow * 100).toFixed(1) + "%", kind: "bad" },
      { text: "Gate wait 22 Nov 2026", kind: "warn" }
    ],
    footer: {
      left: "Static phase 1 prototype. No backend, live data or wallet connection.",
      right: "Strategy 014 / FART-SOL / Mock snapshot"
    }
  });

  // --- waterfall rows ---------------------------------------------------------
  var wfNames = { fees: "Pool fees", il: "IL / LVR", rebalance: "Rebalance", slippage: "Slippage", funding: "Funding", other: "Transfers / gas" };
  var wfMax = Math.max.apply(null, wf.steps.map(function (s) { return Math.abs(s.value); }));
  var wfRows = wf.steps.map(function (s) {
    var positive = s.value >= 0;
    return '<div class="wf-row">' +
      '<span class="wf-label">' + (wfNames[s.key] || s.label) + "</span>" +
      '<span class="wf-track"><i class="wf-bar ' + (positive ? "pos" : "neg") + '" style="width:' + barW(s.value, wfMax) + '"></i></span>' +
      '<span class="wf-amount ' + (positive ? "pos" : "neg") + '">' + usd(s.value, { sign: true }) + "</span>" +
    "</div>";
  }).join("");

  // --- fee sensitivity --------------------------------------------------------
  var baseCfg = {
    poolUsd: P.poolUsd, capitalUsd: P.capitalUsd, inRangePct: P.inRangePct,
    ilPerDay: P.ilPerDay, rebalancePerYearPct: P.rebalancePerYearPct,
    slippagePerYearPct: P.slippagePerYearPct, shortNotional: P.shortNotional,
    fundingApr: P.fundingApr, otherUsd: P.otherUsd
  };
  var feeRows = [0.005, 0.007, 0.01, 0.015].map(function (f) {
    return { fee: f, pct: YDModel.netAtFee(baseCfg, f) };
  });
  var feeMax = Math.max.apply(null, feeRows.map(function (r) { return Math.abs(r.pct); }));
  var feeHtml = feeRows.map(function (r) {
    var positive = r.pct >= 0;
    return '<div class="sens-row' + (r.fee === P.feePerDay ? " current" : "") + '">' +
      '<span class="sens-fee">' + (r.fee * 100).toFixed(1) + "%/day</span>" +
      '<span class="sens-track"><i class="sens-fill ' + (positive ? "pos" : "neg") + '" style="width:' + barW(r.pct, feeMax) + '"></i></span>' +
      '<span class="sens-value ' + (positive ? "pos" : "neg") + '">' + pct(r.pct, { sign: true }) + "</span>" +
    "</div>";
  }).join("");

  // --- scenario ---------------------------------------------------------------
  var cells = [];
  YDMock.scenarios.fartMoves.forEach(function (fm) {
    YDMock.scenarios.solMoves.forEach(function (sm) {
      var s = YDModel.scenario(pos, {
        baseFartUsd: mk.fartUsd, baseSolUsd: mk.solUsd, entryFartUsd: P.entryFartUsd,
        fartMove: fm, solMove: sm, shortNotional: P.shortNotional, margin: P.margin, mm: P.mm
      });
      cells.push({ fm: fm, sm: sm, s: s });
    });
  });
  var worst = cells.reduce(function (a, b) { return b.s.pnl < a.s.pnl ? b : a; }, cells[0]);

  function scenClass(c) {
    if (c.s.liquidated) return "scen-liq" + (c === worst ? " scen-worst" : "");
    if (c.s.pnl >= 0) return "scen-pos";
    var p = Math.abs(c.s.pct);
    if (p < 0.005) return "scen-loss-soft";
    if (p >= 0.2) return "scen-loss-strong";
    return "scen-loss";
  }

  var scenRows = YDMock.scenarios.fartMoves.map(function (fm) {
    var tds = cells.filter(function (c) { return c.fm === fm; }).map(function (c) {
      var s = c.s;
      var showPct = s.pnl >= 0 || Math.abs(s.pct) >= 0.01;
      var pctText = Math.abs(s.pct) < 0.005 ? "0%" : pct(s.pct, { decimals: 0 });
      return '<td class="' + scenClass(c) + '">' +
        (s.liquidated ? '<span class="liq-badge">LIQ</span>' : "") +
        '<span class="scen-value' + (s.pnl > 0 ? " green" : "") + '">' + usd(s.pnl, { sign: true }) + "</span>" +
        (showPct ? '<span class="scen-pct">' + pctText + "</span>" : "") +
      "</td>";
    }).join("");
    return '<tr><th scope="row">FART ' + pctMove(fm) + "</th>" + tds + "</tr>";
  }).join("");

  // --- risks ------------------------------------------------------------------
  var riskNames = {
    "orca-exploit": "Orca exploit",
    "hl-failure": "Hyperliquid failure",
    "usdc-depeg": "USDC 10% depeg",
    "sol-halt": "Solana halt (20% hit)",
    "fee-collapse": "FART volume collapse",
    "liquidation": "Liquidation"
  };
  var riskRows = YDMock.tailRisks.map(function (r) {
    return "<tr>" +
      '<td class="risk-event-cell"><div class="risk-name">' + (riskNames[r.id] || r.event) + '</div><div class="risk-note">' + r.note + "</div></td>" +
      '<td class="type-cell" data-label="Type">' + UI.tag(r.yieldOnly ? "Yield" : "Capital", r.yieldOnly ? "yield" : "capital") + "</td>" +
      '<td class="num impact-cell" data-label="Impact">' + usd(r.impactUsd) + "</td>" +
      '<td class="num prob prob-cell" data-label="Assumed /yr">' + (r.probPerYear * 100).toFixed(1) + "%</td>" +
      '<td class="num expected ' + (r.yieldOnly ? "yield-only " : "") + 'expected-cell" data-label="Expected /yr"><span class="num-value">' + usd(r.impactUsd * r.probPerYear) + "</span></td>" +
    "</tr>";
  }).join("");

  // --- re-centres -------------------------------------------------------------
  var recentreRows = YDMock.recentres.map(function (r) {
    var below = /below/i.test(r.reason);
    return "<tr>" +
      '<td class="date date-cell">' + r.date + "</td>" +
      '<td class="num ratio" data-label="Ratio">' + ratio(r.ratio) + "</td>" +
      '<td class="trigger ' + (below ? "below" : "above") + '" data-label="Trigger">' + r.reason + "</td>" +
      '<td class="num cost cost-cell" data-label="Cost">' + usd(r.costUsd, { decimals: 1 }) + "</td>" +
    "</tr>";
  }).join("");

  // --- page -------------------------------------------------------------------
  var root = document.getElementById("strategy-root");
  root.innerHTML =
    '<section class="identity" aria-labelledby="strategy-title">' +
      '<div class="identity-main">' +
        '<div class="eyebrow">Hedged LP / Orca Whirlpool + Hyperliquid</div>' +
        '<h1 id="strategy-title">FART/SOL hedged LP</h1>' +
        '<p class="identity-sub">Orca Whirlpool + Hyperliquid FART short</p>' +
      "</div>" +
      '<div class="identity-status">' +
        '<div class="status-line"><span class="status-dot" aria-hidden="true"></span>' +
          "<span>" + (inRange ? 'In range, <span class="amber">' + (toLow * 100).toFixed(1) + "% above low</span>" : "Out of range") + "</span>" +
        "</div>" +
        '<div class="mock-status">Mock snapshot</div>' +
      "</div>" +
    "</section>" +

    '<section class="hero" aria-label="Headline return and capital basis">' +
      '<div class="hero-net">' +
        '<div class="label">Net APR / base case</div>' +
        '<div class="net-figure">' + (wf.netBasePct * 100).toFixed(1) + '<span class="pct">%</span><span class="per">/yr</span></div>' +
        '<div class="net-line"><strong class="green">' + usd(wf.netBase, { sign: true }) + '</strong><span class="muted">net per year on ' + usd(P.capitalUsd) + " capital</span></div>" +
        '<p class="net-desc">After fees, IL/LVR, rebalance, slippage, funding and transfers. Hedge PnL is assumed zero.</p>' +
        '<div class="net-break"><span>Breakeven</span><b>' + pct(wf.breakevenFeePerDay, { decimals: 2 }) + "/day</b><span class=\"muted\">on this fee base</span></div>" +
      "</div>" +
      '<div class="hero-basis">' +
        '<div class="hero-cell">' +
          '<div class="label">Capital basis</div>' +
          '<div class="hero-big">' + usd(P.capitalUsd) + "</div>" +
          '<div class="hero-caption">Total deployed capital</div>' +
          '<div class="kv"><span>Orca pool</span><b>' + usd(P.poolUsd) + "</b></div>" +
          '<div class="kv"><span>HL margin</span><b>' + usd(P.margin) + "</b></div>" +
          '<div class="kv"><span>Reserve</span><b>' + usd(P.reserveUsd) + "</b></div>" +
        "</div>" +
        '<div class="hero-cell">' +
          '<div class="label">Gross fee APR</div>' +
          '<div class="hero-big">' + (wf.grossFeeAnnualPct * 100).toFixed(0) + '<span class="unit">%/yr</span></div>' +
          '<div class="hero-caption">before IL</div>' +
          '<div class="kv"><span>While in range</span><b>' + (wf.grossFeePct * 100).toFixed(0) + "%/yr</b></div>" +
          '<div class="kv"><span>Time in range</span><b>' + (P.inRangePct * 100).toFixed(0) + "% of the time</b></div>" +
        "</div>" +
        '<div class="hero-cell">' +
          '<div class="label">Hedge PnL</div>' +
          '<div class="hero-big">0<span class="unit">&nbsp;assumed</span></div>' +
          '<div class="hero-caption">Including last 6 months realised hedge direction</div>' +
          '<div class="hedge-memo"><span class="memo-val">' + (wf.netRealisedPct * 100).toFixed(1) + '%</span><span class="memo-note">not repeatable</span></div>' +
          '<div class="kv"><span>Treatment</span><b>memo only</b></div>' +
        "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="position-title">' +
      '<div class="sec-head"><span class="sec-index">01</span><h2 id="position-title">Position now</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Ratio / pool value / composition</span></div>' +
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
            '<div class="fact"><span class="label">Entry ratio</span><strong class="fact-value smaller">' + ratio(P.entryRatio) + '</strong><span class="fact-sub">at deployment</span></div>' +
            '<div class="fact"><span class="label">Open mark</span><strong class="fact-value ' + (openMark >= 0 ? "green" : "red") + '">' + usd(openMark, { sign: true }) + '</strong><span class="fact-sub">before fees / funding</span></div>' +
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
          '<div class="entry-comp"><span>At entry: <b>79% FART / 21% SOL</b></span><span>The ratio fell, so the pool converted SOL into FART. The short now covers ' + (hedgeRatio * 100).toFixed(0) + "% of the FART leg.</span></div>" +
        "</div>" +
      "</div>" +
    "</section>" +

    '<div class="duo">' +
      '<section class="section" aria-labelledby="hedge-title">' +
        '<div class="sec-head"><span class="sec-index">02</span><h2 id="hedge-title">Hedge</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Short / margin / liquidation</span></div>' +
        '<div class="panel pad">' +
          '<div class="liq-top">' +
            '<div><div class="label">Liquidation price</div><div class="liq-price red">' + price(liqPrice) + "</div></div>" +
            '<div class="liq-distance"><span><b>+' + (liqFromNow * 100).toFixed(1) + "%</b> from today's " + price(mk.fartUsd) + '</span><span><b>+' + (liq.liqMove * 100).toFixed(1) + "%</b> from entry</span></div>" +
          "</div>" +
          '<div class="liq-rail" role="img" aria-label="Today\'s FART price ' + price(mk.fartUsd) + ". Liquidation at " + price(liqPrice) + ", " + (liqFromNow * 100).toFixed(1) + ' percent higher.">' +
            '<span class="rail-label rail-label-now">NOW ' + price(mk.fartUsd) + '</span>' +
            '<span class="rail-label rail-label-liq">LIQ ' + price(liqPrice) + "</span>" +
            '<span class="rail-now" aria-hidden="true"></span><span class="rail-liq" aria-hidden="true"></span>' +
          "</div>" +
          '<div class="rail-caption"><span>Today\'s price</span><span class="liq-caption">Short liquidation</span></div>' +
          '<div class="alert-box">Buffer after the observed <strong>+' + (P.observedMaxHourMove * 100).toFixed(1) + '% one-hour FART move</strong> <span class="nowrap">(2025-11-26)</span> is <b>' + (bufferAfterObserved * 100).toFixed(1) + '% of notional</b>; at 25% margin it would liquidate.</div>' +
          '<div class="hedge-facts">' +
            '<div class="hedge-fact"><span class="label">Short</span><b>' + usd(P.shortNotional) + "</b></div>" +
            '<div class="hedge-fact"><span class="label">Margin</span><b>' + usd(P.margin) + "</b><small>" + (liq.marginRatio * 100).toFixed(1) + "%</small></div>" +
            '<div class="hedge-fact"><span class="label">Maintenance</span><b>' + (P.mm * 100).toFixed(0) + '%</b><small>of notional</small></div>' +
            '<div class="hedge-fact"><span class="label">Hedge ratio</span><b>' + (hedgeRatio * 100).toFixed(0) + '%</b><small>of FART leg</small></div>' +
            '<div class="hedge-fact"><span class="label">Net short FART</span><b>' + usd(netFart) + "</b></div>" +
            '<div class="hedge-fact"><span class="label">Long SOL</span><b>' + usd(comp.solUsd) + "</b></div>" +
          "</div>" +
          '<div class="margin-block">' +
            '<div class="label">Margin / notional</div>' +
            '<div class="margin-track" aria-hidden="true"><span class="margin-fill" style="width:' + (liq.marginRatio / 0.4 * 100).toFixed(2) + '%"></span><span class="margin-mark maintenance" style="left:' + (P.mm / 0.4 * 100).toFixed(2) + '%"></span><span class="margin-mark target"></span></div>' +
            '<div class="margin-legend"><span class="maintenance-key">Maint ' + (P.mm * 100).toFixed(0) + '%</span><span>Now ' + (liq.marginRatio * 100).toFixed(1) + '%</span><span class="target-key">Target 40%</span></div>' +
          "</div>" +
          '<div class="topup"><span>Top up <strong>' + usd(topUp) + '</strong> to reach 40% margin; liquidation moves to <strong>' + price(liq40Price) + "</strong> (<b>+" + (liq40FromNow * 100).toFixed(1) + "%</b> from today).</span></div>" +
        "</div>" +
      "</section>" +

      '<section class="section" aria-labelledby="return-title">' +
        '<div class="sec-head"><span class="sec-index">03</span><h2 id="return-title">Annual return</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">USD / ' + usd(P.capitalUsd) + ' capital</span></div>' +
        '<div class="panel pad">' +
          '<div class="wf">' +
            '<div class="wf-head"><span>Line item</span><span>Scale</span><span>Annual USD</span></div>' +
            wfRows +
            '<div class="wf-net"><span class="wf-label">Net base</span><span class="wf-track"><i class="wf-bar net" style="width:' + barW(wf.netBase, wfMax) + '"></i></span><span class="wf-amount net">' + usd(wf.netBase, { sign: true }) + '<span class="wf-pct">' + (wf.netBasePct * 100).toFixed(1) + "% / yr</span></span></div>" +
          "</div>" +
          '<div class="wf-memo"><span>Memo: realised hedge <b>' + usd(P.hedgePnlMemo, { sign: true }) + '</b> <span class="memo-arrow">-&gt; ' + (wf.netRealisedPct * 100).toFixed(1) + '%</span></span><span class="memo-warn">Direction, not repeatable</span></div>' +
          '<div class="panel-note">Fees and IL accrue only while in range. Hedge PnL is excluded from the base case. Breakeven is <b>' + pct(wf.breakevenFeePerDay, { decimals: 2 }) + "/day</b>.</div>" +
        "</div>" +
      "</section>" +
    "</div>" +

    '<section class="section" aria-labelledby="fees-title">' +
      '<div class="sec-head"><span class="sec-index">04</span><h2 id="fees-title">Fee regime</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Breakeven / sensitivity / live gate</span></div>' +
      '<div class="panel fee-grid">' +
        '<div class="fee-col"><div class="label">Breakeven</div><div class="breakeven-value">' + (wf.breakevenFeePerDay * 100).toFixed(2) + '<small>%/day</small></div><p>Below this daily fee rate, the LP loses money before the hedge is marked.</p></div>' +
        '<div class="fee-col"><div class="label">Fee sensitivity / net APR</div><div class="sens-list">' + feeHtml + "</div></div>" +
        '<div class="fee-col"><div class="label">Live check / 22 Nov 2026</div>' +
          '<div class="live-values"><div><span>Fees</span><b>0.34%/day</b></div><div><span>LVR</span><b>0.41%/day</b></div><div><span>2x LVR gate</span><b>0.82%/day</b></div></div>' +
          '<div class="gate-meter" role="img" aria-label="Fees of 0.34 percent per day are 41.5 percent of the 0.82 percent per day gate."><span class="gate-meter-fill"></span><span class="gate-meter-target"></span></div>' +
          '<div class="gate-scale"><span>0</span><span>Gate 0.82%/day</span></div>' +
          '<div class="gate-row"><span>Gate: fees &gt;= 2x LVR</span><b>Not met</b></div>' +
          '<div class="verdict">WAIT</div>' +
          '<p class="live-foot">Fees reached 41.5% of the gate. Live fees were 0.34%/day against 0.41%/day of LVR. The gate did its job and kept the position out.</p>' +
        "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="scenario-title">' +
      '<div class="sec-head"><span class="sec-index">05</span><h2 id="scenario-title">Scenario grid</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Instant / before fees + funding</span></div>' +
      '<div class="panel pad">' +
        '<div class="scenario-layout">' +
          '<div class="scenario-main">' +
            '<table class="scenario-table" aria-label="Instant PnL in USD and percent of deployed capital for FART and SOL price shocks. Rows are FART moves. Columns are SOL moves.">' +
              '<colgroup><col class="scen-col-label"><col><col><col></colgroup>' +
              '<thead><tr><th scope="col">FART / SOL</th><th scope="col">SOL -20%</th><th scope="col">SOL 0%</th><th scope="col">SOL +20%</th></tr></thead>' +
              "<tbody>" + scenRows + "</tbody>" +
            "</table>" +
          "</div>" +
          '<aside class="scenario-side" aria-label="Scenario reading">' +
            '<div><div class="label">Read</div><p class="scenario-read"><b>Downside is flat because the short pays.</b> A FART spike with SOL falling is the worst cell. Liquidation caps the loss near the <b>' + usd(P.margin) + "</b> margin.</p></div>" +
            '<div class="scenario-worst"><span class="worst-key" aria-hidden="true"></span><b>Worst cell:</b> FART ' + pctMove(worst.fm) + ", SOL " + pctMove(worst.sm) + " / " + usd(worst.s.pnl, { sign: true }) + " (" + (Math.abs(worst.s.pct) < 0.005 ? "0%" : pct(worst.s.pct, { decimals: 0 })) + ").</div>" +
            '<div class="legend" aria-label="Scenario legend"><span><i class="neg"></i>Loss</span><span><i class="pos"></i>Gain</span><span><i class="liq"></i>LIQ</span><span><i class="worst"></i>Worst</span></div>' +
            '<div class="scenario-note">Instant shock, before fees and funding. FART +100% repeats the +50% row because the loss is capped at margin.</div>' +
          "</aside>" +
        "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="risks-title">' +
      '<div class="sec-head"><span class="sec-index">06</span><h2 id="risks-title">Tail risks</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Impact / assumption / expected cost</span></div>' +
      '<div class="panel">' +
        '<div class="risk-summary">' +
          '<div class="risk-summary-cell"><span class="label">Expected capital cost</span><span class="risk-summary-value red">' + usd(tailCapital) + '<small>/yr</small></span><span class="risk-summary-sub">' + ((tailCapital / P.capitalUsd) * 100).toFixed(1) + " % of " + usd(P.capitalUsd) + ' capital</span></div>' +
          '<div class="risk-summary-cell"><span class="label">Expected yield-only cost</span><span class="risk-summary-value amber">' + usd(tailYield) + '<small>/yr</small></span><span class="risk-summary-sub">FART volume collapse, no principal loss</span></div>' +
          '<div class="risk-summary-cell"><span class="label">Basis</span><span class="risk-summary-note">Probabilities are assumptions</span><span class="risk-summary-sub">Not measured base rates. Treat the expected cost as a scenario input.</span></div>' +
        "</div>" +
        '<table class="risk-table" aria-label="Tail risks with dollar impact, assumed annual probability and expected annual cost.">' +
          '<colgroup><col style="width:43%"><col style="width:13%"><col style="width:15%"><col style="width:14%"><col style="width:15%"></colgroup>' +
          '<thead><tr><th scope="col">Event</th><th scope="col">Type</th><th scope="col" class="num">Impact</th><th scope="col" class="num">Assumed /yr</th><th scope="col" class="num">Expected /yr</th></tr></thead>' +
          "<tbody>" + riskRows + "</tbody>" +
        "</table>" +
        '<div class="risk-foot">Expected cost is impact x assumed probability. The single-event impact is the number that matters when it happens. <b>Probabilities are assumptions.</b></div>' +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="recentres-title">' +
      '<div class="sec-head"><span class="sec-index">07</span><h2 id="recentres-title">Re-centre log</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Last 5 of ' + P.recentres + " / cost per event</span></div>" +
      '<div class="panel recentre-grid">' +
        '<div class="recentre-table-wrap"><table class="recentre-table" aria-label="Recent range re-centres with date, ratio, trigger and cost.">' +
          '<colgroup><col style="width:27%"><col style="width:24%"><col style="width:31%"><col style="width:18%"></colgroup>' +
          '<thead><tr><th scope="col">Date</th><th scope="col" class="num">Ratio</th><th scope="col">Trigger</th><th scope="col" class="num">Cost</th></tr></thead>' +
          "<tbody>" + recentreRows + "</tbody>" +
        "</table></div>" +
        '<div class="recentre-note"><div class="label">Range study</div><div class="stat-pair"><b>' + P.recentres + '</b><span>re-centres in<br>' + P.backtestDays + ' days</span></div><div class="range-equivalence">The <b>-2%/+8%</b> range has the same geometric width as <b>+/-5%</b> (<span class="amber">41.7x concentration</span>).</div><div class="concentration"><b>Same width.</b><br>Placement and re-centre timing do the work.</div></div>' +
      "</div>" +
    "</section>";
})();
