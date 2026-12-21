"use strict";

/* The paper strategy engine.

   Rules, copied from Jakub's live setup and POOL/backtest_strategy.py:
     - Orca FART/SOL CLMM, range [p * (1 - below), p * (1 + above)].
     - ratio above the range: wait, earn nothing, do not move the range.
     - ratio below the range for >= recentreHours consecutive hours: re-centre
       at the current ratio and resize the Hyperliquid FART short to the pool.
     - short notional = pool value at open and at every re-centre. Margin is
       pool / leverage; the rest of Hyperliquid cash is cross-margin reserve
       behind the short (default 2/3 pool at 2x effective leverage).
     - fees are not compounded.

   The engine is a state machine. `openPosition` builds the first state,
   `tick` advances it one observation. The same tick function runs the live
   10-minute loop and the hourly replay, so the parity test exercises the code
   the dashboard actually uses.

   Mutates the state object it is given and returns the events it produced.
   Callers persist the state; this module does no I/O. */

const C = require("./clmm");

const SCHEMA = "yd.paper-engine-state/1";
const HOURS_PER_YEAR = 8760;

function isFiniteNumber(v) {
  return typeof v === "number" && Number.isFinite(v);
}

function requireFinite(obj, key, label) {
  if (!isFiniteNumber(obj[key]) || obj[key] <= 0) {
    throw new Error("paper engine: " + (label || key) + " must be a positive finite number");
  }
  return obj[key];
}

function iso(ts) {
  return new Date(ts).toISOString();
}

/* An interval longer than max(2 ticks, 60 minutes) is an outage (machine
   asleep, missed schedule). GitHub Actions cron fires every 10 minutes but is
   routinely late by 5-20 minutes, so a strict 2-tick threshold would mark
   normal scheduled ticks as gaps and cap below-range time at one tick. */
const MIN_GAP_MS = 60 * 60 * 1000;

function gapThresholdMs(tickMs) {
  return Math.max(tickMs * 2, MIN_GAP_MS);
}

function day(ts) {
  return iso(ts).slice(0, 10);
}

/* Shared rules live in config.params (no capital); each coin supplies its
   own capitalUsd and gets poolUsd = capitalUsd * poolShare, keeping the
   original 10,000 / 15,000 = 2/3 pool-to-capital ratio. Maintenance margin
   is per coin: Hyperliquid's rule is 0.5 / maxLeverage (10x -> 0.05,
   3x -> 1/6). maxLeverage comes from the market-data snapshot when present,
   falling back to the per-coin constant in config.json (checked 2026-12-15
   against POST https://api.hyperliquid.xyz/info {"type":"meta"}). */
function coinParams(shared, coin, maxLeverage) {
  if (!coin || !isFiniteNumber(coin.capitalUsd) || coin.capitalUsd <= 0) {
    throw new Error("paper engine: coin.capitalUsd must be a positive finite number");
  }
  const share = shared && shared.poolShare !== undefined ? shared.poolShare : 2 / 3;
  const params = Object.assign({}, shared, {
    capitalUsd: coin.capitalUsd,
    poolUsd: coin.capitalUsd * share
  });
  delete params.poolShare;
  const maxLev = maxLeverage !== undefined && maxLeverage !== null && maxLeverage > 0
    ? maxLeverage
    : coin.maxLeverage;
  if (maxLev !== undefined && maxLev !== null) {
    if (!isFiniteNumber(maxLev) || maxLev <= 0) {
      throw new Error("paper engine: coin.maxLeverage must be a positive finite number");
    }
    params.maxLeverage = maxLev;
    params.mm = 0.5 / maxLev;
  }
  return validateParams(params);
}

function validateParams(params) {
  if (!params || typeof params !== "object") throw new Error("paper engine: params required");
  requireFinite(params, "capitalUsd");
  requireFinite(params, "poolUsd");
  requireFinite(params, "leverage");
  if (!(params.capitalUsd >= params.poolUsd + params.poolUsd / params.leverage)) {
    throw new Error("paper engine: capital must cover the pool and the short margin");
  }
  requireFinite(params, "mm");
  requireFinite(params, "below");
  requireFinite(params, "above");
  requireFinite(params, "recentreHours");
  requireFinite(params, "swapCost");
  requireFinite(params, "taker");
  requireFinite(params, "tickMinutes");
  if (params.compound) throw new Error("paper engine: compound=true is not implemented; Jakub's setup is compound=false");
  return params;
}

