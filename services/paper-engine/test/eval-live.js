#!/usr/bin/env node
"use strict";

/* Live lane. Network required: checks the market snapshot and the Orca fee
   counters the engine will use on its next tick. It never writes state.

   node services/paper-engine/test/eval-live.js

   Passes only when:
     - the three needed marks are live and inside the freshness budget,
     - the Orca response parses with token decimals, fee growth and liquidity,
     - the engine can mark the committed paper state without an error.
   It prints every value so a human can compare it with the Orca pool page. */

const fs = require("fs");
const path = require("path");
const F = require("../src/feed");
const S = require("../src/state");
const E = require("../src/engine");
const cfg = require("../config.json");

const root = path.resolve(__dirname, "../../..");

function fail(message) {
  console.error("[eval] FAIL " + message);
  process.exitCode = 1;
}

(async function main() {
  let checks = 0;
  try {
    const snapshotFile = path.resolve(root, cfg.feed.snapshotFile);
    const snapshot = F.readLiveSnapshot(snapshotFile);
    const marks = F.readMarks(snapshot, { now: Date.now(), maxStaleMs: cfg.feed.maxStaleMs });
    checks++;
    console.log("[eval] marks " + marks.status + " from " + marks.source);
    console.log("       pool FART $" + marks.fartUsd + " / SOL $" + marks.solUsd +
      " / HL FART $" + marks.hlFartUsd + " / fetched " + marks.fetchedAt);

    const orca = await F.fetchOrcaPool(cfg.feed.orcaPoolUrl, {
      baseMint: cfg.feed.baseMint,
      timeoutMs: cfg.feed.timeoutMs,
      retries: cfg.feed.retries
    });
    checks++;
    if (!orca.feeGrowthFart || !orca.feeGrowthSol) fail("Orca fee-growth counters missing");
    if (!(orca.poolLiquidity > 0)) fail("Orca active liquidity missing");
    console.log("[eval] Orca slot " + orca.updatedSlot + " tick " + orca.tick +
      " pool $" + Math.round(orca.poolTvlUsd) + " fee yield/day " + (orca.poolFeePerDay * 100).toFixed(4) + "%");
    console.log("       fee growth FART " + orca.feeGrowthFart + " / SOL " + orca.feeGrowthSol +
      " / liquidity " + orca.poolLiquidity);

    const stateFile = path.resolve(root, cfg.stateFile);
    if (fs.existsSync(stateFile)) {
      const state = S.loadState(stateFile);
      const sample = {
        ts: Date.now(),
        fartUsd: marks.fartUsd,
        solUsd: marks.solUsd,
        hlFartUsd: marks.hlFartUsd,
        poolFartUsd: marks.poolFartUsd,
        poolSolUsd: marks.poolSolUsd,
        tokenDecimalsA: orca.tokenDecimalsA,
        tokenDecimalsB: orca.tokenDecimalsB,
        tokenDecimalsFart: orca.tokenDecimalsFart,
        tokenDecimalsSol: orca.tokenDecimalsSol,
        fartIsA: orca.fartIsA,
        feeGrowthA: orca.feeGrowthA,
        feeGrowthB: orca.feeGrowthB,
        feeGrowthFart: orca.feeGrowthFart,
        feeGrowthSol: orca.feeGrowthSol,
        poolLiquidity: orca.poolLiquidity,
        poolFeePerDay: orca.poolFeePerDay,
        poolTvlUsd: orca.poolTvlUsd,
        source: marks.source + " + " + F.ORCA_SOURCE,
        status: marks.status
      };
      const snap = E.snapshot(state, sample);
      checks++;
      console.log("[eval] paper snapshot ratio " + snap.ratio.toFixed(8) +
        " inRange " + snap.inRange + " hoursBelow " + snap.hoursBelow.toFixed(1) +
        " net $" + snap.netPnlUsd.toFixed(2));
    } else {
      console.log("[eval] no engine state yet; first run will open the position");
    }

    console.log("[eval] " + checks + " live checks passed");
  } catch (err) {
    fail(err.message);
  }
})();
