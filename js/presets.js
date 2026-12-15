/* Named strategy presets and the locally applied paper state.
   Pure with an injectable storage object, so Node can test it without a browser.
   localStorage is the only persistence. No server, no account. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.YDPresets = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var PRESET_KEY = "yd.presets.v1";
  var PAPER_KEY = "yd.paperState.v1";
  var COIN_PAPER_KEY = "yd.coinPaperState.v1";
  var MAX_PRESETS = 12;

  var NUMERIC = [
    "capitalUsd", "poolUsd", "shortNotionalUsd", "marginUsd", "entryRatio",
    "entryFartUsd", "entrySolUsd", "rangeLow", "rangeHigh", "leverage",
    "hedgeRatio", "hedgeRatioPct", "hedgeRebalancePct", "hedgeRebalancesPerYear",
    "lpSharePct", "lowerWidthPct", "upperWidthPct",
    "outOfRangePct", "confirmHours", "priceTriggerPct", "hoursOut",
    "feePerDayBase", "feePerDayPct", "ilPerDayBase", "baseRangeLow",
    "baseRangeHigh", "baseInRangePct", "fundingApr", "fundingAprPct",
    "slippagePerYearPct", "slippagePct", "otherUsd", "recentreCostUsd",
    "avgHoursOutPerEvent", "targetMarginRatio", "targetMarginPct", "mm",
    "observedMaxHourMove"
  ];

  function sanitizeConfig(raw) {
    var out = {};
    if (!raw || typeof raw !== "object") return out;
    NUMERIC.forEach(function (k) {
      var v = raw[k];
      if (typeof v === "number" && isFinite(v)) out[k] = v;
    });
    if (raw.rule === "price" || raw.rule === "out") out.rule = raw.rule;
    if (typeof raw.autoDelever === "boolean") out.autoDelever = raw.autoDelever;
    if (typeof raw.liveFunding === "boolean") out.liveFunding = raw.liveFunding;
    return out;
  }

  function create(storage) {
    function read(key) {
      try {
        var raw = storage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        return null;
      }
    }
    function write(key, value) {
      try {
        storage.setItem(key, JSON.stringify(value));
        return true;
      } catch (e) {
        return false;
      }
    }
    function removeKey(key) {
      try {
        storage.removeItem(key);
        return true;
      } catch (e) {
        return false;
      }
    }

    function rawList() {
      var list = read(PRESET_KEY);
      if (!Array.isArray(list)) return [];
      return list.filter(function (p) { return p && p.name && p.name !== "__paper"; });
    }

    function list() {
      return rawList().map(function (p) {
        return { name: p.name, savedAt: p.savedAt, config: sanitizeConfig(p.config) };
      });
    }

    function save(name, config) {
      name = String(name || "").trim();
      if (!name) return { ok: false, error: "Give the preset a name." };
      if (name === "__paper") return { ok: false, error: "That name is reserved for the current paper config." };
      if (name.length > 40) return { ok: false, error: "Name is longer than 40 characters." };
      var clean = sanitizeConfig(config);
      if (!Object.keys(clean).length) return { ok: false, error: "Nothing to save." };
      var list = rawList();
      var entry = { name: name, savedAt: new Date().toISOString(), config: clean };
      var at = -1;
      list.forEach(function (p, i) { if (p.name === name) at = i; });
      if (at >= 0) list[at] = entry;
      else {
        if (list.length >= MAX_PRESETS) return { ok: false, error: "Preset limit reached (" + MAX_PRESETS + "). Delete one first." };
        list.push(entry);
      }
      return write(PRESET_KEY, list)
        ? { ok: true, preset: entry }
        : { ok: false, error: "Browser storage refused the write." };
    }

    function load(name) {
      var found = rawList().filter(function (p) { return p.name === name; })[0];
      return found ? sanitizeConfig(found.config) : null;
    }

    function remove(name) {
      var list = rawList().filter(function (p) { return p.name !== name; });
      return write(PRESET_KEY, list);
    }

    function getPaperOverride() {
      return read(PAPER_KEY);
    }

    function setPaperOverride(state) {
      return write(PAPER_KEY, state);
    }

    function clearPaperOverride() {
      return removeKey(PAPER_KEY);
    }

    // Per-coin local overrides for the multi-coin paper book. The original
    // FARTCOIN/SOL slot stays in PAPER_KEY so existing storage and the
    // Overview legacy path keep working.
    function coinMap() {
      var map = read(COIN_PAPER_KEY);
      return map && typeof map === "object" && !Array.isArray(map) ? map : {};
    }

    function getCoinOverride(coinId) {
      if (!coinId) return null;
      var map = coinMap();
      return map[coinId] && typeof map[coinId] === "object" ? map[coinId] : null;
    }

    function setCoinOverride(coinId, state) {
      if (!coinId) return false;
      var map = coinMap();
      map[coinId] = state;
      return write(COIN_PAPER_KEY, map);
    }

    function clearCoinOverride(coinId) {
      if (!coinId) return false;
      var map = coinMap();
      if (!Object.prototype.hasOwnProperty.call(map, coinId)) return true;
      delete map[coinId];
      return write(COIN_PAPER_KEY, map);
    }

    return {
      list: list,
      save: save,
      load: load,
      remove: remove,
      getPaperOverride: getPaperOverride,
      setPaperOverride: setPaperOverride,
      clearPaperOverride: clearPaperOverride,
      getCoinOverride: getCoinOverride,
      setCoinOverride: setCoinOverride,
      clearCoinOverride: clearCoinOverride,
      keys: { presets: PRESET_KEY, paper: PAPER_KEY, coinPaper: COIN_PAPER_KEY }
    };
  }

  return { create: create, sanitizeConfig: sanitizeConfig, NUMERIC: NUMERIC };
});
