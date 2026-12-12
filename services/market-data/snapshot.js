#!/usr/bin/env node
"use strict";

/* Refresh js/live-data.js from free public APIs.

   Run from the repo root:
     node services/market-data/snapshot.js
     node services/market-data/snapshot.js --dry-run
     node services/market-data/snapshot.js --fixture services/market-data/test/fixtures --dry-run

   Writes:
     js/live-data.js                  the snapshot the static pages load
     data/market-snapshot.json        audit copy (data/ is gitignored)

   Never writes a live value without a source and a fetch timestamp. On failure
   it carries the previous value forward as stale, or leaves the fallback in
   place with the error attached. */

const fs = require("fs");
const path = require("path");
const { loadConfig } = require("./src/config");
const { createHttp } = require("./src/http");
const { createFixtureHttp } = require("./src/fixture-http");
const { collect } = require("./src/collect");
const { validateSnapshot } = require("./src/schema");
const { toLiveScript, writeAtomic } = require("./src/write");
const { readSnapshotFile } = require("./src/read");

const ROOT = path.resolve(__dirname, "../..");

function usage() {
  return [
    "Usage: node services/market-data/snapshot.js [options]",
    "",
    "  --out <file>       output script (default js/live-data.js)",
    "  --audit <file>     JSON audit copy (default data/market-snapshot.json)",
    "  --previous <file>  previous snapshot for stale carry-forward (default --out)",
    "  --fixture <dir>    use fixture HTTP instead of network",
    "  --dry-run          print the generated script, write nothing",
    "  --help             show this"
  ].join("\n");
}

function parseArgs(argv) {
  const args = { dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--help" || a === "-h") args.help = true;
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--audit") args.audit = argv[++i];
    else if (a === "--previous") args.previous = argv[++i];
    else if (a === "--fixture") args.fixture = argv[++i];
    else throw new Error("Unknown argument: " + a);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(usage());
    return 0;
  }

  const cfg = loadConfig(path.join(__dirname, "config.json"));
  const out = args.out ? path.resolve(args.out) : path.join(ROOT, "js/live-data.js");
  const audit = args.audit ? path.resolve(args.audit) : path.join(ROOT, "data/market-snapshot.json");
  const previousFile = args.previous ? path.resolve(args.previous) : out;

  let previous = null;
  if (fs.existsSync(previousFile)) {
    try {
      previous = readSnapshotFile(previousFile);
    } catch (err) {
      console.error("warning: previous snapshot unreadable: " + err.message);
    }
  }

  const http = args.fixture
    ? createFixtureHttp(path.resolve(args.fixture))
    : createHttp(cfg.http);

  const snapshot = await collect(cfg, { http, previous, now: () => Date.now() });
  const check = validateSnapshot(snapshot);
  if (!check.ok) {
    console.error("snapshot rejected:");
    check.errors.forEach((e) => console.error("  - " + e));
    return 1;
  }

  const script = toLiveScript(snapshot);
  if (args.dryRun) {
    process.stdout.write(script);
    const stale = Object.keys(snapshot.fields).filter((k) => snapshot.fields[k].status === "stale").length;
    console.error("dry run: " + Object.keys(snapshot.fields).length + " fields (" + stale + " stale), " +
      snapshot.errors.length + " errors, " + snapshot.warnings.length + " warnings");
    return 0;
  }

  writeAtomic(out, script);
  writeAtomic(audit, JSON.stringify(snapshot, null, 2) + "\n");

  const live = Object.keys(snapshot.fields).filter((k) => k !== "market.asOf" && snapshot.fields[k].status === "live").length;
  const stale = Object.keys(snapshot.fields).filter((k) => snapshot.fields[k].status === "stale").length;
  console.log("wrote " + path.relative(ROOT, out));
  console.log("fields: " + Object.keys(snapshot.fields).length + " (" + live + " live, " + stale + " stale)");
  console.log("errors: " + snapshot.errors.length + ", warnings: " + snapshot.warnings.length);
  if (snapshot.errors.length) {
    snapshot.errors.forEach((e) => console.log("  ! " + e.source + ": " + e.message));
  }
  if (snapshot.warnings.length) {
    snapshot.warnings.forEach((w) => console.log("  ? " + (w.code || "warning") + ": " + w.message));
  }
  return live > 0 ? 0 : 2;
}

main().then((code) => {
  process.exitCode = code;
}).catch((err) => {
  console.error(err.stack || err.message);
  process.exitCode = 1;
});
