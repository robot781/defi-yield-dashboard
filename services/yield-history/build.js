"use strict";

/* Build the committed fee-yield study from cache/history.json.
   Output: js/yield-history.js (loaded by the static pages) and a console report.
   Run: node services/yield-history/fetch.js && node services/yield-history/build.js */

const fs = require("fs");
const path = require("path");
const cfg = require("./config.json");
const S = require("./lib/stats.js");
const SER = require("./lib/series.js");

const ROOT = path.resolve(__dirname, "../..");
const CACHE = path.join(__dirname, "cache/history.json");
const OUT = path.join(ROOT, "js/yield-history.js");

function pct(x) {
  return Number.isFinite(x) ? (x * 100).toFixed(2) + "%" : "n/a";
}

function medianValue(rows, field) {
  return S.median(rows.map((r) => r[field]));
}

function bandCounts(rows, valueOf, edges) {
  return edges.slice(0, -1).map((min, i) => {
    const max = edges[i + 1];
    const days = rows.filter((r) => {
      const v = valueOf(r);
      return v >= min && (max === null || v < max);
    }).length;
    return { minPerDay: min, maxPerDay: max, days, share: rows.length ? days / rows.length : NaN };
  });
}

function daysForShare(values, target) {
  const v = values.filter(Number.isFinite).slice().sort((a, b) => b - a);
  const total = v.reduce((a, b) => a + b, 0);
  if (!v.length || total <= 0) return { days: null, share: NaN };
  let acc = 0;
  for (let i = 0; i < v.length; i++) {
    acc += v[i];
    if (acc >= total * target) return { days: i + 1, share: acc / total };
  }
  return { days: v.length, share: acc / total };
}

function percentileRank(values, x) {
  const v = values.filter(Number.isFinite);
  if (!v.length) return NaN;
  return v.filter((y) => y < x).length / v.length;
}

