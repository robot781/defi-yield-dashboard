#!/usr/bin/env node
"use strict";

/* Reproduces the measurement behind the scanner's TVL liquidity basis.
   For each symbol, take the deepest Orca pool, compute the naive active
   liquidity value 2 * L * sqrt(P) in USD, and compare it with the pool's own
   TVL. If the naive figure is not a dollar amount comparable to TVL, the
   scanner cannot use it as the denominator. Network required, writes nothing.

   Run: node services/scanner/test/measure-active-liquidity.js [SYMBOL ...] */

const path = require("path");
const { loadConfig } = require("../src/config");
const { createHttp } = require("../src/http");
const ds = require("../src/sources/dexscreener");
const orca = require("../src/sources/orca");

function fmt(n) {
  if (!Number.isFinite(n)) return "n/a";
  if (Math.abs(n) >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (Math.abs(n) >= 1e3) return "$" + (n / 1e3).toFixed(1) + "k";
  return "$" + n.toFixed(0);
}

async function main() {
  const cfg = loadConfig(path.join(__dirname, "..", "config.json"));
  const throttle = (url) => (url.indexOf("dexscreener") >= 0 ? cfg.throttle.dexscreenerMs : cfg.throttle.poolApiMs);
  const http = createHttp(Object.assign({}, cfg.http, { throttle }));
  const symbols = process.argv.slice(2).length ? process.argv.slice(2) : ["FARTCOIN", "JUP", "BONK"];

  console.log("symbol     pool                         tvlUsd     naive activeUsd  ratio");
  for (const symbol of symbols) {
    try {
      const pairs = await ds.search(http, cfg.dexscreener.baseUrl, symbol);
      const orcaPairs = pairs
        .filter((p) => String(p.chainId).toLowerCase() === "solana" &&
          String(p.dexId).toLowerCase() === "orca" &&
          Number(p.liquidity && p.liquidity.usd) > 50000)
        .sort((a, b) => Number(b.liquidity.usd) - Number(a.liquidity.usd));
      const pair = orcaPairs[0];
      if (!pair) {
        console.log(symbol.padEnd(10) + " no Orca pool above $50k");
        continue;
      }
      const pool = await orca.fetchPool(http, cfg.orca.baseUrl, pair.pairAddress);
      if (pool.tvlUsd === null || pool.liquidityRaw === null || pool.sqrtPriceX64 === null || pool.decimalsB === null) {
        console.log(symbol.padEnd(10) + " pool response missing TVL, liquidity, sqrtPrice or decimals");
        continue;
      }
      const sqrtP = pool.sqrtPriceX64 / Math.pow(2, 64);
      let priceB = null;
      if (String(pair.baseToken.address) === String(pool.tokenMintB)) priceB = Number(pair.priceUsd);
      else if (String(pair.quoteToken.address) === String(pool.tokenMintB)) priceB = Number(pair.priceUsd) / Number(pair.priceNative);
      if (!Number.isFinite(priceB)) {
        console.log(symbol.padEnd(10) + " no USD price for pool token B");
        continue;
      }
      const naiveActiveUsd = 2 * pool.liquidityRaw * sqrtP * Math.pow(10, -pool.decimalsB) * priceB;
      const ratio = naiveActiveUsd / pool.tvlUsd;
      console.log(symbol.padEnd(10) + " " +
        (pool.dex + " " + pair.pairAddress.slice(0, 12)).padEnd(28) + " " +
        fmt(pool.tvlUsd).padStart(9) + "  " +
        fmt(naiveActiveUsd).padStart(13) + "  " +
        ratio.toFixed(2) + "x");
    } catch (err) {
      console.log(symbol.padEnd(10) + " failed: " + err.message);
    }
  }
}

main().catch((err) => {
  console.error(err.stack || err.message);
  process.exitCode = 1;
});
