/* Gate tests for the scanner service. No network, no keys.
   Run: node services/scanner/test/scanner.test.js */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const hl = require("../src/sources/hyperliquid");
const ds = require("../src/sources/dexscreener");
const orca = require("../src/sources/orca");
const raydium = require("../src/sources/raydium");
const meteora = require("../src/sources/meteora");
const derive = require("../src/derive");
const { collect } = require("../src/collect");
const { validateSnapshot, toScannerScript } = require("../src/write");
const { createFixtureHttp } = require("../src/fixture-http");
const { loadConfig } = require("../src/config");

const SERVICE = path.resolve(__dirname, "..");
const FIXTURES = path.join(__dirname, "fixtures");
const CONFIG = path.join(SERVICE, "config.json");
const CLI = path.join(SERVICE, "scan.js");
const NOW = Date.parse("2026-12-14T00:00:00Z");
const NOW_ISO = new Date(NOW).toISOString();

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURES, name), "utf8"));
}

function near(actual, expected, eps, what) {
  assert.ok(Math.abs(actual - expected) <= eps, (what || "") + " expected " + expected + " got " + actual);
}

function pair(over) {
  return Object.assign({
    chainId: "solana",
    dexId: "orca",
    pairAddress: "Pool111",
    labels: ["wp"],
    baseToken: { address: "Mint111", symbol: "TOKEN" },
    quoteToken: { address: "So11111111111111111111111111111111111111112", symbol: "SOL" },
    priceUsd: "0.5",
    priceNative: "0.01",
    liquidity: { usd: 200000 },
    volume: { h24: 40000 },
    priceChange: { h24: 1.5 }
  }, over || {});
}

let n = 0;
async function ok(name, fn) {
  await fn();
  n += 1;
  console.log("ok " + n + " " + name);
}

