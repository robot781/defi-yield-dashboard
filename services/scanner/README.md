# scanner

Finds the next pools for the hedged-LP strategy: concentrated Solana liquidity
for a token that also has a Hyperliquid perp, ranked by 24h volume against the
money locked in the pool.

The strategy pays when a lot of volume trades through a small amount of
liquidity, and when a meme token is slowly dying: its peak is long gone, it is
still bleeding over 90 days, and the LP collects fees while the perp short
gains. Tokens with a real product (BTC, ETH, SOL, PUMP, MET, JUP, PYTH, NEAR,
RENDER, MORPHO, STRK, LIT, 2Z, CC, ME, SKR, HYPE and similar) are not
candidates, however deep their drawdown looks. The screen makes both halves
visible.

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
   `SOL` returns fake mints quoting billions in TVL, and HBAR and KAS copies
   traded at 0.25x and 0.50x of the perp. The scanner anchors the token on the
   Hyperliquid mark. A mint is kept only when its highest-volume pool trades
   within 0.8x to 1.25x of the perp price. Tight 0.9x to 1.1x matches come
   first, then the most 24h volume, then price closeness. `FARTCOIN` is pinned
   to the known mint in `config.json`. Every row shows its price ratio against
   the HL mark in the expanded view.
4. **Meme only.** CoinGecko `/coins/{id}` supplies `categories`; any category
   containing `Meme` (case-insensitive, so `Solana Meme` and `AI Meme` count)
   classifies the token. The config has an explicit list in both directions:
   `meme.memeOverrides` pins tokens CoinGecko could mistag, and
   `meme.notMemeOverrides` pins the product tokens that must never be
   candidates. A non-meme is excluded with reason `not a meme`, once per token,
   and never reaches the candle or pool calls. The pinned FARTCOIN reference is
   kept even if CoinGecko fails.
5. **All-time high.** The same CoinGecko response supplies `market_data.ath.usd`
   and `market_data.ath_date.usd`. The discount is computed against the HL mark
   (USD against USD) and the ATH date is stored per token in `snapshot.tokens`.
   If CoinGecko fails or returns no exact ticker, the token is marked unknown
   and excluded with a warning; nothing is guessed.
6. **Pool floors.** TVL at or above `filters.minPoolTvlUsd` ($100k), 24h volume
   at least $10k, and volume / TVL at most 50x. A row above 50x is treated as
   wash-looking and excluded. Pools already below the DexScreener floors are
   dropped before the per-token pool cap, so a sub-floor pool with a noisy
   ratio cannot take a slot from a real one. The DEX API gets the final word on
   TVL and volume after enrichment.

## Columns and scoring

- **Liquidity.** Total pool TVL, labelled `TVL` in the table. The free APIs do
  not expose in-range liquidity in USD. Orca returns an active-liquidity
  integer, but converting it to dollars without tick arrays is not honest: the
  naive `2 * L * sqrt(P)` conversion is not a dollar amount comparable to TVL.
  `test/measure-active-liquidity.js` reproduces the check; on 2026-12-14 it
  printed 1.43x TVL for FART/SOL, 9.35x for JUP/SOL and 3.25x for BONK/SOL.
  TVL is the documented fallback.
- **Vol / liq (score).** 24h volume / TVL. The table is sorted by it.
- **Implied fee APR.** `volume * fee tier / TVL * 365`. This is pool-wide and
  before IL. It is not our concentrated share and it is not a net number.
  Orca's adaptive fee can add to the base tier; the scanner uses the base fee
  tier from the pool response.
- **Trend.** Hyperliquid daily candles over 90 days: 7d, 30d and 90d change,
  drawdown from the 90d high, and 30d realised volatility. The candle tag on
  its own is `crash`, `falling`, `flat`, `up` or `unknown`.
- **Dying.** The full screen, not just the candle tag: the token is a meme, its
  all-time high is at least `trend.athMinAgeDays` (180) days old and the price
  is at least `trend.athBelow` (75%) below it, the 90d change is at most
  `trend.dying90d` (-30%), and the 7d change is not a `trend.crash7d` (-40%)
  crash. All thresholds live in `config.json` and are echoed in
  `snapshot.thresholds`. A meme that fails one of these is still ranked but the
  screen says `Not dying` and names the failed condition. A missing ATH or a
  90d window shorter than 90 candles makes the screen `unknown`, and the
  collector excludes the token rather than guessing. A token with fewer than
  31 daily candles gets no 30d change and no 30d vol; its drawdown is labelled
  with the actual history length.
- **ATH date and % below ATH.** Two table columns. The date is CoinGecko's
  `ath_date.usd`; the discount uses the HL mark against `ath.usd`.
