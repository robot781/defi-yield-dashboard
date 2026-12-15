/* PnL breakdown ledger: node tests/pnl-breakdown.test.js
   The "How this is calculated" panel must show the same numbers the card and
   hero display, and its printed lines must add up to the displayed realised,
   unrealised, net PnL and equity for the committed fixture data. */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const P = require("../js/paper.js");
const PF = require("../js/portfolio.js");

const root = path.resolve(__dirname, "..");
const live = JSON.parse(fs.readFileSync(path.join(root, "data", "paper-position.json"), "utf8"));

function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

/* Same entries the overview builds: the top-level state is the legacy FART
   position, the other coins carry their own state. */
function overviewInput(state) {
  const coins = state.portfolio.coins.map(function (entry) {
    return {
      id: entry.id,
      strategyId: entry.strategyId,
      symbol: entry.symbol,
      quote: entry.quote,
      name: entry.name,
      marketFields: entry.marketFields,
      state: entry.id === "fart-sol" ? state : entry.state
    };
  });
  return { asOf: state.asOf, priceSource: state.priceSource, portfolio: { coins: coins } };
}

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }

const input = overviewInput(live);
const summary = PF.summarize(input);

function checkGroup(label, group) {
  const sum = group.rows
    .filter(function (r) { return r.tracked !== false && r.adds !== false; })
    .reduce(function (a, r) { return a + r.cents; }, 0);
  assert.strictEqual(sum, group.subtotalCents,
    label + " printed lines sum to " + sum + " cents but subtotal is " + group.subtotalCents + " cents");
  group.rows.forEach(function (r) {
    if (r.tracked !== false) assert.ok(Number.isInteger(r.cents), label + " row " + r.key + " has non-cent value");
  });
}

function checkLedger(label, L, snap, totals) {
  ["price", "net", "realised", "unrealised", "split", "equity"].forEach(function (g) {
    checkGroup(label + "." + g, L[g]);
  });
  near(L.derived.netExact, snap.netPnlUsd, 1e-6, label + " derived net");
  near(L.derived.realisedExact, snap.realisedPnlUsd, 1e-6, label + " derived realised");
  near(L.derived.unrealisedExact, snap.unrealisedPnlUsd, 1e-6, label + " derived unrealised");

  assert.strictEqual(L.price.subtotalCents, Math.round((snap.pool.pnlUsd + snap.short.unrealisedPnlUsd + (snap.realisedTradesPnlUsd || 0)) * 100));
  assert.strictEqual(L.net.subtotalCents, Math.round(snap.netPnlUsd * 100), label + " net subtotal");
  assert.strictEqual(L.realised.subtotalCents, Math.round(snap.realisedPnlUsd * 100), label + " realised subtotal");
  assert.strictEqual(L.unrealised.subtotalCents, Math.round(snap.unrealisedPnlUsd * 100), label + " unrealised subtotal");
  assert.strictEqual(L.equity.subtotalCents, Math.round(snap.equityUsd * 100), label + " equity subtotal");
  assert.strictEqual(L.split.subtotalCents, Math.round(snap.netPnlUsd * 100), label + " split net subtotal");

  // The ledger's printed totals match the card and hero formatting.
  assert.strictEqual(PF.usd(L.realised.subtotalCents / 100, { sign: true }), PF.usd(snap.realisedPnlUsd, { sign: true }), label + " realised card text");
  assert.strictEqual(PF.usd(L.unrealised.subtotalCents / 100, { sign: true }), PF.usd(snap.unrealisedPnlUsd, { sign: true }), label + " unrealised card text");
  assert.strictEqual(PF.usd(L.net.subtotalCents / 100, { sign: true }), PF.usd(snap.netPnlUsd, { sign: true }), label + " net card text");
  assert.strictEqual(PF.usd(L.equity.subtotalCents / 100, { decimals: 2 }), PF.usd(snap.equityUsd, { decimals: 2 }), label + " equity card text");
  if (totals) {
    assert.strictEqual(PF.usd(L.equity.subtotalCents / 100), PF.usd(totals.equityUsd), label + " hero equity text");
    assert.strictEqual(PF.usd(L.net.subtotalCents / 100, { sign: true }), PF.usd(totals.netPnlUsd, { sign: true }), label + " hero net text");
  }

  // Equity identity: start capital + net + injected = equity.
  const eq = L.equity.rows;
  const capital = eq.find(function (r) { return r.key === "e-capital"; });
  const net = eq.find(function (r) { return r.key === "e-net"; });
  const injected = eq.find(function (r) { return r.key === "e-injected"; });
  assert.strictEqual(capital.cents + net.cents + injected.cents, L.equity.subtotalCents, label + " equity lines");

  // Lines map to the snapshot fields the rest of the dashboard displays.
  const netRows = L.net.rows;
  const short = L.price.rows.find(function (r) { return r.key === "short"; });
  assert.strictEqual(short.cents, Math.round(snap.short.unrealisedPnlUsd * 100), label + " short leg");
  const fees = netRows.find(function (r) { return r.key === "fees"; });
  assert.strictEqual(fees.cents, Math.round(snap.feesEarnedUsd * 100), label + " fees line");
  const funding = netRows.find(function (r) { return r.key === "funding"; });
  assert.strictEqual(funding.cents, Math.round(snap.fundingReceivedUsd * 100), label + " funding line");
  const recost = netRows.find(function (r) { return r.key === "recost"; });
  assert.strictEqual(recost.cents, -Math.round(snap.recentreCostUsd * 100), label + " recentre cost line");

  // Untracked costs are explicit, never shown as zero.
  const tradeFees = netRows.find(function (r) { return r.key === "trade-fees"; });
  const gas = netRows.find(function (r) { return r.key === "gas"; });
  assert.strictEqual(tradeFees.tracked, false, label + " trading fees must be not tracked");
  assert.strictEqual(gas.tracked, false, label + " gas must be not tracked");
  assert.strictEqual(tradeFees.cents, null);
  assert.strictEqual(gas.cents, null);
  const html = PF.breakdownHtml(snap);
  assert.ok(/^<details class="yd-calc">/.test(html), label + " panel must be a details element");
  assert.ok(!/^<details[^>]*\bopen\b/.test(html), label + " panel must be collapsed by default");
  assert.ok(html.indexOf("<summary>How this is calculated</summary>") !== -1, label + " missing toggle label");
  assert.ok(html.indexOf("short size x (entry - mark)") !== -1, label + " missing short formula");
  assert.ok(html.indexOf("not tracked") !== -1, label + " missing not tracked rows");
  assert.ok(html.indexOf(PF.usd(L.net.subtotalCents / 100, { sign: true, decimals: 2 })) !== -1, label + " rendered net");
  assert.ok(html.indexOf(PF.usd(L.equity.subtotalCents / 100, { sign: true, decimals: 2 })) !== -1, label + " rendered equity");
  assert.ok(!/\bNaN\b|\bInfinity\b|>undefined<|\[object Object\]/.test(html), label + " broken value in HTML");
}

