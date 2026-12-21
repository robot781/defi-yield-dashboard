window.YDPaperState = {
  "schemaVersion": 1,
  "asOf": "2026-12-21 01:40 UTC",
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
    "marginUsd": 1874.18,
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
    "fartUsd": 0.06561023372154465,
    "solUsd": 58.875899280575545,
    "ratio": 0.0011143818527319022,
    "poolFartUsd": 0.06561023372154465,
    "poolSolUsd": 58.875899280575545,
    "hlFartUsd": 0.06551,
    "hlSolUsd": 58.864,
    "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
    "asOf": "2026-12-21 01:40 UTC",
    "status": "live"
  },
  "accruals": {
    "feesEarnedUsd": 35.8,
    "fundingReceivedUsd": 6.4,
    "recentreCostUsd": 1.98,
    "recentres": 1,
    "realisedPnlUsd": 2.08,
    "injectedUsd": 0,
    "ilUsd": -279.12,
    "currentIlUsd": -262.26,
    "hedgePnlUsd": -443.99
  },
  "funding": {
    "coin": "FARTCOIN",
    "available": true,
    "reason": null,
    "hours": 157,
    "totalUsd": 6.4,
    "appliedThrough": "2026-12-21 01:00 UTC",
    "currentHourlyRate": 0.0000125,
    "predictedHourlyRate": 0.0000125,
    "liveAt": "2026-12-21T01:40:18.079Z",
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
      "equityUsd": 4681.16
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
    "lastTickAt": "2026-12-21T01:40:18.518Z",
    "tickCount": 941,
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
    "marginUsd": 1874.18,
    "injectedUsd": 0,
    "shortNotionalUsd": 3124.84
  },
  "portfolio": {
    "schema": "yd.paper-portfolio/1",
    "asOf": "2026-12-21 01:40 UTC",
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
          "asOf": "2026-12-21 01:40 UTC",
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
            "marginUsd": 1874.18,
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
            "fartUsd": 0.06561023372154465,
            "solUsd": 58.875899280575545,
            "ratio": 0.0011143818527319022,
            "poolFartUsd": 0.06561023372154465,
            "poolSolUsd": 58.875899280575545,
            "hlFartUsd": 0.06551,
            "hlSolUsd": 58.864,
            "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
            "asOf": "2026-12-21 01:40 UTC",
            "status": "live"
          },
          "accruals": {
            "feesEarnedUsd": 35.8,
            "fundingReceivedUsd": 6.4,
            "recentreCostUsd": 1.98,
            "recentres": 1,
            "realisedPnlUsd": 2.08,
            "injectedUsd": 0,
            "ilUsd": -279.12,
            "currentIlUsd": -262.26,
            "hedgePnlUsd": -443.99
          },
          "funding": {
            "coin": "FARTCOIN",
            "available": true,
            "reason": null,
            "hours": 157,
            "totalUsd": 6.4,
            "appliedThrough": "2026-12-21 01:00 UTC",
            "currentHourlyRate": 0.0000125,
            "predictedHourlyRate": 0.0000125,
            "liveAt": "2026-12-21T01:40:18.079Z",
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
              "equityUsd": 4681.16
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
            "lastTickAt": "2026-12-21T01:40:18.518Z",
            "tickCount": 941,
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
            "marginUsd": 1874.18,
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
          "asOf": "2026-12-21 01:40 UTC",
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
            "marginUsd": 2022.33,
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
            "fartUsd": 0.741824067451959,
            "solUsd": 1,
            "ratio": 0.741824067451959,
            "poolFartUsd": 0.741824067451959,
            "poolSolUsd": 1,
            "hlFartUsd": 0.74054,
            "hlSolUsd": 1,
            "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
            "asOf": "2026-12-21 01:40 UTC",
            "status": "live"
          },
          "accruals": {
            "feesEarnedUsd": 154.66,
            "fundingReceivedUsd": -22.85,
            "recentreCostUsd": 3.86,
            "recentres": 2,
            "realisedPnlUsd": 17.82,
            "injectedUsd": 0,
            "ilUsd": -71.44,
            "currentIlUsd": -5.88,
            "hedgePnlUsd": 316.33
          },
          "funding": {
            "coin": "TRUMP",
            "available": true,
            "reason": null,
            "hours": 157,
            "totalUsd": -22.85,
            "appliedThrough": "2026-12-21 01:00 UTC",
            "currentHourlyRate": -0.0001085683,
            "predictedHourlyRate": -0.0001082819,
            "liveAt": "2026-12-21T01:40:18.079Z",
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
              "equityUsd": 5123.55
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
            "lastTickAt": "2026-12-21T01:40:18.969Z",
            "tickCount": 941,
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
            "marginUsd": 2022.33,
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
          "asOf": "2026-12-21 01:40 UTC",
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
            "marginUsd": 3368.24,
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
            "fartUsd": 0.12609948031867593,
            "solUsd": 58.75000000000001,
            "ratio": 0.0021463741330838455,
            "poolFartUsd": 0.12609948031867593,
            "poolSolUsd": 58.75000000000001,
            "hlFartUsd": 0.12675,
            "hlSolUsd": 58.75000000000001,
            "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
            "asOf": "2026-12-21 01:40 UTC",
            "status": "live"
          },
          "accruals": {
            "feesEarnedUsd": 60.61,
            "fundingReceivedUsd": 7.66,
            "recentreCostUsd": 1.98,
            "recentres": 1,
            "realisedPnlUsd": -10.67,
            "injectedUsd": 1502.64,
            "ilUsd": -1442.36,
            "currentIlUsd": -1413.02,
            "hedgePnlUsd": -1874.04
          },
          "funding": {
            "coin": "USELESS",
            "available": true,
            "reason": null,
            "hours": 157,
            "totalUsd": 7.66,
            "appliedThrough": "2026-12-21 01:00 UTC",
            "currentHourlyRate": 0.0000334684,
            "predictedHourlyRate": 0.0000331159,
            "liveAt": "2026-12-21T01:40:18.079Z",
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
              "equityUsd": 4713.34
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
            "lastTickAt": "2026-12-21T01:40:19.357Z",
            "tickCount": 941,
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
            "marginUsd": 3368.24,
            "injectedUsd": 1502.64,
            "shortNotionalUsd": 3127.16
          }
        }
      }
    ]
  }
};
