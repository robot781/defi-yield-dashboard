(function () {
  "use strict";

  var store;
  try {
    store = YDPresets.create(window.localStorage);
  } catch (e) {
    store = YDPresets.create({ getItem: function () { return null; }, setItem: function () {}, removeItem: function () {} });
  }

  var forceMock = YDData.forceMockRequested();
  var now = Date.now();
  var baseState = window.YDPaperState;
  var override = store.getPaperOverride();
  var overridden = YDPaper.applyOverride(baseState, override);
  var resolved = YDData.resolve(overridden, window.YD_LIVE, {
    forceMock: forceMock,
    now: now
  });
  var data = resolved;
  var state = resolved.state;
  var activeOverride = !!override;
  var engine = state.engine || null;

  var usd = function (n, o) { return UI.fmtUsd(n, o); };
  var pct = function (n, o) { return UI.fmtPct(n, o); };
  var price = UI.fmtPrice;

  function esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function field(path) { return data.fields[path]; }
  function value(path, kind) {
    var f = field(path);
    return f ? data.formatValue(kind || f.kind, f.value) : "n/a";
  }

  function isLegacyFart(entry) {
    return entry.id === "fart-sol" ||
      (entry.strategyId && state.strategy && entry.strategyId === state.strategy.id) ||
      entry.symbol === "FARTCOIN";
  }

  function portfolioInput() {
    var pf = state.portfolio;
    var entries = [];
    if (pf && Array.isArray(pf.coins) && pf.coins.length) {
      pf.coins.forEach(function (entry) {
        var st;
        if (isLegacyFart(entry)) {
          st = state;
        } else {
          var coinOverride = store.getCoinOverride ? store.getCoinOverride(entry.id) : null;
          var coinEntry = coinOverride
            ? Object.assign({}, entry, { state: YDPaper.applyOverride(entry.state, coinOverride) })
            : entry;
          st = YDPortfolio.stateWithLiveMarks(coinEntry, window.YD_LIVE, { forceMock: forceMock, now: now });
        }
        entries.push({
          id: entry.id,
          strategyId: entry.strategyId,
          symbol: entry.symbol,
          quote: entry.quote,
          name: entry.name,
          marketFields: entry.marketFields,
          state: st
        });
      });
    } else {
      entries.push({
        id: (state.strategy && state.strategy.id) || "fart-sol",
        strategyId: state.strategy && state.strategy.id,
        symbol: "FARTCOIN",
        quote: "SOL",
        name: state.strategy && state.strategy.name,
        state: state
      });
    }
    return { asOf: state.asOf, priceSource: state.priceSource, portfolio: { coins: entries } };
  }

  var pfInput = portfolioInput();
  var coinOverrideIds = [];
  (state.portfolio && Array.isArray(state.portfolio.coins) ? state.portfolio.coins : []).forEach(function (entry) {
    if (!isLegacyFart(entry) && store.getCoinOverride && store.getCoinOverride(entry.id)) coinOverrideIds.push(entry.id);
  });
  var summary = YDPortfolio.summarize(pfInput);
  var totals = summary.totals;
  var proj = YDPaper.portfolioProjection(pfInput);
  var history = YDPortfolio.historyPoints(pfInput);
  var started = summary.coins.length
    ? summary.coins.map(function (c) {
        return (c.state.openedAt || c.state.asOf || "").slice(0, 10);
      }).filter(Boolean).sort()[0]
    : (state.openedAt || state.asOf || "").slice(0, 10);
  var latestEngineAt = null;
  summary.coins.forEach(function (c) {
    var e = c.state.engine;
    if (e && e.lastTickAt && (!latestEngineAt || e.lastTickAt > latestEngineAt)) latestEngineAt = e.lastTickAt;
  });
  var engineAt = latestEngineAt ? latestEngineAt.slice(0, 16).replace("T", " ") + " UTC" : null;
  var structure = String(state.strategy && state.strategy.structure || "").split(":")[0].trim();
  var poolRatio = YDRange.fmtQuote(state.marks.ratio, "fart-sol");
  var hlFart = state.marks.hlFartUsd === undefined ? state.marks.fartUsd : state.marks.hlFartUsd;
  var fartCoinId = "fart-sol";
  summary.coins.forEach(function (c) {
    if (c.symbol === "FARTCOIN") fartCoinId = c.id;
  });

  function secHead(id, title, meta) {
    return '<div class="sec-head"><h2 id="' + id + '">' + esc(title) +
      '</h2><span class="sec-rule" aria-hidden="true"></span><span class="sec-meta">' + meta + "</span></div>";
  }

  function marketTile(label, main, sub) {
    return '<div class="yd-market-tile"><span>' + esc(label) + "</span><b>" + main + "</b><small>" + sub + "</small></div>";
  }

  UI.init("overview", {
    data: data,
    meta: [],
    footer: {
      badge: false,
      copy: "Paper book. Market marks follow the public snapshot; strategy terms are manual inputs.",
      left: "Static prototype / no wallet / no orders",
      right: engineAt ? "Marks " + engineAt : "Marks mock"
    }
  });

  var multi = summary.coins.length > 1;
  var title = multi ? "Hedged LP paper portfolio" : (state.strategy && state.strategy.name);
  var subVenue = multi
    ? summary.coins.length + " Orca Whirlpools + Hyperliquid shorts / same rules / $" +
      totals.capitalUsd.toLocaleString("en-US", { maximumFractionDigits: 0 }) + " capital"
    : (state.strategy && state.strategy.venue) + (structure ? " / " + structure : "");

  var root = document.getElementById("overview-root");
  root.innerHTML =
    '<section class="identity yd-identity" aria-labelledby="overview-title">' +
      '<div class="identity-main">' +
        '<div class="eyebrow">Yield manager / paper book</div>' +
        '<h1 id="overview-title">' + esc(title) + "</h1>" +
        '<p class="identity-sub">' + esc(subVenue) + " / paper since " + esc(started) + "</p>" +
      "</div>" +
    "</section>" +

    YDPortfolio.totalsHtml(summary, {
      projection: proj,
      sparkHtml: YDChart.equitySpark({ points: history, valueKey: "netPnlUsd", label: "Net PnL vs money in", width: 240, height: 44 }),
      sparkNote: "Net PnL vs money in / " + history.length + " daily marks"
    }) +

    '<section class="section" aria-labelledby="position-title">' +
      secHead("position-title", "Paper position", "<span>Paper since " + esc(started) + " / " +
        totals.inRangeCount + " of " + totals.coinCount + " in range</span>") +
      '<div class="yd-portfolio-cards">' +
        YDPortfolio.cardsHtml(pfInput, { summary: summary, override: activeOverride, overrideCoinId: fartCoinId, overrideCoinIds: coinOverrideIds }) +
      "</div>" +
    "</section>" +

    '<section class="section" aria-labelledby="market-title">' +
      secHead("market-title", "Market inputs", '<a class="blue" href="data.html">Sources</a> / ' + esc(engineAt || state.marks.asOf || "mock")) +
      '<div class="panel yd-market">' +
        '<div class="yd-market-grid">' +
          marketTile("Pool ratio", poolRatio, "FART / SOL pool mark") +
          marketTile("HL short price", price(hlFart, 5), "FART-USD short mark") +
          marketTile("Funding 7d", value("market.fundingApr7d", "pct"), "annualised mean") +
        "</div>" +
      "</div>" +
    "</section>" +

    '<details class="about">' +
      '<summary>What is real, what is mock, what is next</summary>' +
      '<div class="about-body">' +
        '<div class="about-grid">' +
          "<div><h3>Real math</h3><p>CLMM value and composition, liquidation from margin, the cost waterfall, shocks, LVR and paper mark-to-market. Deterministic and unit tested.</p></div>" +
          "<div><h3>Live inputs</h3><p>Pool marks, Hyperliquid marks, funding, TVL, volume and 30d ratio volatility for every coin. Every field carries a source and fetch time on the Data page.</p></div>" +
          (engine
            ? "<div><h3>Paper engine</h3><p>Each coin follows the same range and re-centre rules, fees from Orca fee growth, the short resized at each re-centre, IL and hedge marked from the same snapshot. The forward APR stays a model assumption.</p></div>"
            : "<div><h3>Input or mock</h3><p>Position terms are inputs. Fee and IL calibration, accruals, history and tail probabilities are mock. The fee share needs the position NFT and stays an assumption.</p></div>") +
        "</div>" +
        '<p class="about-links"><a class="blue" href="strategy.html">Strategy lab</a> / <a class="blue" href="data.html">Data status</a> / <a class="blue" href="scanner.html">Scanner (work in progress)</a> / <a class="blue" href="README.md">README</a> / <a class="blue" href="ROADMAP.md">ROADMAP</a></p>' +
      "</div>" +
    "</details>";
})();
