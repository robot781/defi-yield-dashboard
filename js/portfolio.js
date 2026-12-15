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
    var sign = opts.sign && n > 0 ? "+" : "";
    var abs = Math.abs(n);
    var digits = opts.decimals === undefined ? 0 : opts.decimals;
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
        "</div>" +
      "</header>" +
      '<div class="yd-marks"><span class="paper-head-note">Marks ' + esc(base) + "/" + esc(quote) + " " + poolRatio +
        " / " + esc(asOf) + "</span></div>" +
      '<div class="yd-coin-grid">' +
        '<div class="yd-coin-range">' + axis + shortLine + "</div>" +
        '<div class="yd-coin-pnl">' +
          '<div class="yd-pnl-mini">' +
            pnlMiniRow("Realised", usd(s.realisedPnlUsd, { sign: true })) +
            pnlMiniRow("Unrealised", usd(s.unrealisedPnlUsd, { sign: true })) +
            pnlMiniRow("Net", usd(s.netPnlUsd, { sign: true }), true, pct(s.netPct, { sign: true })) +
            pnlMiniRow("Yield", pct(s.netPct, { sign: true }), false, null, s.netPct >= 0 ? "green" : "red") +
          "</div>" +
          '<div class="yd-stack-note">Unrealised breakdown</div>' +
          stackHtml(s) +
          contribHtml(s) +
          '<div class="yd-coin-details">' +
            "<span>Equity <b>" + usd(s.equityUsd, { decimals: 2 }) + "</b></span>" +
            "<span>Fees <b>" + usd(fees, { sign: true, decimals: 2 }) + "</b></span>" +
            "<span>IL estimate <b>" + usd(il, { sign: true, decimals: 2 }) + "</b></span>" +
            "<span>Hedge / short <b>" + usd(hedge, { sign: true, decimals: 2 }) + "</b></span>" +
            "<span>Funding <b>" + usd(s.fundingReceivedUsd || 0, { sign: true, decimals: 2 }) + "</b></span>" +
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
        '<div class="yd-tile-sub">' + t.inRangeCount + " of " + t.coinCount + " coins in range" +
          (liqText ? " / " + esc(liqText) : "") + "</div>" +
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

  function historyPoints(input) {
    var summary = summarize(input);
    var byDate = {};
    summary.coins.forEach(function (c) {
      ((c.state.history) || []).forEach(function (h) {
        if (!h || !h.date) return;
        byDate[h.date] = (byDate[h.date] || 0) + (Number(h.equityUsd) || 0);
      });
    });
    return Object.keys(byDate).sort().map(function (d) { return { date: d, equityUsd: byDate[d] }; });
  }

  return {
    summarize: summarize,
    coinCardHtml: coinCardHtml,
    cardsHtml: cardsHtml,
    totalsHtml: totalsHtml,
    stateWithLiveMarks: stateWithLiveMarks,
    historyPoints: historyPoints,
    stackHtml: stackHtml,
    contribHtml: contribHtml,
    pnlMiniRow: pnlMiniRow,
    usd: usd,
    pct: pct,
    price: price,
    fmtRatio: fmtRatio,
    esc: esc
  };
});
