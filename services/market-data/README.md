# market-data

One refresh writes `js/live-data.js`: a provenance-labelled snapshot of the
public market inputs the FART/SOL yield manager uses. The static pages read that
file. There is no backend, no key and no wallet.

## Sources

| Source | Endpoint | Fields | Cadence | Auth |
|---|---|---|---|---|
| Hyperliquid info | `POST https://api.hyperliquid.xyz/info` with `metaAndAssetCtxs` | FART and SOL marks, hourly funding, per-asset max leverage | 10 s | none |
| Hyperliquid info | `POST .../info` with `fundingHistory` | 7-day mean funding | hourly | none |
| Hyperliquid info | `POST .../info` with `candleSnapshot`, 1h, 30d | FART vol, SOL vol, ratio vol | daily | none |
| DexScreener | `GET https://api.dexscreener.com/latest/dex/tokens/{mint}` | pool identity, quote-token USD, TVL, 24h volume, 24h change | 1 min | none |
| Orca pools | `GET https://api.orca.so/v2/solana/pools/{address}` (fallbacks in `src/sources/orca.js`) | fee tier, 24h fee yield, on-chain pool price (base/quote ratio) | 1 min | none |

The base/quote pool mark comes from the Orca pool object's on-chain `price`
(`tokenB` per `tokenA`, inverted when the token order is quote/base), not from
DexScreener's pair quote. DexScreener's quote for a thin Orca pool can lag the
pool's sqrtPrice: USELESS/SOL `HsQG...` quoted 0.09305 (ratio 0.001666) on
2026-12-16 while the on-chain pool and Orca API both said 0.08295 (ratio
0.001485). DexScreener still supplies the quote-token USD price (SOL/USDC) and
the pool's TVL/volume. A pair ratio more than 5% away from the Orca ratio
records a `pool-price-divergence` warning; if the Orca pool price is missing or
its mints do not match the configured pair, the mark fails closed and the
previous value is carried forward as stale.

The FARTCOIN mint is in `config.json`. If the token lookup fails or does not
surface the preferred venue, the adapter searches DexScreener by the base symbol
and merges the results. If no Orca FARTCOIN/SOL pool is found, a Raydium or
Meteora pool is used only with a visible warning and the actual venue is written
into the snapshot.

The Orca fee-tier response shape is not guaranteed across API versions. The
adapter walks the payload for an explicit fee field, accepts a fraction, an
explicit bps field, or Orca's on-chain 1e-6 unit, and fails closed on anything
else. A missing fee tier leaves `market.poolFeeTier` on mock with the error
attached. It never guesses.

## Commands

```bash
# from the repo root
node services/market-data/snapshot.js            # fetch and write
node services/market-data/snapshot.js --dry-run  # print, write nothing

# offline pipeline check against the committed fixtures
node services/market-data/snapshot.js --fixture services/market-data/test/fixtures --dry-run

# gate tests, no network
node services/market-data/test/snapshot.test.js

# live eval, network required
node services/market-data/test/eval-live.js
```

`snapshot.js` writes:

- `js/live-data.js`: the script the pages load. Commit it so the static site
  works from `file://` and from GitHub Pages.
- `data/market-snapshot.json`: an audit copy. `data/` is gitignored except for
  the canonical paper state.

Both writes are atomic. A crash cannot leave a half-written snapshot.

## Snapshot contract

The external shape is also in `contracts/market-snapshot.schema.json`, with the
status rules in `contracts/README.md`.

```js
{
  schema: "yd.market-snapshot/1",
  generatedAt: "2026-12-12T10:00:00.000Z",
  venue: { chain, dex, pair, poolAddress, sourceUrl },
  fields: {
    "market.fartUsd": {
      path: "market.fartUsd",
      value: 0.132,
      status: "live",
      source: "DexScreener token pairs",
      sourceUrl: "https://...",
      fetchedAt: "2026-12-12T10:00:00.000Z",
      maxAgeMs: 300000,
      note: null
    }
  },
  errors: [ { source, endpoint, message, at, affects } ],
  warnings: [ { code, message } ]
}
```

Rules enforced by `src/schema.js` and `js/data.js`:

- A live field must have a source and a fetch timestamp. Otherwise it is
  rejected and the fallback stays labelled mock.
- A live field older than `maxAgeMs` becomes stale in the UI. It never remains
  silently live.
- A failed source carries the previous value forward as stale with the failure
  in its note. With no previous value, the fallback stays mock and the error is
  attached to the field.
- Derived values are mixed when their inputs disagree. The note names every
  input.
- Unknown paths and out-of-range numbers are rejected before the file is
  written.

## Freshness budgets

| Group | Budget |
|---|---|
| Hyperliquid marks and current funding | 60 s |
| DexScreener pool fields and Orca fee tier | 5 min |
| 7-day funding mean | 1 h |
| 30-day volatility | 24 h |

## What stays mock or input

- **Our concentrated fee share.** The pool-wide fee yield is live. Our share by
  tick range needs the position NFT, which this repo does not hold. The UI keeps
  the study fee calibration and shows the live pool-wide figure beside it.
- **IL / LVR in the waterfall.** The model keeps the study calibration. The
  service supplies live ratio volatility and the data layer computes a separate
  LVR estimate. Switching the waterfall is a decision for Jakub.
- **Tail probabilities.** Stated assumptions, not measured base rates.
- **Paper accruals, re-centre log, equity history.** Synthetic layout data. They
  are visibly labelled and are not produced by this service.
- **Scanner rows.** The separate `services/scanner/` service now writes
  `js/scanner-data.js` from its own sources. This service covers the three paper-coin markets:
  FARTCOIN/SOL, TRUMP/USDC and USELESS/SOL.

## Tests and the eval

`test/snapshot.test.js` is the gate suite. It uses committed fixtures and no
network:

- Hyperliquid marks and funding annualisation.
- Funding-history mean.
- Volatility, ratio alignment and sample handling.
- Orca-over-Raydium pool selection and reversed orientation.
- Orca fee parsing in fractions, bps and the on-chain unit.
- Pool fee arithmetic.
- Full fixture refresh: 34 live fields (three coins: pool prices, HL marks, funding, per-asset HL max leverage), each with source and timestamp.
- Previous-value carry-forward as stale after a failure.
- Schema rejection of bad values.
- Generated-script round trip.
- The CLI end to end against fixtures.

`test/eval-live.js` is the live lane. It fails if any essential field is
missing, stale, out of range, if the venue is not Orca, if the snapshot is not
fresh, or if any source error is recorded. It prints every value and the parsed
fee tier so a human can compare the tier with the Orca pool page.

## Verification

Run the offline suite first, then the fixture dry run, then the live eval. The
first live refresh is the moment the adapter shapes are exercised against the
real endpoints. If an endpoint changed shape, the adapter fails closed, the
field stays mock, and the eval names the missing path.

No keys, no wallet, no account address. The only identifiers in `config.json`
are public token mints.
