/* Gate tests for real Hyperliquid funding on the short legs. Offline: all
   network is a local HTTP server serving fixed payloads.
   node services/paper-engine/test/funding.test.js */
"use strict";

const assert = require("assert");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const FND = require("../src/funding");
const E = require("../src/engine");
const S = require("../src/state");
const P = require("../../../js/paper.js");
const PF = require("../../../js/portfolio.js");
const cfg = require("../config.json");

const HOUR = 60 * 60 * 1000;
const T0 = Date.parse("2026-12-12T00:00:00.000Z");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "yd-funding-"));

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

function makeState(openedAt, qtyFart, marginUsd) {
  return {
    openedAt: new Date(openedAt).toISOString(),
    position: {
      openedAt: new Date(openedAt).toISOString(),
      qtyFart: qtyFart,
      marginUsd: marginUsd === undefined ? 1000 : marginUsd,
      shortEntryFartUsd: 2,
      entryFartUsd: 2
    },
    accruals: { fundingReceivedUsd: 0 },
    lastTick: { ts: openedAt, hlFartUsd: 2 },
    recentres: []
  };
}

function candles(list) {
  return FND.candlesToMap(list.map((c) => ({ t: c.t, o: c.o, c: c.o })));
}

/* ---- pure sign and accounting tests ---- */

ok("short RECEIVES funding when the rate is positive and PAYS when it is negative", () => {
  near(FND.shortFundingUsd(1000, 2, 0.0001), 0.2, 1e-12, "positive rate pays shorts");
  near(FND.shortFundingUsd(1000, 2, -0.0002), -0.4, 1e-12, "negative rate costs shorts");
  const state = makeState(T0, 1000, 500);
  const history = [
    { t: T0 + 1 * HOUR, r: 0.0001 },
    { t: T0 + 2 * HOUR, r: -0.0002 }
  ];
  const marks = candles([
    { t: T0 + 1 * HOUR, o: 2.0 },
    { t: T0 + 2 * HOUR, o: 2.5 }
  ]);
  const res = FND.accrueHistory(state, { history, candles: marks, nowTs: T0 + 2.5 * HOUR, coin: "TEST" });
  assert.strictEqual(res.hours, 2);
  // +0.2 received, then 1000 x 2.5 x -0.0002 = -0.5 paid.
  near(state.accruals.fundingReceivedUsd, -0.3, 1e-12, "net funding");
  near(state.position.marginUsd, 500 - 0.3, 1e-12, "funding settles into margin");
  assert.strictEqual(state.funding.available, undefined);
  assert.strictEqual(state.funding.appliedThroughTs, T0 + 2 * HOUR);
  // Idempotent: re-running the same history applies nothing.
  const res2 = FND.accrueHistory(state, { history, candles: marks, nowTs: T0 + 2.5 * HOUR, coin: "TEST" });
  assert.strictEqual(res2.hours, 0);
  near(state.accruals.fundingReceivedUsd, -0.3, 1e-12, "no double accrual");
  near(state.position.marginUsd, 500 - 0.3, 1e-12, "margin unchanged on replay");
});

ok("a positive-only rate leaves the short up by qty x mark x rate x hours", () => {
  const state = makeState(T0, 2000, 100);
  const history = [];
  const marks = [];
  for (let i = 1; i <= 5; i++) {
    history.push({ t: T0 + i * HOUR, r: 0.000125 });
    marks.push({ t: T0 + i * HOUR, o: 3.2 });
  }
  FND.accrueHistory(state, { history, candles: candles(marks), nowTs: T0 + 5 * HOUR, coin: "TEST" });
  near(state.accruals.fundingReceivedUsd, 2000 * 3.2 * 0.000125 * 5, 1e-9);
  assert.ok(state.accruals.fundingReceivedUsd > 0, "positive rate must credit a short");
  assert.strictEqual(state.funding.hours, 5);
});

