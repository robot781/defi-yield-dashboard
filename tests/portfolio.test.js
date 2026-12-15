/* Multi-coin portfolio dashboard contract: realised/unrealised reconciliation
   per coin and in total, and the card/total HTML rendering.
   Run: node tests/portfolio.test.js */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const P = require("../js/paper.js");
const Port = require("../js/portfolio.js");
const R = require("../js/range.js");

const legacy = JSON.parse(fs.readFileSync(path.join(__dirname, "../services/paper-engine/test/fixtures/legacy-paper-state.json"), "utf8"));

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

function coinState(meta) {
  const st = JSON.parse(JSON.stringify(legacy));
  st.strategy = {
    id: meta.id + "-hedged-lp",
    name: meta.symbol + "/" + meta.quote + " hedged LP",
    venue: "Orca Whirlpool + Hyperliquid " + meta.symbol + " short",
    structure: "Semi delta-neutral"
  };
  st.openedAt = meta.openedAt || "2026-12-14 10:00 UTC";
  st.asOf = "2026-12-14 11:00 UTC";
  const ratio = meta.base / meta.quote;
  st.config = Object.assign({}, st.config, {
    capitalUsd: meta.capitalUsd,
    poolUsd: meta.capitalUsd * 2 / 3,
    shortNotionalUsd: meta.capitalUsd * 2 / 3,
    marginUsd: meta.capitalUsd * 2 / 9,
    reserveUsd: meta.capitalUsd / 9,
    entryRatio: ratio * 1.001,
    entryFartUsd: meta.base * 1.001,
    entrySolUsd: meta.quote,
    entryHlFartUsd: meta.hl * 1.001,
    rangeLow: ratio * 0.98,
    rangeHigh: ratio * 1.08,
    baseRangeLow: ratio * 0.98,
    baseRangeHigh: ratio * 1.08
  });
  st.marks = {
    fartUsd: meta.base,
    solUsd: meta.quote,
    ratio,
    poolFartUsd: meta.base,
    poolSolUsd: meta.quote,
    hlFartUsd: meta.hl,
    hlSolUsd: meta.quote,
    source: "Test snapshot",
    asOf: "2026-12-14 11:00 UTC",
    status: "live"
  };
  st.accruals = {
    feesEarnedUsd: meta.fees,
    fundingReceivedUsd: meta.funding,
    recentreCostUsd: meta.cost,
    recentres: (meta.recentres || []).length,
    realisedPnlUsd: meta.realised,
    injectedUsd: 0
  };
  st.recentres = meta.recentres || [];
  st.history = [
    { date: "2026-12-14", equityUsd: meta.capitalUsd + meta.realised + meta.fees + meta.funding - meta.cost }
  ];
  st.engine = {
    schema: "yd.paper-engine-state/1",
    mode: "live",
    tickMinutes: 10,
    triggerHours: 3,
    tickCount: 42,
    lastTickAt: "2026-12-14T11:00:00.000Z",
    feeSource: "orca-fee-growth",
    below: { hours: 0, side: null, since: null },
    reserveUsd: meta.capitalUsd / 9,
    injectedUsd: 0,
    shortNotionalUsd: meta.capitalUsd * 2 / 3
  };
  return st;
}

const fart = coinState({
  id: "fart-sol", symbol: "FARTCOIN", quote: "SOL", capitalUsd: 15000,
  base: 0.05839, quote: 57.189, hl: 0.0585, fees: 135.68, funding: 0, cost: 0, realised: 0,
  recentres: [{ date: "2026-12-13", at: "2026-12-13 01:00 UTC", ratio: 0.001, costUsd: 0, reason: "Test" }]
});
const trump = coinState({
  id: "trump-usdc", symbol: "TRUMP", quote: "USDC", capitalUsd: 5000,
  base: 0.82, quote: 1.0, hl: 0.819, fees: 3.2, funding: -0.4, cost: 1.1, realised: 8.5,
  recentres: [{ date: "2026-12-15", at: "2026-12-15 02:00 UTC", ratio: 0.82, costUsd: 1.1, reason: "Below range 3h" }]
});
const useless = coinState({
  id: "useless-sol", symbol: "USELESS", quote: "SOL", capitalUsd: 5000,
  base: 0.079, quote: 57.2, hl: 0.0789, fees: 4.1, funding: 0.3, cost: 0.9, realised: -2.0,
  recentres: []
});

