/* Added margin is never hidden inside equity.
   - money in = capital + added margin, equity = money in + net, per book and total
   - every top-up renders as a book-history event with amount and reason
   - a restarted book looks like any fresh book: no run number, no old run anywhere
   - the portfolio net history does not jump on a top-up or a book opening later
   Run: node tests/added-margin.test.js */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const P = require("../js/paper.js");
const Port = require("../js/portfolio.js");
const C = require("../js/chart.js");

const legacy = JSON.parse(fs.readFileSync(path.join(__dirname, "../services/paper-engine/test/fixtures/legacy-paper-state.json"), "utf8"));

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

const REASON = "Short equity below maintenance at the worst price in the interval.";

function topups(count, totalAdded, totalReserve) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const added = totalAdded / count;
    const reserve = totalReserve / count;
    out.push({
      at: "2026-12-20 " + String(10 + Math.floor(i / 6)).padStart(2, "0") + ":" + String((i % 6) * 10).padStart(2, "0") + " UTC",
      amountUsd: added + reserve,
      fromReserveUsd: reserve,
      addedMarginUsd: added,
      worstPriceUsd: 0.13,
      reason: REASON
    });
  }
  return out;
}

function book(opts) {
  const st = JSON.parse(JSON.stringify(legacy));
  st.config.capitalUsd = 5000;
  st.accruals = Object.assign({}, st.accruals, {
    injectedUsd: opts.added || 0,
    reserveToMarginUsd: opts.reserve || 0
  });
  st.topups = opts.topups || [];
  if (opts.run) st.run = opts.run;
  if (opts.previousRuns) st.previousRuns = opts.previousRuns; // stale field from an older export
  st.engine = Object.assign({}, st.engine || {}, { openedAt: opts.openedAt || "2026-12-14T12:06:00.000Z", eventsFile: "data/paper-events-x.jsonl" });
  st.history = opts.history || [{ date: "2026-12-14", equityUsd: 5000, moneyInUsd: 5000 }];
  return st;
}

// What an older engine build exported for a restarted book. The dashboard must
// ignore it: the old run is dropped "like it never happened".
const RUN1 = {
  run: 1,
  openedAt: "2026-12-14 12:06 UTC",
  closedAt: "2026-12-21 04:00 UTC",
  capitalUsd: 5000,
  addedMarginUsd: 1502.64,
  reserveToMarginUsd: 555.56,
  moneyInUsd: 6502.64,
  equityUsd: 4708.75,
  netPnlUsd: -1793.89,
  archiveDir: "data/archive/useless-sol-run1-2026-12-21",
  reason: "Unlucky entry into the 2026-12-20 USELESS pump."
};

function portfolio(books) {
  return {
    asOf: "2026-12-21 04:00 UTC",
    priceSource: "LIVE",
    portfolio: {
      coins: books.map((b, i) => ({
        id: ["fart-sol", "trump-usdc", "useless-sol"][i],
        symbol: ["FARTCOIN", "TRUMP", "USELESS"][i],
        quote: ["SOL", "USDC", "SOL"][i],
        name: "Book " + i,
        state: b
      }))
    }
  };
}

const injectedBook = book({ added: 1502.64, reserve: 555.56, topups: topups(20, 1502.64, 0).concat(topups(3, 0, 555.56)) });
const cleanBook = book({});

ok("per book: money in = capital + added margin, equity = money in + net, net % of money in", () => {
  [injectedBook, cleanBook].forEach((st) => {
    const s = P.snapshot(st);
    near(s.moneyInUsd, s.config.capitalUsd + s.addedMarginUsd, 1e-9);
    near(s.equityUsd, s.moneyInUsd + s.netPnlUsd, 1e-6);
    near(s.netPct, s.netPnlUsd / s.moneyInUsd, 1e-12);
  });
  const s = P.snapshot(injectedBook);
  near(s.addedMarginUsd, 1502.64, 1e-9);
  near(s.reserveToMarginUsd, 555.56, 1e-9);
  assert.strictEqual(s.topups.length, 23);
});

