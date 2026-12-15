/* Scanner view model. Pure functions shared by the page and the Node tests.
   No DOM, no network, no clock reads except the explicit now argument. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.YDScannerModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function finite(n) {
    return typeof n === "number" && isFinite(n);
  }

  function fmtUsd(n) {
    if (!finite(n)) return "n/a";
    var abs = Math.abs(n);
    var body;
    if (abs >= 1e9) body = (n / 1e9).toFixed(2) + "B";
    else if (abs >= 1e6) body = (n / 1e6).toFixed(2) + "M";
    else if (abs >= 1e3) body = (n / 1e3).toFixed(1) + "k";
    else if (abs >= 1) body = n.toFixed(2);
    else body = n.toFixed(3);
    return (n < 0 ? "-$" : "$") + body;
  }

  function fmtPct(n, opts) {
    opts = opts || {};
    if (!finite(n)) return "n/a";
    var digits = opts.decimals === undefined ? 1 : opts.decimals;
    var sign = opts.sign && n > 0 ? "+" : "";
    return (n < 0 ? "-" : sign) + Math.abs(n * 100).toFixed(digits) + "%";
  }

  function fmtX(n) {
    if (!finite(n)) return "n/a";
    return n.toFixed(2) + "x";
  }

  function fmtNum(n, digits) {
    if (!finite(n)) return "n/a";
    return n.toFixed(digits === undefined ? 1 : digits);
  }

  function fmtFeeTier(n) {
    if (!finite(n)) return "n/a";
    var pct = n * 100;
    return pct.toFixed(pct < 0.1 ? 3 : 2) + "%";
  }

  function trendLabel(flag) {
    if (flag === "dying") return "Dying";
    if (flag === "crash") return "Crash";
    if (flag === "falling") return "Falling";
    if (flag === "up") return "Up";
    if (flag === "flat") return "Flat";
    return "Unknown";
  }

  function trendTone(flag) {
    if (flag === "dying") return "good";
    if (flag === "crash") return "crit";
    if (flag === "falling") return "warn";
    if (flag === "up") return "blue";
    return "muted";
  }

  function fundingTone(apr) {
    if (!finite(apr)) return "muted";
    if (apr < -0.15) return "crit";
    if (apr < 0) return "warn";
    if (apr > 0) return "good";
    return "muted";
  }

  function sortValue(row, key) {
    if (!row) return null;
    if (key === "score") return row.pool && finite(row.pool.score) ? row.pool.score : null;
    if (key === "feeApr") return row.pool && finite(row.pool.feeApr) ? row.pool.feeApr : null;
    if (key === "tvl") return row.pool && finite(row.pool.tvlUsd) ? row.pool.tvlUsd : null;
    if (key === "volume") return row.pool && finite(row.pool.volume24hUsd) ? row.pool.volume24hUsd : null;
    if (key === "change7d") return row.trend && finite(row.trend.change7d) ? row.trend.change7d : null;
    if (key === "change30d") return row.trend && finite(row.trend.change30d) ? row.trend.change30d : null;
    if (key === "change90d") return row.trend && finite(row.trend.change90d) ? row.trend.change90d : null;
    if (key === "drawdown") return row.trend && finite(row.trend.drawdown90d) ? row.trend.drawdown90d : null;
    if (key === "belowAth") return row.ath && finite(row.ath.belowAth) ? row.ath.belowAth : null;
    if (key === "athAge") return row.ath && finite(row.ath.ageDays) ? row.ath.ageDays : null;
    if (key === "funding") return row.hl && finite(row.hl.fundingApr) ? row.hl.fundingApr : null;
    if (key === "oi") return row.hl && finite(row.hl.openInterestUsd) ? row.hl.openInterestUsd : null;
    if (key === "vol30d") return row.trend && finite(row.trend.vol30d) ? row.trend.vol30d : null;
    return null;
  }

  /* The full dying screen lives in row.screen; the old trend flag is the
     fallback for an older snapshot. */
  function isDying(row) {
    if (!row) return false;
    if (row.screen) return row.screen.dying === true;
    return !!(row.trend && row.trend.flag === "dying");
  }

  function sortRows(rows, key, dir) {
    var list = (rows || []).slice();
    var sign = dir === "asc" ? 1 : -1;
    list.sort(function (a, b) {
      var av = sortValue(a, key);
      var bv = sortValue(b, key);
      if (av === null && bv === null) return (a.rank || 0) - (b.rank || 0);
      if (av === null) return 1;
      if (bv === null) return -1;
      if (av === bv) return (a.rank || 0) - (b.rank || 0);
      return (av - bv) * sign;
    });
    return list;
  }

  function applyFilters(rows, opts) {
    opts = opts || {};
    var minTvl = finite(opts.minTvl) ? opts.minTvl : 0;
    var list = (rows || []).filter(function (row) {
      if (!row || !row.pool || !finite(row.pool.tvlUsd)) return false;
      if (row.pool.tvlUsd < minTvl) return false;
      if (opts.dyingOnly && !isDying(row)) return false;
      return true;
    });
    return sortRows(list, opts.sortKey || "score", opts.sortDir || "desc");
  }

  function referenceRows(rows) {
    return (rows || []).filter(function (row) {
      return row && row.flags && row.flags.indexOf("reference") >= 0;
    });
  }

  function summary(rows) {
    var list = rows || [];
    var tokens = {};
    var dyingTokens = {};
    var dying = 0;
    var best = null;
    list.forEach(function (row) {
      if (!row) return;
      tokens[row.token] = true;
      if (isDying(row)) {
        dying += 1;
        dyingTokens[row.token] = true;
      }
      if (!best || (row.pool && row.pool.score > best.pool.score)) best = row;
    });
    return {
      rows: list.length,
      tokens: Object.keys(tokens).length,
      dying: dying,
      dyingTokens: Object.keys(dyingTokens).length,
      best: best
    };
  }

  function trendSentence(row) {
    if (!row.trend) return row.token + " has no candle history, so the price trend is unknown.";
    var t = row.trend;
    if (t.flag === "unknown") {
      return row.token + " has only " + (t.samples || 0) + " daily candles, too short for the 90d/30d trend.";
    }
    var highLabel = t.samples && t.samples < 90 ? " from its " + t.samples + "-day high" : " from its 90d high";
    var head = row.token + " is " + fmtPct(t.drawdown90d, { sign: true }) +
      highLabel + ", " + fmtPct(t.change30d, { sign: true }) + " over 30d";
    if (finite(t.change90d)) head += ", " + fmtPct(t.change90d, { sign: true }) + " over 90d";
    head += " and " + fmtPct(t.change7d, { sign: true }) + " over 7d";
    if (t.flag === "dying") return head + ", a slow bleed that passes the dying screen.";
    if (t.flag === "crash") return head + ", a 7d crash outside the dying screen.";
    if (t.flag === "falling") return head + ", falling.";
    if (t.flag === "up") return head + ", still rising.";
    if (t.flag === "flat") return head + ", flat over 30d.";
    return head + ".";
  }

  function memeSentence(row) {
    var meme = row.meme || {};
    if (meme.isMeme === true && meme.source === "override") {
      return "Meme status comes from the config override list.";
    }
    if (meme.isMeme === true && meme.source === "coingecko") {
      var cats = Array.isArray(meme.categories) && meme.categories.length
        ? " (" + meme.categories.join(", ") + ")"
        : "";
      return "CoinGecko classifies it as a meme" + cats + ".";
    }
    if (meme.isMeme === false) return "It is not a meme, so it is not a dying candidate.";
    return "Meme status is unknown; CoinGecko did not answer or had no matching coin.";
  }

  function athSentence(row) {
    if (!row.ath) return "The all-time high is unavailable, so the peak test is unknown.";
    var age = finite(row.ath.ageDays) ? Math.round(row.ath.ageDays) + " days ago" : "at an unknown date";
    return "All-time high " + fmtUsd(row.ath.usd) + " (" + age + "), " +
      fmtPct(row.ath.belowAth, { sign: true }) + " from it on the HL mark.";
  }

  function screenSentence(row) {
    var screen = row.screen;
    if (!screen) return "";
    if (screen.status === "yes") {
      return "It passes the dying screen: old deep peak, down over 90d, no fresh 7d crash.";
    }
    if (screen.status === "unknown") {
      return "The dying screen is unknown: " + (screen.reasons || []).join("; ") + ".";
    }
    return "It is a meme but outside the dying screen: " + (screen.reasons || []).join("; ") + ".";
  }

  function fundingSentence(row) {
    var apr = row.hl ? row.hl.fundingApr : null;
    if (!finite(apr)) return "Funding was not sourced.";
    if (apr < 0) return "Funding is " + fmtPct(apr, { sign: true }) + " APR, so the short pays the carry.";
    if (apr > 0) return "Funding is " + fmtPct(apr, { sign: true }) + " APR, so the short is paid to hold.";
    return "Funding is flat.";
  }

  function riskSentence(row) {
    var risk = row.risk || {};
    var vol = row.trend ? row.trend.vol30d : null;
    if (risk.leverageAvailable === false) {
      return "Hyperliquid max leverage is " + (row.hl && row.hl.maxLeverage ? row.hl.maxLeverage + "x" : "unknown") +
        ", so a 3x short is not available on this market.";
    }
    if (!finite(vol)) return "30d volatility is unavailable, so the liquidation buffer is not sized.";
    var maxLev = risk.maxLeverage || (row.hl && row.hl.maxLeverage) || "?";
    var s = "30d vol is " + fmtPct(vol) + " and a 3x short liquidates at " +
      fmtPct(risk.liquidationDistance, { sign: true }) +
      " with " + fmtPct(risk.maintenanceMargin) + " MMR (HL " + maxLev + "x max).";
    if (finite(risk.bufferSigmas)) s += " That wall is " + fmtNum(risk.bufferSigmas, 1) + " daily sigmas away";
    if (finite(risk.move2sigma1d)) s += "; a 2-sigma day is " + fmtPct(risk.move2sigma1d, { sign: true }) + ".";
    else s += ".";
    return s;
  }

  function why(row) {
    if (!row || !row.pool) return "";
    var parts = [];
    parts.push("Score " + fmtX(row.pool.score) + ": " + fmtUsd(row.pool.volume24hUsd) +
      " traded against " + fmtUsd(row.pool.tvlUsd) + " TVL in 24h.");
    if (finite(row.pool.priceRatioVsHl)) {
      parts.push("Pool price is " + fmtNum(row.pool.priceRatioVsHl, 2) + "x the HL mark.");
    }
    if (finite(row.pool.feeApr)) {
      parts.push("The " + fmtFeeTier(row.pool.feeTier) + " fee tier implies " +
        fmtPct(row.pool.feeApr) + " APR pool-wide before IL and our share.");
    } else {
      parts.push("The fee tier was not sourced, so the implied fee APR is not computed.");
    }
    parts.push(memeSentence(row));
    parts.push(athSentence(row));
    parts.push(trendSentence(row));
    var screenText = screenSentence(row);
    if (screenText) parts.push(screenText);
    parts.push(fundingSentence(row));
    parts.push(riskSentence(row));
    if (row.hl && finite(row.hl.openInterestUsd) && row.pool.tvlUsd > 0) {
      var cover = row.hl.openInterestUsd / row.pool.tvlUsd;
      parts.push("HL open interest is " + fmtUsd(row.hl.openInterestUsd) + ", about " +
        fmtNum(cover, 1) + "x the pool TVL.");
    }
    parts.push("Liquidity basis is total TVL; in-range USD is not available from the free APIs.");
    return parts.join(" ");
  }

  function formatAthDate(iso) {
    if (!iso) return "n/a";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "n/a";
    return d.toISOString().slice(0, 10);
  }

  function formatSnapshotTime(iso) {
    if (!iso) return "no snapshot";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "no snapshot";
    return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  }

  function freshness(generatedAt, now) {
    var at = Date.parse(generatedAt);
    if (!isFinite(at)) return "missing";
    var age = Math.max(0, (now || Date.now()) - at);
    if (age <= 24 * 3600 * 1000) return "fresh";
    if (age <= 72 * 3600 * 1000) return "stale";
    return "old";
  }

  return {
    fmtUsd: fmtUsd,
    fmtPct: fmtPct,
    fmtX: fmtX,
    fmtNum: fmtNum,
    fmtFeeTier: fmtFeeTier,
    trendLabel: trendLabel,
    trendTone: trendTone,
    fundingTone: fundingTone,
    sortValue: sortValue,
    sortRows: sortRows,
    applyFilters: applyFilters,
    referenceRows: referenceRows,
    summary: summary,
    isDying: isDying,
    why: why,
    formatAthDate: formatAthDate,
    formatSnapshotTime: formatSnapshotTime,
    freshness: freshness
  };
});