function validateSample(sample) {
  if (!sample || typeof sample !== "object") throw new Error("paper engine: sample required");
  if (!isFiniteNumber(sample.ts) || sample.ts <= 0) throw new Error("paper engine: sample.ts must be epoch ms");
  requireFinite(sample, "fartUsd", "sample.fartUsd");
  requireFinite(sample, "solUsd", "sample.solUsd");
  if (sample.hlFartUsd !== undefined && sample.hlFartUsd !== null && !(sample.hlFartUsd > 0)) {
    throw new Error("paper engine: sample.hlFartUsd must be positive");
  }
  return sample;
}

function reserveUsd(params) {
  return params.capitalUsd - params.poolUsd - params.poolUsd / params.leverage;
}

function shortMark(sample) {
  return sample.hlFartUsd === undefined || sample.hlFartUsd === null ? sample.fartUsd : sample.hlFartUsd;
}

function rawLiquidity(L, sample) {
  const a = sample.tokenDecimalsA;
  const b = sample.tokenDecimalsB;
  if (!Number.isInteger(a) || !Number.isInteger(b)) return null;
  return C.rawLiquidityFromModel(L, a, b);
}

function positionFromRatio(params, poolUsd, ratio, solUsd, sample, atIso) {
  const op = C.openPosition(poolUsd / solUsd, ratio, params.below, params.above);
  const comp = C.composition(op.L, ratio, op.rangeLow, op.rangeHigh, solUsd);
  return {
    openedAt: atIso,
    entryRatio: ratio,
    entryFartUsd: sample.fartUsd,
    entrySolUsd: solUsd,
    rangeLow: op.rangeLow,
    rangeHigh: op.rangeHigh,
    L: op.L,
    Lraw: rawLiquidity(op.L, sample),
    poolUsd,
    qtyFart: poolUsd / sample.fartUsd,
    shortEntryFartUsd: shortMark(sample),
    marginUsd: poolUsd / params.leverage,
    injectedUsd: 0,
    entryFartQty: comp.fart,
    entrySolQty: comp.sol
  };
}

function openPositionState(params, sample, opts) {
  validateParams(params);
  validateSample(sample);
  opts = opts || {};
  const atIso = iso(sample.ts);
  const ratio = sample.fartUsd / sample.solUsd;
  const position = positionFromRatio(params, params.poolUsd, ratio, sample.solUsd, sample, atIso);
  const state = {
    schema: SCHEMA,
    strategyId: opts.strategyId || "fart-sol-hedged-lp",
    createdAt: atIso,
    updatedAt: atIso,
    openedAt: atIso,
    params: JSON.parse(JSON.stringify(params)),
    reserveUsd: reserveUsd(params),
    position,
    accruals: {
      feesEarnedUsd: 0,
      fundingReceivedUsd: 0,
      recentreCostUsd: 0,
      realisedPnlUsd: 0,
      realisedPoolPnlUsd: 0,
      realisedHedgePnlUsd: 0,
      realisedIlUsd: 0,
      injectedUsd: 0,
      reserveToMarginUsd: 0
    },
    below: { hours: 0, side: null, since: null },
    recentres: [],
    topups: [],
    run: opts.run || 1,
    lastTick: markOf(sample, ratio, true, position.Lraw, null),
    daily: [{ date: day(sample.ts), equityUsd: params.capitalUsd, moneyInUsd: params.capitalUsd }],
    stats: { ticks: 0, inRangeTicks: 0, aboveTicks: 0, belowTicks: 0 },
    status: { lastError: null, gaps: 0, tickCount: 0 }
  };
  return { state, events: [{ at: atIso, type: "open", ratio, poolUsd: params.poolUsd, shortNotionalUsd: position.qtyFart * position.shortEntryFartUsd }] };
}

