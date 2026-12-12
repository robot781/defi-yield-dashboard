(function () {
  "use strict";

  var data = YDData.resolve(window.YDPaperState, window.YD_LIVE, {
    forceMock: YDData.forceMockRequested(),
    now: Date.now()
  });
  var prov = YDProvenance;
  var status = data.status;

  function esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  var statusKind = data.hasLiveSnapshot ? (status.mode === "live-stale" ? "stale" : "live") : "mock";
  var ageText = status.ageMs === null || status.ageMs === undefined ? "n/a" : prov.formatAge(status.ageMs);
  var snapshotText = data.generatedAt ? prov.formatUtc(data.generatedAt) : "No snapshot";

  UI.init("data", {
    data: data,
    meta: ["Data status", data.hasLiveSnapshot ? "Snapshot loaded" : "No snapshot"],
    footer: {
      right: "Field ledger / source health"
    }
  });

  var groups = [YDData.GROUPS.POOL, YDData.GROUPS.HL, YDData.GROUPS.POSITION, YDData.GROUPS.PAPER, YDData.GROUPS.DERIVED];
  var groupOrder = {};
  groups.forEach(function (g, i) { groupOrder[g] = i; });

  var ledgerRows = data.ledger.slice().sort(function (a, b) {
    var ga = groupOrder[a.group] === undefined ? 99 : groupOrder[a.group];
    var gb = groupOrder[b.group] === undefined ? 99 : groupOrder[b.group];
    return ga - gb;
  });

  var currentGroup = null;
  var rows = ledgerRows.map(function (entry) {
    var def = entry.group || "Other";
    var head = "";
    if (def !== currentGroup) {
      currentGroup = def;
      head = '<tr class="ledger-group"><td colspan="7">' + esc(def) + "</td></tr>";
    }
    var f = data.fields[entry.path];
    var value = data.formatValue(entry.kind, entry.value);
    var source = entry.source || (entry.expectedSource ? "expected: " + entry.expectedSource : "");
    var fetched = entry.fetchedAt ? prov.formatUtc(entry.fetchedAt) : "";
    var age = entry.fetchedAt ? prov.formatAge(prov.ageMs(entry)) : "";
    return head +
      '<tr>' +
        '<td class="ledger-field" data-label="Field"><span class="ledger-label">' + esc(entry.label) + '</span><span class="ledger-path">' + esc(entry.path) + "</span></td>" +
        '<td class="ledger-value" data-label="Value">' + esc(value) + "</td>" +
        '<td data-label="Status">' + UI.provBadge(f, { text: (prov.LABELS[f.status] || f.status) }) + "</td>" +
        '<td class="ledger-source" data-label="Source">' + esc(source) + "</td>" +
        '<td class="ledger-fetched" data-label="Fetched">' + esc(fetched) + "</td>" +
        '<td class="ledger-age" data-label="Age">' + esc(age) + "</td>" +
        '<td class="ledger-note" data-label="Note">' + esc(entry.note || "") + "</td>" +
      "</tr>";
  }).join("");

  var sources = (status.sources || []).map(function (s) {
    return '<div class="source-card">' +
      "<b>" + esc(s.source) + "</b>" +
      "<span>" + s.fields + " fields / fetched " + esc(prov.formatUtc(s.fetchedAt) || "n/a") + "</span>" +
      (s.sourceUrl ? '<a href="' + esc(s.sourceUrl) + '" rel="noreferrer">Open source</a>' : "") +
    "</div>";
  }).join("");

  var errors = (status.errors || []).map(function (e) {
    return "<li><b>" + esc(e.source) + "</b><span>" + esc(e.message) + "</span>" +
      (e.endpoint ? '<span class="ledger-path">' + esc(e.endpoint) + "</span>" : "") + "</li>";
  }).join("");
  var warnings = (status.warnings || []).map(function (w) {
    return "<li><b>" + esc(w.code || "warning") + "</b><span>" + esc(w.message) + "</span></li>";
  }).join("");

  var venue = status.venue;
  var venueLine = venue
    ? esc(venue.pair) + " on " + esc(venue.dex) + " / " + esc(venue.chain) + (venue.poolAddress ? " / " + esc(venue.poolAddress) : "")
    : "No venue in the snapshot.";

  var root = document.getElementById("data-root");
  root.innerHTML =
    '<section class="identity" aria-labelledby="data-title">' +
      '<div class="identity-main">' +
        '<div class="eyebrow">Data / provenance</div>' +
        '<h1 id="data-title">Data status</h1>' +
        '<p class="identity-sub">Every tracked field, its value, where it came from, when it was fetched and whether it is live, stale, input, mock or mixed. A live value without a source and timestamp is rejected.</p>' +
      "</div>" +
      '<div class="identity-status">' +
        '<div class="status-line ' + statusKind + '"><span class="status-dot" aria-hidden="true"></span><span>' + (data.hasLiveSnapshot ? "Snapshot loaded" : "No live snapshot") + "</span></div>" +
        '<div class="mock-status">' + (data.hasLiveSnapshot ? "LIVE / MIXED" : "MOCK") + "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="summary-title">' +
      '<div class="sec-head"><span class="sec-index">01</span><h2 id="summary-title">Snapshot</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">' + esc(snapshotText) + "</span></div>" +
      '<div class="panel pad">' +
        '<div class="data-summary-grid">' +
          '<div class="data-summary-cell"><span class="label">Live</span><b class="green">' + (data.counts.live || 0) + '</b><span class="muted">public source and inside its freshness budget</span></div>' +
          '<div class="data-summary-cell"><span class="label">Stale</span><b class="red">' + (data.counts.stale || 0) + '</b><span class="muted">sourced but past its budget</span></div>' +
          '<div class="data-summary-cell"><span class="label">Input</span><b class="blue">' + (data.counts.input || 0) + '</b><span class="muted">hand-entered strategy term or assumption</span></div>' +
          '<div class="data-summary-cell"><span class="label">Mock</span><b class="amber">' + (data.counts.mock || 0) + '</b><span class="muted">synthetic placeholder with a note</span></div>' +
          '<div class="data-summary-cell"><span class="label">Mixed</span><b class="amber">' + (data.counts.mixed || 0) + '</b><span class="muted">derived from inputs with different statuses</span></div>' +
          '<div class="data-summary-cell"><span class="label">Snapshot age</span><b>' + esc(ageText) + '</b><span class="muted">' + (data.hasLiveSnapshot ? "reload after a refresh" : "run the refresh command below") + "</span></div>" +
          '<div class="data-summary-cell"><span class="label">Live market fields</span><b>' + status.liveMarketFields + '</b><span class="muted">' + status.appliedLiveFields + " applied from the snapshot</span></div>" +
          '<div class="data-summary-cell"><span class="label">Venue</span><b class="data-address">' + esc(venue ? venue.dex : "none") + '</b><span class="muted">' + venueLine + "</span></div>" +
        "</div>" +
        (data.hasLiveSnapshot
          ? '<div class="data-ok">The pages load this snapshot from <code>js/live-data.js</code>. The browser makes no network call. The snapshot was generated ' + esc(ageText) + " ago.</div>"
          : '<div class="alert-box bad">No live snapshot is loaded. Every market value falls back to a labelled mock. Run <code>node services/market-data/snapshot.js</code> with network access and reload.</div>') +
        '<div class="refresh-commands">' +
          "<span class=\"label\">Refresh</span>" +
          "<code>node services/market-data/snapshot.js</code>" +
          "<code>node services/market-data/test/snapshot.test.js</code>" +
          "<code>node services/market-data/test/eval-live.js</code>" +
        "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="sources-title">' +
      '<div class="sec-head"><span class="sec-index">02</span><h2 id="sources-title">Source health</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">' + (sources ? "Grouped by source and fetch time" : "No live sources") + "</span></div>" +
      '<div class="panel pad">' +
        (sources ? '<div class="source-grid">' + sources + "</div>" : '<p class="panel-note">No live source succeeded in this snapshot. The errors below name each failed adapter.</p>') +
        '<div class="data-subhead"><span class="label">Errors</span>' +
          (errors ? '<ul class="error-list">' + errors + "</ul>" : '<div class="data-ok">No source errors in this snapshot.</div>') +
        "</div>" +
        (warnings ? '<div class="data-subhead"><span class="label">Warnings</span><ul class="error-list">' + warnings + "</ul></div>" : "") +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="ledger-title">' +
      '<div class="sec-head"><span class="sec-index">03</span><h2 id="ledger-title">Field ledger</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">' + data.ledger.length + " tracked fields</span></div>" +
      '<div class="panel">' +
        '<div class="ledger-wrap">' +
          '<table class="ledger-table" aria-label="Every tracked field with value, status, source, fetch time, age and note.">' +
            '<thead><tr><th scope="col">Field</th><th scope="col">Value</th><th scope="col">Status</th><th scope="col">Source</th><th scope="col">Fetched</th><th scope="col">Age</th><th scope="col">Note</th></tr></thead>' +
            "<tbody>" + rows + "</tbody>" +
          "</table>" +
        "</div>" +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="legend-title">' +
      '<div class="sec-head"><span class="sec-index">04</span><h2 id="legend-title">Legend</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">What each status means</span></div>' +
      '<div class="panel pad"><div class="legend-grid">' +
        '<div><span class="prov prov-live">LIVE</span><p>Fetched from a public endpoint and inside its freshness budget. The source and fetch time are shown.</p></div>' +
        '<div><span class="prov prov-stale">STALE</span><p>The last successful value, carried forward after a failed refresh or past its budget. It is never shown as live.</p></div>' +
        '<div><span class="prov prov-input">INPUT</span><p>A strategy term or stated assumption entered by hand. No public API can supply it.</p></div>' +
        '<div><span class="prov prov-mock">MOCK</span><p>A synthetic placeholder. It has a note and is replaced only by a sourced value or a decision.</p></div>' +
        '<div><span class="prov prov-mixed">MIXED</span><p>A derived value whose inputs disagree. The title lists every input status.</p></div>' +
      "</div></div>" +
    "</section>" +

    '<details class="about">' +
      '<summary>What this ledger does not claim</summary>' +
      '<div class="about-body">' +
        "<p>The pool-wide fee yield is live. Our concentrated share needs the position NFT and stays an assumption. The waterfall keeps the study IL calibration; the vol-implied LVR estimate is shown beside it, not wired in. Tail probabilities are stated assumptions, not measured base rates. Paper accruals and the equity history are synthetic. No key, wallet or account address is used anywhere.</p>" +
        '<p class="about-links"><a class="blue" href="index.html">Paper book</a> / <a class="blue" href="strategy.html">Strategy lab</a> / <a class="blue" href="README.md">README</a> / <a class="blue" href="ROADMAP.md">ROADMAP</a></p>' +
      "</div>" +
    "</details>";
})();