ok("hours before open are skipped and hours split across a re-centre leg", () => {
  const state = makeState(T0, 1000, 100);
  // Re-centre at T0 + 2.5h: old leg qty 1000 (entry mark 2.0), new leg qty 500.
  state.recentres.push({
    ts: T0 + 2.5 * HOUR,
    at: new Date(T0 + 2.5 * HOUR).toISOString(),
    shortNotionalBefore: 1000 * 2.0,
    shortNotionalAfter: 500 * 4.0
  });
  state.position.openedAt = new Date(T0 + 2.5 * HOUR).toISOString();
  state.position.qtyFart = 500;
  state.position.shortEntryFartUsd = 4.0;
  const history = [
    { t: T0 - HOUR, r: 0.01 },          // before open -> ignored
    { t: T0 + 1 * HOUR, r: 0.001 },     // leg 0, mark 2 -> 1000*2*0.001 = 2
    { t: T0 + 2 * HOUR, r: 0.001 },     // leg 0, mark 3 -> 1000*3*0.001 = 3
    { t: T0 + 3 * HOUR, r: 0.001 },     // leg 1, mark 4 -> 500*4*0.001 = 2
    { t: T0 + 4 * HOUR, r: 0.001 }      // leg 1, mark 5 -> 500*5*0.001 = 2.5
  ];
  const marks = candles([
    { t: T0, o: 2.0 },
    { t: T0 + 1 * HOUR, o: 2.0 },
    { t: T0 + 2 * HOUR, o: 3.0 },
    { t: T0 + 3 * HOUR, o: 4.0 },
    { t: T0 + 4 * HOUR, o: 5.0 }
  ]);
  const res = FND.accrueHistory(state, { history, candles: marks, nowTs: T0 + 4 * HOUR, coin: "TEST" });
  assert.strictEqual(res.hours, 4);
  near(state.accruals.fundingReceivedUsd, 2 + 3 + 2 + 2.5, 1e-9);
  near(state.accruals.fundingReceivedUsd, 9.5, 1e-9, "sum of leg-weighted hours");
  assert.strictEqual(state.funding.legs.length, 2);
  near(state.funding.legs[0].qtyFart, 1000, 1e-9);
  near(state.funding.legs[1].qtyFart, 500, 1e-9);
});

ok("a new re-centre records shortQtyBefore/After and exact leg sizes are used", () => {
  const params = Object.assign(E.coinParams(cfg.params, cfg.coins[0], 10), { capitalUsd: 15000, poolUsd: 10000 });
  const SOL = 100;
  const RATIO = 0.001;
  function sample(ts, ratio) {
    return {
      ts, fartUsd: ratio * SOL, solUsd: SOL, hlFartUsd: ratio * SOL,
      poolFartUsd: ratio * SOL, poolSolUsd: SOL,
      tokenDecimalsA: 9, tokenDecimalsB: 6, tokenDecimalsFart: 6, tokenDecimalsSol: 9,
      fartIsA: false, feeGrowthA: "0", feeGrowthB: "0", feeGrowthFart: "0", feeGrowthSol: "0",
      poolLiquidity: 4e12, poolFeePerDay: 0.00025, poolTvlUsd: 400000
    };
  }
  const state = E.openPositionState(params, sample(T0, RATIO)).state;
  const below = RATIO * 0.97;
  for (let i = 1; i <= 3; i++) {
    E.tick(state, sample(T0 + i * HOUR, below), { mode: "backtest", feeApr: 0, tickMinutes: 60, force: true });
  }
  assert.strictEqual(state.recentres.length, 1);
  assert.ok(state.recentres[0].shortQtyBefore > 0);
  assert.ok(state.recentres[0].shortQtyAfter > 0);
  near(state.recentres[0].shortQtyAfter, state.position.qtyFart, 1e-9);
  const legs = FND.resolveLegs(state, new Map([[T0, { t: T0, o: RATIO * SOL, c: RATIO * SOL }]]));
  assert.strictEqual(legs.length, 2);
  near(legs[0].qtyFart, state.recentres[0].shortQtyBefore, 1e-9);
  near(legs[1].qtyFart, state.position.qtyFart, 1e-9);
});

