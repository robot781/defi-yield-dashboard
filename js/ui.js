/* Shared terminal shell, formatters and provenance helpers. Classic script,
   file:// safe. The masthead and footer follow the resolved data status, so a
   live snapshot never sits behind a static mock label. */
(function (root) {
  "use strict";

  var asOf = "2026-12-11 14:20 UTC";
  var links = [
    { href: "index.html", key: "overview", label: "Overview" },
    { href: "strategy.html", key: "strategy", label: "Strategy" },
    { href: "scanner.html", key: "scanner", label: "Scanner" },
    { href: "data.html", key: "data", label: "Data" }
  ];

  function fmtUsd(n, opts) {
    opts = opts || {};
    if (n === null || n === undefined || isNaN(n)) return "n/a";
    var sign = opts.sign && n > 0 ? "+" : "";
    var abs = Math.abs(n);
    var body;
    if (opts.compact && abs >= 1e6) body = (abs / 1e6).toFixed(1) + "M";
    else if (opts.compact && abs >= 1e4) body = (abs / 1e3).toFixed(1) + "k";
    else body = abs.toLocaleString("en-US", {
      maximumFractionDigits: opts.decimals === undefined ? 0 : opts.decimals,
      minimumFractionDigits: opts.decimals === undefined ? 0 : opts.decimals
    });
    return (n < 0 ? "-$" : sign + "$") + body;
  }

  function fmtPct(n, opts) {
    opts = opts || {};
    if (n === null || n === undefined || isNaN(n)) return "n/a";
    var digits = opts.decimals === undefined ? 1 : opts.decimals;
    var sign = opts.sign && n > 0 ? "+" : "";
    return (n < 0 ? "-" : sign) + Math.abs(n * 100).toFixed(digits) + "%";
  }

  function fmtRatio(n) { return Number(n).toFixed(6); }
  function fmtPrice(n, digits) {
    var cap = Math.abs(Number(n)) >= 10 ? 2 : 3;
    var d = digits === undefined ? cap : Math.min(digits, cap);
    return "$" + Number(n).toFixed(d);
  }
  function fmtInt(n) { return Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 }); }

  function tag(text, kind) {
    return '<span class="tag' + (kind ? " tag-" + kind : "") + '">' + text + "</span>";
  }

  function provBadge(field, opts) {
    if (!field || !root.YDProvenance) return "";
    return root.YDProvenance.badge(field, opts || {});
  }

  function statusLabel(data) {
    if (!data || !data.hasLiveSnapshot) return "PAPER / MOCK PRICE";
    if (data.status.mode === "live-stale") return "PAPER / STALE MARKS";
    return "PAPER / LIVE MARKS";
  }

  function statusKind(data) {
    if (!data || !data.hasLiveSnapshot) return "mock";
    return data.status.mode === "live-stale" ? "stale" : "live";
  }

  function dataLine(data) {
    if (!data) return "No data layer";
    var c = data.counts;
    var bits = [];
    if (data.generatedAt) bits.push("Snapshot " + (root.YDProvenance ? root.YDProvenance.formatUtc(data.generatedAt) : data.generatedAt));
    bits.push((c.live || 0) + " live");
    bits.push((c.stale || 0) + " stale");
    bits.push((c.mock || 0) + " mock");
    bits.push((c.input || 0) + " input");
    return bits.join(" / ");
  }

  function init(active, cfg) {
    cfg = cfg || {};
    var top = document.getElementById("site-top");
    if (!top) return;

    var data = cfg.data || null;
    var label = cfg.statusLabel || statusLabel(data);
    var kind = cfg.statusKind || statusKind(data);
    var nav = links.map(function (l) {
      return '<a href="' + l.href + '"' + (l.key === active ? ' aria-current="page"' : "") + ">" + l.label + "</a>";
    }).join("");
    var meta = (cfg.meta || [data ? dataLine(data) : "Paper book", asOf]).map(function (t) {
      return "<span>" + t + "</span>";
    }).join("");

    top.innerHTML =
      '<header class="masthead">' +
        '<div class="wrap masthead-inner">' +
          '<a class="brand" href="index.html" aria-label="DeltaZero home">' +
            '<img class="brand-mark" src="assets/brand/deltazero-icon.png" alt="" width="26" height="26">' +
            '<span class="brand-name">DeltaZero</span>' +
            '<span class="brand-sub">YIELD MANAGER</span>' +
          "</a>" +
          '<nav class="mast-nav" aria-label="Primary">' + nav + "</nav>" +
          '<div class="mast-meta">' +
            '<span class="paper-badge paper-badge--' + kind + '">' + label + "</span>" +
            meta +
          "</div>" +
        "</div>" +
      "</header>";

    var foot = document.querySelector("[data-footer]");
    if (foot) {
      var f = cfg.footer || {};
      var live = !!(data && data.hasLiveSnapshot);
      var copy = f.copy || (live
        ? "Market marks and funding follow a timestamped public snapshot. Strategy terms, the fee and IL calibration and the paper accruals are inputs or mock. Nothing here is a track record."
        : "Every number on this page is paper or mock. Nothing here is live, and nothing here is a track record.");
      var left = f.left || (live
        ? "Static prototype. Public market reads, paper position, no wallet."
        : "Static prototype. No backend, live data or wallet connection.");
      var right = f.right || (data ? (data.counts.live || 0) + " live / " + (data.counts.stale || 0) + " stale / " + (data.counts.mock || 0) + " mock" : "");
      // A page that already carries the one global status chip can drop the
      // repeated footer badge without losing the shared footer.
      // Same status source as the masthead pill, so top and bottom never contradict.
      var badge = f.badge === false ? "" : '<span class="footer-mock footer-mock--' + kind + '">' + label + "</span>";
      foot.innerHTML =
        '<footer class="footer">' +
          '<div class="footer-head">' +
            badge +
            "<p>" + copy + "</p>" +
          "</div>" +
          '<div class="footer-bottom">' +
            "<span>" + left + "</span>" +
            '<span><a href="README.md">README</a> / <a href="ROADMAP.md">ROADMAP</a>' + (right ? " / " + right : "") + "</span>" +
          "</div>" +
        "</footer>";
    }
  }

  root.UI = {
    asOf: asOf,
    init: init,
    fmtUsd: fmtUsd,
    fmtPct: fmtPct,
    fmtRatio: fmtRatio,
    fmtPrice: fmtPrice,
    fmtInt: fmtInt,
    tag: tag,
    provBadge: provBadge,
    statusLabel: statusLabel,
    statusKind: statusKind,
    dataLine: dataLine
  };
})(window);