const portfolio = {
  asOf: "2026-12-14 11:00 UTC",
  priceSource: "LIVE",
  portfolio: {
    schema: "yd.paper-portfolio/1",
    asOf: "2026-12-14 11:00 UTC",
    priceSource: "LIVE",
    capitalUsd: 25000,
    coins: [
      { id: "fart-sol", strategyId: "fart-sol-hedged-lp", symbol: "FARTCOIN", quote: "SOL", name: "FARTCOIN/SOL hedged LP", marketFields: { baseUsd: "market.fartUsd", quoteUsd: "market.solUsd", hlBaseUsd: "market.hlFartUsd" }, state: fart },
      { id: "trump-usdc", strategyId: "trump-usdc-hedged-lp", symbol: "TRUMP", quote: "USDC", name: "TRUMP/USDC hedged LP", marketFields: { baseUsd: "market.trumpUsd", quoteUsd: "market.usdcUsd", hlBaseUsd: "market.hlTrumpUsd", hlQuoteUsd: "market.usdcUsd" }, state: trump },
      { id: "useless-sol", strategyId: "useless-sol-hedged-lp", symbol: "USELESS", quote: "SOL", name: "USELESS/SOL hedged LP", marketFields: { baseUsd: "market.uselessUsd", quoteUsd: "market.uselessSolUsd", hlBaseUsd: "market.hlUselessUsd", hlQuoteUsd: "market.uselessSolUsd" }, state: useless }
    ]
  }
};

ok("every coin state is valid and reconciles realised + unrealised = net", () => {
  [fart, trump, useless].forEach((st) => {
    assert.deepStrictEqual(P.validateState(st), []);
    const s = P.snapshot(st);
    near(s.realisedPnlUsd + s.unrealisedPnlUsd, s.netPnlUsd, 0.01, st.strategy.name);
  });
});

ok("the portfolio total is the exact sum of the coins", () => {
  const sum = Port.summarize(portfolio);
  assert.strictEqual(sum.coins.length, 3);
  const expected = { capitalUsd: 0, equityUsd: 0, realisedPnlUsd: 0, unrealisedPnlUsd: 0, netPnlUsd: 0, feesEarnedUsd: 0 };
  sum.coins.forEach((c) => {
    const s = c.snapshot;
    near(s.realisedPnlUsd + s.unrealisedPnlUsd, s.netPnlUsd, 0.01, c.symbol);
    expected.capitalUsd += s.config.capitalUsd;
    expected.equityUsd += s.equityUsd;
    expected.realisedPnlUsd += s.realisedPnlUsd;
    expected.unrealisedPnlUsd += s.unrealisedPnlUsd;
    expected.netPnlUsd += s.netPnlUsd;
    expected.feesEarnedUsd += s.feesEarnedUsd;
  });
  Object.keys(expected).forEach((k) => near(sum.totals[k], expected[k], 0.01, "total " + k));
  near(sum.totals.realisedPnlUsd + sum.totals.unrealisedPnlUsd, sum.totals.netPnlUsd, 0.01, "total split");
  near(sum.totals.capitalUsd, 25000, 0.01);
  near(sum.totals.yieldPct, sum.totals.netPnlUsd / sum.totals.capitalUsd, 1e-12);
  near(sum.totals.netPct, sum.totals.yieldPct, 1e-12);
});

