/* Data resolution and provenance contract. No DOM, no network.
   Run: node tests/data.test.js */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const mock = require("../js/mock-data.js");
const model = require("../js/model.js");
const prov = require("../js/provenance.js");
const paper = require("../js/paper.js");
const { resolve, makeManifest, validValue, formatValue } = require("../js/data.js");
const serviceSchema = require("../services/market-data/src/schema.js");

const NOW = Date.parse("2026-12-12T10:00:00.000Z");
const ISO = new Date(NOW).toISOString();
const OLD = new Date(NOW - 60 * 60 * 1000).toISOString();
const STATUSES = ["live", "stale", "input", "mock", "mixed"];
// Fixed golden state for the arithmetic checks. The deployed paper state is
// engine-owned and moves with the live ratio; its contract is checked in
// tests/paper.test.js and services/paper-engine/test/.
const state = JSON.parse(fs.readFileSync(path.join(__dirname, "../services/paper-engine/test/fixtures/legacy-paper-state.json"), "utf8"));
const liveState = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/paper-position.json"), "utf8"));

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }
function near(a, b, eps, what) {
  assert.ok(Math.abs(a - b) <= eps, (what || "") + " expected " + b + " got " + a);
}

function liveField(path, value, opts) {
  return prov.field(path, value, Object.assign({
    status: "live",
    source: "Test source",
    sourceUrl: "https://example.invalid/source",
    fetchedAt: ISO,
    maxAgeMs: 5 * 60 * 1000
  }, opts || {}));
}

function liveSnapshot() {
  return {
    schema: "yd.market-snapshot/1",
    generatedAt: ISO,
    venue: { chain: "solana", dex: "orca", pair: "FARTCOIN/SOL", poolAddress: "TestPool111", sourceUrl: "https://example.invalid/pool" },
    fields: {
      "market.fartUsd": liveField("market.fartUsd", 0.2),
      "market.solUsd": liveField("market.solUsd", 100),
      "market.hlFartUsd": liveField("market.hlFartUsd", 0.201, { source: "Hyperliquid metaAndAssetCtxs", maxAgeMs: 60000 }),
      "market.hlSolUsd": liveField("market.hlSolUsd", 100.1, { source: "Hyperliquid metaAndAssetCtxs", maxAgeMs: 60000 }),
      "market.poolTvlUsd": liveField("market.poolTvlUsd", 100000),
      "market.poolVolume24hUsd": liveField("market.poolVolume24hUsd", 50000),
      "market.poolFeeTier": liveField("market.poolFeeTier", 0.01, { source: "Orca pools API" }),
      "market.poolFeePerDay": liveField("market.poolFeePerDay", 0.005),
      "market.fundingApr7d": liveField("market.fundingApr7d", 0.05, { source: "Hyperliquid fundingHistory", maxAgeMs: 3600000 }),
      "market.ratioVolAnnual": liveField("market.ratioVolAnnual", 1.2, { source: "Hyperliquid candleSnapshot 1h", maxAgeMs: 86400000 }),
      "market.asOf": liveField("market.asOf", ISO, { source: "Snapshot", maxAgeMs: null })
    },
    errors: [],
    warnings: []
  };
}

function base() { return JSON.parse(JSON.stringify(state)); }

ok("provenance derive marks differing inputs as mixed", () => {
  const live = liveField("a", 1);
  const input = prov.field("b", 1, { status: "input", source: "Strategy config" });
  const d = prov.derive("c", 2, [live, input], { source: "Derived" });
  assert.strictEqual(d.status, "mixed");
  assert.strictEqual(d.parts.length, 2);
  assert.ok(prov.describe(d).indexOf("MIXED") === 0);
});

ok("freshness turns an old live value into stale, never silently live", () => {
  const f = liveField("x", 1, { fetchedAt: OLD, maxAgeMs: 5 * 60 * 1000 });
  const g = prov.withFreshness(f, NOW);
  assert.strictEqual(g.status, "stale");
  assert.ok(/freshness budget/.test(g.note));
  const fresh = prov.withFreshness(liveField("x", 1), NOW);
  assert.strictEqual(fresh.status, "live");
});

ok("badges expose the status, source and timestamp and escape source text", () => {
  const html = prov.badge(liveField("market.fartUsd", 0.2), { source: true });
  assert.ok(html.indexOf("prov-live") >= 0);
  assert.ok(html.indexOf("Test source") >= 0);
  assert.ok(html.indexOf("2026-12-12 10:00 UTC") >= 0);
  const evil = prov.badge(liveField("market.fartUsd", 0.2, { source: "<img src=x onerror=alert(1)>" }), { source: true });
  assert.ok(evil.indexOf("<img") < 0, "raw tag leaked into the badge");
  assert.ok(evil.indexOf("&lt;img") >= 0, "escaped source missing");
});

