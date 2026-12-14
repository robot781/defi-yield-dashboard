"use strict";

/* One-off fixture builder. Kept out of the test path; run by hand only.
   node services/scanner/test/make-fixtures.js */

const fs = require("fs");
const path = require("path");

const dir = __dirname;
const fixtures = path.join(dir, "fixtures");
fs.mkdirSync(fixtures, { recursive: true });

function write(name, value) {
  fs.writeFileSync(path.join(fixtures, name), JSON.stringify(value, null, 2) + "\n");
}

const NOW = Date.parse("2026-12-14T00:00:00Z");

function candles(start, end, wave, n) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    const p = i / (n - 1);
    const base = start + (end - start) * p;
    const c = base * (1 + wave * Math.sin(i * 1.7));
    const o = i === 0 ? c : Number(rows[i - 1].c);
    const h = Math.max(o, c) * 1.015;
    const l = Math.min(o, c) * 0.985;
    rows.push({
      t: NOW - (n - 1 - i) * 864e5,
      T: NOW - (n - i) * 864e5 - 1,
      s: "X",
      i: "1d",
      o: o.toFixed(6),
      c: c.toFixed(6),
      h: h.toFixed(6),
      l: l.toFixed(6),
      v: "1000000",
      n: 100
    });
  }
  return rows;
}

const FART_MINT = "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump";
const DYING_MINT = "DyingMint111111111111111111111111111111111";
const WASH_MINT = "WashMint1111111111111111111111111111111111";
const MISMATCH_MINT = "MismatchMint1111111111111111111111111111111";
const BTC_MINT = "RealMint1111111111111111111111111111111111";
const WSOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

write("hyperliquid-meta.json", [
  {
    universe: [
      { name: "FARTCOIN", szDecimals: 1, maxLeverage: 10 },
      { name: "DYING", szDecimals: 2, maxLeverage: 5 },
      { name: "WASH", szDecimals: 0, maxLeverage: 3 },
      { name: "NOPOOL", szDecimals: 0, maxLeverage: 3 },
      { name: "MISMATCH", szDecimals: 0, maxLeverage: 3 },
      { name: "BTC", szDecimals: 0, maxLeverage: 3 },
      { name: "DELISTED", szDecimals: 0, maxLeverage: 3, isDelisted: true }
    ]
  },
  [
    { funding: "0.0000125", openInterest: "100000000", prevDayPx: "0.061", dayNtlVlm: "2500000", markPx: "0.06", oraclePx: "0.06" },
    { funding: "-0.00005", openInterest: "2000000", prevDayPx: "0.52", dayNtlVlm: "400000", markPx: "0.5", oraclePx: "0.5" },
    { funding: "0", openInterest: "500000", prevDayPx: "1", dayNtlVlm: "300000", markPx: "1", oraclePx: "1" },
    { funding: "0", openInterest: "100000", prevDayPx: "1", dayNtlVlm: "200000", markPx: "1", oraclePx: "1" },
    { funding: "0", openInterest: "100000", prevDayPx: "10", dayNtlVlm: "100000", markPx: "10", oraclePx: "10" },
    { funding: "0", openInterest: "100000", prevDayPx: "10", dayNtlVlm: "250000", markPx: "10", oraclePx: "10" },
    { funding: "0", openInterest: "0", prevDayPx: "2", dayNtlVlm: "0", markPx: "2", oraclePx: "2" }
  ]
]);

write("hyperliquid-candles-fartcoin.json", candles(0.10, 0.06, 0.04, 90));
write("hyperliquid-candles-dying.json", candles(1.0, 0.5, 0.05, 90));
write("hyperliquid-candles-wash.json", candles(20, 1, 0.05, 90));

function pair(dexId, labels, baseSymbol, baseMint, quoteSymbol, quoteMint, address, priceUsd, priceNative, liq, vol) {
  return {
    chainId: "solana",
    dexId,
    url: "https://dexscreener.com/solana/" + address.toLowerCase(),
    pairAddress: address,
    labels,
    baseToken: { address: baseMint, symbol: baseSymbol, name: baseSymbol },
    quoteToken: { address: quoteMint, symbol: quoteSymbol, name: quoteSymbol },
    priceNative,
    priceUsd,
    liquidity: { usd: liq },
    volume: { h24: vol },
    priceChange: { h24: 0.5 }
  };
}

