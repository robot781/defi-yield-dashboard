#!/usr/bin/env node
"use strict";

/* One paper-engine tick for every configured coin. Safe to run every 5-10
   minutes from Task Scheduler.

   node services/paper-engine/run.js                 # refresh marks, tick, write
   node services/paper-engine/run.js --no-refresh    # use js/live-data.js as-is
   node services/paper-engine/run.js --dry-run       # print, write nothing
   node services/paper-engine/run.js --replay        # POOL hourly parity slice

   Every coin follows the same rules (shared params): Orca Whirlpool range
   around the base/quote ratio, Hyperliquid short of the base token equal to
   100% of pool value, cross margin across all Hyperliquid cash, wait above
   the range, re-centre below it after three hours. Each coin has its own
   state and event files, a 5,000 USD capital budget and a per-coin
   maintenance margin from Hyperliquid max leverage. No wallet, no order, no
   key. */

const fs = require("fs");
const path = require("path");
const E = require("./src/engine");
const S = require("./src/state");
const F = require("./src/feed");
const R = require("./src/replay");
const FND = require("./src/funding");
const RS = require("./src/reset");

const ROOT = path.resolve(__dirname, "../..");

function usage() {
  return [
    "Usage: node services/paper-engine/run.js [options]",
    "",
    "  --no-refresh       do not run services/market-data/snapshot.js first",
    "  --dry-run          print the next step and write nothing",
    "  --force            tick even if the last tick was seconds ago",
    "  --replay           replay the POOL hourly slice instead of the live loop",
    "  --start <n>        replay slice start index (default 0)",
    "  --count <n>        replay slice hour count (default 721)",
    "  --fee-apr <x>      replay fee APR while in range (default 0.30)",
    "  --state <file>     legacy FART state file override",
    "  --events <file>    legacy FART event log override",
    "  --paper <file>     dashboard JSON override",
    "  --script <file>    dashboard mirror override",
    "  --config <file>    config override",
    "  --help             show this"
  ].join("\n");
}

function parseArgs(argv) {
  const args = { refresh: true, dryRun: false, force: false, replay: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--no-refresh") args.refresh = false;
    else if (a === "--refresh") args.refresh = true;
    else if (a === "--dry-run") args.dryRun = true;
    else if (a === "--force") args.force = true;
    else if (a === "--replay") args.replay = true;
    else if (a === "--start") args.start = Number(argv[++i]);
    else if (a === "--count") args.count = Number(argv[++i]);
    else if (a === "--fee-apr") args.feeApr = Number(argv[++i]);
    else if (a === "--state") args.state = argv[++i];
    else if (a === "--events") args.events = argv[++i];
    else if (a === "--paper") args.paper = argv[++i];
    else if (a === "--script") args.script = argv[++i];
    else if (a === "--config") args.config = argv[++i];
    else if (a === "--help" || a === "-h") args.help = true;
    else throw new Error("Unknown argument: " + a);
  }
  return args;
}

function loadConfig(file) {
  const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!cfg.params || !cfg.feed) throw new Error("paper engine: config needs params and feed");
  if (!Array.isArray(cfg.coins) || !cfg.coins.length) throw new Error("paper engine: config needs a non-empty coins list");
  const seen = {};
  cfg.coins.forEach((coin) => {
    if (!coin.id) throw new Error("paper engine: every coin needs an id");
    if (seen[coin.id]) throw new Error("paper engine: duplicate coin id " + coin.id);
    seen[coin.id] = true;
    E.coinParams(cfg.params, coin);
  });
  return cfg;
}

function resolve(root, file) {
  return path.isAbsolute(file) ? file : path.resolve(root, file);
}

function fmtUsd(n) {
  const sign = n < 0 ? "-" : "";
  return sign + "$" + Math.abs(n).toFixed(2);
}

function fmtRatio(n) {
  return Number(n).toFixed(8);
}

function printSummary(tag, state, sample, extra) {
  const snap = E.snapshot(state, sample);
  const p = state.position;
  const side = snap.inRange ? "in range" : (snap.ratio < p.rangeLow ? "below range" : "above range");
  const parts = [
    tag,
    sample.asOf || new Date(sample.ts).toISOString(),
    "ratio " + fmtRatio(snap.ratio),
    side,
    "range " + fmtRatio(p.rangeLow) + ".." + fmtRatio(p.rangeHigh),
    "below " + snap.hoursBelow.toFixed(1) + "h/" + snap.recentreTriggerHours + "h",
    "fees " + fmtUsd(snap.feesEarnedUsd),
    "IL " + fmtUsd(snap.ilUsd),
    "hedge " + fmtUsd(snap.hedgePnlUsd),
    "net " + fmtUsd(snap.netPnlUsd),
    "equity " + fmtUsd(snap.equityUsd),
    "recentres " + snap.recentres
  ];
  if (snap.injectedUsd > 0) parts.push("injected " + fmtUsd(snap.injectedUsd));
  if (extra) parts.push(extra);
  console.log("[paper-engine] " + parts.join(" | "));
}

