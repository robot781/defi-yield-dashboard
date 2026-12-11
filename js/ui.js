/* Shared chrome, formatters and tooltip. Classic script, file:// safe. */
(function (root) {
  "use strict";

  var asOf = "2026-12-11 14:20 UTC";

  function fmtUsd(n, opts) {
    opts = opts || {};
    if (n === null || n === undefined || isNaN(n)) return "n/a";
    var sign = opts.sign && n > 0 ? "+" : "";
    var abs = Math.abs(n);
    var body;
    if (opts.compact && abs >= 1e6) body = (abs / 1e6).toFixed(1) + "M";
    else if (opts.compact && abs >= 1e4) body = (abs / 1e3).toFixed(1) + "k";
    else body = abs.toLocaleString("en-US", { maximumFractionDigits: opts.decimals === undefined ? 0 : opts.decimals, minimumFractionDigits: opts.decimals === undefined ? 0 : opts.decimals });
    return (n < 0 ? "−$" : sign + "$") + body;
  }

  function fmtPct(n, opts) {
    opts = opts || {};
    if (n === null || n === undefined || isNaN(n)) return "n/a";
    var digits = opts.decimals === undefined ? 1 : opts.decimals;
    var sign = opts.sign && n > 0 ? "+" : "";
    return (n < 0 ? "−" : sign) + Math.abs(n * 100).toFixed(digits) + "%";
  }

  function fmtRatio(n) {
    return Number(n).toFixed(6);
  }

  function fmtPrice(n, digits) {
    return "$" + Number(n).toFixed(digits === undefined ? 4 : digits);
  }

  function fmtInt(n) {
    return Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 });
  }

  function chip(kind, text, dot) {
    var cls = "chip" + (kind ? " chip--" + kind : "");
    return '<span class="' + cls + '">' + (dot ? '<span class="dot"></span>' : "") + text + "</span>";
  }

  function header(active) {
    var links = [
      { href: "index.html", key: "overview", label: "Overview" },
      { href: "strategy.html", key: "strategy", label: "FART/SOL" },
      { href: "scanner.html", key: "scanner", label: "Scanner" }
    ];
    var nav = links.map(function (l) {
      return '<a href="' + l.href + '"' + (l.key === active ? ' aria-current="page"' : "") + ">" + l.label + "</a>";
    }).join("");
    var el = document.getElementById("site-header");
    if (!el) return;
    el.innerHTML =
      '<div class="header-inner">' +
        '<a class="brand" href="index.html" aria-label="Yield Desk home">' +
          '<span class="brand-mark" aria-hidden="true"></span>' +
          '<span>Yield Desk</span>' +
          '<span class="brand-sub">honest yield, priced</span>' +
        "</a>" +
        '<div class="header-meta">' +
          '<span class="asof">' + asOf + "</span>" +
          '<span class="mock-chip">Mock data</span>' +
        "</div>" +
        '<nav class="nav" aria-label="Primary">' + nav + "</nav>" +
      "</div>";
  }

  function footer() {
    var els = document.querySelectorAll("[data-footer]");
    if (!els.length) return;
    var html =
      '<div class="footer">' +
        "<span>Prototype. Prices, fee levels, probabilities and the re-centre log are mock. Mechanics come from Jakub's live FART/SOL setup and the Nov 2026 range study. Not financial advice.</span>" +
        '<span><a href="ROADMAP.md">Roadmap</a> · <a href="README.md">Readme</a> · <a href="https://github.com/robot781" rel="noopener">GitHub</a></span>' +
      "</div>";
    els.forEach(function (el) { el.innerHTML = html; });
  }

  function tooltip() {
    var tip = document.createElement("div");
    tip.className = "tooltip";
    tip.setAttribute("role", "tooltip");
    document.body.appendChild(tip);
    var current = null;

    function place(x, y) {
      var pad = 12;
      var w = tip.offsetWidth, h = tip.offsetHeight;
      var left = Math.min(Math.max(pad, x + 14), window.innerWidth - w - pad);
      var top = y + 16;
      if (top + h > window.innerHeight - pad) top = y - h - 12;
      tip.style.left = left + "px";
      tip.style.top = Math.max(pad, top) + "px";
    }

    function show(target, x, y) {
      current = target;
      tip.innerHTML = target.getAttribute("data-tip");
      tip.classList.add("show");
      place(x, y);
    }

    function hide() {
      current = null;
      tip.classList.remove("show");
    }

    document.addEventListener("pointerover", function (e) {
      var t = e.target.closest("[data-tip]");
      if (!t) return;
      show(t, e.clientX, e.clientY);
    });
    document.addEventListener("pointermove", function (e) {
      if (current) place(e.clientX, e.clientY);
    });
    document.addEventListener("pointerout", function (e) {
      var t = e.target.closest("[data-tip]");
      if (t && t === current) hide();
    });
    document.addEventListener("focusin", function (e) {
      var t = e.target.closest("[data-tip]");
      if (!t) return;
      var r = t.getBoundingClientRect();
      show(t, r.left + r.width / 2, r.bottom);
    });
    document.addEventListener("focusout", function () { hide(); });
    window.addEventListener("scroll", hide, { passive: true });
  }

  function init(active) {
    header(active);
    footer();
    tooltip();
  }

  root.UI = {
    asOf: asOf,
    init: init,
    fmtUsd: fmtUsd,
    fmtPct: fmtPct,
    fmtRatio: fmtRatio,
    fmtPrice: fmtPrice,
    fmtInt: fmtInt,
    chip: chip
  };
})(window);