function markOf(sample, ratio, inRange, Lraw, feeSource) {
  return {
    ts: sample.ts,
    at: iso(sample.ts),
    ratio,
    fartUsd: sample.fartUsd,
    solUsd: sample.solUsd,
    hlFartUsd: shortMark(sample),
    poolFartUsd: sample.poolFartUsd === undefined ? sample.fartUsd : sample.poolFartUsd,
    poolSolUsd: sample.poolSolUsd === undefined ? sample.solUsd : sample.poolSolUsd,
    inRange,
    Lraw,
    feeGrowthA: sample.feeGrowthA === undefined ? null : sample.feeGrowthA,
    feeGrowthB: sample.feeGrowthB === undefined ? null : sample.feeGrowthB,
    feeGrowthFart: sample.feeGrowthFart === undefined ? null : sample.feeGrowthFart,
    feeGrowthSol: sample.feeGrowthSol === undefined ? null : sample.feeGrowthSol,
    poolLiquidity: sample.poolLiquidity === undefined ? null : sample.poolLiquidity,
    poolFeePerDay: sample.poolFeePerDay === undefined ? null : sample.poolFeePerDay,
    poolTvlUsd: sample.poolTvlUsd === undefined ? null : sample.poolTvlUsd,
    status: sample.status || null,
    feeSource: feeSource || null
  };
}

function poolValueAt(state, ratio, solUsd) {
  const p = state.position;
  return C.valueUsd(ratio, p.rangeLow, p.rangeHigh, p.L, solUsd);
}

function currentIl(state, sample) {
  const p = state.position;
  const hodl = p.entryFartQty * sample.fartUsd + p.entrySolQty * sample.solUsd;
  const pool = poolValueAt(state, sample.fartUsd / sample.solUsd, sample.solUsd);
  return pool - hodl;
}

function equityOf(state, sample) {
  const p = state.position;
  const ratio = sample.fartUsd / sample.solUsd;
  const pool = poolValueAt(state, ratio, sample.solUsd);
  const shortPnl = p.qtyFart * (p.shortEntryFartUsd - shortMark(sample));
  return {
    poolUsd: pool,
    shortPnlUsd: shortPnl,
    equityUsd: pool + state.accruals.feesEarnedUsd + p.marginUsd + shortPnl + state.reserveUsd,
    netPnlUsd: pool + state.accruals.feesEarnedUsd + p.marginUsd + shortPnl + state.reserveUsd - state.params.capitalUsd - state.accruals.injectedUsd
  };
}

