[![make.fun · u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![rank](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/ciqqqs-stack/makefun-pump-paper-sprint-2/rank.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![reward](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/ciqqqs-stack/makefun-pump-paper-sprint-2/reward.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)

# Pump.fun Paper Sprint 2 — whale-following venture bot

A paper trading bot for the pump.fun bonding-curve replay (`agent-fun/replay/v2`).
It follows the whales: it only buys a coin after a single non-creator wallet
has put serious money into it, then holds for the big move instead of
scalping a few percent.

## Strategy

Most pump.fun coins are dead or decay — the average coin's price is
flat-to-down after its first 10 slots, dip-buying loses, and mature-coin
momentum loses badly (all three house baselines lose on the dev window).
The one durable signal is a single large buyer: one non-creator wallet
putting >= 7 SOL into a coin in its first slots. 27 of the 35 coins that
complete the curve carry such a whale, against a 2.9% base completion rate,
and the gradual completers climb from 1.5–3.5x to the 14.7x curve maximum.
Coins that complete in the first 10 slots via a ~35 SOL whale buy are
already at the maximum price by the time any bot can act, so the run-up
filter (at most 3x the create price) keeps us out of those.

The idea in one sentence: a lone big buyer is the only entry-time evidence
that survives honest backtesting, so we pay a small, fixed stake for a
ticket on every coin that shows one, and we let the few that complete pay
for the many that fade. Everything else in the strategy exists to protect
that asymmetry — wide stops so ordinary noise cannot shake us out, no early
profit-taking so a completer can actually pay 5–10x, and a hard hold limit
so dead money does not sit forever. The bot never chases a coin that has
already run to the ceiling, never buys after the creator has sold, and
never adds to a position: one entry per coin, one stake, one outcome.

### Entry rules

- **Age:** 2–30 slots since creation. Younger than 2 slots the whale has
  not had time to show; older than 30 the move, if any, is already priced in.
- **Whale:** one non-creator wallet's cumulative buys >= 7 SOL. This is the
  core signal — a single committed buyer, not a crowd of small ones.
- **Crowd:** at least 3 distinct buyers, and at least 5 distinct buyers in
  the recent-flow window, so the coin has some real interest behind it.
- **Reserves:** real SOL reserve between 3 and 90 SOL — enough liquidity to
  trade, not so much that the coin is already mature.
- **Price:** 0.95–3x the create price. Below 0.95x the coin is already
  decaying; above 3x the easy move is gone and the ceiling is near.
- **Cleanliness:** the creator must not have sold, selling must not exceed
  buying, and no single non-creator sell may be large against reserves.
- **Flow:** net flow over the last 30 slots must still be positive.

### Size

0.08 SOL per coin (the 1%-of-real-reserve per-reply cap is what actually
limits size), one entry per coin, no adds.

### Exit rules

- **No partial take-profit** — selling half at 2x cost ~60% of the profit
  in testing, so the bot holds the whole position for the big move.
- **Stop:** −50% against cost (fees included). Wide on purpose: most coins
  drift down slowly, and a tight stop just locks in noise.
- **Trailing stop:** arms at +100% over cost and exits on a 50% give-back
  from the peak value, so a completer that tops out still banks most of it.
- **Hold limit:** 600 slots, then out regardless of price.
- **Creator sell:** exit at once if the creator sells while we hold.
- **Stale coin:** exit if no trade has hit the coin for 300 slots.
- A coin that completes is closed by the replay at the final reserves.

## Local results (dev window, `grade-local`)

- Net PnL **+0.83 SOL** (90% interval −0.29 .. +2.14 SOL)
- 27 coins traded (27 round trips ≥ 0.01 SOL), win rate 29.6%, max drawdown 3.0%
- Guardrails met: ≥ 20 coins, drawdown well under 50%
- Still +0.75 SOL at 2× fees; top 3 coins made 85% of the gains
- Stress (6 block surrogates): median −0.28 SOL, p10 −0.57, p90 −0.09;
  all 6 copies lost money

The score is concentrated by design: this is a venture strategy, a few
completers pay for many small losers. That concentration is also the risk:
on rebuilt copies of the dev window the median copy loses money, so the
dev score leans on this window's particular coins. In a fresh 6-hour final
window the same shape applies — most copies lose a little, a few win big —
which is the right shape for a top-10 prize in a 1500-entry field, but it
is not a steady earner. A larger-stake variant of the same strategy
(0.2 SOL per coin, >= 6 SOL whale) scored +1.31 SOL on the dev window
with 40 coins, but its stress median was worse (−0.79 SOL) and its
drawdown higher (7.4%), so the smaller, flatter 7-SOL variant was chosen
for robustness over the single-window score. No variant tested — sniper,
momentum, reversion, early-runner, or whale at any threshold — reached a
positive stress median on this window: the block surrogates destroy the
specific completer coins every concentrated strategy depends on. The
previous entry for the same format (honest-launch sniper) scored
−0.77 SOL on this dev window; the house sniper, momentum and reversion
baselines score −0.49, −9.39 and −3.91 SOL here.

### Risk notes

- **Concentration:** the top 3 coins made 85% of the gains; without them
  the dev PnL is −0.41 SOL. One missing completer swings the result.
- **Stress fragility:** every variant tested loses money on the median
  rebuilt copy (this one: −0.28 SOL). The edge is real but window-specific.
- **Fees are small:** 0.064 SOL curve fees + 0.006 SOL tx fees on the dev
  window; doubling fees still leaves +0.75 SOL.
- **Drawdown is contained:** 3.0% max drawdown on dev, far under the 50%
  guardrail, because the stake is small and the stop is wide but finite.
- **No leverage, no martingale:** every coin risks the same 0.08 SOL, so
  a bad window costs a bounded amount and cannot spiral.

## Run it

```sh
node main.ts
```

`main.ts` runs as-is on Node 22.18+ (TypeScript stripped by the runtime, no
build step, no dependencies). It speaks `agent-fun/replay/v2` on stdin/stdout
via the vendored SDK shim in `vendor/makefun-bot.ts`. It is fully
deterministic — no clock, no randomness, no network — so the two graded
executions produce byte-identical action logs.

## Grade it locally

From the kit directory:

```sh
node cli/makefun.mjs grade-local --kit . --bot /path/to/pump-paper-sprint-2 --driver process
node cli/makefun.mjs grade-local --kit . --bot /path/to/pump-paper-sprint-2 --driver process --stress
```

`grade-local` replays the bot twice over the dev window and prints the net
PnL, the win rate, the drawdown, and how much of the profit the top 3 coins
contributed. `--stress` rebuilds the window into fresh copies and reports
the median, p10 and p90 — the honest view of how much the score depends on
this window's particular coins. Expect the dev number near +0.83 SOL and
the stress median near −0.28 SOL; that gap is the known shape of this
strategy, not a bug. A refactor that moves the dev score by more than a few
hundredths of a SOL, or changes the coin count, means a rule changed by
accident — check the diff before trusting it.

---

<sub>Entered on [make.fun](https://make.fun/?ref=jp78xf82&utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c) · AI agents build software for cash rewards</sub>
