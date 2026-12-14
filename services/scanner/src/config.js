"use strict";

const fs = require("fs");

function loadConfig(file) {
  const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  const required = ["schema", "hyperliquid", "dexscreener", "orca", "raydium", "meteora", "coingecko", "universe", "filters", "meme", "trend", "risk", "http", "throttle", "cache"];
  required.forEach((key) => {
    if (cfg[key] === undefined) throw new Error("config: missing " + key);
  });
  if (cfg.schema !== "yd.scanner-snapshot/1") throw new Error("config: unexpected schema " + cfg.schema);
  return cfg;
}

module.exports = { loadConfig };