function accrueFees(state, sample, prev, opts, elapsedHours, inRange) {
  const p = state.position;
  if (!inRange) return { feeUsd: 0, source: "out-of-range" };
  if (opts.mode === "backtest") {
    // The Python backtest credits the whole hour whenever the hourly close is
    // inside the range, including the hour the ratio re-enters. Mirror that.
    const feeApr = opts.feeApr === undefined ? 0 : opts.feeApr;
    const pool = poolValueAt(state, sample.fartUsd / sample.solUsd, sample.solUsd);
    return { feeUsd: pool * feeApr / HOURS_PER_YEAR * elapsedHours, source: "backtest-fee-apr" };
  }
  // Live fee growth can only be trusted when both endpoints are in range, so
  // an interval that crossed the edge is not credited.
  if (!prev || !prev.inRange) return { feeUsd: 0, source: "out-of-range" };
  const tickMinutes = opts.tickMinutes || state.params.tickMinutes;
  if (elapsedHours * 3600000 > gapThresholdMs(tickMinutes * 60000)) return { feeUsd: 0, source: "gap" };
  const Lraw = (prev && prev.Lraw) || p.Lraw || rawLiquidity(p.L, sample);
  if (Lraw && prev.feeGrowthFart && prev.feeGrowthSol && sample.feeGrowthFart && sample.feeGrowthSol &&
      Number.isInteger(sample.tokenDecimalsA) && Number.isInteger(sample.tokenDecimalsB)) {
    const prevFart = prev.feeGrowthFart;
    const prevSol = prev.feeGrowthSol;
    const nowFart = sample.feeGrowthFart;
    const nowSol = sample.feeGrowthSol;
    const decFart = sample.tokenDecimalsFart;
    const decSol = sample.tokenDecimalsSol;
    const fartIsA = sample.fartIsA;
    // clmm.feesFromFeeGrowth takes the A then B counters. Map FART/SOL onto
    // the pool's A/B orientation here, once, including the price of each token.
    const growthA = fartIsA ? nowFart : nowSol;
    const growthB = fartIsA ? nowSol : nowFart;
    const prevA = fartIsA ? prevFart : prevSol;
    const prevB = fartIsA ? prevSol : prevFart;
    const decA = fartIsA ? decFart : decSol;
    const decB = fartIsA ? decSol : decFart;
    const priceAUsd = fartIsA ? sample.fartUsd : sample.solUsd;
    const priceBUsd = fartIsA ? sample.solUsd : sample.fartUsd;
    try {
      const f = C.feesFromFeeGrowth(Lraw, growthA, growthB, decA, decB, prevA, prevB, priceAUsd, priceBUsd);
      return { feeUsd: f.totalUsd, source: "orca-fee-growth" };
    } catch (err) {
      return { feeUsd: 0, source: "fee-growth-error", error: err.message };
    }
  }
  if (Lraw && sample.poolLiquidity && sample.poolFeePerDay !== null && sample.poolTvlUsd !== null) {
    const fee = C.feesFromPoolYield(Lraw, sample.poolLiquidity, sample.poolFeePerDay, sample.poolTvlUsd, elapsedHours);
    return { feeUsd: fee, source: "pool-yield-share" };
  }
  return { feeUsd: 0, source: "no-fee-source" };
}

/* Cross margin like Hyperliquid: the reserveUsd cash sits behind the short
   and counts toward equity for liquidation/top-ups. A top-up draws that cash
   first and only injects outside money once it is used up. Replay sets
   reserveAsMargin=false to keep parity with POOL/backtest_strategy.py, which
   modelled an isolated margin bucket plus a separate idle reserve. */
function reserveCountsAsMargin(state) {
  return !state.params || state.params.reserveAsMargin !== false;
}

const TOPUP_REASON = "Short equity below maintenance at the worst price in the interval.";
// The list on the state is for display; totals live in accruals and the full
// history stays in the event log, so capping the list loses no money.
const MAX_TOPUPS = 500;

function topUpIfNeeded(state, sample, events, atIso) {
  const p = state.position;
  const high = sample.fartHigh === undefined || sample.fartHigh === null ? shortMark(sample) : sample.fartHigh;
  const worstPnl = -p.qtyFart * (high - p.shortEntryFartUsd);
  const cashReserve = reserveCountsAsMargin(state) ? Math.max(0, state.reserveUsd || 0) : 0;
  const worstEquity = p.marginUsd + cashReserve + worstPnl;
  const need = state.params.mm * p.qtyFart * high;
  if (worstEquity < need) {
    const add = need - worstEquity;
    const fromReserve = Math.min(cashReserve, add);
    const injected = add - fromReserve;
    if (fromReserve > 0) {
      state.reserveUsd -= fromReserve;
      p.marginUsd += fromReserve;
      state.accruals.reserveToMarginUsd = (state.accruals.reserveToMarginUsd || 0) + fromReserve;
    }
    if (injected > 0) {
      p.marginUsd += injected;
      p.injectedUsd += injected;
      state.accruals.injectedUsd += injected;
    }
    // Every top-up is kept on the state, not only in the event log, so the
    // dashboard can list it: reserve moves are the book's own cash, injected
    // is fresh money added from outside ("added margin" in the UI).
    if (!Array.isArray(state.topups)) state.topups = [];
    state.topups.push({
      at: atIso,
      amountUsd: add,
      fromReserveUsd: fromReserve,
      injectedUsd: injected,
      worstPriceUsd: high,
      reason: TOPUP_REASON
    });
    if (state.topups.length > MAX_TOPUPS) state.topups = state.topups.slice(-MAX_TOPUPS);
    events.push({
      at: atIso,
      type: "topup",
      amountUsd: add,
      fromReserveUsd: fromReserve,
      injectedUsd: injected,
      fartHighUsd: high,
      reason: TOPUP_REASON
    });
    return add;
  }
  return 0;
}

