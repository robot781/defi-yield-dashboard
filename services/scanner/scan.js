#!/usr/bin/env node
"use strict";

/* Refresh the Yield Desk pool scanner.

   Run from the repo root:
     node services/scanner/scan.js
     node services/scanner/scan.js --dry-run
     node services/scanner/scan.js --limit 12
     node services/scanner/scan.js --token FARTCOIN --no-cache
     node services/scanner/scan.js --fixture services/scanner/test/fixtures --dry-run

   Writes:
     js/scanner-data.js               the snapshot the static page loads
     data/scanner-snapshot.json       audit copy (unignored for this file)

   Free public APIs only. No key, no wallet, no account address. */

const fs = require("fs");
const path = require("path");
const { loadConfig } = require("./src/config");
const { createHttp } = require("./src/http");
const { createFixtureHttp } = require("./src/fixture-http");
const { createCache, withCache } = require("./src/cache");
const { collect } = require("./src/collect");
const { toScannerScript, writeAtomic, validateSnapshot } = require("./src/write");

const ROOT = path.resolve(__dirname, "../..");

function usage() {
  return [
    "Usage: node services/scanner/scan.js [options]",
    "",
    "  --out <file>       output script (default js/scanner-data.js)",
    "  --audit <file>     JSON audit copy (default data/scanner-snapshot.json)",
    "  --fixture <dir>    use fixture HTTP instead of network",
    "  --cache <dir>      cache directory (default from config)",
    "  --no-cache         bypass the disk cache",
    "  --limit <n>        scan only the top n HL perps by 24h volume",
    "  --token <list>     comma-separated HL symbols to scan",
    "  --dry-run          print a summary, write nothing",
    "  --json             with --dry-run, print the full snapshot JSON",
    "  --help             show this"
  ].join("\n");
}

function parseArgs(argv) {
  const args = { dryRun: false, json: false, useCache: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--json") args.json = true;
    else if (a === "--no-cache") args.useCache = false;
    else if (a === "--help" || a === "-h") args.help = true;
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--audit") args.audit = argv[++i];
    else if (a === "--fixture") args.fixture = argv[++i];
    else if (a === "--cache") args.cache = argv[++i];
    else if (a === "--limit") args.limit = Number(argv[++i]);
    else if (a === "--token") args.token = argv[++i];
    else throw new Error("Unknown argument: " + a);
  }
  return args;
}

function ttlFor(cfg) {
  return function (url, req) {
    if (url.indexOf("api.hyperliquid.xyz") >= 0) {
      const type = req && req.body ? req.body.type : null;
      return type === "candleSnapshot" ? cfg.cache.candlesMs : cfg.cache.metaMs;
    }
    if (url.indexOf("dexscreener") >= 0) return cfg.cache.searchMs;
    if (url.indexOf("api.coingecko.com") >= 0) return cfg.cache.coinMs;
    return cfg.cache.poolMs;
  };
}

function throttleFor(cfg) {
  return function (url) {
    if (url.indexOf("dexscreener") >= 0) return cfg.throttle.dexscreenerMs;
    if (url.indexOf("hyperliquid") >= 0) return cfg.throttle.hyperliquidMs;
    if (url.indexOf("api.coingecko.com") >= 0) return cfg.throttle.coingeckoMs;
    return cfg.throttle.poolApiMs;
  };
}