ok("portfolio totals: same identity, a restarted book counts as a fresh book", () => {
  const restarted = book({ run: 2, previousRuns: [RUN1] });
  const sum = P.portfolioSnapshot(portfolio([cleanBook, injectedBook, restarted]));
  const t = sum.totals;
  near(t.moneyInUsd, 15000 + 1502.64, 1e-6);
  near(t.equityUsd, t.moneyInUsd + t.netPnlUsd, 1e-6);
  near(t.netPct, t.netPnlUsd / t.moneyInUsd, 1e-12);
  near(t.capitalUsd, 15000, 1e-9, "the old run's capital is not counted");
  assert.strictEqual(t.previousRuns, undefined);
  assert.strictEqual(t.allRunsNetUsd, undefined);
  assert.strictEqual(t.archivedNetUsd, undefined);
  assert.strictEqual(t.topupCount, 23);
  assert.strictEqual(t.freshTopupCount, 20);
});

ok("the card shows money in next to equity and lists every top-up with amount and reason", () => {
  const sum = Port.summarize(portfolio([cleanBook, injectedBook]));
  const html = Port.coinCardHtml(sum.coins[1], {});
  assert.ok(html.indexOf("ADDED MARGIN $1,503") !== -1, "header badge");
  assert.ok(/<span>Money in<\/span><b class="warn">\$6,503<\/b>/.test(html), "money in row");
  assert.ok(html.indexOf("Includes $1,503 added margin: fresh money put in over 20 top-ups") !== -1);
  assert.ok(html.indexOf("Book history:&nbsp;<span class=\"warn\">23 top-ups, 20 with new money</span>") !== -1, "history summary");
  assert.ok(html.indexOf("$1,502.64 added margin (new money) over 20 top-ups; $555.56 moved from the book's own reserve first.") !== -1, "history head");
  assert.ok(html.indexOf("Margin top-up / 2026-12-20") !== -1, "top-up event row");
  assert.ok(html.indexOf("$75.13 added margin. " + REASON) !== -1, "amount and reason");
  const full = Port.bookHistoryHtml(sum.coins[1].snapshot, injectedBook, 100);
  assert.ok(full.indexOf("no new money, $185.19 from reserve. " + REASON) !== -1, "reserve top-up shown separately");
  assert.ok(/older events in the engine log/.test(html), "list is capped and says so");
  assert.ok(html.indexOf("injectedUsd") === -1 && html.indexOf("injected") === -1, "plain words only");
  const clean = Port.coinCardHtml(sum.coins[0], {});
  assert.ok(clean.indexOf("ADDED MARGIN") === -1);
  assert.ok(clean.indexOf("no margin top-ups") !== -1);
  assert.ok(/<span>Money in<\/span><b class="yd-neutral">\$5,000<\/b>/.test(clean));
});

ok("history events are newest first and include the open and re-centres", () => {
  const st = JSON.parse(JSON.stringify(injectedBook));
  st.recentres = [{ date: "2026-12-16", at: "2026-12-16 08:00 UTC", reason: "Below range 3h", costUsd: 1.98, ratio: 0.0014 }];
  const s = P.snapshot(st);
  const ev = Port.historyEvents(s, st);
  assert.strictEqual(ev.length, 23 + 1 + 1);
  assert.strictEqual(ev[ev.length - 1].kind, "open");
  for (let i = 1; i < ev.length; i++) assert.ok(String(ev[i - 1].at) >= String(ev[i].at), "sorted desc");
  assert.ok(ev.some((e) => e.kind === "recentre" && /Cost \$1\.98/.test(e.detail)));
});

ok("a restarted book looks like a normal book opened that day: no run number, no old run", () => {
  const restarted = book({ run: 2, previousRuns: [RUN1], openedAt: "2026-12-21T04:10:00.000Z" });
  const sum = Port.summarize(portfolio([cleanBook, cleanBook, restarted]));
  const card = Port.coinCardHtml(sum.coins[2], {});
  const totals = Port.totalsHtml(sum, { projection: { netPct: 0, netUsd: 0 } });
  const hist = Port.bookHistoryHtml(sum.coins[2].snapshot, restarted);
  assert.ok(card.indexOf("Opened / 2026-12-21 04:10 UTC") !== -1, "opening is on the book history as a normal open");
  assert.ok(card.indexOf("Fresh $5,000 book.") !== -1);
  [card, totals, hist].forEach((html) => {
    assert.ok(!/archiv/i.test(html), "no archive mention: " + html.match(/.{0,60}archiv.{0,60}/i));
    assert.ok(!/\brun\s*[12]\b/i.test(html), "no run number: " + html.match(/.{0,60}\brun\s*[12].{0,60}/i));
    assert.ok(!/restart/i.test(html), "no restart label");
    assert.ok(!/all runs/i.test(html), "no all-runs line");
    assert.ok(html.indexOf("1,794") === -1, "old run's net is nowhere");
  });
  assert.strictEqual(typeof Port.previousRunsHtml, "undefined");
});

