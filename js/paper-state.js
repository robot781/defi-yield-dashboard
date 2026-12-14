window.YDPaperState = {
  "schemaVersion": 1,
  "asOf": "2026-12-14 05:05 UTC",
  "openedAt": "2026-12-12 09:28 UTC",
  "label": "PAPER",
  "priceSource": "LIVE",
  "strategy": {
    "id": "fart-sol-hedged-lp",
    "name": "FART/SOL hedged LP",
    "venue": "Orca Whirlpool + Hyperliquid FART short",
    "structure": "Semi delta-neutral: full pool value short, re-hedged when the FART leg moves"
  },
  "config": {
    "capitalUsd": 15000,
    "poolUsd": 10000,
    "shortNotionalUsd": 9987.22,
    "marginUsd": 3333.33,
    "reserveUsd": 1666.67,
    "entryRatio": 0.0009474,
    "entryFartUsd": 0.05476,
    "entrySolUsd": 57.80029554570403,
    "rangeLow": 0.0009284520000000001,
    "rangeHigh": 0.001023192,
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
    "entryHlFartUsd": 0.05469,
    "liveFunding": true
  },
  "marks": {
    "fartUsd": 0.05937,
    "solUsd": 58.03519061583577,
    "ratio": 0.001023,
    "poolFartUsd": 0.05937,
    "poolSolUsd": 58.03519061583577,
    "hlFartUsd": 0.0592,
    "hlSolUsd": 57.8639,
    "source": "DexScreener token pairs + Hyperliquid metaAndAssetCtxs + Orca pools API",
    "asOf": "2026-12-14 05:05 UTC",
    "status": "live"
  },
  "accruals": {
    "feesEarnedUsd": 125.62,
    "fundingReceivedUsd": 0,
    "recentreCostUsd": 0,
    "recentres": 0,
    "realisedPnlUsd": 0,
    "injectedUsd": 0,
    "ilUsd": -321.68,
    "currentIlUsd": -321.68,
    "hedgePnlUsd": -823.59
  },
  "history": [
    {
      "date": "2026-12-12",
      "equityUsd": 14699.6
    },
    {
      "date": "2026-12-13",
      "equityUsd": 14777.55
    },
    {
      "date": "2026-12-14",
      "equityUsd": 14653.74
    }
  ],
  "recentres": [],
  "engine": {
    "schema": "yd.paper-engine-state/1",
    "mode": "live",
    "stateFile": "data\\paper-engine-state.json",
    "eventsFile": "data\\paper-events.jsonl",
    "tickMinutes": 10,
    "openedAt": "2026-12-12T09:28:12.985Z",
    "lastTickAt": "2026-12-14T05:05:06.717Z",
    "tickCount": 252,
    "gaps": 3,
    "below": {
      "hours": 0,
      "side": null,
      "since": null
    },
    "triggerHours": 3,
    "feeSource": "orca-fee-growth",
    "lastSampleStatus": "live",
    "lastError": null,
    "reserveUsd": 1666.67,
    "injectedUsd": 0,
    "shortNotionalUsd": 9987.22
  }
};