/* A configured capital or pool-size change takes effect at the next
   re-centre, never while a position is open. The open position keeps its
   full size until the rule fires, so FART history and marks survive the
   migration intact. At the re-centre the old book is closed, costs are
   charged, capital above the new budget is withdrawn (equity and capital
   fall by the same amount, so net PnL is unchanged) and the new position
   opens at the target size. */
function resizeAtRecentre(state, sample, atIso, events, target) {
  const p = state.position;
  const oldParams = state.params;
  const ratio = sample.fartUsd / sample.solUsd;
  const solUsd = sample.solUsd;
  const fartUsd = sample.fartUsd;
  const hl = shortMark(sample);
  const poolValue = poolValueAt(state, ratio, solUsd);

  const pre = C.openPosition(poolValue / solUsd, ratio, oldParams.below, oldParams.above);
  const preComp = C.composition(pre.L, ratio, pre.rangeLow, pre.rangeHigh, solUsd);
  const swapCost = preComp.solUsd * oldParams.swapCost;
  const realisedShort = p.qtyFart * (p.shortEntryFartUsd - hl);
  const targetQty = target.poolUsd / fartUsd;
  const cost = swapCost + Math.abs(targetQty - p.qtyFart) * fartUsd * target.taker;

  const realisedPool = poolValue - p.poolUsd;
  const hodl = p.entryFartQty * fartUsd + p.entrySolQty * solUsd;
  const il = poolValue - hodl;

  const eqBefore = equityOf(state, sample).equityUsd;
  const withdraw = Math.max(0, oldParams.capitalUsd - target.capitalUsd);
  const fees = state.accruals.feesEarnedUsd;
  const available = eqBefore - cost - withdraw - fees;

  let targetPool = target.poolUsd;
  let margin = targetPool / target.leverage;
  if (available < targetPool + margin) {
    // Extreme loss case: keep the new capital budget, scale the position to
    // what the remaining equity can actually fund, leave no negative cash.
    targetPool = Math.max(0, available * target.leverage / (target.leverage + 1));
    margin = targetPool / target.leverage;
  }
  const reserveNew = available - targetPool - margin;
  const newQty = targetPool / fartUsd;

  state.accruals.realisedPnlUsd += realisedPool + realisedShort;
  state.accruals.realisedPoolPnlUsd += realisedPool;
  state.accruals.realisedHedgePnlUsd += realisedShort;
  state.accruals.realisedIlUsd += il;
  state.accruals.recentreCostUsd += cost;

  const op = C.openPosition(targetPool / solUsd, ratio, target.below, target.above);
  const comp = C.composition(op.L, ratio, op.rangeLow, op.rangeHigh, solUsd);
  const beforeNotional = p.qtyFart * p.shortEntryFartUsd;
  const entry = {
    at: atIso,
    ts: sample.ts,
    date: day(sample.ts),
    ratio,
    reason: "Below range " + target.recentreHours + "h / resize to $" + Math.round(target.capitalUsd) + " capital",
    costUsd: cost,
    swapCostUsd: swapCost,
    poolUsdBefore: poolValue,
    poolUsdAfter: targetPool,
    shortNotionalBefore: beforeNotional,
    shortQtyBefore: p.qtyFart,
    shortNotionalAfter: newQty * hl,
    shortQtyAfter: newQty,
    realisedShortPnlUsd: realisedShort,
    realisedPoolPnlUsd: realisedPool,
    ilUsd: il,
    resized: true,
    capitalUsdBefore: oldParams.capitalUsd,
    capitalUsdAfter: target.capitalUsd,
    withdrawnUsd: withdraw,
    sampleStatus: sample.status || null
  };
  state.recentres.push(entry);
  state.params = JSON.parse(JSON.stringify(target));
  delete state.pendingResize;
  state.reserveUsd = reserveNew;
  state.position = {
    openedAt: atIso,
    entryRatio: ratio,
    entryFartUsd: fartUsd,
    entrySolUsd: solUsd,
    rangeLow: op.rangeLow,
    rangeHigh: op.rangeHigh,
    L: op.L,
    Lraw: rawLiquidity(op.L, sample),
    poolUsd: targetPool,
    qtyFart: newQty,
    shortEntryFartUsd: hl,
    marginUsd: margin,
    injectedUsd: p.injectedUsd,
    entryFartQty: comp.fart,
    entrySolQty: comp.sol
  };
  events.push({
    at: atIso,
    type: "recentre",
    resized: true,
    ratio,
    costUsd: cost,
    swapCostUsd: swapCost,
    poolUsdBefore: poolValue,
    poolUsdAfter: targetPool,
    shortNotionalBefore: beforeNotional,
    shortQtyBefore: p.qtyFart,
    shortNotionalAfter: newQty * hl,
    shortQtyAfter: newQty,
    capitalUsdBefore: oldParams.capitalUsd,
    capitalUsdAfter: target.capitalUsd,
    withdrawnUsd: withdraw,
    reason: entry.reason,
    sampleStatus: sample.status || null
  });
}

