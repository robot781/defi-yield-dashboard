/* Scanner view-model checks. Pure functions only, no DOM or network.
   Run: node tests/scanner-model.test.js */
const assert = require("assert");
const M = require("../js/scanner-model.js");

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }

function row(over) {
  return Object.assign({
    rank: 1,
    token: "DYING",
    mint: "Mint111",
    flags: ["dying"],
    hl: {
      markPx: 0.5,
      fundingHourly: -0.00005,
      fundingApr: -0.438,
      openInterestUsd: 1000000,
      dayNtlVlmUsd: 400000,
      maxLeverage: 5
    },
    trend: {
      flag: "dying",
      samples: 90,
      change7d: -0.03,
      change30d: -0.25,
      drawdown90d: -0.5,
      vol30d: 0.8
    },
    pool: {
      dex: "orca",
      name: "DYING/SOL",
      quoteSymbol: "SOL",
      tvlUsd: 200000,
      volume24hUsd: 80000,
      feeTier: 0.003,
      feeApr: 0.438,
      score: 0.4,
      priceRatioVsHl: 1.02,
      liquidityBasis: "tvl",
      liquidityNote: "Total pool TVL.",
      sourceUrl: "https://example.invalid/orca",
      pairUrl: "https://example.invalid/pair",
      feeTierStatus: "live",
      feeTierSource: "Orca pools API",
      fetchedAt: "2026-12-14T00:00:00.000Z"
    },
    risk: {
      shortLeverage: 3,
      maxLeverage: 10,
      maintenanceMargin: 0.05,
      leverageAvailable: true,
      liquidationDistance: 0.26984,
      sigma1d: 0.0419,
      bufferSigmas: 5.7,
      move2sigma1d: 0.0875
    },
    notes: []
  }, over || {});
}

ok("formatters show n/a for missing values and compact USD", () => {
  assert.strictEqual(M.fmtUsd(null), "n/a");
  assert.strictEqual(M.fmtUsd(420000), "$420.0k");
  assert.strictEqual(M.fmtUsd(2500000), "$2.50M");
  assert.strictEqual(M.fmtUsd(0.05865), "$0.059");
  assert.strictEqual(M.fmtPct(-0.25, { sign: true }), "-25.0%");
  assert.strictEqual(M.fmtPct(0.1, { sign: true }), "+10.0%");
  assert.strictEqual(M.fmtX(0.4), "0.40x");
  assert.strictEqual(M.fmtFeeTier(0.0016), "0.16%");
  assert.strictEqual(M.fmtFeeTier(0.000303), "0.030%");
});

ok("sortRows sorts numbers, puts null last and is stable on rank", () => {
  const a = row({ rank: 1, pool: Object.assign(row().pool, { score: 0.2 }) });
  const b = row({ rank: 2, pool: Object.assign(row().pool, { score: 0.4 }) });
  const c = row({ rank: 3, trend: null, pool: Object.assign(row().pool, { score: null }) });
  assert.deepStrictEqual(M.sortRows([a, b, c], "score", "desc").map((r) => r.rank), [2, 1, 3]);
  assert.deepStrictEqual(M.sortRows([a, b, c], "score", "asc").map((r) => r.rank), [1, 2, 3]);
});

ok("applyFilters enforces the TVL floor and the dying-only switch", () => {
  const low = row({ rank: 2, token: "LOW", pool: Object.assign(row().pool, { tvlUsd: 50000, score: 1 }) });
  const flat = row({ rank: 3, token: "FLAT", trend: Object.assign(row().trend, { flag: "flat" }), pool: Object.assign(row().pool, { score: 0.3 }) });
  const main = row();
  const all = M.applyFilters([low, flat, main], { minTvl: 100000 });
  assert.deepStrictEqual(all.map((r) => r.token), ["DYING", "FLAT"]);
  const dying = M.applyFilters([low, flat, main], { minTvl: 100000, dyingOnly: true });
  assert.deepStrictEqual(dying.map((r) => r.token), ["DYING"]);
});

ok("summary counts rows, tokens, dying rows and the best score", () => {
  const second = row({ rank: 2, token: "OTHER", pool: Object.assign(row().pool, { score: 0.2 }) });
  const s = M.summary([row(), second]);
  assert.strictEqual(s.rows, 2);
  assert.strictEqual(s.tokens, 2);
  assert.strictEqual(s.dying, 2);
  assert.strictEqual(s.dyingTokens, 2);
  assert.strictEqual(s.best.token, "DYING");
});

