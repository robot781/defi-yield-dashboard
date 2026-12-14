"use strict";

/* Offline HTTP stub for the scanner tests and a fixture dry run. The manifest
   maps Hyperliquid body types and GET URL prefixes to fixture files. */

const fs = require("fs");
const path = require("path");

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function createFixtureHttp(dir) {
  const manifest = readJson(path.join(dir, "manifest.json"));
  const getRoutes = (manifest.get || []).slice().sort((a, b) => b.prefix.length - a.prefix.length);

  return async function fixtureHttp(url, req = {}) {
    const body = req.body || {};
    if (url === "https://api.hyperliquid.xyz/info") {
      let key = body.type;
      if (body.type === "candleSnapshot") key = "candleSnapshot:" + (body.req && body.req.coin);
      if (body.type === "fundingHistory") key = "fundingHistory:" + body.coin;
      const file = (manifest.hyperliquid || {})[key] || (manifest.hyperliquid || {})[body.type];
      if (!file) throw new Error("fixture-http: no Hyperliquid fixture for " + key);
      return readJson(path.join(dir, file));
    }
    const route = getRoutes.find((r) => url.indexOf(r.prefix) === 0);
    if (!route) throw new Error("fixture-http: no GET fixture for " + url);
    return readJson(path.join(dir, route.file));
  };
}

module.exports = { createFixtureHttp };
