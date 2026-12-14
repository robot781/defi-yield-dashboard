"use strict";

/* JSON fetch with a hard timeout, a size cap, one retry and a per-host
   throttle. Same shape as services/market-data/src/http.js, kept local so the
   scanner service has no cross-service import. No keys, public endpoints only. */

const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch (err) {
    return "unknown";
  }
}

function createHttp(opts = {}) {
  const timeoutMs = opts.timeoutMs || DEFAULT_TIMEOUT_MS;
  const retries = opts.retries === undefined ? 1 : opts.retries;
  const maxBytes = opts.maxResponseBytes || opts.maxBytes || DEFAULT_MAX_BYTES;
  const fetchImpl = opts.fetch || (typeof globalThis !== "undefined" ? globalThis.fetch : null);
  const userAgent = opts.userAgent || "yield-desk-scanner/0.1";
  const throttle = opts.throttle || null;
  const lastAt = new Map();

  if (typeof fetchImpl !== "function") {
    throw new Error("global fetch is unavailable. Node 18 or newer is required.");
  }

  async function pace(url) {
    if (!throttle) return;
    const ms = typeof throttle === "function" ? Number(throttle(url)) || 0 : Number(throttle) || 0;
    if (ms <= 0) return;
    const host = hostOf(url);
    const now = Date.now();
    const wait = Math.max(0, (lastAt.get(host) || 0) + ms - now);
    lastAt.set(host, now + wait);
    if (wait > 0) await sleep(wait);
  }

  return async function http(url, req = {}) {
    const body = req.body === undefined || req.body === null ? undefined : JSON.stringify(req.body);
    const method = req.method || (body ? "POST" : "GET");
    let lastError = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
      await pace(url);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetchImpl(url, {
          method,
          headers: Object.assign({
            accept: "application/json",
            "user-agent": userAgent
          }, body ? { "content-type": "application/json" } : {}, req.headers || {}),
          body,
          signal: controller.signal
        });
        const declared = Number(res.headers && res.headers.get ? res.headers.get("content-length") : NaN);
        if (Number.isFinite(declared) && declared > maxBytes) {
          throw new Error("declared response size exceeds " + maxBytes + " bytes");
        }
        const text = await res.text();
        if (text.length > maxBytes) throw new Error("response exceeds " + maxBytes + " bytes");
        if (!res.ok) {
          const err = new Error("HTTP " + res.status + " from " + url + ": " + text.slice(0, 200));
          err.retryable = res.status === 429 || res.status >= 500;
          throw err;
        }
        try {
          return JSON.parse(text);
        } catch (e) {
          throw new Error("invalid JSON from " + url);
        }
      } catch (err) {
        lastError = err;
        if (err.name === "AbortError") lastError = new Error("timeout after " + timeoutMs + "ms: " + url);
        const retryable = lastError.retryable !== false;
        if (attempt < retries && retryable) {
          await sleep(400 * Math.pow(2, attempt));
          continue;
        }
        break;
      } finally {
        clearTimeout(timer);
      }
    }

    throw new Error(method + " " + url + " failed: " + lastError.message);
  };
}

module.exports = { createHttp, sleep, hostOf };
