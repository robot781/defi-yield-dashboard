# Historical data for the Orca FARTCOIN/SOL pool

Tested on 2026-12-12 against the live pool
`Tuy6gMupGQN7wCZ8rVP1EuLRYB132VSo9Smy4AJvQgn` (Orca, FARTCOIN/SOL).
Every row below is the result of a real request, not a reading of the docs.
The question this answers: **can we get hourly TVL and liquidity history for
free, or only volume?**

## Short answer

- Hourly **volume and price**: yes, 208 days from GeckoTerminal, keyless.
- Daily **TVL**: yes, DefiLlama, with gaps.
- Hourly **TVL or liquidity**: **no free source found.** GeckoTerminal and
  DexPaprika serve OHLCV only. DefiLlama's hourly chart is paid. Orca serves the
  current state and rolling 24h/7d/30d windows, not history. Dune, Birdeye and
  Helius need keys, and Dune has no pool-state table. Bitquery sells the archive.
  The public Solana RPC has old blocks but not old account state.
- The pool's own cumulative `feeGrowthGlobal` counters are in the current Orca
  response, so a collector started now gets exact fees between samples without
  trusting anyone's 24h window.

**Recommendation: start collecting the pool ourselves, yes.** Every day not
collected is a day that cannot be recovered for free later. The script is
`scripts/collect_pool_snapshots.py`, one keyless request every 10 minutes into
SQLite. Do not schedule it from this repo; start it in a terminal.

## Source table

| Source | What it gives this pool | Granularity | How far back | Key / cost | Tested result |
|---|---|---|---|---|---|
| GeckoTerminal v2 | OHLCV: volume and price; current TVL, h1/h6/h24 volume and trade counts | 1h, 1d (also minute) | 4,996 hourly rows, 2026-05-18..2026-12-12; 364 daily rows, 2025-12-14..2026-12-12 | None, 30 calls/min documented | HTTP 200. 401 beyond the cap. Occasional 429 under rapid paging, retry works |
| DefiLlama yields | Daily `tvlUsd`, `apyBase`, `apyBase7d` for this exact pool | 1 day | 259 rows, 2025-11-26..2026-12-12, with gaps | None | HTTP 200. Hourly chart HTTP 403 "you need to pay for premium access" |
| Orca API v2 | Current pool state: TVL, token balances, active `liquidity`, tick, sqrt price, `feeGrowthGlobalA/B`, rolling 24h/7d/30d volume, fees and yield, `priceHistory7d` (14 points) | Snapshot; rolling windows | Current only | None | HTTP 200. `/positions`, `/stats`, `/history` return 404 |
| Solana public RPC | Current Whirlpool account (base64), tx signatures, blocks | Slot | Blocks back at least 100M slots (~13 months); signatures paginate | None | `getAccountInfo` 200, `getBlock` 200 at slot-100M, `getSignaturesForAddress` 1000 rows |
| DexPaprika | Pool details with current reserves; OHLCV | 1h keyless | Keyless 24h; free key 7d | None / free key | Pool 200. 30d OHLCV 403 `plan_required` |
| DexScreener | Current pool TVL, volume, price change | Snapshot | None | None | Already used by `services/market-data` |
| Birdeye | Would need a key even for a trial | n/a | n/a | API key | HTTP 401 `Unauthorized` |
| Dune | No pool-state snapshot table; `dex_solana.trades` only | n/a | n/a | API key, free credits | HTTP 401 `invalid API Key` |
| Helius | RPC with more history | n/a | n/a | API key | HTTP 401 |
| Bitquery | Orca Whirlpool reserve changes with USD amounts, 12 months | Per reserve change | 12 months | Paid archive add-on (about $300-500/mo for Solana history per public pricing) | Not tested, no key |
| Flipside | Docs describe `solana.defi.fact_swaps`, no liquidity snapshot table | n/a | n/a | n/a | Host unreachable from here; product API reported retired in July 2025, sources conflict |

## What each source actually returned

### GeckoTerminal

Pool endpoint:

```
GET https://api.geckoterminal.com/api/v2/networks/solana/pools/<pool>
```

Returned the pool, `reserve_in_usd: 407188.84`, `volume_usd.h24: 63411.76`,
`pool_created_at: 2025-06-03`, and `pool_fee_percentage: null`.

OHLCV:

