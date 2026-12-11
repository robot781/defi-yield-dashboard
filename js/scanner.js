(function () {
  "use strict";
  UI.init("scanner");

  var rows = YDMock.scannerRows;
  var state = { minRatio: 0, hedgeOnly: false, dn: "any" };

  function ratio(r) { return r.volume24h / r.tvl; }
  function hedgeable(r) { return r.hedge !== "None"; }

  var hedgeableCount = rows.filter(hedgeable).length;
  var best = Math.max.apply(null, rows.filter(function (r) { return r.netApr !== null; }).map(function (r) { return r.netApr; }));
  var flagged = rows.filter(function (r) { return r.flagSeverity !== "good"; }).length;

  document.getElementById("scanner-kpis").innerHTML =
    '<div class="kpis">' +
      kpi("Pools in preview", String(rows.length), "mock", "The finder's real screen runs on hundreds") +
      kpi("Hedgeable", hedgeableCount + " of " + rows.length, "", "Perp market exists on Hyperliquid") +
      kpi("Best net APR", "+" + (best * 100).toFixed(0) + "%", "mock", "After IL, costs and funding") +
      kpi("Flagged", String(flagged), "pools", "WAIT, COST, NO HEDGE or DECAY") +
    "</div>";

  function kpi(label, value, unit, sub) {
    return '<div class="stat"><div class="stat-label">' + label + '</div>' +
      '<div class="stat-value">' + value + (unit ? '<span class="unit">' + unit + "</span>" : "") + "</div>" +
      '<div class="stat-sub">' + sub + "</div></div>";
  }

  function flagChip(r) {
    return '<span class="chip chip--' + r.flagSeverity + '"><span class="dot"></span>' + r.flag + "</span>";
  }

  function render() {
    var filtered = rows.filter(function (r) {
      if (ratio(r) < state.minRatio) return false;
      if (state.hedgeOnly && !hedgeable(r)) return false;
      if (state.dn !== "any" && r.dn !== state.dn) return false;
      return true;
    });

    document.getElementById("filter-count").textContent = filtered.length + " of " + rows.length + " shown";

    var head = '<div class="table-wrap"><table class="scanner-table">' +
      '<caption class="visually-hidden">Mock candidate pools with volume, TVL, fee level, hedge availability and net APR.</caption>' +
      "<thead><tr>" +
        '<th scope="col">Pool</th>' +
        '<th scope="col" class="num">24h volume</th>' +
        '<th scope="col" class="num">TVL</th>' +
        '<th scope="col" class="num">Vol / TVL</th>' +
        '<th scope="col" class="num">Fee / day</th>' +
        '<th scope="col">Hedge</th>' +
        '<th scope="col" class="num">Funding</th>' +
        '<th scope="col">DN</th>' +
        '<th scope="col" class="num">Net APR</th>' +
        '<th scope="col">Flag</th>' +
      "</tr></thead><tbody>";

    var body = filtered.length ? filtered.map(function (r) {
      return "<tr>" +
        '<td class="pool-cell"><div class="pair">' + r.pair + '</div><div class="venue">' + r.dex + " · " + r.chain + '</div><div class="note-cell">' + r.note + "</div></td>" +
        '<td class="num" data-label="24h volume">' + UI.fmtUsd(r.volume24h, { compact: true }) + "</td>" +
        '<td class="num" data-label="TVL">' + UI.fmtUsd(r.tvl, { compact: true }) + "</td>" +
        '<td class="num" data-label="Vol / TVL">' + ratio(r).toFixed(2) + "×</td>" +
        '<td class="num" data-label="Fee / day">' + (r.feePerDay * 100).toFixed(2) + "%</td>" +
        '<td data-label="Hedge"><span class="chip ' + (hedgeable(r) ? "chip--good" : "chip--crit") + '">' + (hedgeable(r) ? r.hedge + " perp" : "None") + "</span></td>" +
        '<td class="num ' + (r.fundingApr >= 0 ? "up" : "down") + '" data-label="Funding">' + (r.fundingApr >= 0 ? "+" : "−") + Math.abs(r.fundingApr * 100).toFixed(0) + "%/yr</td>" +
        '<td data-label="Delta-neutral">' + r.dn + "</td>" +
        '<td class="num ' + (r.netApr === null ? "muted" : r.netApr >= 0 ? "up" : "down") + '" data-label="Net APR">' + (r.netApr === null ? "n/a" : (r.netApr >= 0 ? "+" : "") + (r.netApr * 100).toFixed(0) + "%") + "</td>" +
        '<td class="flag-cell" data-label="Flag">' + flagChip(r) + "</td>" +
      "</tr>";
    }).join("") : '<tr><td colspan="10" style="padding:24px;text-align:center;color:var(--muted)">No mock pool matches these filters.</td></tr>';

    document.getElementById("scanner-table-card").innerHTML = head + body + "</tbody></table></div>";
  }

  document.getElementById("f-ratio").addEventListener("change", function (e) {
    state.minRatio = parseFloat(e.target.value);
    render();
  });
  document.getElementById("f-dn").addEventListener("change", function (e) {
    state.dn = e.target.value;
    render();
  });
  document.getElementById("f-hedge").addEventListener("change", function (e) {
    state.hedgeOnly = e.target.checked;
    render();
  });
  render();

  // --- method -----------------------------------------------------------------
  var steps = [
    ["01", "Screen", "24h volume over TVL. The March finder used volume &gt; $10k and liquidity &gt; $50k, then ranked by the ratio. Below 0.5× is usually too thin to matter."],
    ["02", "Price the fees", "Fee tier × our share of pool liquidity. Never the DEX headline APR, which assumes full-range liquidity and today's volume forever."],
    ["03", "Subtract IL", "LVR from ratio volatility and range width. At 100% annual ratio vol a ±5% range loses about 1.5%/day in the continuous model; shallow pools realize less."],
    ["04", "Check the hedge", "Does a perp exist? What is funding? Semi = short the pool value, net short the ratio. Full = short both FART and SOL legs, re-hedged in a band."],
    ["05", "Gate it", "Enter only if expected fees ≥ 2× expected LVR and HL margin ratio ≥ 40%. Otherwise the row says WAIT, and WAIT is a valid answer."]
  ];
  document.getElementById("method").innerHTML =
    '<article class="card">' +
      '<div class="card-head"><div><h2>How a row earns a score</h2><div class="card-sub">Same order as the strategy page, so a scanner hit can be opened and audited line by line.</div></div></div>' +
      '<div class="grid method-grid">' +
        steps.map(function (s) {
          return '<div><div class="tiny" style="color:var(--s1);font-weight:700;letter-spacing:.08em">' + s[0] + "</div>" +
            '<h3 style="margin:4px 0 6px">' + s[1] + "</h3>" +
            '<p class="tiny muted" style="line-height:1.5">' + s[2] + "</p></div>";
        }).join("") +
      "</div>" +
      '<div class="card-foot"><strong>Net = fees + gamma − rebalance − slippage + funding − other.</strong> Gamma is what the CLMM loses versus holding. If fees do not clear it, the pool is a directional bet wearing a yield costume.</div>' +
    "</article>";

  // --- dying coins ------------------------------------------------------------
  document.getElementById("decay").innerHTML =
    '<article class="card">' +
      '<div class="card-head">' +
        "<div><h2>Dying memecoin research</h2><div class=\"card-sub\">Phase 3. Holder count, volume decay and volatility regime as warnings. Research only, no trading, no shorts.</div></div>" +
        '<span class="chip chip--planned">Phase 3</span>' +
      "</div>" +
      '<div class="table-wrap"><table class="data-table reflow">' +
        '<caption class="visually-hidden">Mock dying memecoin research metrics.</caption>' +
        '<thead><tr><th scope="col">Coin</th><th scope="col" class="num">Holders 30d</th><th scope="col" class="num">Volume 30d</th><th scope="col" class="num">Vol regime</th><th scope="col" class="num">Age</th><th scope="col">Flag</th></tr></thead><tbody>' +
        YDMock.dyingCoins.map(function (c) {
          var kind = c.flag === "Decaying" ? "crit" : c.flag === "Cooling" ? "warn" : "good";
          return "<tr>" +
            '<td class="rowhead" data-label="Coin">' + c.symbol + "</td>" +
            '<td class="num ' + (c.holders30d >= 0 ? "up" : "down") + '" data-label="Holders 30d">' + (c.holders30d >= 0 ? "+" : "−") + Math.abs(c.holders30d * 100).toFixed(0) + "%</td>" +
            '<td class="num ' + (c.volume30d >= 0 ? "up" : "down") + '" data-label="Volume 30d">' + (c.volume30d >= 0 ? "+" : "−") + Math.abs(c.volume30d * 100).toFixed(0) + "%</td>" +
            '<td class="num" data-label="Vol regime">' + c.volRegime.toFixed(1) + "×</td>" +
            '<td class="num" data-label="Age">' + c.ageMonths + " mo</td>" +
            "<td data-label=\"Flag\">" + UI.chip(kind, c.flag) + "</td>" +
          "</tr>";
        }).join("") +
      "</tbody></table></div>" +
      '<div class="card-foot">The warning that matters for an LP: volume and holders fall before the fee APR does. A pool can still show a good headline yield on the day the token starts dying. Phase 3 makes that decay visible; it does not turn it into a trade.</div>' +
    "</article>";

  // --- phases -----------------------------------------------------------------
  document.getElementById("phases").innerHTML =
    '<div class="grid cols-3">' +
      phase("Phase 2", "Scanner", "Live volume and TVL from DEX APIs, perp availability and funding from Hyperliquid, the fee/LVR gate, and a one-click open into the strategy page.", "info") +
      phase("Phase 3", "Decay research", "Holder growth, unique traders, volume trend and volatility regime. Warnings attached to every memecoin pool, measured against realized collapses.", "planned") +
      phase("Phase 4", "More strategies", "Funding basis, stablecoin lending, cross-venue basis. Each one gets the same waterfall, scenario grid and priced tail risks. No exceptions.", "planned") +
    "</div>";

  function phase(tag, title, text, kind) {
    return '<article class="card">' +
      '<div class="card-head"><div><div class="tiny muted" style="letter-spacing:.08em;text-transform:uppercase">' + tag + "</div><h3 style=\"margin-top:4px\">" + title + "</h3></div>" + UI.chip(kind, kind === "info" ? "Preview" : "Planned") + "</div>" +
      '<p class="small muted">' + text + "</p></article>";
  }
})();
