"use strict";

/* Persistence and the dashboard contract.

   Engine state (data/paper-engine-state.json) is the canonical live record and
   is committed by the GitHub Actions paper-engine workflow. The static pages
   cannot fetch a local JSON file, so every run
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

function iso(ts) {
  return new Date(ts).toISOString();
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

function coinStrategy(coin) {
  if (!coin) return null;
  const symbol = coin.symbol || coin.id;
  const quote = coin.quote || "SOL";
  return {
    id: coin.strategyId || coin.id,
    name: symbol + "/" + quote + " hedged LP",
    venue: "Orca Whirlpool + Hyperliquid " + symbol + " short",
    structure: "Semi delta-neutral: full pool value short, re-centred when the " +
      symbol + "/" + quote + " ratio stays below the range"
  };
}

function paperStateFromEngine(state, sample, opts) {
  opts = opts || {};
  const template = opts.template && opts.template.schemaVersion === 1 ? opts.template : DEFAULT_TEMPLATE;
  const strategy = coinStrategy(opts.coin) || template.strategy;
  const p = state.position;
  const a = state.accruals;
  const last = state.lastTick;
  const snapSample = sample || sampleFromMark(last);
  const snap = E.snapshot(state, snapSample);
  const ratio = snapSample.fartUsd / snapSample.solUsd;
  // Cross margin: every Hyperliquid dollar (position margin plus any cash
  // held in reserveUsd) backs the short, so the dashboard sees one margin
  // number and no idle buffer.
  const crossMarginUsd = p.marginUsd + (state.reserveUsd || 0);
  const config = Object.assign({}, template.config, {
    capitalUsd: state.params.capitalUsd,
    poolUsd: round(p.poolUsd, 2),
    shortNotionalUsd: round(p.qtyFart * p.shortEntryFartUsd, 2),
    marginUsd: round(crossMarginUsd, 2),
    reserveUsd: 0,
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
  const recentres = state.recentres.map((r) => {
    const out = {
      date: r.date,
      at: displayTs(r.at),
      ratio: r.ratio,
      costUsd: round(r.costUsd, 2),
      reason: r.reason,
      poolUsdBefore: round(r.poolUsdBefore, 2),
      poolUsdAfter: round(r.poolUsdAfter, 2),
      shortNotionalBefore: round(r.shortNotionalBefore, 2),
      shortNotionalAfter: round(r.shortNotionalAfter, 2)
    };
    if (r.resized) {
      out.resized = true;
      out.capitalUsdBefore = round(r.capitalUsdBefore, 2);
      out.capitalUsdAfter = round(r.capitalUsdAfter, 2);
      out.withdrawnUsd = round(r.withdrawnUsd, 2);
    }
    return out;
  });
  const accruals = {
    feesEarnedUsd: round(a.feesEarnedUsd, 2),
    fundingReceivedUsd: round(a.fundingReceivedUsd, 2),
    recentreCostUsd: round(a.recentreCostUsd, 2),
    recentres: state.recentres.length,
    realisedPnlUsd: round(a.realisedPnlUsd, 2),
    injectedUsd: round(a.injectedUsd, 2),
    reserveToMarginUsd: round(a.reserveToMarginUsd || 0, 2),
    moneyInUsd: round(state.params.capitalUsd + (a.injectedUsd || 0), 2),
    ilUsd: round(snap.ilUsd, 2),
    currentIlUsd: round(snap.currentIlUsd, 2),
    hedgePnlUsd: round(snap.hedgePnlUsd, 2)
  };
  const f = state.funding && typeof state.funding === "object" ? state.funding : null;
  const funding = {
    coin: f && f.coin ? f.coin : (opts.coin ? (opts.coin.hlCoin || opts.coin.symbol || null) : null),
    available: f ? (f.available === undefined ? true : f.available) : true,
    reason: f && f.reason ? f.reason : null,
    hours: f && Number.isFinite(f.hours) ? f.hours : 0,
    totalUsd: round(a.fundingReceivedUsd, 2),
    appliedThrough: f && Number.isFinite(f.appliedThroughTs) ? displayTs(iso(f.appliedThroughTs)) : null,
    currentHourlyRate: f && f.live && Number.isFinite(f.live.fundingHourly) ? f.live.fundingHourly : null,
    predictedHourlyRate: f && f.live && Number.isFinite(f.live.predictedHourly) ? f.live.predictedHourly : null,
    liveAt: f && f.live ? (f.live.at || null) : null,
    source: f && f.source ? f.source : null,
    markSource: f && f.markSource ? f.markSource : null,
    lastError: f && f.lastError ? f.lastError : null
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
    reserveUsd: 0,
    marginUsd: round(crossMarginUsd, 2),
    injectedUsd: round(a.injectedUsd, 2),
    shortNotionalUsd: round(p.qtyFart * p.shortEntryFartUsd, 2)
  };
  return {
    schemaVersion: 1,
    asOf: displayTs(last.at),
    openedAt: displayTs(state.openedAt),
    label: "PAPER",
    priceSource: (snapSample.status || "live") === "live" ? "LIVE" : "STALE",
    strategy,
    config,
    marks,
    accruals,
    funding,
    history: state.daily.map((d) => {
      const h = { date: d.date, equityUsd: round(d.equityUsd, 2) };
      if (Number.isFinite(d.moneyInUsd)) h.moneyInUsd = round(d.moneyInUsd, 2);
      return h;
    }),
    recentres,
    topups: (Array.isArray(state.topups) ? state.topups : []).map((t) => ({
      at: displayTs(t.at),
      amountUsd: round(t.amountUsd, 2),
      fromReserveUsd: round(t.fromReserveUsd, 2),
      addedMarginUsd: round(t.injectedUsd, 2),
      worstPriceUsd: t.worstPriceUsd === undefined ? null : t.worstPriceUsd,
      reason: t.reason || E.TOPUP_REASON
    })),
    engine
  };
}

function defaultMarketFields(coin) {
  if (coin && coin.market) return coin.market;
  return {
    baseUsd: "market.fartUsd",
    quoteUsd: "market.solUsd",
    hlBaseUsd: "market.hlFartUsd",
    hlQuoteUsd: "market.hlSolUsd",
    poolFeePerDay: "market.poolFeePerDay",
    poolTvlUsd: "market.poolTvlUsd"
  };
}

/* Dashboard contract for the portfolio. The top level stays the original
   single-position shape for the legacy FART/SOL strategy and data pages, and
   portfolio.coins carries every coin (including FART) with its own state. */
