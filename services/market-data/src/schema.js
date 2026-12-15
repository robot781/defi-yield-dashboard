"use strict";

/* Final gate before the generated snapshot is written. A value that cannot be
   trusted is not written as live. */

const SCHEMA = "yd.market-snapshot/1";

const RULES = {
  "market.asOf": { type: "text" },
  "market.poolDex": { type: "text" },
  "market.poolName": { type: "text" },
  "market.poolAddress": { type: "text" },
  "market.fartUsd": { type: "number", min: 1e-9, max: 1e6 },
  "market.solUsd": { type: "number", min: 1e-9, max: 1e6 },
  "market.poolTvlUsd": { type: "number", min: 0, max: 1e12 },
  "market.poolVolume24hUsd": { type: "number", min: 0, max: 1e12 },
  "market.poolPriceChange24h": { type: "number", min: -10, max: 10 },
  "market.poolFeeTier": { type: "number", min: 0, max: 0.2 },
  "market.poolFeePerDay": { type: "number", min: 0, max: 1 },
  "market.hlFartUsd": { type: "number", min: 1e-9, max: 1e6 },
  "market.hlFartMaxLeverage": { type: "number", min: 1, max: 100 },
  "market.hlSolUsd": { type: "number", min: 1e-9, max: 1e6 },
  "market.hlFundingHourly": { type: "number", min: -0.01, max: 0.01 },
  "market.fundingAprCurrent": { type: "number", min: -10, max: 10 },
  "market.fundingApr7d": { type: "number", min: -10, max: 10 },
  "market.fartVolAnnual": { type: "number", min: 0, max: 20 },
  "market.solVolAnnual": { type: "number", min: 0, max: 20 },
  "market.ratioVolAnnual": { type: "number", min: 0, max: 20 },
  "market.trumpUsd": { type: "number", min: 1e-9, max: 1e6 },
  "market.usdcUsd": { type: "number", min: 1e-9, max: 1e6 },
  "market.hlTrumpUsd": { type: "number", min: 1e-9, max: 1e6 },
  "market.hlTrumpMaxLeverage": { type: "number", min: 1, max: 100 },
  "market.hlTrumpFundingHourly": { type: "number", min: -0.01, max: 0.01 },
  "market.trumpFundingAprCurrent": { type: "number", min: -10, max: 10 },
  "market.trumpFundingApr7d": { type: "number", min: -10, max: 10 },
  "market.uselessUsd": { type: "number", min: 1e-9, max: 1e6 },
  "market.uselessSolUsd": { type: "number", min: 1e-9, max: 1e6 },
  "market.hlUselessUsd": { type: "number", min: 1e-9, max: 1e6 },
  "market.hlUselessMaxLeverage": { type: "number", min: 1, max: 100 },
  "market.hlUselessFundingHourly": { type: "number", min: -0.01, max: 0.01 },
  "market.uselessFundingAprCurrent": { type: "number", min: -10, max: 10 },
  "market.uselessFundingApr7d": { type: "number", min: -10, max: 10 }
};

function isIso(value) {
  if (typeof value !== "string" || !value) return false;
  const t = Date.parse(value);
  return Number.isFinite(t);
}

function validateField(field) {
  const errors = [];
  if (!field || typeof field !== "object") return ["field is not an object"];
  const known = Object.prototype.hasOwnProperty.call(RULES, field.path);
  if (!known) errors.push("unknown path " + field.path);
  if (field.status !== "live" && field.status !== "stale") {
    errors.push(field.path + ": status must be live or stale, got " + field.status);
  }
  if (!field.source || typeof field.source !== "string") errors.push(field.path + ": missing source");
  if (!isIso(field.fetchedAt)) errors.push(field.path + ": missing or invalid fetchedAt");
  if (field.maxAgeMs !== null && field.maxAgeMs !== undefined &&
      (!Number.isFinite(Number(field.maxAgeMs)) || Number(field.maxAgeMs) <= 0)) {
    errors.push(field.path + ": invalid maxAgeMs");
  }
  if (field.status === "stale" && !field.note) errors.push(field.path + ": stale needs a note");

  const rule = known ? RULES[field.path] : null;
  if (rule) {
    if (rule.type === "text") {
      if (typeof field.value !== "string" || !field.value) errors.push(field.path + ": expected non-empty text");
      if (field.value && field.value.length > 128) errors.push(field.path + ": text too long");
    } else {
      const n = Number(field.value);
      if (!Number.isFinite(n)) errors.push(field.path + ": expected a finite number");
      if (Number.isFinite(n)) {
        if (rule.min !== undefined && n < rule.min) errors.push(field.path + " below " + rule.min);
        if (rule.max !== undefined && n > rule.max) errors.push(field.path + " above " + rule.max);
      }
    }
  }
  return errors;
}

function validateSnapshot(snapshot) {
  const errors = [];
  if (!snapshot || typeof snapshot !== "object") return { ok: false, errors: ["snapshot is not an object"] };
  if (snapshot.schema !== SCHEMA) errors.push("schema must be " + SCHEMA);
  if (!isIso(snapshot.generatedAt)) errors.push("generatedAt is not an ISO timestamp");
  if (!snapshot.fields || typeof snapshot.fields !== "object") errors.push("fields is not an object");
  if (!Array.isArray(snapshot.errors)) errors.push("errors is not an array");
  if (!Array.isArray(snapshot.warnings)) errors.push("warnings is not an array");

  Object.keys(snapshot.fields || {}).forEach((path) => {
    const field = snapshot.fields[path];
    if (field && field.path !== path) errors.push(path + ": path does not match its key");
    errors.push.apply(errors, validateField(field));
  });

  (snapshot.errors || []).forEach((err, i) => {
    if (!err || typeof err !== "object") errors.push("errors[" + i + "] is not an object");
    else if (!err.message) errors.push("errors[" + i + "] has no message");
  });

  return { ok: errors.length === 0, errors };
}

module.exports = { SCHEMA, RULES, validateField, validateSnapshot, isIso };