ok("the manifest is complete, unique and labels every fallback", () => {
  const manifest = makeManifest();
  const seen = {};
  manifest.forEach((def) => {
    assert.ok(def.path, "manifest path missing");
    assert.ok(!seen[def.path], "duplicate manifest path " + def.path);
    seen[def.path] = true;
    assert.ok(def.label, def.path + " has no label");
    assert.ok(def.group, def.path + " has no group");
    assert.ok(def.kind, def.path + " has no kind");
    assert.ok(STATUSES.indexOf(def.status) >= 0, def.path + " has invalid status");
    if (def.status === "mock") assert.ok(def.note || def.source, def.path + " mock without a note");
    if (def.status === "input") assert.ok(def.source || def.note, def.path + " input without a source");
    if (def.liveCapable) assert.ok(def.expectedSource, def.path + " live-capable without an expected source");
  });
});

ok("the service schema paths match the UI live-capable manifest", () => {
  const manifest = makeManifest();
  const uiPaths = manifest.filter((d) => d.liveCapable).map((d) => d.path).sort();
  const rulePaths = Object.keys(serviceSchema.RULES).sort();
  assert.deepStrictEqual(uiPaths, rulePaths);
});

ok("value validation rejects implausible numbers", () => {
  assert.strictEqual(validValue("price", 0), false);
  assert.strictEqual(validValue("price", 0.2), true);
  assert.strictEqual(validValue("ratio", -1), false);
  assert.strictEqual(validValue("feeTier", 0.01), true);
  assert.strictEqual(validValue("feeTier", 5), false);
  assert.strictEqual(validValue("pct", -0.5), true);
  assert.strictEqual(validValue("text", "x"), true);
  assert.strictEqual(validValue("timestamp", ISO), true);
  assert.strictEqual(validValue("timestamp", "not a date"), false);
});

ok("formatValue renders each kind without NaN", () => {
  assert.strictEqual(formatValue("price", 0.2), "$0.200");
  assert.strictEqual(formatValue("price", 0.05273), "$0.053");
  assert.strictEqual(formatValue("price", 57.9204), "$57.92");
  assert.strictEqual(formatValue("price", 1234.567), "$1234.57");
  assert.strictEqual(formatValue("usd", 1000), "$1000");
  assert.strictEqual(formatValue("pct", 0.125), "12.50%");
  assert.strictEqual(formatValue("feeTier", 0.01), "1.00%/swap");
  assert.strictEqual(formatValue("feeDay", 0.005), "0.500%/day");
  assert.strictEqual(formatValue("int", 12), "12");
  assert.strictEqual(formatValue("timestamp", ISO), "2026-12-12 10:00 UTC");
  assert.strictEqual(formatValue("pct", null), "n/a");
});

ok("no snapshot falls back to the labelled mock state with an explicit error", () => {
  const data = resolve(base(), null, { now: NOW, mock });
  assert.strictEqual(data.hasLiveSnapshot, false);
  assert.strictEqual(data.status.mode, "mock");
  assert.ok(data.errors.some((e) => /No live snapshot loaded/.test(e.message)));
  assert.strictEqual(data.fields["market.fartUsd"].status, "mock");
  near(data.state.marks.fartUsd, 0.132, 1e-12);
  near(data.state.marks.hlFartUsd, 0.132, 1e-12);
  assert.strictEqual(data.state.marks.status, "mock");
  assert.strictEqual(data.fields["position.fundingApr"].status, "mock");
});