(async function main() {
  const cfg = loadConfig(CONFIG);

  await ok("HL meta parses the universe, skips delisted and computes OI USD", () => {
    const map = hl.parseMetaAndAssetCtxs(readJson("hyperliquid-meta.json"));
    assert.strictEqual(Object.keys(map).length, 6);
    assert.strictEqual(map.FARTCOIN.isDelisted, false);
    assert.strictEqual(map.DELISTED.isDelisted, true);
    near(map.FARTCOIN.openInterestUsd, 100000000 * 0.06, 1e-9);
    near(derive.annualizeFunding(map.FARTCOIN.funding), 0.0000125 * 8760, 1e-12);
    near(derive.annualizeFunding(map.DYING.funding), -0.00005 * 8760, 1e-12);
    assert.strictEqual(map.FARTCOIN.maxLeverage, 10);
  });

  await ok("daily candles produce 7d and 30d change, drawdown and 30d vol", () => {
    const trend = derive.computeTrend(readJson("hyperliquid-candles-fartcoin.json"), cfg.trend);
    assert.strictEqual(trend.samples, 90);
    assert.strictEqual(trend.flag, "dying");
    assert.ok(trend.change30d < -0.10, "30d change should be down: " + trend.change30d);
    assert.ok(trend.change7d > -0.40, "7d change should not be a crash: " + trend.change7d);
    assert.ok(trend.drawdown90d <= -0.20, "drawdown should be deep: " + trend.drawdown90d);
    assert.ok(trend.vol30d > 0 && Number.isFinite(trend.vol30d), "vol should be finite");
  });

  await ok("trend classes separate dying, crash, falling, up and unknown", () => {
    assert.strictEqual(derive.classifyTrend(-0.02, -0.15, -0.30, cfg.trend), "dying");
    assert.strictEqual(derive.classifyTrend(-0.45, -0.20, -0.40, cfg.trend), "crash");
    assert.strictEqual(derive.classifyTrend(-0.10, -0.06, -0.10, cfg.trend), "falling");
    assert.strictEqual(derive.classifyTrend(0.01, 0.15, 0, cfg.trend), "up");
    assert.strictEqual(derive.classifyTrend(0.01, 0.01, -0.01, cfg.trend), "flat");
    assert.strictEqual(derive.classifyTrend(null, -0.2, -0.3, cfg.trend), "unknown");
  });

  await ok("score is volume / liquidity and fee APR is volume x fee / liquidity x 365", () => {
    near(derive.scorePool(60000, 420000), 60000 / 420000, 1e-12);
    near(derive.feeApr(60000, 0.0016, 420000), (60000 * 0.0016 / 420000) * 365, 1e-12);
    assert.strictEqual(derive.scorePool(0, 1000), 0);
    assert.throws(() => derive.scorePool(100, 0), /positive/);
  });

  await ok("a 3x short with 16.7% maintenance liquidates 16.3% above entry", () => {
    const distance = derive.shortLiquidationDistance(3, 0.167);
    near(distance, 1 / 3 - 0.167, 1e-12);
    const sigma = derive.sigmaDaily(0.8);
    assert.ok(derive.bufferSigmas(distance, sigma) > 0);
    assert.ok(derive.moveAtSigmas(sigma, 2) > 0);
  });

  await ok("DexScreener picks the real FART mint and only concentrated pools", () => {
    const pairs = readJson("dexscreener-fartcoin.json").pairs;
    const candidate = ds.candidatePools(pairs, {
      tokenSymbol: "FARTCOIN",
      aliases: ["FART"],
      quoteSymbols: cfg.universe.quoteSymbols,
      knownMint: cfg.universe.knownMints.FARTCOIN,
      maxPools: 3,
      referencePriceUsd: 0.06
    });
    assert.strictEqual(candidate.mint, cfg.universe.knownMints.FARTCOIN);
    assert.strictEqual(candidate.pools.length, 3, "Orca, Raydium CLMM and Meteora");
    assert.deepStrictEqual(candidate.pools.map((p) => p.dex), ["orca", "raydium", "meteora"]);
    assert.strictEqual(candidate.pools[0].address, "OrcaFartSol111111111111111111111111111111");
    assert.ok(candidate.pools.every((p) => p.address !== "RayFartStd1111111111111111111111111111111"), "standard AMM excluded");
    near(candidate.pools[0].priceUsd, 0.06, 1e-12);
  });

  await ok("the HL mark anchors token identity and rejects a same-symbol copy", () => {
    const pairs = readJson("dexscreener-mismatch.json").pairs;
    const candidate = ds.candidatePools(pairs, {
      tokenSymbol: "MISMATCH",
      quoteSymbols: cfg.universe.quoteSymbols,
      maxPools: 3,
      referencePriceUsd: 10
    });
    assert.strictEqual(candidate.pools.length, 0);
    assert.ok(/within 5x/.test(candidate.reason), candidate.reason);
  });

  await ok("reversed SOL/token pairs normalise to the token side", () => {
    const reversed = pair({
      pairAddress: "Rev111",
      baseToken: { address: "So11111111111111111111111111111111111111112", symbol: "SOL" },
      quoteToken: { address: "Mint111", symbol: "TOKEN" },
      priceUsd: "60",
      priceNative: "1000"
    });
    const candidate = ds.candidatePools([reversed], {
      tokenSymbol: "TOKEN",
      quoteSymbols: cfg.universe.quoteSymbols,
      maxPools: 3,
      referencePriceUsd: 0.06
    });
    assert.strictEqual(candidate.mint, "Mint111");
    assert.strictEqual(candidate.pools.length, 1);
    const pool = candidate.pools[0];
    assert.strictEqual(pool.baseSymbol, "TOKEN");
    assert.strictEqual(pool.quoteSymbol, "SOL");
    assert.strictEqual(pool.baseMint, "Mint111");
    near(pool.priceUsd, 0.06, 1e-12);
  });

  await ok("Orca fee parser handles fractions, bps and the on-chain unit", () => {
    assert.strictEqual(orca.readFee({ feeRate: 1600 }), 0.0016);
    assert.strictEqual(orca.readFee({ feeRate: 3000 }), 0.003);
    assert.strictEqual(orca.readFee({ feeRate: 0.01 }), 0.01);
    assert.strictEqual(orca.readFee({ feeBps: 100 }), 0.01);
    assert.strictEqual(orca.readFee({ feeRate: 1e9 }), null);
  });

  await ok("Raydium accepts the ids and list response shapes", () => {
    assert.strictEqual(raydium.firstPool({ data: [{ id: "a" }] }).id, "a");
    assert.strictEqual(raydium.firstPool({ data: { data: [{ id: "b" }] } }).id, "b");
    assert.strictEqual(raydium.firstPool({ data: [] }), null);
  });

  await ok("Meteora fee percentages convert to a fee rate", async () => {
    const http = createFixtureHttp(FIXTURES);
    const pool = await meteora.fetchPool(http, cfg.meteora.baseUrl, "MetFartSol111111111111111111111111111111");
    near(pool.feeTier, 0.002, 1e-12);
    near(pool.tvlUsd, 90000, 1e-9);
    near(pool.volume24hUsd, 5000, 1e-9);
  });

  const http = createFixtureHttp(FIXTURES);
  let snapshot;
  await ok("fixture refresh scores, filters and flags real rows", async () => {
    snapshot = await collect(cfg, { http, now: () => NOW });
    assert.strictEqual(snapshot.generatedAt, NOW_ISO);
    assert.strictEqual(snapshot.schema, "yd.scanner-snapshot/1");
    assert.strictEqual(snapshot.universe.hlPerps, 6);
    assert.strictEqual(snapshot.universe.delisted, 1);
    assert.strictEqual(snapshot.universe.eligible, 5);
    assert.strictEqual(snapshot.universe.rows, 3);
    assert.strictEqual(snapshot.universe.tokensWithPools, 2);

    const dying = snapshot.rows.find((r) => r.token === "DYING" && r.pool.dex === "orca");
    assert.ok(dying, "DYING orca row missing");
    near(dying.pool.score, 0.4, 1e-12);
    near(dying.pool.feeApr, 0.4 * 0.003 * 365, 1e-12);
    assert.strictEqual(dying.trend.flag, "dying");
    assert.strictEqual(dying.hl.fundingTone, "negative");
    assert.ok(dying.flags.indexOf("dying") >= 0);
    assert.ok(dying.risk.bufferSigmas > 0);

    const fart = snapshot.rows.filter((r) => r.token === "FARTCOIN");
    assert.strictEqual(fart.length, 2);
    assert.ok(fart.every((r) => r.flags.indexOf("reference") >= 0), "FARTCOIN rows are the reference");
    const orcaFart = fart.find((r) => r.pool.dex === "orca");
    near(orcaFart.pool.score, 60000 / 420000, 1e-12);
    near(orcaFart.pool.feeApr, (60000 * 0.0016 / 420000) * 365, 1e-12);
    assert.strictEqual(orcaFart.pool.liquidityBasis, "tvl");

    assert.strictEqual(snapshot.excluded.counts["TVL below floor"], 1);
    assert.strictEqual(snapshot.excluded.counts["wash filter: volume/TVL above 50x"], 1);
    assert.strictEqual(snapshot.excluded.counts["no Solana Orca/Raydium CLMM/Meteora DLMM pool"], 1);
    assert.strictEqual(snapshot.excluded.counts["no token mint trades within 5x of the HL mark"], 1);
    assert.ok(snapshot.warnings.some((w) => w.code === "candles" && w.token === "WASH"));
    assert.strictEqual(validateSnapshot(snapshot).ok, true, validateSnapshot(snapshot).errors.join("\n"));
    assert.ok(JSON.stringify(snapshot).indexOf("NaN") < 0);
  });

  await ok("a failed DEX API falls back to DexScreener and labels the missing fee", async () => {
    const failing = async (url, req) => {
      if (url.indexOf("api.orca.so") >= 0) throw new Error("orca down");
      return http(url, req);
    };
    const snap = await collect(cfg, { http: failing, now: () => NOW });
    const row = snap.rows.find((r) => r.token === "FARTCOIN" && r.pool.dex === "orca");
    assert.ok(row, "orca row should survive on DexScreener data");
    assert.strictEqual(row.pool.feeTier, null);
    assert.strictEqual(row.pool.feeApr, null);
    assert.ok(row.flags.indexOf("fee-missing") >= 0);
    assert.ok(snap.warnings.some((w) => w.code === "pool-api"));
    assert.strictEqual(validateSnapshot(snap).ok, true);
  });

  await ok("generated script round-trips through a JSON parse", () => {
    const text = toScannerScript(snapshot);
    const body = text.slice(text.indexOf("window.YD_SCANNER = ") + "window.YD_SCANNER = ".length).replace(/;\s*$/, "");
    const parsed = JSON.parse(body);
    assert.deepStrictEqual(parsed.rows, snapshot.rows);
    assert.strictEqual(parsed.generatedAt, NOW_ISO);
  });

  await ok("the CLI runs the whole pipeline offline against fixtures", () => {
    const out = execFileSync(process.execPath, [CLI, "--fixture", FIXTURES, "--dry-run"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    });
    assert.ok(/HL perps: 6/.test(out), out);
    assert.ok(/DYING/.test(out), out);
    assert.ok(/FARTCOIN/.test(out), out);
    assert.ok(/errors: 0/.test(out), out);
  });

  console.log("\n" + n + " scanner checks passed");
})().catch((err) => {
  console.error(err.stack || err.message);
  process.exit(1);
});
