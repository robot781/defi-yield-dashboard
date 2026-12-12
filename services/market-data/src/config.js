"use strict";

const fs = require("fs");

const REQUIRED = [
  "schema",
  "venue.chain",
  "venue.dex",
  "venue.baseSymbol",
  "venue.quoteSymbol",
  "venue.baseMint",
  "hyperliquid.infoUrl",
  "hyperliquid.coins.fart",
  "hyperliquid.coins.sol",
  "services.dexscreener",
  "services.orca"
];

function get(obj, path) {
  return path.split(".").reduce((cur, key) => (cur === null || cur === undefined ? undefined : cur[key]), obj);
}

function loadConfig(file) {
  const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  const missing = REQUIRED.filter((path) => get(cfg, path) === undefined);
  if (missing.length) throw new Error("config missing: " + missing.join(", "));
  if (!Number.isFinite(cfg.http && cfg.http.timeoutMs)) cfg.http = Object.assign({ timeoutMs: 10000, retries: 1 }, cfg.http);
  if (!cfg.limits) cfg.limits = {};
  if (!Number.isFinite(cfg.limits.minCandleSamples)) cfg.limits.minCandleSamples = 24;
  return cfg;
}

module.exports = { loadConfig };