function fmtUsd(n) {
  if (!Number.isFinite(n)) return "n/a";
  const abs = Math.abs(n);
  if (abs >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (abs >= 1e3) return "$" + (n / 1e3).toFixed(1) + "k";
  return "$" + n.toFixed(0);
}

function fmtPct(n) {
  if (!Number.isFinite(n)) return "n/a";
  return (n * 100).toFixed(1) + "%";
}

function printSummary(snapshot) {
  console.log("snapshot " + snapshot.generatedAt);
  console.log("HL perps: " + snapshot.universe.hlPerps +
    ", delisted: " + snapshot.universe.delisted +
    ", eligible: " + snapshot.universe.eligible +
    ", tokens with pools: " + snapshot.universe.tokensWithPools +
    ", rows: " + snapshot.universe.rows);
  const dyingRows = snapshot.rows.filter((r) => r.flags && r.flags.indexOf("dying") >= 0).length;
  console.log("tokens classified: " + Object.keys(snapshot.tokens || {}).length +
    ", dying rows: " + dyingRows);
  const top = snapshot.rows.slice(0, 10);
  if (!top.length) {
    console.log("no rows passed the filters");
  } else {
    console.log("top rows by volume / TVL:");
    top.forEach((r) => {
      console.log("  " + String(r.rank).padStart(2) + " " +
        r.token.padEnd(12) + " " +
        (r.pool.dex + " " + r.pool.name).padEnd(32) + " " +
        "score " + r.pool.score.toFixed(3) + "x  " +
        "feeAPR " + fmtPct(r.pool.feeApr) + "  " +
        "TVL " + fmtUsd(r.pool.tvlUsd) + "  " +
        "vol " + fmtUsd(r.pool.volume24hUsd) + "  " +
        "trend " + (r.trend ? r.trend.flag : "unknown"));
    });
  }
  const counts = snapshot.excluded.counts || {};
  const reasons = Object.keys(counts);
  if (reasons.length) {
    console.log("excluded:");
    reasons.sort((a, b) => counts[b] - counts[a]).forEach((r) => console.log("  " + counts[r] + " x " + r));
  }
  console.log("errors: " + snapshot.errors.length + ", warnings: " + snapshot.warnings.length);
  snapshot.errors.forEach((e) => console.log("  ! " + e.source + (e.token ? " " + e.token : "") + ": " + e.message));
  snapshot.warnings.slice(0, 12).forEach((w) => console.log("  ? " + (w.code || "warning") + (w.token ? " " + w.token : "") + ": " + w.message));
  if (snapshot.warnings.length > 12) console.log("  ? " + (snapshot.warnings.length - 12) + " more warnings");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(usage());
    return 0;
  }

  const cfg = loadConfig(path.join(__dirname, "config.json"));
  const out = args.out ? path.resolve(args.out) : path.join(ROOT, "js/scanner-data.js");
  const audit = args.audit ? path.resolve(args.audit) : path.join(ROOT, "data/scanner-snapshot.json");

  const jsonOut = args.dryRun && args.json;
  let http;
  let cache = null;
  if (args.fixture) {
    http = createFixtureHttp(path.resolve(args.fixture));
  } else {
    http = createHttp(Object.assign({}, cfg.http, { throttle: throttleFor(cfg) }));
    if (args.useCache) {
      const dir = args.cache ? path.resolve(args.cache) : path.join(ROOT, cfg.cache.dir);
      cache = createCache(dir);
      http = withCache(http, cache, ttlFor(cfg), () => Date.now(), { readOnly: args.dryRun });
    }
  }

  const snapshot = await collect(cfg, {
    http,
    now: () => Date.now(),
    limit: args.limit,
    onlyTokens: args.token ? args.token.split(",") : null,
    log: (line) => (jsonOut ? console.error(line) : console.log(line))
  });

  const check = validateSnapshot(snapshot);
  if (!check.ok) {
    console.error("snapshot rejected:");
    check.errors.forEach((e) => console.error("  - " + e));
    return 1;
  }

  if (args.dryRun) {
    if (jsonOut) {
      process.stdout.write(JSON.stringify(snapshot, null, 2) + "\n");
    } else {
      printSummary(snapshot);
    }
    console.error("dry run: wrote nothing");
    return snapshot.rows.length ? 0 : 2;
  }

  printSummary(snapshot);

  writeAtomic(out, toScannerScript(snapshot));
  writeAtomic(audit, JSON.stringify(snapshot, null, 2) + "\n");
  console.log("wrote " + path.relative(ROOT, out));
  console.log("wrote " + path.relative(ROOT, audit));
  if (cache) console.log("cache " + path.relative(ROOT, args.cache ? path.resolve(args.cache) : path.join(ROOT, cfg.cache.dir)));
  return snapshot.rows.length ? 0 : 2;
}

main().then((code) => {
  process.exitCode = code;
}).catch((err) => {
  console.error(err.stack || err.message);
  process.exitCode = 1;
});
