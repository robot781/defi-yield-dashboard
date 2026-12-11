(function () {
  "use strict";
  UI.init("strategy");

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

  document.getElementById("head-meta").innerHTML =
    '<span class="chip ' + (inRange ? (nearEdge ? "chip--warn" : "chip--good") : "chip--crit") + '"><span class="dot"></span>' +
      (inRange ? "In range · " + (toLow * 100).toFixed(1) + "% above low" : "Out of range") +
    "</span>" +
    '<span class="chip chip--plain">Mock snapshot</span>' +
    '<span class="chip chip--info">Model v0.1</span>';

  // --- top row ----------------------------------------------------------------
  document.getElementById("top-row").innerHTML =
    '<article class="card card--hero">' +
      '<div class="eyebrow">Net APR · annualised</div>' +
      '<div class="hero-figure">' + (wf.netBasePct * 100).toFixed(1) + '<span class="unit">%/yr</span></div>' +
      '<p class="hero-caption">After pool fees, IL/LVR, rebalance costs, slippage, funding and transfers. <strong>Hedge PnL is assumed zero</strong>: the short is insurance, not yield. Annualised, including the last 6 months\' directional win: <strong>' + (wf.netRealisedPct * 100).toFixed(1) + "%</strong>.</p>" +
      '<div class="grid cols-3" style="margin-top:20px;gap:10px">' +
        miniStat("Gross fee APR", UI.fmtPct(wf.grossFeeAnnualPct, { decimals: 0 }), "before IL · 365%/yr in range") +
        miniStat("Breakeven fee", UI.fmtPct(wf.breakevenFeePerDay, { decimals: 2 }) + "/day", "below this the LP loses") +
        miniStat("Annualised incl. hedge", (wf.netRealisedPct * 100).toFixed(1) + "%", "direction, not repeatable") +
      "</div>" +
    "</article>" +
    '<article class="card">' +
      '<div class="card-head">' +
        "<div><h3>Position now</h3><div class=\"card-sub\">Mock prices. Entry ratio " + UI.fmtRatio(P.entryRatio) + ".</div></div>" +
        '<span class="chip ' + (inRange ? (nearEdge ? "chip--warn" : "chip--good") : "chip--crit") + '"><span class="dot"></span>' + (inRange ? "In range" : "Out") + "</span>" +
      "</div>" +
      '<div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline;flex-wrap:wrap">' +
        '<div><div class="eyebrow">FART/SOL ratio</div><div class="num" style="font-size:22px;font-weight:600;letter-spacing:-0.02em">' + UI.fmtRatio(mk.ratio) + "</div></div>" +
        '<div style="text-align:right"><div class="eyebrow">Pool value</div><div class="num" style="font-size:22px;font-weight:600;letter-spacing:-0.02em">' + UI.fmtUsd(poolNow) + "</div></div>" +
      "</div>" +
      '<div id="position-range"></div>' +
      '<div class="range-status">' +
        '<span class="small num muted">' + (toLow * 100).toFixed(1) + "% to low</span>" +
        '<span class="small num muted">+' + (toHigh * 100).toFixed(1) + "% to high</span>" +
      "</div>" +
      '<hr class="hr">' +
      '<div class="eyebrow" style="margin-bottom:8px">Pool composition now</div>' +
      '<div class="seg" role="img" aria-label="Pool is ' + (comp.fartPct * 100).toFixed(1) + '% FART and ' + (comp.solPct * 100).toFixed(1) + '% SOL by value">' +
        '<span class="seg-fart" style="width:' + (comp.fartPct * 100).toFixed(2) + '%"></span>' +
        '<span class="seg-sol" style="width:' + (comp.solPct * 100).toFixed(2) + '%"></span>' +
      "</div>" +
      '<div class="seg-legend">' +
        '<span class="key"><span class="swatch swatch--fart"></span>FART ' + UI.fmtUsd(comp.fartUsd, { compact: true }) + " · " + (comp.fartPct * 100).toFixed(1) + "%</span>" +
        '<span class="key"><span class="swatch swatch--sol"></span>SOL ' + UI.fmtUsd(comp.solUsd, { compact: true }) + " · " + (comp.solPct * 100).toFixed(1) + "%</span>" +
      "</div>" +
      '<div class="card-foot">At entry the pool was 79% FART / 21% SOL. As the ratio fell the LP converted SOL into FART, so the short now covers ' + (hedgeRatio * 100).toFixed(0) + "% of the FART leg. Open mark before fees and funding: <strong class=\"" + (openMark >= 0 ? "up" : "down") + "\">" + UI.fmtUsd(openMark, { sign: true }) + "</strong>.</div>" +
    "</article>";

  function miniStat(label, value, sub) {
    return '<div class="m" style="background:var(--surface-2);border-radius:8px;padding:10px 12px">' +
      '<div class="tiny muted">' + label + '</div><div class="num" style="font-size:16px;font-weight:600;margin-top:2px">' + value + "</div>" +
      '<div class="tiny faint" style="margin-top:2px">' + sub + "</div></div>";
  }

  Charts.rangeMeter(document.getElementById("position-range"), {
    current: mk.ratio, low: P.rangeLow, high: P.rangeHigh, entry: P.entryRatio, digits: 6
  });

  // --- KPIs -------------------------------------------------------------------
  document.getElementById("kpis").innerHTML =
    '<div class="kpis">' +
      kpi("Gross fee APR", UI.fmtPct(wf.grossFeeAnnualPct, { decimals: 0 }), "/yr", "365%/yr while in range × 65% in range") +
      kpi("Time in range", "65%", "of hours", "153-day backtest · 20 re-centres") +
      kpi("Hedge ratio", (hedgeRatio * 100).toFixed(0) + "%", "of FART leg", "Short $10k vs FART leg " + UI.fmtUsd(comp.fartUsd)) +
      kpi("Liquidation", "+" + (liqFromNow * 100).toFixed(1) + "%", "from now", UI.fmtPrice(liqPrice) + " vs " + UI.fmtPrice(mk.fartUsd) + " now") +
    "</div>";

  function kpi(label, value, unit, sub) {
    return '<div class="stat"><div class="stat-label">' + label + '</div>' +
      '<div class="stat-value">' + value + '<span class="unit">' + unit + "</span></div>" +
      '<div class="stat-sub">' + sub + "</div></div>";
  }

  // --- waterfall --------------------------------------------------------------
  document.getElementById("waterfall-section").innerHTML =
    '<div class="grid split">' +
      '<article class="card">' +
        '<div class="card-head">' +
          '<div><h2>Headline to net</h2><div class="card-sub">Annual USD on the $10k pool and $15k capital. Fees and IL accrue only while in range.</div></div>' +
          '<div class="toggle" role="group" aria-label="Waterfall view">' +
            '<button type="button" id="wf-base" aria-pressed="true">Base case</button>' +
            '<button type="button" id="wf-real" aria-pressed="false">+ realised hedge</button>' +
          "</div>" +
        "</div>" +
        '<div id="waterfall"></div>' +
        '<div class="card-foot" id="wf-foot"></div>' +
      "</article>" +
      '<article class="card">' +
        '<div class="card-head"><div><h2>Fee level decides everything</h2><div class="card-sub">Net APR at different fee levels, everything else fixed.</div></div></div>' +
        '<div id="fee-sensitivity"></div>' +
        '<div class="callout callout--warn" style="margin-top:16px"><span class="callout-icon" aria-hidden="true">!</span><div><strong>Live check, 22 Nov 2026:</strong> fees were 0.34%/day against 0.41%/day of LVR. The verdict was WAIT. The gate does its job by keeping you out of days like that.</div></div>' +
        '<div class="card-foot">Breakeven is <strong>' + UI.fmtPct(wf.breakevenFeePerDay, { decimals: 2 }) + "/day</strong> for this range. The Nov 2026 study found the same: at 0.5%/day every range lost money. The live gate is stricter: only enter when expected fees are at least <strong>2× expected LVR</strong>.</div>" +
      "</article>" +
    "</div>";

  var wfEl = document.getElementById("waterfall");
  var wfFoot = document.getElementById("wf-foot");
  var btnBase = document.getElementById("wf-base");
  var btnReal = document.getElementById("wf-real");

  function drawWaterfall(realised) {
    var steps = wf.steps.slice();
    var net = wf.netBase;
    if (realised) {
      steps.push({ key: "hedge", label: "Hedge PnL (directional)", value: P.hedgePnlMemo });
      net = wf.netRealised;
    }
    Charts.waterfall(wfEl, { steps: steps, net: net, netPct: net / P.capitalUsd, netLabel: realised ? "Net, incl. hedge" : "Net, base case" });
    wfFoot.innerHTML = realised
      ? "Includes <strong>+$6,000/yr</strong> of hedge PnL: the last 6 months' realised direction, annualised. In the study the FART/SOL ratio fell, so the short paid. That is a directional bet, not repeatable yield. Base case excludes it."
      : "IL/LVR is calibrated so the LP edge matches the Nov 2026 study (<strong>$406 per 30 days</strong> at 1%/day). It is a model input, not a live measurement. Fees are 1.0%/day while in range, Jakub's reported upper end.";
    btnBase.setAttribute("aria-pressed", String(!realised));
    btnReal.setAttribute("aria-pressed", String(realised));
  }
  btnBase.addEventListener("click", function () { drawWaterfall(false); });
  btnReal.addEventListener("click", function () { drawWaterfall(true); });
  drawWaterfall(false);

  // fee sensitivity mini chart
  var fees = [0.005, 0.007, 0.01, 0.015];
  var baseCfg = {
    poolUsd: P.poolUsd, capitalUsd: P.capitalUsd, inRangePct: P.inRangePct,
    ilPerDay: P.ilPerDay, rebalancePerYearPct: P.rebalancePerYearPct,
    slippagePerYearPct: P.slippagePerYearPct, shortNotional: P.shortNotional,
    fundingApr: P.fundingApr, otherUsd: P.otherUsd
  };
  var feeRows = fees.map(function (f) { return { fee: f, pct: YDModel.netAtFee(baseCfg, f) }; });
  var maxAbs = Math.max.apply(null, feeRows.map(function (r) { return Math.abs(r.pct); }));
  document.getElementById("fee-sensitivity").innerHTML =
    '<div class="stack" style="gap:8px">' +
      feeRows.map(function (r) {
        var half = (Math.abs(r.pct) / maxAbs) * 48;
        var isCur = r.fee === P.feePerDay;
        return '<div style="display:grid;grid-template-columns:64px 1fr 56px;align-items:center;gap:10px;padding:6px 4px;' + (isCur ? "background:rgba(255,255,255,0.035);border-radius:6px" : "") + '">' +
          '<span class="tiny ' + (isCur ? "" : "muted") + '"' + (isCur ? ' style="font-weight:600"' : "") + ">" + (r.fee * 100).toFixed(1) + "%/day</span>" +
          '<span style="position:relative;height:12px;background:var(--surface-2);border-radius:3px">' +
            '<span style="position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:var(--axis)"></span>' +
            (r.pct >= 0
              ? '<span style="position:absolute;left:50%;width:' + half.toFixed(1) + '%;top:2px;height:8px;background:var(--good);border-radius:0 3px 3px 0"></span>'
              : '<span style="position:absolute;right:50%;width:' + half.toFixed(1) + '%;top:2px;height:8px;background:var(--crit);border-radius:3px 0 0 3px"></span>') +
          "</span>" +
          '<span class="tiny num ' + (r.pct >= 0 ? "up" : "down") + '" style="text-align:right">' + UI.fmtPct(r.pct, { sign: true, decimals: 1 }) + "</span>" +
        "</div>";
      }).join("") +
    "</div>" +
    '<div class="tiny faint" style="margin-top:8px">Net APR on $15k capital. Bars share one scale, zero in the middle.</div>';

  // --- scenarios --------------------------------------------------------------
  var scenRows = YDMock.scenarios.fartMoves;
  var scenCols = YDMock.scenarios.solMoves;
  var cells = [];
  var maxPnl = 1;
  scenRows.forEach(function (fm) {
    scenCols.forEach(function (sm) {
      var s = YDModel.scenario(pos, {
        baseFartUsd: mk.fartUsd, baseSolUsd: mk.solUsd, entryFartUsd: P.entryFartUsd,
        fartMove: fm, solMove: sm, shortNotional: P.shortNotional, margin: P.margin, mm: P.mm
      });
      cells.push({ fm: fm, sm: sm, s: s });
      if (!s.liquidated) maxPnl = Math.max(maxPnl, Math.abs(s.pnl));
    });
  });

  function scenCell(c) {
    var s = c.s;
    var alpha = s.liquidated ? 0.17 : 0.05 + 0.17 * Math.min(1, Math.abs(s.pnl) / maxPnl);
    var color = s.liquidated ? "rgba(220,60,61," + alpha + ")" : s.pnl >= 0 ? "rgba(10,172,35," + alpha + ")" : "rgba(220,60,61," + alpha + ")";
    var tip = "<strong>FART " + pctMove(c.fm) + " · SOL " + pctMove(c.sm) + "</strong>" +
      "<span class='t-small'>Pool " + UI.fmtUsd(s.poolPnl, { sign: true }) + " · Short " + UI.fmtUsd(s.shortPnl, { sign: true }) +
      (s.liquidated ? " · LIQUIDATED (loss capped at margin)" : " · Buffer " + (s.buffer * 100).toFixed(1) + "% of notional") + "</span>";
    var pctText = Math.abs(s.pct) < 0.005 ? "≈0% of deployed" : UI.fmtPct(s.pct, { sign: true, decimals: 0 }) + " of deployed";
    return '<td class="' + (s.liquidated ? "cell-liq" : s.pnl >= 0 ? "cell-pos" : "cell-neg") + '" style="background:' + color + '" tabindex="0" data-sol="SOL ' + pctMove(c.sm) + '" data-tip="' + tip.replace(/"/g, "&quot;") + '">' +
      "<span class=\"cell-v\">" + (s.liquidated ? '<span class="liq-badge">LIQ</span>' : "") + UI.fmtUsd(s.pnl, { sign: true }) + "</span>" +
      '<span class="cell-p">' + pctText + "</span>" +
    "</td>";
  }

  function pctMove(m) { return m === 0 ? "0%" : (m >= 0 ? "+" : "−") + Math.abs(m * 100).toFixed(0) + "%"; }

  var scenHtml =
    '<article class="card">' +
      '<div class="card-head">' +
        '<div><h2>If FART moves, what you lose</h2><div class="card-sub">Instant shock from today\'s mock price, before fees and funding. Each row is a FART move; each cell is a SOL case. Once liquidated, the short\'s loss stops at the margin.</div></div>' +
        '<span class="chip chip--plain">Static stress test</span>' +
      "</div>" +
      '<div class="scenario-scroll">' +
        '<table class="scenario-table">' +
          "<caption class=\"visually-hidden\">Profit and loss for FART and SOL price moves, in USD and percent of deployed capital.</caption>" +
          "<thead><tr><th class=\"rowlab\" scope=\"col\">FART \\ SOL</th>" +
            scenCols.map(function (sm) { return "<th scope=\"col\">SOL " + pctMove(sm) + "</th>"; }).join("") +
          "</tr></thead><tbody>" +
          scenRows.map(function (fm) {
            return "<tr><td class=\"rowlab\" scope=\"row\">FART " + pctMove(fm) + "</td>" +
              cells.filter(function (c) { return c.fm === fm; }).map(scenCell).join("") + "</tr>";
          }).join("") +
          "</tbody></table>" +
      "</div>" +
      '<div class="heat-legend">' +
        '<span class="heat-key"><span class="heat-swatch neg"></span>Loss</span>' +
        '<span class="heat-key"><span class="heat-swatch pos"></span>Gain</span>' +
        '<span class="heat-key"><span class="liq-badge">LIQ</span>Short liquidated, loss capped</span>' +
        '<span>Shade = size of PnL. Every value is printed.</span>' +
      "</div>" +
      '<div class="callout callout--crit" style="margin-top:16px">' +
        '<span class="callout-icon" aria-hidden="true">!</span>' +
        "<div><strong>The asymmetry is the strategy.</strong> FART falling is roughly flat because the short pays. A FART spike with SOL falling is the worst cell: the ratio gaps up, the short is liquidated, and the pool is already all SOL, so it stops participating. At FART +50% or more the loss is capped near the " + UI.fmtUsd(P.margin, { compact: true }) + " margin.</div>" +
      "</div>" +
    "</article>";
  document.getElementById("scenario-section").innerHTML = scenHtml;

  // --- hedge + recentres ------------------------------------------------------
  var hedgeHtml =
    '<div class="card">' +
      '<div class="card-head">' +
        "<div><h2>Hedge and liquidation</h2><div class=\"card-sub\">Hyperliquid FART short, USDC margin. Maintenance margin 5% of notional (10x tier).</div></div>" +
        '<span class="chip chip--warn"><span class="dot"></span>33% margin · below 40% rule</span>' +
      "</div>" +
      '<div class="hero-row" style="align-items:baseline">' +
        '<div><div class="eyebrow">Liquidation price</div><div class="hero-figure" style="font-size:44px;color:var(--down-text)">' + UI.fmtPrice(liqPrice) + "</div></div>" +
        '<div class="small muted" style="padding-bottom:8px">+' + (liqFromNow * 100).toFixed(1) + "% from today · +" + (liq.liqMove * 100).toFixed(1) + "% from entry</div>" +
      "</div>" +
      '<div id="liq-meter"></div>' +
      '<div class="grid cols-3" style="margin-top:20px;gap:10px">' +
        miniStat("Short notional", UI.fmtUsd(P.shortNotional), UI.fmtUsd(comp.fartUsd) + " FART leg") +
        miniStat("Margin", UI.fmtUsd(P.margin), (liq.marginRatio * 100).toFixed(1) + "% of notional") +
        miniStat("Buffer after +22.5% hour", (bufferAfterObserved * 100).toFixed(1) + "%", "of notional, before fees") +
      "</div>" +
      '<div class="callout callout--crit" style="margin-top:16px">' +
        '<span class="callout-icon" aria-hidden="true">!</span>' +
        "<div><strong>This is how the live position got liquidated.</strong> On 2025-11-26 FART moved +22.5% inside one hour. At today's 33% margin that leaves only " + (bufferAfterObserved * 100).toFixed(1) + "% of notional; at 25% margin it would have liquidated. Topping up <strong>" + UI.fmtUsd(topUp) + "</strong> reaches the 40% rule and moves liquidation to <strong>" + UI.fmtPrice(liq40Price) + "</strong> (+" + (liq40FromNow * 100).toFixed(1) + "% from today).</div>" +
      "</div>" +
      `<div class="card-foot">Hedge ratio is <strong>${(hedgeRatio * 100).toFixed(0)}%</strong> of the pool's FART leg: net short FART by ${UI.fmtUsd(netFart)} and long SOL by ${UI.fmtUsd(comp.solUsd)}. That is a net short the FART/SOL ratio, not a flat position. The ${(P.inRangePct * 100).toFixed(0)}% in-range figure is a backtest, not a promise.</div>` +
    "</div>" +
    '<div class="card">' +
      '<div class="card-head"><div><h2>Recent re-centres</h2><div class="card-sub">Mock log, $10k pool. Each move costs swap, taker fee and transfer.</div></div></div>' +
      '<div class="table-wrap"><table class="data-table">' +
        "<thead><tr><th scope=\"col\">Date</th><th scope=\"col\" class=\"num\">Ratio</th><th scope=\"col\">Reason</th><th scope=\"col\" class=\"num\">Cost</th></tr></thead><tbody>" +
        YDMock.recentres.map(function (r) {
          return "<tr><td>" + r.date + "</td><td class=\"num\">" + UI.fmtRatio(r.ratio) + "</td><td class=\"muted\">" + r.reason + "</td><td class=\"num\">" + UI.fmtUsd(r.costUsd, { decimals: 1 }) + "</td></tr>";
        }).join("") +
      "</tbody></table></div>" +
      '<div class="card-foot">' + P.recentres + " re-centres in " + P.backtestDays + " days in the backtest, about one every " + (P.backtestDays / P.recentres).toFixed(0) + " days. The −2%/+8% range has the same geometric width as ±5% (about 41.7× concentration). The difference is placement and when you re-centre, not width.</div>" +
    "</div>";
  document.getElementById("hedge-section").innerHTML = '<div class="grid split-even">' + hedgeHtml + "</div>";

  Charts.liqMeter(document.getElementById("liq-meter"), {
    currentPrice: mk.fartUsd, liqPrice: liqPrice, targetLiqPrice: liq40Price, observedMove: P.observedMaxHourMove
  });

  // --- tail risks -------------------------------------------------------------
  var riskRows = YDMock.tailRisks.map(function (r) {
    var chip = UI.chip(r.severity, r.yieldOnly ? "Yield" : "Capital");
    return "<tr>" +
      "<td><div class=\"risk-event\">" + r.event + "</div><div class=\"risk-note\">" + r.note + "</div></td>" +
      "<td>" + chip + "</td>" +
      '<td class="num">' + UI.fmtUsd(r.impactUsd) + "</td>" +
      '<td class="num">' + (r.probPerYear * 100).toFixed(1) + "%</td>" +
      '<td class="num ' + (r.yieldOnly ? "down" : "down") + '">' + UI.fmtUsd(r.impactUsd * r.probPerYear) + "</td>" +
    "</tr>";
  }).join("");

  document.getElementById("risk-section").innerHTML =
    '<article class="card">' +
      '<div class="card-head">' +
        "<div><h2>Tail risks, priced</h2><div class=\"card-sub\">What is left after the hedge. Probabilities are explicit assumptions; phase 1 replaces them with measured base rates.</div></div>" +
      "</div>" +
      '<div class="risk-summary">' +
        '<div class="risk-block"><div class="label">Capital at risk · expected cost</div><div class="value down">' + UI.fmtUsd(tailCapital) + '<span class="unit" style="font-size:0.5em;color:var(--muted);font-weight:500"> /yr</span></div><div class="sub">' + ((tailCapital / P.capitalUsd) * 100).toFixed(1) + "% of capital. The big single-event losses are 22–67% of capital.</div></div>" +
        '<div class="risk-block"><div class="label">Yield at risk · expected cost</div><div class="value">' + UI.fmtUsd(tailYield) + '<span class="unit" style="font-size:0.5em;color:var(--muted);font-weight:500"> /yr</span></div><div class="sub">Fee collapse is not a capital loss. It removes the gross yield.</div></div>' +
      "</div>" +
      '<div class="table-wrap"><table class="data-table risk-table">' +
        '<caption class="visually-hidden">Tail risks with dollar impact, assumed annual probability and expected annual cost.</caption>' +
        '<thead><tr><th scope="col">Event</th><th scope="col">Type</th><th scope="col" class="num">If it happens</th><th scope="col" class="num">Assumed /yr</th><th scope="col" class="num">Expected /yr</th></tr></thead>' +
        "<tbody>" + riskRows + "</tbody></table></div>" +
      '<div class="card-foot">The expected column is impact × assumed probability, so it is only as good as the assumption. The single-event column is the number that matters when it happens. Liquidation is the only risk you can control; the other five are the price of using Orca, Hyperliquid, Solana and USDC.</div>' +
    "</article>";

  // --- notes ------------------------------------------------------------------
  document.getElementById("notes-section").innerHTML =
    '<details class="notes-box">' +
      "<summary>How this page is built, and what is still fake</summary>" +
      '<div class="body notes">' +
        "<ul>" +
          "<li><strong>Modelled, not observed:</strong> CLMM value from constant-liquidity math; the pool starts 79% FART / 21% SOL at a −2%/+8% range; the short is $10k at a 33% margin ratio with 5% maintenance; liquidation uses equity vs maintenance on the current notional.</li>" +
          "<li><strong>Calibrated:</strong> IL/LVR is set so the LP edge equals the Nov 2026 study's $406 per 30 days at 1%/day. The 65% in-range and 20 re-centres come from the 153-day backtest. These are the study's outputs, not live measurements.</li>" +
          "<li><strong>Mock:</strong> prices, fee level, re-centre dates, tail probabilities, scanner rows. The page is a layout prototype; phase 1 replaces each mock input with a sourced value or removes it.</li>" +
          "<li><strong>Excluded from net:</strong> hedge directional PnL (shown as a memo), taxes, on-ramp cost, and any yield on idle collateral. The base case is deliberately conservative.</li>" +
          "<li><strong>Sources:</strong> Jakub's live FART/SOL setup notes (pool size, range, short, liquidation), the Nov 2026 range optimizer (recommended range, 40% margin rule, fee/LVR gate, observed +22.5% hour), and the original finder/monitor notebooks (volume/TVL screen, Orca and HL endpoints).</li>" +
        "</ul>" +
      "</div>" +
    "</details>";
})();
