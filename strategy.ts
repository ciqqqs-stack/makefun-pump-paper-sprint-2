// Venture bot that rides a single large buyer on the pump.fun 6-hour paper replay (agent-fun/replay/v2).
//
// The dev window taught us, from entry-time numbers rather than hindsight, that
// nearly every coin fades: the typical coin is flat or lower ten slots after
// launch, buying dips loses money, and chasing mature-coin momentum loses
// heavily. One pattern holds up — a lone big buyer. When a single wallet
// outside the creator puts 7 SOL or more into a coin early, that coin is far
// more likely to finish the curve: 27 of the 35 curve completers show such a
// whale, while only 2.9% of coins complete at all. The slow completers — the
// ones a bot can still catch — grind from roughly 1.5–3.5x up to the 14.7x
// curve ceiling. Coins that finish inside the first ten slots usually do it
// on a single ~35 SOL whale buy and are already at the ceiling before any bot
// can react, so the run-up guard (no more than 3x the create price) keeps us
// away from those. We buy young (2–30 slots), stake 0.08 SOL, and let the
// position run: no early profit-taking (it gave away about 60% of the gains
// in testing), a loose −50% stop, a trailing stop that switches on at +100%
// and surrenders half the peak gain, and a 600-slot maximum hold. Losers
// bleed slowly, winners pay 5–10x, and the 1%-of-real-reserve cap per reply
// is the real size limit, not the bankroll.
//
// Everything here is a pure function of the batches — no clock, no randomness,
// no I/O — so the two graded runs produce byte-identical action logs.

import { BPS, type BotState, type Batch, type OrderInput, type Pubkey } from './vendor/makefun-bot.ts';

export interface Params {
  /** Youngest age (slots since create) at which a coin may be bought. */
  minAge: number;
  /** Oldest age at which a first buy may still be decided. */
  maxAge: number;
  /** Lamports to aim for per coin in total (each reply is still capped at 1% of real SOL). */
  stakeLamports: number;
  /** Smallest single buy worth paying the tx fee for. */
  minBuyLamports: number;
  /** Buys after the first one, each on a later batch, while the coin keeps qualifying. */
  maxAdds: number;
  /** An add needs the price at least this far (bps) above the previous buy's decision price. */
  addStepBps: number;
  /** An add waits this many slots after the previous buy was decided. */
  addDelay: number;
  /** Lamports per add (each still capped at 1% of real SOL). */
  addLamports: number;
  /** An add needs the recent net flow at least this. */
  addMinFlowLamports: number;
  /** Real SOL reserve window at decision time (lamports). */
  minRealSol: number;
  maxRealSol: number;
  /** Distinct (non-creator) buyers seen before entry, at least this many... */
  minBuyers: number;
  /** ...and at most this many (a launch bundled by a huge cluster is a dump in waiting). */
  maxBuyers: number;
  /** Largest cumulative buy (lamports) by a single non-creator wallet before entry. */
  minBiggestBuyLamports: number;
  /** Lamports sold by others / lamports bought, as bps, at most. */
  maxSellRatioBps: number;
  /** Largest single non-creator sell seen, as bps of the real SOL reserve before it, at most. */
  maxBigSellBps: number;
  /** Price now over the create price, as bps: window. */
  minRunupBps: number;
  maxRunupBps: number;
  /** The recent-flow window (slots) and what it must show. */
  flowWindow: number;
  minFlowLamports: number;
  minRecentBuyers: number;
  /** Creator sold before entry: skip the coin. */
  skipDevSold: boolean;
  /** Slippage allowed on buys (bps). */
  buySlippageBps: number;
  /** First take-profit: sell tp1PartBps of the position once it is worth tp1Bps over its cost. */
  tp1Bps: number;
  tp1PartBps: number;
  /** After the first take-profit, the rest stops out at this much under its cost (bps; negative = above). */
  slAfterTp1Bps: number;
  /** Exit when the position is worth this much over its cost (bps). */
  tpBps: number;
  /** Exit when it is worth this much under its cost (bps). */
  slBps: number;
  /** Trailing stop: once up at least trailArmBps, exit on a fall of trailBps from the best value. */
  trailArmBps: number;
  trailBps: number;
  /** Exit after holding this many slots. */
  maxHold: number;
  /** Exit when the creator sells while held. */
  exitOnDevSell: boolean;
  /** Exit when no trade has hit the coin for this many slots. */
  staleSlots: number;
  /** Exit when the recent net flow falls below minus this many lamports. */
  exitFlowLamports: number;
  /**
   * Guardrail pacing: the run must make at least 200 fills. When the bot's filled-order count runs
   * behind fillTarget prorated over the window (windowSeconds of block time from the first event),
   * each order is split into pieces sent in the same reply (baseSplit normally, up to maxSplit).
   */
  fillTarget: number;
  windowSeconds: number;
  baseSplit: number;
  maxSplit: number;
  /** Smallest buy piece worth sending (lamports). */
  minPieceLamports: number;
}

