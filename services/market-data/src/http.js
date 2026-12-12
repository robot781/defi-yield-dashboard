"use strict";

const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* Small JSON fetch wrapper with a hard timeout, a size cap and one retry.
   4xx responses other than 429 are not retried: they will not change. */
function createHttp(opts = {}) {
  const timeoutMs = opts.timeoutMs || DEFAULT_TIMEOUT_MS;
  const retries = opts.retries === undefined ? 1 : opts.retries;
  const maxBytes = opts.maxBytes || opts.maxResponseBytes || DEFAULT_MAX_BYTES;
  const fetchImpl = opts.fetch || (typeof globalThis !== "undefined" ? globalThis.fetch : null);
  const userAgent = opts.userAgent || "yield-desk-market-data/0.1";

  if (typeof fetchImpl !== "function") {
    throw new Error("global fetch is unavailable. Node 18 or newer is required.");
  }

  return async function http(url, req = {}) {
    const body = req.body === undefined || req.body === null ? undefined : JSON.stringify(req.body);
    const method = req.method || (body ? "POST" : "GET");
    let lastError = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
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
        const retryable = err.retryable !== false;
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

module.exports = { createHttp };