function main() {
  if (!fs.existsSync(CACHE)) {
    throw new Error("No cache/history.json. Run node services/yield-history/fetch.js first.");
  }
  const raw = JSON.parse(fs.readFileSync(CACHE, "utf8"));
  const now = new Date();
  const endBefore = now.toISOString().slice(0, 10);

  const allDaily = SER.dailySeries(raw.gtDaily, raw.llama, raw.feeRate, { endBefore });
  if (allDaily.length < cfg.windowDays) {
    throw new Error("Only " + allDaily.length + " daily rows, need " + cfg.windowDays);
  }
  const daily = allDaily.slice(-cfg.windowDays);

  const latestHour = raw.gtHourly.length ? Number(raw.gtHourly[raw.gtHourly.length - 1][0]) * 1000 : Date.now();
  const hourlyStart = latestHour - cfg.hourlyWindowDays * 86400000;
  const hourly = SER.hourlySeries(raw.gtHourly, raw.llama, raw.feeRate, { startMs: hourlyStart });
  if (hourly.length < 24) {
    throw new Error("Only " + hourly.length + " hourly rows in the window; refetch before building.");
  }

  const realizedApr = daily.map((r) => r.apyBase / 100);
  const proxyApr = daily.map((r) => r.feeYieldBase * 365);
  const feesUsd = daily.map((r) => (r.apyBase / 100 / 365) * r.tvlUsd);
  const latest = daily[daily.length - 1];

  const q75 = S.quantile(proxyApr, 0.75);
  const topQuartile = (r) => r.feeYieldBase * 365 >= q75;
  const after = (field, h) => SER.forwardLogChange(daily, topQuartile, field, h);

  const { corr, logAr1, summary, shareAtLeast, spikeStudy } = S;
  const dailyGrowthCorr = (h) => {
    const a = [];
    const b = [];
    for (let i = 0; i + h < daily.length; i++) {
      a.push(Math.log(daily[i].feeYieldBase));
      b.push(Math.log(daily[i + h].tvlUsd / daily[i].tvlUsd));
    }
    return corr(a, b);
  };
  const dailyGrowthCorrAdj = (h) => {
    const a = [];
    const b = [];
    for (let i = 0; i + h < daily.length; i++) {
      a.push(Math.log(daily[i].feeYieldBase));
      b.push(
        Math.log((daily[i + h].tvlUsd / Math.sqrt(daily[i + h].price)) / (daily[i].tvlUsd / Math.sqrt(daily[i].price)))
      );
    }
    return corr(a, b);
  };

  const hourlyApr = hourly.map((r) => r.aprEq);
  const hourlyYieldAr1 = logAr1(hourly.map((r) => r.feeYield));
  const spikes = spikeStudy(hourly.map((r) => r.volumeUsd), { lookbackHours: 24, threshold: 1 });
  const peakByDay = S.dailyMax(hourly, (r) => r.aprEq);
  const peakValues = [...peakByDay.entries()].filter(([d]) => d < endBefore).map(([, v]) => v);

  const edges = [0, 0.0005, 0.001, 0.002, 0.005, Infinity];
  const feeDays = daysForShare(feesUsd, 0.5);

  const stats = {
    daily: {
      n: daily.length,
      start: daily[0].d,
      end: latest.d,
      realized: summary(realizedApr),
      conservative: summary(proxyApr),
      bands: bandCounts(daily, (r) => r.apyBase / 100 / 365, edges),
      shares: [0.0005, 0.001, 0.002, 0.005].map((t) => ({
        perDay: t,
        apr: t * 365,
        share: shareAtLeast(realizedApr.map((x) => x / 365), t)
      })),
      concentration: { daysForHalf: feeDays.days, halfShare: feeDays.share, n: daily.length },
      current: {
        asOf: latest.d,
        realizedApr: latest.apyBase / 100,
        proxyApr: latest.feeYieldBase * 365,
        percentile: percentileRank(realizedApr, latest.apyBase / 100)
      },
      last7RealizedApr: S.mean(realizedApr.slice(-7))
    },
    hourly: {
      n: hourly.length,
      start: hourly.length ? new Date(hourly[0].t).toISOString() : null,
      end: hourly.length ? new Date(hourly[hourly.length - 1].t).toISOString() : null,
      aprEq: summary(hourlyApr),
      maxAprEq: Math.max.apply(null, hourlyApr),
      yieldHalfLifeHours: hourlyYieldAr1.halfLife,
      yieldPhi: hourlyYieldAr1.phi,
      spikeHalfLifeHours: spikes.halfLifeHours,
      spikeEvents: spikes.events,
      spikeRatios: spikes.ratios,
      dailyPeak: summary(peakValues)
    },
    crowding: {
      yieldHalfLifeDaysRealized: logAr1(realizedApr).halfLife,
      yieldHalfLifeDaysProxy: logAr1(proxyApr).halfLife,
      yieldPhiRealized: logAr1(realizedApr).phi,
      yieldPhiProxy: logAr1(proxyApr).phi,
      tvlGrowthCorr1d: dailyGrowthCorr(1),
      tvlGrowthCorr3d: dailyGrowthCorr(3),
      tvlGrowthCorr7d: dailyGrowthCorr(7),
      adjTvlGrowthCorr7d: dailyGrowthCorrAdj(7),
      afterTopQuartile3d: {
        tvlLog: after("tvlUsd", 3),
        volumeLog: after("volumeUsd", 3),
        yieldLog: after("feeYieldBase", 3)
      },
      medianYieldRatio1d: SER.forwardMedianRatio(daily, topQuartile, "feeYieldBase", 1),
      medianYieldRatio3d: SER.forwardMedianRatio(daily, topQuartile, "feeYieldBase", 3),
      tvlPriceCorr: corr(
        daily.map((r) => Math.log(r.tvlUsd)),
        daily.map((r) => Math.log(r.price))
      )
    },
    method: {
      feeRate: raw.feeRate,
      realized: "DefiLlama apyBase for the pool, already annualized; includes the adaptive fee",
      conservative: "GeckoTerminal daily volume * 0.16% / DefiLlama daily TVL",
      hourlyTvl: "linearly interpolated between daily DefiLlama points; hourly volume is real",
      priceDeflator: cfg.priceDeflator
    }
  };

  const out = {
    schema: cfg.schema,
    generatedAt: new Date().toISOString(),
    cacheFetchedAt: raw.fetchedAt,
    pool: raw.pool,
    window: {
      days: daily.length,
      start: daily[0].d,
      end: latest.d,
      hourlyDays: cfg.hourlyWindowDays,
      hourlyStart: stats.hourly.start,
      hourlyEnd: stats.hourly.end
    },
    sources: {
      geckoterminal: {
        name: "GeckoTerminal API v2",
        url: "https://api.geckoterminal.com/api/v2/networks/solana/pools/" + raw.pool.address + "/ohlcv/hour",
        gives: "hourly and daily volume, price; 180 to 208 days of hourly, 364 days of daily"
      },
      defillama: {
        name: "DefiLlama yields",
        url: "https://yields.llama.fi/chart/" + cfg.defillamaPoolId,
        gives: "daily TVL and reported pool APY"
      }
    },
    daily,
    stats
  };

  fs.writeFileSync(
    OUT,
    "/* Generated by services/yield-history/build.js at " + out.generatedAt + ". Do not edit by hand. */\n" +
      "window.YD_HISTORY = " + JSON.stringify(out, null, 2) + ";\n"
  );

  console.log("Wrote " + path.relative(ROOT, OUT));
  console.log(
    "Daily " + daily.length + " (" + daily[0].d + ".." + latest.d + "), hourly " + hourly.length +
      " (" + stats.hourly.start.slice(0, 13) + ".." + stats.hourly.end.slice(0, 13) + ")"
  );
  console.log(
    "Realized APR p10/p50/p90 " + pct(stats.daily.realized.p10) + " / " + pct(stats.daily.realized.p50) +
      " / " + pct(stats.daily.realized.p90)
  );
  console.log(
    "Proxy APR p10/p50/p90 " + pct(stats.daily.conservative.p10) + " / " + pct(stats.daily.conservative.p50) +
      " / " + pct(stats.daily.conservative.p90)
  );
  console.log("Current realized APR " + pct(stats.daily.current.realizedApr) + " at percentile " + pct(stats.daily.current.percentile));
  console.log("Hourly half-life " + (stats.hourly.yieldHalfLifeHours || NaN).toFixed(2) + "h, spike half-life " + (stats.hourly.spikeHalfLifeHours || NaN).toFixed(2) + "h");
  console.log(
    "Daily half-life realized " + (stats.crowding.yieldHalfLifeDaysRealized || NaN).toFixed(2) + "d, proxy " +
      (stats.crowding.yieldHalfLifeDaysProxy || NaN).toFixed(2) + "d"
  );
  console.log("Median yield ratio after top-quartile day: +1d " + pct(stats.crowding.medianYieldRatio1d) + ", +3d " + pct(stats.crowding.medianYieldRatio3d));
  console.log("Half the fees came from " + feeDays.days + " of " + daily.length + " days");
}

try {
  main();
} catch (e) {
  console.error(e.stack || e.message);
  process.exit(1);
}
