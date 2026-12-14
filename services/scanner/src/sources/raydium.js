"use strict";

/* Raydium public pools API. No key. The ids endpoint returns one pool with
   type "Concentrated" for a CLMM. "Standard" pools are constant-product AMMs
   and are rejected: the strategy needs a concentrated range.
   feeRate and day.volume are both USD-ready (verified against the reported
   fee APR). */

const { finiteOrNull } = require("../derive");

const SOURCE = "Raydium pools API";

function firstPool(payload) {
  if (!payload) return null;
  if (Array.isArray(payload)) return payload[0] || null;
  if (Array.isArray(payload.data)) return payload.data[0] || null;
  if (payload.data && Array.isArray(payload.data.data)) return payload.data.data[0] || null;
  return null;
}

function fetchPool(http, baseUrl, address, fetchedAt) {
  const url = baseUrl + "/pools/info/ids?ids=" + encodeURIComponent(address);
  return http(url, { method: "GET" }).then((payload) => {
    const d = firstPool(payload);
    if (!d) throw new Error("Raydium: no pool in response");
    const type = String(d.type || "");
    if (type !== "Concentrated") {
      return { dex: "raydium", concentrated: false, sourceUrl: url, fetchedAt: fetchedAt || new Date().toISOString() };
    }
    const day = d.day || {};
    return {
      dex: "raydium",
      concentrated: true,
      feeTier: finiteOrNull(d.feeRate),
      tvlUsd: finiteOrNull(d.tvl),
      volume24hUsd: finiteOrNull(day.volume),
      price: finiteOrNull(d.price),
      sourceUrl: url,
      fetchedAt: fetchedAt || new Date().toISOString()
    };
  });
}

module.exports = { SOURCE, firstPool, fetchPool };