ok("totals tile shows money in and its split, or says there is none", () => {
  const withAdded = Port.totalsHtml(Port.summarize(portfolio([cleanBook, injectedBook, cleanBook])), {});
  assert.ok(withAdded.indexOf("<span>Money in</span><b class=\"warn\">$16,503</b>") !== -1);
  assert.ok(withAdded.indexOf("$15,000 start + $1,503 added margin (fresh money, 20 top-ups); $556 more came from the books' own reserve") !== -1, withAdded);
  assert.ok(/Net = equity \$[\d,]+ - money in \$16,503/.test(withAdded));
  const none = Port.totalsHtml(Port.summarize(portfolio([cleanBook, cleanBook, cleanBook])), {});
  assert.ok(none.indexOf("No added margin: equity is start capital + net") !== -1);
});

ok("ledger equity check: start + added margin + net = equity, reserve is shown but not added", () => {
  const L = Port.breakdownLedger(P.snapshot(injectedBook));
  const rows = L.equity.rows;
  const added = rows.find((r) => r.key === "e-injected");
  const reserve = rows.find((r) => r.key === "e-reserve");
  assert.strictEqual(added.label, "+ Added margin (fresh money)");
  assert.strictEqual(added.cents, 150264);
  assert.strictEqual(reserve.adds, false);
  assert.strictEqual(reserve.cents, 55556);
  const summed = rows.filter((r) => r.adds !== false).reduce((s, r) => s + r.cents, 0);
  assert.strictEqual(summed, L.equity.subtotalCents);
});

ok("portfolio net history does not jump on a top-up or on a book opening later", () => {
  const a = book({ history: [
    { date: "2026-12-19", equityUsd: 4900, moneyInUsd: 5000 },
    { date: "2026-12-20", equityUsd: 5150, moneyInUsd: 5300 }, // +300 added margin, -150 net
    { date: "2026-12-21", equityUsd: 5160, moneyInUsd: 5300 }
  ] });
  const b = book({ history: [
    { date: "2026-12-19", equityUsd: 5050 }, // predates moneyInUsd: falls back to capital
    { date: "2026-12-20", equityUsd: 5060 },
    { date: "2026-12-21", equityUsd: 5070, moneyInUsd: 5000 }
  ] });
  const restarted = book({ run: 2, previousRuns: [RUN1], history: [{ date: "2026-12-21", equityUsd: 5000, moneyInUsd: 5000 }] });
  const pts = Port.historyPoints(portfolio([a, b, restarted]));
  assert.deepStrictEqual(pts.map((p) => p.date), ["2026-12-19", "2026-12-20", "2026-12-21"]);
  assert.deepStrictEqual(pts.map((p) => Math.round(p.netPnlUsd)), [-50, -90, -70]);
  // Raw equity would jump by the new book's 5,000 on 12-21:
  assert.ok(pts[2].equityUsd - pts[1].equityUsd > 4000);
  const svg = C.equitySpark({ points: pts, valueKey: "netPnlUsd", label: "Net PnL vs money in" });
  assert.ok(svg.indexOf("Net PnL vs money in from 2026-12-19 to 2026-12-21") !== -1);
  assert.ok(svg.indexOf("<path") !== -1);
});

ok("added margin without an exported top-up list (state from before this change) is still flagged", () => {
  const old = book({ added: 1502.64 });
  delete old.topups;
  const s = P.snapshot(old);
  const html = Port.bookHistoryHtml(s, old);
  assert.ok(html.indexOf("$1,503 added margin, list arrives with the next engine tick") !== -1, html);
  assert.ok(html.indexOf("no margin top-ups") === -1);
});

ok("a fresh book's near-zero PnL prints $0, not a red -$0", () => {
  assert.strictEqual(Port.usd(-0.0001, { sign: true }), "$0");
  assert.strictEqual(Port.usd(-0.004, { sign: true, decimals: 2 }), "$0.00");
  assert.strictEqual(Port.usd(-0.006, { sign: true, decimals: 2 }), "-$0.01");
  assert.strictEqual(Port.usd(0.6, { sign: true }), "+$1");
  assert.ok(Port.pnlMiniRow("Unrealised", Port.usd(-0.0001, { sign: true })).indexOf('class="red"') === -1);
});

console.log("\n" + n + " added margin checks passed");