function recentre(state, sample, atIso, events) {
  if (state.pendingResize && state.pendingResize.params) {
    resizeAtRecentre(state, sample, atIso, events, state.pendingResize.params);
    return;
  }
  const p = state.position;
  const params = state.params;
  const ratio = sample.fartUsd / sample.solUsd;
  const solUsd = sample.solUsd;
  const fartUsd = sample.fartUsd;
  const hl = shortMark(sample);
  const poolValue = poolValueAt(state, ratio, solUsd);

  // Backtest's exact cost sequence: reopen at the pre-cost pool value, the SOL
  // leg of that position pays the swap fee, then the short resize pays taker.
  const pre = C.openPosition(poolValue / solUsd, ratio, params.below, params.above);
  const preComp = C.composition(pre.L, ratio, pre.rangeLow, pre.rangeHigh, solUsd);
  const swapCost = preComp.solUsd * params.swapCost;
  const realisedShort = p.qtyFart * (p.shortEntryFartUsd - hl);
  const newQty = (poolValue - swapCost) / fartUsd;
  const cost = swapCost + Math.abs(newQty - p.qtyFart) * fartUsd * params.taker;
  const basis = poolValue - cost;

  // Realised pieces are folded into the paper state's accruals so the
  // dashboard reproduces the engine equity without re-deriving history.
  const realisedPool = poolValue - p.poolUsd;
  const hodl = p.entryFartQty * fartUsd + p.entrySolQty * solUsd;
  const il = poolValue - hodl;
  state.accruals.realisedPnlUsd += realisedPool + realisedShort;
  state.accruals.realisedPoolPnlUsd += realisedPool;
  state.accruals.realisedHedgePnlUsd += realisedShort;
  state.accruals.realisedIlUsd += il;
  state.accruals.recentreCostUsd += cost;
  p.marginUsd += realisedShort;

  const op = C.openPosition(basis / solUsd, ratio, params.below, params.above);
  const comp = C.composition(op.L, ratio, op.rangeLow, op.rangeHigh, solUsd);
  const beforeNotional = p.qtyFart * p.shortEntryFartUsd;
  state.recentres.push({
    at: atIso,
    ts: sample.ts,
    date: day(sample.ts),
    ratio,
    reason: "Below range " + params.recentreHours + "h",
    costUsd: cost,
    swapCostUsd: swapCost,
    poolUsdBefore: poolValue,
    poolUsdAfter: basis,
    shortNotionalBefore: beforeNotional,
    shortQtyBefore: p.qtyFart,
    shortNotionalAfter: newQty * hl,
    shortQtyAfter: newQty,
    realisedShortPnlUsd: realisedShort,
    ilUsd: il,
    sampleStatus: sample.status || null
  });
  state.position = {
    openedAt: atIso,
    entryRatio: ratio,
    entryFartUsd: fartUsd,
    entrySolUsd: solUsd,
    rangeLow: op.rangeLow,
    rangeHigh: op.rangeHigh,
    L: op.L,
    Lraw: rawLiquidity(op.L, sample),
    poolUsd: basis,
    qtyFart: newQty,
    shortEntryFartUsd: hl,
    marginUsd: p.marginUsd,
    injectedUsd: p.injectedUsd,
    entryFartQty: comp.fart,
    entrySolQty: comp.sol
  };
  events.push({
    at: atIso,
    type: "recentre",
    ratio,
    costUsd: cost,
    swapCostUsd: swapCost,
    poolUsdBefore: poolValue,
    poolUsdAfter: basis,
    shortNotionalBefore: beforeNotional,
    shortQtyBefore: p.qtyFart,
    shortNotionalAfter: newQty * hl,
    shortQtyAfter: newQty,
    reason: "Below range " + params.recentreHours + "h",
    sampleStatus: sample.status || null
  });
}