ok("parsers read HL fundingHistory, metaAndAssetCtxs, predictedFundings and candles", () => {
  const hist = FND.parseFundingHistory([
    { coin: "X", fundingRate: "0.0000125", premium: "0.0001", time: 1797404400037 },
    { coin: "X", fundingRate: "-0.00005", premium: "0", time: 1797400800000 }
  ], "X");
  assert.strictEqual(hist.length, 2);
  assert.strictEqual(hist[0].t, 1797400800000);
  near(hist[0].r, -0.00005, 1e-12);
  near(hist[1].r, 0.0000125, 1e-12);
  const meta = FND.parseMetaAndAssetCtxs([
    { universe: [{ name: "A", maxLeverage: 10 }, { name: "B", maxLeverage: 3 }] },
    [{ funding: 0.00001, markPx: "0.0602", oraclePx: "0.0601" }, { funding: -0.00002, markPx: "1.5", oraclePx: "1.49" }]
  ]);
  near(meta.A.fundingHourly, 0.00001, 1e-12);
  near(meta.A.markPx, 0.0602, 1e-12);
  near(meta.A.oraclePx, 0.0601, 1e-12);
  assert.strictEqual(meta.A.maxLeverage, 10);
  near(meta.B.fundingHourly, -0.00002, 1e-12);
  assert.strictEqual(meta.NOPE, undefined);
  const pred = FND.parsePredictedFundings([
    ["A", [["BinPerp", { fundingRate: "0.00005", nextFundingTime: 1, fundingIntervalHours: 4 }],
           ["HlPerp", { fundingRate: "0.0000125", nextFundingTime: 2, fundingIntervalHours: 1 }]]]
  ]);
  near(pred.A.fundingHourly, 0.0000125, 1e-12);
  assert.strictEqual(pred.A.nextFundingTime, 2);
  const cs = FND.parseCandles([{ t: 1797390000000, o: "0.06093", c: "0.06163" }], "X");
  assert.strictEqual(cs[0].t, 1797390000000);
  near(cs[0].o, 0.06093, 1e-12);
  // Mark at hour: exact open, else nearest prior close, else next open.
  const cm = FND.candlesToMap([{ t: T0, o: 1, c: 1.1 }, { t: T0 + HOUR, o: 2, c: 2.1 }]);
  assert.strictEqual(FND.markAtHour(cm, T0, null).mark, 1);
  near(FND.markAtHour(cm, T0 + 30 * 60 * 1000, null).mark, 1.1, 1e-12, "prior close fills a missing hour");
  assert.strictEqual(FND.markAtHour(new Map(), T0 + 3 * HOUR, 9).mark, 9, "fallback mark with no candles");
});