write("dexscreener-fartcoin.json", {
  schemaVersion: "1.0.0",
  pairs: [
    pair("orca", ["wp"], "Fartcoin ", FART_MINT, "SOL", WSOL, "OrcaFartSol111111111111111111111111111111", "0.06", "0.001", 420000, 60000),
    pair("raydium", ["CLMM"], "Fartcoin ", FART_MINT, "SOL", WSOL, "RayFartClmm111111111111111111111111111111", "0.06", "0.001", 150000, 30000),
    pair("raydium", undefined, "Fartcoin ", FART_MINT, "SOL", WSOL, "RayFartStd1111111111111111111111111111111", "0.06", "0.001", 3000000, 200000),
    // DexScreener says 120k / 15k, above the pre-filter floor; the Meteora API
    // says 90k / 5k, so this pool exercises the final floor after enrichment.
    pair("meteora", ["DLMM"], "Fartcoin ", FART_MINT, "SOL", WSOL, "MetFartSol111111111111111111111111111111", "0.06", "0.001", 120000, 15000),
    pair("orca", ["wp"], "FARTCOIN", "ScamFart11111111111111111111111111111111", "SOL", WSOL, "ScamFartPool11111111111111111111111111111", "0.06", "0.001", 900000, 100000)
  ]
});

// The alias search returns the same pairs; the collector deduplicates.
write("dexscreener-fart-alias.json", {
  schemaVersion: "1.0.0",
  pairs: [
    pair("orca", ["wp"], "Fartcoin ", FART_MINT, "SOL", WSOL, "OrcaFartSol111111111111111111111111111111", "0.06", "0.001", 420000, 60000)
  ]
});

write("dexscreener-dying.json", {
  schemaVersion: "1.0.0",
  pairs: [
    pair("orca", ["wp"], "DYING", DYING_MINT, "SOL", WSOL, "OrcaDyingSol111111111111111111111111111111", "0.5", "0.008333", 200000, 80000)
  ]
});

write("dexscreener-wash.json", {
  schemaVersion: "1.0.0",
  pairs: [
    pair("orca", ["wp"], "WASH", WASH_MINT, "SOL", WSOL, "OrcaWashSol111111111111111111111111111111", "1.0", "0.016667", 100000, 6000000)
  ]
});

write("dexscreener-mismatch.json", {
  schemaVersion: "1.0.0",
  pairs: [
    pair("orca", ["wp"], "MISMATCH", MISMATCH_MINT, "SOL", WSOL, "OrcaMismatchSol11111111111111111111111111", "0.001", "0.0000167", 500000, 100000)
  ]
});

write("dexscreener-btc.json", {
  schemaVersion: "1.0.0",
  pairs: [
    pair("orca", ["wp"], "BTC", BTC_MINT, "SOL", WSOL, "OrcaRealSol111111111111111111111111111111", "10", "0.166667", 300000, 50000)
  ]
});

write("dexscreener-nopool.json", { schemaVersion: "1.0.0", pairs: [] });

// CoinGecko: a config knownId (FARTCOIN) skips the search, so only the coin
// fixture is needed for it. DYING and WASH exercise the exact-ticker search.
write("coingecko-search-dying.json", {
  coins: [
    { id: "dying-other", name: "Dying (copy)", symbol: "DYING", market_cap_rank: 9999 },
    { id: "dying-token", name: "Dying Token", symbol: "DYING", market_cap_rank: 400 }
  ]
});

write("coingecko-search-wash.json", {
  coins: [
    { id: "wash-token", name: "Wash Token", symbol: "WASH", market_cap_rank: 500 }
  ]
});

function coinFixture(id, symbol, categories, athUsd, athDate, currentPriceUsd, solanaMint) {
  return {
    id,
    symbol,
    name: symbol,
    categories,
    platforms: { solana: solanaMint },
    market_data: {
      current_price: { usd: currentPriceUsd },
      ath: { usd: athUsd },
      ath_date: { usd: athDate }
    }
  };
}

write("coingecko-coin-fartcoin.json", coinFixture(
  "fartcoin", "FARTCOIN", ["Solana Ecosystem", "Meme", "Solana Meme"],
  2.5, "2025-01-19T12:41:07.000Z", 0.06, FART_MINT
));

write("coingecko-coin-dying-token.json", coinFixture(
  "dying-token", "DYING", ["Meme", "Solana Meme"],
  12, "2024-06-01T00:00:00.000Z", 0.5, DYING_MINT
));

write("coingecko-coin-wash-token.json", coinFixture(
  "wash-token", "WASH", ["Meme"],
  20, "2024-03-01T00:00:00.000Z", 1, WASH_MINT
));

write("orca-fart.json", {
  data: {
    address: "OrcaFartSol111111111111111111111111111111",
    feeRate: 1600,
    tvlUsdc: 420000,
    stats: { "24h": { volume: "60000" } },
    liquidity: "1",
    sqrtPrice: "1",
    tickCurrentIndex: 0,
    tokenMintA: WSOL,
    tokenMintB: FART_MINT,
    tokenA: { decimals: 9 },
    tokenB: { decimals: 6 },
    price: 1000
  }
});