ok("trend and funding tones map to readable labels and colours", () => {
  assert.strictEqual(M.trendLabel("dying"), "Dying");
  assert.strictEqual(M.trendLabel("unknown"), "Unknown");
  assert.strictEqual(M.trendTone("dying"), "good");
  assert.strictEqual(M.trendTone("crash"), "crit");
  assert.strictEqual(M.fundingTone(-0.2), "crit");
  assert.strictEqual(M.fundingTone(-0.01), "warn");
  assert.strictEqual(M.fundingTone(0.11), "good");
  assert.strictEqual(M.fundingTone(0), "muted");
});

ok("why explains the score, trend, funding and liquidation with real numbers", () => {
  const text = M.why(row());
  assert.ok(text.indexOf("Score 0.40x") >= 0, text);
  assert.ok(text.indexOf("$80.0k") >= 0, text);
  assert.ok(text.indexOf("$200.0k") >= 0, text);
  assert.ok(text.indexOf("0.30%") >= 0, text);
  assert.ok(text.indexOf("43.8%") >= 0, text);
  assert.ok(text.indexOf("slow bleed") >= 0, text);
  assert.ok(text.indexOf("short pays") >= 0, text);
  assert.ok(text.indexOf("1.02x the HL mark") >= 0, text);
  assert.ok(text.indexOf("3x short liquidates") >= 0, text);
  assert.ok(text.indexOf("5.0% MMR") >= 0, text);
  assert.ok(text.indexOf("(HL 10x max)") >= 0, text);
  assert.ok(text.indexOf("daily sigmas") >= 0, text);
  assert.ok(text.indexOf("Total pool TVL") < 0, "why should not repeat the liquidity note raw");
  assert.ok(!/NaN|undefined/.test(text), text);
});

ok("short candle history is labelled as short, not as a 90d trend", () => {
  const short = row();
  short.trend = {
    flag: "unknown",
    samples: 10,
    historyDays: 10,
    change7d: -0.02,
    change30d: null,
    drawdown90d: -0.18,
    vol30d: null
  };
  const text = M.why(short);
  assert.ok(text.indexOf("10 daily candles") >= 0, text);
  assert.ok(text.indexOf("too short") >= 0, text);
  assert.ok(!/NaN|undefined/.test(text), text);
  assert.strictEqual(M.trendLabel(short.trend.flag), "Unknown");

  const partial = row();
  partial.trend = {
    flag: "dying",
    samples: 45,
    historyDays: 45,
    change7d: -0.03,
    change30d: -0.2,
    drawdown90d: -0.3,
    vol30d: 0.9
  };
  const partialText = M.why(partial);
  assert.ok(partialText.indexOf("45-day high") >= 0, partialText);
  assert.ok(partialText.indexOf("90d high") < 0, partialText);
});

ok("a market below 3x max leverage reports that the 3x short is unavailable", () => {
  const noLev = row();
  noLev.hl.maxLeverage = 2;
  noLev.risk.maxLeverage = 2;
  noLev.risk.leverageAvailable = false;
  noLev.risk.liquidationDistance = null;
  noLev.risk.bufferSigmas = null;
  const text = M.why(noLev);
  assert.ok(text.indexOf("3x short is not available") >= 0, text);
  assert.ok(!/NaN|undefined/.test(text), text);
});

ok("why survives a row with no trend and no fee tier", () => {
  const sparse = row({ trend: null, flags: ["trend-unknown", "fee-missing"] });
  sparse.pool = Object.assign(sparse.pool, { feeTier: null, feeApr: null });
  const text = M.why(sparse);
  assert.ok(text.indexOf("unknown") >= 0, text);
  assert.ok(text.indexOf("not sourced") >= 0, text);
  assert.ok(!/NaN|undefined/.test(text), text);
});

ok("referenceRows returns only the pinned reference rows", () => {
  const ref = row({ rank: 2, flags: ["reference"] });
  assert.deepStrictEqual(M.referenceRows([row(), ref]).map((r) => r.rank), [2]);
});

