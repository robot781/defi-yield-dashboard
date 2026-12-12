(function () {
  "use strict";

  UI.init("scanner", {
    meta: ["Scanner", "Parked"],
    footer: {
      left: "Static prototype. The scanner is not reading live pools yet.",
      right: "Work in progress"
    }
  });

  var root = document.getElementById("scanner-root");
  root.innerHTML =
    '<section class="identity" aria-labelledby="scanner-title">' +
      '<div class="identity-main">' +
        '<div class="eyebrow">Scanner / parked</div>' +
        '<h1 id="scanner-title">One strategy first</h1>' +
        '<p class="identity-sub">The scanner is parked. Right now the work is making one paper position honest.</p>' +
      "</div>" +
      '<div class="identity-status">' +
        '<div class="status-line"><span class="status-dot" aria-hidden="true"></span><span>Work in progress</span></div>' +
        '<div class="mock-status">NOTHING LIVE</div>' +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="wip-title">' +
      '<div class="sec-head"><span class="sec-index">01</span><h2 id="wip-title">Status</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">No filters / no mock table</span></div>' +
      '<div class="panel wip-panel">' +
        '<div class="wip-mark">WIP</div>' +
        '<div class="wip-copy">' +
          "<h2>The scanner is stripped back on purpose.</h2>" +
          "<p>A table of mock pools with working filters was decoration. It did not help decide anything. The next scanner will come back only when it can price fees, IL, hedge availability and the gate from sourced data, with a 30-day paper record behind each row.</p>" +
          "<p>The market-data layer now feeds the first position. The scanner itself stays parked until it can use the same sourced inputs without inventing the rest.</p>" +
          "<p>Until then, the one position that matters is the <a class=\"blue\" href=\"strategy.html\">FART/SOL hedged LP</a>. Its controls, liquidation distance and paper ledger are the product.</p>" +
          '<p class="wip-links"><a class="blue" href="index.html">Paper book &rarr;</a> <a class="blue" href="data.html">Data status &rarr;</a> <a class="blue" href="ROADMAP.md">ROADMAP &rarr;</a></p>' +
        "</div>" +
      "</div>" +
    "</section>";
})();
