window.YDPaperState = {
  "schemaVersion": 1,
  "asOf": "2026-12-22 04:10 UTC",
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
    "marginUsd": 1875.38,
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
    "fartUsd": 0.06407673962011377,
    "solUsd": 58.03085299455537,
    "ratio": 0.0011041840040870267,
    "poolFartUsd": 0.06407673962011377,
    "poolSolUsd": 58.03085299455537,
    "hlFartUsd": 0.06413,
    "hlSolUsd": 58.029,
    "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
    "asOf": "2026-12-22 04:10 UTC",
    "status": "live"
  },
  "accruals": {
    "feesEarnedUsd": 35.8,
    "fundingReceivedUsd": 7.6,
    "recentreCostUsd": 1.98,
    "recentres": 1,
    "realisedPnlUsd": 2.08,
    "injectedUsd": 0,
    "reserveToMarginUsd": 0,
    "moneyInUsd": 5000,
    "ilUsd": -248.46,
    "currentIlUsd": -231.6,
    "hedgePnlUsd": -364.58
  },
  "funding": {
    "coin": "FARTCOIN",
    "available": true,
    "reason": null,
    "hours": 184,
    "totalUsd": 7.6,
    "appliedThrough": "2026-12-22 04:00 UTC",
    "currentHourlyRate": -0.0000217693,
    "predictedHourlyRate": -0.0000220971,
    "liveAt": "2026-12-22T04:10:21.586Z",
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
      "equityUsd": 4712.74,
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
    "lastTickAt": "2026-12-22T04:10:22.212Z",
    "tickCount": 1101,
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
    "marginUsd": 1875.38,
    "injectedUsd": 0,
    "shortNotionalUsd": 3124.84
  },
  "portfolio": {
    "schema": "yd.paper-portfolio/1",
    "asOf": "2026-12-22 04:10 UTC",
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
          "asOf": "2026-12-22 04:10 UTC",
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
            "marginUsd": 1875.38,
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
            "fartUsd": 0.06407673962011377,
            "solUsd": 58.03085299455537,
            "ratio": 0.0011041840040870267,
            "poolFartUsd": 0.06407673962011377,
            "poolSolUsd": 58.03085299455537,
            "hlFartUsd": 0.06413,
            "hlSolUsd": 58.029,
            "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
            "asOf": "2026-12-22 04:10 UTC",
            "status": "live"
          },
          "accruals": {
            "feesEarnedUsd": 35.8,
            "fundingReceivedUsd": 7.6,
            "recentreCostUsd": 1.98,
            "recentres": 1,
            "realisedPnlUsd": 2.08,
            "injectedUsd": 0,
            "reserveToMarginUsd": 0,
            "moneyInUsd": 5000,
            "ilUsd": -248.46,
            "currentIlUsd": -231.6,
            "hedgePnlUsd": -364.58
          },
          "funding": {
            "coin": "FARTCOIN",
            "available": true,
            "reason": null,
            "hours": 184,
            "totalUsd": 7.6,
            "appliedThrough": "2026-12-22 04:00 UTC",
            "currentHourlyRate": -0.0000217693,
            "predictedHourlyRate": -0.0000220971,
            "liveAt": "2026-12-22T04:10:21.586Z",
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
              "equityUsd": 4712.74,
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
            "lastTickAt": "2026-12-22T04:10:22.212Z",
            "tickCount": 1101,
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
            "marginUsd": 1875.38,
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
          "asOf": "2026-12-22 04:10 UTC",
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
            "marginUsd": 2010.19,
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
            "fartUsd": 0.722483035495758,
            "solUsd": 1,
            "ratio": 0.722483035495758,
            "poolFartUsd": 0.722483035495758,
            "poolSolUsd": 1,
            "hlFartUsd": 0.72268,
            "hlSolUsd": 1,
            "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
            "asOf": "2026-12-22 04:10 UTC",
            "status": "live"
          },
          "accruals": {
            "feesEarnedUsd": 174.18,
            "fundingReceivedUsd": -34.99,
            "recentreCostUsd": 3.86,
            "recentres": 2,
            "realisedPnlUsd": 17.82,
            "injectedUsd": 0,
            "reserveToMarginUsd": 0,
            "moneyInUsd": 5000,
            "ilUsd": -66.34,
            "currentIlUsd": -0.77,
            "hedgePnlUsd": 389.2
          },
          "funding": {
            "coin": "TRUMP",
            "available": true,
            "reason": null,
            "hours": 184,
            "totalUsd": -34.99,
            "appliedThrough": "2026-12-22 04:00 UTC",
            "currentHourlyRate": -0.0000863292,
            "predictedHourlyRate": -0.0000855991,
            "liveAt": "2026-12-22T04:10:21.586Z",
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
              "equityUsd": 5146.59,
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
            "lastTickAt": "2026-12-22T04:10:22.745Z",
            "tickCount": 1101,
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
            "marginUsd": 2010.19,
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
          "asOf": "2026-12-22 04:10 UTC",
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
            "poolUsd": 3033.27,
            "shortNotionalUsd": 3064.46,
            "marginUsd": 1964.81,
            "reserveUsd": 0,
            "entryRatio": 0.0020377832794277015,
            "entryFartUsd": 0.11558177889244076,
            "entrySolUsd": 56.7193675889328,
            "rangeLow": 0.0019970276138391472,
            "rangeHigh": 0.0022008059417819178,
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
            "hoursOut": 0.833,
            "autoDelever": false,
            "autoDeleveredFromNotional": null,
            "autoDeleveredFromCoverage": null,
            "observedMaxHourMove": 0.225,
            "entryHlFartUsd": 0.11677,
            "liveFunding": true
          },
          "marks": {
            "fartUsd": 0.1155599539186153,
            "solUsd": 57.892082702975294,
            "ratio": 0.001996127078576778,
            "poolFartUsd": 0.1155599539186153,
            "poolSolUsd": 57.892082702975294,
            "hlFartUsd": 0.11591,
            "hlSolUsd": 57.892082702975294,
            "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
            "asOf": "2026-12-22 04:10 UTC",
            "status": "live"
          },
          "accruals": {
            "feesEarnedUsd": 26.44,
            "fundingReceivedUsd": 6.22,
            "recentreCostUsd": 3.94,
            "recentres": 2,
            "realisedPnlUsd": -4.2,
            "injectedUsd": 0,
            "reserveToMarginUsd": 0,
            "moneyInUsd": 5000,
            "ilUsd": -31.17,
            "currentIlUsd": -6.83,
            "hedgePnlUsd": 314.49
          },
          "funding": {
            "coin": "USELESS",
            "available": true,
            "reason": null,
            "hours": 24,
            "totalUsd": 6.22,
            "appliedThrough": "2026-12-22 04:00 UTC",
            "currentHourlyRate": 0.0000997085,
            "predictedHourlyRate": 0.0000882323,
            "liveAt": "2026-12-22T04:10:21.586Z",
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
              "equityUsd": 5053,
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
            "lastTickAt": "2026-12-22T04:10:23.008Z",
            "tickCount": 142,
            "gaps": 0,
            "below": {
              "hours": 0.833,
              "side": "low",
              "since": "2026-12-22T03:30:26.009Z"
            },
            "triggerHours": 3,
            "feeSource": "out-of-range",
            "lastSampleStatus": "live",
            "lastError": null,
            "reserveUsd": 0,
            "marginUsd": 1964.81,
            "injectedUsd": 0,
            "shortNotionalUsd": 3064.46
          }
        }
      }
    ]
  }
};
