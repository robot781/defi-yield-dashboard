"use strict";

/* Persistence and the dashboard contract.

   Engine state (data/paper-engine-state.json) is the canonical live record and
   is gitignored. The static pages cannot fetch a local JSON file, so every run
   also writes the existing dashboard shape to data/paper-position.json and its
   generated js/paper-state.js mirror. That is the same pattern the market-data
   service uses for js/live-data.js.

   Event log: data/paper-events.jsonl, one JSON object per line, append only. */

const fs = require("fs");
const path = require("path");
const E = require("./engine");

const DEFAULT_TEMPLATE = {
  schemaVersion: 1,
  label: "PAPER",
  strategy: {
    id: "fart-sol-hedged-lp",
    name: "FART/SOL hedged LP",
    venue: "Orca Whirlpool + Hyperliquid FART short",
    structure: "Semi delta-neutral: full pool value short, re-centred when the FART/SOL ratio stays below the range"
  },
  config: {
    feePerDayBase: 0.01,
    ilPerDayBase: 0.007454,
    baseInRangePct: 0.65,
    fundingApr: 0.11,
    slippagePerYearPct: 0.0477,
    otherUsd: 300,
    recentreCostUsd: 24.8,
    avgHoursOutPerEvent: 58,
    hedgeRebalancePct: 0.1,
    hedgeRebalancesPerYear: 12,
    hedgeCostBps: 10,
    hedgeFixedCostUsd: 2,
    targetMarginRatio: 0.4,
    priceTriggerPct: 0.05,
    observedMaxHourMove: 0.225,
    autoDelever: false,
    liveFunding: true
  }
};

function round(n, digits) {
  if (!Number.isFinite(n)) return n;
  const f = Math.pow(10, digits === undefined ? 2 : digits);
  return Math.round(n * f) / f;
}

function displayTs(isoString) {
  if (!isoString) return null;
  return isoString.slice(0, 16).replace("T", " ") + " UTC";
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    return null;
  }
}

function writeAtomic(file, text) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = file + ".tmp-" + process.pid + "-" + Date.now();
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, file);
}

function loadState(file) {
  if (!fs.existsSync(file)) return null;
  let state;
  try {
    state = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error("paper engine: state file is unreadable: " + err.message + " (" + file + ")");
  }
  if (!state || typeof state !== "object") throw new Error("paper engine: state file is not an object (" + file + ")");
  if (state.schema !== E.SCHEMA) throw new Error("paper engine: state schema is " + state.schema + ", expected " + E.SCHEMA);
  if (!state.position || !state.accruals || !state.params) throw new Error("paper engine: state is missing position, accruals or params");
  if (!state.lastTick || !Number.isFinite(state.lastTick.ts)) throw new Error("paper engine: state is missing lastTick");
  if (!state.below || !Array.isArray(state.daily) || !Array.isArray(state.recentres)) {
    throw new Error("paper engine: state is missing below, daily or recentres");
  }
  return state;
}

function saveState(file, state) {
  writeAtomic(file, JSON.stringify(state, null, 2) + "\n");
}

function appendEvents(file, events) {
  if (!events || !events.length) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, events.map((e) => JSON.stringify(e)).join("\n") + "\n", "utf8");
}

function sampleFromMark(mark) {
  return {
    ts: mark.ts,
    fartUsd: mark.fartUsd,
    solUsd: mark.solUsd,
    hlFartUsd: mark.hlFartUsd,
    poolFartUsd: mark.poolFartUsd,
    poolSolUsd: mark.poolSolUsd,
    tokenDecimalsA: mark.tokenDecimalsA,
    tokenDecimalsB: mark.tokenDecimalsB,
    source: mark.source,
    status: mark.status
  };
}