ok("the total HTML shows equity, realised, unrealised, net and yield", () => {
  const sum = Port.summarize(portfolio);
  const proj = P.portfolioProjection(portfolio);
  const html = Port.totalsHtml(sum, { projection: proj, sparkHtml: "<svg></svg>", sparkNote: "1 daily mark" });
  assert.ok(/Paper equity/.test(html));
  assert.ok(/Realised/.test(html));
  assert.ok(/Unrealised/.test(html));
  assert.ok(/Net/.test(html));
  assert.ok(/Yield/.test(html));
  assert.ok(/hero-net/.test(html) && /net-figure/.test(html));
  assert.ok(html.includes(Port.usd(sum.totals.equityUsd)), "total equity missing");
  assert.ok(html.includes(Port.usd(sum.totals.realisedPnlUsd, { sign: true })), "total realised missing");
  assert.ok(html.includes(Port.usd(sum.totals.unrealisedPnlUsd, { sign: true })), "total unrealised missing");
  assert.ok(html.includes(Port.usd(sum.totals.netPnlUsd, { sign: true })), "total net missing");
  assert.ok(!/NaN|undefined|\[object Object\]/.test(html), "broken value in totals");
});

ok("one compact card per coin carries the range desk and the PnL visuals", () => {
  const sum = Port.summarize(portfolio);
  const html = Port.cardsHtml(portfolio, { summary: sum });
  assert.strictEqual((html.match(/class="panel yd-coin-card"/g) || []).length, 3);
  assert.ok(/data-coin="fart-sol"/.test(html));
  assert.ok(/data-coin="trump-usdc"/.test(html));
  assert.ok(/data-coin="useless-sol"/.test(html));
  assert.ok(/FARTCOIN\/SOL hedged LP/.test(html));
  assert.ok(/TRUMP\/USDC hedged LP/.test(html));
  assert.ok(/USELESS\/SOL hedged LP/.test(html));
  assert.ok(/TRUMP \/ USDC/.test(html), "TRUMP/USDC range unit missing");
  assert.ok(/USELESS \/ SOL/.test(html), "USELESS/SOL should display its base/quote pair");
  assert.ok(/FARTCOIN \/ SOL/.test(html), "FARTCOIN/SOL should display its base/quote pair");
  assert.ok(!/SOL \/ USELESS/.test(html), "USELESS/SOL must not auto-flip to SOL / USELESS");
  assert.ok(!/SOL \/ FARTCOIN/.test(html), "FARTCOIN/SOL must not auto-flip to SOL / FARTCOIN");
  assert.ok(!/USDC \/ TRUMP/.test(html), "TRUMP/USDC stays in its direct direction");
  const subs = html.match(/class="rp-limit-sub"[^>]*>([^<]+)</g) || [];
  assert.strictEqual(subs.length, 6, "expected a pair sublabel under every range bound");
  subs.forEach((s) => {
    const body = s.replace(/^[^>]*>/, "").replace(/<$/, "");
    assert.ok(/^(FARTCOIN|USELESS|TRUMP) \/ (SOL|USDC)$/.test(body), "range unit should be base/quote: " + body);
  });
  const prices = html.match(/class="yd-coin-price">([^<]+)</g) || [];
  assert.strictEqual(prices.length, 3, "expected a per-coin pool ratio");
  prices.forEach((p) => {
    const body = p.replace(/^[^>]*>/, "").replace(/<$/, "");
    assert.ok(/^0\.\d{6}$/.test(body), "pool headline should be a 6-decimal quote ratio, not USD: " + body);
  });
  assert.strictEqual((html.match(/Hyperliquid short: price \$\d+\.\d{1,3}, liquidation \$\d+\.\d{1,3} \([+-]?\d+%\)/g) || []).length, 3, "short summary line should appear once on every card");
  assert.ok(!/HL short price|HL short liq|Short liq \$/.test(html), "short USD labels must leave the marks line and range bar");
  assert.ok(!/rp-mark--liq|rp-mark-label|rp-liq-zone/.test(html), "liquidation drawing must stay off the overview range bar");
  const bands = html.match(/class="rp-band" style="left:([\d.]+)%;width:([\d.]+)%"/g) || [];
  assert.strictEqual(bands.length, 3, "expected one range band per coin card");
  assert.strictEqual(new Set(bands).size, 1, "every card should share the same centered range window: " + bands.join(" | "));
  const band = bands[0].match(/left:([\d.]+)%;width:([\d.]+)%/);
  assert.ok(Math.abs(Number(band[1]) - (100 - Number(band[2]) - Number(band[1]))) < 0.02, "range band should be centered: " + bands[0]);
  assert.ok(!/Marks [^<]*\$/.test(html), "marks line must not show USD prices");
  assert.strictEqual((html.match(/rp-band/g) || []).length >= 3, true, "range band missing on a card");
  assert.strictEqual((html.match(/yd-stack/g) || []).length >= 3, true, "PnL stack missing on a card");
  assert.strictEqual((html.match(/class="yd-pnl-mini"/g) || []).length, 3, "PnL mini block missing");
  assert.ok(/Realised/.test(html) && /Unrealised/.test(html) && /Net/.test(html) && /Yield/.test(html));
  assert.ok(/IL estimate/.test(html) && /Hedge \/ short/.test(html));
  assert.ok(/Re-centre log/.test(html) && /Below range/.test(html));
  assert.ok(/paper-head-note/.test(html));
  assert.ok(!/NaN|undefined|\[object Object\]/.test(html), "broken value in cards");
});

