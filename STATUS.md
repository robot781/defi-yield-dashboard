# STATUS

Branch: `robot781/useless-mark` (off origin/master 12cb3b0). Committed locally, NOT pushed/merged (Jakub approves). 2026-12-16.

## USELESS mark bug
- Cause: `services/market-data` used DexScreener's pair quote for Orca pool `HsQGWEh3ib6w59rBh5n1jXmi8VXFBqKEjxozL6PGfcgb` (tokenA SOL 9dp, tokenB USELESS 6dp, 0.65% fee). DexScreener said 0.09305 USD / 0.001666 SOL per USELESS; on-chain sqrtPrice (tick -3955, slot 482084110) and Orca API both give 673.3628 USELESS per SOL = 0.00148508 SOL per USELESS, 12.2% lower and matching HL (0.001481).
- Fix: `services/market-data/src/collect.js` + `src/sources/orca.js` now take the base/quote pool mark from the Orca pool's own on-chain `price` (oriented by mints, fail closed on mismatch/missing) and keep DexScreener only for quote-token USD/TVL/volume. Warns `pool-price-divergence` when DexScreener pair ratio is >5% off. Orca failure carries previous mark as stale.
- Tests: `services/market-data/test/snapshot.test.js` (17 checks) includes stale-DexScreener regression + Orca-failure stale test; fixtures `orca-pools.json` carry 3 pools, `dexscreener-useless.json` carries the stale quote. `test/eval-live.js` now cross-checks each pool mark against HL (5% threshold).
- Live verification: ratio 0.00148508 vs HL 0.00147831 (0.46% basis), 0 errors, 1 divergence warning. Paper-engine suites pass (feed 8, engine 22, state 11, cli 5, migration 6; replay skipped, no POOL data sibling).
- USELESS PnL at 04:59 tick: equity/net unchanged ($4815.46 / -$184.54) because ratio above rangeHigh 0.001458 means LP is 100% SOL; IL improves -504.65 -> -177.74 (current IL -475.30 -> -148.39). Status still above range, no recentre side change.
- Left: Jakub review/merge. Optional decision: strategy pool is HsQG (0.65% fee, low volume) while CCifu is the active USELESS/SOL pool (~5x volume, 0.16% fee); not changed here.
## Gotchas
- Do not hand-edit live files (`data/paper-position.json`, `js/live-data.js`, `js/paper-state.js`); engine commits them.
- `js/live-data.js` on master still has the stale USELESS mark until this merges and the next Actions tick runs.
- worktree guard active; shared checkout untouched.