```
GET .../pools/<pool>/ohlcv/hour?aggregate=1&limit=1000&currency=usd
```

The hourly series is the strongest free history. Four pages of 1,000 candles
gave 4,996 rows from 2026-05-18T01:00Z to 2026-12-12T04:00Z with no gaps.
The fifth page returned HTTP 401: "You can only access data from the past 180
days with Public API." Note the API lets a 1,000-candle page cross its own cap
(that is how 208 days came back); it refuses the next page. Daily paged to
2025-12-14, 364 rows, then the same 401.

The 1,000 hourly rows per page cap is the hard limit. Rate limiting is real:
a burst of pages with 3-second spacing drew HTTP 429 twice. Waiting 30 to 45
seconds and retrying worked every time. The documented free limit is 30
calls/min, but the practical budget on this connection was lower, so
`services/yield-history/fetch.js` backs off on 429 and stops on 401.

Quality check: the sum of the 24 hourly volumes equals the daily volume row for
the same UTC day, ratio 1.0000 at p10 and p90. The two endpoints agree exactly.

### DefiLlama

```
GET https://yields.llama.fi/chart/c77ca0bf-41cd-48d9-8b25-9804ee98b142
```

259 rows, one every 24 hours plus a few minutes, from 2025-11-26T21:02Z. Rows
carry `tvlUsd`, `apyBase`, `apyBase7d`, `il7d`. The series has five gaps over
30 hours: 33h, 416h, **2584h (2026-01-06 to 2026-04-23)**, 56h and 32h. The last
90 days are dense enough for a 90-day study (90 rows, zero missing days).

The hourly endpoint `GET https://yields.llama.fi/chartHourly/<pool-id>` returns
HTTP 403 with "you need to pay for premium access". The daily endpoint ignores
a `period=hour` query and keeps returning daily rows.

Cross-check that matters: DefiLlama's `apyBase` tracks our
volume times fee rate within the same day (correlation 0.893 on 240 overlapping
days). The implied fee rate is not the pool's base 0.16%: median 0.176%, p10
0.162%, p90 0.209%. The Orca API's own 24h stats agree: $114.41 fees on $63,392
volume is 0.1805%. The base fee rate is a lower bound; the adaptive fee adds a
variable component that is paid to LPs. The dashboard's existing 8.8% pool-wide
APR uses the base rate, so it understates realized fees by roughly 10%.

### Orca

```
GET https://api.orca.so/v2/solana/pools/<pool>
```

HTTP 200 with the full current account: `feeRate: 1600` (0.16%),
`protocolFeeRate: 1300`, `liquidity: 5026325825230`, `tickCurrentIndex: 219`,
`sqrtPrice`, `tokenBalanceA`, `tokenBalanceB`, `tvlUsdc: 406523.32`,
`feeGrowthGlobalA`, `feeGrowthGlobalB`, `stats.24h/7d/30d`, `adaptiveFee`,
`priceHistory7d`. No key. No historical values.

`/positions`, `/stats` and `/history` on the same pool all returned 404, so
there is no hidden history endpoint on the public API. The 7-day price trail is
14 points every 12 hours, with no timestamps, volume or fees.

### Solana public RPC

`getAccountInfo` on the Whirlpool account returns the same state in base64, with
the current slot. Useful as an independent fallback for the collector.

`getBlock` succeeded at `slot - 100,000,000` (blockTime 2025-11-16), so the
public node keeps a deep block history. That does **not** give historical
account state: `getAccountInfo` has no slot parameter, and rebuilding the
Whirlpool from all swaps and liquidity changes is not a collector. Treat the
RPC as a current-state fallback and a way to cross-check the API.

`getSignaturesForAddress` for this pool returned 1,000 signatures covering only
3.5 hours, which shows how busy the pool is and how expensive a replay backfill
would be.

### Sources that did not pass

- **Birdeye**: HTTP 401 without a key. Free tier exists but requires signup.
- **Dune**: HTTP 401 `invalid API Key`. Public docs and catalog searches show
  `dex_solana.trades` (swaps) but no pool reserve snapshot table. Anyone who
  needs liquidity on Dune rebuilds it from pool-init instructions and date
  spines, and still has no USD value.
- **Helius**: HTTP 401 without a key.
- **Bitquery**: the Orca Whirlpool dataset has reserve changes with USD values,
  which is exactly the missing hourly TVL. Its archive is a paid add-on; public
  pricing puts Solana history in the hundreds of dollars per month. Not worth it
  for this dashboard now.
