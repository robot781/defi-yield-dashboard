/* Preset and local paper override checks. No browser needed.
   Run: node tests/presets.test.js */
const assert = require("assert");
const P = require("../js/presets.js");

let n = 0;
function ok(name, fn) { fn(); n++; console.log("ok " + n + " " + name); }

function fakeStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    _map: map
  };
}

const config = {
  capitalUsd: 15000, poolUsd: 10000, lowerWidthPct: 2, upperWidthPct: 8,
  hedgeRatio: 1.266, hedgeRatioPct: 126.6, hedgeRebalancePct: 10,
  hedgeRebalancesPerYear: 12, leverage: 3, rule: "out", confirmHours: 6,
  autoDelever: false, junk: "drop me"
};

ok("save, list and load a named preset", () => {
  const store = P.create(fakeStorage());
  const res = store.save("Paper config", config);
  assert.ok(res.ok, res.error);
  assert.strictEqual(store.list().length, 1);
  assert.strictEqual(store.list()[0].name, "Paper config");
  const loaded = store.load("Paper config");
  assert.strictEqual(loaded.capitalUsd, 15000);
  assert.strictEqual(loaded.rule, "out");
  assert.strictEqual(loaded.autoDelever, false);
  assert.strictEqual(loaded.hedgeRebalancePct, 10);
  assert.strictEqual(loaded.hedgeRebalancesPerYear, 12);
});

ok("sanitize keeps numbers and known switches, drops unknown keys", () => {
  const clean = P.sanitizeConfig(config);
  assert.ok(!("junk" in clean));
  assert.strictEqual(clean.autoDelever, false);
  assert.strictEqual(P.sanitizeConfig({ liveFunding: false }).liveFunding, false);
  assert.strictEqual(P.sanitizeConfig({ liveFunding: true }).liveFunding, true);
  assert.ok(!("liveFunding" in P.sanitizeConfig({ liveFunding: "yes" })));
  const text = P.sanitizeConfig({ capitalUsd: "abc", poolUsd: 10 });
  assert.ok(!("capitalUsd" in text), "text must not be coerced into a number");
  assert.strictEqual(text.poolUsd, 10);
});

ok("saving the same name replaces the entry", () => {
  const store = P.create(fakeStorage());
  store.save("A", config);
  store.save("A", Object.assign({}, config, { leverage: 5 }));
  assert.strictEqual(store.list().length, 1);
  assert.strictEqual(store.load("A").leverage, 5);
});

ok("empty and overlong names are rejected", () => {
  const store = P.create(fakeStorage());
  assert.ok(!store.save("   ", config).ok);
  assert.ok(!store.save("x".repeat(41), config).ok);
});

ok("the __paper name is reserved and filtered from old storage", () => {
  const storage = fakeStorage();
  storage.setItem("yd.presets.v1", JSON.stringify([
    { name: "__paper", savedAt: "2026-01-01", config },
    { name: "Real", savedAt: "2026-01-02", config }
  ]));
  const store = P.create(storage);
  assert.deepStrictEqual(store.list().map(p => p.name), ["Real"]);
  assert.strictEqual(store.load("__paper"), null);
  const res = store.save("__paper", config);
  assert.ok(!res.ok);
  assert.ok(/reserved/i.test(res.error));
});

ok("preset limit is enforced", () => {
  const store = P.create(fakeStorage());
  for (let i = 0; i < 12; i++) assert.ok(store.save("P" + i, config).ok, "save " + i);
  const res = store.save("one too many", config);
  assert.ok(!res.ok);
  assert.ok(/limit/i.test(res.error));
});

ok("delete removes only the named preset", () => {
  const store = P.create(fakeStorage());
  store.save("A", config);
  store.save("B", config);
  store.remove("A");
  assert.deepStrictEqual(store.list().map(p => p.name), ["B"]);
});

ok("paper override round-trips and clears", () => {
  const store = P.create(fakeStorage());
  const state = { schemaVersion: 1, config: { capitalUsd: 1 }, marks: { fartUsd: 1 } };
  assert.ok(store.setPaperOverride(state));
  assert.deepStrictEqual(store.getPaperOverride(), state);
  assert.ok(store.clearPaperOverride());
  assert.strictEqual(store.getPaperOverride(), null);
});

ok("a storage that throws does not crash the page", () => {
  const hostile = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
    removeItem() { throw new Error("blocked"); }
  };
  const store = P.create(hostile);
  assert.deepStrictEqual(store.list(), []);
  assert.strictEqual(store.save("A", config).ok, false);
  assert.strictEqual(store.getPaperOverride(), null);
});

ok("per-coin paper overrides round-trip without touching the legacy slot", () => {
  const store = P.create(fakeStorage());
  const s1 = { schemaVersion: 1, config: { capitalUsd: 2 }, marks: { fartUsd: 1 } };
  const s2 = { schemaVersion: 1, config: { capitalUsd: 3 }, marks: { fartUsd: 1 } };
  assert.ok(store.setCoinOverride("trump-usdc", s1));
  assert.ok(store.setCoinOverride("useless-sol", s2));
  assert.deepStrictEqual(store.getCoinOverride("trump-usdc"), s1);
  assert.deepStrictEqual(store.getCoinOverride("useless-sol"), s2);
  assert.strictEqual(store.getCoinOverride("fart-sol"), null);
  assert.strictEqual(store.getPaperOverride(), null);
  assert.ok(store.clearCoinOverride("trump-usdc"));
  assert.strictEqual(store.getCoinOverride("trump-usdc"), null);
  assert.deepStrictEqual(store.getCoinOverride("useless-sol"), s2);
});

console.log("\n" + n + " preset checks passed");
