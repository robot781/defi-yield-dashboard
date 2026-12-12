#!/usr/bin/env node
"use strict";

/* One paper-engine tick. Safe to run every 5-10 minutes from Task Scheduler.

   node services/paper-engine/run.js                 # refresh marks, tick, write
   node services/paper-engine/run.js --no-refresh    # use js/live-data.js as-is
   node services/paper-engine/run.js --dry-run       # print, write nothing
   node services/paper-engine/run.js --replay        # POOL hourly parity slice

   First run opens the position at the current live ratio. Later runs apply
   Jakub's rule: wait above the range, re-centre below it after three hours.
   No wallet, no order, no key. */

const fs = require("fs");
const path = require("path");
const E = require("./src/engine");
const S = require("./src/state");
const F = require("./src/feed");
const R = require("./src/replay");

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
    "  --state <file>     engine state file override",
    "  --events <file>    event log override",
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
  E.validateParams(cfg.params);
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
    "recentres " + snap.recentres
  ];
  if (snap.injectedUsd > 0) parts.push("injected " + fmtUsd(snap.injectedUsd));
  if (extra) parts.push(extra);
  console.log("[paper-engine] " + parts.join(" | "));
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

  const stateFile = resolve(ROOT, args.state || cfg.stateFile);
  const eventsFile = resolve(ROOT, args.events || cfg.eventsFile);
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
    const collected = await F.collectSample(cfg, { root: ROOT, refresh });
    const sample = collected.sample;
    if (collected.refresh && !collected.refresh.ok) {
      console.error("[paper-engine] market-data refresh failed: " + collected.refresh.error);
    }
    if (collected.orcaError) {
      console.error("[paper-engine] Orca fee-growth read failed: " + collected.orcaError);
    }

    const existing = S.loadState(stateFile);
    let state;
    let events;
    let tag;
    if (!existing) {
      const opened = E.openPositionState(cfg.params, sample, { strategyId: cfg.strategyId });
      state = opened.state;
      events = opened.events;
      tag = "OPENED";
    } else {
      state = existing;
      const res = E.tick(state, sample, {
        mode: "live",
        tickMinutes: cfg.params.tickMinutes,
        force: args.force
      });
      events = res.events;
      tag = res.skipped ? "SKIPPED" : "TICK";
      if (res.skipped) {
        printSummary(tag + " (" + res.reason + ")", state, sample);
        return 0;
      }
    }

    var engineError = null;
    if (collected.refresh && !collected.refresh.ok) engineError = "Market-data refresh failed: " + collected.refresh.error;
    if (collected.orcaError) engineError = "Orca fee-growth read failed: " + collected.orcaError;
    if (!engineError && state.lastTick && state.lastTick.feeSource === "no-fee-source") {
      engineError = "No fee source this tick: Orca fee growth and pool liquidity are unavailable.";
    }
    state.status.lastError = engineError;

    const paper = S.paperStateFromEngine(state, sample, {
      template: S.readJson(paperFile),
      stateFile: path.relative(ROOT, stateFile),
      eventsFile: path.relative(ROOT, eventsFile)
    });

    if (!args.dryRun) {
      S.saveState(stateFile, state);
      S.appendEvents(eventsFile, events);
      S.writeAtomic(paperFile, JSON.stringify(paper, null, 2) + "\n");
      S.writeAtomic(scriptFile, S.toPaperScript(paper));
    }

    printSummary(tag, state, sample, collected.orcaError ? "fee source unavailable" : "fee source " + (state.lastTick.feeSource || "n/a"));
    if (state.status.lastError) console.error("[paper-engine] last error: " + state.status.lastError);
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
