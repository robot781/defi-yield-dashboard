"use strict";

/* Tiny disk cache in front of the public APIs. It keeps repeat runs polite and
   fast, and it never stores a failed request. The cache holds public market
   responses only, no account data. */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

function keyFor(url, req) {
  const body = req && req.body !== undefined ? JSON.stringify(req.body) : "";
  const method = (req && req.method) || (body ? "POST" : "GET");
  return crypto.createHash("sha1").update(method + "\n" + url + "\n" + body).digest("hex");
}

function createCache(dir) {
  const root = path.resolve(dir);
  fs.mkdirSync(root, { recursive: true });

  function fileFor(key) {
    return path.join(root, key.slice(0, 2), key + ".json");
  }

  function get(url, req, ttlMs, now) {
    const key = keyFor(url, req);
    const file = fileFor(key);
    if (!fs.existsSync(file)) return null;
    try {
      const row = JSON.parse(fs.readFileSync(file, "utf8"));
      const at = Date.parse(row.fetchedAt);
      if (!Number.isFinite(at)) return null;
      if (now - at > ttlMs) return null;
      return { payload: row.payload, fetchedAt: row.fetchedAt, key };
    } catch (err) {
      return null;
    }
  }

  function set(url, req, payload, nowIso) {
    const key = keyFor(url, req);
    const file = fileFor(key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + ".tmp-" + process.pid + "-" + Date.now();
    fs.writeFileSync(tmp, JSON.stringify({
      key,
      url,
      method: (req && req.method) || "GET",
      fetchedAt: nowIso,
      payload
    }), "utf8");
    fs.renameSync(tmp, file);
  }

  return { get, set, keyFor, fileFor };
}

/* Wrap an http function. ttlFor(url) returns the freshness budget in ms.
   A cache hit returns the stored payload without a network call. readOnly
   still reads hits but never writes a new entry, so --dry-run writes nothing. */
function withCache(http, cache, ttlFor, now, opts) {
  const readOnly = !!(opts && opts.readOnly);
  return async function cachedHttp(url, req = {}) {
    const ttl = typeof ttlFor === "function" ? ttlFor(url, req) : ttlFor;
    const hit = cache.get(url, req, ttl, now());
    if (hit) return hit.payload;
    const payload = await http(url, req);
    if (!readOnly) cache.set(url, req, payload, new Date(now()).toISOString());
    return payload;
  };
}

module.exports = { createCache, withCache, keyFor };
