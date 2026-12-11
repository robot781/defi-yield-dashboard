/* Shared terminal shell, formatters and tags. Classic script, file:// safe. */
(function (root) {
  "use strict";

  var asOf = "2026-12-11 14:20 UTC";
  var links = [
    { href: "index.html", key: "overview", label: "Overview" },
    { href: "strategy.html", key: "strategy", label: "Strategy" },
    { href: "scanner.html", key: "scanner", label: "Scanner" }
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
  function fmtPrice(n, digits) { return "$" + Number(n).toFixed(digits === undefined ? 4 : digits); }
  function fmtInt(n) { return Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 }); }

  function tag(text, kind) {
    return '<span class="tag' + (kind ? " tag-" + kind : "") + '">' + text + "</span>";
  }

  function tapeAlert(text, kind) {
    return '<span class="tape-alert ' + (kind || "") + '">' + text + "</span>";
  }

  function init(active, cfg) {
    cfg = cfg || {};
    var top = document.getElementById("site-top");
    if (!top) return;

    var alerts = (cfg.alerts || []).map(function (a) { return tapeAlert(a.text, a.kind); }).join("");
    var nav = links.map(function (l) {
      return '<a href="' + l.href + '"' + (l.key === active ? ' aria-current="page"' : "") + ">" + l.label + "</a>";
    }).join("");
    var meta = (cfg.meta || ["Book 01", "Strategy 014", asOf]).map(function (t) { return "<span>" + t + "</span>"; }).join("");

    top.innerHTML =
      '<div class="tape" role="status" aria-label="Mock data and alert status">' +
        '<div class="wrap tape-inner">' +
          '<span class="tape-mock">MOCK DATA</span>' +
          '<span class="tape-copy">' + (cfg.copy || "Every figure on this page is mock.") + "</span>" +
          '<div class="tape-alerts">' + alerts + "</div>" +
        "</div>" +
      "</div>" +
      '<header class="masthead">' +
        '<div class="wrap masthead-inner">' +
          '<a class="brand" href="index.html" aria-label="Yield Desk home">' +
            '<span class="brand-mark" aria-hidden="true">YD</span>' +
            '<span class="brand-name">YIELD DESK</span>' +
            '<span class="brand-sub">RISK TERMINAL</span>' +
          "</a>" +
          '<nav class="mast-nav" aria-label="Primary">' + nav + "</nav>" +
          '<div class="mast-meta">' + meta + "</div>" +
        "</div>" +
      "</header>";

    var foot = document.querySelector("[data-footer]");
    if (foot) {
      var f = cfg.footer || {};
      var cols = [
        { h: "Modelled", items: f.modelled || ["CLMM value and composition from constant-liquidity math.", "Hedge liquidation from margin, maintenance and notional.", "Waterfall arithmetic and instant shocks."] },
        { h: "Mock", items: f.mock || ["Prices, fee levels, APRs and snapshot values.", "Re-centre dates, tail probabilities and costs.", "Every number shown, including the timestamp."] },
        { h: "Sources", items: f.sources || ["Live setup notes.", "Nov 2026 range study.", "Original finder / monitor notebooks."] }
      ];
      foot.innerHTML =
        '<footer class="footer">' +
          '<div class="footer-head">' +
            '<span class="footer-mock">MOCK DATA</span>' +
            "<p>" + (f.copy || "Every figure on this page is mock. Nothing here is live, and nothing here is a track record.") + "</p>" +
          "</div>" +
          '<div class="footer-grid">' +
            cols.map(function (c) {
              return "<div><h3>" + c.h + "</h3><ul>" + c.items.map(function (i) { return "<li>" + i + "</li>"; }).join("") + "</ul></div>";
            }).join("") +
          "</div>" +
          '<div class="footer-bottom">' +
            "<span>" + (f.left || "Static phase 1 prototype. No backend, live data or wallet connection.") + "</span>" +
            '<span><a href="ROADMAP.md">ROADMAP</a> / <a href="README.md">README</a>' + (f.right ? " / " + f.right : "") + "</span>" +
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
    tag: tag
  };
})(window);
