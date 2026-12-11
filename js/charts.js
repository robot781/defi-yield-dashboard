/* Small chart renderers: range meter, liquidation meter, waterfall.
   Plain DOM/CSS, no dependencies, works from file://. */
(function (root) {
  "use strict";

  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function pctIn(v, min, max) { return ((v - min) / (max - min)) * 100; }
  function usd(n) { return (n < 0 ? "−$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US"); }

  function rangeMeter(el, cfg) {
    if (!el) return;
    var low = cfg.low, high = cfg.high, cur = cfg.current;
    var pad = (high - low) * (cfg.compact ? 0.14 : 0.10);
    var min = low - pad, max = high + pad;
    var curPct = clamp(pctIn(cur, min, max), 1, 99);
    var inLeft = pctIn(low, min, max);
    var inWidth = pctIn(high, min, max) - inLeft;
    var entry = cfg.entry ? '<span class="meter-marker meter-marker--entry" style="left:' + pctIn(cfg.entry, min, max).toFixed(2) + '%" title="Entry ratio"></span>' : "";
    var digits = cfg.digits === undefined ? 6 : cfg.digits;
    var aria = "Range meter. Current ratio " + cur.toFixed(digits) +
      ", lower bound " + low.toFixed(digits) + ", upper bound " + high.toFixed(digits) +
      (cfg.inRange ? ", in range." : ", out of range.");
    el.innerHTML =
      '<div class="meter meter--ratio">' +
        '<div class="meter-track" role="img" aria-label="' + aria + '">' +
          '<span class="meter-zone meter-zone--out" style="left:0;width:' + inLeft.toFixed(2) + '%"></span>' +
          '<span class="meter-zone meter-zone--in" style="left:' + inLeft.toFixed(2) + '%;width:' + inWidth.toFixed(2) + '%"></span>' +
          '<span class="meter-zone meter-zone--out" style="left:' + (inLeft + inWidth).toFixed(2) + '%;right:0"></span>' +
          entry +
          '<span class="meter-marker" style="left:' + curPct.toFixed(2) + '%"></span>' +
        "</div>" +
        (cfg.compact ? "" :
          '<div class="meter-scale">' +
            "<span>Low " + low.toFixed(digits) + "</span>" +
            '<span class="mid">In range</span>' +
            "<span>High " + high.toFixed(digits) + "</span>" +
          "</div>") +
      "</div>";
  }

  function liqMeter(el, cfg) {
    if (!el) return;
    var cur = cfg.currentPrice;
    var target = cfg.targetLiqPrice || cfg.liqPrice;
    var max = Math.max(cfg.liqPrice, target) * 1.04;
    var min = cur * 0.97;
    var p = function (v) { return clamp(pctIn(v, min, max), 0, 100); };
    var obsPrice = cur * (1 + cfg.observedMove);
    var aria = "Liquidation meter. FART now $" + cur.toFixed(4) +
      ". Liquidation at $" + cfg.liqPrice.toFixed(4) +
      ". Last observed one-hour spike reached $" + obsPrice.toFixed(4) + ".";
    el.innerHTML =
      '<div class="meter">' +
        '<div class="meter-track" role="img" aria-label="' + aria + '">' +
          '<span class="meter-zone" style="left:0;width:' + p(obsPrice).toFixed(2) + '%;background:rgba(51,140,237,0.22)"></span>' +
          '<span class="meter-zone" style="left:' + p(obsPrice).toFixed(2) + '%;width:' + (p(cfg.liqPrice) - p(obsPrice)).toFixed(2) + '%;background:rgba(251,179,21,0.26)"></span>' +
          '<span class="meter-zone" style="left:' + p(cfg.liqPrice).toFixed(2) + '%;right:0;background:rgba(220,60,61,0.30)"></span>' +
          '<span class="meter-marker" style="left:' + p(cur).toFixed(2) + '%"></span>' +
          '<span class="meter-marker meter-marker--obs" style="left:' + p(obsPrice).toFixed(2) + '%"></span>' +
          '<span class="meter-marker meter-marker--liq" style="left:' + p(cfg.liqPrice).toFixed(2) + '%"></span>' +
        "</div>" +
        '<div class="meter-scale">' +
          "<span>" + cur.toFixed(4) + " now</span>" +
          '<span class="mid">Observed +' + (cfg.observedMove * 100).toFixed(1) + '% hour</span>' +
          "<span>" + cfg.liqPrice.toFixed(4) + " liq</span>" +
        "</div>" +
      "</div>";
  }

  function waterfall(el, cfg) {
    if (!el) return;
    var steps = cfg.steps;
    var cum = 0;
    var pts = steps.map(function (s) {
      var p = { key: s.key, label: s.label, value: s.value, from: cum, to: cum + s.value };
      cum += s.value;
      return p;
    });
    var net = cfg.net !== undefined ? cfg.net : cum;
    var max = Math.max.apply(null, pts.map(function (p) { return Math.max(p.from, p.to, 0); }).concat([net, 0]));
    var min = Math.min.apply(null, pts.map(function (p) { return Math.min(p.from, p.to, 0); }).concat([0]));
    var span = (max - min) || 1;
    var left = function (v) { return ((v - min) / span) * 100; };
    var width = function (a, b) { return (Math.abs(b - a) / span) * 100; };

    var rows = pts.map(function (p) {
      var l = p.from === p.to ? (p.value < 0 ? p.to : p.from) : Math.min(p.from, p.to);
      var w = Math.max(0.5, width(p.from, p.to));
      var kind = p.value >= 0 ? "pos" : "neg";
      var tip = "<strong>" + p.label + "</strong><span class='t-small'>" + (p.value >= 0 ? "+" : "−") + usd(Math.abs(p.value)).replace("$", "$") + " this year · running total " + usd(p.to) + "</span>";
      return '<div class="wf-row">' +
        '<span class="wf-label">' + p.label + "</span>" +
        '<span class="wf-track">' +
          '<span class="wf-bar wf-bar--' + kind + '" tabindex="0" data-tip="' + tip.replace(/"/g, "&quot;") + '" style="left:' + left(l).toFixed(2) + '%;width:' + w.toFixed(2) + '%"></span>' +
        "</span>" +
        '<span class="wf-value ' + (p.value >= 0 ? "up" : "down") + '">' + (p.value >= 0 ? "+" : "−") + usd(Math.abs(p.value)).replace("$", "$") + "</span>" +
      "</div>";
    }).join("");

    var netLeft = left(Math.min(0, net));
    var netWidth = width(0, net);
    var netRow =
      '<div class="wf-row wf-row--net">' +
        '<span class="wf-label">' + (cfg.netLabel || "Net, base case") + "</span>" +
        '<span class="wf-track"><span class="wf-bar wf-bar--net" tabindex="0" data-tip="<strong>' + (cfg.netLabel || "Net, base case") + '</strong><span class=\'t-small\'>Net after the components above.</span>" style="left:' + netLeft.toFixed(2) + "%;width:" + Math.max(0.5, netWidth).toFixed(2) + '%"></span></span>' +
        '<span class="wf-value ' + (net >= 0 ? "up" : "down") + '">' + (net >= 0 ? "+" : "−") + usd(Math.abs(net)) +
          (cfg.netPct !== undefined ? '<span class="wf-sub">' + (cfg.netPct >= 0 ? "+" : "−") + Math.abs(cfg.netPct * 100).toFixed(1) + "% on capital</span>" : "") +
        "</span>" +
      "</div>";

    el.innerHTML =
      '<div class="wf-axis tiny faint">Annual, USD</div>' +
      '<div class="wf">' + rows + netRow + "</div>" +
      '<div class="wf-scale"><span>$0</span><span>' + usd(max) + "</span></div>";
  }

  root.Charts = { rangeMeter: rangeMeter, liqMeter: liqMeter, waterfall: waterfall };
})(window);
