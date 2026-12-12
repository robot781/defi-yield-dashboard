"use strict";

/* Fetch the history needed for the fee-yield study into cache/history.json.
   Two free, keyless sources:
     GeckoTerminal  hourly and daily pool OHLCV (volume, price)
     DefiLlama      daily pool TVL and reported APY
   The cache is ignored by git. build.js reads it and writes js/yield-history.js.
   Run: node services/yield-history/fetch.js */

const fs = require("fs");
const path = require("path");
const cfg = require("./config.json");

const CACHE = path.join(__dirname, "cache");
const OUT = path.join(CACHE, "history.json");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function log(msg) {
  process.stdout.write(msg + "\n");
}

async function getJson(url, label) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const t0 = Date.now();
    let res;
    try {
      res = await fetch(url, {
        headers: { accept: "application/json", "user-agent": "yield-desk-history/1.0" }
      });
    } catch (e) {
      log(`  ${label}: network error ${e.message}`);
      await sleep(5000);
      continue;
    }
    if (res.status === 429) {
      const wait = 30000 + attempt * 15000;
      log(`  ${label}: HTTP 429, waiting ${Math.round(wait / 1000)}s`);
      await sleep(wait);
      continue;
    }
    const text = await res.text();
    if (res.status === 401) {
      log(`  ${label}: HTTP 401, past the free history cap`);
      return { status: 401, json: null };
    }
    if (res.status !== 200) {
      log(`  ${label}: HTTP ${res.status} ${text.slice(0, 160)}`);
      await sleep(5000);
      continue;
    }
    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      log(`  ${label}: bad JSON (${text.slice(0, 80)})`);
      await sleep(5000);
      continue;
    }
    log(`  ${label}: HTTP 200 ${text.length}B ${Date.now() - t0}ms`);
    return { status: 200, json };
  }
  throw new Error(label + ": gave up after retries");
}

async function gtOhlcv(timeframe, before, limit) {
  const base = cfg.sources.geckoterminal + "/networks/solana/pools/" + cfg.pool.address + "/ohlcv/" + timeframe;
  const query = `?aggregate=1&limit=${limit || 1000}&currency=usd` + (before ? `&before_timestamp=${before}` : "");
  const r = await getJson(base + query, "geckoterminal " + timeframe + (before ? " before " + before : ""));
  if (r.status !== 200) return [];
  const list = r.json && r.json.data && r.json.data.attributes && r.json.data.attributes.ohlcv_list;
  return Array.isArray(list) ? list : [];
}

async function main() {
  fs.mkdirSync(CACHE, { recursive: true });
  const startedAt = new Date().toISOString();
  log("Fetching GeckoTerminal daily");
  const gtDaily = await gtOhlcv("day", null, 1000);
  if (!gtDaily.length) throw new Error("GeckoTerminal daily returned no rows");
  await sleep(3000);

  log("Fetching GeckoTerminal hourly");
  const needMs = (cfg.hourlyWindowDays + 16) * 86400000;
  const oldest = Date.now() - needMs;
  const hourly = new Map();
  let before = null;
  for (let page = 0; page < 8; page++) {
    const list = await gtOhlcv("hour", before, 1000);
    if (!list.length) break;
    let min = Infinity;
    for (const row of list) {
      hourly.set(row[0], row);
      if (row[0] < min) min = row[0];
    }
    log(`  page ${page}: ${list.length} rows, oldest ${new Date(min * 1000).toISOString()}, total ${hourly.size}`);
    if (min * 1000 <= oldest) break;
    if (before !== null && min === before) break;
    before = min;
    await sleep(3000);
  }
  const gtHourly = [...hourly.values()].sort((a, b) => a[0] - b[0]);

  log("Fetching DefiLlama chart");
  const chartUrl = cfg.sources.defillama + "/chart/" + cfg.defillamaPoolId;
  const chart = await getJson(chartUrl, "defillama chart");
  if (chart.status !== 200 || !chart.json || !Array.isArray(chart.json.data)) {
    throw new Error("DefiLlama chart did not return data");
  }

  const payload = {
    schema: "yd.yield-history-cache/1",
    fetchedAt: startedAt,
    finishedAt: new Date().toISOString(),
    pool: cfg.pool,
    feeRate: cfg.feeRate,
    gtDaily,
    gtHourly,
    llama: chart.json.data
  };
  fs.writeFileSync(OUT, JSON.stringify(payload));
  log(`Wrote ${path.relative(process.cwd(), OUT)}: ${gtDaily.length} daily, ${gtHourly.length} hourly, ${chart.json.data.length} DefiLlama rows`);
  log(`Hourly span ${new Date(gtHourly[0][0] * 1000).toISOString()} .. ${new Date(gtHourly[gtHourly.length - 1][0] * 1000).toISOString()}`);
}

main().catch((e) => {
  console.error(e.stack || e.message);
  process.exit(1);
});