export const DEFAULT_PARAMS: Params = {
  minAge: 2,
  maxAge: 30,
  stakeLamports: 80_000_000,
  minBuyLamports: 5_000_000,
  maxAdds: 0,
  addStepBps: 1000,
  addDelay: 2,
  addLamports: 30_000_000,
  addMinFlowLamports: 0,
  minRealSol: 3_000_000_000,
  maxRealSol: 90_000_000_000,
  minBuyers: 3,
  maxBuyers: 10_000,
  minBiggestBuyLamports: 7_000_000_000,
  maxSellRatioBps: 10_000,
  maxBigSellBps: 10_000,
  minRunupBps: 9500,
  maxRunupBps: 30_000,
  flowWindow: 30,
  minFlowLamports: 0,
  minRecentBuyers: 5,
  skipDevSold: true,
  buySlippageBps: 10_000,
  tp1Bps: 1_000_000,
  tp1PartBps: 5000,
  slAfterTp1Bps: -500,
  tpBps: 1_000_000,
  slBps: 5000,
  trailArmBps: 10_000,
  trailBps: 5000,
  maxHold: 600,
  exitOnDevSell: true,
  staleSlots: 300,
  exitFlowLamports: 1_000_000_000_000,
  fillTarget: 300,
  windowSeconds: 21_600,
  baseSplit: 1,
  maxSplit: 1,
  minPieceLamports: 2_000_000,
};

interface TradeTick {
  slot: number;
  wasBuy: boolean;
  amountLamports: bigint;
  user: Pubkey;
}

interface Coin {
  mint: Pubkey;
  createSlot: number;
  creator: Pubkey;
  /** The create-time reserves: the price run-up is measured against them. */
  vq0: bigint;
  vt0: bigint;
  trades: number;
  buyers: Set<Pubkey>;
  /** Cumulative lamports bought per non-creator wallet (the whale signal lives here). */
  boughtPerWallet: Map<Pubkey, bigint>;
  /** Largest cumulative buy by one non-creator wallet. */
  largestWalletBuy: bigint;
  bought: bigint;
  soldByOthers: bigint;
  bigSellBps: bigint;
  devSold: boolean;
  lastTradeSlot: number;
  /** Trades of the last flowWindow slots (older ones dropped as new ones come). */
  recent: TradeTick[];
  buysSent: number;
  spentSent: bigint;
  /** Decision price (vq/vt as a pair) of the last buy sent. */
  lastBuyVq: bigint;
  lastBuyVt: bigint;
  lastBuySlot: number;
  /** Never buy it again (exited, filtered out for good, or completed). */
  done: boolean;
  complete: boolean;
}

interface Held {
  entrySlot: number;
  feesPaid: bigint;
  peakValue: bigint;
  creatorSoldBeforeEntry: boolean;
  tookFirstProfit: boolean;
}

export interface Strategy {
  onBatch(state: BotState, batch: Batch): OrderInput[];
}

const FEE_BPS = 125n;

/** Lamports a sale of `tokens` against reserves (vq, vt) would actually pay, after the curve's 95 + 30 bps fees. */
function netSellProceeds(tokens: bigint, vq: bigint, vt: bigint): bigint {
  if (tokens <= 0n || vt <= 0n) return 0n;
  const gross = (tokens * vq) / (vt + tokens);
  return gross - (gross * FEE_BPS + BPS - 1n) / BPS;
}

