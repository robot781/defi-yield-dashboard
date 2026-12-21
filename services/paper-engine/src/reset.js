"use strict";

/* Book restarts and the top-up backfill.

   A book restarts when config.json gives its coin a higher `run` number than
   the saved state carries (states written before runs existed count as run 1).
   The next tick then drops the old run and opens a fresh book at the
   configured capital and current marks, with a new event log. Nothing of the
   old run is kept in data/ or shown on the dashboard: the fresh book looks like
   any book opened that day. The old state and events stay in git history.

   The new state carries only the run number, so the reset fires exactly once.
   The reset is driven by config, not by deleting data files, so the branch
   that asks for it never touches the live state files the 10-minute tick
   rewrites: merging it cannot conflict with tick commits.

   Everything here is deterministic. No network, no wallet. */

const E = require("./engine");

function round2(n) {
  return Math.round(n * 100) / 100;
}

function stateRun(state) {
  return state && Number.isInteger(state.run) && state.run > 0 ? state.run : 1;
}

function coinRun(coin) {
  return coin && Number.isInteger(coin.run) && coin.run > 0 ? coin.run : 1;
}

function needsReset(state, coin) {
  return !!state && coinRun(coin) > stateRun(state);
}

function day(isoString) {
  return String(isoString || "").slice(0, 10);
}

/* Final numbers of a run, marked at its last stored tick. Used only for the
   tick log line when a run is dropped; never written to data/. */
function runSummary(state) {
  const mark = state.lastTick;
  const snap = E.snapshot(state, mark);
  const capital = state.params.capitalUsd;
  const injected = state.accruals.injectedUsd || 0;
  const moneyIn = capital + injected;
  const topups = Array.isArray(state.topups) ? state.topups : [];
  return {
    run: stateRun(state),
    openedAt: state.openedAt,
    closedAt: mark.at,
    capitalUsd: round2(capital),
    addedMarginUsd: round2(injected),
    reserveToMarginUsd: round2(state.accruals.reserveToMarginUsd || 0),
    topupCount: topups.length,
    freshTopupCount: topups.filter((t) => t.injectedUsd > 0).length,
    moneyInUsd: round2(moneyIn),
    equityUsd: round2(snap.equityUsd),
    netPnlUsd: round2(snap.netPnlUsd),
    netPctOfMoneyIn: moneyIn > 0 ? snap.netPnlUsd / moneyIn : 0,
    feesEarnedUsd: round2(state.accruals.feesEarnedUsd || 0),
    fundingReceivedUsd: round2(state.accruals.fundingReceivedUsd || 0),
    recentres: state.recentres.length
  };
}

/* States written before top-ups were kept on the state: rebuild state.topups,
   the reserve-to-margin total and each day's money-in figure from the event
   log, so the dashboard can show history that predates this change. */
function backfillTopups(state, eventsText) {
  if (!state || Array.isArray(state.topups)) return false;
  const topups = [];
  String(eventsText || "").split(/\r?\n/).forEach((line) => {
    if (!line.trim()) return;
    let ev;
    try { ev = JSON.parse(line); } catch (err) { return; }
    if (!ev || ev.type !== "topup") return;
    topups.push({
      at: ev.at,
      amountUsd: Number(ev.amountUsd) || 0,
      fromReserveUsd: Number(ev.fromReserveUsd) || 0,
      injectedUsd: Number(ev.injectedUsd) || 0,
      worstPriceUsd: ev.fartHighUsd === undefined ? null : ev.fartHighUsd,
      reason: ev.reason || E.TOPUP_REASON
    });
  });
  state.topups = topups;
  state.accruals.reserveToMarginUsd = topups.reduce((s, t) => s + t.fromReserveUsd, 0);
  const capital = state.params.capitalUsd;
  const injectedLogged = topups.reduce((s, t) => s + t.injectedUsd, 0);
  // Injected money the log does not explain (log trimmed or lost) is booked
  // on the first day so every day's money-in still ends at the true total.
  const unexplained = Math.max(0, (state.accruals.injectedUsd || 0) - injectedLogged);
  (state.daily || []).forEach((d) => {
    const upTo = topups.filter((t) => day(t.at) <= d.date).reduce((s, t) => s + t.injectedUsd, 0);
    d.moneyInUsd = capital + upTo + unexplained;
  });
  return true;
}

module.exports = {
  stateRun,
  coinRun,
  needsReset,
  runSummary,
  backfillTopups
};
