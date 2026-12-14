# scanner

Finds the next pools for the hedged-LP strategy: concentrated Solana liquidity
for a token that also has a Hyperliquid perp, ranked by 24h volume against the
money locked in the pool.

The strategy pays when a lot of volume trades through a small amount of
liquidity, and when the token is slowly dying: the LP collects fees while the
perp short gains. The screen makes both halves visible.

No key, no wallet, no account address. Public endpoints only.

## Universe and filters

1. **Hyperliquid listed.** `metaAndAssetCtxs` gives the perp universe, mark,
   current funding, open interest, 24h volume and max leverage. Delisted markets
   are dropped. The default floor is $50k of 24h HL volume and positive open
   interest.
2. **Solana concentrated pools.** DexScreener search finds the token, then the
   Orca, Raydium CLMM and Meteora DLMM APIs confirm the pool and supply the fee
   tier. A Raydium standard AMM is not a concentrated pool and is excluded.
3. **Token identity.** A symbol search is polluted by copy tokens: a search for
   `SOL` returns fake mints quoting billions in TVL. The scanner anchors the
   token on the Hyperliquid mark. A mint is kept only when its deepest pool
   trades within 5x of the perp price, and the most 24h volume wins among the
   matches. `FARTCOIN` is pinned to the known mint in `config.json`.
4. **Pool floors.** TVL at or above `filters.minPoolTvlUsd` ($100k), 24h volume
   at least $10k, and volume / TVL at most 50x. A row above 50x is treated as
   wash-looking and excluded.

## Columns and scoring

- **Liquidity.** Total pool TVL, labelled `TVL` in the table. The free APIs do
  not expose in-range liquidity in USD. Orca returns an active-liquidity
  integer, but converting it to dollars without tick arrays is not honest: the
  naive `2 * L * sqrt(P)` conversion can exceed the pool's own TVL, and it did
  by 1.4x to 9x on the pools tested. TVL is the documented fallback.
- **Vol / liq (score).** 24h volume / TVL. The table is sorted by it.
- **Implied fee APR.** `volume * fee tier / TVL * 365`. This is pool-wide and
  before IL. It is not our concentrated share and it is not a net number.
- **Trend.** Hyperliquid daily candles over 90 days: 7d and 30d change,
  drawdown from the 90d high, and 30d realised volatility. `dying` means down
  at least 10% over 30d, at least 20% below the 90d high, and not a 40%+ 7d
  crash. `crash`, `falling`, `flat`, `up` and `unknown` are the other flags.
- **Risk.** HL open interest in USD (open interest is in base units), max
  leverage, 30d vol, and a 3x short's liquidation distance. The default
  maintenance is 16.7% from the backtest, so the wall sits at
  `1/3 - 0.167 = 16.3%` above entry. The page also shows how many daily sigmas
  away that wall is and the size of a 2-sigma day.

## Commands

```bash
# from the repo root
node services/scanner/scan.js                 # fetch, score, write
node services/scanner/scan.js --dry-run       # print a summary, write nothing
node services/scanner/scan.js --limit 20      # top 20 HL perps by 24h volume
node services/scanner/scan.js --token FARTCOIN --no-cache
node services/scanner/scan.js --fixture services/scanner/test/fixtures --dry-run
node services/scanner/test/scanner.test.js    # gate tests, no network
node services/scanner/test/eval-live.js       # live lane, network required
```

`scan.js` writes:

- `js/scanner-data.js`: the script the static page loads. Commit it.
- `data/scanner-snapshot.json`: the audit copy. Unignored so the snapshot is
  reviewable in the repo.

Both writes are atomic. A failed request is recorded and skipped; one bad token
cannot stop the run. A failed pool API falls back to DexScreener TVL and volume
with a missing fee tier, visibly labelled.

## Sources

| Source | Endpoint | Fields | Auth |
|---|---|---|---|
| Hyperliquid info | `POST https://api.hyperliquid.xyz/info` `metaAndAssetCtxs` | mark, funding, OI, 24h volume, max leverage, delisted flag | none |
| Hyperliquid info | `POST .../info` `candleSnapshot`, 1d, 90d | trend and 30d realised vol | none |
| DexScreener | `GET https://api.dexscreener.com/latest/dex/search?q=SYMBOL` | Solana pool identity, price, TVL, 24h volume | none |
| Orca | `GET https://api.orca.so/v2/solana/pools/{address}` | fee tier, TVL, 24h volume | none |
| Raydium | `GET https://api-v3.raydium.io/pools/info/ids?ids={address}` | CLMM type, fee tier, TVL, 24h volume | none |
| Meteora | `GET https://dlmm.datapi.meteora.ag/pools/{address}` | base + dynamic fee, TVL, 24h volume | none |

The collector throttles by host, retries once on 429/5xx, times out at 10s,
caps response size, and caches successful responses on disk. The cache lives in
`services/scanner/.cache/` and is gitignored. `--no-cache` bypasses it.

## What is sourced, what is modelled

- Sourced: HL marks, funding, OI, perp volume, max leverage, daily candles;
  pool identity, TVL, 24h volume, fee tier.
- Computed: score, implied fee APR, 7d/30d change, drawdown, realised vol,
  trend flag, liquidation distance and sigma buffer.
- Not sourced: in-range liquidity in USD. TVL is used and labelled on every
  row. The scanner does not model our concentrated fee share, LVR, IL, range
  policy or a net APR. Those remain Phase 1/2 work.
- The fee APR is pool-wide and is an upper bound for a concentrated position.

## Tests

`test/scanner.test.js` is the gate suite. It uses committed fixtures and no
network:

- HL meta parsing, delisted filtering, OI USD and funding annualisation.
- Trend metrics and the dying/crash/falling/up/flat classes.
- Score and fee APR arithmetic.
- 3x liquidation distance and sigma buffer.
- Token identity anchored on the HL mark, including a same-symbol copy.
- Reversed SOL/token pair normalisation.
- Orca, Raydium and Meteora fee parsing.
- The full fixture refresh: rows, filters, reference flags, excluded reasons.
- A failed DEX API falling back to DexScreener with a missing fee tier.
- Generated script round trip and the offline CLI.

`test/make-fixtures.js` regenerates the committed fixtures. It is a dev tool,
not part of the test path.

The page model is tested in `tests/scanner-model.test.js`. The page integrity
and headless render suites include `scanner.html`.

`test/eval-live.js` is the live lane. It runs the full universe with no cache
and fails if the screen is empty, a source error is recorded, the snapshot is
not fresh, the FARTCOIN reference row is missing or on the wrong mint, the
score or fee APR arithmetic is broken, fewer than 5 rows survive, or the fee
tier is missing on more than half the rows. Warnings are printed, not hidden.
