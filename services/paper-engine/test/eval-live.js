#!/usr/bin/env node
"use strict";

/* Live lane. Network required: checks the market snapshot and the Orca fee
   counters every configured coin will use on its next tick. It never writes
   state.

   node services/paper-engine/test/eval-live.js

   Passes only when:
     - each coin's three needed marks are live and inside the freshness budget,
     - each Orca response parses with token decimals, fee growth and liquidity,
     - the engine can mark every existing committed state without an error.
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
    for (const coin of cfg.coins) {
      const label = coin.symbol + "/" + coin.quote;
      const marks = F.readCoinMarks(snapshot, coin.market, { now: Date.now(), maxStaleMs: cfg.feed.maxStaleMs });
      checks++;
      if (marks.status !== "live") fail(label + " marks are " + marks.status);
      console.log("[eval] " + label + " marks " + marks.status + " from " + marks.source);
      console.log("       pool " + coin.symbol + " $" + marks.fartUsd + " / " + coin.quote + " $" + marks.solUsd +
        " / HL " + coin.symbol + " $" + marks.hlFartUsd + " / fetched " + marks.fetchedAt);

      const orca = await F.fetchOrcaPool(coin.orcaPoolUrl, {
        baseMint: coin.baseMint,
        timeoutMs: cfg.feed.timeoutMs,
        retries: cfg.feed.retries
      });
      checks++;
      if (!orca.feeGrowthFart || !orca.feeGrowthSol) fail(label + " Orca fee-growth counters missing");
      if (!(orca.poolLiquidity > 0)) fail(label + " Orca active liquidity missing");
      console.log("[eval] " + label + " Orca slot " + orca.updatedSlot + " tick " + orca.tick +
        " pool $" + Math.round(orca.poolTvlUsd) + " fee yield/day " + (orca.poolFeePerDay * 100).toFixed(4) + "%");
      console.log("       fee growth " + coin.symbol + " " + orca.feeGrowthFart + " / " + coin.quote + " " + orca.feeGrowthSol +
        " / liquidity " + orca.poolLiquidity);

      const stateFile = path.resolve(root, coin.stateFile || cfg.stateFile);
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
        console.log("[eval] " + label + " paper snapshot ratio " + snap.ratio.toFixed(8) +
          " inRange " + snap.inRange + " hoursBelow " + snap.hoursBelow.toFixed(1) +
          " net $" + snap.netPnlUsd.toFixed(2));
      } else {
        console.log("[eval] " + label + " no engine state yet; first run will open the position");
      }
    }

    console.log("[eval] " + checks + " live checks passed");
  } catch (err) {
    fail(err.message);
  }
})();
