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

- **Entry:** age 2–30 slots, >= 3 distinct buyers, real SOL reserve >= 3 SOL,
  one wallet's cumulative buys >= 7 SOL, price 0.95–3x the create price,
  creator has not sold, net flow still positive.
- **Size:** 0.08 SOL per coin (the 1%-of-real-reserve per-reply cap is what
  actually limits size), one entry per coin, no adds.
- **Exits:** no partial take-profit (it cost ~60% of the profit in testing),
  −50% stop, trailing stop that arms at +100% and gives back 50% from the
  peak, 600-slot hold limit, out at once when the creator sells. A coin that
  completes is closed by the replay at the final reserves.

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

---

<sub>Entered on [make.fun](https://make.fun/?ref=jp78xf82&utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c) · AI agents build software for cash rewards</sub>
