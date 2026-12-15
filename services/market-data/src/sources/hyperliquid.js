"use strict";

/* Hyperliquid public info API. No key, no account address.
   All requests are POSTs to one endpoint with a typed body. */

const { num } = require("../derive");

const SOURCE = "Hyperliquid metaAndAssetCtxs";
const FUNDING_SOURCE = "Hyperliquid fundingHistory";
const CANDLE_SOURCE = "Hyperliquid candleSnapshot";

function parseMetaAndAssetCtxs(payload) {
  if (!Array.isArray(payload) || payload.length < 2) {
    throw new Error("metaAndAssetCtxs: expected [meta, assetCtxs]");
  }
  const meta = payload[0];
  const ctxs = payload[1];
  if (!meta || !Array.isArray(meta.universe) || !Array.isArray(ctxs)) {
    throw new Error("metaAndAssetCtxs: missing universe or assetCtxs");
  }
  const out = {};
  meta.universe.forEach((asset, index) => {
    const ctx = ctxs[index];
    if (!asset || !ctx || !asset.name) return;
    try {
      out[asset.name] = {
        name: asset.name,
        markPx: num(ctx.markPx, asset.name + ".markPx"),
        oraclePx: ctx.oraclePx === undefined ? null : num(ctx.oraclePx, asset.name + ".oraclePx"),
        funding: num(ctx.funding, asset.name + ".funding"),
        dayNtlVlm: ctx.dayNtlVlm === undefined ? null : num(ctx.dayNtlVlm, asset.name + ".dayNtlVlm"),
        openInterest: ctx.openInterest === undefined ? null : num(ctx.openInterest, asset.name + ".openInterest"),
        prevDayPx: ctx.prevDayPx === undefined ? null : num(ctx.prevDayPx, asset.name + ".prevDayPx"),
        maxLeverage: asset.maxLeverage === undefined || asset.maxLeverage === null
          ? null
          : num(asset.maxLeverage, asset.name + ".maxLeverage")
      };
    } catch (err) {
      // Skip a malformed market; FARTCOIN and SOL are checked by the caller.
    }
  });
  if (!Object.keys(out).length) throw new Error("metaAndAssetCtxs: no perp contexts");
  return out;
}

async function fetchMetaAndAssetCtxs(http, infoUrl) {
  const payload = await http(infoUrl, { method: "POST", body: { type: "metaAndAssetCtxs" } });
  return parseMetaAndAssetCtxs(payload);
}

function perp(map, coin) {
  const hit = map[coin];
  if (!hit) throw new Error("Hyperliquid has no perp context for " + coin);
  return hit;
}

async function fetchFundingHistory(http, infoUrl, coin, startTime, endTime) {
  const body = { type: "fundingHistory", coin, startTime };
  if (endTime) body.endTime = endTime;
  const payload = await http(infoUrl, { method: "POST", body });
  if (!Array.isArray(payload) || !payload.length) {
    throw new Error("fundingHistory: empty response for " + coin);
  }
  return payload;
}

async function fetchCandles(http, infoUrl, coin, interval, startTime, endTime) {
  const payload = await http(infoUrl, {
    method: "POST",
    body: { type: "candleSnapshot", req: { coin, interval, startTime, endTime } }
  });
  if (!Array.isArray(payload) || payload.length < 3) {
    throw new Error("candleSnapshot: not enough candles for " + coin);
  }
  return payload.map((c, i) => ({
    t: num(c.t, coin + ".candle[" + i + "].t"),
    T: c.T === undefined ? null : num(c.T, coin + ".candle[" + i + "].T"),
    c: num(c.c, coin + ".candle[" + i + "].c"),
    o: c.o === undefined ? null : num(c.o, coin + ".candle[" + i + "].o"),
    h: c.h === undefined ? null : num(c.h, coin + ".candle[" + i + "].h"),
    l: c.l === undefined ? null : num(c.l, coin + ".candle[" + i + "].l"),
    v: c.v === undefined ? null : num(c.v, coin + ".candle[" + i + "].v")
  }));
}

module.exports = {
  SOURCE,
  FUNDING_SOURCE,
  CANDLE_SOURCE,
  parseMetaAndAssetCtxs,
  fetchMetaAndAssetCtxs,
  perp,
  fetchFundingHistory,
  fetchCandles
};