ok("committed fixture has three coin positions", () => {
  assert.strictEqual(summary.coins.length, 3);
  assert.ok(/^\d{4}-\d{2}-\d{2}/.test(live.asOf));
});

summary.coins.forEach(function (coin) {
  ok(coin.id + " breakdown lines sum to displayed realised, unrealised, net and equity", () => {
    const L = PF.breakdownLedger(coin.snapshot);
    checkLedger(coin.id, L, coin.snapshot, null);
  });
});

ok("portfolio breakdown lines sum to displayed net and hero equity", () => {
  const L = PF.portfolioBreakdownLedger(summary);
  const t = summary.totals;
  const snap = {
    config: { capitalUsd: t.capitalUsd },
    pool: { pnlUsd: summary.coins.reduce(function (a, c) { return a + c.snapshot.pool.pnlUsd; }, 0) },
    short: { unrealisedPnlUsd: summary.coins.reduce(function (a, c) { return a + c.snapshot.short.unrealisedPnlUsd; }, 0) },
    realisedTradesPnlUsd: summary.coins.reduce(function (a, c) { return a + (c.snapshot.realisedTradesPnlUsd || 0); }, 0),
    feesEarnedUsd: t.feesEarnedUsd,
    fundingReceivedUsd: t.fundingReceivedUsd,
    recentreCostUsd: t.recentreCostUsd,
    injectedUsd: t.injectedUsd,
    realisedPnlUsd: t.realisedPnlUsd,
    unrealisedPnlUsd: t.unrealisedPnlUsd,
    netPnlUsd: t.netPnlUsd,
    equityUsd: t.equityUsd
  };
  checkLedger("portfolio", L, snap, t);
  const html = PF.portfolioBreakdownHtml(summary);
  assert.ok(/^<details class="yd-calc yd-calc--total">/.test(html));
  assert.ok(!/^<details[^>]*\bopen\b/.test(html));
  assert.ok(html.indexOf("Equity check") !== -1);
  assert.ok(html.indexOf(PF.usd(L.equity.subtotalCents / 100, { decimals: 2 })) !== -1, "equity value missing from total panel");
});

ok("rounding residuals are printed as a line so sums stay exact to the cent", () => {
  const base = P.snapshot(live);
  const s = JSON.parse(JSON.stringify(base));
  s.pool.pnlUsd = 10.004;
  s.currentIlUsd = 0;
  s.short.unrealisedPnlUsd = 10.004;
  s.realisedTradesPnlUsd = 0;
  s.feesEarnedUsd = 0;
  s.collectedFeesUsd = 0;
  s.uncollectedFeesUsd = 0;
  s.fundingReceivedUsd = 0;
  s.recentreCostUsd = 0;
  s.injectedUsd = 0;
  s.realisedPnlUsd = 0;
  s.unrealisedPnlUsd = 20.008;
  s.netPnlUsd = 20.008;
  s.equityUsd = s.config.capitalUsd + 20.008;
  const L = PF.breakdownLedger(s);
  const rounding = L.price.rows.find(function (r) { return r.rounding; });
  assert.ok(rounding, "expected a rounding line");
  assert.strictEqual(rounding.cents, 1, "10.00 + 10.00 = 20.00 vs 20.01 subtotal needs +0.01");
  checkGroup("synthetic.price", L.price);
  checkGroup("synthetic.net", L.net);
  assert.ok(PF.breakdownHtml(s).indexOf("Rounding to cents") !== -1);
});

console.log("\n" + n + " pnl breakdown checks passed");