write("orca-dying.json", {
  data: {
    address: "OrcaDyingSol111111111111111111111111111111",
    feeRate: 3000,
    tvlUsdc: 200000,
    stats: { "24h": { volume: "80000" } },
    liquidity: "1",
    sqrtPrice: "1",
    tickCurrentIndex: 0,
    tokenMintA: WSOL,
    tokenMintB: DYING_MINT,
    tokenA: { decimals: 9 },
    tokenB: { decimals: 6 },
    price: 0.5
  }
});

write("orca-wash.json", {
  data: {
    address: "OrcaWashSol111111111111111111111111111111",
    feeRate: 3000,
    tvlUsdc: 100000,
    stats: { "24h": { volume: "6000000" } },
    liquidity: "1",
    sqrtPrice: "1",
    tickCurrentIndex: 0,
    tokenMintA: WSOL,
    tokenMintB: WASH_MINT,
    tokenA: { decimals: 9 },
    tokenB: { decimals: 6 },
    price: 1
  }
});

write("raydium-fart-clmm.json", {
  id: "fixture",
  success: true,
  data: [
    {
      type: "Concentrated",
      id: "RayFartClmm111111111111111111111111111111",
      feeRate: 0.01,
      tvl: 150000,
      day: { volume: 30000 },
      price: 1000
    }
  ]
});

write("meteora-fart.json", {
  address: "MetFartSol111111111111111111111111111111",
  pool_config: { bin_step: 20, base_fee_pct: 0.2 },
  dynamic_fee_pct: 0,
  tvl: 90000,
  volume: { "24h": 5000 },
  current_price: 1000
});

write("manifest.json", {
  hyperliquid: {
    metaAndAssetCtxs: "hyperliquid-meta.json",
    "candleSnapshot:FARTCOIN": "hyperliquid-candles-fartcoin.json",
    "candleSnapshot:DYING": "hyperliquid-candles-dying.json",
    "candleSnapshot:WASH": "hyperliquid-candles-wash.json"
  },
  get: [
    { prefix: "https://api.dexscreener.com/latest/dex/search?q=FARTCOIN", file: "dexscreener-fartcoin.json" },
    { prefix: "https://api.dexscreener.com/latest/dex/search?q=FART", file: "dexscreener-fart-alias.json" },
    { prefix: "https://api.dexscreener.com/latest/dex/search?q=DYING", file: "dexscreener-dying.json" },
    { prefix: "https://api.dexscreener.com/latest/dex/search?q=WASH", file: "dexscreener-wash.json" },
    { prefix: "https://api.dexscreener.com/latest/dex/search?q=MISMATCH", file: "dexscreener-mismatch.json" },
    { prefix: "https://api.dexscreener.com/latest/dex/search?q=BTC", file: "dexscreener-btc.json" },
    { prefix: "https://api.dexscreener.com/latest/dex/search?q=WBTC", file: "dexscreener-btc.json" },
    { prefix: "https://api.dexscreener.com/latest/dex/search?q=NOPOOL", file: "dexscreener-nopool.json" },
    { prefix: "https://api.coingecko.com/api/v3/search?query=DYING", file: "coingecko-search-dying.json" },
    { prefix: "https://api.coingecko.com/api/v3/search?query=WASH", file: "coingecko-search-wash.json" },
    { prefix: "https://api.coingecko.com/api/v3/coins/fartcoin", file: "coingecko-coin-fartcoin.json" },
    { prefix: "https://api.coingecko.com/api/v3/coins/dying-token", file: "coingecko-coin-dying-token.json" },
    { prefix: "https://api.coingecko.com/api/v3/coins/wash-token", file: "coingecko-coin-wash-token.json" },
    { prefix: "https://api.orca.so/v2/solana/pools/OrcaFartSol111111111111111111111111111111", file: "orca-fart.json" },
    { prefix: "https://api.orca.so/v2/solana/pools/OrcaDyingSol111111111111111111111111111111", file: "orca-dying.json" },
    { prefix: "https://api.orca.so/v2/solana/pools/OrcaWashSol111111111111111111111111111111", file: "orca-wash.json" },
    { prefix: "https://api-v3.raydium.io/pools/info/ids?ids=RayFartClmm111111111111111111111111111111", file: "raydium-fart-clmm.json" },
    { prefix: "https://dlmm.datapi.meteora.ag/pools/MetFartSol111111111111111111111111111111", file: "meteora-fart.json" }
  ]
});

console.log("fixtures written to " + fixtures);