function portfolioStateFromCoins(entries, opts) {
  opts = opts || {};
  if (!entries || !entries.length) throw new Error("paper engine: portfolio needs at least one coin");
  const legacy = entries.find((e) => e.coin && e.coin.legacy) || entries[0];
  const top = JSON.parse(JSON.stringify(legacy.paper));
  const sources = entries.map((e) => e.paper && e.paper.priceSource);
  let priceSource = "LIVE";
  if (sources.some((s) => s === "MOCK")) priceSource = "MOCK";
  else if (sources.some((s) => s !== "LIVE")) priceSource = "MIXED";
  top.portfolio = {
    schema: "yd.paper-portfolio/1",
    asOf: top.asOf,
    label: "PAPER",
    priceSource,
    capitalUsd: round(entries.reduce((sum, e) => sum + e.paper.config.capitalUsd, 0), 2),
    coins: entries.map((e) => ({
      id: e.coin.id,
      strategyId: e.coin.strategyId || e.coin.id,
      symbol: e.coin.symbol,
      quote: e.coin.quote,
      name: e.coin.symbol + "/" + e.coin.quote + " hedged LP",
      venue: "Orca Whirlpool + Hyperliquid " + e.coin.symbol + " short",
      marketFields: defaultMarketFields(e.coin),
      state: JSON.parse(JSON.stringify(e.paper))
    }))
  };
  return top;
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
  portfolioStateFromCoins,
  coinStrategy,
  defaultMarketFields,
  toPaperScript,
  exportPaperState,
  acquireLock,
  releaseLock,
  displayTs,
  round,
  readJson,
  writeAtomic
};
