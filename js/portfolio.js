/* Multi-coin paper portfolio rendering and live mark overlay. Pure: state
   in, HTML or numbers out. No DOM, no fetch. Used by js/overview.js and
   tested directly in Node. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./paper.js"), require("./range.js"));
  else root.YDPortfolio = factory(root.YDPaper, root.YDRange);
})(typeof self !== "undefined" ? self : this, function (P, R) {
  "use strict";

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function esc(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function usd(n, opts) {
    opts = opts || {};
    if (n === null || n === undefined || !isFinite(n)) return "n/a";
    var digits = opts.decimals === undefined ? 0 : opts.decimals;
    // A value that rounds to zero prints as $0, never "-$0" in red.
    if (Math.abs(n) < 0.5 * Math.pow(10, -digits)) n = 0;
    var sign = opts.sign && n > 0 ? "+" : "";
    var abs = Math.abs(n);
    var body = abs.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
    return (n < 0 ? "-$" : sign + "$") + body;
  }

  function pct(n, opts) {
    opts = opts || {};
    if (n === null || n === undefined || !isFinite(n)) return "n/a";
    var digits = opts.decimals === undefined ? 1 : opts.decimals;
    var sign = opts.sign && n > 0 ? "+" : "";
    return (n < 0 ? "-" : sign) + Math.abs(n * 100).toFixed(digits) + "%";
  }

  function price(n, digits) {
    if (n === null || n === undefined || !isFinite(n)) return "n/a";
    var cap = Math.abs(Number(n)) >= 10 ? 2 : 3;
    var d = digits === undefined ? cap : Math.min(digits, cap);
    return "$" + Number(n).toFixed(d);
  }

  function fmtRatio(n) {
    if (!isFinite(n)) return "n/a";
    return Number(n).toFixed(6);
  }

  function summarize(input) { return P.portfolioSnapshot(input); }

  function pnlMiniRow(label, amountText, isNet, delta, tone) {
    var cls = tone || (amountText.indexOf("-") === 0 ? "red" : amountText === "$0" ? "" : "green");
    return '<div class="yd-pnl-mini-row' + (isNet ? " yd-pnl-mini-row--net" : "") + '">' +
      "<span>" + esc(label) + "</span>" +
      '<b class="' + cls + '">' + amountText + (delta ? '<span class="yd-delta">' + delta + "</span>" : "") + "</b>" +
    "</div>";
  }

  function stackHtml(s) {
    var il = s.currentIlUsd === null || s.currentIlUsd === undefined ? 0 : s.currentIlUsd;
    var hedge = s.short.unrealisedPnlUsd || 0;
    var fees = s.feesEarnedUsd || 0;
    var priceMove = s.pool.pnlUsd - il;
    var parts = [
      { cls: "green", label: "fees", value: fees },
      { cls: "red-dim", label: "IL", value: il },
      { cls: "red", label: "hedge", value: hedge },
      { cls: priceMove >= 0 ? "blue" : "red", label: "price move", value: priceMove }
    ].filter(function (p) { return Math.abs(p.value) > 0.005; });
    var totalAbs = parts.reduce(function (sum, p) { return sum + Math.abs(p.value); }, 0) || 1;
    var segs = parts.map(function (p) {
      return '<span class="' + p.cls + '" style="width:' + (Math.abs(p.value) / totalAbs * 100).toFixed(2) + '%"></span>';
    }).join("");
    var words = parts.map(function (p) {
      return p.label + " " + usd(p.value, { sign: true, decimals: 0 });
    }).join(", ");
    return '<div class="yd-stack" role="img" aria-label="Unrealised PnL build: ' + esc(words) + '">' + segs + "</div>";
  }

  function contribHtml(s) {
    var il = s.currentIlUsd === null || s.currentIlUsd === undefined ? 0 : s.currentIlUsd;
    var priceMove = s.pool.pnlUsd - il;
    return '<div class="yd-contrib">' +
      '<span><i class="yd-dot green"></i>Fees</span>' +
      '<span><i class="yd-dot red-dim"></i>IL</span>' +
      '<span><i class="yd-dot red"></i>Hedge</span>' +
      '<span><i class="yd-dot ' + (priceMove >= 0 ? "blue" : "red") + '"></i>Price</span>' +
    "</div>";
  }

  function rangeAxisHtml(coin, s) {
    var c = s.config;
    var m = s.marks;
    var quotePrice = m.solUsd;
    if (!(quotePrice > 0) || !(c.rangeLow > 0) || !(c.rangeHigh > c.rangeLow)) return "";
    var lowPrice = c.rangeLow * quotePrice;
    var highPrice = c.rangeHigh * quotePrice;
    // One identical window for every coin card: the same symmetric padding
    // around the range keeps it centered and every bar the same shape. The
    // short liquidation is never drawn on the overview bar; it stays in the
    // one-line short summary below the bar.
    var pad = (highPrice - lowPrice) * 0.25;
    var zoomMin = lowPrice - pad;
    var zoomMax = highPrice + pad;
    return R.axisHtml({
      low: c.rangeLow,
      high: c.rangeHigh,
      now: m.ratio,
      entry: c.entryRatio,
      solUsd: quotePrice,
      window: { min: zoomMin, max: zoomMax },
      quote: R.autoQuote(m.ratio),
      baseSymbol: coin.symbol,
      quoteSymbol: coin.quote,
      lowerWidthPct: (1 - c.rangeLow / c.entryRatio) * 100,
      upperWidthPct: (c.rangeHigh / c.entryRatio - 1) * 100,
      liqPrice: null,
      recentres: coin.state.recentres || [],
      quotePrices: true,
      compactLegend: true,
      showOccupancy: true,
      showLiqZone: false,
      axisId: null
    });
  }

  /* PnL ledger: every line comes from the same snapshot the card already
     renders, rounded to cents, with any cent rounding shown as its own line
     so every subtotal adds up exactly as printed. Costs the paper engine does
     not record are listed as "not tracked", never as 0. */
  function centsOf(n) { return Math.round((Number(n) || 0) * 100); }

  function settleRows(rows, exactTotal) {
    var totalCents = centsOf(exactTotal);
    var sumCents = 0;
    var out = rows.map(function (r) {
      var row = Object.assign({}, r);
      if (row.tracked === false) {
        row.cents = null;
      } else {
        row.cents = centsOf(row.value);
        if (row.adds !== false) sumCents += row.cents;
      }
      return row;
    });
    var diff = totalCents - sumCents;
    if (diff !== 0) {
      out.push({
        key: "rounding",
        label: "Rounding to cents",
        formula: "lines rounded to 2 decimals",
        value: diff / 100,
        cents: diff,
        adds: true,
        rounding: true
      });
    }
    return { rows: out, subtotalCents: totalCents, subtotal: totalCents / 100 };
  }

  function statsFromSnapshot(s) {
    return {
      capitalUsd: s.config.capitalUsd,
      poolPnlUsd: s.pool.pnlUsd,
      ilUsd: s.currentIlUsd,
      shortPnlUsd: s.short.unrealisedPnlUsd,
      closedPnlUsd: s.realisedTradesPnlUsd || 0,
      feesEarnedUsd: s.feesEarnedUsd || 0,
      collectedFeesUsd: s.collectedFeesUsd || 0,
      uncollectedFeesUsd: s.uncollectedFeesUsd,
      fundingReceivedUsd: s.fundingReceivedUsd || 0,
      fundingMeta: s.fundingMeta || null,
      recentreCostUsd: s.recentreCostUsd || 0,
      injectedUsd: s.injectedUsd || 0,
      reserveToMarginUsd: s.reserveToMarginUsd || 0,
      realisedPnlUsd: s.realisedPnlUsd,
      unrealisedPnlUsd: s.unrealisedPnlUsd,
      netPnlUsd: s.netPnlUsd,
      equityUsd: s.equityUsd,
      recentres: s.recentres || 0
    };
  }

  function statsFromPortfolio(summary) {
    var out = {
      capitalUsd: 0, poolPnlUsd: 0, ilUsd: 0, shortPnlUsd: 0, closedPnlUsd: 0,
      feesEarnedUsd: 0, collectedFeesUsd: 0, uncollectedFeesUsd: 0,
      fundingReceivedUsd: 0, recentreCostUsd: 0, injectedUsd: 0, reserveToMarginUsd: 0,
      realisedPnlUsd: 0, unrealisedPnlUsd: 0, netPnlUsd: 0, equityUsd: 0, recentres: 0
    };
    var ilTracked = true;
    summary.coins.forEach(function (c) {
      var a = statsFromSnapshot(c.snapshot);
      if (a.ilUsd === null || a.ilUsd === undefined || !isFinite(a.ilUsd)) ilTracked = false;
      out.capitalUsd += a.capitalUsd;
      out.poolPnlUsd += a.poolPnlUsd;
      out.ilUsd += Number(a.ilUsd) || 0;
      out.shortPnlUsd += a.shortPnlUsd;
      out.closedPnlUsd += a.closedPnlUsd;
      out.feesEarnedUsd += a.feesEarnedUsd;
      out.collectedFeesUsd += a.collectedFeesUsd;
      out.uncollectedFeesUsd += Number(a.uncollectedFeesUsd) || 0;
      out.fundingReceivedUsd += a.fundingReceivedUsd;
      out.recentreCostUsd += a.recentreCostUsd;
      out.injectedUsd += a.injectedUsd;
      out.reserveToMarginUsd += a.reserveToMarginUsd;
      out.recentres += a.recentres;
    });
    if (!ilTracked) out.ilUsd = null;
    var t = summary.totals;
    out.capitalUsd = t.capitalUsd;
    out.realisedPnlUsd = t.realisedPnlUsd;
    out.unrealisedPnlUsd = t.unrealisedPnlUsd;
    out.netPnlUsd = t.netPnlUsd;
    out.equityUsd = t.equityUsd;
    out.injectedUsd = t.injectedUsd;
    out.feesEarnedUsd = t.feesEarnedUsd;
    out.fundingReceivedUsd = t.fundingReceivedUsd;
    out.recentreCostUsd = t.recentreCostUsd;
    return out;
  }

  function buildLedger(x) {
    var ilTracked = x.ilUsd !== null && x.ilUsd !== undefined && isFinite(x.ilUsd);
    var il = ilTracked ? Number(x.ilUsd) : null;
    var poolPnl = x.poolPnlUsd;
    var priceMove = ilTracked ? poolPnl - il : null;
    var shortPnl = x.shortPnlUsd;
    var closed = x.closedPnlUsd || 0;
    var fees = x.feesEarnedUsd || 0;
    var collected = x.collectedFeesUsd || 0;
    var uncollected = x.uncollectedFeesUsd === undefined ? fees - collected : x.uncollectedFeesUsd;
    var funding = x.fundingReceivedUsd || 0;
    var fundingMeta = x.fundingMeta || null;
    var fundingText = fundingMeta && fundingMeta.available !== true
      ? (fundingMeta.reason || "funding unavailable")
      : null;
    var fundingFormula = fundingText
      ? fundingText + " (Hyperliquid lists no perp on the funding source for this coin); counted as $0"
      : fundingMeta
        ? "Hyperliquid hourly funding settlements on the short: size x HL mark at that hour x rate, " +
          (fundingMeta.hours || 0) + "h settled (positive rate pays the short)"
        : "Hyperliquid hourly funding settlements on the short: short size x HL mark at that hour x rate (positive rate pays the short)";
    var recost = x.recentreCostUsd || 0;
    var injected = x.injectedUsd || 0;
    var capital = x.capitalUsd;
    var nRecentres = x.recentres || 0;

    var priceExact = poolPnl + shortPnl + closed;
    var netDerived = priceExact + fees + funding - recost;
    var realisedDerived = collected + closed + funding - recost;
    var unrealisedDerived = poolPnl + shortPnl + uncollected;
    var netExact = x.netPnlUsd === undefined ? netDerived : x.netPnlUsd;
    var realisedExact = x.realisedPnlUsd === undefined ? realisedDerived : x.realisedPnlUsd;
    var unrealisedExact = x.unrealisedPnlUsd === undefined ? unrealisedDerived : x.unrealisedPnlUsd;
    var equityExact = x.equityUsd === undefined ? capital + netExact + injected : x.equityUsd;

    var price = settleRows([
      { key: "lp", label: "LP pool value change", value: poolPnl, formula: "pool value now - pool cost at open", adds: true },
      { key: "lp-il", label: "of which IL", value: ilTracked ? il : null, tracked: ilTracked, formula: "pool value - hold entry LP tokens at today's prices", adds: false, depth: 1 },
      { key: "lp-move", label: "of which price move", value: ilTracked ? priceMove : null, tracked: ilTracked, formula: "pool value change - IL", adds: false, depth: 1 },
      { key: "short", label: "Short price leg", value: shortPnl, formula: "short size x (entry - mark)", adds: true },
      { key: "closed", label: "Closed price legs", value: closed, formula: "LP + short legs locked in at each re-centre (" + nRecentres + ")", adds: true }
    ], priceExact);

    var net = settleRows([
      { key: "price", label: "Price PnL", value: priceExact, formula: "from above", adds: true },
      { key: "fees", label: "+ LP fees earned", value: fees, formula: "Orca fee growth accrued since open", adds: true },
      { key: "funding", label: "+ HL funding received / paid", value: funding, formula: fundingFormula, adds: true, text: fundingText, unavailable: fundingText ? fundingMeta.reason || "funding unavailable" : null },
      { key: "recost", label: "- Re-centre cost", value: -recost, formula: "swap fee + short resize taker at each re-centre", adds: true },
      { key: "trade-fees", label: "- Trading fees (open / close / resize)", tracked: false, adds: false, formula: "resize taker sits inside re-centre cost; open/close fees are not booked by the paper engine" },
      { key: "gas", label: "- Gas / other rebalance costs", tracked: false, adds: false, formula: "gas is not tracked; no gas field is collected by the paper engine" }
    ], netExact);

    var realised = settleRows([
      { key: "r-collected", label: "Collected LP fees", value: collected, formula: "LP fees claimed so far (no collect step yet)", adds: true },
      { key: "r-closed", label: "+ Closed price legs", value: closed, formula: "LP + short legs locked in at each re-centre", adds: true },
      { key: "r-funding", label: "+ HL funding received / paid", value: funding, formula: fundingText ? fundingText : "hourly HL settlements accrued on the open short", adds: true, text: fundingText, unavailable: fundingText ? fundingMeta.reason || "funding unavailable" : null },
      { key: "r-recost", label: "- Re-centre cost", value: -recost, formula: "swap fee + short resize taker", adds: true }
    ], realisedExact);

    var unrealised = settleRows([
      { key: "u-pool", label: "LP pool value change", value: poolPnl, formula: "open LP mark vs pool cost at open", adds: true },
      { key: "u-short", label: "+ Short price leg", value: shortPnl, formula: "open short mark vs entry", adds: true },
      { key: "u-fees", label: "+ Uncollected LP fees", value: uncollected, formula: "accrued fees not collected yet", adds: true }
    ], unrealisedExact);

    var split = settleRows([
      { key: "s-realised", label: "Realised", value: realisedExact, formula: "closed legs + funding - re-centre cost + collected fees", adds: true },
      { key: "s-unrealised", label: "+ Unrealised", value: unrealisedExact, formula: "open LP + open short + uncollected fees", adds: true }
    ], netExact);

    var reserveUsed = x.reserveToMarginUsd || 0;
    var equity = settleRows([
      { key: "e-capital", label: "Start capital", value: capital, formula: "paper capital at open", adds: true },
      { key: "e-injected", label: "+ Added margin (fresh money)", value: injected, formula: "new money put in to keep the short above maintenance once the reserve was used up", adds: true },
      { key: "e-reserve", label: "of which reserve moved to margin", value: reserveUsed, formula: "the book's own cash, already inside start capital; not new money", adds: false, depth: 1 },
      { key: "e-net", label: "+ Net PnL", value: netExact, formula: "from above; measured against money in", adds: true }
    ], equityExact);

    return {
      price: price,
      net: net,
      realised: realised,
      unrealised: unrealised,
      split: split,
      equity: equity,
      derived: {
        priceExact: priceExact,
        netExact: netDerived,
        realisedExact: realisedDerived,
        unrealisedExact: unrealisedDerived,
        equityExact: capital + netExact + injected
      }
    };
  }

  function calcValueHtml(cents, tracked, text) {
    if (tracked === false) return '<span class="yd-calc-val muted">not tracked</span>';
    if (text) return '<span class="yd-calc-val muted">' + esc(text) + "</span>";
    if (cents === null || cents === undefined) return '<span class="yd-calc-val muted">n/a</span>';
    var cls = cents > 0 ? " green" : cents < 0 ? " red" : "";
    return '<span class="yd-calc-val' + cls + '">' + usd(cents / 100, { sign: true, decimals: 2 }) + "</span>";
  }

  function calcRowHtml(r) {
    var cls = "yd-calc-row" + (r.depth ? " yd-calc-row--sub" : "") + (r.rounding ? " yd-calc-row--round" : "");
    return '<div class="' + cls + '">' +
      '<span class="yd-calc-main"><span class="yd-calc-label">' + esc(r.label) + "</span>" +
        (r.formula ? '<small class="yd-calc-formula">' + esc(r.formula) + "</small>" : "") +
      "</span>" +
      calcValueHtml(r.tracked === false ? null : r.cents, r.tracked, r.text) +
    "</div>";
  }

  function calcTotalRowHtml(label, formula, cents) {
    return '<div class="yd-calc-row yd-calc-row--total">' +
      '<span class="yd-calc-main"><span class="yd-calc-label">' + esc(label) + "</span>" +
        (formula ? '<small class="yd-calc-formula">' + esc(formula) + "</small>" : "") +
      "</span>" +
      calcValueHtml(cents) +
    "</div>";
  }

  function calcGroupHtml(title, settled, totalLabel, totalFormula) {
    return '<div class="yd-calc-group">' +
      '<div class="yd-calc-group-title">' + esc(title) + "</div>" +
      settled.rows.map(calcRowHtml).join("") +
      calcTotalRowHtml(totalLabel, totalFormula, settled.subtotalCents) +
    "</div>";
  }

  function breakdownBodyHtml(L) {
    return '<div class="yd-calc-body">' +
      '<p class="yd-calc-note">Card rows round to whole dollars; this ledger is to the cent. Realised counts only closed price legs, funding and re-centre costs. Open LP and short legs plus uncollected LP fees are Unrealised, so Realised differs per coin.</p>' +
      calcGroupHtml("Price PnL", L.price, "= Price PnL", "LP + short + closed legs") +
      calcGroupHtml("Income and costs", L.net, "= Net PnL", "price PnL + fees + funding - costs") +
      calcGroupHtml("Realised PnL (card row)", L.realised, "= Realised PnL", "collected fees + closed legs + funding - re-centre cost") +
      calcGroupHtml("Unrealised PnL (card row)", L.unrealised, "= Unrealised PnL", "open LP + open short + uncollected fees") +
      calcGroupHtml("Net check", L.split, "= Net PnL", "Realised + Unrealised") +
      calcGroupHtml("Equity check", L.equity, "= Equity", "money in (start capital + added margin) + net") +
    "</div>";
  }

  function breakdownLedger(s) { return buildLedger(statsFromSnapshot(s)); }

  function breakdownHtml(s) {
    return '<details class="yd-calc">' +
      "<summary>How this is calculated</summary>" +
      breakdownBodyHtml(breakdownLedger(s)) +
    "</details>";
  }

  function portfolioBreakdownLedger(summary) {
    return buildLedger(statsFromPortfolio(summary));
  }

  function portfolioBreakdownHtml(summary) {
    return '<details class="yd-calc yd-calc--total">' +
      "<summary>How this is calculated</summary>" +
      breakdownBodyHtml(portfolioBreakdownLedger(summary)) +
    "</details>";
  }

  /* Added margin, previous runs and the book history. Fresh money put in
     to save the short is never folded silently into equity: every screen
     that shows equity shows money in next to it. */
  function shortDate(at) {
    return String(at || "").slice(0, 10);
  }

  function moneyInHtml(s) {
    var added = s.addedMarginUsd || 0;
    var fresh = (s.topups || []).filter(function (t) { return (t.addedMarginUsd || 0) > 0; }).length;
    return pnlMiniRow("Equity", usd(s.equityUsd), false, null, "yd-neutral") +
      pnlMiniRow("Money in", usd(s.moneyInUsd), false, null, added > 0 ? "warn" : "yd-neutral") +
      (added > 0
        ? '<p class="yd-added-note warn">Includes ' + usd(added) + " added margin: fresh money put in over " +
          fresh + " top-up" + (fresh === 1 ? "" : "s") + " to keep the short open. Net is measured against it.</p>"
        : "");
  }

  /* Book history: open, re-centres and margin top-ups, newest
     first. The summary line carries the top-up count and the added margin so
     it is visible without opening the list. */
  function historyEvents(s, st) {
    var out = [];
    (s.topups || []).forEach(function (t) {
      out.push({
        at: t.at,
        kind: "topup",
        label: "Margin top-up",
        detail: (t.addedMarginUsd > 0 ? usd(t.addedMarginUsd, { decimals: 2 }) + " added margin" : "no new money") +
          (t.fromReserveUsd > 0 ? ", " + usd(t.fromReserveUsd, { decimals: 2 }) + " from reserve" : "") +
          ". " + (t.reason || ""),
        value: t.amountUsd,
        fresh: t.addedMarginUsd > 0
      });
    });
    (st.recentres || []).forEach(function (r) {
      out.push({
        at: r.at || r.date,
        kind: "recentre",
        label: "Re-centre",
        detail: (r.reason || "") + ". Cost " + usd(r.costUsd, { decimals: 2 }) + ".",
        value: null
      });
    });
    var openedAt = st.engine && st.engine.openedAt ? st.engine.openedAt.slice(0, 16).replace("T", " ") + " UTC" : st.openedAt;
    if (openedAt) {
      out.push({
        at: openedAt,
        kind: "open",
        label: "Opened",
        detail: "Fresh " + usd(s.config.capitalUsd) + " book.",
        value: null
      });
    }
    out.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    return out;
  }

  function bookHistoryHtml(s, st, limit) {
    var events = historyEvents(s, st);
    if (!events.length) return "";
    limit = limit || 12;
    var topups = s.topups || [];
    var added = s.addedMarginUsd || 0;
    var reserve = s.reserveToMarginUsd || 0;
    var fresh = topups.filter(function (t) { return (t.addedMarginUsd || 0) > 0; }).length;
    var summary = topups.length
      ? '<span class="warn">' + topups.length + " top-up" + (topups.length === 1 ? "" : "s") + ", " + fresh + " with new money</span>"
      : added > 0
        ? '<span class="warn">' + usd(added) + " added margin, list arrives with the next engine tick</span>"
        : "<span>no margin top-ups</span>";
    var head = topups.length
      ? '<p class="yd-calc-note warn">' + usd(added, { decimals: 2 }) + " added margin (new money) over " + fresh + " top-up" + (fresh === 1 ? "" : "s") +
        (reserve > 0 ? "; " + usd(reserve, { decimals: 2 }) + " moved from the book's own reserve first" : "") + ".</p>"
      : "";
    var rows = events.slice(0, limit).map(function (e) {
      return '<div class="yd-calc-row yd-hist-row yd-hist-row--' + e.kind + '">' +
        '<span class="yd-calc-main"><span class="yd-calc-label">' + esc(e.label) + " / " + esc(e.at) + "</span>" +
          '<small class="yd-calc-formula">' + esc(e.detail) + "</small>" +
        "</span>" +
        (e.value === null
          ? '<span class="yd-calc-val muted"></span>'
          : '<span class="yd-calc-val ' + (e.fresh ? "warn" : "") + '">' + usd(e.value, { decimals: 2 }) + "</span>") +
      "</div>";
    }).join("");
    var more = events.length > limit
      ? '<p class="yd-calc-note">' + (events.length - limit) + " older events in the engine log (" + esc(String(st.engine && st.engine.eventsFile || "event log").replace(/\\/g, "/")) + ").</p>"
      : "";
    return '<details class="yd-calc yd-history">' +
      "<summary>Book history:&nbsp;" + summary + "</summary>" +
      '<div class="yd-calc-body">' + head + '<div class="yd-calc-group">' + rows + "</div>" + more + "</div>" +
    "</details>";
  }

  function coinCardHtml(coin, opts) {
    opts = opts || {};
    var s = coin.snapshot;
    var st = coin.state;
    var c = s.config;
    var m = s.marks;
    var base = coin.symbol;
    var quote = coin.quote;
    var poolRatio = fmtRatio(m.ratio);
    var hlMark = m.hlFartUsd === undefined ? m.fartUsd : m.hlFartUsd;
    var inRange = s.inRange;
    var nearEdge = inRange && Math.min(s.toLowPct, s.toHighPct) < 0.02;
    var rangeTone = inRange ? (nearEdge ? "warn" : "good") : "crit";
    var rangeText = inRange ? "IN RANGE" : "OUT OF RANGE";
    var cut = c.autoDeleveredFromNotional;
    var engine = st.engine || null;
    var asOf = (engine && engine.lastTickAt ? engine.lastTickAt.slice(0, 16).replace("T", " ") + " UTC" : null) ||
      m.asOf || "mock";
    var lastRecent = (st.recentres || []).slice(-1)[0];
    var recentText = lastRecent ? esc(lastRecent.date) + " / " + usd(lastRecent.costUsd, { decimals: 2 }) : "None yet";
    var fees = s.feesEarnedUsd || 0;
    var il = s.currentIlUsd === null || s.currentIlUsd === undefined ? 0 : s.currentIlUsd;
    var hedge = s.short.unrealisedPnlUsd || 0;
    var axis = rangeAxisHtml(coin, s);
    // Same liquidation move the range legend used to print: short liquidation
    // price against the pool's current base price. Display only.
    var nowBaseUsd = m.ratio * m.solUsd;
    var liqMove = nowBaseUsd > 0 ? s.short.liqPrice / nowBaseUsd - 1 : null;
    var shortLine = '<p class="yd-short-line">Hyperliquid short: price ' + price(hlMark, 5) +
      ", liquidation " + price(s.short.liqPrice, 5) +
      " (" + pct(liqMove, { sign: true, decimals: 0 }) + ")</p>";
    var proj = null;
    try { proj = P.projection(st); } catch (e) { proj = null; }

    return '<article class="panel yd-coin-card" data-coin="' + esc(coin.id) + '">' +
      '<header class="yd-coin-head">' +
        "<div>" +
          '<div class="yd-coin-kicker">Orca Whirlpool + Hyperliquid ' + esc(base) + " short</div>" +
          '<h3 class="yd-coin-title">' + esc(base) + "/" + esc(quote) + " hedged LP</h3>" +
        "</div>" +
        '<div class="yd-coin-quote">' +
          '<span class="yd-label">Pool price</span>' +
          '<span class="yd-coin-priceline">' +
            '<b class="yd-coin-price">' + poolRatio + "</b>" +
            '<span class="yd-coin-unit">' + esc(base) + " / " + esc(quote) + "</span>" +
          "</span>" +
          '<span class="yd-pill yd-pill--' + rangeTone + '"><span class="yd-pill-dot" aria-hidden="true"></span>' + rangeText + "</span>" +
          ((opts.override && coin.id === opts.overrideCoinId) ||
            (opts.overrideCoinIds && opts.overrideCoinIds.indexOf(coin.id) !== -1)
            ? '<span class="paper-badge paper-badge--local">LOCAL OVERRIDE</span>' : "") +
          (cut ? '<span class="paper-badge paper-badge--delever">AUTO-DELEVERAGED</span>' : "") +
          (s.addedMarginUsd > 0 ? '<span class="paper-badge paper-badge--delever">ADDED MARGIN ' + usd(s.addedMarginUsd) + "</span>" : "") +
        "</div>" +
      "</header>" +
      '<div class="yd-marks"><span class="paper-head-note">Marks ' + esc(base) + "/" + esc(quote) + " " + poolRatio +
        " / " + esc(asOf) + "</span></div>" +
      '<div class="yd-coin-grid">' +
        '<div class="yd-coin-range">' + axis + shortLine + "</div>" +
        '<div class="yd-coin-pnl">' +
          '<div class="yd-pnl-mini">' +
            moneyInHtml(s) +
            pnlMiniRow("Realised", usd(s.realisedPnlUsd, { sign: true })) +
            pnlMiniRow("Unrealised", usd(s.unrealisedPnlUsd, { sign: true })) +
            pnlMiniRow("Net", usd(s.netPnlUsd, { sign: true }), true, pct(s.netPct, { sign: true })) +
            pnlMiniRow("Yield", pct(s.netPct, { sign: true }), false, null, s.netPct >= 0 ? "green" : "red") +
          "</div>" +
          breakdownHtml(s) +
          bookHistoryHtml(s, st) +
          '<div class="yd-stack-note">Unrealised breakdown</div>' +
          stackHtml(s) +
          contribHtml(s) +
          '<div class="yd-coin-details">' +
            "<span>Equity <b>" + usd(s.equityUsd, { decimals: 2 }) + "</b></span>" +
            "<span>Money in <b" + (s.addedMarginUsd > 0 ? ' class="warn"' : "") + ">" + usd(s.moneyInUsd, { decimals: 2 }) + "</b></span>" +
            "<span>Added margin <b" + (s.addedMarginUsd > 0 ? ' class="warn"' : "") + ">" + usd(s.addedMarginUsd, { decimals: 2 }) + "</b></span>" +
            "<span>Reserve to margin <b>" + usd(s.reserveToMarginUsd, { decimals: 2 }) + "</b></span>" +
            "<span>Fees <b>" + usd(fees, { sign: true, decimals: 2 }) + "</b></span>" +
            "<span>IL estimate <b>" + usd(il, { sign: true, decimals: 2 }) + "</b></span>" +
            "<span>Hedge / short <b>" + usd(hedge, { sign: true, decimals: 2 }) + "</b></span>" +
            "<span>Funding <b>" + (s.fundingMeta && s.fundingMeta.available !== true
              ? esc(s.fundingMeta.reason || "funding unavailable")
              : usd(s.fundingReceivedUsd || 0, { sign: true, decimals: 2 })) + "</b></span>" +
            "<span>Re-centre log <b>" + recentText + "</b></span>" +
            "<span>Below range <b>" + s.hoursBelowRange.toFixed(1) + "h / " + s.recentreTriggerHours + "h</b></span>" +
            (proj ? "<span>Projected net APR <b>" + pct(proj.netPct) + "</b></span>" : "") +
            (engine ? "<span>Engine <b>" + engine.tickMinutes + " min / " + engine.tickCount + " ticks</b></span>" : "") +
          "</div>" +
        "</div>" +
      "</div>" +
    "</article>";
  }

  function cardsHtml(input, opts) {
    opts = opts || {};
    var summary = opts.summary || summarize(input);
    return summary.coins.map(function (coin) {
      return coinCardHtml(coin, opts);
    }).join("");
  }

  function moneyInTotalsHtml(t) {
    var added = t.injectedUsd || 0;
    var out = '<div class="yd-money-in">' +
      pnlMiniRow("Money in", usd(t.moneyInUsd), false, null, added > 0 ? "warn" : "yd-neutral") +
      '<div class="yd-tile-sub' + (added > 0 ? " warn" : "") + '">' +
        (added > 0
          ? usd(t.capitalUsd) + " start + " + usd(added) + " added margin (fresh money, " + t.freshTopupCount + " top-ups)" +
            (t.reserveToMarginUsd > 0 ? "; " + usd(t.reserveToMarginUsd) + " more came from the books' own reserve" : "")
          : "No added margin: equity is start capital + net" +
            (t.reserveToMarginUsd > 0 ? "; " + usd(t.reserveToMarginUsd) + " reserve moved to margin" : "")) +
      "</div>" +
    "</div>";
    return out;
  }

  function totalsHtml(summary, opts) {
    opts = opts || {};
    var t = summary.totals;
    var started = summary.coins.length
      ? summary.coins.map(function (c) {
          return (c.state.openedAt || c.state.asOf || "").slice(0, 10);
        }).filter(Boolean).sort()[0]
      : null;
    var proj = opts.projection;
    var spark = opts.sparkHtml || "";
    var sparkNote = opts.sparkNote || "";
    var liqText = opts.liqText || "";
    return '<section class="yd-hero" aria-label="Portfolio total">' +
      '<div class="yd-tile">' +
        '<div class="yd-tile-label">Paper equity</div>' +
        '<div class="yd-tile-value">' + usd(t.equityUsd) + "</div>" +
        '<div class="yd-tile-sub">Started ' + usd(t.capitalUsd) + " across " + t.coinCount + " coin" + (t.coinCount === 1 ? "" : "s") +
          (started ? " on " + esc(started) : "") + "</div>" +
        moneyInTotalsHtml(t) +
        (spark ? '<div class="yd-spark">' + spark + "</div>" : "") +
        (sparkNote ? '<div class="yd-spark-note">' + esc(sparkNote) + "</div>" : "") +
      "</div>" +
      '<div class="yd-tile">' +
        '<div class="yd-tile-label">PnL since open / portfolio</div>' +
        '<div class="yd-pnl-mini">' +
          pnlMiniRow("Realised", usd(t.realisedPnlUsd, { sign: true })) +
          pnlMiniRow("Unrealised", usd(t.unrealisedPnlUsd, { sign: true })) +
          pnlMiniRow("Net", usd(t.netPnlUsd, { sign: true }), true, pct(t.netPct, { sign: true })) +
          pnlMiniRow("Yield", pct(t.yieldPct, { decimals: 2 }), false, null, t.yieldPct >= 0 ? "green" : "red") +
        "</div>" +
        '<div class="yd-tile-sub">Net = equity ' + usd(t.equityUsd) + " - money in " + usd(t.moneyInUsd) + "</div>" +
        '<div class="yd-tile-sub">' + t.inRangeCount + " of " + t.coinCount + " coins in range" +
          (liqText ? " / " + esc(liqText) : "") + "</div>" +
        portfolioBreakdownHtml(summary) +
      "</div>" +
      '<div class="yd-tile hero-net">' +
        '<div class="yd-tile-label">Projected net APR</div>' +
        '<div class="yd-tile-value net-figure">' + ((proj ? proj.netPct : 0) * 100).toFixed(1) +
          '<span class="pct">%</span><span class="per">/yr</span></div>' +
        '<div class="yd-tile-sub">' + usd(proj ? proj.netUsd : 0, { sign: true }) + "/yr capital-weighted across coins</div>" +
      "</div>" +
    "</section>";
  }

  /* Overlay the live snapshot marks onto a non-legacy coin entry when its
     fields are present and fresh enough. Mock mode ignores the snapshot.
     Also folds any legacy reserveUsd into marginUsd and applies the coin's
     per-coin maintenance margin (0.5 / HL max leverage) from the live max
     leverage field, with the verified per-coin fallback when the committed
     state/snapshot predates those fields. */
  var MAX_LEV_FIELD = {
    "fart-sol": "market.hlFartMaxLeverage",
    "trump-usdc": "market.hlTrumpMaxLeverage",
    "useless-sol": "market.hlUselessMaxLeverage"
  };
  var MAX_LEV_FALLBACK = { "fart-sol": 10, "trump-usdc": 10, "useless-sol": 3 };
  var SYMBOL_KEY = { FARTCOIN: "fart-sol", TRUMP: "trump-usdc", USELESS: "useless-sol" };

  function coinKey(entry) {
    if (entry && entry.id && MAX_LEV_FALLBACK[entry.id] !== undefined) return entry.id;
    if (entry && entry.symbol && SYMBOL_KEY[entry.symbol]) return SYMBOL_KEY[entry.symbol];
    return null;
  }

  function stateWithLiveMarks(entry, live, opts) {
    opts = opts || {};
    var st = clone(entry.state);
    var key = coinKey(entry);
    if (st.config && Number(st.config.reserveUsd) > 0) {
      st.config.marginUsd = st.config.marginUsd + st.config.reserveUsd;
      st.config.reserveUsd = 0;
      if (st.engine && st.engine.reserveUsd !== undefined) st.engine.reserveUsd = 0;
    }
    function applyFallbackMm() {
      var lev = key ? MAX_LEV_FALLBACK[key] : null;
      if (lev > 0) st.config.mm = 0.5 / lev;
    }
    if (opts.forceMock || !live || !live.fields || !entry.marketFields) {
      applyFallbackMm();
      return st;
    }
    var f = entry.marketFields;
    var fields = live.fields;
    function pick(keyName) {
      if (!keyName) return null;
      var rec = fields[keyName];
      if (!rec) return null;
      if (rec.status !== "live" && rec.status !== "stale") return null;
      var n = Number(rec.value);
      if (!isFinite(n) || n <= 0) return null;
      return { value: n, field: rec };
    }
    var base = pick(f.baseUsd);
    var quote = pick(f.quoteUsd);
    var hl = pick(f.hlBaseUsd);
    if (!base || !quote || !hl) {
      applyFallbackMm();
      return st;
    }
    var maxLevPath = f.hlMaxLeverage || (key ? MAX_LEV_FIELD[key] : null);
    var maxLev = pick(maxLevPath);
    var now = opts.now === undefined ? Date.now() : opts.now;
    function fresh(rec) {
      if (rec.field.status !== "live") return false;
      var t = Date.parse(rec.field.fetchedAt);
      var budget = Number(rec.field.maxAgeMs);
      if (!isFinite(t)) return false;
      if (isFinite(budget) && budget > 0 && now - t > budget) return false;
      return true;
    }
    var status = fresh(base) && fresh(quote) && fresh(hl) && (!maxLev || fresh(maxLev)) ? "live" : "stale";
    st.marks = st.marks || {};
    st.marks.fartUsd = base.value;
    st.marks.solUsd = quote.value;
    st.marks.poolFartUsd = base.value;
    st.marks.poolSolUsd = quote.value;
    st.marks.hlFartUsd = hl.value;
    var hlq = pick(f.hlQuoteUsd);
    st.marks.hlSolUsd = hlq ? hlq.value : quote.value;
    if (maxLev && maxLev.value > 0) {
      var mm = 0.5 / maxLev.value;
      if (mm > 0 && mm < 1) st.config.mm = mm;
    } else {
      applyFallbackMm();
    }
    st.marks.ratio = base.value / quote.value;
    var asOf = live.generatedAt ? String(live.generatedAt).slice(0, 16).replace("T", " ") + " UTC" : (st.marks.asOf || null);
    st.marks.asOf = asOf;
    st.marks.source = base.field.source + " + " + hl.field.source;
    st.marks.status = status;
    st.priceSource = status === "live" ? "LIVE" : "STALE";
    return st;
  }

  /* Daily portfolio marks. equityUsd and moneyInUsd sum the books that were
     running that day; netPnlUsd = equity - money in, so a top-up (which
     raises both) and a book opening later (which starts at 0 net) never show up as
     a jump. Days before a moneyInUsd field existed fall back to the book's
     capital. */
  function historyPoints(input) {
    var summary = summarize(input);
    var byDate = {};
    summary.coins.forEach(function (c) {
      var capital = c.snapshot.config.capitalUsd;
      ((c.state.history) || []).forEach(function (h) {
        if (!h || !h.date) return;
        var eq = Number(h.equityUsd) || 0;
        var mi = isFinite(Number(h.moneyInUsd)) && h.moneyInUsd !== undefined && h.moneyInUsd !== null ? Number(h.moneyInUsd) : capital;
        var d = byDate[h.date] || (byDate[h.date] = { equityUsd: 0, moneyInUsd: 0, netPnlUsd: 0 });
        d.equityUsd += eq;
        d.moneyInUsd += mi;
        d.netPnlUsd += eq - mi;
      });
    });
    return Object.keys(byDate).sort().map(function (d) {
      return { date: d, equityUsd: byDate[d].equityUsd, moneyInUsd: byDate[d].moneyInUsd, netPnlUsd: byDate[d].netPnlUsd };
    });
  }

  return {
    summarize: summarize,
    coinCardHtml: coinCardHtml,
    cardsHtml: cardsHtml,
    totalsHtml: totalsHtml,
    stateWithLiveMarks: stateWithLiveMarks,
    historyPoints: historyPoints,
    historyEvents: historyEvents,
    bookHistoryHtml: bookHistoryHtml,
    moneyInHtml: moneyInHtml,
    moneyInTotalsHtml: moneyInTotalsHtml,
    stackHtml: stackHtml,
    contribHtml: contribHtml,
    pnlMiniRow: pnlMiniRow,
    breakdownLedger: breakdownLedger,
    breakdownHtml: breakdownHtml,
    portfolioBreakdownLedger: portfolioBreakdownLedger,
    portfolioBreakdownHtml: portfolioBreakdownHtml,
    statsFromPortfolio: statsFromPortfolio,
    usd: usd,
    pct: pct,
    price: price,
    fmtRatio: fmtRatio,
    esc: esc
  };
});