ok("no HL perp: funding stays 0 and the panel says 'no HL perp', never a fake $0", async () => {
  const p = Object.assign(E.coinParams(cfg.params, cfg.coins[0], 10), { capitalUsd: 15000, poolUsd: 10000 });
  const seedSample = { ts: T0, fartUsd: 0.1, solUsd: 100, hlFartUsd: 0.1, poolFartUsd: 0.1, poolSolUsd: 100, source: "test", status: "live" };
  const state = E.openPositionState(p, seedSample).state;
  const ctx = {
    cfg: FND.fundingDefaults({ funding: { enabled: true } }),
    cache: { schema: FND.CACHE_SCHEMA, coins: {} },
    live: { fetchedAt: T0, coins: { FARTCOIN: { fundingHourly: 0.00001, markPx: 0.05 } } }
  };
  const res = await FND.accrueForCoin(state, { id: "noper", symbol: "NOPER", hlCoin: "NOPER" }, ctx, { now: T0 + 2 * HOUR });
  assert.strictEqual(res.available, false);
  assert.strictEqual(res.reason, "no HL perp");
  assert.strictEqual(state.accruals.fundingReceivedUsd, 0);
  assert.strictEqual(state.funding.available, false);
  assert.strictEqual(state.funding.reason, "no HL perp");
  // Paper export + panel: explicit "no HL perp" text, no fake $0.00 funding value.
  const paper = S.paperStateFromEngine(state, seedSample, { coin: { id: "noper", symbol: "NOPER", quote: "SOL", hlCoin: "NOPER" } });
  assert.strictEqual(paper.funding.available, false);
  assert.strictEqual(paper.funding.reason, "no HL perp");
  assert.strictEqual(paper.accruals.fundingReceivedUsd, 0);
  const snap = P.snapshot(paper);
  assert.strictEqual(snap.fundingMeta.available, false);
  const L = PF.breakdownLedger(snap);
  const fundRow = L.net.rows.find((r) => r.key === "funding");
  assert.strictEqual(fundRow.cents, 0);
  assert.strictEqual(fundRow.text, "no HL perp");
  const html = PF.breakdownHtml(snap);
  assert.ok(html.indexOf("no HL perp") !== -1, "breakdown must say no HL perp");
  assert.ok(html.indexOf('<span class="yd-calc-val muted">no HL perp</span>') !== -1, "funding value cell must read no HL perp");
  assert.ok(html.indexOf("short notional x funding APR") === -1, "old fake APR formula must be gone");
  const summary = PF.summarize({ asOf: paper.asOf, priceSource: paper.priceSource, portfolio: { coins: [
    { id: "noper", symbol: "NOPER", quote: "SOL", name: "NOPER/SOL hedged LP", state: paper }
  ] } });
  const cardHtml = PF.cardsHtml(summary, { summary });
  assert.ok(cardHtml.indexOf("Funding <b>no HL perp</b>") !== -1, "card details must say no HL perp");
  // Failed live metadata: nothing invented either.
  const state2 = makeState(T0, 1000, 500);
  const badCtx = { cfg: FND.fundingDefaults({ funding: { enabled: true } }), cache: { schema: FND.CACHE_SCHEMA, coins: {} }, live: null, liveError: "offline" };
  const r2 = await FND.accrueForCoin(state2, { id: "x", symbol: "X", hlCoin: "X" }, badCtx, { now: T0 + HOUR });
  assert.strictEqual(r2.available, null);
  assert.strictEqual(state2.accruals.fundingReceivedUsd, 0);
  assert.ok(/unavailable/.test(state2.funding.reason));
});

/* ---- local HL mock server ---- */

function makeMockServer(opts) {
  opts = opts || {};
  const counts = { meta: 0, predicted: 0, history: [], candles: [] };
  let fail429 = !!opts.fail429Once;
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      let msg;
      try { msg = JSON.parse(body); } catch (e) { res.writeHead(400); res.end("bad json"); return; }
      const nowFn = opts.now || (() => Date.now());
      if (msg.type === "metaAndAssetCtxs") {
        counts.meta += 1;
        const payload = [
          { universe: (opts.coins || [
            { name: "FARTCOIN", maxLeverage: 10 },
            { name: "TRUMP", maxLeverage: 10 }
          ]).map((c) => ({ name: c.name, maxLeverage: c.maxLeverage })) },
          (opts.coins || [
            { name: "FARTCOIN", maxLeverage: 10, funding: 0.00002, markPx: 0.05 },
            { name: "TRUMP", maxLeverage: 10, funding: -0.00001, markPx: 0.82 }
          ]).map((c) => ({ funding: c.funding, markPx: String(c.markPx), oraclePx: String(c.markPx), openInterest: "1", prevDayPx: "1", dayNtlVlm: "1" }))
        ];
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(payload));
        return;
      }
      if (msg.type === "predictedFundings") {
        counts.predicted += 1;
        const coins = opts.coins || [{ name: "FARTCOIN", funding: 0.00002 }, { name: "TRUMP", funding: -0.00001 }];
        const payload = coins.map((c) => [c.name, [["HlPerp", { fundingRate: String(c.funding), nextFundingTime: nowFn(), fundingIntervalHours: 1 }]]]);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(payload));
        return;
      }
      if (msg.type === "fundingHistory") {
        const nowTs = nowFn();
        counts.history.push({ coin: msg.coin, startTime: msg.startTime, at: nowTs });
        if (fail429) {
          fail429 = false;
          res.writeHead(429, { "content-type": "application/json", "retry-after": "0.01" });
          res.end("{}");
          return;
        }
        const rate = msg.coin === "TRUMP" ? -0.0001 : (opts.rate === undefined ? 0.0002 : opts.rate);
        const out = [];
        const first = Math.ceil(msg.startTime / HOUR) * HOUR;
        const last = Math.floor(nowTs / HOUR) * HOUR;
        const pageCap = opts.pageCap === undefined ? 500 : opts.pageCap;
        for (let t = first; t <= last; t += HOUR) {
          if (out.length >= pageCap) break;
          out.push({ coin: msg.coin, fundingRate: String(rate), premium: "0", time: t });
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(out));
        return;
      }
      if (msg.type === "candleSnapshot") {
        const nowTs = nowFn();
        counts.candles.push({ coin: msg.req.coin, startTime: msg.req.startTime, endTime: msg.req.endTime, at: nowTs });
        const coinDef = (opts.coins || []).find((x) => x.name === msg.req.coin);
        const mark = opts.mark !== undefined
          ? opts.mark
          : (coinDef && Number(coinDef.markPx) > 0 ? Number(coinDef.markPx) : (msg.req.coin === "TRUMP" ? 0.82 : 0.05));
        const out = [];
        const first = Math.floor(msg.req.startTime / HOUR) * HOUR;
        const last = Math.floor(Math.min(msg.req.endTime, nowTs) / HOUR) * HOUR;
        for (let t = first; t <= last; t += HOUR) {
          out.push({ t, T: t + HOUR - 1, s: msg.req.coin, i: "1h", o: String(mark), c: String(mark), h: String(mark), l: String(mark), v: "1" });
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(out));
        return;
      }
      res.writeHead(400, { "content-type": "application/json" });
      res.end("{}");
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({
        url: "http://127.0.0.1:" + server.address().port + "/info",
        counts,
        now: opts.now,
        close: () => new Promise((r) => server.close(r))
      });
    });
  });
}

