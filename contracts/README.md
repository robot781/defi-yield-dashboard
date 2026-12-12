# Contracts

The boundary between the market-data service and the static UI is the generated
snapshot in `js/live-data.js`.

## `market-snapshot.schema.json`

A JSON Schema for the snapshot shape. The producer is
`services/market-data/snapshot.js`; the consumers are `js/data.js` and the data
status page. The service also enforces the same rules in
`services/market-data/src/schema.js` before it writes a file, because a JSON
Schema validator is not a runtime dependency of this repo.

## The status contract

Every field in `fields` carries:

- `path`: the contract path, matching its key.
- `value`: a finite number or a non-empty string.
- `status`: `live` or `stale`. Mock and input values are never written by the
  service; they are fallbacks owned by the UI.
- `source`: a human name for the public source.
- `sourceUrl`: a public URL or null.
- `fetchedAt`: an ISO timestamp of the fetch.
- `maxAgeMs`: the freshness budget, or null for a metadata timestamp.
- `note`: a human note, required for `stale`.

The UI adds the `input`, `mock` and `mixed` statuses for values the service
cannot source. A derived value is `mixed` when its inputs disagree, and its
record lists the parts. The field ledger on `data.html` is the audit surface.

## Rules

- No live value without a source and a timestamp.
- A value past its budget becomes stale.
- A failed source carries the previous value forward as stale, or leaves the
  fallback labelled with the error.
- Unknown paths and out-of-range values are rejected before the file is written.
- No keys, no wallet, no account address. Public token mints and pool accounts
  only.
