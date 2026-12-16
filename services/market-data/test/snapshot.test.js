/* Gate tests for the market-data service. No network, no keys.
   Run: node services/market-data/test/snapshot.test.js */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const hl = require("../src/sources/hyperliquid");
const ds = require("../src/sources/dexscreener");
const orca = require("../src/sources/orca");
const derive = require("../src/derive");
const { collect } = require("../src/collect");
const { validateSnapshot } = require("../src/schema");
const { toLiveScript } = require("../src/write");
const { parseLiveScript } = require("../src/read");
const { createFixtureHttp } = require("../src/fixture-http");
const { loadConfig } = require("../src/config");

const SERVICE = path.resolve(__dirname, "..");
const FIXTURES = path.join(__dirname, "fixtures");
const CONFIG = path.join(SERVICE, "config.json");
const CLI = path.join(SERVICE, "snapshot.js");
const NOW = Date.parse("2026-12-12T10:00:00.000Z");
const NOW_ISO = new Date(NOW).toISOString();

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES, name), "utf8"));
}

function near(actual, expected, eps, what) {
  assert.ok(Math.abs(actual - expected) <= eps, (what || "") + " expected " + expected + " got " + actual);
}

let n = 0;
async function ok(name, fn) {
  await fn();
  n += 1;
  console.log("ok " + n + " " + name);
}