function iso(ts) {
  return new Date(ts).toISOString();
}

/* Position size changes (capital, pool, target leverage) wait for the next
   re-centre so the open position is never resized mid-flight. Risk parameters
   are different: Hyperliquid sets maintenance margin per market, so a wrong
   mm makes every liquidation and cover number wrong until the next re-centre.
   applyRiskParams below updates mm and maxLeverage immediately. */
function scheduleResizeIfNeeded(state, effective, coin, nowTs, events) {
  const params = state.params || {};
  const differs = Math.abs((params.capitalUsd || 0) - effective.capitalUsd) > 1e-9 ||
    Math.abs((params.poolUsd || 0) - effective.poolUsd) > 1e-6 ||
    Math.abs((params.leverage || 0) - effective.leverage) > 1e-9;
  if (differs) {
    const pending = state.pendingResize && state.pendingResize.params;
    const samePending = pending &&
      Math.abs(pending.capitalUsd - effective.capitalUsd) <= 1e-9 &&
      Math.abs(pending.poolUsd - effective.poolUsd) <= 1e-6 &&
      Math.abs(pending.leverage - effective.leverage) <= 1e-9;
    if (!samePending) {
      state.pendingResize = {
        params: JSON.parse(JSON.stringify(effective)),
        since: iso(nowTs)
      };
      events.push({
        at: iso(nowTs),
        type: "resize_scheduled",
        coin: coin.id,
        capitalUsdBefore: params.capitalUsd,
        capitalUsdAfter: effective.capitalUsd,
        poolUsdBefore: params.poolUsd,
        poolUsdAfter: effective.poolUsd,
        leverageBefore: params.leverage,
        leverageAfter: effective.leverage,
        mmBefore: params.mm,
        mmAfter: effective.mm,
        note: "Capital or pool-size change applies at the next re-centre; the open position is not touched before then."
      });
      return true;
    }
  }
  return false;
}

function applyRiskParams(state, effective, coin, nowTs, events) {
  const params = state.params || {};
  const mmBefore = params.mm;
  const levBefore = params.maxLeverage;
  const mmChanged = Math.abs((mmBefore || 0) - effective.mm) > 1e-9;
  const levChanged = effective.maxLeverage !== undefined &&
    (levBefore === undefined || Math.abs((levBefore || 0) - effective.maxLeverage) > 1e-9);
  if (!mmChanged && !levChanged) return false;
  state.params.mm = effective.mm;
  if (effective.maxLeverage !== undefined) state.params.maxLeverage = effective.maxLeverage;
  if (state.pendingResize && state.pendingResize.params) {
    state.pendingResize.params.mm = effective.mm;
    if (effective.maxLeverage !== undefined) state.pendingResize.params.maxLeverage = effective.maxLeverage;
  }
  events.push({
    at: iso(nowTs),
    type: "risk_params_updated",
    coin: coin.id,
    mmBefore: mmBefore === undefined ? null : mmBefore,
    mmAfter: effective.mm,
    maxLeverageBefore: levBefore === undefined ? null : levBefore,
    maxLeverageAfter: effective.maxLeverage === undefined ? null : effective.maxLeverage,
    note: "Per-coin maintenance margin from Hyperliquid max leverage applies immediately; the open position size is unchanged."
  });
  return true;
}