ok("freshness uses explicit now and separates fresh, stale and old", () => {
  const t = Date.parse("2026-12-14T00:00:00.000Z");
  assert.strictEqual(M.freshness("2026-12-14T00:00:00.000Z", t + 3600000), "fresh");
  assert.strictEqual(M.freshness("2026-12-14T00:00:00.000Z", t + 48 * 3600000), "stale");
  assert.strictEqual(M.freshness("2026-12-14T00:00:00.000Z", t + 96 * 3600000), "old");
  assert.strictEqual(M.freshness("not a date", t), "missing");
});

ok("the dying filter follows row.screen, not the raw candle flag", () => {
  const screenedDying = row({ rank: 1 });
  screenedDying.screen = { dying: true, status: "yes", reasons: [] };
  screenedDying.trend = Object.assign({}, screenedDying.trend, { flag: "flat" });

  const flaggedButNotScreened = row({ rank: 2, token: "MILD" });
  flaggedButNotScreened.screen = { dying: false, status: "no", reasons: ["90d -5.0%"] };
  flaggedButNotScreened.trend = Object.assign({}, flaggedButNotScreened.trend, { flag: "dying" });

  assert.deepStrictEqual(M.applyFilters([screenedDying, flaggedButNotScreened], { dyingOnly: true }).map((r) => r.rank), [1]);
  assert.strictEqual(M.isDying(screenedDying), true);
  assert.strictEqual(M.isDying(flaggedButNotScreened), false);
  assert.strictEqual(M.summary([screenedDying, flaggedButNotScreened]).dying, 1);
});

ok("ATH age and discount sort, and the date formats as an ISO day", () => {
  const shallow = row({ rank: 1 });
  shallow.ath = { usd: 10, date: "2025-06-01T00:00:00.000Z", ageDays: 200, belowAth: -0.8 };
  const deep = row({ rank: 2, token: "DEEPER" });
  deep.ath = { usd: 10, date: "2024-01-01T00:00:00.000Z", ageDays: 900, belowAth: -0.95 };
  assert.deepStrictEqual(M.sortRows([shallow, deep], "athAge", "desc").map((r) => r.rank), [2, 1]);
  assert.deepStrictEqual(M.sortRows([shallow, deep], "belowAth", "asc").map((r) => r.rank), [2, 1]);
  assert.strictEqual(M.formatAthDate("2025-01-19T12:41:07.000Z"), "2025-01-19");
  assert.strictEqual(M.formatAthDate(null), "n/a");
  assert.strictEqual(M.formatAthDate("not a date"), "n/a");
});

ok("why names the meme source, the ATH and the dying-screen verdict", () => {
  const r = row();
  r.meme = { isMeme: true, source: "coingecko", categories: ["Meme", "Solana Meme"] };
  r.ath = { usd: 2.5, date: "2025-01-19T12:41:07.000Z", ageDays: 600, belowAth: -0.976 };
  r.screen = { dying: true, status: "yes", reasons: [] };
  r.trend = Object.assign({}, r.trend, { change90d: -0.5 });
  const text = M.why(r);
  assert.ok(text.indexOf("CoinGecko classifies it as a meme") >= 0, text);
  assert.ok(text.indexOf("$2.50") >= 0, text);
  assert.ok(text.indexOf("-97.6%") >= 0, text);
  assert.ok(text.indexOf("passes the dying screen") >= 0, text);
  assert.ok(text.indexOf("50.0% over 90d") >= 0, text);
  assert.ok(!/NaN|undefined/.test(text), text);

  const blocked = row({ rank: 2, token: "BLOCKED" });
  blocked.meme = { isMeme: true, source: "override", categories: [] };
  blocked.ath = { usd: 3, date: "2026-11-01T00:00:00.000Z", ageDays: 43, belowAth: -0.4 };
  blocked.screen = { dying: false, status: "no", reasons: ["ATH 43d ago (< 180d)", "-40.0% below ATH"] };
  const blockedText = M.why(blocked);
  assert.ok(blockedText.indexOf("config override list") >= 0, blockedText);
  assert.ok(blockedText.indexOf("outside the dying screen") >= 0, blockedText);
  assert.ok(!/NaN|undefined/.test(blockedText), blockedText);
});

console.log("\n" + n + " scanner model checks passed");
