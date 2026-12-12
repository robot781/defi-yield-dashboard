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
  var recentreLog = (state.recentres || []).slice().reverse().slice(0, 6);

  var usd = function (n, o) { return UI.fmtUsd(n, o); };
  var pct = function (n, o) { return UI.fmtPct(n, o); };
  var ratio = UI.fmtRatio;
  var price = UI.fmtPrice;
  function esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function field(path) { return data.fields[path]; }
  function badge(path, opts) { return UI.provBadge(field(path), opts || { source: true }); }
  function value(path, kind) {
    var f = field(path);
    return f ? data.formatValue(kind || f.kind, f.value) : "n/a";
  }

  var inRange = s.inRange;
  var nearEdge = inRange && Math.min(s.toLowPct, s.toHighPct) < 0.02;
  function edgeText() {
    if (s.toLowPct < 0) return (-s.toLowPct * 100).toFixed(1) + "% below low";
    if (s.toHighPct < 0) return (-s.toHighPct * 100).toFixed(1) + "% above high";
    return (s.toLowPct * 100).toFixed(1) + "% above low";
  }
  var rangeText = (inRange ? "In range, " : "Out of range, ") + edgeText();
  var started = (state.openedAt || state.asOf || "").slice(0, 10);

  var markStatus = state.marks.status || "mock";
  var priceBadge = markStatus === "live" ? "LIVE PRICE"
    : markStatus === "stale" ? "STALE PRICE"
    : markStatus === "mixed" ? "MIXED PRICE" : "MOCK PRICE";
  var priceBadgeClass = markStatus === "live" ? "paper-badge--live"
    : markStatus === "stale" ? "paper-badge--stale"
    : markStatus === "mixed" ? "paper-badge--mixed" : "paper-badge--price";
  var statusKind = data.hasLiveSnapshot ? (data.status.mode === "live-stale" ? "stale" : "live") : "mock";
  function marksLabel() {
    if (!data.hasLiveSnapshot) return "PAPER / MOCK PRICE";
    if (markStatus === "stale" || data.status.mode === "live-stale") return "PAPER / STALE MARKS";
    if (markStatus === "mixed") return "PAPER / MIXED MARKS";
    return "PAPER / LIVE MARKS";
  }
  function marksMeta() {
    if (!data.hasLiveSnapshot) return "Mock marks";
    if (markStatus === "stale" || data.status.mode === "live-stale") return "Stale marks";
    if (markStatus === "mixed") return "Mixed marks";
    return "Live marks";
  }
  var snapshotLine = data.hasLiveSnapshot
    ? "Snapshot " + (field("market.asOf") ? data.formatValue("timestamp", field("market.asOf").value) : "n/a") + " / " +
      data.counts.live + " live, " + data.counts.stale + " stale, " + data.counts.mock + " mock"
    : "No live snapshot loaded. Market values below are mock.";

  UI.init("overview", {
    data: data,
    meta: ["Paper book", marksMeta()],
    footer: {
      right: "One strategy / local paper state"
    }
  });

  var nowLeft = Math.max(0, Math.min(100, (state.marks.ratio - s.config.rangeLow) / (s.config.rangeHigh - s.config.rangeLow) * 100));
  var entryLeft = Math.max(0, Math.min(100, (s.config.entryRatio - s.config.rangeLow) / (s.config.rangeHigh - s.config.rangeLow) * 100));
  var lowPrice = s.config.rangeLow * state.marks.solUsd;
  var highPrice = s.config.rangeHigh * state.marks.solUsd;

  var root = document.getElementById("overview-root");
  root.innerHTML =
    '<section class="identity" aria-labelledby="overview-title">' +
      '<div class="identity-main">' +
        '<div class="eyebrow">Paper book / yield manager</div>' +
        '<h1 id="overview-title">Yield manager</h1>' +
        '<p class="identity-sub">One hedged LP position, marked to a sourced public snapshot. The table is built for more.</p>' +
      "</div>" +
      '<div class="identity-status">' +
        '<div class="status-line ' + statusKind + '"><span class="status-dot" aria-hidden="true"></span><span>' + rangeText + "</span></div>" +
        '<div class="mock-status">' + marksLabel() + "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="market-title">' +
      '<div class="sec-head"><span class="sec-index">00</span><h2 id="market-title">Market inputs</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">' + esc(snapshotLine) + '</span></div>' +
      '<div class="panel">' +
        '<div class="live-strip">' +
          '<div class="live-strip-grid">' +
            '<div class="live-stat"><span class="label">Pool / venue</span><b class="live-stat-value">' + esc(value("market.poolName", "text")) + '</b><span class="muted">' + esc(value("market.poolDex", "text")) + "</span>" + badge("market.poolDex") + "</div>" +
            '<div class="live-stat"><span class="label">Pool FART</span><b class="live-stat-value">' + price(state.marks.poolFartUsd, 5) + "</b>" + badge("market.fartUsd") + "</div>" +
            '<div class="live-stat"><span class="label">Pool SOL</span><b class="live-stat-value">' + price(state.marks.poolSolUsd, 2) + "</b>" + badge("market.solUsd") + "</div>" +
            '<div class="live-stat"><span class="label">FART/SOL ratio</span><b class="live-stat-value">' + ratio(state.marks.ratio) + "</b>" + badge("market.ratio") + "</div>" +
            '<div class="live-stat"><span class="label">Pool TVL</span><b class="live-stat-value">' + value("market.poolTvlUsd", "usd") + "</b>" + badge("market.poolTvlUsd") + "</div>" +
            '<div class="live-stat"><span class="label">24h volume</span><b class="live-stat-value">' + value("market.poolVolume24hUsd", "usd") + "</b>" + badge("market.poolVolume24hUsd") + "</div>" +
            '<div class="live-stat"><span class="label">Pool fee yield</span><b class="live-stat-value">' + value("market.poolFeePerDay", "feeDay") + "</b><span class=\"muted\">Pool-wide, not our share</span>" + badge("market.poolFeePerDay") + "</div>" +
            '<div class="live-stat"><span class="label">HL FART mark</span><b class="live-stat-value">' + price(state.marks.hlFartUsd, 5) + "</b>" + badge("market.hlFartUsd") + "</div>" +
            '<div class="live-stat"><span class="label">Funding APR 7d</span><b class="live-stat-value">' + value("market.fundingApr7d", "pct") + "</b>" + badge("market.fundingApr7d") + "</div>" +
            '<div class="live-stat"><span class="label">Ratio vol 30d</span><b class="live-stat-value">' + value("market.ratioVolAnnual", "pct") + "</b>" + badge("market.ratioVolAnnual") + "</div>" +
          "</div>" +
          (data.hasLiveSnapshot
            ? '<p class="live-strip-note">' + esc(snapshotLine) + '. <a class="blue" href="data.html">Open the field ledger</a> for every source, timestamp and note.</p>'
            : '<p class="live-strip-note">Run <code>node services/market-data/snapshot.js</code> with network access, then reload. Until then every market figure is a labelled mock. <a class="blue" href="data.html">Data status</a></p>') +
        "</div>" +
      "</div>" +
    "</section>" +

    '<section class="hero" aria-label="Paper book return, equity and risk">' +
      '<div class="hero-net">' +
        '<div class="label">Projected net APR / paper config</div>' +
        '<div class="net-figure">' + (proj.netPct * 100).toFixed(1) + '<span class="pct">%</span><span class="per">/yr</span></div>' +
        '<div class="net-line"><strong class="' + (proj.netUsd >= 0 ? "green" : "red") + '">' + usd(proj.netUsd, { sign: true }) + '</strong><span class="muted">net per year on ' + usd(s.config.capitalUsd) + " paper capital</span></div>" +
        '<p class="net-desc">After fees, IL/LVR, re-centres, hedge rebalances, slippage, funding and other costs. Funding follows the live 7d mean when a snapshot exists. Fee and IL remain study calibrations. ' + badge("view.netApr", { text: "MIXED" }) + "</p>" +
        '<div class="net-break"><span>Fee breakeven</span><b>' + pct(proj.breakevenFeePerDay, { decimals: 2 }) + '/day</b><span class="muted">before funding</span></div>' +
      "</div>" +
      '<div class="hero-basis">' +
        '<div class="hero-cell">' +
          '<div class="label">Paper equity</div>' +
          '<div class="hero-big">' + usd(s.equityUsd) + "</div>" +
          '<div class="hero-caption">Started ' + usd(s.config.capitalUsd) + " on " + started + "</div>" +
          '<div class="kv"><span>Net PnL</span><b class="' + (s.netPnlUsd >= 0 ? "green" : "red") + '">' + usd(s.netPnlUsd, { sign: true }) + " (" + pct(s.netPct, { sign: true }) + ')</b></div>' +
          '<div class="kv"><span>Unrealised</span><b>' + usd(s.unrealisedPnlUsd, { sign: true }) + "</b></div>" +
          '<div class="kv"><span>Accrued</span><b>' + usd(s.feesEarnedUsd + s.fundingReceivedUsd - s.recentreCostUsd, { sign: true }) + "</b></div>" +
        "</div>" +
        '<div class="hero-cell">' +
          '<div class="label">Liquidation distance</div>' +
          '<div class="hero-big ' + (s.short.liqDistanceFromNow < 0.4 ? "red" : "") + '">+' + (s.short.liqDistanceFromNow * 100).toFixed(1) + '<span class="unit">%</span></div>' +
          '<div class="hero-caption">FART at ' + price(s.short.liqPrice) + " liquidates the short " + badge("view.liqDistance") + "</div>" +
          '<div class="kv"><span>Margin</span><b>' + (s.short.marginRatio * 100).toFixed(1) + "%</b></div>" +
          '<div class="kv"><span>Observed +22.5% hour</span><b class="' + (s.short.survivesObservedMove ? "amber" : "red") + '">' + (s.short.survivesObservedMove ? "survives" : "liquidates") + "</b></div>" +
          '<div class="kv"><span>Buffer after it</span><b>' + pct(s.short.bufferAfterObservedMove) + " of notional</b></div>" +
        "</div>" +
        '<div class="hero-cell">' +
          '<div class="label">Range and hedge</div>' +
          '<div class="hero-big">' + (s.hedgeRatio * 100).toFixed(0) + '<span class="unit">% cover now</span></div>' +
          '<div class="hero-caption">Short notional vs the current FART leg; cover at entry ' + (s.entryHedgeRatio * 100).toFixed(0) + "%</div>" +
          '<div class="kv"><span>Cover at entry</span><b>' + (s.entryHedgeRatio * 100).toFixed(0) + "%</b></div>" +
          '<div class="kv"><span>To range low</span><b class="warn">' + (s.toLowPct * 100).toFixed(1) + "%</b></div>" +
          '<div class="kv"><span>To range high</span><b>+' + (s.toHighPct * 100).toFixed(1) + "%</b></div>" +
          '<div class="kv"><span>Residual short (USD)</span><b>' + usd(s.netFartUsd) + "</b></div>" +
        "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="strategies-title">' +
      '<div class="sec-head"><span class="sec-index">01</span><h2 id="strategies-title">Strategies</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Paper equity / net after costs / liquidation</span></div>' +
      '<div class="panel">' +
        '<div class="term-table-wrap">' +
          '<table class="term-table strategy-table" aria-label="Paper strategies with equity, net PnL, projected net APR, liquidation distance, range status and hedge cover.">' +
            '<caption class="visually-hidden">One paper strategy. Market marks are live or mock per the data status; strategy terms are inputs.</caption>' +
            '<colgroup><col style="width:24%"><col style="width:11%"><col style="width:10%"><col style="width:10%"><col style="width:10%"><col style="width:11%"><col style="width:11%"><col style="width:8%"><col style="width:5%"></colgroup>' +
            '<thead><tr><th scope="col">Strategy</th><th scope="col">Structure</th><th scope="col" class="num">Paper equity</th><th scope="col" class="num">Net PnL</th><th scope="col" class="num">Net APR</th><th scope="col" class="num">Liq distance</th><th scope="col">Range</th><th scope="col" class="num">Hedge</th><th scope="col"></th></tr></thead>' +
            "<tbody>" +
              "<tr>" +
                '<td class="pool-cell"><div class="pool-name">' + state.strategy.name + '</div><div class="pool-meta">' + state.strategy.venue + '</div><div class="pool-note">Paper since ' + started + (activeOverride ? " / local override" : "") + "</div></td>" +
                '<td data-label="Structure" aria-label="Structure: semi-neutral">Semi-neutral</td>' +
                '<td class="num" data-label="Paper equity" aria-label="Paper equity: ' + usd(s.equityUsd) + '">' + usd(s.equityUsd) + "</td>" +
                '<td class="num" data-label="Net PnL" aria-label="Net PnL: ' + usd(s.netPnlUsd, { sign: true }) + ", " + pct(s.netPct, { sign: true }) + '"><span class="' + (s.netPnlUsd >= 0 ? "green" : "red") + '">' + usd(s.netPnlUsd, { sign: true }) + '</span><small>' + pct(s.netPct, { sign: true }) + "</small></td>" +
                '<td class="num" data-label="Net APR" aria-label="Projected net APR: ' + pct(proj.netPct, { sign: true }) + '"><span class="' + (proj.netPct >= 0 ? "green" : "red") + '">' + pct(proj.netPct, { sign: true }) + "</span><small>projected</small></td>" +
                '<td class="num" data-label="Liq distance" aria-label="Liquidation distance: +' + (s.short.liqDistanceFromNow * 100).toFixed(1) + "%, liquidation price " + price(s.short.liqPrice) + '"><span class="red">+' + (s.short.liqDistanceFromNow * 100).toFixed(1) + "%</span><small>" + price(s.short.liqPrice) + "</small></td>" +
                '<td data-label="Range" aria-label="Range: ' + (inRange ? "in range" : "out of range") + ", " + edgeText() + '">' + UI.tag(inRange ? "IN RANGE" : "OUT", inRange ? (nearEdge ? "warn" : "good") : "crit") + "<small>" + edgeText() + "</small></td>" +
                '<td class="num" data-label="Hedge" aria-label="Hedge cover now ' + (s.hedgeRatio * 100).toFixed(0) + "%, cover at entry " + (s.entryHedgeRatio * 100).toFixed(0) + '%"><span>' + (s.hedgeRatio * 100).toFixed(0) + '%</span><small>' + (s.entryHedgeRatio * 100).toFixed(0) + "% at entry</small></td>" +
                '<td class="row-open"><a class="blue" href="strategy.html">Open</a></td>' +
              "</tr>" +
            "</tbody>" +
          "</table>" +
        "</div>" +
        '<div class="panel-foot">One row today. A new strategy enters through the same columns: paper equity, net after every cost, liquidation distance, range state and hedge cover. <b>Market marks follow the data status; strategy terms are inputs.</b></div>' +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="position-title">' +
      '<div class="sec-head"><span class="sec-index">02</span><h2 id="position-title">Paper position</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">' + marksLabel() + " / " + esc(state.marks.asOf || "") + "</span></div>" +
      '<div class="panel">' +
        '<div class="paper-head">' +
          '<span class="paper-badge">PAPER</span>' +
          '<span class="paper-badge ' + priceBadgeClass + '">' + priceBadge + "</span>" +
          (activeOverride ? '<span class="paper-badge paper-badge--local">LOCAL OVERRIDE</span>' : "") +
          (cut ? '<span class="paper-badge paper-badge--delever">AUTO-DELEVERAGED</span>' : "") +
          '<span class="paper-head-note">' + state.strategy.name + " / opened " + started + " / pool FART " + price(state.marks.poolFartUsd, 5) + " / SOL " + price(state.marks.poolSolUsd, 2) + " / HL FART " + price(state.marks.hlFartUsd, 5) + " / " + esc(state.marks.asOf || "") + " / " + esc(state.marks.source || "MOCK") + (engineAt ? " / engine " + esc(engineAt) : "") + "</span>" +
        "</div>" +
        '<div class="paper-grid">' +
          '<div class="paper-cell paper-cell--wide">' +
            '<div class="label">LP range vs current ratio</div>' +
            '<div class="range-labels"><span>Low ' + ratio(s.config.rangeLow) + " / " + price(lowPrice) + '</span><span>High ' + ratio(s.config.rangeHigh) + " / " + price(highPrice) + "</span></div>" +
            '<div class="range-track compact" role="img" aria-label="Current ratio ' + ratio(state.marks.ratio) + " is " + (s.toLowPct * 100).toFixed(1) + " percent above the low. Range low " + ratio(s.config.rangeLow) + ", range high " + ratio(s.config.rangeHigh) + '.">' +
              '<span class="range-zone"></span>' +
              '<span class="marker marker-entry" style="left:' + entryLeft.toFixed(2) + '%" aria-hidden="true"></span>' +
              '<span class="marker marker-now" style="left:' + nowLeft.toFixed(2) + '%" aria-hidden="true"><span class="now-tag">Now ' + price(state.marks.poolFartUsd, 5) + "</span></span>" +
            "</div>" +
            '<div class="range-foot"><span class="foot-entry">Ratio ' + ratio(state.marks.ratio) + '</span><span><b class="warn">' + (s.toLowPct * 100).toFixed(1) + '%</b> to low</span><span><b>+' + (s.toHighPct * 100).toFixed(1) + "%</b> to high</span></div>" +
            '<div class="paper-kv-row">' +
              '<span><b>' + usd(s.pool.valueUsd) + '</b><small>LP value</small></span>' +
              '<span><b>' + (s.pool.fartPct * 100).toFixed(0) + " / " + (s.pool.solPct * 100).toFixed(0) + '</b><small>FART / SOL</small></span>' +
              '<span><b class="' + (s.pool.pnlUsd >= 0 ? "green" : "red") + '">' + usd(s.pool.pnlUsd, { sign: true }) + '</b><small>LP unrealised</small></span>' +
            "</div>" +
          "</div>" +
          '<div class="paper-cell">' +
            '<div class="label">Hyperliquid short</div>' +
            '<div class="paper-figure">' + usd(s.short.notionalUsd) + '<small>notional</small></div>' +
            '<div class="kv"><span>Margin</span><b>' + usd(s.short.marginUsd) + " / " + (s.short.marginRatio * 100).toFixed(1) + "%</b></div>" +
            '<div class="kv"><span>Liquidation</span><b class="red">' + price(s.short.liqPrice) + "</b></div>" +
            '<div class="kv"><span>Distance now</span><b class="red">+' + (s.short.liqDistanceFromNow * 100).toFixed(1) + "%</b></div>" +
            '<div class="kv"><span>Mark</span><b>' + price(s.short.markFartUsd, 5) + "</b></div>" +
            '<div class="kv"><span>Unrealised</span><b class="' + (s.short.unrealisedPnlUsd >= 0 ? "green" : "red") + '">' + usd(s.short.unrealisedPnlUsd, { sign: true }) + "</b></div>" +
            (cut ? '<div class="kv"><span>Cut from</span><b>' + usd(cut) + " / " + (state.config.autoDeleveredFromCoverage * 100).toFixed(0) + "% cover</b></div>" : "") +
          "</div>" +
          '<div class="paper-cell">' +
            '<div class="label">Paper PnL</div>' +
            '<div class="paper-figure ' + (s.netPnlUsd >= 0 ? "green" : "red") + '">' + usd(s.netPnlUsd, { sign: true, decimals: 2 }) + '<small>' + pct(s.netPct, { sign: true }) + " since open</small></div>" +
            '<div class="kv"><span>Pool mark</span><b>' + usd(s.pool.pnlUsd, { sign: true, decimals: 2 }) + "</b></div>" +
            '<div class="kv"><span>Short mark</span><b>' + usd(s.short.unrealisedPnlUsd, { sign: true, decimals: 2 }) + "</b></div>" +
            '<div class="kv"><span>Fees earned</span><b class="green">' + usd(s.feesEarnedUsd, { sign: true, decimals: 2 }) + "</b></div>" +
            '<div class="kv"><span>IL estimate</span><b class="red">' + usd(s.ilUsd, { sign: true, decimals: 2 }) + "</b></div>" +
            '<div class="kv"><span>Hedge total</span><b class="' + (s.hedgePnlUsd >= 0 ? "green" : "red") + '">' + usd(s.hedgePnlUsd, { sign: true, decimals: 2 }) + "</b></div>" +
            '<div class="kv"><span>Funding</span><b class="green">' + usd(s.fundingReceivedUsd, { sign: true, decimals: 2 }) + "</b></div>" +
            '<div class="kv"><span>Re-centre cost</span><b class="red">' + usd(-s.recentreCostUsd, { sign: true, decimals: 2 }) + " / " + s.recentres + " events</b></div>" +
            (engine ? '<div class="kv"><span>Below range</span><b class="' + (engine.below && engine.below.side === "low" ? "red" : "green") + '">' + s.hoursBelowRange.toFixed(1) + "h / " + s.recentreTriggerHours + "h trigger</b></div>" : "") +
            (s.injectedUsd > 0 ? '<div class="kv"><span>External top-up</span><b class="warn">' + usd(s.injectedUsd, { decimals: 2 }) + "</b></div>" : "") +
            '<div class="kv"><span>Reserve / idle</span><b>' + usd(s.reserveUsd) + "</b></div>" +
          "</div>" +
        "</div>" +
        (engine
          ? '<div class="recentre-log"><div class="label">Re-centre log</div>' +
            (recentreLog.length
              ? '<div class="term-table-wrap"><table class="term-table"><thead><tr><th>Date</th><th>Rule</th><th class="num">Ratio</th><th class="num">Cost</th></tr></thead><tbody>' +
                recentreLog.map(function (r) {
                  return "<tr><td>" + esc(r.date) + '</td><td data-label="Rule">' + esc(r.reason) + '</td><td class="num" data-label="Ratio">' + ratio(r.ratio) + '</td><td class="num" data-label="Cost">' + usd(r.costUsd, { decimals: 2 }) + "</td></tr>";
                }).join("") +
                "</tbody></table></div>"
              : '<p class="panel-note">No re-centres yet. The engine re-centres only after three consecutive hours below the range; while the ratio is above it, the engine waits.</p>') +
            "</div>"
          : "") +
        '<div class="panel-foot">' + (engine && data.hasLiveSnapshot
          ? "Marks come from a timestamped public snapshot, refreshed on each engine tick (10 min); between ticks the badge turns stale. Fees accrue from Orca fee growth, IL and the hedge are marked from the same snapshot, and every re-centre is logged with its cost. No order was sent and no wallet is connected."
          : engine
            ? "Mock mode requested. Market marks are labelled mock; the accruals and re-centre log are from the last live engine tick."
            : (data.hasLiveSnapshot
              ? "Marks and funding are from a timestamped public snapshot. Paper accruals, entry terms and the fee/IL calibration are inputs or mock. No order was sent and no wallet is connected."
              : "Marked from a fixed mock snapshot. No order was sent, no wallet is connected, and fees and funding are accrued assumptions, not exchange statements.")) +
          ' <a class="blue" href="strategy.html">Open the strategy lab &rarr;</a></div>' +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="equity-title">' +
      '<div class="sec-head"><span class="sec-index">03</span><h2 id="equity-title">Paper equity</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">' + (engine ? "PAPER HISTORY / " : "MOCK HISTORY / ") + (state.history || []).length + " daily marks</span></div>" +
      '<div class="panel pad">' +
        '<div class="chart-wrap" id="equity-chart"></div>' +
        '<div class="panel-note">' + (engine
          ? "Start " + usd(s.config.capitalUsd) + " on " + started + ", marked at " + usd(s.equityUsd) + " now. Each point is the engine's end-of-day mark from live pool and Hyperliquid prices; days before the engine opened are not backfilled." + ((state.history || []).length < 2 ? " One point so far; the chart line starts after the second daily mark." : "")
          : "Start " + usd(s.config.capitalUsd) + " on " + started + ", marked at " + usd(s.equityUsd) + " now. The line is a fixed mock history, not a track record. The current point is marked from " + (data.hasLiveSnapshot ? "the live snapshot" : "the mock snapshot") + "; the history is not restated.") + "</div>" +
      "</div>" +
    "</section>" +

    '<details class="about">' +
      '<summary>What is real, what is mock, what is next</summary>' +
      '<div class="about-body">' +
        '<div class="about-grid">' +
          "<div><h3>Real math</h3><p>CLMM value and composition, liquidation from margin and maintenance, the cost waterfall, instant shocks, the vol-implied LVR estimate and the paper mark-to-market. Deterministic, unit tested, no model call.</p></div>" +
          "<div><h3>Live inputs</h3><p>FART and SOL pool marks, the Hyperliquid FART mark, 7d funding, pool TVL, 24h volume, fee tier, pool-wide fee yield and 30d ratio volatility. Each carries a source and a fetch time.</p></div>" +
          (engine
            ? "<div><h3>Paper engine</h3><p>The live paper position is produced by services/paper-engine: range and re-centres from the FART/SOL ratio, fees from Orca fee growth, the short resized to the pool at every re-centre, IL and hedge marked from the same snapshot. The forward net-APR projection and tail probabilities stay model assumptions.</p></div>"
            : "<div><h3>Input or mock</h3><p>Position terms are inputs. The fee and IL calibration, paper accruals, equity history and tail probabilities are mock. Our concentrated fee share needs the position NFT and stays an assumption.</p></div>") +
        "</div>" +
        '<p class="about-links"><a class="blue" href="strategy.html">Strategy lab</a> / <a class="blue" href="data.html">Data status</a> / <a class="blue" href="scanner.html">Scanner (work in progress)</a> / <a class="blue" href="README.md">README</a> / <a class="blue" href="ROADMAP.md">ROADMAP</a></p>' +
      "</div>" +
    "</details>";

  function renderEquity() {
    var host = document.getElementById("equity-chart");
    if (!host) return;
    var mobile = window.innerWidth < 640;
    host.innerHTML = YDChart.equityChart({
      points: state.history || [],
      width: mobile ? 360 : 720,
      height: mobile ? 220 : 190,
      label: "Paper equity from " + started + " to " + (state.asOf || "").slice(0, 10) + (engine ? ". Engine history." : ". Mock history.")
    });
  }

  renderEquity();
  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(renderEquity, 150);
  });
})();