- **Flipside**: the API host did not resolve from this machine. Public write-ups
  conflict on whether the API was retired in July 2025. No liquidity snapshot
  table was documented either way.
- **DexPaprika**: keyless OHLCV only covers 24 hours; a free key covers 7 days;
  no TVL history endpoint.

## What the free data supports, and what it does not

Supported with real values:

- Daily fee yield for 90 completed days, both as DefiLlama's realized APY and as
  a conservative `volume * 0.16% / TVL` proxy.
- Hourly fee yield proxy for 90 days: real hourly volume, TVL linearly
  interpolated between the daily DefiLlama points. The hourly volume is real;
  the hourly TVL is not.
- Wave decay at hourly and daily resolution, and the response of TVL to yield.

Not supported:

- True hourly TVL or active liquidity for any past date.
- Separating liquidity flow from price: over the last 90 days, log TVL and log
  FART price correlate at 0.997. FART fell 60% and TVL fell 57%. Daily TVL is
  mostly a price mark, so a "TVL flowed in after a yield spike" test is below
  the noise. This is the strongest argument for the collector.
- Our position's share of pool fees. That needs the position NFT and the tick
  range, which this study does not touch.

## Regime note

The 90-day window is the recent, calm regime: median TVL about $886k, FART down
60%, and realized fee yield below 0.6% per day on every one of the 90 days. The
pool's earlier life was different. The full DefiLlama series peaks at 1,118%
APY (3.06% per day) on 2025-12-09 at about $21k TVL; that row predates
GeckoTerminal daily volume, so it has no independent volume check. Among days
that do have volume, the peak is 891% APY (2.44% per day) on 2026-01-05 at about
$12k TVL. The busiest hour in the 208-day hourly series annualizes to 1,147%
(2026-06-15). A 90-day median is a current-regime number, not a lifetime
average. Every number on the page names its window for that reason.

The TVL response is weak rather than zero: correlation between log fee yield
and log TVL growth is -0.01 at one day, 0.11 at three days and 0.11 at seven
days. The median TVL change over three days after a top-quartile yield day is
+1.3%, while volume and yield fall 33% and 34%. A flow signal of that size is
inside the price noise, so this study does not claim one.

## Recommendation

**Collect, yes.** Run `python scripts/collect_pool_snapshots.py` every 10
minutes. It writes one row per sample to `data/pool-snapshots.db`:

- observed time, slot, pool update time
- TVL, price, active `liquidity`, current tick, sqrt price
- both token balances and both cumulative `feeGrowthGlobal` counters
- Orca's rolling 24h volume, fees and yield

Why these fields:

- `feeGrowthGlobal` is cumulative and monotonic. Two samples bound the exact
  fees earned in between, independent of any vendor's rolling window.
- Active `liquidity` and the tick give in-range liquidity at the current price,
  and show when LPs enter or leave, separately from price.
- 10 minutes is fine at the current $60k daily volume and catches most news
  bursts; one request per sample is cheap.

Do not pay for Dune or Bitquery yet. If the question later becomes "what did
hourly TVL look like before December 2026", the only free answer is that we did
not collect it. The paid archive is the fallback.

## Reproduce

```bash
node services/yield-history/fetch.js    # GeckoTerminal + DefiLlama into cache/
node services/yield-history/build.js    # computes stats, writes js/yield-history.js
node services/yield-history/test/stats.test.js
node services/yield-history/test/series.test.js
node services/yield-history/test/output.test.js

python scripts/collect_pool_snapshots.py --once
python -m unittest scripts/test_collect_pool_snapshots.py
```

## Links

- [GeckoTerminal API guide](https://apiguide.geckoterminal.com/llms-full.txt)
- [DefiLlama yields API](https://defillama.com/docs/api)
- [Orca API overview](https://docs.orca.so/api-reference/overview)
- [DexPaprika docs](https://docs.dexpaprika.com/llms-full.txt)
- [Dune Solana DEX data](https://dune.mintlify.app/data-catalog/curated/dex-trades/overview)
- [Bitquery Orca Whirlpool dataset](https://bitquery.io/datastore/datasets/orca-whirlpool)
- [Flipside SDK](https://github.com/FlipsideCrypto/sdk)
