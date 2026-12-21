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

  // Equity moves in tens of dollars on a $15k book. One decimal of a "k"
  // collapses several gridlines onto the same label, so a narrow span gets
  // whole dollars and a mid span gets two decimals.
  function equityTick(v, span) {
    var a = Math.abs(v);
    var sign = v < 0 ? "-" : "";
    if (span < 500) return sign + "$" + Math.round(a).toLocaleString("en-US");
    if (span < 5000) return sign + "$" + (a / 1000).toFixed(2) + "k";
    return usdAxis(v);
  }

  // Five labels over three points used to repeat dates and overlap the text.
  // Pick at most one label per point and keep the ends.
  function dateIndexes(count, max) {
    if (count <= max) {
      var all = [];
      for (var i = 0; i < count; i++) all.push(i);
      return all;
    }
    var out = [];
    for (var j = 0; j < max; j++) out.push(Math.round((count - 1) * j / (max - 1)));
    return out.filter(function (v, idx) { return out.indexOf(v) === idx; });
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
    return "$" + Number(v).toFixed(Math.abs(v) < 10 ? 3 : 2);
  }

  function frame(width, height, label) {
    return '<svg class="chart-svg" viewBox="0 0 ' + width + " " + height + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + esc(label) + '">';
  }

  // PnL against FART price. band = LP range in price terms, markers = vertical lines.
  function pnlChart(opts) {
    var points = opts.points || [];
    var width = opts.width || 720;
    var height = opts.height || 240;
    var pad = { l: 64, r: 16, t: 22, b: 30 };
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
      out.push('<text x="' + ((bx0 + bx1) / 2).toFixed(1) + '" y="' + (pad.t - 7) + '" text-anchor="middle" fill="' + C.muted + '" font-size="9.5" letter-spacing=".08em">LP RANGE</text>');
    }

    // Horizontal grid and y labels
    for (var i = 0; i <= 4; i++) {
      var yv = py.lo + (py.hi - py.lo) * i / 4;
      var yy = ys(yv);
      out.push('<line x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (width - pad.r) + '" y2="' + yy.toFixed(1) + '" stroke="' + C.grid + '"/>');
      out.push('<text x="' + (pad.l - 7) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end" fill="' + C.muted + '" font-size="12">' + usdAxis(yv) + "</text>");
    }
    // Zero line
    if (py.lo < 0 && py.hi > 0) {
      out.push('<line x1="' + pad.l + '" y1="' + ys(0).toFixed(1) + '" x2="' + (width - pad.r) + '" y2="' + ys(0).toFixed(1) + '" stroke="rgba(255,255,255,.28)" stroke-dasharray="3 3"/>');
    }

    // X ticks
    for (var j = 0; j <= 4; j++) {
      var xv = px.lo + (px.hi - px.lo) * j / 4;
      var xx = xs(xv);
      out.push('<text x="' + xx.toFixed(1) + '" y="' + (height - 9) + '" text-anchor="middle" fill="' + C.muted + '" font-size="12">' + priceAxis(xv) + "</text>");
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
      out.push('<text x="' + mx.toFixed(1) + '" y="' + (pad.t + 10 + (idx % 2) * 13) + '" text-anchor="' + anchor + '" fill="' + color + '" font-size="11" letter-spacing=".04em">' + esc(m.label) + "</text>");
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
      out.push('<text x="' + (pad.l - 7) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end" fill="' + C.muted + '" font-size="12">' + pctAxis(yv) + "</text>");
    }
    if (ry.lo < 0 && ry.hi > 0) {
      out.push('<line x1="' + pad.l + '" y1="' + ys(0).toFixed(1) + '" x2="' + (width - pad.r) + '" y2="' + ys(0).toFixed(1) + '" stroke="rgba(255,255,255,.28)" stroke-dasharray="3 3"/>');
    }
    for (var j = 0; j <= 3; j++) {
      var xv = rx.lo + (rx.hi - rx.lo) * j / 3;
      out.push('<text x="' + xs(xv).toFixed(1) + '" y="' + (height - 9) + '" text-anchor="middle" fill="' + C.muted + '" font-size="12">' + pctAxis(xv) + "</text>");
    }

    var pts = points.map(function (p) { return { x: p.riskPct, y: p.netPct }; });
    out.push('<path d="' + linePath(pts, xs, ys) + '" fill="none" stroke="' + C.blue + '" stroke-width="2"/>');

    if (opts.current && isFinite(opts.current.riskPct) && isFinite(opts.current.netPct)) {
      var cx = xs(opts.current.riskPct);
      var cy = ys(opts.current.netPct);
      out.push('<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="4" fill="' + C.amber + '"/>');
      out.push('<text x="' + cx.toFixed(1) + '" y="' + (cy - 10).toFixed(1) + '" text-anchor="middle" fill="' + C.amber + '" font-size="11" letter-spacing=".04em">CURRENT</text>');
    }

    out.push("</svg>");
    return out.join("");
  }

  // Paper equity over time. Date labels, start and current marks, no smoothing.
  function equityChart(opts) {
    var points = opts.points || [];
    var width = opts.width || 720;
    var height = opts.height || 190;
    var pad = { l: 76, r: 16, t: 18, b: 28 };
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
      out.push('<text x="' + (pad.l - 7) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end" fill="' + C.muted + '" font-size="12">' + equityTick(yv, hi - lo) + "</text>");
    }
    var indexes = dateIndexes(points.length, 5);
    indexes.forEach(function (idx, pos) {
      var d = shortDate(points[idx].date);
      var anchor = pos === 0 ? "start" : pos === indexes.length - 1 ? "end" : "middle";
      out.push('<text x="' + xs(idx).toFixed(1) + '" y="' + (height - 9) + '" text-anchor="' + anchor + '" fill="' + C.muted + '" font-size="12">' + esc(d) + "</text>");
    });

    var pts = points.map(function (p, idx) { return { x: idx, y: p.equityUsd }; });
    out.push('<path d="' + linePath(pts, xs, ys) + '" fill="none" stroke="' + C.blue + '" stroke-width="2"/>');

    var last = points[points.length - 1];
    out.push('<circle cx="' + xs(points.length - 1).toFixed(1) + '" cy="' + ys(last.equityUsd).toFixed(1) + '" r="3" fill="' + (last.equityUsd >= points[0].equityUsd ? C.green : C.red) + '"/>');
    out.push('<text x="' + (width - pad.r) + '" y="' + (pad.t + 10) + '" text-anchor="end" fill="' + C.muted + '" font-size="10" letter-spacing=".06em">' + esc(opts.historyLabel || "PAPER / MOCK HISTORY") + "</text>");
    out.push("</svg>");
    return out.join("");
  }

  // A hero-tile sparkline for a short daily history. No axes, no labels:
  // the number above it carries the value, the line carries the shape.
  function equitySpark(opts) {
    // valueKey lets the overview plot net PnL (equity - money in) instead of
    // raw equity, which jumps whenever margin is added or a book opens.
    var key = opts.valueKey || "equityUsd";
    var points = (opts.points || []).filter(function (p) {
      return p && p.date && isFinite(p[key]);
    }).map(function (p) { return { date: p.date, equityUsd: p[key] }; });
    var width = opts.width || 240;
    var height = opts.height || 46;
    if (points.length < 2) {
      return frame(width, height, "Not enough paper equity history") + "</svg>";
    }
    var vals = points.map(function (p) { return p.equityUsd; });
    var e = extent(vals);
    var pad = Math.max((e.hi - e.lo) * 0.15, 1);
    var lo = (isFinite(e.lo) ? e.lo : 0) - pad;
    var hi = (isFinite(e.hi) ? e.hi : 0) + pad;
    var xs = scale(0, points.length - 1, 3, width - 3);
    var ys = scale(lo, hi, height - 4, 4);
    var first = points[0];
    var last = points[points.length - 1];
    var pts = points.map(function (p, i) { return { x: i, y: p.equityUsd }; });
    var out = [frame(width, height, (opts.label || "Paper equity") + " from " + first.date + " to " + last.date)];
    out.push('<line x1="3" y1="' + ys(first.equityUsd).toFixed(1) + '" x2="' + (width - 3) + '" y2="' +
      ys(first.equityUsd).toFixed(1) + '" stroke="' + C.grid + '" stroke-dasharray="2 3"/>');
    out.push('<path d="' + linePath(pts, xs, ys) + '" fill="none" stroke="' + C.blue + '" stroke-width="1.6"/>');
    out.push('<circle cx="' + xs(points.length - 1).toFixed(1) + '" cy="' + ys(last.equityUsd).toFixed(1) +
      '" r="2.2" fill="' + (last.equityUsd >= first.equityUsd ? C.green : C.red) + '"/>');
    out.push("</svg>");
    return out.join("");
  }

  // Daily fee yield over time on a log y-axis, with p10/p50/p90 reference
  // lines. Log scale because this pool's yield ranges from about 3% to 200% APR
  // and a linear axis would flatten everything below the spikes.
  function yieldChart(opts) {
    var points = (opts.points || []).filter(function (p) {
      return p && isFinite(p.apr) && p.apr > 0 && p.date;
    });
    var width = opts.width || 720;
    var height = opts.height || 260;
    var pad = { l: 50, r: 26, t: 20, b: 28 };
    if (points.length < 2) {
      return frame(width, height, opts.label || "Daily fee yield chart") +
        '<text x="' + (width / 2) + '" y="' + (height / 2) + '" text-anchor="middle" fill="' + C.muted + '" font-size="11">Not enough history</text></svg>';
    }
    var vals = points.map(function (p) { return p.apr * 100; });
    [opts.p10, opts.p50, opts.p90].forEach(function (v) {
      if (isFinite(v) && v > 0) vals.push(v * 100);
    });
    var lo = Math.max(0.5, Math.min.apply(null, vals) * 0.85);
    var hi = Math.max.apply(null, vals) * 1.12;
    if (hi / lo < 4) hi = lo * 4;
    var ticks = [1, 2, 3, 5, 10, 20, 50, 100, 200, 400].filter(function (t) { return t >= lo && t <= hi; });
    if (ticks.length < 3) ticks = [lo, Math.sqrt(lo * hi), hi];

    var ts = points.map(function (p) { return Date.parse(p.date + "T00:00:00Z"); });
    var t0 = ts[0];
    var t1 = ts[ts.length - 1];
    var xs = scale(t0, t1, pad.l, width - pad.r);
    var ys = scale(Math.log(lo), Math.log(hi), height - pad.b, pad.t);
    function yOf(v) { return ys(Math.log(Math.max(v, 1e-9))); }
    var out = [frame(width, height, opts.label || "Daily pool fee yield as APR over the study window, log scale.")];

    ticks.forEach(function (t) {
      var yy = yOf(t);
      out.push('<line x1="' + pad.l + '" y1="' + yy.toFixed(1) + '" x2="' + (width - pad.r) + '" y2="' + yy.toFixed(1) + '" stroke="' + C.grid + '"/>');
      out.push('<text x="' + (pad.l - 6) + '" y="' + (yy + 4).toFixed(1) + '" text-anchor="end" fill="' + C.muted + '" font-size="11">' + t + "%</text>");
    });

    var refs = [
      { v: opts.p90, label: "p90 " + Math.round(opts.p90 * 100) + "%", dash: "3 3" },
      { v: opts.p50, label: "median " + Math.round(opts.p50 * 100) + "%", dash: "" },
      { v: opts.p10, label: "p10 " + Math.round(opts.p10 * 100) + "%", dash: "3 3" }
    ];
    refs.forEach(function (r) {
      if (!isFinite(r.v) || r.v <= 0) return;
      var yy = yOf(r.v * 100);
      out.push("<g><line x1=\"" + pad.l + "\" y1=\"" + yy.toFixed(1) + "\" x2=\"" + (width - pad.r) + "\" y2=\"" + yy.toFixed(1) + "\" stroke=\"rgba(255,255,255,.30)\"" + (r.dash ? ' stroke-dasharray="' + r.dash + '"' : "") + "/>" +
        "<title>" + esc(r.label) + " APR reference</title></g>");
    });

    for (var j = 0; j <= 4; j++) {
      var idx = Math.round((points.length - 1) * j / 4);
      var xx = xs(ts[idx]);
      out.push('<text x="' + xx.toFixed(1) + '" y="' + (height - 9) + '" text-anchor="' + (j === 0 ? "start" : j === 4 ? "end" : "middle") + '" fill="' + C.muted + '" font-size="11">' + esc(shortDate(points[idx].date)) + "</text>");
    }

    var path = points.map(function (p, i) {
      return (i ? "L" : "M") + xs(ts[i]).toFixed(2) + " " + yOf(p.apr * 100).toFixed(2);
    }).join(" ");
    out.push('<path d="' + path + '" fill="none" stroke="' + C.blue + '" stroke-width="2" stroke-linejoin="round"/>');

    points.forEach(function (p, i) {
      out.push('<circle cx="' + xs(ts[i]).toFixed(1) + '" cy="' + yOf(p.apr * 100).toFixed(1) + '" r="6" fill="transparent"><title>' + esc(p.date) + ": " + (p.apr * 100).toFixed(1) + "% APR</title></circle>");
    });

    var last = points[points.length - 1];
    out.push('<circle cx="' + xs(ts[ts.length - 1]).toFixed(1) + '" cy="' + yOf(last.apr * 100).toFixed(1) + '" r="3.5" fill="' + C.amber + '"/>');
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
    equitySpark: equitySpark,
    yieldChart: yieldChart,
    usdAxis: usdAxis,
    pctAxis: pctAxis,
    priceAxis: priceAxis
  };
});