ok("a live snapshot drives marks, ratio, funding and the paper state", () => {
  const data = resolve(base(), liveSnapshot(), { now: NOW, mock });
  near(data.state.marks.poolFartUsd, 0.2, 1e-12);
  near(data.state.marks.poolSolUsd, 100, 1e-12);
  near(data.state.marks.hlFartUsd, 0.201, 1e-12);
  near(data.state.marks.ratio, 0.002, 1e-12);
  near(data.state.marks.fartUsd, 0.2, 1e-12);
  near(data.state.marks.solUsd, 100, 1e-12);
  assert.strictEqual(data.state.marks.status, "live");
  assert.strictEqual(data.state.priceSource, "LIVE");
  assert.ok(/DexScreener|Test source/.test(data.state.marks.source));
  assert.strictEqual(data.fields["market.ratio"].status, "live");
  assert.strictEqual(data.fields["paper.marks.hlFartUsd"].status, "live");
  near(data.state.config.fundingApr, 0.05, 1e-12);
  assert.strictEqual(data.fields["position.fundingApr"].status, "live");
  near(data.fields["position.fundingApr"].value, 0.05, 1e-12);
  assert.strictEqual(data.fields["view.netApr"].status, "mixed");
  assert.strictEqual(data.status.mode, "live-mix");
  assert.ok(data.status.liveMarketFields >= 8);
  assert.strictEqual(data.hasLiveSnapshot, true);
  assert.strictEqual(data.status.venue.dex, "orca");
});

ok("the split marks reach the paper and the liquidation distance", () => {
  const data = resolve(base(), liveSnapshot(), { now: NOW, mock });
  const s = paper.snapshot(data.state);
  const expectedPnl = -state.config.shortNotionalUsd * (0.201 / state.config.entryFartUsd - 1);
  near(s.short.unrealisedPnlUsd, expectedPnl, 0.01);
  const expectedLiq = model.liqDistance(0.201, state.config.entryFartUsd, state.config.shortNotionalUsd, state.config.marginUsd, state.config.mm);
  near(s.short.liqDistanceFromNow, expectedLiq.moveFromNow, 1e-9);
  const proj = paper.projection(data.state);
  near(proj.liq.moveFromNow, expectedLiq.moveFromNow, 1e-9);
  assert.ok(s.pool.valueUsd > 0);
});

ok("a stored short entry price is used instead of the pool entry price", () => {
  const b = base();
  b.config.entryHlFartUsd = 0.135;
  const data = resolve(b, liveSnapshot(), { now: NOW, mock });
  const s = paper.snapshot(data.state);
  near(s.short.unrealisedPnlUsd, -10000 * (0.201 / 0.135 - 1), 0.01);
});

ok("a stale live value is used and stays visibly stale", () => {
  const snap = liveSnapshot();
  snap.fields["market.fartUsd"] = liveField("market.fartUsd", 0.2, {
    fetchedAt: OLD, maxAgeMs: 5 * 60 * 1000
  });
  const data = resolve(base(), snap, { now: NOW, mock });
  near(data.state.marks.poolFartUsd, 0.2, 1e-12);
  assert.strictEqual(data.fields["market.fartUsd"].status, "stale");
  assert.ok(/freshness budget/.test(data.fields["market.fartUsd"].note));
  assert.strictEqual(data.state.marks.status, "stale");
  assert.strictEqual(data.fields["market.ratio"].status, "mixed");
});

ok("an invalid live value is rejected and the fallback stays labelled", () => {
  const snap = liveSnapshot();
  snap.fields["market.fartUsd"] = liveField("market.fartUsd", -1);
  const data = resolve(base(), snap, { now: NOW, mock });
  near(data.state.marks.poolFartUsd, state.marks.fartUsd, 1e-12);
  assert.strictEqual(data.fields["market.fartUsd"].status, "mock");
  assert.ok(data.errors.some((e) => /Rejected invalid value/.test(e.message)));
});

ok("a live field without a source or timestamp is rejected", () => {
  const snap = liveSnapshot();
  snap.fields["market.solUsd"] = {
    path: "market.solUsd", value: 100, status: "live", source: null,
    sourceUrl: null, fetchedAt: null, maxAgeMs: 1000, note: null
  };
  const data = resolve(base(), snap, { now: NOW, mock });
  near(data.state.marks.poolSolUsd, state.marks.solUsd, 1e-12);
  assert.strictEqual(data.fields["market.solUsd"].status, "mock");
  assert.ok(data.errors.some((e) => /missing source or fetchedAt/.test(e.message)));
});

ok("unknown snapshot paths are rejected instead of silently applied", () => {
  const snap = liveSnapshot();
  snap.fields["market.mystery"] = liveField("market.mystery", 1);
  const data = resolve(base(), snap, { now: NOW, mock });
  assert.ok(data.errors.some((e) => /unknown snapshot field market.mystery/.test(e.message)));
  assert.strictEqual(data.fields["market.mystery"], undefined);
});