(async function main() {
  const cfg = loadConfig(CONFIG);

  await ok("HL meta parses FARTCOIN and SOL marks and annualises funding", () => {
    const map = hl.parseMetaAndAssetCtxs(readJson("hyperliquid-meta.json"));
    assert.strictEqual(map.FARTCOIN.markPx, 0.1325);
    assert.strictEqual(map.SOL.markPx, 62.9);
    assert.strictEqual(map.FARTCOIN.maxLeverage, 10);
    assert.strictEqual(map.USELESS.maxLeverage, 3);
    near(derive.annualizeFunding(map.FARTCOIN.funding), 0.1095, 1e-12);
  });

  await ok("funding history mean annualises to 13.14%", () => {
    const history = readJson("hyperliquid-funding.json");
    near(derive.meanFundingApr(history), 0.000015 * 8760, 1e-12);
  });

  await ok("volatility is zero for a flat series and positive for a moving one", () => {
    assert.strictEqual(derive.annualizedVol([100, 100, 100, 100]), 0);
    assert.ok(derive.annualizedVol([100, 101, 100, 101]) > 0);
    near(derive.stdev([1, 2, 3]), 1, 1e-12);
  });

  await ok("ratio closes align by timestamp and drop unmatched candles", () => {
    const fart = [{ t: 1, c: 2 }, { t: 2, c: 3 }, { t: 3, c: 2 }];
    const sol = [{ t: 1, c: 1 }, { t: 2, c: 1 }, { t: 4, c: 1 }];
    assert.deepStrictEqual(derive.ratioCloses(fart, sol), [2, 3]);
  });

  await ok("pool picker prefers Orca over a deeper Raydium pool", () => {
    const pairs = readJson("dexscreener-tokens.json").pairs;
    const pick = ds.pickPool(pairs, cfg);
    assert.strictEqual(pick.pairAddress, "FartSolOrca11111111111111111111111111111111");
    const pool = ds.normalizePair(pick, cfg);
    near(pool.baseUsd, 0.132, 1e-12);
    near(pool.quoteUsd, 0.132 / 0.0021, 1e-9);
    near(pool.ratio, 0.0021, 1e-12);
    near(pool.tvlUsd, 61000, 1e-9);
    near(pool.volume24hUsd, 52000, 1e-9);
    near(pool.priceChange24h, -0.045, 1e-9);
  });

  await ok("pool picker trims padded token symbols and still finds Orca", () => {
    // Live DexScreener data pads some symbols: "Fartcoin " with a trailing
    // space. That made isBase fail and silently picked a Meteora pool.
    const pairs = [
      {
        chainId: "solana", dexId: "meteora",
        baseToken: { symbol: "Fartcoin" }, quoteToken: { symbol: "SOL" },
        priceUsd: "0.0558", priceNative: "0.0009714",
        liquidity: { usd: 537.47 }, volume: { h24: 4.39 }
      },
      {
        chainId: "solana", dexId: "orca",
        baseToken: { symbol: "Fartcoin " }, quoteToken: { symbol: "SOL " },
        priceUsd: "0.05584", priceNative: "0.0009714",
        liquidity: { usd: 400618.01 }, volume: { h24: 60701.41 }
      }
    ];
    const pick = ds.pickPool(pairs, cfg);
    assert.strictEqual(pick.dexId, "orca");
    near(ds.normalizePair(pick, cfg).tvlUsd, 400618.01, 1e-9);
  });

  await ok("reversed SOL/FARTCOIN pairs normalise to the same fields", () => {
    const pairs = readJson("dexscreener-tokens.json").pairs;
    const reversed = pairs.find((p) => p.pairAddress === "SolFartOrca11111111111111111111111111111111");
    const pool = ds.normalizePair(reversed, cfg);
    near(pool.baseUsd, 62.9 / 470, 1e-9);
    near(pool.quoteUsd, 62.9, 1e-9);
    near(pool.ratio, 1 / 470, 1e-12);
  });

  await ok("Orca fee parser handles fractions, bps and the on-chain unit", () => {
    assert.strictEqual(orca.findFeeRate(readJson("orca-pools.json"), "FartSolOrca11111111111111111111111111111111"), 0.01);
    assert.strictEqual(orca.readFee({ feeRate: 0.01 }), 0.01);
    assert.strictEqual(orca.readFee({ feeRate: 3000 }), 0.003);
    assert.strictEqual(orca.readFee({ feeRate: 10000 }), 0.01);
    assert.strictEqual(orca.readFee({ feeBps: 100 }), 0.01);
    assert.strictEqual(orca.readFee({ fee: 1 }), null);
    assert.strictEqual(orca.readFee({ feeRate: 1e9 }), null);
  });

  await ok("Orca 24h fee yield is read for the live cross-check", () => {
    near(orca.readYieldOverTvl({ data: { stats: { "24h": { yieldOverTvl: "0.000253" } } } }), 0.000253, 1e-12);
    assert.strictEqual(orca.readYieldOverTvl({ data: { stats: {} } }), null);
    assert.strictEqual(orca.readYieldOverTvl({}), null);
    assert.strictEqual(orca.readYieldOverTvl({ data: { stats: { "24h": { yieldOverTvl: "9" } } } }), null);
  });

  await ok("Orca pool price orients to quote per base for both token orders", () => {
    const pools = readJson("orca-pools.json");
    const solMint = "So11111111111111111111111111111111111111112";
    const fartMint = "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump";
    const trumpMint = "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN";
    const usdcMint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    // SOL is tokenA, FART is tokenB: price is FART per SOL, ratio inverts.
    const fart = orca.readPoolPrice(pools, {
      address: "FartSolOrca11111111111111111111111111111111",
      baseMint: fartMint, quoteMint: solMint
    });
    near(fart.ratio, 0.0021, 1e-12);
    // TRUMP is tokenA, USDC is tokenB: price is already USDC per TRUMP.
    const trump = orca.readPoolPrice(pools, {
      address: "5WrgXzWiz93g4L5XBmr3ggMybW5gfL7drNAKoQMgpDHc",
      baseMint: trumpMint, quoteMint: usdcMint
    });
    near(trump.ratio, 0.8185, 1e-12);
    // A pool whose tokens are not the configured pair fails closed.
    assert.throws(() => orca.readPoolPrice(pools, {
      address: "HsQGWEh3ib6w59rBh5n1jXmi8VXFBqKEjxozL6PGfcgb",
      baseMint: trumpMint, quoteMint: usdcMint
    }), /do not match/);
    assert.strictEqual(orca.readPoolPrice(pools, {
      address: "NoSuchPool", baseMint: fartMint, quoteMint: solMint
    }), null);
  });

  await ok("pool fee per day is volume x fee tier / TVL", () => {
    near(derive.poolFeePerDay(52000, 0.01, 61000), 52000 * 0.01 / 61000, 1e-12);
  });

  const http = createFixtureHttp(FIXTURES);
  let snapshot;
  await ok("fixture refresh produces live fields with source and timestamp", async () => {
    snapshot = await collect(cfg, { http, now: () => NOW });
    assert.strictEqual(snapshot.generatedAt, NOW_ISO);
    assert.strictEqual(snapshot.schema, "yd.market-snapshot/1");
    const f = snapshot.fields;
    near(f["market.fartUsd"].value, 0.132, 1e-12);
    near(f["market.solUsd"].value, 62.857142857, 1e-6);
    near(f["market.hlFartUsd"].value, 0.1325, 1e-12);
    assert.strictEqual(f["market.hlFartMaxLeverage"].value, 10);
    assert.strictEqual(f["market.hlTrumpMaxLeverage"].value, 10);
    assert.strictEqual(f["market.hlUselessMaxLeverage"].value, 3);
    near(f["market.fundingAprCurrent"].value, 0.1095, 1e-12);
    near(f["market.fundingApr7d"].value, 0.1314, 1e-12);
    near(f["market.poolFeeTier"].value, 0.01, 1e-12);
    near(f["market.poolFeePerDay"].value, 52000 * 0.01 / 61000, 1e-12);
    assert.ok(f["market.fartVolAnnual"].value > 0);
    assert.ok(f["market.ratioVolAnnual"].value > 0);
    near(f["market.trumpUsd"].value, 0.8185, 1e-12);
    near(f["market.usdcUsd"].value, 1, 1e-9);
    near(f["market.hlTrumpUsd"].value, 0.81506, 1e-12);
    near(f["market.trumpFundingAprCurrent"].value, -0.0000829524 * 8760, 1e-9);
    near(f["market.trumpFundingApr7d"].value, -0.00001 * 8760, 1e-9);
    // Regression: the DexScreener fixture reports the stale USELESS pair quote
    // 0.09305 / 0.001666 (the 2026-12-16 bug). The Orca on-chain pool price is
    // 673.3628 USELESS per SOL, so the mark must come out near 0.001485.
    near(f["market.uselessUsd"].value, 0.0829453882030863, 1e-12);
    near(f["market.uselessSolUsd"].value, 0.09305 / 0.001666, 1e-9);
    near(f["market.uselessUsd"].value / f["market.uselessSolUsd"].value, 1 / 673.36282518352655543, 1e-12);
    assert.ok(f["market.uselessUsd"].value / f["market.uselessSolUsd"].value < 0.0015, "stale ratio must not leak");
    assert.ok(snapshot.warnings.some((w) => w.code === "pool-price-divergence" && /useless-sol/.test(w.message)));
    assert.ok(!snapshot.warnings.some((w) => w.code === "pool-price-divergence" && /fart-sol|trump-usdc/.test(w.message)));
    near(f["market.hlUselessUsd"].value, 0.078529, 1e-12);
    near(f["market.uselessFundingApr7d"].value, 0.0000125 * 8760, 1e-9);
    assert.strictEqual(f["market.asOf"].value, NOW_ISO);
    assert.strictEqual(Object.keys(f).length, 34);
    for (const path of Object.keys(f)) {
      assert.ok(f[path].source, path + " has no source");
      assert.strictEqual(f[path].fetchedAt, NOW_ISO, path + " timestamp");
      assert.strictEqual(f[path].status, "live", path + " status");
    }
    assert.strictEqual(snapshot.errors.length, 0, JSON.stringify(snapshot.errors));
    assert.strictEqual(validateSnapshot(snapshot).ok, true, validateSnapshot(snapshot).errors.join("\n"));
  });

  await ok("an Orca pool-price failure carries the previous mark forward as stale", async () => {
    const failing = async (url, req) => {
      if (url.indexOf("api.orca.so") >= 0 && url.indexOf("HsQGWEh3ib6w59rBh5n1jXmi8VXFBqKEjxozL6PGfcgb") >= 0) {
        throw new Error("orca down");
      }
      return http(url, req);
    };
    const prev = JSON.parse(JSON.stringify(snapshot));
    prev.fields["market.uselessUsd"].status = "live";
    prev.fields["market.uselessUsd"].note = null;
    const snap = await collect(cfg, { http: failing, previous: prev, now: () => NOW });
    const field = snap.fields["market.uselessUsd"];
    assert.strictEqual(field.status, "stale");
    near(field.value, 0.0829453882030863, 1e-12);
    assert.ok(snap.errors.some((e) => e.source === "orca.pool.useless-sol" && /orca down/.test(e.message)));
    assert.strictEqual(validateSnapshot(snap).ok, true, validateSnapshot(snap).errors.join("\n"));
  });

  await ok("a failed source carries the previous value forward as stale", async () => {
    const previous = {
      generatedAt: new Date(NOW - 3600000).toISOString(),
      fields: {
        "market.fartUsd": {
          path: "market.fartUsd",
          value: 0.111,
          status: "live",
          source: "DexScreener token pairs",
          sourceUrl: "https://example.invalid/old",
          fetchedAt: new Date(NOW - 3600000).toISOString(),
          maxAgeMs: 300000,
          note: null
        }
      }
    };
    const failing = async (url, req) => {
      if (url.indexOf("dexscreener") >= 0) throw new Error("network down");
      return http(url, req);
    };
    const snap = await collect(cfg, { http: failing, previous, now: () => NOW });
    const field = snap.fields["market.fartUsd"];
    assert.strictEqual(field.status, "stale");
    assert.strictEqual(field.value, 0.111);
    assert.ok(/network down/.test(field.note), "stale note should name the failure");
    assert.ok(snap.errors.some((e) => e.source === "dexscreener.pool"));
    assert.strictEqual(validateSnapshot(snap).ok, true, validateSnapshot(snap).errors.join("\n"));
  });

  await ok("schema rejects an out-of-range or unlabelled field", () => {
    const bad = {
      schema: "yd.market-snapshot/1",
      generatedAt: NOW_ISO,
      fields: {
        "market.poolFeeTier": {
          path: "market.poolFeeTier",
          value: 5,
          status: "live",
          source: "test",
          fetchedAt: NOW_ISO,
          maxAgeMs: 1000,
          note: null
        }
      },
      errors: [],
      warnings: []
    };
    const result = validateSnapshot(bad);
    assert.strictEqual(result.ok, false);
    assert.ok(result.errors.some((e) => /above/.test(e)));
  });

  await ok("generated script round-trips through the reader", () => {
    const text = toLiveScript(snapshot);
    const parsed = parseLiveScript(text);
    assert.deepStrictEqual(parsed.fields, snapshot.fields);
    assert.strictEqual(parsed.generatedAt, NOW_ISO);
  });

  await ok("the CLI runs the whole pipeline offline against fixtures", () => {
    const out = execFileSync(process.execPath, [CLI, "--fixture", FIXTURES, "--dry-run"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    });
    const parsed = parseLiveScript(out);
    assert.strictEqual(parsed.errors.length, 0);
    assert.ok(Object.keys(parsed.fields).length >= 18);
    assert.ok(parsed.fields["market.ratioVolAnnual"].value > 0);
  });

  console.log("\n" + n + " market-data checks passed");
})().catch((err) => {
  console.error(err.stack || err.message);
  process.exit(1);
});
