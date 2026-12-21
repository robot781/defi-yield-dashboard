window.YDPaperState = {
  "schemaVersion": 1,
  "asOf": "2026-12-21 00:40 UTC",
  "openedAt": "2026-12-14 12:06 UTC",
  "label": "PAPER",
  "priceSource": "LIVE",
  "strategy": {
    "id": "fart-sol-hedged-lp",
    "name": "FARTCOIN/SOL hedged LP",
    "venue": "Orca Whirlpool + Hyperliquid FARTCOIN short",
    "structure": "Semi delta-neutral: full pool value short, re-centred when the FARTCOIN/SOL ratio stays below the range"
  },
  "config": {
    "capitalUsd": 5000,
    "poolUsd": 3132.32,
    "shortNotionalUsd": 3124.84,
    "marginUsd": 1874.14,
    "reserveUsd": 0,
    "entryRatio": 0.000978,
    "entryFartUsd": 0.05443,
    "entrySolUsd": 55.654396728016366,
    "rangeLow": 0.0009584399999999999,
    "rangeHigh": 0.00105624,
    "mm": 0.1,
    "feePerDayBase": 0.01,
    "ilPerDayBase": 0.007454,
    "baseRangeLow": 0.002083872,
    "baseRangeHigh": 0.002296512,
    "baseInRangePct": 0.65,
    "fundingApr": 0.11,
    "slippagePerYearPct": 0.0477,
    "otherUsd": 300,
    "recentreCostUsd": 24.8,
    "avgHoursOutPerEvent": 58,
    "hedgeRebalancePct": 0.1,
    "hedgeRebalancesPerYear": 12,
    "hedgeCostBps": 10,
    "hedgeFixedCostUsd": 2,
    "targetMarginRatio": 0.4,
    "rule": "out",
    "outOfRangePct": 0,
    "confirmHours": 3,
    "priceTriggerPct": 0.05,
    "hoursOut": 0,
    "autoDelever": false,
    "autoDeleveredFromNotional": null,
    "autoDeleveredFromCoverage": null,
    "observedMaxHourMove": 0.225,
    "entryHlFartUsd": 0.0543,
    "liveFunding": true
  },
  "marks": {
    "fartUsd": 0.06595857881757844,
    "solUsd": 59.131602506714415,
    "ratio": 0.0011154539370058308,
    "poolFartUsd": 0.06595857881757844,
    "poolSolUsd": 59.131602506714415,
    "hlFartUsd": 0.06589,
    "hlSolUsd": 59.11,
    "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
    "asOf": "2026-12-21 00:40 UTC",
    "status": "live"
  },
  "accruals": {
    "feesEarnedUsd": 35.8,
    "fundingReceivedUsd": 6.36,
    "recentreCostUsd": 1.98,
    "recentres": 1,
    "realisedPnlUsd": 2.08,
    "injectedUsd": 0,
    "ilUsd": -283.14,
    "currentIlUsd": -266.28,
    "hedgePnlUsd": -465.86
  },
  "funding": {
    "coin": "FARTCOIN",
    "available": true,
    "reason": null,
    "hours": 156,
    "totalUsd": 6.36,
    "appliedThrough": "2026-12-21 00:00 UTC",
    "currentHourlyRate": 0.0000125,
    "predictedHourlyRate": 0.0000125,
    "liveAt": "2026-12-21T00:40:20.158Z",
    "source": "Hyperliquid fundingHistory",
    "markSource": "Hyperliquid candleSnapshot",
    "lastError": null
  },
  "history": [
    {
      "date": "2026-12-14",
      "equityUsd": 4999.32
    },
    {
      "date": "2026-12-15",
      "equityUsd": 4852.85
    },
    {
      "date": "2026-12-16",
      "equityUsd": 4546.35
    },
    {
      "date": "2026-12-17",
      "equityUsd": 4359.62
    },
    {
      "date": "2026-12-18",
      "equityUsd": 4477.1
    },
    {
      "date": "2026-12-19",
      "equityUsd": 4604.24
    },
    {
      "date": "2026-12-20",
      "equityUsd": 4682.58
    },
    {
      "date": "2026-12-21",
      "equityUsd": 4674.09
    }
  ],
  "recentres": [
    {
      "date": "2026-12-15",
      "at": "2026-12-15 00:25 UTC",
      "ratio": 0.000978,
      "costUsd": 1.98,
      "reason": "Below range 3h",
      "poolUsdBefore": 3134.3,
      "poolUsdAfter": 3132.32,
      "shortNotionalBefore": 3321.27,
      "shortNotionalAfter": 3124.84
    }
  ],
  "engine": {
    "schema": "yd.paper-engine-state/1",
    "mode": "live",
    "stateFile": "data/paper-engine-state.json",
    "eventsFile": "data/paper-events.jsonl",
    "tickMinutes": 10,
    "openedAt": "2026-12-14T12:06:21.734Z",
    "lastTickAt": "2026-12-21T00:40:20.714Z",
    "tickCount": 935,
    "gaps": 1,
    "below": {
      "hours": 0,
      "side": "high",
      "since": "2026-12-16T00:29:39.476Z"
    },
    "triggerHours": 3,
    "feeSource": "out-of-range",
    "lastSampleStatus": "live",
    "lastError": null,
    "reserveUsd": 0,
    "marginUsd": 1874.14,
    "injectedUsd": 0,
    "shortNotionalUsd": 3124.84
  },
  "portfolio": {
    "schema": "yd.paper-portfolio/1",
    "asOf": "2026-12-21 00:40 UTC",
    "label": "PAPER",
    "priceSource": "LIVE",
    "capitalUsd": 15000,
    "coins": [
      {
        "id": "fart-sol",
        "strategyId": "fart-sol-hedged-lp",
        "symbol": "FARTCOIN",
        "quote": "SOL",
        "name": "FARTCOIN/SOL hedged LP",
        "venue": "Orca Whirlpool + Hyperliquid FARTCOIN short",
        "marketFields": {
          "baseUsd": "market.fartUsd",
          "quoteUsd": "market.solUsd",
          "hlBaseUsd": "market.hlFartUsd",
          "hlQuoteUsd": "market.hlSolUsd",
          "poolFeePerDay": "market.poolFeePerDay",
          "poolTvlUsd": "market.poolTvlUsd",
          "hlMaxLeverage": "market.hlFartMaxLeverage"
        },
        "state": {
          "schemaVersion": 1,
          "asOf": "2026-12-21 00:40 UTC",
          "openedAt": "2026-12-14 12:06 UTC",
          "label": "PAPER",
          "priceSource": "LIVE",
          "strategy": {
            "id": "fart-sol-hedged-lp",
            "name": "FARTCOIN/SOL hedged LP",
            "venue": "Orca Whirlpool + Hyperliquid FARTCOIN short",
            "structure": "Semi delta-neutral: full pool value short, re-centred when the FARTCOIN/SOL ratio stays below the range"
          },
          "config": {
            "capitalUsd": 5000,
            "poolUsd": 3132.32,
            "shortNotionalUsd": 3124.84,
            "marginUsd": 1874.14,
            "reserveUsd": 0,
            "entryRatio": 0.000978,
            "entryFartUsd": 0.05443,
            "entrySolUsd": 55.654396728016366,
            "rangeLow": 0.0009584399999999999,
            "rangeHigh": 0.00105624,
            "mm": 0.1,
            "feePerDayBase": 0.01,
            "ilPerDayBase": 0.007454,
            "baseRangeLow": 0.002083872,
            "baseRangeHigh": 0.002296512,
            "baseInRangePct": 0.65,
            "fundingApr": 0.11,
            "slippagePerYearPct": 0.0477,
            "otherUsd": 300,
            "recentreCostUsd": 24.8,
            "avgHoursOutPerEvent": 58,
            "hedgeRebalancePct": 0.1,
            "hedgeRebalancesPerYear": 12,
            "hedgeCostBps": 10,
            "hedgeFixedCostUsd": 2,
            "targetMarginRatio": 0.4,
            "rule": "out",
            "outOfRangePct": 0,
            "confirmHours": 3,
            "priceTriggerPct": 0.05,
            "hoursOut": 0,
            "autoDelever": false,
            "autoDeleveredFromNotional": null,
            "autoDeleveredFromCoverage": null,
            "observedMaxHourMove": 0.225,
            "entryHlFartUsd": 0.0543,
            "liveFunding": true
          },
          "marks": {
            "fartUsd": 0.06595857881757844,
            "solUsd": 59.131602506714415,
            "ratio": 0.0011154539370058308,
            "poolFartUsd": 0.06595857881757844,
            "poolSolUsd": 59.131602506714415,
            "hlFartUsd": 0.06589,
            "hlSolUsd": 59.11,
            "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
            "asOf": "2026-12-21 00:40 UTC",
            "status": "live"
          },
          "accruals": {
            "feesEarnedUsd": 35.8,
            "fundingReceivedUsd": 6.36,
            "recentreCostUsd": 1.98,
            "recentres": 1,
            "realisedPnlUsd": 2.08,
            "injectedUsd": 0,
            "ilUsd": -283.14,
            "currentIlUsd": -266.28,
            "hedgePnlUsd": -465.86
          },
          "funding": {
            "coin": "FARTCOIN",
            "available": true,
            "reason": null,
            "hours": 156,
            "totalUsd": 6.36,
            "appliedThrough": "2026-12-21 00:00 UTC",
            "currentHourlyRate": 0.0000125,
            "predictedHourlyRate": 0.0000125,
            "liveAt": "2026-12-21T00:40:20.158Z",
            "source": "Hyperliquid fundingHistory",
            "markSource": "Hyperliquid candleSnapshot",
            "lastError": null
          },
          "history": [
            {
              "date": "2026-12-14",
              "equityUsd": 4999.32
            },
            {
              "date": "2026-12-15",
              "equityUsd": 4852.85
            },
            {
              "date": "2026-12-16",
              "equityUsd": 4546.35
            },
            {
              "date": "2026-12-17",
              "equityUsd": 4359.62
            },
            {
              "date": "2026-12-18",
              "equityUsd": 4477.1
            },
            {
              "date": "2026-12-19",
              "equityUsd": 4604.24
            },
            {
              "date": "2026-12-20",
              "equityUsd": 4682.58
            },
            {
              "date": "2026-12-21",
              "equityUsd": 4674.09
            }
          ],
          "recentres": [
            {
              "date": "2026-12-15",
              "at": "2026-12-15 00:25 UTC",
              "ratio": 0.000978,
              "costUsd": 1.98,
              "reason": "Below range 3h",
              "poolUsdBefore": 3134.3,
              "poolUsdAfter": 3132.32,
              "shortNotionalBefore": 3321.27,
              "shortNotionalAfter": 3124.84
            }
          ],
          "engine": {
            "schema": "yd.paper-engine-state/1",
            "mode": "live",
            "stateFile": "data/paper-engine-state.json",
            "eventsFile": "data/paper-events.jsonl",
            "tickMinutes": 10,
            "openedAt": "2026-12-14T12:06:21.734Z",
            "lastTickAt": "2026-12-21T00:40:20.714Z",
            "tickCount": 935,
            "gaps": 1,
            "below": {
              "hours": 0,
              "side": "high",
              "since": "2026-12-16T00:29:39.476Z"
            },
            "triggerHours": 3,
            "feeSource": "out-of-range",
            "lastSampleStatus": "live",
            "lastError": null,
            "reserveUsd": 0,
            "marginUsd": 1874.14,
            "injectedUsd": 0,
            "shortNotionalUsd": 3124.84
          }
        }
      },
      {
        "id": "trump-usdc",
        "strategyId": "trump-usdc-hedged-lp",
        "symbol": "TRUMP",
        "quote": "USDC",
        "name": "TRUMP/USDC hedged LP",
        "venue": "Orca Whirlpool + Hyperliquid TRUMP short",
        "marketFields": {
          "baseUsd": "market.trumpUsd",
          "quoteUsd": "market.usdcUsd",
          "hlBaseUsd": "market.hlTrumpUsd",
          "hlQuoteUsd": "market.usdcUsd",
          "hlMaxLeverage": "market.hlTrumpMaxLeverage"
        },
        "state": {
          "schemaVersion": 1,
          "asOf": "2026-12-21 00:40 UTC",
          "openedAt": "2026-12-14 12:06 UTC",
          "label": "PAPER",
          "priceSource": "LIVE",
          "strategy": {
            "id": "trump-usdc-hedged-lp",
            "name": "TRUMP/USDC hedged LP",
            "venue": "Orca Whirlpool + Hyperliquid TRUMP short",
            "structure": "Semi delta-neutral: full pool value short, re-centred when the TRUMP/USDC ratio stays below the range"
          },
          "config": {
            "capitalUsd": 5000,
            "poolUsd": 2968.79,
            "shortNotionalUsd": 2959.4,
            "marginUsd": 2022.72,
            "reserveUsd": 0,
            "entryRatio": 0.7276,
            "entryFartUsd": 0.7276,
            "entrySolUsd": 1,
            "rangeLow": 0.713048,
            "rangeHigh": 0.7858080000000001,
            "mm": 0.05,
            "feePerDayBase": 0.01,
            "ilPerDayBase": 0.007454,
            "baseRangeLow": 0.002083872,
            "baseRangeHigh": 0.002296512,
            "baseInRangePct": 0.65,
            "fundingApr": 0.11,
            "slippagePerYearPct": 0.0477,
            "otherUsd": 300,
            "recentreCostUsd": 24.8,
            "avgHoursOutPerEvent": 58,
            "hedgeRebalancePct": 0.1,
            "hedgeRebalancesPerYear": 12,
            "hedgeCostBps": 10,
            "hedgeFixedCostUsd": 2,
            "targetMarginRatio": 0.4,
            "rule": "out",
            "outOfRangePct": 0,
            "confirmHours": 3,
            "priceTriggerPct": 0.05,
            "hoursOut": 0,
            "autoDelever": false,
            "autoDeleveredFromNotional": null,
            "autoDeleveredFromCoverage": null,
            "observedMaxHourMove": 0.225,
            "entryHlFartUsd": 0.7253,
            "liveFunding": true
          },
          "marks": {
            "fartUsd": 0.7463875104056475,
            "solUsd": 1,
            "ratio": 0.7463875104056475,
            "poolFartUsd": 0.7463875104056475,
            "poolSolUsd": 1,
            "hlFartUsd": 0.74568,
            "hlSolUsd": 1,
            "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
            "asOf": "2026-12-21 00:40 UTC",
            "status": "live"
          },
          "accruals": {
            "feesEarnedUsd": 153.89,
            "fundingReceivedUsd": -22.46,
            "recentreCostUsd": 3.86,
            "recentres": 2,
            "realisedPnlUsd": 17.82,
            "injectedUsd": 0,
            "ilUsd": -75.79,
            "currentIlUsd": -10.22,
            "hedgePnlUsd": 295.36
          },
          "funding": {
            "coin": "TRUMP",
            "available": true,
            "reason": null,
            "hours": 156,
            "totalUsd": -22.46,
            "appliedThrough": "2026-12-21 00:00 UTC",
            "currentHourlyRate": -0.0001299548,
            "predictedHourlyRate": -0.0001299687,
            "liveAt": "2026-12-21T00:40:20.158Z",
            "source": "Hyperliquid fundingHistory",
            "markSource": "Hyperliquid candleSnapshot",
            "lastError": null
          },
          "history": [
            {
              "date": "2026-12-14",
              "equityUsd": 5040.8
            },
            {
              "date": "2026-12-15",
              "equityUsd": 5025.61
            },
            {
              "date": "2026-12-16",
              "equityUsd": 4929.67
            },
            {
              "date": "2026-12-17",
              "equityUsd": 5013.99
            },
            {
              "date": "2026-12-18",
              "equityUsd": 5023.31
            },
            {
              "date": "2026-12-19",
              "equityUsd": 5018.01
            },
            {
              "date": "2026-12-20",
              "equityUsd": 5118.18
            },
            {
              "date": "2026-12-21",
              "equityUsd": 5112.56
            }
          ],
          "recentres": [
            {
              "date": "2026-12-14",
              "at": "2026-12-14 18:15 UTC",
              "ratio": 0.7695,
              "costUsd": 1.98,
              "reason": "Below range 3h",
              "poolUsdBefore": 3137.02,
              "poolUsdAfter": 3135.04,
              "shortNotionalBefore": 3328.78,
              "shortNotionalAfter": 3132.44
            },
            {
              "date": "2026-12-14",
              "at": "2026-12-14 23:15 UTC",
              "ratio": 0.7276,
              "costUsd": 1.88,
              "reason": "Below range 3h",
              "poolUsdBefore": 2970.66,
              "poolUsdAfter": 2968.79,
              "shortNotionalBefore": 3132.44,
              "shortNotionalAfter": 2959.4
            }
          ],
          "engine": {
            "schema": "yd.paper-engine-state/1",
            "mode": "live",
            "stateFile": "data/paper-engine-state-trump-usdc.json",
            "eventsFile": "data/paper-events-trump-usdc.jsonl",
            "tickMinutes": 10,
            "openedAt": "2026-12-14T12:06:22.529Z",
            "lastTickAt": "2026-12-21T00:40:20.913Z",
            "tickCount": 935,
            "gaps": 1,
            "below": {
              "hours": 0,
              "side": null,
              "since": null
            },
            "triggerHours": 3,
            "feeSource": "orca-fee-growth",
            "lastSampleStatus": "live",
            "lastError": null,
            "reserveUsd": 0,
            "marginUsd": 2022.72,
            "injectedUsd": 0,
            "shortNotionalUsd": 2959.4
          }
        }
      },
      {
        "id": "useless-sol",
        "strategyId": "useless-sol-hedged-lp",
        "symbol": "USELESS",
        "quote": "SOL",
        "name": "USELESS/SOL hedged LP",
        "venue": "Orca Whirlpool + Hyperliquid USELESS short",
        "marketFields": {
          "baseUsd": "market.uselessUsd",
          "quoteUsd": "market.uselessSolUsd",
          "hlBaseUsd": "market.hlUselessUsd",
          "hlQuoteUsd": "market.uselessSolUsd",
          "hlMaxLeverage": "market.hlUselessMaxLeverage"
        },
        "state": {
          "schemaVersion": 1,
          "asOf": "2026-12-21 00:40 UTC",
          "openedAt": "2026-12-14 12:06 UTC",
          "label": "PAPER",
          "priceSource": "LIVE",
          "strategy": {
            "id": "useless-sol-hedged-lp",
            "name": "USELESS/SOL hedged LP",
            "venue": "Orca Whirlpool + Hyperliquid USELESS short",
            "structure": "Semi delta-neutral: full pool value short, re-centred when the USELESS/SOL ratio stays below the range"
          },
          "config": {
            "capitalUsd": 5000,
            "poolUsd": 3129.41,
            "shortNotionalUsd": 3127.16,
            "marginUsd": 3368.17,
            "reserveUsd": 0,
            "entryRatio": 0.00135,
            "entryFartUsd": 0.07639,
            "entrySolUsd": 56.58518518518518,
            "rangeLow": 0.001323,
            "rangeHigh": 0.001458,
            "mm": 0.16666666666666666,
            "feePerDayBase": 0.01,
            "ilPerDayBase": 0.007454,
            "baseRangeLow": 0.002083872,
            "baseRangeHigh": 0.002296512,
            "baseInRangePct": 0.65,
            "fundingApr": 0.11,
            "slippagePerYearPct": 0.0477,
            "otherUsd": 300,
            "recentreCostUsd": 24.8,
            "avgHoursOutPerEvent": 58,
            "hedgeRebalancePct": 0.1,
            "hedgeRebalancesPerYear": 12,
            "hedgeCostBps": 10,
            "hedgeFixedCostUsd": 2,
            "targetMarginRatio": 0.4,
            "rule": "out",
            "outOfRangePct": 0,
            "confirmHours": 3,
            "priceTriggerPct": 0.05,
            "hoursOut": 0,
            "autoDelever": false,
            "autoDeleveredFromNotional": null,
            "autoDeleveredFromCoverage": null,
            "observedMaxHourMove": 0.225,
            "entryHlFartUsd": 0.076335,
            "liveFunding": true
          },
          "marks": {
            "fartUsd": 0.12937022023474448,
            "solUsd": 59.32594644506002,
            "ratio": 0.0021806684593654205,
            "poolFartUsd": 0.12937022023474448,
            "poolSolUsd": 59.32594644506002,
            "hlFartUsd": 0.12891,
            "hlSolUsd": 59.32594644506002,
            "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
            "asOf": "2026-12-21 00:40 UTC",
            "status": "live"
          },
          "accruals": {
            "feesEarnedUsd": 60.61,
            "fundingReceivedUsd": 7.6,
            "recentreCostUsd": 1.98,
            "recentres": 1,
            "realisedPnlUsd": -10.67,
            "injectedUsd": 1502.64,
            "ilUsd": -1522.04,
            "currentIlUsd": -1492.69,
            "hedgePnlUsd": -1962.53
          },
          "funding": {
            "coin": "USELESS",
            "available": true,
            "reason": null,
            "hours": 156,
            "totalUsd": 7.6,
            "appliedThrough": "2026-12-21 00:00 UTC",
            "currentHourlyRate": 0.0000125,
            "predictedHourlyRate": 0.0000125,
            "liveAt": "2026-12-21T00:40:20.158Z",
            "source": "Hyperliquid fundingHistory",
            "markSource": "Hyperliquid candleSnapshot",
            "lastError": null
          },
          "history": [
            {
              "date": "2026-12-14",
              "equityUsd": 4991.49
            },
            {
              "date": "2026-12-15",
              "equityUsd": 4766.67
            },
            {
              "date": "2026-12-16",
              "equityUsd": 4660.95
            },
            {
              "date": "2026-12-17",
              "equityUsd": 4428.78
            },
            {
              "date": "2026-12-18",
              "equityUsd": 4589.07
            },
            {
              "date": "2026-12-19",
              "equityUsd": 4390.62
            },
            {
              "date": "2026-12-20",
              "equityUsd": 4626.83
            },
            {
              "date": "2026-12-21",
              "equityUsd": 4657.62
            }
          ],
          "recentres": [
            {
              "date": "2026-12-14",
              "at": "2026-12-14 22:15 UTC",
              "ratio": 0.00135,
              "costUsd": 1.98,
              "reason": "Below range 3h",
              "poolUsdBefore": 3131.39,
              "poolUsdAfter": 3129.41,
              "shortNotionalBefore": 3313.74,
              "shortNotionalAfter": 3127.16
            }
          ],
          "engine": {
            "schema": "yd.paper-engine-state/1",
            "mode": "live",
            "stateFile": "data/paper-engine-state-useless-sol.json",
            "eventsFile": "data/paper-events-useless-sol.jsonl",
            "tickMinutes": 10,
            "openedAt": "2026-12-14T12:06:23.073Z",
            "lastTickAt": "2026-12-21T00:40:21.081Z",
            "tickCount": 935,
            "gaps": 1,
            "below": {
              "hours": 0,
              "side": "high",
              "since": "2026-12-16T19:19:39.587Z"
            },
            "triggerHours": 3,
            "feeSource": "out-of-range",
            "lastSampleStatus": "live",
            "lastError": null,
            "reserveUsd": 0,
            "marginUsd": 3368.17,
            "injectedUsd": 1502.64,
            "shortNotionalUsd": 3127.16
          }
        }
      }
    ]
  }
};