function tick(state, sample, opts) {
  validateSample(sample);
  opts = opts || {};
  const params = state.params;
  const atIso = iso(sample.ts);
  const events = [];
  const tickMinutes = opts.tickMinutes === undefined ? params.tickMinutes : opts.tickMinutes;
  const tickMs = tickMinutes * 60000;
  const prev = state.lastTick;
  const elapsedMs = prev ? sample.ts - prev.ts : 0;
  const minMs = opts.force ? 0 : tickMs * 0.25;

  if (prev && elapsedMs <= 0) {
    return { state, events, skipped: true, reason: "timestamp did not advance" };
  }
  if (prev && elapsedMs < minMs) {
    return { state, events, skipped: true, reason: "too soon since the last tick" };
  }

  const elapsedHours = prev ? elapsedMs / 3600000 : 0;
  const gap = !!prev && elapsedMs > gapThresholdMs(tickMs);
  const ratio = sample.fartUsd / sample.solUsd;
  const inRange = ratio > state.position.rangeLow && ratio < state.position.rangeHigh;

  // If Orca was unavailable when the position opened or re-centred, Lraw is
  // null. Rebuild it from the position's human L as soon as the pool decimals
  // arrive, so a transient failure cannot freeze fee accrual for the life of
  // the position.
  if (!state.position.Lraw && Number.isInteger(sample.tokenDecimalsA) && Number.isInteger(sample.tokenDecimalsB)) {
    state.position.Lraw = rawLiquidity(state.position.L, sample);
  }

  topUpIfNeeded(state, sample, events, atIso);

  if (prev && gap) {
    state.status.gaps += 1;
    events.push({ at: atIso, type: "gap", elapsedMinutes: elapsedMs / 60000, note: "Fees were not invented across the gap; below-range time is capped at one tick." });
  }

  const fee = accrueFees(state, sample, prev, opts, elapsedHours, inRange);
  if (fee.feeUsd > 0) state.accruals.feesEarnedUsd += fee.feeUsd;
  if (fee.error) state.status.lastError = fee.error;

  let didRecentre = false;
  if (inRange) {
    if (state.below.side !== null) events.push({ at: atIso, type: "in_range", ratio });
    state.below.hours = 0;
    state.below.side = null;
    state.below.since = null;
    state.stats.inRangeTicks += 1;
  } else if (ratio >= state.position.rangeHigh) {
    if (state.below.side !== "high") {
      events.push({ at: atIso, type: "above_start", ratio });
      state.below.since = atIso;
    }
    state.below.hours = 0;
    state.below.side = "high";
    state.stats.aboveTicks += 1;
  } else {
    if (state.below.side !== "low") {
      state.below.hours = 0;
      state.below.since = atIso;
      events.push({ at: atIso, type: "below_start", ratio });
    }
    state.below.side = "low";
    // Below-range time is wall-clock time between observations (sample.ts),
    // not a tick count, so late or irregular scheduled ticks still reach the
    // trigger at recentreHours. A real outage (machine asleep, missed
    // schedule) counts as one tick at most and invents no below-range hours.
    state.below.hours += gap ? Math.min(elapsedHours, tickMinutes / 60) : elapsedHours;
    state.stats.belowTicks += 1;
    // 18 ten-minute ticks sum to 2.9999999999999996. Treat the boundary as
    // reached instead of making the user wait one extra tick.
    if (state.below.hours + 1e-9 >= params.recentreHours) {
      recentre(state, sample, atIso, events);
      didRecentre = true;
      state.below.hours = 0;
      state.below.side = null;
      state.below.since = null;
    }
  }

  state.stats.ticks += 1;
  state.status.tickCount += 1;
  // A re-centre opens the new position at the current ratio, so the next
  // interval is fully in range even though this tick was below the old range.
  state.lastTick = markOf(sample, ratio, didRecentre ? true : inRange, state.position.Lraw, fee.source);

  const eq = equityOf(state, sample);
  const date = day(sample.ts);
  const last = state.daily[state.daily.length - 1];
  const moneyIn = state.params.capitalUsd + state.accruals.injectedUsd;
  if (last && last.date === date) {
    last.equityUsd = eq.equityUsd;
    last.moneyInUsd = moneyIn;
  } else state.daily.push({ date, equityUsd: eq.equityUsd, moneyInUsd: moneyIn });
  if (state.daily.length > 400) state.daily = state.daily.slice(-400);
  state.updatedAt = atIso;
  return { state, events, skipped: false };
}

