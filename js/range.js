/* Orca-style range desk: math and markup. Pure functions, no DOM, no fetch.
   Ratios are FART price / SOL price. Prices are FART in USD.
   The panel is deliberately light: HTML and CSS bars from precomputed values.
   No canvas, no chart library, no polling. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.YDRange = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var PRESETS = [
    { id: "jakub", label: "Jakub -2 / +8", lowerPct: 2, upperPct: 8, note: "Jakub's live rule" },
    { id: "pm2", label: "±2%", lowerPct: 2, upperPct: 2, note: "Narrow" },
    { id: "pm5", label: "±5%", lowerPct: 5, upperPct: 5, note: "Medium" },
    { id: "pm10", label: "±10%", lowerPct: 10, upperPct: 10, note: "Wide" },
    { id: "wide", label: "-10 / +20", lowerPct: 10, upperPct: 20, note: "Widest the lab allows" }
  ];

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  function finite(n) { return typeof n === "number" && isFinite(n); }

  function inRange(value, low, high) {
    return finite(value) && finite(low) && finite(high) && value > low && value < high;
  }

  function pctOf(value, min, max) {
    if (!finite(value) || !finite(min) || !finite(max) || max <= min) return 0;
    return clamp((value - min) / (max - min) * 100, 0, 100);
  }

  // In-range flag plus the distance to the nearest band edge, in the same
  // wording the paper cards already use.
  function status(ratio, low, high) {
    if (!finite(ratio) || !finite(low) || !finite(high) || low <= 0 || high <= low || ratio <= 0) {
      return { inRange: false, side: "unknown", edgePct: null, text: "n/a", nearEdge: false };
    }
    var inside = inRange(ratio, low, high);
    var side = inside ? "in" : ratio <= low ? "low" : "high";
    var edgePct = inside ? ratio / low - 1 : side === "low" ? 1 - ratio / low : ratio / high - 1;
    var text = inside
      ? (edgePct * 100).toFixed(1) + "% above low"
      : side === "low"
        ? (edgePct * 100).toFixed(1) + "% below low"
        : (edgePct * 100).toFixed(1) + "% above high";
    var nearEdge = inside && Math.min(ratio / low - 1, high / ratio - 1) < 0.02;
    return { inRange: inside, side: side, edgePct: edgePct, text: text, nearEdge: nearEdge };
  }

  function rangeFromWidths(entryRatio, lowerPct, upperPct) {
    return {
      low: entryRatio * (1 - lowerPct / 100),
      high: entryRatio * (1 + upperPct / 100)
    };
  }

  function widthsFromRange(entryRatio, low, high) {
    return {
      lowerPct: (1 - low / entryRatio) * 100,
      upperPct: (high / entryRatio - 1) * 100
    };
  }

  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }

  // A readable window anchored to the paper entry, not to the selected band.
  // Anchoring the padding to the band made every preset draw the same width.
  // The fixed +/-25% window covers the lab's full control range, so presets
  // visibly change the band and the handles can reach their bounds. If the
  // current price or a range edge sits outside, the window grows to include it.
  function axisWindow(low, high, now, entry) {
    var anchor = finite(entry) && entry > 0 ? entry : now;
    if (!finite(anchor) || anchor <= 0) anchor = Math.max(finite(low) ? low : 1e-9, finite(high) ? high : 1e-9, finite(now) ? now : 1e-9, 1e-9);
    var l = finite(low) ? low : anchor;
    var h = finite(high) ? high : anchor;
    var n = finite(now) ? now : anchor;
    var lo = Math.min(anchor * 0.75, l, h, n);
    var hi = Math.max(anchor * 1.25, l, h, n);
    var pad = Math.max(anchor * 0.01, (hi - lo) * 0.01, 1e-12);
    return { min: lo - pad, max: hi + pad };
  }

  function fmtPrice(v) {
    if (!finite(v)) return "n/a";
    var digits = Math.abs(v) < 10 ? 3 : 2;
    return "$" + Number(v).toFixed(digits);
  }

  function groupInt(s) {
    var parts = String(s).split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return parts.join(".");
  }

  // Default pair direction is always base/quote (FARTCOIN / SOL, USELESS / SOL,
  // TRUMP / USDC). No automatic flip: the head toggle is the only way to show
  // the inverted SOL / FARTCOIN reading. Display only.
  function autoQuote() {
    return "fart-sol";
  }

  function normalizeQuote(quote, ratio) {
    return quote === "sol-fart" || quote === "fart-sol" ? quote : autoQuote(ratio);
  }

  function fmtQuote(ratio, quote) {
    if (!finite(ratio) || ratio <= 0) return "n/a";
    if (quote === "sol-fart") return groupInt((1 / ratio).toFixed(2));
    return Number(ratio).toFixed(6);
  }

  function quoteUnit(quote, baseSymbol, quoteSymbol) {
    var base = baseSymbol || "FART";
    var quoteLabel = quoteSymbol || "SOL";
    return quote === "sol-fart" ? quoteLabel + " / " + base : base + " / " + quoteLabel;
  }

  function pairText(ratio, quote, baseSymbol, quoteSymbol) {
    return fmtQuote(ratio, quote) + " " + quoteUnit(quote, baseSymbol, quoteSymbol);
  }

  function fmtUsd(n, decimals) {
    if (!finite(n)) return "n/a";
    var d = decimals === undefined ? 2 : decimals;
    var body = Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
    return (n < 0 ? "-$" : "$") + body;
  }

  function fmtPct(n, decimals) {
    if (!finite(n)) return "n/a";
    return (n * 100).toFixed(decimals === undefined ? 1 : decimals) + "%";
  }

  function fmtSignedPct(n, decimals) {
    if (!finite(n)) return "n/a";
    return (n >= 0 ? "+" : "") + (n * 100).toFixed(decimals === undefined ? 1 : decimals) + "%";
  }

  // One step of the price inputs. Rounded to avoid floating-point dust in the
  // control values and the URL-less state that follows them.
  function stepPrice(price, direction, step) {
    var s = finite(step) && step > 0 ? step : 0.0001;
    if (!finite(price)) return s;
    var next = Number((price + (direction < 0 ? -s : s)).toFixed(6));
    return next > 0 ? next : s;
  }

  function esc(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function tag(text, kind) {
    return '<span class="tag tag-' + kind + '">' + esc(text) + "</span>";
  }

  function widthText(lower, upper) {
    if (!finite(lower) || !finite(upper)) return "Selected range";
    return "-" + Number(lower).toFixed(1) + "% / +" + Number(upper).toFixed(1) + "%";
  }

  function insideWindow(value, win) {
    return finite(value) && value >= win.min && value <= win.max;
  }

  function headHtml(o, st) {
    var nowPrice = o.now * o.solUsd;
    var base = o.baseSymbol || "FART";
    var quoteSymbol = o.quoteSymbol || "SOL";
    var dir = normalizeQuote(o.quote, o.now);
    var badge = st.inRange
      ? tag("IN RANGE", st.nearEdge ? "warn" : "good")
      : tag("OUT OF RANGE", "crit");
    var other = dir === "sol-fart" ? "fart-sol" : "sol-fart";
    // Quote display shows the pool price in base/quote units only. The USD
    // token price belongs to the Hyperliquid short, not the LP range.
    var current = o.quotePrices
      ? '<b class="rp-current-price">' + fmtQuote(o.now, dir) + "</b>" +
        '<span class="rp-current-ratio">' + quoteUnit(dir, base, quoteSymbol) + "</span>"
      : '<b class="rp-current-price">' + fmtPrice(nowPrice) + "</b>" +
        '<span class="rp-current-ratio"><b>' + fmtQuote(o.now, dir) + "</b> " + quoteUnit(dir, base, quoteSymbol) + "</span>";
    return '<div class="rp-head">' +
      '<div class="rp-state">' + badge + '<span class="rp-state-text">' + esc(st.text) + "</span></div>" +
      '<div class="rp-current">' +
        '<span class="rp-current-label">' + esc(base) + ' price</span>' +
        current +
        '<button class="rp-toggle" type="button" data-quote-toggle aria-label="Switch the quote direction">Show ' + quoteUnit(other, base, quoteSymbol) + "</button>" +
      "</div>" +
    "</div>";
  }

  function axisHtml(o, st) {
    var sol = o.solUsd;
    var lowPrice = o.low * sol;
    var highPrice = o.high * sol;
    var nowPrice = o.now * sol;
    var baseSym = o.baseSymbol || "FART";
    var quoteSym = o.quoteSymbol || "SOL";
    var dir = normalizeQuote(o.quote, o.now);
    var win = o.window || axisWindow(lowPrice, highPrice, nowPrice, finite(o.entry) ? o.entry * sol : null);
    var lowP = pctOf(lowPrice, win.min, win.max);
    var highP = pctOf(highPrice, win.min, win.max);
    var nowP = pctOf(nowPrice, win.min, win.max);
    var bandLeft = Math.min(lowP, highP);
    var bandWidth = Math.min(100 - bandLeft, Math.max(1.2, Math.abs(highP - lowP)));

    // quotePrices replaces every pool token USD price on the axis with the
    // base/quote ratio. The short liquidation stays in USD because the
    // Hyperliquid short is a USD-margined contract.
    var quotePrices = o.quotePrices === true;
    var rangeLowText = quotePrices ? fmtQuote(o.low, dir) : fmtPrice(lowPrice);
    var rangeHighText = quotePrices ? fmtQuote(o.high, dir) : fmtPrice(highPrice);
    var rangeUnitText = quoteUnit(dir, baseSym, quoteSym);

    var marks = [];

    var paperDiffers = o.paper && finite(o.paper.low) && finite(o.paper.high) &&
      (Math.abs(o.paper.low - o.low) > 1e-12 || Math.abs(o.paper.high - o.high) > 1e-12);
    var paperVisible = paperDiffers && insideWindow(o.paper.low * sol, win) && insideWindow(o.paper.high * sol, win);
    if (paperVisible) {
      var pl = pctOf(o.paper.low * sol, win.min, win.max);
      var ph = pctOf(o.paper.high * sol, win.min, win.max);
      var pLeft = Math.min(pl, ph);
      var pWidth = Math.min(100 - pLeft, Math.max(0.8, Math.abs(ph - pl)));
      marks.push('<span class="rp-paper-band" style="left:' + pLeft.toFixed(2) + "%;width:" + pWidth.toFixed(2) + '%" aria-hidden="true"></span>');
    }

    var entryPrice = finite(o.entry) ? o.entry * sol : null;
    var entryInWindow = insideWindow(entryPrice, win);
    var entryP = entryInWindow ? pctOf(entryPrice, win.min, win.max) : null;
    if (entryInWindow) {
      // Quote-mode tags carry the pair name and are wider than the old USD
      // tags, so they need more room before clamping to the axis edge.
      var edgePct = quotePrices ? 26 : 14;
      var entryEdge = entryP < edgePct ? " rp-entry--left" : entryP > 100 - edgePct ? " rp-entry--right" : "";
      marks.push('<span class="rp-mark rp-mark--entry' + entryEdge + '" style="left:' + entryP.toFixed(2) + '%" aria-hidden="true">' +
        '<span class="rp-entry-tag">Entry ' + (quotePrices ? pairText(o.entry, dir, baseSym, quoteSym) : fmtPrice(entryPrice)) + "</span></span>");
    }

    var allRecentres = (o.recentres || []).filter(function (r) {
      return r && finite(r.ratio);
    });
    var recentres = allRecentres.filter(function (r) { return insideWindow(r.ratio * sol, win); });
    var offAxisRecentres = allRecentres.length - recentres.length;
    recentres.forEach(function (r) {
      marks.push('<span class="rp-mark rp-mark--recentre" style="left:' + pctOf(r.ratio * sol, win.min, win.max).toFixed(2) + '%" title="' +
        esc((r.date || "Re-centre") + " at " + (quotePrices ? pairText(r.ratio, dir, baseSym, quoteSym) : fmtPrice(r.ratio * sol))) + '" aria-hidden="true"></span>');
    });

    var liqInWindow = finite(o.liqPrice) && insideWindow(o.liqPrice, win);
    if (liqInWindow) {
      var liqP = pctOf(o.liqPrice, win.min, win.max);
      // Quote mode keeps a thin marker on the pool axis, converted to the
      // base/quote ratio; the short's USD price and liquidation move to the
      // card's one-line short summary below the bar. The label sits outside
      // the bar on its own row so no text is ever drawn over the fill or the
      // NOW marker. It anchors to the marker and only flips to an edge-aligned
      // side when a centered label would leave the axis.
      var liqLabel = quotePrices
        ? "Short liq " + esc(pairText(o.liqPrice / sol, dir, baseSym, quoteSym))
        : "Short liq " + fmtPrice(o.liqPrice);
      var liqEdgePct = 34;
      var liqSide = liqP < liqEdgePct ? " rp-mark-label--right" : liqP > 100 - liqEdgePct ? " rp-mark-label--left" : "";
      marks.push('<span class="rp-mark rp-mark--liq" style="left:' + liqP.toFixed(2) + '%" aria-hidden="true">' +
        '<span class="rp-mark-label' + liqSide + '">' + liqLabel + "</span></span>");
    }

    if (finite(o.triggerHours)) {
      marks.push('<span class="rp-flag" style="left:' + lowP.toFixed(2) + '%" title="' +
        esc("Re-centre after " + o.triggerHours + " consecutive hours below the range") + '">' + o.triggerHours + "h</span>");
    }

    if (o.interactive) {
      function handle(edge, pct, price, ratio) {
        var value = esc(quotePrices
          ? pairText(ratio, dir, baseSym, quoteSym)
          : fmtPrice(price) + " (" + pairText(ratio, dir, baseSym, quoteSym) + ")");
        var valMin = quotePrices ? win.min / sol : win.min;
        var valMax = quotePrices ? win.max / sol : win.max;
        var valNow = quotePrices ? ratio : price;
        return '<span class="rp-handle rp-handle--' + edge + '" role="slider" tabindex="0" data-edge="' + edge + '"' +
          ' aria-orientation="horizontal" aria-label="Range ' + edge + ' price"' +
          ' aria-valuemin="' + valMin.toFixed(6) + '" aria-valuemax="' + valMax.toFixed(6) + '"' +
          ' aria-valuenow="' + valNow.toFixed(6) + '" aria-valuetext="' + value + '"' +
          ' style="left:' + pct.toFixed(2) + '%"></span>';
      }
      marks.push(handle("low", lowP, lowPrice, o.low));
      marks.push(handle("high", highP, highPrice, o.high));
    }

    var legend = [];
    // The overview prints the width above the axis and tags NOW and Entry
    // directly on the axis, so the compact legend only explains markers that
    // carry no visible label.
    if (!o.compactLegend) {
      legend.push('<span><i class="rp-swatch rp-swatch--band"></i>' + widthText(o.lowerWidthPct, o.upperWidthPct) + "</span>");
    }
    if (paperDiffers) {
      legend.push('<span><i class="rp-swatch rp-swatch--paper"></i>Paper band' + (paperVisible ? "" : " (off axis)") + "</span>");
    }
    if (!o.compactLegend) {
      legend.push('<span><i class="rp-swatch rp-swatch--now"></i>Now</span>');
    }
    if (finite(o.triggerHours) || o.triggerLabel) {
      legend.push('<span><i class="rp-swatch rp-swatch--recentre"></i>' +
        esc(o.triggerLabel || (o.triggerHours + "h below re-centres")) + "</span>");
    }
    if (allRecentres.length) {
      legend.push("<span>" + allRecentres.length + " past re-centre" + (allRecentres.length === 1 ? "" : "s") +
        (offAxisRecentres ? " (" + offAxisRecentres + " off axis)" : "") + "</span>");
    }

    if (finite(o.liqPrice) && !quotePrices) {
      var liqMove = nowPrice > 0 ? o.liqPrice / nowPrice - 1 : null;
      if (liqInWindow) {
        legend.push('<span class="red"><i class="rp-swatch rp-swatch--liq"></i>HL short liq ' + fmtPrice(o.liqPrice) + " (" + fmtSignedPct(liqMove, 0) + ")</span>");
      } else {
        legend.push('<span class="red"><i class="rp-swatch rp-swatch--liq"></i>HL short liq ' + fmtPrice(o.liqPrice) + " (" + fmtSignedPct(liqMove, 0) +
          ", " + (o.liqPrice > nowPrice ? "above" : "below") + " the axis)</span>");
      }
    }

    var aria = quotePrices
      ? "Selected range " + pairText(o.low, dir, baseSym, quoteSym) + " to " + pairText(o.high, dir, baseSym, quoteSym) +
        " (" + widthText(o.lowerWidthPct, o.upperWidthPct) + "). " + baseSym + " price now " +
        pairText(o.now, dir, baseSym, quoteSym) + ", " + st.text + "."
      : "Selected range " + fmtPrice(lowPrice) + " to " + fmtPrice(highPrice) +
        " (" + pairText(o.low, dir, baseSym, quoteSym) + " to " + pairText(o.high, dir, baseSym, quoteSym) +
        ", " + widthText(o.lowerWidthPct, o.upperWidthPct) + "). " + baseSym + " price now " + fmtPrice(nowPrice) +
        " (" + pairText(o.now, dir, baseSym, quoteSym) + "), " + st.text + ".";
    aria += (finite(o.triggerHours) || o.triggerLabel ? " " + (o.triggerLabel || (o.triggerHours + "h below re-centres")) + "." : "") +
      (finite(o.liqPrice)
        ? (quotePrices
          ? " Hyperliquid short liquidation at " + pairText(o.liqPrice / sol, dir, baseSym, quoteSym) + "."
          : " Hyperliquid short liquidation at " + fmtPrice(o.liqPrice) + ".")
        : "");

    // Read-only overview: fill the part of the band already travelled, so the
    // price position is a shape, not a number to decode.
    var occupancy = "";
    if (o.showOccupancy && st.inRange && nowP > bandLeft && nowP < bandLeft + bandWidth) {
      occupancy = '<span class="rp-fill" style="left:' + bandLeft.toFixed(2) + "%;width:" +
        (nowP - bandLeft).toFixed(2) + '%" aria-hidden="true"></span>';
    }

    // The corridor between the range high and the liquidation wall is the
    // part of the price axis where the short is still alive. Shade it so the
    // risk reads before the numbers.
    var liqZone = "";
    if (o.showLiqZone && finite(o.liqPrice) && o.liqPrice > highPrice && insideWindow(o.liqPrice, win)) {
      var liqP = pctOf(o.liqPrice, win.min, win.max);
      liqZone = '<span class="rp-liq-zone" style="left:' + highP.toFixed(2) + "%;width:" +
        Math.max(0, liqP - highP).toFixed(2) + '%" aria-hidden="true"></span>';
    }

    // Range low/high blocks sit above the band edges they mark, anchored at
    // their exact axis position. Each block grows away from the band edge
    // into whichever side has room (30% of the axis), so it stays attached to
    // its tick without clipping or crossing the other label. This replaces
    // the old row of arbitrary window ticks floating above the chart.
    var lowGrowLeft = lowP >= 30;
    var highGrowRight = highP <= 70;
    var lowPos = "left:" + lowP.toFixed(2) + "%;";
    var highPos = "left:" + highP.toFixed(2) + "%;";
    var nowEdge = nowP < edgePct ? " rp-now--left" : nowP > 100 - edgePct ? " rp-now--right" : "";

    return '<div class="rp-limits">' +
        '<span class="rp-limits-mid">' + widthText(o.lowerWidthPct, o.upperWidthPct) + "</span>" +
        '<div class="rp-limits-track">' +
          '<span class="rp-limit rp-limit--low' + (lowGrowLeft ? "" : " rp-limit--clamped") + '" style="' + lowPos + '">' +
            '<span class="rp-limit-label">Range low</span><b>' + rangeLowText + "</b>" +
            '<span class="rp-limit-sub" title="' + esc(pairText(o.low, dir, baseSym, quoteSym)) + '">' +
              (quotePrices ? esc(rangeUnitText) : pairText(o.low, dir, baseSym, quoteSym)) + "</span></span>" +
          '<span class="rp-limit rp-limit--right' + (highGrowRight ? "" : " rp-limit--high-clamped") + '" style="' + highPos + '">' +
            '<span class="rp-limit-label">Range high</span><b>' + rangeHighText + "</b>" +
            '<span class="rp-limit-sub" title="' + esc(pairText(o.high, dir, baseSym, quoteSym)) + '">' +
              (quotePrices ? esc(rangeUnitText) : pairText(o.high, dir, baseSym, quoteSym)) + "</span></span>" +
        "</div>" +
      "</div>" +
      '<div class="rp-axis"' + (o.axisId === null ? "" : ' id="' + (o.axisId || "range-axis") + '"') +
        (o.interactive ? ' role="group"' : ' role="img"') + ' aria-label="' + esc(aria) + '">' +
        '<span class="rp-band" style="left:' + bandLeft.toFixed(2) + "%;width:" + bandWidth.toFixed(2) + '%"></span>' +
        liqZone +
        occupancy +
        marks.join("") +
        '<span class="rp-now' + nowEdge + '" style="left:' + nowP.toFixed(2) + '%"><span class="rp-now-tag">NOW ' +
          (quotePrices ? pairText(o.now, dir, baseSym, quoteSym) : fmtPrice(nowPrice)) + "</span></span>" +
      "</div>" +
      '<div class="rp-legend">' + legend.join("") + "</div>";
  }

  function cell(label, value, sub, kind) {
    return '<div class="rp-pos-cell"><span>' + esc(label) + "</span><b" + (kind ? ' class="' + kind + '"' : "") + ">" + value + "</b>" +
      (sub ? "<small>" + esc(sub) + "</small>" : "") + "</div>";
  }

  function stripHtml(o) {
    var fart = finite(o.fartPct) ? Math.round(o.fartPct * 100) : null;
    var sol = finite(o.solPct) ? Math.round(o.solPct * 100) : null;
    var base = o.baseSymbol || "FART";
    var quoteSymbol = o.quoteSymbol || "SOL";
    var cells = [];
    cells.push(cell(o.depositLabel || "Deposit now", fart !== null && sol !== null ? fart + " / " + sol : "n/a",
      fart !== null && sol !== null ? base + " / " + quoteSymbol : "composition unavailable"));
    cells.push(cell(o.feesLabel || "Uncollected fees", fmtUsd(o.feesUsd), o.feesSub || "paper, not compounded"));
    cells.push(cell("Est. net APR", fmtPct(o.netApr), o.aprSub || "after modelled costs"));
    cells.push(cell("Hedge cover", fmtPct(o.hedgeCover, 0), "vs the " + base + " leg"));
    cells.push(cell("HL liq distance", finite(o.liqDistance) ? fmtSignedPct(o.liqDistance, 1) : "n/a", "from now", "red"));

    var split = "";
    if (fart !== null && sol !== null) {
      split = '<div class="rp-split-row">' +
        '<span class="rp-split-label">Deposit</span>' +
        '<div class="rp-split" role="img" aria-label="Deposit split ' + fart + " percent " + base + ", " + sol + " percent " + quoteSymbol + '">' +
          '<span class="rp-split-fart" style="width:' + fart + '%"></span>' +
          '<span class="rp-split-sol" style="width:' + sol + '%"></span>' +
        "</div>" +
        '<span class="rp-split-values"><b>' + fart + "%</b> " + esc(base) + " / <b>" + sol + "%</b> " + esc(quoteSymbol) + "</span>" +
      "</div>";
    }

    return (o.stripTitle ? '<div class="rp-strip-title">' + esc(o.stripTitle) + "</div>" : "") +
      '<div class="rp-position">' + cells.join("") + "</div>" + split;
  }

  function stepper(edge, label, price) {
    var id = "rp-" + edge;
    var value = finite(price) ? String(Number(price.toFixed(6))) : "";
    return '<div class="rp-field">' +
      '<label for="' + id + '">' + esc(label) + "</label>" +
      '<div class="rp-stepper">' +
        '<button class="rp-step" type="button" data-step="' + edge + ':-1" aria-label="Lower the ' + edge + ' price">-</button>' +
        '<input class="rp-input" id="' + id + '" type="number" inputmode="decimal" step="0.0001" min="0" value="' + value + '">' +
        '<button class="rp-step" type="button" data-step="' + edge + ':1" aria-label="Raise the ' + edge + ' price">+</button>' +
      "</div>" +
    "</div>";
  }

  function controlsHtml(o) {
    return '<div class="rp-controls">' +
      stepper("low", "Min price", o.low * o.solUsd) +
      stepper("high", "Max price", o.high * o.solUsd) +
      '<p class="rp-controls-note">The lab range stays anchored to the paper entry: a low below it and a high above it. Drag a handle, step a price, or use a preset.</p>' +
    "</div>";
  }

  function presetsHtml(o) {
    return '<div class="rp-presets" role="group" aria-label="Range presets">' +
      '<span class="rp-presets-label">Presets</span>' +
      PRESETS.map(function (p) {
        var active = finite(o.lowerWidthPct) && finite(o.upperWidthPct) &&
          Math.abs(o.lowerWidthPct - p.lowerPct) < 0.051 && Math.abs(o.upperWidthPct - p.upperPct) < 0.051;
        return '<button class="rp-chip' + (active ? " is-active" : "") + '" type="button" data-range-preset="' + p.id + '"' +
          ' aria-pressed="' + (active ? "true" : "false") + '" title="' + esc(p.note) + '">' + esc(p.label) + "</button>";
      }).join("") +
    "</div>";
  }

  function noteHtml(note) {
    return '<p class="rp-note">' + esc(note ||
      "Liquidity by tick needs the position NFT and on-chain tick arrays, so this is the selected band and its event markers, not a depth histogram.") + "</p>";
  }

  function deskHtml(o) {
    o = o || {};
    if (!finite(o.low) || !finite(o.high) || !finite(o.now) || !finite(o.solUsd) || o.solUsd <= 0) {
      return '<p class="rp-empty">Range data unavailable.</p>';
    }
    var st = status(o.now, o.low, o.high);
    var ctx = {
      low: o.low,
      high: o.high,
      now: o.now,
      entry: o.entry,
      solUsd: o.solUsd,
      quote: normalizeQuote(o.quote, o.now),
      baseSymbol: o.baseSymbol || "FART",
      quoteSymbol: o.quoteSymbol || "SOL",
      window: o.window || axisWindow(o.low * o.solUsd, o.high * o.solUsd, o.now * o.solUsd, finite(o.entry) ? o.entry * o.solUsd : null),
      lowerWidthPct: o.lowerWidthPct,
      upperWidthPct: o.upperWidthPct,
      paper: o.paper,
      liqPrice: o.liqPrice,
      triggerHours: o.triggerHours,
      triggerLabel: o.triggerLabel,
      axisId: o.axisId,
      recentres: o.recentres,
      quotePrices: !!o.quotePrices,
      compactLegend: !!o.compactLegend,
      showOccupancy: !!o.showOccupancy,
      showLiqZone: !!o.showLiqZone,
      interactive: !!o.interactive,
      fartPct: o.fartPct,
      solPct: o.solPct,
      feesUsd: o.feesUsd,
      netApr: o.netApr,
      hedgeCover: o.hedgeCover,
      liqDistance: o.liqDistance,
      stripTitle: o.stripTitle,
      depositLabel: o.depositLabel,
      feesLabel: o.feesLabel,
      feesSub: o.feesSub,
      aprSub: o.aprSub
    };
    return '<div class="rp" data-quote="' + ctx.quote + '">' +
      headHtml(ctx, st) +
      axisHtml(ctx, st) +
      (o.interactive ? controlsHtml(ctx) : "") +
      (o.showPresets ? presetsHtml(ctx) : "") +
      stripHtml(ctx) +
      noteHtml(o.note) +
    "</div>";
  }

  return {
    PRESETS: PRESETS,
    clamp: clamp,
    inRange: inRange,
    pctOf: pctOf,
    status: status,
    rangeFromWidths: rangeFromWidths,
    widthsFromRange: widthsFromRange,
    presetById: presetById,
    axisWindow: axisWindow,
    fmtPrice: fmtPrice,
    fmtQuote: fmtQuote,
    quoteUnit: quoteUnit,
    autoQuote: autoQuote,
    normalizeQuote: normalizeQuote,
    pairText: pairText,
    fmtUsd: fmtUsd,
    fmtPct: fmtPct,
    fmtSignedPct: fmtSignedPct,
    stepPrice: stepPrice,
    deskHtml: deskHtml,
    axisHtml: function (o) {
      o = o || {};
      var st = status(o.now, o.low, o.high);
      var ctx = {
        low: o.low, high: o.high, now: o.now, entry: o.entry, solUsd: o.solUsd,
        quote: normalizeQuote(o.quote, o.now),
        baseSymbol: o.baseSymbol || "FART",
        quoteSymbol: o.quoteSymbol || "SOL",
        window: o.window || axisWindow(o.low * o.solUsd, o.high * o.solUsd, o.now * o.solUsd, finite(o.entry) ? o.entry * o.solUsd : null),
        lowerWidthPct: o.lowerWidthPct, upperWidthPct: o.upperWidthPct,
        paper: o.paper, liqPrice: o.liqPrice, triggerHours: o.triggerHours,
        triggerLabel: o.triggerLabel, axisId: o.axisId,
        recentres: o.recentres, quotePrices: !!o.quotePrices, compactLegend: !!o.compactLegend,
        showOccupancy: !!o.showOccupancy, showLiqZone: !!o.showLiqZone,
        interactive: false
      };
      if (!finite(ctx.low) || !finite(ctx.high) || !finite(ctx.now) || !finite(ctx.solUsd) || ctx.solUsd <= 0) {
        return '<p class="rp-empty">Range data unavailable.</p>';
      }
      return axisHtml(ctx, st);
    }
  };
});