async function main() {
  // 1) pagination (520 rows => two requests, second startTime = last.t + 1) + 429 retry.
  {
    const server = await makeMockServer({ coins: [{ name: "MANY", maxLeverage: 5, funding: 0.00001, markPx: 1 }], rate: 0.00001, now: () => T0 + 520.5 * HOUR });
    try {
      const fc = FND.fundingDefaults({ funding: { enabled: true, infoUrl: server.url, pacingMs: 0, retries: 2, maxChunk: 500 } });
      const post = FND.createClient(fc);
      const nowTs = T0 + 520 * HOUR;
      const rows = await FND.fetchFundingHistory(post, fc, "MANY", T0 + 1, nowTs);
      assert.strictEqual(rows.length, 520, "all pages fetched");
      assert.strictEqual(server.counts.history.length, 2, "500-row page then remainder");
      const second = server.counts.history[1];
      assert.strictEqual(second.startTime, T0 + 500 * HOUR + 1, "second page starts after the last row of page one");
      // 429 retry (the retry shares the same startTime).
      const retryServer = await makeMockServer({ fail429Once: true, coins: [{ name: "MANY", maxLeverage: 5, funding: 0.00001, markPx: 1 }], now: () => T0 + 3.5 * HOUR });
      try {
        const fc2 = FND.fundingDefaults({ funding: { enabled: true, infoUrl: retryServer.url, pacingMs: 0, retries: 2 } });
        const post2 = FND.createClient(fc2);
        const got = await FND.fetchFundingHistory(post2, fc2, "MANY", T0 + 1, T0 + 3 * HOUR);
        assert.strictEqual(got.length, 3);
        assert.ok(retryServer.counts.history.length >= 2, "429 retried");
      } finally {
        await retryServer.close();
      }
      n++; console.log("ok " + n + " fundingHistory paginates at 500 rows and retries 429");
    } finally {
      await server.close();
    }
  }

  // 2) cache cursor: backfill once, restart fetches only new hours, same tick refetches nothing.
  {
    let clock = T0 + 3.5 * HOUR;
    const server = await makeMockServer({ coins: [{ name: "CACHE", maxLeverage: 5, funding: 0.00002, markPx: 2 }], now: () => clock });
    try {
      const cacheFile = path.join(tmp, "cache-cursor.json");
      const fcfg = { funding: { enabled: true, infoUrl: server.url, cacheFile, pacingMs: 0, liveTtlMs: 300000, historyTtlMs: 300000 } };
      const state = makeState(T0, 1000, 500);
      state.accruals.fundingReceivedUsd = 0;

      const ctx1 = await FND.prepareFunding(fcfg, { root: tmp, now: clock });
      const r1 = await FND.accrueForCoin(state, { id: "c", symbol: "CACHE", hlCoin: "CACHE" }, ctx1, { now: clock });
      await ctx1.save();
      assert.strictEqual(r1.hours, 3, "backfilled three settled hours from open");
      near(state.accruals.fundingReceivedUsd, 1000 * 2 * 0.0002 * 3, 1e-9);
      assert.strictEqual(state.funding.live.fundingHourly, 0.00002);
      assert.strictEqual(state.funding.live.predictedHourly, 0.00002);
      assert.strictEqual(server.counts.history.length, 1);
      assert.strictEqual(server.counts.history[0].startTime, T0 + 1, "backfill started at the position open");
      assert.strictEqual(server.counts.candles.length, 1);
      assert.ok(fs.existsSync(cacheFile));

      // Restart within the tick TTL: live, history and candles all come from cache.
      const clockSame = clock + 180000;
      const ctx2 = await FND.prepareFunding(fcfg, { root: tmp, now: clockSame });
      const r2 = await FND.accrueForCoin(state, { id: "c", symbol: "CACHE", hlCoin: "CACHE" }, ctx2, { now: clockSame });
      await ctx2.save();
      assert.strictEqual(r2.hours, 0);
      assert.strictEqual(server.counts.meta, 1, "live metadata served from cache within TTL");
      assert.strictEqual(server.counts.history.length, 1, "no refetch within history TTL");
      assert.strictEqual(server.counts.candles.length, 1, "no candle refetch without new hours");
      near(state.accruals.fundingReceivedUsd, 1000 * 2 * 0.0002 * 3, 1e-12, "restart did not double count");

      // One hour later: one new settlement fetched, old history not refetched.
      clock = T0 + 4.5 * HOUR;
      const ctx3 = await FND.prepareFunding(fcfg, { root: tmp, now: clock });
      const r3 = await FND.accrueForCoin(state, { id: "c", symbol: "CACHE", hlCoin: "CACHE" }, ctx3, { now: clock });
      await ctx3.save();
      assert.strictEqual(r3.hours, 1, "only the new hour applied");
      near(state.accruals.fundingReceivedUsd, 1000 * 2 * 0.0002 * 4, 1e-9);
      assert.ok(server.counts.history[server.counts.history.length - 1].startTime > T0 + 3 * HOUR, "incremental fetch starts after the applied cursor");
      assert.strictEqual(server.counts.meta, 2, "live metadata refetched after TTL");
      // Event carries the trace.
      assert.ok(r3.event && r3.event.type === "funding" && r3.event.hours === 1 && r3.event.amountUsd > 0);
      n++; console.log("ok " + n + " cache backfills from open, survives restart, and fetches only new hours");
    } finally {
      await server.close();
    }
  }

  // 3) full CLI run: pre-seeded FART state backfills real funding; USELESS has no HL perp; second run idempotent.
  {
    const clockRef = { now: Date.now() };
    const server = await makeMockServer({
      now: () => clockRef.now,
      coins: [
        { name: "FARTCOIN", maxLeverage: 10, funding: 0.00002, markPx: 0.0499 },
        { name: "TRUMP", maxLeverage: 10, funding: -0.00001, markPx: 0.819 }
      ]
    });
    try {
      const runFile = path.join(__dirname, "../run.js");
      const liveFile = path.join(tmp, "cli-live-data.js");
      function field(value, source) {
        return { path: "", value, status: "live", source: source || "Test source", sourceUrl: null, fetchedAt: new Date().toISOString(), maxAgeMs: 300000, note: null };
      }
      const nowIso = new Date().toISOString();
      const fields = {
        "market.fartUsd": field(0.05, "DexScreener token pairs"),
        "market.solUsd": field(50, "DexScreener token pairs"),
        "market.hlFartUsd": field(0.0499, "Hyperliquid metaAndAssetCtxs"),
        "market.hlSolUsd": field(50.1, "Hyperliquid metaAndAssetCtxs"),
        "market.poolFeePerDay": field(0.00025),
        "market.poolTvlUsd": field(400000),
        "market.trumpUsd": field(0.82, "DexScreener token pairs"),
        "market.usdcUsd": field(1.0, "DexScreener token pairs"),
        "market.hlTrumpUsd": field(0.819, "Hyperliquid metaAndAssetCtxs"),
        "market.uselessUsd": field(0.079, "DexScreener token pairs"),
        "market.uselessSolUsd": field(50, "DexScreener token pairs"),
        "market.hlUselessUsd": field(0.0789, "Hyperliquid metaAndAssetCtxs"),
        "market.asOf": field(nowIso, "Snapshot")
      };
      Object.keys(fields).forEach((k) => { fields[k].path = k; });
      fs.writeFileSync(liveFile, "window.YD_LIVE = " + JSON.stringify({
        schema: "yd.market-snapshot/1", generatedAt: nowIso,
        venue: { chain: "solana", dex: "orca", pair: "FARTCOIN/SOL", poolAddress: "TestPool", sourceUrl: null },
        fields, errors: [], warnings: []
      }, null, 2) + ";\n");

      const c = JSON.parse(JSON.stringify(cfg));
      c.feed.snapshotFile = liveFile;
      c.feed.marketDataCommand = null;
      c.feed.refresh = false;
      c.funding = { enabled: true, infoUrl: server.url, cacheFile: path.join(tmp, "cli-cache.json"), pacingMs: 0, liveTtlMs: 300000, historyTtlMs: 120000 };
      c.coins.forEach((coin) => {
        coin.orcaPoolUrl = null;
        coin.stateFile = path.join(tmp, "cli-engine-" + coin.id + ".json");
        coin.eventsFile = path.join(tmp, "cli-events-" + coin.id + ".jsonl");
      });
      c.paperStateFile = path.join(tmp, "cli-paper-position.json");
      c.paperScriptFile = path.join(tmp, "cli-paper-state.js");
      c.lockFile = path.join(tmp, "cli.lock");
      const configFile = path.join(tmp, "cli-config.json");
      fs.writeFileSync(configFile, JSON.stringify(c, null, 2));

      // Pre-seed FARTCOIN as if it opened 3h05m ago at the live marks.
      const openedAt = clockRef.now - (3 * HOUR + 5 * 60 * 1000);
      const p = E.coinParams(c.params, c.coins[0], 10);
      const seedSample = {
        ts: openedAt, fartUsd: 0.05, solUsd: 50, hlFartUsd: 0.0499,
        poolFartUsd: 0.05, poolSolUsd: 50, source: "seed", status: "live"
      };
      const seedState = E.openPositionState(p, seedSample, { strategyId: c.coins[0].strategyId }).state;
      S.saveState(path.join(tmp, "cli-engine-fart-sol.json"), seedState);
      const expectedQty = seedState.position.qtyFart;
      const pTrump = E.coinParams(c.params, c.coins[1], 10);
      const seedTrumpSample = {
        ts: openedAt, fartUsd: 0.82, solUsd: 1, hlFartUsd: 0.819,
        poolFartUsd: 0.82, poolSolUsd: 1, source: "seed", status: "live"
      };
      const seedTrump = E.openPositionState(pTrump, seedTrumpSample, { strategyId: c.coins[1].strategyId }).state;
      S.saveState(path.join(tmp, "cli-engine-trump-usdc.json"), seedTrump);
      const expectedTrumpQty = seedTrump.position.qtyFart;

      function runCli(extra) {
        return new Promise((resolve, reject) => {
          const child = spawn(process.execPath, [runFile, "--config", configFile].concat(extra || []), { cwd: path.resolve(__dirname, "../../..") });
          let out = "";
          child.stdout.on("data", (d) => { out += d; });
          child.stderr.on("data", (d) => { out += d; });
          child.on("close", (code) => {
            if (code !== 0) reject(new Error("run.js exited " + code + "\n" + out));
            else resolve(out);
          });
        });
      }

      const out1 = await runCli([]);
      const fart1 = S.loadState(path.join(tmp, "cli-engine-fart-sol.json"));
      const trump1 = S.loadState(path.join(tmp, "cli-engine-trump-usdc.json"));
      const useless1 = S.loadState(path.join(tmp, "cli-engine-useless-sol.json"));
      assert.strictEqual(fart1.funding.available, true);
      assert.ok(fart1.funding.hours >= 3, "FART backfilled at least three settled hours");
      near(fart1.funding.totalUsd, expectedQty * 0.0499 * 0.0002 * fart1.funding.hours, 1e-6);
      assert.ok(fart1.accruals.fundingReceivedUsd > 0, "positive rate pays the short");
      near(fart1.position.marginUsd, seedState.position.marginUsd + fart1.accruals.fundingReceivedUsd, 1e-6, "funding added to HL margin");
      assert.ok(trump1.funding.hours >= 3, "TRUMP backfilled at least three settled hours");
      assert.ok(trump1.accruals.fundingReceivedUsd < 0, "negative rate costs the short");
      near(trump1.accruals.fundingReceivedUsd, expectedTrumpQty * 0.819 * -0.0001 * trump1.funding.hours, 1e-6);
      assert.strictEqual(useless1.funding.available, false);
      assert.strictEqual(useless1.funding.reason, "no HL perp");
      assert.strictEqual(useless1.accruals.fundingReceivedUsd, 0);
      assert.ok(/funding \+/.test(out1), out1);
      assert.ok(/funding no HL perp/.test(out1), out1);

      const paper1 = JSON.parse(fs.readFileSync(path.join(tmp, "cli-paper-position.json"), "utf8"));
      const uselessPaper = paper1.portfolio.coins.find((x) => x.id === "useless-sol").state;
      assert.strictEqual(uselessPaper.funding.available, false);
      assert.strictEqual(uselessPaper.accruals.fundingReceivedUsd, 0);
      const snapUse = P.snapshot(uselessPaper);
      assert.ok(PF.breakdownHtml(snapUse).indexOf("no HL perp") !== -1);
      const fartPaper = paper1.portfolio.coins.find((x) => x.id === "fart-sol").state;
      assert.strictEqual(fartPaper.funding.available, true);
      assert.ok(Math.abs(fartPaper.accruals.fundingReceivedUsd - fart1.accruals.fundingReceivedUsd) < 0.011);
      const snapFart = P.snapshot(paper1);
      near(snapFart.equityUsd, E.equityOf(fart1, { ts: clockRef.now, fartUsd: 0.05, solUsd: 50, hlFartUsd: 0.0499 }).equityUsd, 0.02, "paper equity matches engine equity including funding");
      assert.ok(PF.breakdownHtml(snapFart).indexOf("h settled") !== -1, "formula names settled hours");
      assert.ok(fs.existsSync(path.join(tmp, "cli-cache.json")), "cache file persisted");

      // Second run (force tick): same settled hours must not be applied again.
      const fundedBefore = fart1.accruals.fundingReceivedUsd;
      const hoursBefore = fart1.funding.hours;
      await runCli(["--force"]);
      const fart2 = S.loadState(path.join(tmp, "cli-engine-fart-sol.json"));
      near(fart2.accruals.fundingReceivedUsd, fundedBefore, 1e-9, "no double funding on forced re-tick");
      assert.strictEqual(fart2.funding.hours, hoursBefore);
      n++; console.log("ok " + n + " run.js backfills per-coin funding, reports no HL perp, and is idempotent");
    } finally {
      await server.close();
    }
  }

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("\n" + n + " funding checks passed");
}

main().catch((err) => {
  console.error(err.stack || err.message);
  process.exitCode = 1;
});