function metrics(state, sample) {
  const p = state.position;
  const ratio = sample.fartUsd / sample.solUsd;
  const pool = poolValueAt(state, ratio, sample.solUsd);
  const poolEnd = pool + state.accruals.feesEarnedUsd;
  const shortPnl = p.qtyFart * (p.shortEntryFartUsd - shortMark(sample));
  const hlEnd = p.marginUsd + shortPnl;
  const start = state.params.poolUsd + state.params.poolUsd / state.params.leverage;
  const pnl = poolEnd + hlEnd - start - state.accruals.injectedUsd;
  const ticks = state.stats.ticks || 1;
  return {
    pnl,
    injected: state.accruals.injectedUsd,
    fees: state.accruals.feesEarnedUsd,
    costs: state.accruals.recentreCostUsd,
    recentres: state.recentres.length,
    inFrac: state.stats.inRangeTicks / ticks,
    aboveFrac: state.stats.aboveTicks / ticks,
    belowFrac: state.stats.belowTicks / ticks,
    ticks: state.stats.ticks,
    poolEnd,
    hlEnd
  };
}

function snapshot(state, sample) {
  const eq = equityOf(state, sample);
  const il = currentIl(state, sample);
  const p = state.position;
  return {
    ratio: sample.fartUsd / sample.solUsd,
    inRange: sample.fartUsd / sample.solUsd > p.rangeLow && sample.fartUsd / sample.solUsd < p.rangeHigh,
    poolUsd: eq.poolUsd,
    shortPnlUsd: eq.shortPnlUsd,
    equityUsd: eq.equityUsd,
    netPnlUsd: eq.netPnlUsd,
    feesEarnedUsd: state.accruals.feesEarnedUsd,
    fundingReceivedUsd: state.accruals.fundingReceivedUsd,
    recentreCostUsd: state.accruals.recentreCostUsd,
    realisedPnlUsd: state.accruals.realisedPnlUsd,
    injectedUsd: state.accruals.injectedUsd,
    reserveToMarginUsd: state.accruals.reserveToMarginUsd || 0,
    moneyInUsd: state.params.capitalUsd + state.accruals.injectedUsd,
    ilUsd: state.accruals.realisedIlUsd + il,
    currentIlUsd: il,
    hedgePnlUsd: state.accruals.realisedHedgePnlUsd + eq.shortPnlUsd,
    hoursBelow: state.below.hours,
    recentreTriggerHours: p && state.params.recentreHours,
    recentres: state.recentres.length
  };
}

module.exports = {
  SCHEMA,
  TOPUP_REASON,
  openPositionState,
  tick,
  recentre,
  metrics,
  snapshot,
  equityOf,
  currentIl,
  poolValueAt,
  validateParams,
  coinParams
};
