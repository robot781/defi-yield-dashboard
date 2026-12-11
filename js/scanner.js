(function () {
  "use strict";

  var rows = YDMock.scannerRows;
  var state = { minRatio: 0, hedgeOnly: false, dn: "any" };

  function ratio(r) { return r.volume24h / r.tvl; }
  function hedgeable(r) { return r.hedge !== "None"; }
  function money(n) { return UI.fmtUsd(n, { compact: true }); }

  var hedgeableCount = rows.filter(hedgeable).length;
  var best = Math.max.apply(null, rows.filter(function (r) { return r.netApr !== null; }).map(function (r) { return r.netApr; }));
  var flagged = rows.filter(function (r) { return r.flagSeverity !== "good"; }).length;
  var noHedge = rows.filter(function (r) { return !hedgeable(r); }).length;
  var netless = rows.filter(function (r) { return r.netApr === null; }).length;

  UI.init("scanner", {
    meta: ["Book 01", "Scanner / phase 2", UI.asOf],
    alerts: [
      { text: rows.length + " mock pools", kind: "good" },
      { text: hedgeableCount + " hedgeable", kind: "warn" },
      { text: flagged + " flagged", kind: "bad" },
      { text: "All rows mock", kind: "warn" }
    ],
    footer: {
      left: "Static phase 1 prototype. No backend, live data or wallet connection.",
      right: "Scanner / Mock rows / Phase 2 preview"
    }
  });

  // --- table ------------------------------------------------------------------
  function flagTag(r) { return UI.tag(r.flag, r.flagSeverity); }

  function renderRows(filtered) {
    if (!filtered.length) {
      return '<tr><td colspan="10" class="span-2 muted">No mock pool matches these filters.</td></tr>';
    }
    return filtered.map(function (r) {
      var net = r.netApr === null
        ? '<span class="muted">n/a</span>'
        : '<span class="' + (r.netApr >= 0 ? "green" : "red") + '">' + (r.netApr >= 0 ? "+" : "-") + Math.abs(r.netApr * 100).toFixed(0) + "%</span>";
      return "<tr>" +
        '<td class="pool-cell"><div class="pool-name">' + r.pair + '</div><div class="pool-meta">' + r.dex + " / " + r.chain + '</div><div class="pool-note">' + r.note + "</div></td>" +
        '<td class="num" data-label="24h volume">' + money(r.volume24h) + "</td>" +
        '<td class="num" data-label="TVL">' + money(r.tvl) + "</td>" +
        '<td class="num" data-label="Vol / TVL">' + ratio(r).toFixed(2) + "x</td>" +
        '<td class="num" data-label="Fee / day">' + (r.feePerDay * 100).toFixed(2) + "%</td>" +
        '<td data-label="Hedge">' + (hedgeable(r) ? UI.tag(r.hedge + " perp", "good") : UI.tag("None", "crit")) + "</td>" +
        '<td class="num ' + (r.fundingApr > 0 ? "green" : r.fundingApr < 0 ? "red" : "muted") + '" data-label="Funding">' +
          (r.fundingApr === 0 ? "n/a" : (r.fundingApr > 0 ? "+" : "-") + Math.abs(r.fundingApr * 100).toFixed(0) + "%/yr") + "</td>" +
        '<td data-label="Delta-neutral">' + r.dn + "</td>" +
        '<td class="num" data-label="Net APR">' + net + "</td>" +
        '<td data-label="Flag">' + flagTag(r) + "</td>" +
      "</tr>";
    }).join("");
  }

  function applyFilters() {
    var filtered = rows.filter(function (r) {
      if (ratio(r) < state.minRatio) return false;
      if (state.hedgeOnly && !hedgeable(r)) return false;
      if (state.dn !== "any" && r.dn !== state.dn) return false;
      return true;
    });
    document.getElementById("filter-count").textContent = filtered.length + " of " + rows.length + " shown";
    document.getElementById("scanner-rows").innerHTML = renderRows(filtered);
  }

  // --- page -------------------------------------------------------------------
  var root = document.getElementById("scanner-root");
  root.innerHTML =
    '<section class="identity" aria-labelledby="scanner-title">' +
      '<div class="identity-main">' +
        '<div class="eyebrow">Scanner / Phase 2 preview</div>' +
        '<h1 id="scanner-title">Find the next pool before it dies</h1>' +
        '<p class="identity-sub">Volume over TVL, fee APR, hedge availability, then the same gate as the strategy page.</p>' +
      "</div>" +
      '<div class="identity-status">' +
        '<div class="status-line"><span class="status-dot" aria-hidden="true"></span><span>' + rows.length + " mock pools, " + hedgeableCount + " hedgeable</span></div>" +
        '<div class="mock-status">All rows mock</div>' +
      "</div>" +
    "</section>" +

    '<section class="hero" aria-label="Scanner summary">' +
      '<div class="hero-net">' +
        '<div class="label">Best net APR / mock</div>' +
        '<div class="net-figure">+' + (best * 100).toFixed(0) + '<span class="pct">%</span><span class="per">/yr</span></div>' +
        '<div class="net-line"><strong class="green">After IL, costs and funding</strong><span class="muted">on the mock rows below</span></div>' +
        '<p class="net-desc">The best rows clear the screen on merit. The rest are WAIT, COST, NO HEDGE or DECAY, and each one says why. A blank net APR is a refusal, not a missing value.</p>' +
        '<div class="net-break"><span>Gate</span><b>fees &gt;= 2x LVR</b><span class="muted">then margin &gt;= 40%</span></div>' +
      "</div>" +
      '<div class="hero-basis">' +
        '<div class="hero-cell">' +
          '<div class="label">Rows in preview</div>' +
          '<div class="hero-big">' + rows.length + "</div>" +
          '<div class="hero-caption">Mock pools, mock numbers</div>' +
          '<div class="kv"><span>Hedgeable</span><b>' + hedgeableCount + " of " + rows.length + "</b></div>" +
          '<div class="kv"><span>No perp market</span><b class="red">' + noHedge + "</b></div>" +
          '<div class="kv"><span>Flagged</span><b class="amber">' + flagged + "</b></div>" +
        "</div>" +
        '<div class="hero-cell">' +
          '<div class="label">The gate</div>' +
          '<div class="hero-big">2x<span class="unit">LVR</span></div>' +
          '<div class="hero-caption">Expected fees must beat it</div>' +
          '<div class="kv"><span>Live check</span><b>0.34 vs 0.41%/day</b></div>' +
          '<div class="kv"><span>Margin rule</span><b>40%</b></div>' +
          '<div class="kv"><span>Verdict</span><b class="amber">WAIT</b></div>' +
        "</div>" +
        '<div class="hero-cell">' +
          '<div class="label">Dying memecoin research</div>' +
          '<div class="hero-big">Phase 3</div>' +
          '<div class="hero-caption">Warnings, not trades</div>' +
          '<div class="kv"><span>Holder trend</span><b>30d</b></div>' +
          '<div class="kv"><span>Volume trend</span><b>30d</b></div>' +
          '<div class="kv"><span>Vol regime</span><b>regime vs baseline</b></div>' +
        "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="pools-title">' +
      '<div class="sec-head"><span class="sec-index">01</span><h2 id="pools-title">Candidate pools</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Screen / score / gate</span></div>' +
      '<div class="filters" aria-label="Mock pool filters">' +
        '<div class="filter-field"><label class="label" for="f-ratio">Min volume / TVL</label>' +
          '<select class="select" id="f-ratio"><option value="0">Any</option><option value="0.5">0.5x</option><option value="1.0">1.0x</option><option value="2.0">2.0x</option></select></div>' +
        '<div class="filter-field"><label class="label" for="f-dn">Delta-neutral setup</label>' +
          '<select class="select" id="f-dn"><option value="any">Any</option><option value="Semi">Semi</option><option value="Full">Full</option></select></div>' +
        '<label class="filter-check"><input type="checkbox" id="f-hedge"> Hedge available only</label>' +
        '<span class="filter-count" id="filter-count"></span>' +
      "</div>" +
      '<div class="panel">' +
        '<div class="term-table-wrap" style="overflow-x:auto">' +
          '<table class="term-table" aria-label="Mock candidate pools with volume, TVL, fee level, hedge availability and net APR.">' +
            '<caption class="visually-hidden">Mock candidate pools. Every row is synthetic.</caption>' +
            '<colgroup><col style="width:25%"><col style="width:9%"><col style="width:9%"><col style="width:8%"><col style="width:9%"><col style="width:10%"><col style="width:8%"><col style="width:7%"><col style="width:8%"><col style="width:7%"></colgroup>' +
            '<thead><tr><th scope="col">Pool</th><th scope="col" class="num">24h vol</th><th scope="col" class="num">TVL</th><th scope="col" class="num">Vol / TVL</th><th scope="col" class="num">Fee / day</th><th scope="col">Hedge</th><th scope="col" class="num">Funding</th><th scope="col">DN</th><th scope="col" class="num">Net APR</th><th scope="col">Flag</th></tr></thead>' +
            '<tbody id="scanner-rows"></tbody>' +
          "</table>" +
        "</div>" +
        '<div class="panel-foot">Net = fees + gamma - rebalance - slippage + funding - other. Net APR below is a placeholder calculation, not a forecast. <b>' + netless + " row</b> has no hedge, so it gets no net number.</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="method-title">' +
      '<div class="sec-head"><span class="sec-index">02</span><h2 id="method-title">How a row earns a score</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Same order as the strategy page</span></div>' +
      '<div class="panel">' +
        '<div class="step-grid">' +
          step("01", "Screen", "24h volume over TVL. The March finder used volume over $10k and liquidity over $50k, then ranked by the ratio. Below 0.5x is usually too thin to matter.") +
          step("02", "Price the fees", "Fee tier times our share of pool liquidity. Never the DEX headline APR, which assumes full-range liquidity and today's volume forever.") +
          step("03", "Subtract IL", "LVR from ratio volatility and range width. At 100% annual ratio vol a narrow range loses about 1.5%/day; shallow pools realise less.") +
          step("04", "Check the hedge", "Does a perp exist? What is funding? Semi = short the pool value, net short the ratio. Full = short both legs, re-hedged in a band.") +
          step("05", "Gate it", "Enter only if expected fees beat 2x expected LVR and HL margin is at least 40%. Otherwise the row says WAIT, and WAIT is a valid answer.") +
        "</div>" +
        '<div class="step-foot"><b>Net = fees + gamma - rebalance - slippage + funding - other.</b> Gamma is what the CLMM loses versus holding. If fees do not clear it, the pool is a directional bet wearing a yield costume.</div>' +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="decay-title">' +
      '<div class="sec-head"><span class="sec-index">03</span><h2 id="decay-title">Dying memecoin research</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta"><span class="tag tag-planned">Phase 3</span></span></div>' +
      '<div class="panel">' +
        '<table class="term-table" aria-label="Mock dying memecoin research metrics.">' +
          '<caption class="visually-hidden">Mock dying memecoin research metrics. Research only, no trading.</caption>' +
          '<colgroup><col style="width:22%"><col style="width:16%"><col style="width:16%"><col style="width:16%"><col style="width:12%"><col style="width:18%"></colgroup>' +
          '<thead><tr><th scope="col">Coin</th><th scope="col" class="num">Holders 30d</th><th scope="col" class="num">Volume 30d</th><th scope="col" class="num">Vol regime</th><th scope="col" class="num">Age</th><th scope="col">Flag</th></tr></thead>' +
          "<tbody>" + YDMock.dyingCoins.map(function (c) {
            var kind = c.flag === "Decaying" ? "crit" : c.flag === "Cooling" ? "warn" : "good";
            return "<tr>" +
              '<td class="pool-cell" data-label="Coin"><span class="pool-name">' + c.symbol + "</span></td>" +
              '<td class="num ' + (c.holders30d >= 0 ? "green" : "red") + '" data-label="Holders 30d">' + (c.holders30d >= 0 ? "+" : "-") + Math.abs(c.holders30d * 100).toFixed(0) + "%</td>" +
              '<td class="num ' + (c.volume30d >= 0 ? "green" : "red") + '" data-label="Volume 30d">' + (c.volume30d >= 0 ? "+" : "-") + Math.abs(c.volume30d * 100).toFixed(0) + "%</td>" +
              '<td class="num" data-label="Vol regime">' + c.volRegime.toFixed(1) + "x</td>" +
              '<td class="num" data-label="Age">' + c.ageMonths + " mo</td>" +
              '<td data-label="Flag">' + UI.tag(c.flag, kind) + "</td>" +
            "</tr>";
          }).join("") + "</tbody>" +
        "</table>" +
        '<div class="panel-foot">The warning that matters for an LP: volume and holders fall before the fee APR does. A pool can still show a good headline yield on the day the token starts dying. Phase 3 makes that decay visible; it does not turn it into a trade.</div>' +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="phases-title">' +
      '<div class="sec-head"><span class="sec-index">04</span><h2 id="phases-title">Phases</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">What is real, what is next</span></div>' +
      '<div class="phase-grid">' +
        '<article class="phase"><div class="phase-top"><div><div class="label">Phase 2</div><h3>Scanner</h3></div><span class="tag tag-warn">Preview</span></div>' +
          '<p>Live volume and TVL from DEX APIs, perp availability and funding from Hyperliquid, the fee/LVR gate, and a one-click open into the strategy page.</p></article>' +
        '<article class="phase"><div class="phase-top"><div><div class="label">Phase 3</div><h3>Decay research</h3></div><span class="tag tag-planned">Planned</span></div>' +
          '<p>Holder growth, unique traders, volume trend and volatility regime. Warnings attached to every memecoin pool, measured against realised collapses.</p></article>' +
        '<article class="phase"><div class="phase-top"><div><div class="label">Phase 4</div><h3>More strategies</h3></div><span class="tag tag-planned">Planned</span></div>' +
          '<p>Funding basis, stablecoin lending, cross-venue basis. Each one gets the same waterfall, scenario grid and priced tail risks. No exceptions.</p></article>' +
      "</div>" +
    "</section>";

  function step(index, title, text) {
    return '<div class="step"><div class="step-index">' + index + '</div><h3>' + title + "</h3><p>" + text + "</p></div>";
  }

  document.getElementById("f-ratio").addEventListener("change", function (e) {
    state.minRatio = parseFloat(e.target.value);
    applyFilters();
  });
  document.getElementById("f-dn").addEventListener("change", function (e) {
    state.dn = e.target.value;
    applyFilters();
  });
  document.getElementById("f-hedge").addEventListener("change", function (e) {
    state.hedgeOnly = e.target.checked;
    applyFilters();
  });
  applyFilters();
})();
