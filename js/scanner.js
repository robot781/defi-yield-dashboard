(function () {
  "use strict";

  var M = window.YDScannerModel;
  var snapshot = window.YD_SCANNER || null;
  var rows = snapshot && Array.isArray(snapshot.rows) ? snapshot.rows : [];
  var state = {
    dyingOnly: false,
    minTvl: 100000,
    sortKey: "score",
    sortDir: "desc",
    expanded: {}
  };

  var MIN_TVL_OPTIONS = [
    { value: 100000, label: "$100k" },
    { value: 250000, label: "$250k" },
    { value: 500000, label: "$500k" },
    { value: 1000000, label: "$1M" }
  ];

  function esc(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function sortLabelOf(key) {
    if (key === "score") return "score";
    if (key === "feeApr") return "fee APR";
    if (key === "tvl") return "TVL";
    if (key === "volume") return "24h volume";
    if (key === "funding") return "funding";
    if (key === "oi") return "HL open interest";
    if (key === "vol30d") return "30d volatility";
    if (key === "drawdown") return "drawdown";
    if (key === "change7d") return "7d change";
    if (key === "change30d") return "30d change";
    if (key === "change90d") return "90d change";
    if (key === "belowAth") return "% below ATH";
    if (key === "athAge") return "ATH age";
    return String(key);
  }

  function dexLabel(dex) {
    if (dex === "orca") return "Orca";
    if (dex === "raydium") return "Raydium CLMM";
    if (dex === "meteora") return "Meteora DLMM";
    return String(dex || "DEX");
  }

  function memeSourceLabel(row) {
    var meme = row.meme || {};
    if (meme.source === "override") return "Config override";
    if (meme.source === "coingecko") return "CoinGecko category";
    if (meme.source === "override-not-meme") return "Config override (not meme)";
    return "Unknown";
  }

  function screenLabel(row) {
    var s = row.screen;
    if (!s) return "Unknown";
    if (s.status === "yes") return "Dying";
    if (s.status === "no") return "Not dying";
    return "Unknown";
  }

  function toneClass(n) {
    if (!isFinite(n)) return "muted";
    if (n > 0) return "green";
    if (n < 0) return "red";
    return "muted";
  }

  function cell(label, value, cls) {
    return '<td class="num ' + (cls || "") + '" data-label="' + esc(label) + '">' + value + "</td>";
  }

  function trendTag(row) {
    var flag = row.trend ? row.trend.flag : "unknown";
    var tone = M.trendTone(flag);
    var cls = tone === "muted" ? "tag tag-muted" : "tag tag-" + tone;
    return '<span class="' + cls + '">' + esc(M.trendLabel(flag)) + "</span>";
  }

  function feeTierText(row) {
    if (!row.pool || row.pool.feeTier === null || row.pool.feeTier === undefined) {
      return '<span class="muted">fee n/a</span>';
    }
    return esc(M.fmtFeeTier(row.pool.feeTier));
  }

  function refBadge(row) {
    if (!row.flags || row.flags.indexOf("reference") < 0) return "";
    return ' <span class="tag tag-blue">REF</span>';
  }

  function scoreBar(row, maxScore) {
    var score = row.pool && isFinite(row.pool.score) ? row.pool.score : 0;
    // A square-root scale keeps the long tail visible when one pool trades
    // 10x more than the rest. The number beside it is the raw ratio.
    var width = maxScore > 0 ? Math.max(3, Math.min(100, Math.sqrt(score / maxScore) * 100)) : 0;
    return '<span class="scanner-score" role="img" aria-label="Score ' + esc(M.fmtX(score)) + '">' +
      '<i style="width:' + width.toFixed(1) + '%"></i></span>';
  }

  function statusHtml() {
    var fresh = M.freshness(snapshot && snapshot.generatedAt, Date.now());
    var label = fresh === "fresh" ? "FRESH SNAPSHOT" : fresh === "stale" ? "STALE SNAPSHOT" : fresh === "old" ? "OLD SNAPSHOT" : "NO TIMESTAMP";
    var cls = fresh === "fresh" ? "scanner-status--fresh" : fresh === "old" ? "scanner-status--old" : "scanner-status--warn";
    return '<div class="status-line ' + cls + '"><span class="status-dot" aria-hidden="true"></span><span>' + label + "</span></div>";
  }

  function identityHtml() {
    var at = snapshot ? M.formatSnapshotTime(snapshot.generatedAt) : "no snapshot";
    return '<section class="identity scanner-identity" aria-labelledby="scanner-title">' +
      '<div class="identity-main">' +
        '<div class="eyebrow">Pool scanner / Hyperliquid listed</div>' +
        '<h1 id="scanner-title">Where the next hedge lives</h1>' +
        '<p class="identity-sub">Solana Orca, Raydium CLMM and Meteora DLMM pools for meme tokens with a Hyperliquid perp. ' +
          "Sorted by " + esc(sortLabelOf(state.sortKey)) + (state.sortDir === "asc" ? " low to high" : " high to low") +
          ". Snapshot " + esc(at) + ".</p>" +
      "</div>" +
      '<div class="identity-status">' +
        statusHtml() +
        '<div class="mock-status">' + esc(snapshot ? snapshot.universe.rows + " pools / " + snapshot.universe.tokensWithPools + " tokens" : "no data") + "</div>" +
      "</div>" +
    "</section>";
  }

  function heroHtml() {
    var summary = M.summary(rows);
    var best = summary.best;
    var universe = snapshot.universe || {};
    var bestValue = best ? M.fmtX(best.pool.score) : "n/a";
    var bestSub = best
      ? esc(best.token) + " / " + esc(dexLabel(best.pool.dex)) + " / " + esc(M.fmtUsd(best.pool.tvlUsd)) + " TVL"
      : "No rows passed the screen";
    return '<section class="yd-hero scanner-hero" aria-label="Scanner summary">' +
      '<div class="yd-tile">' +
        '<div class="yd-tile-label">Pools in screen</div>' +
        '<div class="yd-tile-value">' + summary.rows + "</div>" +
        '<div class="yd-tile-sub">' + summary.tokens + " tokens / " + (universe.eligible || 0) + " HL perps scanned</div>" +
      "</div>" +
      '<div class="yd-tile">' +
        '<div class="yd-tile-label">Best volume / TVL</div>' +
        '<div class="yd-tile-value blue">' + bestValue + "</div>" +
        '<div class="yd-tile-sub">' + bestSub + "</div>" +
      "</div>" +
      '<div class="yd-tile">' +
        '<div class="yd-tile-label">Dying meme tokens</div>' +
        '<div class="yd-tile-value">' + summary.dyingTokens + "</div>" +
        '<div class="yd-tile-sub">' + summary.dying + " rows: ATH 6m+ old, 75%+ below, down 90d</div>" +
      "</div>" +
      '<div class="yd-tile">' +
        '<div class="yd-tile-label">HL universe</div>' +
        '<div class="yd-tile-value">' + (universe.hlPerps || 0) + "</div>" +
        '<div class="yd-tile-sub">' + (universe.delisted || 0) + " delisted / " + (universe.tokensWithPools || 0) + " with pools</div>" +
      "</div>" +
    "</section>";
  }

  function filtersHtml(filteredCount) {
    var chips = [
      { key: "hl", label: "HL listed", on: true, fixed: true },
      { key: "solana", label: "Solana only", on: true, fixed: true },
      { key: "meme", label: "Memes only", on: true, fixed: true },
      { key: "dying", label: "Dying only", on: state.dyingOnly, fixed: false }
    ].map(function (chip) {
      var cls = "scanner-chip" + (chip.on ? " is-on" : "");
      if (chip.fixed) {
        return '<button type="button" class="' + cls + '" disabled aria-disabled="true">' + chip.label + "</button>";
      }
      return '<button type="button" class="' + cls + '" data-filter="' + chip.key + '" aria-pressed="' + (chip.on ? "true" : "false") + '">' + chip.label + "</button>";
    }).join("");
    var options = MIN_TVL_OPTIONS.map(function (opt) {
      return '<option value="' + opt.value + '"' + (state.minTvl === opt.value ? " selected" : "") + ">" + opt.label + "</option>";
    }).join("");
    var sortLabel = sortLabelOf(state.sortKey);
    return '<section class="section" aria-labelledby="screen-title">' +
      '<div class="sec-head"><span class="sec-index">01</span><h2 id="screen-title">Screen</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">Click a row for the why</span></div>' +
      '<div class="panel scanner-filters">' +
        '<div class="scanner-chips">' + chips + "</div>" +
        '<label class="scanner-min">Min TVL <select data-min-tvl>' + options + "</select></label>" +
        '<div class="scanner-sort">Sorted by <b>' + esc(sortLabel) + "</b> " + (state.sortDir === "asc" ? "low to high" : "high to low") +
          ' <button type="button" class="scanner-reset" data-reset>Reset</button></div>' +
        '<div class="scanner-count"><b>' + filteredCount + "</b> of " + rows.length + " rows</div>" +
      "</div>" +
    "</section>";
  }

  function referenceHtml() {
    var refs = M.referenceRows(rows).slice().sort(function (a, b) {
      return (b.pool ? b.pool.tvlUsd : 0) - (a.pool ? a.pool.tvlUsd : 0);
    });
    // Pin the Orca FARTCOIN/SOL pool, the one behind the live paper position,
    // even if another reference pool has more TVL.
    var pinned = refs.filter(function (r) {
      return r.token === "FARTCOIN" && r.pool && r.pool.dex === "orca" && r.pool.quoteSymbol === "SOL";
    })[0];
    var ref = pinned || refs[0];
    var body;
    if (!ref) {
      body = '<p class="scanner-ref-note">FARTCOIN/SOL is not in this snapshot. It may have failed the volume, TVL or token identity checks.</p>';
    } else {
      var t = ref.trend || {};
      body = '<div class="scanner-ref-head">' +
          '<span class="tag tag-blue">REFERENCE</span>' +
          '<b>' + esc(ref.token) + " / " + esc(ref.pool.quoteSymbol) + "</b>" +
          '<span class="muted">' + esc(dexLabel(ref.pool.dex)) + " / " + feeTierText(ref) + "</span>" +
        "</div>" +
        '<div class="scanner-ref-grid">' +
          refStat("TVL", M.fmtUsd(ref.pool.tvlUsd)) +
          refStat("24h volume", M.fmtUsd(ref.pool.volume24hUsd)) +
          refStat("Vol / TVL", M.fmtX(ref.pool.score)) +
          refStat("Implied fee APR", M.fmtPct(ref.pool.feeApr)) +
          refStat("ATH date", ref.ath ? M.formatAthDate(ref.ath.date) : "n/a") +
          refStat("% below ATH", ref.ath ? M.fmtPct(ref.ath.belowAth, { sign: true }) : "n/a", toneClass(ref.ath && ref.ath.belowAth)) +
          refStat("90d price", M.fmtPct(t.change90d, { sign: true }), toneClass(t.change90d)) +
          refStat("30d price", M.fmtPct(t.change30d, { sign: true }), toneClass(t.change30d)) +
          refStat("HL funding", M.fmtPct(ref.hl.fundingApr, { sign: true }), M.fundingTone(ref.hl.fundingApr)) +
          refStat("HL OI", M.fmtUsd(ref.hl.openInterestUsd)) +
          refStat("Vol 30d", M.fmtPct(t.vol30d)) +
        "</div>" +
        '<p class="scanner-ref-note">The pool behind the live FART/SOL paper position. It is here to check the screen against a pool we already know, and it is shown regardless of the filters above.</p>';
    }
    return '<section class="section" aria-labelledby="reference-title">' +
      '<div class="sec-head"><span class="sec-index">02</span><h2 id="reference-title">Known reference</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">FARTCOIN / SOL</span></div>' +
      '<div class="panel scanner-ref">' + body + "</div>" +
    "</section>";
  }

  function refStat(label, value, tone) {
    return '<div class="scanner-ref-stat"><span>' + esc(label) + "</span><b" + (tone ? ' class="' + tone + '"' : "") + ">" + value + "</b></div>";
  }

  function sortMark(key) {
    if (state.sortKey !== key) return "";
    return '<span class="scanner-sort-mark">' + (state.sortDir === "asc" ? "asc" : "desc") + "</span>";
  }

  function sortAttrs(key) {
    var active = state.sortKey === key;
    var aria = active ? (state.sortDir === "asc" ? "ascending" : "descending") : "none";
    return ' data-sort="' + key + '" tabindex="0" aria-sort="' + aria + '"';
  }

  function rowHtml(row, maxScore, index) {
    var t = row.trend || {};
    var expanded = !!state.expanded[row.rank];
    var flags = row.flags || [];
    var tokenMeta = "HL " + (row.hl.maxLeverage ? row.hl.maxLeverage + "x" : "listing") +
      " / OI " + M.fmtUsd(row.hl.openInterestUsd);
    var liquidityBasis = '<span class="scanner-basis" title="' + esc(row.pool.liquidityNote) + '">TVL</span>';
    var change7 = row.trend ? M.fmtPct(t.change7d, { sign: true }) : "n/a";
    var change30 = row.trend ? M.fmtPct(t.change30d, { sign: true }) : "n/a";
    var change90 = row.trend ? M.fmtPct(t.change90d, { sign: true }) : "n/a";
    var drawdown = row.trend ? M.fmtPct(t.drawdown90d, { sign: true }) : "n/a";
    var vol30 = row.trend ? M.fmtPct(t.vol30d) : "n/a";
    var athDate = row.ath ? M.formatAthDate(row.ath.date) : "n/a";
    var belowAth = row.ath ? M.fmtPct(row.ath.belowAth, { sign: true }) : "n/a";
    var funding = M.fmtPct(row.hl.fundingApr, { sign: true });
    var fundingTone = M.fundingTone(row.hl.fundingApr);
    var strongNegativeFunding = isFinite(row.hl.fundingApr) && row.hl.fundingApr <= -0.15;
    var fundingCell = funding + (strongNegativeFunding ? ' <span class="tag tag-crit">SHORTS PAY</span>' : "");

    var main = '<tr class="scanner-row' + (expanded ? " is-open" : "") + '" data-row="' + row.rank + '" tabindex="0" aria-expanded="' + (expanded ? "true" : "false") + '">' +
      '<td class="num scanner-rank" data-label="#">' +
        '<span class="scanner-rank-num">' + (index + 1) + "</span>" +
        '<span class="scanner-rank-toggle" aria-hidden="true">' + (expanded ? "-" : "+") + "</span>" +
      "</td>" +
      '<td data-label="Token"><span class="pool-name">' + esc(row.token) + "</span>" + refBadge(row) +
        '<div class="pool-meta">' + esc(tokenMeta) + "</div></td>" +
      '<td data-label="Pool"><span class="pool-name">' + esc(row.pool.name) + "</span>" +
        '<div class="pool-meta">' + esc(dexLabel(row.pool.dex)) + " / " + feeTierText(row) + "</div></td>" +
      cell("Liquidity", M.fmtUsd(row.pool.tvlUsd) + " " + liquidityBasis) +
      cell("24h volume", M.fmtUsd(row.pool.volume24hUsd)) +
      cell("Vol / liq", M.fmtX(row.pool.score), "blue") +
      cell("Score", scoreBar(row, maxScore)) +
      cell("Fee APR", M.fmtPct(row.pool.feeApr)) +
      cell("ATH date", athDate) +
      cell("Below ATH", belowAth, toneClass(row.ath && row.ath.belowAth)) +
      cell("7d", change7, toneClass(t.change7d)) +
      cell("30d", change30, toneClass(t.change30d)) +
      cell("90d", change90, toneClass(t.change90d)) +
      cell("Drawdown 90d", drawdown, toneClass(t.drawdown90d)) +
      cell("HL funding", fundingCell, fundingTone) +
      cell("HL OI", M.fmtUsd(row.hl.openInterestUsd)) +
      cell("Vol 30d", vol30) +
      '<td data-label="Trend">' + trendTag(row) +
        (flags.indexOf("fee-missing") >= 0 ? ' <span class="tag tag-warn">FEE N/A</span>' : "") +
      "</td>" +
    "</tr>";

    if (!expanded) return main;

    var risk = row.risk || {};
    var notes = (row.notes || []).map(function (note) { return "<li>" + esc(note) + "</li>"; }).join("");
    var links = [
      row.pool.sourceUrl ? '<a class="blue" href="' + esc(row.pool.sourceUrl) + '" target="_blank" rel="noopener">' + esc(dexLabel(row.pool.dex)) + " API</a>" : "",
      row.pool.pairUrl ? '<a class="blue" href="' + esc(row.pool.pairUrl) + '" target="_blank" rel="noopener">DexScreener pair</a>' : "",
      '<a class="blue" href="https://app.hyperliquid.xyz/trade/' + encodeURIComponent(row.token) + '" target="_blank" rel="noopener">Hyperliquid ' + esc(row.token) + "</a>"
    ].filter(Boolean).join(" / ");

    var detail = '<tr class="scanner-detail-row"><td colspan="18">' +
      '<div class="scanner-detail">' +
        '<p class="scanner-why">' + esc(M.why(row)) + "</p>" +
        '<div class="scanner-detail-grid">' +
          '<div><span>Liquidity basis</span><b>Total TVL</b><small>In-range USD is not exposed by the free APIs.</small></div>' +
          '<div><span>3x short liquidation</span><b class="amber">' +
            (risk.leverageAvailable === false ? "n/a" : M.fmtPct(risk.liquidationDistance, { sign: true })) + "</b><small>" +
            (risk.leverageAvailable === false
              ? "HL max " + (row.hl.maxLeverage === null ? "unknown" : row.hl.maxLeverage + "x") + ", 3x not available"
              : "MMR " + M.fmtPct(risk.maintenanceMargin) + " from HL " + (risk.maxLeverage || row.hl.maxLeverage) + "x max / " +
                (isFinite(risk.bufferSigmas) ? M.fmtNum(risk.bufferSigmas, 1) + " daily sigmas" : "no 30d vol")) + "</small></div>" +
          '<div><span>2 sigma day</span><b>' + M.fmtPct(risk.move2sigma1d, { sign: true }) + "</b><small>30d realised volatility</small></div>" +
          '<div><span>HL open interest</span><b>' + M.fmtUsd(row.hl.openInterestUsd) + "</b><small>" +
            (row.pool.tvlUsd > 0 ? M.fmtNum(row.hl.openInterestUsd / row.pool.tvlUsd, 1) + "x pool TVL" : "no TVL") + "</small></div>" +
          '<div><span>All-time high</span><b>' + (row.ath ? M.fmtUsd(row.ath.usd) : "n/a") + "</b><small>" +
            (row.ath
              ? M.formatAthDate(row.ath.date) + " / " + M.fmtPct(row.ath.belowAth, { sign: true }) + " below / " +
                Math.round(row.ath.ageDays) + "d old (CoinGecko)"
              : "unavailable; the peak test is unknown") + "</small></div>" +
          '<div><span>Meme source</span><b>' + esc(memeSourceLabel(row)) + "</b><small>" +
            esc(row.meme && row.meme.categories && row.meme.categories.length ? row.meme.categories.join(", ") : "no categories sourced") +
            "</small></div>" +
          '<div><span>Dying screen</span><b>' + esc(screenLabel(row)) + "</b><small>" +
            esc(row.screen && row.screen.reasons && row.screen.reasons.length ? row.screen.reasons.join("; ") : "all conditions met") +
            "</small></div>" +
          '<div><span>Token mint</span><b class="scanner-mint">' + esc(row.mint) + "</b><small>" +
            (isFinite(row.pool.priceRatioVsHl)
              ? "pool price " + M.fmtNum(row.pool.priceRatioVsHl, 2) + "x HL mark (0.8x to 1.25x band)"
              : "price ratio vs HL mark unavailable") + "</small></div>" +
          '<div><span>Pool fetched</span><b>' + esc(M.formatSnapshotTime(row.pool.fetchedAt)) + "</b><small>" +
            (row.pool.feeTierStatus === "live" ? esc(row.pool.feeTierSource || "source timestamp") : "fee tier not sourced") + "</small></div>" +
        "</div>" +
        (notes ? '<ul class="scanner-notes">' + notes + "</ul>" : "") +
        '<div class="scanner-detail-foot">' + links +
          '<span class="muted">Snapshot ' + esc(M.formatSnapshotTime(snapshot.generatedAt)) + "</span></div>" +
      "</div>" +
    "</td></tr>";

    return main + detail;
  }

  function tableHtml(filtered) {
    var maxScore = 0;
    filtered.forEach(function (row) {
      if (row.pool && isFinite(row.pool.score) && row.pool.score > maxScore) maxScore = row.pool.score;
    });
    var head = '<thead><tr>' +
      '<th class="num scanner-rank">#</th>' +
      "<th>Token</th>" +
      "<th>Pool / DEX</th>" +
      '<th class="num"' + sortAttrs("tvl") + ">Liq (TVL)" + sortMark("tvl") + "</th>" +
      '<th class="num"' + sortAttrs("volume") + ">24h vol" + sortMark("volume") + "</th>" +
      '<th class="num"' + sortAttrs("score") + ">Vol / liq</th>" +
      '<th class="num"' + sortAttrs("score") + ">Score" + sortMark("score") + "</th>" +
      '<th class="num"' + sortAttrs("feeApr") + ">Fee APR" + sortMark("feeApr") + "</th>" +
      '<th class="num"' + sortAttrs("athAge") + ">ATH date" + sortMark("athAge") + "</th>" +
      '<th class="num"' + sortAttrs("belowAth") + ">Below ATH" + sortMark("belowAth") + "</th>" +
      '<th class="num"' + sortAttrs("change7d") + ">7d" + sortMark("change7d") + "</th>" +
      '<th class="num"' + sortAttrs("change30d") + ">30d" + sortMark("change30d") + "</th>" +
      '<th class="num"' + sortAttrs("change90d") + ">90d" + sortMark("change90d") + "</th>" +
      '<th class="num"' + sortAttrs("drawdown") + ">DD 90d" + sortMark("drawdown") + "</th>" +
      '<th class="num"' + sortAttrs("funding") + ">HL funding" + sortMark("funding") + "</th>" +
      '<th class="num"' + sortAttrs("oi") + ">HL OI" + sortMark("oi") + "</th>" +
      '<th class="num"' + sortAttrs("vol30d") + ">Vol 30d" + sortMark("vol30d") + "</th>" +
      "<th>Trend</th>" +
    "</tr></thead>";

    var body;
    if (!filtered.length) {
      body = '<tbody><tr><td colspan="18"><div class="scanner-empty-row">No rows match these filters. ' +
        '<button type="button" class="scanner-reset" data-reset>Reset filters</button></div></td></tr></tbody>';
    } else {
      body = "<tbody>" + filtered.map(function (row, index) {
        return rowHtml(row, maxScore, index);
      }).join("") + "</tbody>";
    }

    return '<section class="section" aria-labelledby="pools-title">' +
      '<div class="sec-head"><span class="sec-index">03</span><h2 id="pools-title">Pools</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">' + filtered.length + " rows / sorted by " + esc(state.sortKey) + "</span></div>" +
      '<div class="panel scanner-table-panel">' +
        '<div class="term-table-wrap scanner-table-wrap">' +
          '<table class="term-table scanner-table">' + head + body + "</table>" +
        "</div>" +
        footnoteHtml() +
      "</div>" +
    "</section>";
  }

  function footnoteHtml() {
    var counts = snapshot && snapshot.excluded ? snapshot.excluded.counts || {} : {};
    var reasons = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
    var excluded = reasons.length
      ? reasons.map(function (reason) { return esc(counts[reason] + " x " + reason); }).join(" / ")
      : "none";
    var warnings = snapshot && snapshot.warnings ? snapshot.warnings.length : 0;
    var errors = snapshot && snapshot.errors ? snapshot.errors.length : 0;
    return '<div class="panel-foot scanner-foot">' +
      "<p><b>Screen.</b> Hyperliquid listed only. Solana only. Meme tokens only: CoinGecko categories plus the config override list. " +
        "TVL at or above the selected floor. 24h volume at least $10k. " +
        "Volume / TVL above 50x is treated as wash-looking and excluded. " +
        "<b>Dying</b> means the token is a meme, its all-time high is at least six months old and the price is at least 75% below it, " +
        "the 90d change is at least -30%, and it is not a 40%+ 7d crash. ATH and ATH date are CoinGecko; the discount uses the HL mark. " +
        "The fee APR is pool-wide and before IL; our concentrated share and LVR are not modelled here.</p>" +
      "<p><b>Excluded this refresh.</b> " + excluded + ". Errors " + errors + ", warnings " + warnings + ".</p>" +
      '<p><b>Refresh.</b> <code>node services/scanner/scan.js</code> writes <code>js/scanner-data.js</code> and <code>data/scanner-snapshot.json</code>. ' +
        'Sources: <a class="blue" href="' + esc((snapshot.sources && snapshot.sources.hyperliquid) || "") + '" target="_blank" rel="noopener">Hyperliquid</a> / ' +
        '<a class="blue" href="' + esc((snapshot.sources && snapshot.sources.dexscreener) || "") + '" target="_blank" rel="noopener">DexScreener</a> / ' +
        '<a class="blue" href="' + esc((snapshot.sources && snapshot.sources.coingecko) || "") + '" target="_blank" rel="noopener">CoinGecko</a> / ' +
        '<a class="blue" href="' + esc((snapshot.sources && snapshot.sources.orca) || "") + '" target="_blank" rel="noopener">Orca</a> / ' +
        '<a class="blue" href="' + esc((snapshot.sources && snapshot.sources.raydium) || "") + '" target="_blank" rel="noopener">Raydium</a> / ' +
        '<a class="blue" href="' + esc((snapshot.sources && snapshot.sources.meteora) || "") + '" target="_blank" rel="noopener">Meteora</a>.</p>' +
    "</div>";
  }

  function emptyPage() {
    return '<section class="identity scanner-identity" aria-labelledby="scanner-title">' +
      '<div class="identity-main">' +
        '<div class="eyebrow">Pool scanner / Hyperliquid listed</div>' +
        '<h1 id="scanner-title">No snapshot yet</h1>' +
        '<p class="identity-sub">The page reads a generated snapshot. Run the collector once and reload.</p>' +
      "</div>" +
      '<div class="identity-status">' +
        '<div class="status-line scanner-status--warn"><span class="status-dot" aria-hidden="true"></span><span>NO SNAPSHOT</span></div>' +
        '<div class="mock-status">STATIC PAGE</div>' +
      "</div>" +
    "</section>" +
    '<section class="section"><div class="panel scanner-empty">' +
      '<div class="wip-mark">RUN THE COLLECTOR</div>' +
      "<h2>One command</h2>" +
      "<p><code>node services/scanner/scan.js</code></p>" +
      "<p>The scanner fetches Hyperliquid perps, DexScreener Solana pools and the Orca, Raydium and Meteora fee APIs. " +
        "It writes <code>js/scanner-data.js</code>, which this page loads. No key, no wallet.</p>" +
    "</div></section>";
  }

  function render() {
    if (!snapshot) {
      root.innerHTML = emptyPage();
      return;
    }
    var filtered = M.applyFilters(rows, {
      minTvl: state.minTvl,
      dyingOnly: state.dyingOnly,
      sortKey: state.sortKey,
      sortDir: state.sortDir
    });
    root.innerHTML = identityHtml() + heroHtml() + filtersHtml(filtered.length) + referenceHtml() + tableHtml(filtered);
  }

  function toggleSort(key) {
    if (state.sortKey === key) {
      state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
    } else {
      state.sortKey = key;
      state.sortDir = "desc";
    }
  }

  function resetFilters() {
    state.dyingOnly = false;
    state.minTvl = 100000;
    state.sortKey = "score";
    state.sortDir = "desc";
  }

  var freshness = snapshot ? M.freshness(snapshot.generatedAt, Date.now()) : "missing";
  var statusLabel = !snapshot ? "NO SNAPSHOT"
    : freshness === "fresh" ? "PUBLIC SNAPSHOT"
    : freshness === "stale" ? "STALE SNAPSHOT"
    : "OLD SNAPSHOT";
  var statusKind = !snapshot ? "mock"
    : freshness === "fresh" ? "live"
    : freshness === "stale" ? "mixed"
    : "stale";

  UI.init("scanner", {
    meta: snapshot
      ? [M.formatSnapshotTime(snapshot.generatedAt), rows.length + " rows"]
      : ["Scanner", "No snapshot"],
    statusLabel: statusLabel,
    statusKind: statusKind,
    footer: {
      badge: false,
      copy: "Public pool snapshot from timestamped free sources. Fee APR is pool-wide and before IL; in-range liquidity is not sourced. Nothing here is a track record.",
      left: "Static prototype. Public snapshot, no wallet, no orders.",
      right: snapshot ? "Snapshot " + M.formatSnapshotTime(snapshot.generatedAt) : "No snapshot"
    }
  });

  var root = document.getElementById("scanner-root");

  root.addEventListener("click", function (e) {
    var target = e.target;
    if (!target || !target.closest) return;
    if (target.closest("a")) return;

    var sort = target.closest("[data-sort]");
    if (sort && root.contains(sort)) {
      toggleSort(sort.getAttribute("data-sort"));
      render();
      return;
    }

    var filter = target.closest("[data-filter]");
    if (filter) {
      if (filter.getAttribute("data-filter") === "dying") state.dyingOnly = !state.dyingOnly;
      render();
      return;
    }

    var reset = target.closest("[data-reset]");
    if (reset) {
      resetFilters();
      render();
      return;
    }

    var tr = target.closest("tr[data-row]");
    if (tr) {
      var key = tr.getAttribute("data-row");
      if (state.expanded[key]) delete state.expanded[key];
      else state.expanded[key] = true;
      render();
    }
  });

  root.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var target = e.target;
    if (!target || !target.closest) return;
    var sort = target.closest("[data-sort]");
    if (sort && !target.closest("button") && root.contains(sort)) {
      e.preventDefault();
      toggleSort(sort.getAttribute("data-sort"));
      render();
      return;
    }
    var tr = target.closest("tr[data-row]");
    if (tr) {
      e.preventDefault();
      var key = tr.getAttribute("data-row");
      if (state.expanded[key]) delete state.expanded[key];
      else state.expanded[key] = true;
      render();
    }
  });

  root.addEventListener("change", function (e) {
    var select = e.target && e.target.closest ? e.target.closest("[data-min-tvl]") : null;
    if (!select) return;
    state.minTvl = Number(select.value);
    render();
  });

  render();
})();