function paperStateFromEngine(state, sample, opts) {
  opts = opts || {};
  const template = opts.template && opts.template.schemaVersion === 1 ? opts.template : DEFAULT_TEMPLATE;
  const p = state.position;
  const a = state.accruals;
  const last = state.lastTick;
  const snapSample = sample || sampleFromMark(last);
  const snap = E.snapshot(state, snapSample);
  const ratio = snapSample.fartUsd / snapSample.solUsd;
  const config = Object.assign({}, template.config, {
    capitalUsd: state.params.capitalUsd,
    poolUsd: round(p.poolUsd, 2),
    shortNotionalUsd: round(p.qtyFart * p.shortEntryFartUsd, 2),
    marginUsd: round(p.marginUsd, 2),
    reserveUsd: round(state.reserveUsd, 2),
    entryRatio: p.entryRatio,
    entryFartUsd: p.entryFartUsd,
    entryHlFartUsd: p.shortEntryFartUsd,
    entrySolUsd: p.entrySolUsd,
    rangeLow: p.rangeLow,
    rangeHigh: p.rangeHigh,
    mm: state.params.mm,
    rule: "out",
    outOfRangePct: 0,
    confirmHours: state.params.recentreHours,
    hoursOut: round(state.below.hours, 4),
    priceTriggerPct: 0.05,
    autoDelever: false,
    autoDeleveredFromNotional: null,
    autoDeleveredFromCoverage: null,
    liveFunding: true
  });
  if (!config.baseRangeLow || !config.baseRangeHigh) {
    config.baseRangeLow = p.rangeLow;
    config.baseRangeHigh = p.rangeHigh;
  }
  const marks = {
    fartUsd: snapSample.fartUsd,
    solUsd: snapSample.solUsd,
    ratio,
    poolFartUsd: snapSample.poolFartUsd === undefined ? snapSample.fartUsd : snapSample.poolFartUsd,
    poolSolUsd: snapSample.poolSolUsd === undefined ? snapSample.solUsd : snapSample.poolSolUsd,
    hlFartUsd: snapSample.hlFartUsd === undefined ? snapSample.fartUsd : snapSample.hlFartUsd,
    hlSolUsd: snapSample.hlSolUsd === undefined ? snapSample.solUsd : snapSample.hlSolUsd,
    source: snapSample.source || "DexScreener + Hyperliquid",
    asOf: displayTs(last.at),
    status: snapSample.status || "live"
  };
  const recentres = state.recentres.map((r) => ({
    date: r.date,
    at: displayTs(r.at),
    ratio: r.ratio,
    costUsd: round(r.costUsd, 2),
    reason: r.reason,
    poolUsdBefore: round(r.poolUsdBefore, 2),
    poolUsdAfter: round(r.poolUsdAfter, 2),
    shortNotionalBefore: round(r.shortNotionalBefore, 2),
    shortNotionalAfter: round(r.shortNotionalAfter, 2)
  }));
  const accruals = {
    feesEarnedUsd: round(a.feesEarnedUsd, 2),
    fundingReceivedUsd: round(a.fundingReceivedUsd, 2),
    recentreCostUsd: round(a.recentreCostUsd, 2),
    recentres: state.recentres.length,
    realisedPnlUsd: round(a.realisedPnlUsd, 2),
    injectedUsd: round(a.injectedUsd, 2),
    ilUsd: round(snap.ilUsd, 2),
    currentIlUsd: round(snap.currentIlUsd, 2),
    hedgePnlUsd: round(snap.hedgePnlUsd, 2)
  };
  const engine = {
    schema: state.schema,
    mode: "live",
    stateFile: opts.stateFile || null,
    eventsFile: opts.eventsFile || null,
    tickMinutes: state.params.tickMinutes,
    openedAt: state.openedAt,
    lastTickAt: state.lastTick.at,
    tickCount: state.status.tickCount,
    gaps: state.status.gaps,
    below: {
      hours: round(state.below.hours, 4),
      side: state.below.side,
      since: state.below.since
    },
    triggerHours: state.params.recentreHours,
    feeSource: last.feeSource,
    lastSampleStatus: last.status || null,
    lastError: state.status.lastError,
    reserveUsd: round(state.reserveUsd, 2),
    injectedUsd: round(a.injectedUsd, 2),
    shortNotionalUsd: round(p.qtyFart * p.shortEntryFartUsd, 2)
  };
  return {
    schemaVersion: 1,
    asOf: displayTs(last.at),
    openedAt: displayTs(state.openedAt),
    label: "PAPER",
    priceSource: (snapSample.status || "live") === "live" ? "LIVE" : "STALE",
    strategy: template.strategy,
    config,
    marks,
    accruals,
    history: state.daily.map((d) => ({ date: d.date, equityUsd: round(d.equityUsd, 2) })),
    recentres,
    engine
  };
}

function toPaperScript(paperState) {
  return "window.YDPaperState = " + JSON.stringify(paperState, null, 2) + ";\n";
}

function exportPaperState(state, sample, opts) {
  opts = opts || {};
  const template = opts.paperFile ? readJson(opts.paperFile) : null;
  const paper = paperStateFromEngine(state, sample, Object.assign({ template, stateFile: opts.stateFile, eventsFile: opts.eventsFile }, opts));
  if (opts.paperFile) writeAtomic(opts.paperFile, JSON.stringify(paper, null, 2) + "\n");
  if (opts.scriptFile) writeAtomic(opts.scriptFile, toPaperScript(paper));
  return paper;
}

/* One writer at a time. A scheduled task can overlap with a manual run; a
   second writer must not read the same state and double-count a tick. */
function acquireLock(file, staleMs) {
  staleMs = staleMs === undefined ? 5 * 60 * 1000 : staleMs;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    const fd = fs.openSync(file, "wx");
    fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
    return { fd, file };
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
    let age = Infinity;
    try {
      age = Date.now() - fs.statSync(file).mtimeMs;
    } catch (e) {
      age = Infinity;
    }
    if (age < staleMs) return null;
    try { fs.unlinkSync(file); } catch (e) { /* another process won the race */ }
    const fd = fs.openSync(file, "wx");
    fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString(), recovered: true }));
    return { fd, file };
  }
}

function releaseLock(lock) {
  if (!lock) return;
  try { fs.closeSync(lock.fd); } catch (e) { /* already closed */ }
  try { fs.unlinkSync(lock.file); } catch (e) { /* already gone */ }
}

module.exports = {
  DEFAULT_TEMPLATE,
  loadState,
  saveState,
  appendEvents,
  paperStateFromEngine,
  toPaperScript,
  exportPaperState,
  acquireLock,
  releaseLock,
  displayTs,
  round,
  readJson,
  writeAtomic
};
