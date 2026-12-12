"use strict";

/* Concentrated-liquidity math for the FART/SOL hedged LP.

   This is a direct port of POOL/backtest_strategy.py's cl_amounts and
   open_position. The ratio p is FART price / SOL price (SOL per FART), the
   same number the Python backtest uses. All money is USD unless the name says
   otherwise.

   The backtest, the live paper engine and js/model.js must agree, so the
   formulas here are kept line-for-line with the Python source and with
   js/model.js. */

const Q64 = 2 ** 64;

function clmmAmounts(p, pa, pb, L) {
  const sp = Math.sqrt(p);
  const sa = Math.sqrt(pa);
  const sb = Math.sqrt(pb);
  if (p <= pa) return { fart: L * (1 / sa - 1 / sb), sol: 0 };
  if (p >= pb) return { fart: 0, sol: L * (sb - sa) };
  return { fart: L * (1 / sp - 1 / sb), sol: L * (sp - sa) };
}

function valueSol(p, pa, pb, L) {
  const a = clmmAmounts(p, pa, pb, L);
  return a.fart * p + a.sol;
}

function valueUsd(p, pa, pb, L, solUsd) {
  return valueSol(p, pa, pb, L) * solUsd;
}

/* Liquidity L for a position worth poolUsd at ratio p inside [pa, pb]. */
function liquidityForUsd(poolUsd, p, solUsd, pa, pb) {
  const unit = valueSol(p, pa, pb, 1);
  if (!(unit > 0)) throw new Error("clmm: position has no value at ratio " + p);
  return (poolUsd / solUsd) / unit;
}

/* The Python open_position returns (pa, pb, L) for a position worth
   value_sol. Keep the same signature shape. */
function openPosition(valueSolAmount, p, below, above) {
  const pa = p * (1 - below);
  const pb = p * (1 + above);
  const L = valueSolAmount / valueSol(p, pa, pb, 1);
  return { rangeLow: pa, rangeHigh: pb, L };
}

function composition(L, p, pa, pb, solUsd) {
  const a = clmmAmounts(p, pa, pb, L);
  const fartUsd = a.fart * p * solUsd;
  const solUsdValue = a.sol * solUsd;
  return {
    fart: a.fart,
    sol: a.sol,
    fartUsd,
    solUsd: solUsdValue,
    totalUsd: fartUsd + solUsdValue
  };
}

/* Whirlpool liquidity is in raw token units. Our model L is in human token
   units, so L_raw = L * sqrt(10^decA * 10^decB). Verified against the
   Whirlpool invariant on both legs (test/feed.test.js). */
function rawLiquidityFromModel(L, decimalsA, decimalsB) {
  const scale = Math.sqrt(Math.pow(10, decimalsA) * Math.pow(10, decimalsB));
  return L * scale;
}

/* Fees from two cumulative Whirlpool fee-growth counters.
   feeGrowthGlobal is Q64.64 raw fees per unit of raw liquidity. The caller
   passes the USD price of tokenA and tokenB, so the result stays correct when
   FART and SOL swap A/B orientation on a different pool. */
function feesFromFeeGrowth(Lraw, growthA, growthB, decimalsA, decimalsB, prevA, prevB, priceAUsd, priceBUsd) {
  const dA = BigInt(growthA) - BigInt(prevA);
  const dB = BigInt(growthB) - BigInt(prevB);
  if (dA < 0n || dB < 0n) throw new Error("clmm: fee-growth counter went backwards");
  const rawA = (Number(dA) * Lraw) / Q64;
  const rawB = (Number(dB) * Lraw) / Q64;
  const feesAUsd = rawA * Math.pow(10, -decimalsA) * priceAUsd;
  const feesBUsd = rawB * Math.pow(10, -decimalsB) * priceBUsd;
  return { feesAUsd, feesBUsd, totalUsd: feesAUsd + feesBUsd };
}

/* Fallback when the fee-growth counters are unavailable but the pool's 24h
   fee yield and active liquidity are. Our share of the pool's fees is our raw
   liquidity over the pool's active raw liquidity. Real pool data, not an
   invented concentrated share. */
function feesFromPoolYield(Lraw, poolLiquidity, poolFeePerDay, poolTvlUsd, hours) {
  if (!(Lraw > 0) || !(poolLiquidity > 0) || !(hours > 0)) return 0;
  const share = Math.min(1, Lraw / poolLiquidity);
  return poolFeePerDay * poolTvlUsd * share * (hours / 24);
}

module.exports = {
  clmmAmounts,
  valueSol,
  valueUsd,
  liquidityForUsd,
  openPosition,
  composition,
  rawLiquidityFromModel,
  feesFromFeeGrowth,
  feesFromPoolYield
};