- **Risk.** HL open interest in USD (open interest is in base units), max
  leverage, 30d vol, and a 3x short's liquidation distance. Hyperliquid's
  maintenance margin is half the initial margin at the market's max leverage:
  `MMR = 0.5 / maxLeverage` (40x -> 1.25%, 10x -> 5%, 3x -> 16.7%). The short's
  liquidation move is the exact isolated-margin formula used by `js/model.js`:
  `(1 + 1/leverage) / (1 + MMR) - 1`. For a 3x short that is +31.7% on BTC
  (40x max, 1.25% MMR), +27.0% on FARTCOIN (10x max, 5% MMR) and +14.3% on a
  3x-max market (16.7% MMR). The page shows the MMR used, how many daily sigmas
  away the wall is and the size of a 2-sigma day. The paper position keeps the
  backtest's legacy 16.7% assumption; the scanner uses the live per-token HL
  MMR.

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
node services/scanner/test/measure-active-liquidity.js  # why TVL is the basis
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
| CoinGecko | `GET https://api.coingecko.com/api/v3/search?query=SYMBOL`, `GET /coins/{id}` | categories (meme classification), ATH, ATH date, Solana mint | none |
| Orca | `GET https://api.orca.so/v2/solana/pools/{address}` | fee tier, TVL, 24h volume | none |
| Raydium | `GET https://api-v3.raydium.io/pools/info/ids?ids={address}` | CLMM type, fee tier, TVL, 24h volume | none |
| Meteora | `GET https://dlmm.datapi.meteora.ag/pools/{address}` | base + dynamic fee, TVL, 24h volume | none |

The collector throttles by host, retries once on 429/5xx, times out at 10s,
caps response size, and caches successful responses on disk. CoinGecko is paced
at `throttle.coingeckoMs` (4s), retried after a 20s/40s wait on a 429, and
cached for `cache.coinMs` (24h) because the free endpoint is rate limited; a
repeated refresh reuses that cache. The collector also defers classification
until a pool is about to become a row, so only surviving memes cost a call. The
cache lives in `services/scanner/.cache/` and is gitignored. `--no-cache`
bypasses it.

## What is sourced, what is modelled

- Sourced: HL marks, funding, OI, perp volume, max leverage, daily candles;
  CoinGecko categories, ATH, ATH date and Solana mint; pool identity, TVL,
  24h volume, fee tier.
- Computed: score, implied fee APR, 7d/30d/90d change, drawdown, realised vol,
  the dying screen, per-token maintenance margin, liquidation distance and
  sigma buffer.
- The per-token classification cache lives in `snapshot.tokens`, keyed by
  symbol, with `source` set to `coingecko`, `override` or
  `override-not-meme`. Each row repeats its own `meme`, `ath` and `screen`
  blocks so the page needs no second lookup.
- Not sourced: in-range liquidity in USD. TVL is used and labelled on every
  row. The scanner does not model our concentrated fee share, LVR, IL, range
  policy or a net APR. Those remain Phase 1/2 work.
- The fee APR is pool-wide and is an upper bound for a concentrated position.

## Tests

`test/scanner.test.js` is the gate suite. It uses committed fixtures and no
network:

- HL meta parsing, delisted filtering, OI USD and funding annualisation.
- Trend metrics, the crash/falling/up/flat candle classes and short-history
  handling (no 30d change or 30d vol from fewer than 31 candles).
- The full dying screen: meme only, old deep ATH, at most -30% over 90d, not a
  -40% 7d crash, and `unknown` when a required input is missing.
- CoinGecko category matching, exact-ticker search ranking, ATH parsing, and
  rejection of a same-ticker coin on the wrong Solana mint.
- Score and fee APR arithmetic, and the strict wash boundary at 50x.
- Per-token HL maintenance margin and the exact 3x liquidation formula.
- Token identity anchored on the HL mark: 0.25x and 0.5x copies rejected, the
  tight match preferred over a looser higher-volume mint.
- Pool selection ranked by score, with the DexScreener floor pre-filter so a
  sub-floor pool cannot take a slot from a real one.
- Reversed SOL/token pair normalisation.
- Orca, Raydium and Meteora fee parsing.
- The full fixture refresh: rows, filters, reference flags, meme classification
  with source, ATH fields, the `not a meme` exclusion from the config
  override, per-token MMR and the snapshot timestamp after every row fetch.
- A CoinGecko failure excluding a meme with a warning while the FARTCOIN
  reference row survives.
- `--limit` picks the top perps by 24h volume, not meta order.
- A failed DEX API falling back to DexScreener with a missing fee tier while
  sibling pools survive.
- Read-only cache for `--dry-run`, pure JSON for `--dry-run --json`, generated
  script round trip and the offline CLI.

`test/make-fixtures.js` regenerates the committed fixtures. It is a dev tool,
not part of the test path. `test/measure-active-liquidity.js` reproduces the
TVL-basis measurement against live Orca pools.

The page model is tested in `tests/scanner-model.test.js`. The page integrity
and headless render suites include `scanner.html`.

`test/eval-live.js` is the live lane. It runs the full universe with no cache
and fails if the screen is empty, a source error is recorded, the snapshot is
not fresh, the FARTCOIN reference row is missing or on the wrong mint, any
ranked row is not a meme or has an unknown dying screen, the score or fee APR
arithmetic is broken, fewer than 5 rows survive, or the fee tier is missing on
more than half the rows. Warnings are printed, not hidden.