ok("mock mode ignores the snapshot and says so", () => {
  const data = resolve(base(), liveSnapshot(), { now: NOW, mock, forceMock: true });
  near(data.state.marks.fartUsd, state.marks.fartUsd, 1e-12);
  assert.strictEqual(data.fields["market.fartUsd"].status, "mock");
  assert.strictEqual(data.hasLiveSnapshot, false);
  assert.strictEqual(data.status.forcedMock, true);
  assert.ok(data.warnings.some((w) => w.code === "forced-mock"));
  assert.strictEqual(data.status.mode, "mock");
});

ok("follow-live funding off keeps the hand-entered assumption", () => {
  const b = base();
  b.config.liveFunding = false;
  b.config.fundingApr = 0.11;
  const data = resolve(b, liveSnapshot(), { now: NOW, mock });
  near(data.state.config.fundingApr, 0.11, 1e-12);
  assert.strictEqual(data.fields["position.fundingApr"].status, "input");
  assert.ok(/Follow live 7d funding is off/.test(data.fields["position.fundingApr"].note));
});

ok("the vol-implied LVR follows the live ratio vol but does not move net APR", () => {
  const a = resolve(base(), liveSnapshot(), { now: NOW, mock });
  const snapB = liveSnapshot();
  snapB.fields["market.ratioVolAnnual"].value = 2.0;
  const b = resolve(base(), snapB, { now: NOW, mock });
  near(a.fields["position.ilPerDayLive"].value, model.lvrPerDay(1.2, state.config.rangeLow, state.config.rangeHigh), 1e-12);
  assert.ok(b.fields["position.ilPerDayLive"].value > a.fields["position.ilPerDayLive"].value);
  near(a.fields["view.netApr"].value, b.fields["view.netApr"].value, 1e-12);
  assert.strictEqual(a.fields["position.ilPerDayLive"].status, "mixed");
});

ok("every ledger entry has a status and live entries name their source and time", () => {
  const data = resolve(base(), liveSnapshot(), { now: NOW, mock });
  assert.ok(data.ledger.length > 60);
  data.ledger.forEach((entry) => {
    assert.ok(STATUSES.indexOf(entry.status) >= 0, entry.path + " invalid status");
    if (entry.status === "live" || entry.status === "stale") {
      assert.ok(entry.source, entry.path + " live without source");
      assert.ok(entry.fetchedAt, entry.path + " live without fetchedAt");
    }
  });
});

