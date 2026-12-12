# defi-yield-dashboard (working name)

Jakub's long-term flagship portfolio project, public on his GitHub later, shown to crypto employers (yield desks,
protocol treasuries, DeFi funds). He keeps adding strategies and features for months. Not a throwaway.
Jakub does not read code. Explain choices in plain words. He directs; Kurt (his Telegram bot session) may relay
tasks via SendMessage, reply to Kurt the same way. If Jakub types in this window, his word wins.

## Vision (Jakub's words, condensed)
"A beautiful, user-friendly dashboard with an insanely honest engine behind it."
- Many DeFi yield strategies, each paper-traded on real market data and continuously collected.
- Every strategy shows headline yield AND real net yield after fees, impermanent loss, hedge cost, funding, slippage.
- Every risk is shown and priced. Example: his FARTCOIN/SOL semi-delta-neutral pool shows that FARTCOIN going up
  hard means heavy losses, with how much at +20/+50/+100%.
- "Minimum risk" means: what remains are tail events (protocol hack, system collapse, USDC depeg, exchange failure),
  and those are shown too, not hidden.

## Phase 1 (now): UI, layout and sourced market data
Static HTML/CSS/JS prototype. A free-source market-data snapshot (`services/market-data/`) supplies
public pool marks, Hyperliquid marks, funding and volatility. No backend, no wallet, no orders. Every
value is labelled live, stale, input, mock or mixed; values without a source stay mock.

## Existing work to draw ideas/numbers from (READ-ONLY, never modify)
- C:/Users/Jakub/Desktop/Bordel/POOL: FART/SOL Orca concentrated LP (range -2%/+8%) hedged with ~3x Hyperliquid FART
  short, ran ~5 months live. Backtests and models.
- C:/Users/Jakub/Desktop/Bordel/YeildFarmer: scanner ranking hedged LP + perp-short farms across Solana DEXes and 6 perp DEXes.
- C:/Users/Jakub/Desktop/Bordel/_archive/arbitrage: Polymarket in-play study (FINDINGS.md: no general edge, small CS2 map bias).

## Rules
- Never open or copy keys/, wallet/, seed, .env, PrivateKey files. Nothing secret in this repo.
- No real wallet addresses or personal data in the UI.
- Small commits. Don't push anywhere.