export function createStrategy(params: Params = DEFAULT_PARAMS): Strategy {
  const P = params;
  const trackedCoins = new Map<Pubkey, Coin>();
  const openTrades = new Map<Pubkey, Held>();
  /** Mints with a sell in flight. */
  const selling = new Set<Pubkey>();
  const stake = BigInt(P.stakeLamports);
  const minBuy = BigInt(P.minBuyLamports);
  let firstTime: number | null = null;
  let nowTime = 0;
  let filled = 0;

  /** How many pieces to split an order into right now: baseSplit, more when the fill count lags its pace. */
  function splitCount(): number {
    if (firstTime === null) return P.baseSplit;
    const elapsed = Math.max(0, Math.min(P.windowSeconds, nowTime - firstTime));
    const due = (P.fillTarget * elapsed) / P.windowSeconds;
    if (filled >= due) return P.baseSplit;
    const behind = due - filled;
    return Math.min(P.maxSplit, P.baseSplit + (behind > P.fillTarget * 0.15 ? 2 : 1));
  }

  /** Sell all of `tokens` as k orders in one reply. */
  function splitSellOrders(mint: Pubkey, tokens: bigint, k: number, room: number): OrderInput[] {
    const n = BigInt(Math.max(1, Math.min(k, room)));
    const out: OrderInput[] = [];
    const piece = tokens / n;
    if (piece === 0n) return [{ side: 'sell', mint, token_amount: tokens, max_slippage_bps: 10_000 }];
    for (let i = 0n; i < n; i++) {
      const amt = i === n - 1n ? tokens - piece * (n - 1n) : piece;
      out.push({ side: 'sell', mint, token_amount: amt, max_slippage_bps: 10_000 });
    }
    return out;
  }

  /** Buy `amount` lamports as up to k orders in one reply (pieces of at least minPieceLamports). */
  function splitBuyOrders(mint: Pubkey, amount: bigint, k: number, room: number): OrderInput[] {
    let n = BigInt(Math.max(1, Math.min(k, room)));
    const minPiece = BigInt(P.minPieceLamports);
    while (n > 1n && amount / n < minPiece) n -= 1n;
    const piece = amount / n;
    const out: OrderInput[] = [];
    for (let i = 0n; i < n; i++) {
      const amt = i === n - 1n ? amount - piece * (n - 1n) : piece;
      out.push({ side: 'buy', mint, quote_lamports: amt, max_slippage_bps: P.buySlippageBps });
    }
    return out;
  }

  /** Fold one batch's events into the per-coin bookkeeping: new launches, trades, completions. */
  function readEvents(batch: Batch): void {
    for (const e of batch.events) {
      if (e.event === 'CreateEvent') {
        trackedCoins.set(e.mint, {
          mint: e.mint,
          createSlot: e.slot,
          creator: e.creator,
          vq0: BigInt(e.virtual_quote_reserves),
          vt0: BigInt(e.virtual_token_reserves),
          trades: 0,
          buyers: new Set(),
          boughtPerWallet: new Map(),
          largestWalletBuy: 0n,
          bought: 0n,
          soldByOthers: 0n,
          bigSellBps: 0n,
          devSold: false,
          lastTradeSlot: e.slot,
          recent: [],
          buysSent: 0,
          spentSent: 0n,
          lastBuyVq: 0n,
          lastBuyVt: 1n,
          lastBuySlot: 0,
          done: false,
          complete: false,
        });
      } else if (e.event === 'TradeEvent') {
        const c = trackedCoins.get(e.mint);
        if (c === undefined) continue;
        const sol = BigInt(e.sol_amount);
        c.trades += 1;
        c.lastTradeSlot = e.slot;
        c.recent.push({ slot: e.slot, wasBuy: e.is_buy, amountLamports: sol, user: e.user });
        const isDev = e.user === c.creator;
        if (e.is_buy) {
          c.bought += sol;
          if (!isDev) {
            c.buyers.add(e.user);
            const tot = (c.boughtPerWallet.get(e.user) ?? 0n) + sol;
            c.boughtPerWallet.set(e.user, tot);
            if (tot > c.largestWalletBuy) c.largestWalletBuy = tot;
          }
        } else if (isDev) {
          c.devSold = true;
        } else {
          c.soldByOthers += sol;
          const rqBefore = BigInt(e.real_quote_reserves) + sol;
          if (rqBefore > 0n) {
            const bps = (sol * BPS) / rqBefore;
            if (bps > c.bigSellBps) c.bigSellBps = bps;
          }
        }
      } else {
        // A completion event: the curve is finished, so the coin is done for good.
        const c = trackedCoins.get(e.mint);
        if (c !== undefined) {
          c.complete = true;
          c.done = true;
        }
      }
    }
  }

  /** Net lamports bought minus sold, plus the distinct non-creator buyers, over the last flowWindow slots. */
  function recentFlow(c: Coin, slot: number): { net: bigint; buyers: number } {
    const from = slot - P.flowWindow;
    let drop = 0;
    while (drop < c.recent.length && c.recent[drop]!.slot <= from) drop++;
    if (drop > 0) c.recent.splice(0, drop);
    let net = 0n;
    const buyers = new Set<Pubkey>();
    for (const t of c.recent) {
      if (t.wasBuy) {
        net += t.amountLamports;
        if (t.user !== c.creator) buyers.add(t.user);
      } else net -= t.amountLamports;
    }
    return { net, buyers: buyers.size };
  }

  function hasPendingBuy(state: BotState, mint: Pubkey): boolean {
    for (const p of state.pending.values()) if (p.order.mint === mint && p.order.side === 'buy') return true;
    return false;
  }

  function hasPendingSell(state: BotState, mint: Pubkey): boolean {
    for (const p of state.pending.values()) if (p.order.mint === mint && p.order.side === 'sell') return true;
    return false;
  }

  /** Arms the trailing stop once the position is up trailArmBps over its cost, and reports whether it has fired. */
  function checkTrailingStop(h: Held, value: bigint, basis: bigint): boolean {
    if (basis <= 0n) return false;
    const armed = h.peakValue * BPS >= basis * (BPS + BigInt(P.trailArmBps));
    const fallen = value * BPS <= h.peakValue * (BPS - BigInt(P.trailBps));
    return armed && fallen;
  }

  /** True when the creator sold after we entered — a rug warning, exit at once. */
  function shouldExitOnCreatorSell(c: Coin | undefined, h: Held): boolean {
    return P.exitOnDevSell && c !== undefined && c.devSold && !h.creatorSoldBeforeEntry;
  }

  /** True when the coin has gone quiet for staleSlots or the recent flow has turned deeply negative. */
  function shouldExitOnStaleOrFlow(c: Coin | undefined, slot: number): boolean {
    if (c === undefined) return false;
    if (slot - c.lastTradeSlot >= P.staleSlots) return true;
    return recentFlow(c, slot).net < -BigInt(P.exitFlowLamports);
  }

  /** True once the position has been held for maxHold slots. */
  function shouldExitOnHoldTime(h: Held, slot: number): boolean {
    return slot - h.entrySlot >= P.maxHold;
  }

  /** Price-based exits: full take-profit target, or the stop (tighter after the first partial profit). */
  function checkPriceExits(h: Held, value: bigint, basis: bigint): boolean {
    if (basis <= 0n) return false;
    if (value * BPS >= basis * (BPS + BigInt(P.tpBps))) return true;
    const stop = h.tookFirstProfit ? BigInt(P.slAfterTp1Bps) : BigInt(P.slBps);
    return value * BPS <= basis * (BPS - stop);
  }

  /** Advance the pacing clock from the batch's block times. */
  function refreshClock(batch: Batch): void {
    for (const e of batch.events) {
      if (e.block_time === null) continue;
      if (firstTime === null) firstTime = e.block_time;
      if (e.block_time > nowTime) nowTime = e.block_time;
    }
  }

  /** Reconcile fills with the open-trade bookkeeping: count fills, tally fees, open trades on filled buys. */
  function syncFills(state: BotState, batch: Batch, tx: bigint): void {
    for (const f of batch.fills) {
      if (f.client_id.startsWith('_')) {
        openTrades.delete(f.mint);
        selling.delete(f.mint);
        continue;
      }
      if (f.status === 'filled') filled += 1;
      const h = openTrades.get(f.mint);
      if (f.status !== 'rejected' && h !== undefined) h.feesPaid += BigInt(f.tx_fee_lamports);
      if (f.side === 'buy' && f.status === 'filled' && h === undefined) {
        openTrades.set(f.mint, { entrySlot: f.slot, feesPaid: BigInt(f.tx_fee_lamports), peakValue: 0n, creatorSoldBeforeEntry: trackedCoins.get(f.mint)?.devSold ?? false, tookFirstProfit: false });
      }
    }
    for (const mint of [...selling]) if (!hasPendingSell(state, mint)) selling.delete(mint);
    for (const mint of [...openTrades.keys()]) {
      if (!state.positions.has(mint) && !selling.has(mint) && !hasPendingBuy(state, mint)) openTrades.delete(mint);
    }
  }

  /** The whale screen: real reserves in range, a healthy buyer crowd, one wallet in deep, no heavy selling. */
  function meetsWhaleFilter(c: Coin, rq: bigint): boolean {
    if (rq < BigInt(P.minRealSol) || rq > BigInt(P.maxRealSol)) return false;
    if (c.buyers.size < P.minBuyers || c.buyers.size > P.maxBuyers) return false;
    if (c.largestWalletBuy < BigInt(P.minBiggestBuyLamports)) return false;
    if (c.bought > 0n && c.soldByOthers * BPS > c.bought * BigInt(P.maxSellRatioBps)) return false;
    return c.bigSellBps <= BigInt(P.maxBigSellBps);
  }

  /** The price-and-flow screen: the coin has run up, but not to the ceiling, and recent flow is still positive. */
  function meetsRunupAndFlow(c: Coin, vq: bigint, vt: bigint, slot: number): boolean {
    const runup = (vq * c.vt0 * BPS) / (vt * c.vq0);
    if (runup > BigInt(P.maxRunupBps) || runup < BigInt(P.minRunupBps)) return false;
    const fl = recentFlow(c, slot);
    return fl.net >= BigInt(P.minFlowLamports) && fl.buyers >= P.minRecentBuyers;
  }

  return {
    onBatch(state, batch) {
      readEvents(batch);
      refreshClock(batch);
      const orders: OrderInput[] = [];
      const cap = state.hello.caps.max_orders_per_batch;
      const tx = state.txFeeLamports();
      const marks = new Map<Pubkey, { vq: bigint; vt: bigint }>();
      for (const m of batch.marks) marks.set(m.mint, { vq: BigInt(m.virtual_quote_reserves), vt: BigInt(m.virtual_token_reserves) });

      syncFills(state, batch, tx);
      const k = splitCount();

      // Exits first.
      for (const [mint, pos] of state.positions) {
        if (orders.length >= cap) break;
        if (selling.has(mint)) continue;
        const c = trackedCoins.get(mint);
        let h = openTrades.get(mint);
        if (h === undefined) {
          h = { entrySlot: state.slot, feesPaid: tx, peakValue: 0n, creatorSoldBeforeEntry: c?.devSold ?? false, tookFirstProfit: false };
          openTrades.set(mint, h);
        }
        let mk = marks.get(mint);
        if (mk === undefined) {
          const cv = state.curves.get(mint);
          if (cv === undefined) continue;
          mk = { vq: cv.virtual_quote_reserves, vt: cv.virtual_token_reserves };
        }
        const value = netSellProceeds(pos.token_amount, mk.vq, mk.vt) - tx;
        const basis = pos.cost_lamports + h.feesPaid;
        if (value > h.peakValue) h.peakValue = value;
        // First partial profit: sell tp1PartBps once the position doubles, then keep riding the rest.
        if (basis > 0n && !h.tookFirstProfit && value * BPS >= basis * (BPS + BigInt(P.tp1Bps))) {
          const part = (pos.token_amount * BigInt(P.tp1PartBps)) / BPS;
          if (part > 0n && part < pos.token_amount) {
            orders.push({ side: 'sell', mint, token_amount: part, max_slippage_bps: 10_000 });
            selling.add(mint);
            h.tookFirstProfit = true;
            h.peakValue = 0n;
            continue;
          }
        }
        const exit =
          checkPriceExits(h, value, basis) ||
          checkTrailingStop(h, value, basis) ||
          shouldExitOnHoldTime(h, state.slot) ||
          shouldExitOnCreatorSell(c, h) ||
          shouldExitOnStaleOrFlow(c, state.slot);
        if (!exit) continue;
        orders.push(...splitSellOrders(mint, pos.token_amount, k, cap - orders.length));
        selling.add(mint);
        if (c !== undefined) c.done = true;
      }

      // Entries and adds: scan every tracked coin for a fresh whale entry or a confirming add.
      let free = state.freeCashLamports() - tx * BigInt(orders.length);
      let open = state.committedPositionCount();
      for (const c of trackedCoins.values()) {
        if (orders.length >= cap) break;
        if (c.done || c.complete) continue;
        const age = state.slot - c.createSlot;
        const isAdd = c.buysSent > 0;
        if (!isAdd && age > P.maxAge) {
          c.done = true;
          continue;
        }
        if (age < P.minAge) continue;
        if (isAdd) {
          if (c.buysSent > P.maxAdds) continue;
          if (!state.positions.has(c.mint) || selling.has(c.mint) || hasPendingBuy(state, c.mint)) continue;
        } else if (open >= state.hello.caps.max_open_positions) continue;
        const curve = state.curves.get(c.mint);
        if (curve === undefined || curve.complete) continue;
        if (c.devSold && (P.skipDevSold || isAdd)) {
          if (!isAdd) c.done = true;
          continue;
        }
        const vq = curve.virtual_quote_reserves;
        const vt = curve.virtual_token_reserves;
        if (isAdd) {
          // A second tranche once the run confirms: price stepped up from the last buy.
          if (state.slot - c.lastBuySlot < P.addDelay) continue;
          if (vq * c.lastBuyVt * BPS < c.lastBuyVq * vt * BigInt(10_000 + P.addStepBps)) continue;
          if (recentFlow(c, state.slot).net < BigInt(P.addMinFlowLamports)) continue;
          const maxAdd = state.maxBuyLamports(c.mint);
          const want = BigInt(P.addLamports);
          const amount = want < maxAdd ? want : maxAdd;
          if (amount < minBuy || free < amount + tx * 6n) continue;
          const add = splitBuyOrders(c.mint, amount, k, cap - orders.length);
          orders.push(...add);
          free -= amount + tx * BigInt(add.length);
          c.buysSent += 1;
          c.spentSent += amount;
          c.lastBuyVq = vq;
          c.lastBuyVt = vt;
          c.lastBuySlot = state.slot;
          continue;
        }
        // Whale filter: one non-creator wallet has put serious money in, the
        // curve holds real SOL, the price has not already run to the maximum.
        if (!meetsWhaleFilter(c, curve.real_quote_reserves)) continue;
        if (!meetsRunupAndFlow(c, vq, vt, state.slot)) continue;
        const room = stake - c.spentSent;
        if (room < minBuy) continue;
        const maxBuy = state.maxBuyLamports(c.mint);
        const amount = room < maxBuy ? room : maxBuy;
        if (amount < minBuy) continue;
        if (free < amount + tx * 6n) continue;
        const buys = splitBuyOrders(c.mint, amount, k, cap - orders.length);
        orders.push(...buys);
        free -= amount + tx * BigInt(buys.length);
        c.buysSent += 1;
        c.spentSent += amount;
        c.lastBuyVq = vq;
        c.lastBuyVt = vt;
        c.lastBuySlot = state.slot;
        open += 1;
      }
      return orders;
    },
  };
}
