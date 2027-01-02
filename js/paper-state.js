window.YDPaperState = {
  "schemaVersion": 1,
  "asOf": "2027-01-02 00:30 UTC",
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
    "marginUsd": 1886.97,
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
    "fartUsd": 0.06769775317098432,
    "solUsd": 57.62798634812287,
    "ratio": 0.0011747374402782593,
    "poolFartUsd": 0.06769775317098432,
    "poolSolUsd": 57.62798634812287,
    "hlFartUsd": 0.0676,
    "hlSolUsd": 57.592,
    "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
    "asOf": "2027-01-02 00:30 UTC",
    "status": "live"
  },
  "accruals": {
    "feesEarnedUsd": 87.27,
    "fundingReceivedUsd": 19.19,
    "recentreCostUsd": 1.98,
    "recentres": 1,
    "realisedPnlUsd": 2.08,
    "injectedUsd": 0,
    "reserveToMarginUsd": 0,
    "moneyInUsd": 5000,
    "ilUsd": -431.64,
    "currentIlUsd": -414.78,
    "hedgePnlUsd": -564.27
  },
  "funding": {
    "coin": "FARTCOIN",
    "available": true,
    "reason": null,
    "hours": 444,
    "totalUsd": 19.19,
    "appliedThrough": "2027-01-02 00:00 UTC",
    "currentHourlyRate": 0.0000125,
    "predictedHourlyRate": 0.0000125,
    "liveAt": "2027-01-02T00:30:16.033Z",
    "source": "Hyperliquid fundingHistory",
    "markSource": "Hyperliquid candleSnapshot",
    "lastError": null
  },
  "history": [
    {
      "date": "2026-12-14",
      "equityUsd": 4999.32,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-15",
      "equityUsd": 4852.85,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-16",
      "equityUsd": 4546.35,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-17",
      "equityUsd": 4359.62,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-18",
      "equityUsd": 4477.1,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-19",
      "equityUsd": 4604.24,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-20",
      "equityUsd": 4682.58,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-21",
      "equityUsd": 4727.24,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-22",
      "equityUsd": 4775.37,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-23",
      "equityUsd": 4670.37,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-24",
      "equityUsd": 4736.21,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-25",
      "equityUsd": 4631.11,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-26",
      "equityUsd": 4728.79,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-27",
      "equityUsd": 4728.85,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-28",
      "equityUsd": 4597.22,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-29",
      "equityUsd": 4624.67,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-30",
      "equityUsd": 4698.08,
      "moneyInUsd": 5000
    },
    {
      "date": "2026-12-31",
      "equityUsd": 5061.12,
      "moneyInUsd": 5000
    },
    {
      "date": "2027-01-01",
      "equityUsd": 4597.72,
      "moneyInUsd": 5000
    },
    {
      "date": "2027-01-02",
      "equityUsd": 4552.74,
      "moneyInUsd": 5000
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
  "topups": [],
  "engine": {
    "schema": "yd.paper-engine-state/1",
    "mode": "live",
    "stateFile": "data/paper-engine-state.json",
    "eventsFile": "data/paper-events.jsonl",
    "tickMinutes": 10,
    "openedAt": "2026-12-14T12:06:21.734Z",
    "lastTickAt": "2027-01-02T00:30:16.738Z",
    "tickCount": 2679,
    "gaps": 1,
    "below": {
      "hours": 0,
      "side": "high",
      "since": "2027-01-01T10:40:15.743Z"
    },
    "triggerHours": 3,
    "feeSource": "out-of-range",
    "lastSampleStatus": "live",
    "lastError": null,
    "reserveUsd": 0,
    "marginUsd": 1886.97,
    "injectedUsd": 0,
    "shortNotionalUsd": 3124.84
  },
  "portfolio": {
    "schema": "yd.paper-portfolio/1",
    "asOf": "2027-01-02 00:30 UTC",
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
          "asOf": "2027-01-02 00:30 UTC",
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
            "marginUsd": 1886.97,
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
            "fartUsd": 0.06769775317098432,
            "solUsd": 57.62798634812287,
            "ratio": 0.0011747374402782593,
            "poolFartUsd": 0.06769775317098432,
            "poolSolUsd": 57.62798634812287,
            "hlFartUsd": 0.0676,
            "hlSolUsd": 57.592,
            "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
            "asOf": "2027-01-02 00:30 UTC",
            "status": "live"
          },
          "accruals": {
            "feesEarnedUsd": 87.27,
            "fundingReceivedUsd": 19.19,
            "recentreCostUsd": 1.98,
            "recentres": 1,
            "realisedPnlUsd": 2.08,
            "injectedUsd": 0,
            "reserveToMarginUsd": 0,
            "moneyInUsd": 5000,
            "ilUsd": -431.64,
            "currentIlUsd": -414.78,
            "hedgePnlUsd": -564.27
          },
          "funding": {
            "coin": "FARTCOIN",
            "available": true,
            "reason": null,
            "hours": 444,
            "totalUsd": 19.19,
            "appliedThrough": "2027-01-02 00:00 UTC",
            "currentHourlyRate": 0.0000125,
            "predictedHourlyRate": 0.0000125,
            "liveAt": "2027-01-02T00:30:16.033Z",
            "source": "Hyperliquid fundingHistory",
            "markSource": "Hyperliquid candleSnapshot",
            "lastError": null
          },
          "history": [
            {
              "date": "2026-12-14",
              "equityUsd": 4999.32,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-15",
              "equityUsd": 4852.85,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-16",
              "equityUsd": 4546.35,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-17",
              "equityUsd": 4359.62,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-18",
              "equityUsd": 4477.1,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-19",
              "equityUsd": 4604.24,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-20",
              "equityUsd": 4682.58,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-21",
              "equityUsd": 4727.24,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-22",
              "equityUsd": 4775.37,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-23",
              "equityUsd": 4670.37,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-24",
              "equityUsd": 4736.21,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-25",
              "equityUsd": 4631.11,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-26",
              "equityUsd": 4728.79,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-27",
              "equityUsd": 4728.85,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-28",
              "equityUsd": 4597.22,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-29",
              "equityUsd": 4624.67,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-30",
              "equityUsd": 4698.08,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-31",
              "equityUsd": 5061.12,
              "moneyInUsd": 5000
            },
            {
              "date": "2027-01-01",
              "equityUsd": 4597.72,
              "moneyInUsd": 5000
            },
            {
              "date": "2027-01-02",
              "equityUsd": 4552.74,
              "moneyInUsd": 5000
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
          "topups": [],
          "engine": {
            "schema": "yd.paper-engine-state/1",
            "mode": "live",
            "stateFile": "data/paper-engine-state.json",
            "eventsFile": "data/paper-events.jsonl",
            "tickMinutes": 10,
            "openedAt": "2026-12-14T12:06:21.734Z",
            "lastTickAt": "2027-01-02T00:30:16.738Z",
            "tickCount": 2679,
            "gaps": 1,
            "below": {
              "hours": 0,
              "side": "high",
              "since": "2027-01-01T10:40:15.743Z"
            },
            "triggerHours": 3,
            "feeSource": "out-of-range",
            "lastSampleStatus": "live",
            "lastError": null,
            "reserveUsd": 0,
            "marginUsd": 1886.97,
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
          "asOf": "2027-01-02 00:30 UTC",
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
            "marginUsd": 1987.13,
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
            "hoursOut": 1.9978,
            "autoDelever": false,
            "autoDeleveredFromNotional": null,
            "autoDeleveredFromCoverage": null,
            "observedMaxHourMove": 0.225,
            "entryHlFartUsd": 0.7253,
            "liveFunding": true
          },
          "marks": {
            "fartUsd": 0.6944838058927677,
            "solUsd": 1,
            "ratio": 0.6944838058927677,
            "poolFartUsd": 0.6944838058927677,
            "poolSolUsd": 1,
            "hlFartUsd": 0.69498,
            "hlSolUsd": 1,
            "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
            "asOf": "2027-01-02 00:30 UTC",
            "status": "live"
          },
          "accruals": {
            "feesEarnedUsd": 393.64,
            "fundingReceivedUsd": -58.05,
            "recentreCostUsd": 3.86,
            "recentres": 2,
            "realisedPnlUsd": 17.82,
            "injectedUsd": 0,
            "reserveToMarginUsd": 0,
            "moneyInUsd": 5000,
            "ilUsd": -87.93,
            "currentIlUsd": -22.36,
            "hedgePnlUsd": 502.22
          },
          "funding": {
            "coin": "TRUMP",
            "available": true,
            "reason": null,
            "hours": 444,
            "totalUsd": -58.05,
            "appliedThrough": "2027-01-02 00:00 UTC",
            "currentHourlyRate": -0.0000825052,
            "predictedHourlyRate": -0.0000821194,
            "liveAt": "2027-01-02T00:30:16.033Z",
            "source": "Hyperliquid fundingHistory",
            "markSource": "Hyperliquid candleSnapshot",
            "lastError": null
          },
          "history": [
            {
              "date": "2026-12-14",
              "equityUsd": 5040.8,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-15",
              "equityUsd": 5025.61,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-16",
              "equityUsd": 4929.67,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-17",
              "equityUsd": 5013.99,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-18",
              "equityUsd": 5023.31,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-19",
              "equityUsd": 5018.01,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-20",
              "equityUsd": 5118.18,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-21",
              "equityUsd": 5142.91,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-22",
              "equityUsd": 5093.15,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-23",
              "equityUsd": 5105.72,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-24",
              "equityUsd": 5106.89,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-25",
              "equityUsd": 5113.6,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-26",
              "equityUsd": 5180.29,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-27",
              "equityUsd": 5217.32,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-28",
              "equityUsd": 5171.66,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-29",
              "equityUsd": 5227.4,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-30",
              "equityUsd": 5202.37,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-31",
              "equityUsd": 5311.46,
              "moneyInUsd": 5000
            },
            {
              "date": "2027-01-01",
              "equityUsd": 5345.17,
              "moneyInUsd": 5000
            },
            {
              "date": "2027-01-02",
              "equityUsd": 5344.19,
              "moneyInUsd": 5000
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
          "topups": [],
          "engine": {
            "schema": "yd.paper-engine-state/1",
            "mode": "live",
            "stateFile": "data/paper-engine-state-trump-usdc.json",
            "eventsFile": "data/paper-events-trump-usdc.jsonl",
            "tickMinutes": 10,
            "openedAt": "2026-12-14T12:06:22.529Z",
            "lastTickAt": "2027-01-02T00:30:16.981Z",
            "tickCount": 2679,
            "gaps": 1,
            "below": {
              "hours": 1.9978,
              "side": "low",
              "since": "2027-01-01T22:40:14.853Z"
            },
            "triggerHours": 3,
            "feeSource": "out-of-range",
            "lastSampleStatus": "live",
            "lastError": null,
            "reserveUsd": 0,
            "marginUsd": 1987.13,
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
          "asOf": "2027-01-02 00:30 UTC",
          "openedAt": "2026-12-21 04:40 UTC",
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
            "poolUsd": 2545.83,
            "shortNotionalUsd": 2563.82,
            "marginUsd": 2504.01,
            "reserveUsd": 0,
            "entryRatio": 0.00160653355556921,
            "entryFartUsd": 0.09628265770846411,
            "entrySolUsd": 59.93193069306931,
            "rangeLow": 0.001574402884457826,
            "rangeHigh": 0.001735056240014747,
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
            "entryHlFartUsd": 0.096963,
            "liveFunding": true
          },
          "marks": {
            "fartUsd": 0.09356229037339062,
            "solUsd": 57.608562691131496,
            "ratio": 0.0016241038832200197,
            "poolFartUsd": 0.09356229037339062,
            "poolSolUsd": 57.608562691131496,
            "hlFartUsd": 0.093947,
            "hlSolUsd": 57.608562691131496,
            "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
            "asOf": "2027-01-02 00:30 UTC",
            "status": "live"
          },
          "accruals": {
            "feesEarnedUsd": 497.75,
            "fundingReceivedUsd": 24.14,
            "recentreCostUsd": 12.62,
            "recentres": 7,
            "realisedPnlUsd": 38.32,
            "injectedUsd": 0,
            "reserveToMarginUsd": 0,
            "moneyInUsd": 5000,
            "ilUsd": -136.12,
            "currentIlUsd": -1.52,
            "hedgePnlUsd": 892.95
          },
          "funding": {
            "coin": "USELESS",
            "available": true,
            "reason": null,
            "hours": 284,
            "totalUsd": 24.14,
            "appliedThrough": "2027-01-02 00:00 UTC",
            "currentHourlyRate": 0.0000125,
            "predictedHourlyRate": 0.0000125,
            "liveAt": "2027-01-02T00:30:16.033Z",
            "source": "Hyperliquid fundingHistory",
            "markSource": "Hyperliquid candleSnapshot",
            "lastError": null
          },
          "history": [
            {
              "date": "2026-12-21",
              "equityUsd": 5035.01,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-22",
              "equityUsd": 5117.16,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-23",
              "equityUsd": 5115.7,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-24",
              "equityUsd": 5192.54,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-25",
              "equityUsd": 4949.06,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-26",
              "equityUsd": 5060.54,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-27",
              "equityUsd": 5299.51,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-28",
              "equityUsd": 5355.77,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-29",
              "equityUsd": 5396.45,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-30",
              "equityUsd": 5422.33,
              "moneyInUsd": 5000
            },
            {
              "date": "2026-12-31",
              "equityUsd": 5540.7,
              "moneyInUsd": 5000
            },
            {
              "date": "2027-01-01",
              "equityUsd": 5547.56,
              "moneyInUsd": 5000
            },
            {
              "date": "2027-01-02",
              "equityUsd": 5548.26,
              "moneyInUsd": 5000
            }
          ],
          "recentres": [
            {
              "date": "2026-12-21",
              "at": "2026-12-21 15:10 UTC",
              "ratio": 0.0021125651767122636,
              "costUsd": 2.02,
              "reason": "Below range 3h",
              "poolUsdBefore": 3199.27,
              "poolUsdAfter": 3197.25,
              "shortNotionalBefore": 3347.01,
              "shortNotionalAfter": 3182.76
            },
            {
              "date": "2026-12-21",
              "at": "2026-12-21 21:10 UTC",
              "ratio": 0.0020377832794277015,
              "costUsd": 1.92,
              "reason": "Below range 3h",
              "poolUsdBefore": 3035.19,
              "poolUsdAfter": 3033.27,
              "shortNotionalBefore": 3182.76,
              "shortNotionalAfter": 3064.46
            },
            {
              "date": "2026-12-22",
              "at": "2026-12-22 07:50 UTC",
              "ratio": 0.0019554144064850665,
              "costUsd": 1.84,
              "reason": "Below range 3h",
              "poolUsdBefore": 2920.52,
              "poolUsdAfter": 2918.67,
              "shortNotionalBefore": 3064.46,
              "shortNotionalAfter": 2932.65
            },
            {
              "date": "2026-12-22",
              "at": "2026-12-22 13:50 UTC",
              "ratio": 0.0018940393051520513,
              "costUsd": 1.8,
              "reason": "Below range 3h",
              "poolUsdBefore": 2850.7,
              "poolUsdAfter": 2848.9,
              "shortNotionalBefore": 2932.65,
              "shortNotionalAfter": 2837.48
            },
            {
              "date": "2026-12-28",
              "at": "2026-12-28 10:40 UTC",
              "ratio": 0.0018252279851368115,
              "costUsd": 1.78,
              "reason": "Below range 3h",
              "poolUsdBefore": 2821.69,
              "poolUsdAfter": 2819.9,
              "shortNotionalBefore": 2837.48,
              "shortNotionalAfter": 2819.94
            },
            {
              "date": "2026-12-31",
              "at": "2026-12-31 19:20 UTC",
              "ratio": 0.0016726456061338232,
              "costUsd": 1.65,
              "reason": "Below range 3h",
              "poolUsdBefore": 2615.39,
              "poolUsdAfter": 2613.73,
              "shortNotionalBefore": 2819.94,
              "shortNotionalAfter": 2611.3
            },
            {
              "date": "2027-01-01",
              "at": "2027-01-01 02:50 UTC",
              "ratio": 0.00160653355556921,
              "costUsd": 1.61,
              "reason": "Below range 3h",
              "poolUsdBefore": 2547.44,
              "poolUsdAfter": 2545.83,
              "shortNotionalBefore": 2611.3,
              "shortNotionalAfter": 2563.82
            }
          ],
          "topups": [],
          "engine": {
            "schema": "yd.paper-engine-state/1",
            "mode": "live",
            "stateFile": "data/paper-engine-state-useless-sol.json",
            "eventsFile": "data/paper-events-useless-sol.jsonl",
            "tickMinutes": 10,
            "openedAt": "2026-12-21T04:40:22.984Z",
            "lastTickAt": "2027-01-02T00:30:17.266Z",
            "tickCount": 1720,
            "gaps": 0,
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
            "marginUsd": 2504.01,
            "injectedUsd": 0,
            "shortNotionalUsd": 2563.82
          }
        }
      }
    ]
  }
};