ok("every badge path used by the main pages exists in the resolved data", () => {
  const data = resolve(base(), null, { now: NOW, mock });
  ["overview", "strategy"].forEach((page) => {
    const src = fs.readFileSync(path.join(__dirname, "../js/" + page + ".js"), "utf8");
    const used = [...src.matchAll(/\bbadge\("([^"]+)"/g)].map((m) => m[1]);
    // The 2026-12-14 overview redesign removed the per-field badges; the
    // strategy lab still carries them. The data page is the full ledger.
    if (page === "overview") {
      assert.strictEqual(used.length, 0, "overview should not carry provenance badges after the redesign");
      return;
    }
    assert.ok(used.length > 0, page + " uses no provenance badges");
    used.forEach((key) => {
      assert.ok(data.fields[key], page + ".js references missing provenance path " + key);
    });
  });
});

ok("the committed live-data.js is either an honest placeholder or a labelled snapshot", () => {
  const text = fs.readFileSync(path.join(__dirname, "../js/live-data.js"), "utf8");
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(text, sandbox, { timeout: 2000 });
  const snap = sandbox.window.YD_LIVE;
  assert.strictEqual(snap.schema, "yd.market-snapshot/1");
  assert.strictEqual(typeof snap.fields, "object");
  if (snap.generatedAt === null) {
    // vm.runInContext builds objects with the sandbox realm's prototype, so
    // deepStrictEqual against a host {} fails despite both being empty.
    assert.strictEqual(Object.keys(snap.fields).length, 0, "placeholder has fields");
    assert.ok(snap.errors.length >= 1);
  } else {
    assert.ok(Object.keys(snap.fields).length > 0, "generated snapshot has no fields");
    Object.keys(snap.fields).forEach((key) => {
      const f = snap.fields[key];
      assert.ok(f.source, key + " has no source");
      assert.ok(f.fetchedAt, key + " has no fetchedAt");
      assert.ok(f.status === "live" || f.status === "stale", key + " has an invalid status");
    });
  }
});

ok("engine outputs go stale when the engine stops ticking", () => {
  const live = JSON.parse(JSON.stringify(liveState));
  live.engine.lastTickAt = new Date(NOW - 3 * 24 * 60 * 60 * 1000).toISOString();
  const data = resolve(live, liveSnapshot(), { now: NOW, mock });
  assert.strictEqual(data.fields["paper.accruals.feesEarnedUsd"].status, "stale");
  assert.strictEqual(data.fields["paper.accruals.ilUsd"].status, "stale");
  assert.strictEqual(data.fields["paper.engine.hoursBelow"].status, "stale");
  assert.strictEqual(data.fields["paper.engine.lastTickAt"].status, "stale");
  assert.ok(/freshness budget/.test(data.fields["paper.engine.hoursBelow"].note));
});

ok("live Hyperliquid max leverage drives per-coin maintenance margin, liquidation price and cover", () => {
  const snap = liveSnapshot();
  snap.fields["market.hlFartMaxLeverage"] = liveField("market.hlFartMaxLeverage", 10, { source: "Hyperliquid metaAndAssetCtxs", maxAgeMs: 60000 });
  const data10 = resolve(base(), snap, { now: NOW, mock });
  near(data10.state.config.mm, 0.05, 1e-12);
  assert.strictEqual(data10.fields["position.mm"].status, "live");
  near(data10.fields["position.mm"].value, 0.05, 1e-12);
  const s10 = paper.snapshot(data10.state);
  const exp10 = model.liqDistance(0.201, state.config.entryFartUsd, state.config.shortNotionalUsd, state.config.marginUsd, 0.05);
  near(s10.short.liqPrice, exp10.price, 1e-9);
  near(s10.short.bufferAfterObservedMove, model.hedgeBuffer(s10.short.marginRatio, state.config.observedMaxHourMove, 0.05), 1e-12);

  snap.fields["market.hlFartMaxLeverage"] = liveField("market.hlFartMaxLeverage", 3, { source: "Hyperliquid metaAndAssetCtxs", maxAgeMs: 60000 });
  const data3 = resolve(base(), snap, { now: NOW, mock });
  near(data3.state.config.mm, 1 / 6, 1e-12);
  const s3 = paper.snapshot(data3.state);
  const exp3 = model.liqDistance(0.201, state.config.entryFartUsd, state.config.shortNotionalUsd, state.config.marginUsd, 1 / 6);
  near(s3.short.liqPrice, exp3.price, 1e-9);
  assert.ok(s3.short.liqPrice < s10.short.liqPrice, "a 3x market must liquidate sooner than a 10x market");
  near(s3.short.bufferAfterObservedMove, model.hedgeBuffer(s3.short.marginRatio, state.config.observedMaxHourMove, 1 / 6), 1e-12);
});

ok("pre-split engine state gets cross margin and FART 5% mm even while live-data has no max-leverage field", () => {
  const old = base();
  old.engine = { schema: "yd.paper-engine-state/1", mode: "live", tickMinutes: 10, triggerHours: 3, tickCount: 1, lastTickAt: ISO, feeSource: "orca-fee-growth", below: { hours: 0, side: null, since: null }, reserveUsd: 555.56, injectedUsd: 0 };
  old.config.mm = 1 / 6;
  old.config.marginUsd = 1312.23;
  old.config.reserveUsd = 555.56;
  // liveSnapshot() has no market.hlFartMaxLeverage field, matching the committed snapshot shape.
  const data = resolve(old, liveSnapshot(), { now: NOW, mock });
  near(data.state.config.mm, 0.05, 1e-12, "FARTCOIN fallback 10x -> 5%");
  assert.strictEqual(data.state.config.reserveUsd, 0);
  near(data.state.config.marginUsd, 1867.79, 0.01, "reserve folded into margin");
  assert.strictEqual(data.fields["position.reserveUsd"].value, 0);
  near(data.fields["position.marginUsd"].value, 1867.79, 0.01);
  near(data.fields["position.mm"].value, 0.05, 1e-12);
  assert.strictEqual(data.fields["position.mm"].status, "mock", "fallback constant is labelled, not live");
  const s = paper.snapshot(data.state);
  const c = data.state.config;
  const entryHl = c.entryHlFartUsd === undefined ? c.entryFartUsd : c.entryHlFartUsd;
  const expLiq = entryHl * (1 + c.marginUsd / c.shortNotionalUsd) / (1 + 0.05);
  near(s.short.liqPrice, expLiq, 1e-6);
  near(s.short.bufferAfterObservedMove, model.hedgeBuffer(s.short.marginRatio, c.observedMaxHourMove, 0.05), 1e-12);
});

console.log("\n" + n + " data checks passed");