function withFallbackRisk(state, coin) {
  const maxLev = coin && Number.isFinite(coin.maxLeverage) && coin.maxLeverage > 0 ? coin.maxLeverage : null;
  if (!maxLev) return state;
  const mm = 0.5 / maxLev;
  if (state.params && state.params.maxLeverage !== undefined &&
      Math.abs((state.params.mm || 0) - mm) <= 1e-9) return state;
  const copy = JSON.parse(JSON.stringify(state));
  copy.params.mm = mm;
  copy.params.maxLeverage = maxLev;
  if (copy.pendingResize && copy.pendingResize.params) {
    copy.pendingResize.params.mm = mm;
    copy.pendingResize.params.maxLeverage = maxLev;
  }
  return copy;
}

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log(usage());
    return 0;
  }
  const cfgFile = args.config ? resolve(ROOT, args.config) : path.join(__dirname, "config.json");
  const cfg = loadConfig(cfgFile);

  if (args.replay) {
    const replay = R.runReplay({
      dataDir: cfg.replay && cfg.replay.dataDir,
      start: Number.isFinite(args.start) ? args.start : (cfg.replay && cfg.replay.start),
      count: Number.isFinite(args.count) ? args.count : (cfg.replay && cfg.replay.count),
      feeApr: Number.isFinite(args.feeApr) ? args.feeApr : (cfg.replay && cfg.replay.feeApr),
      params: cfg.params
    });
    console.log(JSON.stringify({
      hours: replay.hours,
      start: new Date(replay.start).toISOString(),
      end: new Date(replay.end).toISOString(),
      metrics: replay.metrics
    }, null, 2));
    return 0;
  }

  const paperFile = resolve(ROOT, args.paper || cfg.paperStateFile);
  const scriptFile = resolve(ROOT, args.script || cfg.paperScriptFile);
  const lockFile = resolve(ROOT, cfg.lockFile);

  const lock = args.dryRun ? null : S.acquireLock(lockFile);
  if (!args.dryRun && !lock) {
    console.log("[paper-engine] another run holds the lock; nothing to do");
    return 0;
  }
  try {
    const refresh = args.refresh && cfg.feed.refresh !== false;
    let refreshRes = null;
    if (refresh && cfg.feed.marketDataCommand) {
      refreshRes = F.refreshMarketData(cfg.feed.marketDataCommand, ROOT, cfg.feed.refreshTimeoutMs);
      if (!refreshRes.ok) {
        console.error("[paper-engine] market-data refresh failed: " + refreshRes.error);
      }
    }

    const fundingCtx = await FND.prepareFunding(cfg, { root: ROOT, now: Date.now(), dryRun: args.dryRun });
    if (fundingCtx && fundingCtx.liveError) {
      console.error("[paper-engine] funding live rate fetch failed: " + fundingCtx.liveError);
    }

    const template = S.readJson(paperFile);
    const results = [];
    for (const coin of cfg.coins) {
      const legacy = !!coin.legacy;
      const stateFile = legacy && args.state
        ? resolve(ROOT, args.state)
        : resolve(ROOT, coin.stateFile || cfg.stateFile);
      const eventsFile = legacy && args.events
        ? resolve(ROOT, args.events)
        : resolve(ROOT, coin.eventsFile || cfg.eventsFile);
      const label = coin.symbol + "/" + coin.quote;

      let collected;
      try {
        collected = await F.collectSample(cfg, coin, {
          root: ROOT,
          refresh: false,
          refreshResult: refreshRes
        });
      } catch (err) {
        console.error("[paper-engine] " + label + " skipped: " + err.message);
        const existing = S.loadState(stateFile);
        if (existing) {
          const paper = S.paperStateFromEngine(withFallbackRisk(existing, coin), null, {
            template,
            stateFile: path.relative(ROOT, stateFile),
            eventsFile: path.relative(ROOT, eventsFile),
            coin
          });
          results.push({ coin, state: existing, paper, sample: null, failed: true, error: err.message });
        }
        continue;
      }

      const sample = collected.sample;
      const maxLev = Number.isFinite(sample.hlMaxLeverage) && sample.hlMaxLeverage > 0
        ? sample.hlMaxLeverage
        : coin.maxLeverage;
      const effective = E.coinParams(cfg.params, coin, maxLev);
      let existing = S.loadState(stateFile);
      let state;
      let events = [];
      let tag;
      let skipped = false;
      let skipReason = null;
      let migrated = false;
      let riskUpdated = false;
      let reset = null;
      // One-time migration: rebuild the top-up list from the event log.
      const backfilled = !!existing &&
        RS.backfillTopups(existing, fs.existsSync(eventsFile) ? fs.readFileSync(eventsFile, "utf8") : "");
      if (existing && RS.needsReset(existing, coin)) {
        // config.json asks for a fresh run of this book: drop the current run
        // (it stays in git history, nothing is archived in data/) and fall
        // through to the open path below.
        reset = { summary: RS.runSummary(existing) };
        console.log("[paper-engine] " + label + " RESET run " + reset.summary.run + " -> " + RS.coinRun(coin) +
          " | old run dropped | net " + fmtUsd(reset.summary.netPnlUsd) +
          " incl. " + fmtUsd(reset.summary.addedMarginUsd) + " added margin" +
          (coin.resetReason ? " | " + coin.resetReason : ""));
      }
      if (!existing || reset) {
        const opened = E.openPositionState(effective, sample, {
          strategyId: coin.strategyId || coin.id,
          run: RS.coinRun(coin)
        });
        state = opened.state;
        events = opened.events;
        tag = reset ? "RESET+OPENED" : "OPENED";
      } else {
        state = existing;
        // Funding is now accrued from real Hyperliquid history, never from a
        // hard-coded annual rate; drop the legacy override from saved params.
        if (state.params && Object.prototype.hasOwnProperty.call(state.params, "fundingApr")) {
          delete state.params.fundingApr;
        }
        migrated = scheduleResizeIfNeeded(state, effective, coin, sample.ts, events);
        riskUpdated = applyRiskParams(state, effective, coin, sample.ts, events);
        const res = E.tick(state, sample, {
          mode: "live",
          tickMinutes: cfg.params.tickMinutes,
          force: args.force
        });
        events = events.concat(res.events);
        tag = res.skipped ? "SKIPPED" : "TICK";
        skipped = !!res.skipped;
        skipReason = res.reason || null;
      }

      let fundingNote = "";
      let fundingError = null;
      if (fundingCtx && !skipped) {
        try {
          const fres = await FND.accrueForCoin(state, coin, fundingCtx, { now: sample.ts, atTs: sample.ts });
          if (fres.event) events.push(fres.event);
          fundingNote = fres.note || "";
          if (fres.error) fundingError = fres.error;
        } catch (err) {
          fundingNote = "funding error";
          fundingError = "accrual failed: " + err.message;
        }
      } else if (fundingCtx && skipped) {
        const f = state.funding || {};
        fundingNote = f.available === false ? "funding " + (f.reason || "no HL perp") : "funding " + ((f.hours || 0) + "h total $" + (f.totalUsd || 0).toFixed(2));
      }

      var engineError = null;
      if (refreshRes && !refreshRes.ok) engineError = "Market-data refresh failed: " + refreshRes.error;
      if (collected.orcaError) engineError = "Orca fee-growth read failed: " + collected.orcaError;
      if (!engineError && state.lastTick && state.lastTick.feeSource === "no-fee-source") {
        engineError = "No fee source this tick: Orca fee growth and pool liquidity are unavailable.";
      }
      if (!engineError && fundingError) engineError = "Funding: " + fundingError;
      if (!skipped) state.status.lastError = engineError;

      const paperSample = skipped ? null : sample;
      const paper = S.paperStateFromEngine(state, paperSample, {
        template,
        stateFile: path.relative(ROOT, stateFile),
        eventsFile: path.relative(ROOT, eventsFile),
        coin
      });

      const changed = !skipped || migrated || riskUpdated || backfilled;
      if (!args.dryRun && changed) {
        S.saveState(stateFile, state);
        // A reset starts a new event log; the old one stays in git history.
        if (reset) S.writeAtomic(eventsFile, "");
        S.appendEvents(eventsFile, events);
      }

      const riskNote = riskUpdated
        ? " | mm " + ((state.params.mm) * 100).toFixed(1) + "% (HL " + (effective.maxLeverage || "?") + "x max)"
        : "";
      if (skipped) {
        printSummary(tag + " " + label + " (" + skipReason + ")", state, sample,
          [riskNote, fundingNote].filter(Boolean).join(" | ") || null);
      } else {
        printSummary(tag + " " + label, state, sample,
          (collected.orcaError ? "fee source unavailable" : "fee source " + (state.lastTick.feeSource || "n/a")) +
          (migrated ? " | resize scheduled for next re-centre ($" + effective.capitalUsd + " capital)" : "") +
          riskNote +
          (fundingNote ? " | " + fundingNote : ""));
      }
      if (state.status.lastError) console.error("[paper-engine] " + label + " last error: " + state.status.lastError);

      results.push({ coin, state, paper, sample: skipped ? null : sample, skipped, migrated, riskUpdated, error: engineError });
    }

    if (fundingCtx) await fundingCtx.save();

    if (!results.length) {
      console.error("[paper-engine] no coin produced a paper state; dashboard files left untouched");
      return 1;
    }

    const portfolio = S.portfolioStateFromCoins(results.map((r) => ({ coin: r.coin, paper: r.paper })));
    if (!args.dryRun) {
      S.writeAtomic(paperFile, JSON.stringify(portfolio, null, 2) + "\n");
      S.writeAtomic(scriptFile, S.toPaperScript(portfolio));
    }

    let totalEquity = 0;
    let totalNet = 0;
    let totalCapital = 0;
    let totalFunding = 0;
    results.forEach((r) => {
      const markSample = r.sample || r.state.lastTick;
      if (!markSample) return;
      const snap = E.snapshot(r.state, markSample);
      totalEquity += snap.equityUsd;
      totalNet += snap.netPnlUsd;
      totalCapital += r.state.params.capitalUsd;
      totalFunding += snap.fundingReceivedUsd || 0;
    });
    if (results.length) {
      console.log("[paper-engine] PORTFOLIO | coins " + results.length + " | capital " + fmtUsd(totalCapital) +
        " | equity " + fmtUsd(totalEquity) + " | net " + fmtUsd(totalNet) +
        " | funding " + (totalFunding >= 0 ? "+" : "-") + "$" + Math.abs(totalFunding).toFixed(2));
    }
    return 0;
  } finally {
    if (!args.dryRun) S.releaseLock(lock);
  }
}

main(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
}).catch((err) => {
  console.error(err.stack || err.message);
  process.exitCode = 1;
});
