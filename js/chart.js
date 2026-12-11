/* Small dependency-free SVG chart builder. Pure functions, no DOM.
   Two charts only: PnL against price, and risk against projected return.
   Returns an SVG string that the page inserts. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.YDChart = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var C = {
    blue: "#338ced",
    green: "#0aac23",
    red: "#dc3c3d",
    amber: "#fbb315",
    muted: "#9c9c9c",
    text: "#efefef",
    grid: "rgba(255,255,255,.10)",
    band: "rgba(51,140,237,.08)"
  };

  function scale(d0, d1, r0, r1) {
    var span = d1 - d0;
    if (!isFinite(span) || span === 0) span = 1;
    return function (v) { return r0 + (v - d0) / span * (r1 - r0); };
  }

  function extent(values) {
    var lo = Infinity;
    var hi = -Infinity;
    values.forEach(function (v) {
      if (!isFinite(v)) return;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    });
    return { lo: lo, hi: hi };
  }

  function linePath(points, xs, ys) {
    if (!points.length) return "";
    return points.map(function (p, i) {
      return (i ? "L" : "M") + xs(p.x).toFixed(2) + " " + ys(p.y).toFixed(2);
    }).join(" ");
  }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function usdAxis(v) {
    var a = Math.abs(v);
    var sign = v < 0 ? "-" : v > 0 ? "+" : "";
    if (a >= 100000) return sign + "$" + (a / 1000).toFixed(0) + "k";
    if (a >= 1000) return sign + "$" + (a / 1000).toFixed(1) + "k";
    return sign + "$" + a.toFixed(0);
  }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function shortDate(iso) {
    var parts = String(iso || "").split("-");
    if (parts.length !== 3) return String(iso || "");
    return MONTHS[Number(parts[1]) - 1] + " " + Number(parts[2]);
  }

  function pctAxis(v) {
    return (v * 100).toFixed(Math.abs(v * 100) >= 10 ? 0 : 1) + "%";
  }

  function priceAxis(v) {
    return "$" + Number(v).toFixed(v < 0.1 ? 4 : v < 10 ? 3 : 2);
  }

  function frame(width, height, label) {
    return '<svg class="chart-svg" viewBox="0 0 ' + width + " " + height + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + esc(label) + '">';
  }

  // PnL against FART price. band = LP range in price terms, markers = vertical lines.
  function pnlChart(opts) {
    var points = opts.points || [];
    var width = opts.width || 720;
    var height = opts.height || 240;
    var pad = { l: 58, r: 16, t: 22, b: 30 };
    if (!points.length) {
      return frame(width, height, opts.label || "P&L chart") +
        '<text x="' + (width / 2) + '" y="' + (height / 2) + '" text-anchor="middle" fill="' + C.muted + '" font-size="11">No chart data</text></svg>';
    }
    var px = extent(points.map(function (p) { return p.price; }));
    var py = extent(points.map(function (p) { return p.pnl; }).concat([0]));
    var yPad = Math.max((py.hi - py.lo) * 0.08, 40);
    py.lo -= yPad;
    py.hi += yPad;
    var xs = scale(px.lo, px.hi, pad.l, width - pad.r);
    var ys = scale(py.lo, py.hi, height - pad.b, pad.t);
    var out = [frame(width, height, opts.label || "Projected P&L against FART price, with the LP range and liquidation marker.")];

    // LP range band
    if (opts.band && isFinite(opts.band.low) && isFinite(opts.band.high)) {
      var bx0 = xs(opts.band.low);
      var bx1 = xs(opts.band.high);
      out.push('<rect x="' + bx0.toFixed(1) + '" y="' + pad.t + '" width="' + Math.max(1, bx1 - bx0).toFixed(1) + '" height="' + (height - pad.t - pad.b) + '" fill="' + C.band + '"/>');
      out.push('<text x="' + ((bx0 + bx1) / 2).toFixed(1) + '" y="' + (pad.t - 7) + '" text-anchor="middle" fill="' + C.muted + '" font-size="8.5" letter-spacing=".08em">LP RANGE</text>');
    }

    // Horizontal grid and y labels
    for (var i = 0; i <= 4; i++) {
      var yv = py.lo + (py.hi - py.lo) * i / 4;
      var yy = ys(yv);
      out.push('<line x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (width - pad.r) + '" y2="' + yy.toFixed(1) + '" stroke="' + C.grid + '"/>');
      out.push('<text x="' + (pad.l - 7) + '" y="' + (yy + 3).toFixed(1) + '" text-anchor="end" fill="' + C.muted + '" font-size="8.5">' + usdAxis(yv) + "</text>");
    }
    // Zero line
    if (py.lo < 0 && py.hi > 0) {
      out.push('<line x1="' + pad.l + '" y1="' + ys(0).toFixed(1) + '" x2="' + (width - pad.r) + '" y2="' + ys(0).toFixed(1) + '" stroke="rgba(255,255,255,.28)" stroke-dasharray="3 3"/>');
    }

    // X ticks
    for (var j = 0; j <= 4; j++) {
      var xv = px.lo + (px.hi - px.lo) * j / 4;
      var xx = xs(xv);
      out.push('<text x="' + xx.toFixed(1) + '" y="' + (height - 9) + '" text-anchor="middle" fill="' + C.muted + '" font-size="8.5">' + priceAxis(xv) + "</text>");
    }

    // PnL line, split where liquidation changes the payoff
    var segments = [];
    var current = [];
    var flag = null;
    points.forEach(function (p) {
      var f = !!p.liquidated;
      if (flag !== null && f !== flag && current.length) {
        segments.push({ liq: flag, pts: current });
        current = [];
      }
      flag = f;
      current.push({ x: p.price, y: p.pnl });
    });
    if (current.length) segments.push({ liq: flag, pts: current });
    segments.forEach(function (seg) {
      if (seg.pts.length < 2) return;
      out.push('<path d="' + linePath(seg.pts, xs, ys) + '" fill="none" stroke="' + (seg.liq ? C.red : C.blue) + '" stroke-width="2"/>');
    });

    // Markers
    var markers = (opts.markers || []).filter(function (m) { return isFinite(m.price) && m.price >= px.lo && m.price <= px.hi; });
    markers.forEach(function (m, idx) {
      var mx = xs(m.price);
      var color = m.kind === "liq" ? C.red : m.kind === "stress" ? C.amber : m.kind === "edge" ? C.muted : C.text;
      out.push('<line x1="' + mx.toFixed(1) + '" y1="' + pad.t + '" x2="' + mx.toFixed(1) + '" y2="' + (height - pad.b) + '" stroke="' + color + '" stroke-width="1" stroke-dasharray="' + (m.kind === "current" ? "0" : "4 3") + '" opacity=".9"/>');
      var anchor = mx < pad.l + 40 ? "start" : mx > width - pad.r - 40 ? "end" : "middle";
      out.push('<text x="' + mx.toFixed(1) + '" y="' + (pad.t + 9 + (idx % 2) * 11) + '" text-anchor="' + anchor + '" fill="' + color + '" font-size="8.5" letter-spacing=".04em">' + esc(m.label) + "</text>");
    });

    out.push("</svg>");
    return out.join("");
  }

  // Risk against projected return. x = out-of-range time, y = projected net APR.
  function riskChart(opts) {
    var points = opts.points || [];
    var width = opts.width || 720;
    var height = opts.height || 220;
    var pad = { l: 58, r: 16, t: 20, b: 30 };
    if (!points.length) {
      return frame(width, height, opts.label || "Risk and return chart") +
        '<text x="' + (width / 2) + '" y="' + (height / 2) + '" text-anchor="middle" fill="' + C.muted + '" font-size="11">No chart data</text></svg>';
    }
    var rx = extent(points.map(function (p) { return p.riskPct; }).concat([0]));
    var ry = extent(points.map(function (p) { return p.netPct; }).concat([0]));
    if (rx.hi - rx.lo < 1e-9) rx.hi = rx.lo + 0.01;
    var yPad = Math.max((ry.hi - ry.lo) * 0.12, 0.005);
    ry.lo -= yPad;
    ry.hi += yPad;
    var xs = scale(rx.lo, rx.hi, pad.l, width - pad.r);
    var ys = scale(ry.lo, ry.hi, height - pad.b, pad.t);
    var out = [frame(width, height, opts.label || "Out-of-range time against projected net APR.")];

    for (var i = 0; i <= 3; i++) {
      var yv = ry.lo + (ry.hi - ry.lo) * i / 3;
      var yy = ys(yv);
      out.push('<line x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (width - pad.r) + '" y2="' + yy.toFixed(1) + '" stroke="' + C.grid + '"/>');
      out.push('<text x="' + (pad.l - 7) + '" y="' + (yy + 3).toFixed(1) + '" text-anchor="end" fill="' + C.muted + '" font-size="8.5">' + pctAxis(yv) + "</text>");
    }
    if (ry.lo < 0 && ry.hi > 0) {
      out.push('<line x1="' + pad.l + '" y1="' + ys(0).toFixed(1) + '" x2="' + (width - pad.r) + '" y2="' + ys(0).toFixed(1) + '" stroke="rgba(255,255,255,.28)" stroke-dasharray="3 3"/>');
    }
    for (var j = 0; j <= 3; j++) {
      var xv = rx.lo + (rx.hi - rx.lo) * j / 3;
      out.push('<text x="' + xs(xv).toFixed(1) + '" y="' + (height - 9) + '" text-anchor="middle" fill="' + C.muted + '" font-size="8.5">' + pctAxis(xv) + "</text>");
    }

    var pts = points.map(function (p) { return { x: p.riskPct, y: p.netPct }; });
    out.push('<path d="' + linePath(pts, xs, ys) + '" fill="none" stroke="' + C.blue + '" stroke-width="2"/>');

    if (opts.current && isFinite(opts.current.riskPct) && isFinite(opts.current.netPct)) {
      var cx = xs(opts.current.riskPct);
      var cy = ys(opts.current.netPct);
      out.push('<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="4" fill="' + C.amber + '"/>');
      out.push('<text x="' + cx.toFixed(1) + '" y="' + (cy - 9).toFixed(1) + '" text-anchor="middle" fill="' + C.amber + '" font-size="8.5" letter-spacing=".04em">CURRENT</text>');
    }

    out.push('<text x="' + (width - pad.r) + '" y="' + (height - 9) + '" text-anchor="end" fill="' + C.muted + '" font-size="8" letter-spacing=".06em">OUT-OF-RANGE TIME</text>');
    out.push("</svg>");
    return out.join("");
  }

  // Paper equity over time. Date labels, start and current marks, no smoothing.
  function equityChart(opts) {
    var points = opts.points || [];
    var width = opts.width || 720;
    var height = opts.height || 190;
    var pad = { l: 70, r: 16, t: 18, b: 28 };
    if (points.length < 2) {
      return frame(width, height, opts.label || "Paper equity curve") +
        '<text x="' + (width / 2) + '" y="' + (height / 2) + '" text-anchor="middle" fill="' + C.muted + '" font-size="11">Not enough history</text></svg>';
    }
    var vals = points.map(function (p) { return p.equityUsd; });
    var lo = Math.min.apply(null, vals);
    var hi = Math.max.apply(null, vals);
    var padY = Math.max((hi - lo) * 0.12, 40);
    lo -= padY;
    hi += padY;
    var xs = scale(0, points.length - 1, pad.l, width - pad.r);
    var ys = scale(lo, hi, height - pad.b, pad.t);
    var out = [frame(width, height, opts.label || "Paper equity curve from the mock history.")];

    for (var i = 0; i <= 3; i++) {
      var yv = lo + (hi - lo) * i / 3;
      var yy = ys(yv);
      out.push('<line x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (width - pad.r) + '" y2="' + yy.toFixed(1) + '" stroke="' + C.grid + '"/>');
      out.push('<text x="' + (pad.l - 7) + '" y="' + (yy + 3).toFixed(1) + '" text-anchor="end" fill="' + C.muted + '" font-size="8.5">' + usdAxis(yv) + "</text>");
    }
    for (var j = 0; j <= 4; j++) {
      var idx = Math.round((points.length - 1) * j / 4);
      var d = shortDate(points[idx].date);
      out.push('<text x="' + xs(idx).toFixed(1) + '" y="' + (height - 9) + '" text-anchor="' + (j === 0 ? "start" : j === 4 ? "end" : "middle") + '" fill="' + C.muted + '" font-size="8.5">' + esc(d) + "</text>");
    }

    var pts = points.map(function (p, idx) { return { x: idx, y: p.equityUsd }; });
    out.push('<path d="' + linePath(pts, xs, ys) + '" fill="none" stroke="' + C.blue + '" stroke-width="2"/>');

    var last = points[points.length - 1];
    out.push('<circle cx="' + xs(points.length - 1).toFixed(1) + '" cy="' + ys(last.equityUsd).toFixed(1) + '" r="3" fill="' + (last.equityUsd >= points[0].equityUsd ? C.green : C.red) + '"/>');
    out.push('<text x="' + (width - pad.r) + '" y="' + (pad.t + 9) + '" text-anchor="end" fill="' + C.muted + '" font-size="8" letter-spacing=".06em">PAPER / MOCK HISTORY</text>');
    out.push("</svg>");
    return out.join("");
  }

  return {
    COLORS: C,
    scale: scale,
    linePath: linePath,
    pnlChart: pnlChart,
    riskChart: riskChart,
    equityChart: equityChart,
    usdAxis: usdAxis,
    pctAxis: pctAxis,
    priceAxis: priceAxis
  };
});