ok("the range desk labels follow the coin instead of hardcoding FART/SOL", () => {
  const html = R.axisHtml({
    low: 0.8036, high: 0.8856, now: 0.82, entry: 0.8208, solUsd: 1,
    quote: "fart-sol", baseSymbol: "TRUMP", quoteSymbol: "USDC",
    lowerWidthPct: 2, upperWidthPct: 8, liqPrice: 1.2, recentres: [],
    compactLegend: true, showOccupancy: true, showLiqZone: true
  });
  assert.ok(/TRUMP \/ USDC/.test(html), "base/quote unit missing");
  assert.ok(/TRUMP price now/.test(html), "aria label should name TRUMP");
  assert.ok(!/FART \/ SOL/.test(html), "FART/SOL leaked into the TRUMP desk");
});

ok("live snapshot marks overlay a non-legacy coin only when present and fresh", () => {
  const now = Date.parse("2026-12-14T11:00:00.000Z");
  const live = {
    generatedAt: new Date(now).toISOString(),
    fields: {
      "market.trumpUsd": { value: 1.23, status: "live", source: "DexScreener token pairs", fetchedAt: new Date(now - 60000).toISOString(), maxAgeMs: 300000 },
      "market.usdcUsd": { value: 1, status: "live", source: "DexScreener token pairs", fetchedAt: new Date(now - 60000).toISOString(), maxAgeMs: 300000 },
      "market.hlTrumpUsd": { value: 1.22, status: "live", source: "Hyperliquid metaAndAssetCtxs", fetchedAt: new Date(now - 1000).toISOString(), maxAgeMs: 60000 }
    }
  };
  const entry = portfolio.portfolio.coins[1];
  const st = Port.stateWithLiveMarks(entry, live, { now });
  near(st.marks.fartUsd, 1.23, 1e-12);
  near(st.marks.ratio, 1.23, 1e-12);
  near(st.marks.hlFartUsd, 1.22, 1e-12);
  assert.strictEqual(st.marks.status, "live");
  assert.strictEqual(st.priceSource, "LIVE");
  assert.strictEqual(entry.state.marks.fartUsd, 0.82, "input state must not be mutated");
  const mock = Port.stateWithLiveMarks(entry, live, { now, forceMock: true });
  near(mock.marks.fartUsd, 0.82, 1e-12);
  const stale = Port.stateWithLiveMarks(entry, live, { now: now + 10 * 60000 });
  assert.strictEqual(stale.marks.status, "stale");
});

ok("per-coin local overrides mark only their own overview card", () => {
  const html = Port.cardsHtml(portfolio, { summary: Port.summarize(portfolio), override: false, overrideCoinId: "fart-sol", overrideCoinIds: ["trump-usdc"] });
  const cards = html.split('<article class="panel yd-coin-card"').slice(1);
  assert.strictEqual(cards.length, 3);
  assert.ok(!/LOCAL OVERRIDE/.test(cards[0]), "FART card should not carry a badge without a legacy override");
  assert.ok(/LOCAL OVERRIDE/.test(cards[1]), "TRUMP card should carry the local override badge");
  assert.ok(!/LOCAL OVERRIDE/.test(cards[2]), "USELESS card should stay clean");
});

ok("live max leverage overlays per-coin maintenance margin and liquidation on non-legacy cards", () => {
  const now = Date.parse("2026-12-14T11:00:00.000Z");
  const fetched = new Date(now - 1000).toISOString();
  const live = {
    generatedAt: new Date(now).toISOString(),
    fields: {
      "market.trumpUsd": { value: 0.82, status: "live", source: "DexScreener token pairs", fetchedAt: fetched, maxAgeMs: 300000 },
      "market.usdcUsd": { value: 1, status: "live", source: "DexScreener token pairs", fetchedAt: fetched, maxAgeMs: 300000 },
      "market.hlTrumpUsd": { value: 0.819, status: "live", source: "Hyperliquid metaAndAssetCtxs", fetchedAt: fetched, maxAgeMs: 60000 },
      "market.hlTrumpMaxLeverage": { value: 10, status: "live", source: "Hyperliquid metaAndAssetCtxs", fetchedAt: fetched, maxAgeMs: 60000 },
      "market.uselessUsd": { value: 0.079, status: "live", source: "DexScreener token pairs", fetchedAt: fetched, maxAgeMs: 300000 },
      "market.uselessSolUsd": { value: 57.2, status: "live", source: "DexScreener token pairs", fetchedAt: fetched, maxAgeMs: 300000 },
      "market.hlUselessUsd": { value: 0.0789, status: "live", source: "Hyperliquid metaAndAssetCtxs", fetchedAt: fetched, maxAgeMs: 60000 },
      "market.hlUselessMaxLeverage": { value: 3, status: "live", source: "Hyperliquid metaAndAssetCtxs", fetchedAt: fetched, maxAgeMs: 60000 }
    }
  };
  const trumpEntry = Object.assign({}, portfolio.portfolio.coins[1]);
  const uselessEntry = Object.assign({}, portfolio.portfolio.coins[2]);
  // Committed pre-split shape: shared 1/6 mm, idle reserve, no hlMaxLeverage key in marketFields.
  trumpEntry.marketFields = Object.assign({}, trumpEntry.marketFields);
  uselessEntry.marketFields = Object.assign({}, uselessEntry.marketFields);
  delete trumpEntry.marketFields.hlMaxLeverage;
  delete uselessEntry.marketFields.hlMaxLeverage;
  trumpEntry.state = JSON.parse(JSON.stringify(trumpEntry.state));
  uselessEntry.state = JSON.parse(JSON.stringify(uselessEntry.state));
  trumpEntry.state.config.mm = 1 / 6;
  uselessEntry.state.config.mm = 1 / 6;
  const oldMargin = trumpEntry.state.config.marginUsd;
  const oldReserve = trumpEntry.state.config.reserveUsd;
  assert.ok(oldReserve > 0, "fixture should carry the old idle reserve");
  const trumpSt = Port.stateWithLiveMarks(trumpEntry, live, { now });
  const uselessSt = Port.stateWithLiveMarks(uselessEntry, live, { now });
  near(trumpSt.config.mm, 0.05, 1e-12, "TRUMP 10x -> 5%");
  near(uselessSt.config.mm, 1 / 6, 1e-12, "USELESS 3x -> 16.7%");
  assert.strictEqual(trumpSt.config.reserveUsd, 0, "legacy reserve folds into cross margin");
  near(trumpSt.config.marginUsd, oldMargin + oldReserve, 0.02);
  const trumpSnap = P.snapshot(trumpSt);
  const exp = trumpSt.config.entryHlFartUsd * (1 + trumpSt.config.marginUsd / trumpSt.config.shortNotionalUsd) / (1 + 0.05);
  near(trumpSnap.short.liqPrice, exp, 1e-6);
  assert.ok(trumpSnap.short.liqPrice > trumpSnap.config.entryHlFartUsd * (1 + oldMargin / trumpSt.config.shortNotionalUsd) / (1 + 1 / 6), "new cross-margin + 5% mm must push liquidation further out");
});

console.log("\n" + n + " portfolio checks passed");
