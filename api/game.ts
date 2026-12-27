// 56 (Fifty Six), Kerala six-player rules, and the virtual players.
export type Card = { r: string; s: string; d: number }; // d = which of the two packs
export type Bid = { seat: number; kind: "bid" | "pass" | "double"; n?: number; suit?: string; only?: boolean; two?: boolean; voice?: boolean; text: string };
export type Move = { kind: string; n?: number; suit?: string; only?: boolean; plus?: number; voice?: boolean; card?: Card };

export const ORDER = ["J", "9", "A", "10", "K", "Q"];
export const VAL: Record<string, number> = { J: 3, "9": 2, A: 1, "10": 1, K: 0, Q: 0 };
export const SUITS = ["S", "H", "C", "D"];
export const NAME: Record<string, string> = { S: "Spades", H: "Hearts", C: "Clubs", D: "Diamonds" };
export const TEAM = ["Red", "Blue"];
export const GOAL = 12; // a team wins the match when it has this many points
const same = (a: Card, b: Card) => a.r === b.r && a.s === b.s && a.d === b.d;
export const pow = (c: Card) => 6 - ORDER.indexOf(c.r);
export const pts = (cs: Card[]) => cs.reduce((t, c) => t + VAL[c.r], 0);
const isTrump = (x?: string) => !!x && SUITS.includes(x);
export const rand = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n;

/** Match points for a hand. A bid that is made wins 1 up to 39, 2 from 40 and 4 for 56. One that fails gives the other team one more than that. A double adds 1 either way. */
export function stake(n: number, mult = 1, made = true) { return (n >= 56 ? 4 : n >= 40 ? 2 : 1) + (made ? 0 : 1) + (mult > 1 ? 1 : 0); }

/** Points won first cancel the other team's points, and only what is left goes to the winners. So one team at most is ahead. */
export function settle(tables: number[], win: number, paid: number) {
  const cancel = Math.min(paid, tables[1 - win]);
  return tables.map((t, i) => i === win ? t + paid - cancel : t - cancel);
}
export function newGame(dealer: number, tables = [0, 0]) {
  const deck: Card[] = [];
  for (const d of [0, 1]) for (const s of SUITS) for (const r of ORDER) deck.push({ r, s, d });
  for (let i = deck.length - 1; i > 0; i--) { const j = rand(i + 1); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hands: Card[][] = [[], [], [], [], [], []];
  for (let k = 0; k < 12; k++) hands[(dealer + 1 + k) % 6].push(...deck.splice(0, 4)); // batches of four
  return {
    phase: "bid" as "bid" | "play" | "trick" | "done" | "over", risk: 1, dealer, turn: (dealer + 1) % 6, hands, tables,
    bids: [] as Bid[], high: null as null | { n: number; suit: string; seat: number }, mult: 1, passes: 0,
    trick: [] as { seat: number; card: Card }[], last: [] as { seat: number; card: Card }[], lastWinner: -1,
    seen: [] as { seat: number; card: Card; led: string }[], got: [0, 0], tricks: [0, 0], result: null as any,
  };
}
export type Game = ReturnType<typeof newGame>;

export function winning(trick: { seat: number; card: Card }[], trump?: string) {
  let w = trick[0];
  for (const t of trick.slice(1)) {
    const up = t.card.s === w.card.s ? pow(t.card) > pow(w.card) : t.card.s === trump;
    if (up) w = t; // equal cards: the earlier one stays ahead
  }
  return w;
}
export function legal(hand: Card[], trick: { card: Card }[]) {
  const f = trick.length ? hand.filter(c => c.s === trick[0].card.s) : [];
  return f.length ? f : hand;
}
/** "Plus 1 only" is a call of its own: it tells the table that the bidder has the Jack and nothing else in a suit that another player already bid.
 * A person who has a card or two more may still say it. Virtual players do not. */
function bidText(n: number, suit: string, plus: number, only: boolean) {
  if (suit === "NT") return n + " No trump";
  return (only ? "Plus 1 only " : plus ? "Plus " + plus + " " : n + " ") + NAME[suit];
}

const canOnly = (bids: Bid[], hand: Card[], suit: string, seat: number) => isTrump(suit) && hand.filter(c => c.s === suit && c.r === "J").length === 1 && bids.some(b => b.kind === "bid" && b.suit === suit && b.seat !== seat);
/** House rule: a player's first bid must name a suit. No trump is open from that player's second turn. */
const canNoTrump = (bids: Bid[], seat: number) => bids.some(b => b.seat === seat);

/** House rule: whoever bids first in a hand cannot pass. An opening 28 names a suit with the player's highest card in it (J, 9, A, 10, K, Q). Higher openings may name any suit. */
const highSuits = (hand: Card[]) => { const top = Math.max(...hand.map(pow)); return SUITS.filter(s => hand.some(c => c.s === s && pow(c) === top)) as string[]; };

/** "Plus 2" tells the table that the bidder has two Jacks of the suit. Jack and 9 is only "plus 2" after a partner has shown the other Jack: until then the 9 can still be beaten. */
const canTwo = (bids: Bid[], hand: Card[], suit: string, seat: number) => {
  const n = (rank: string) => hand.filter(c => c.s === suit && c.r === rank).length;
  return isTrump(suit) && (n("J") === 2 || n("J") === 1 && n("9") > 0 && jackShown(bids, suit, seat));
};
/** Whether the other side has bid this suit and nobody on this seat's side has. A Jack of it is better kept quiet: telling them where it is lets them pull it. */
const onlyTheirs = (bids: Bid[], suit: string, seat: number) => { const named = bids.filter(b => b.kind === "bid" && b.suit === suit); return named.length > 0 && named.every(b => b.seat % 2 !== seat % 2); };
/** Whether a partner of this seat has shown a Jack of the suit. */
const jackShown = (bids: Bid[], suit: string, seat: number) => { const told = shows(bids); return bids.some((b, i) => b.suit === suit && b.seat !== seat && b.seat % 2 === seat % 2 && JACKS.includes(told[i])); };

/** Applies a move. Returns an error message, or "" when the move was accepted. */
export function act(g: Game, seat: number, m: Move): string {
  if (g.turn !== seat) return "It is not your turn yet.";
  const voice = !!m.voice;
  if (g.phase === "bid") {
    if (m.kind === "bid") {
      const prev = g.high?.n ?? 27, n = m.plus ? prev + Number(m.plus) : Number(m.n), suit = String(m.suit);
      if (!Number.isInteger(n) || n <= prev || n > 56) return "Bid must be from " + (prev + 1) + " to 56.";
      if (!isTrump(suit) && suit !== "NT") return "Pick a suit or no trump.";
      if (suit === "NT" && !canNoTrump(g.bids, seat)) return "Your first bid must name a suit. No trump is allowed from your second turn.";
      // A call heard by the shared screen is taken as said, because an error there would give the hand away.
      if (!g.high && n === 28 && !voice && !highSuits(g.hands[seat]).includes(suit)) return "An opening 28 must name the suit of your highest card.";
      // "Only" or "plus 2" said without the right to it counts as a plain bid. An error on the shared screen would give the hand away.
      const only = !!m.only && n === prev + 1 && canOnly(g.bids, g.hands[seat], suit, seat);
      const two = Number(m.plus) === 2 && canTwo(g.bids, g.hands[seat], suit, seat);
      g.bids.push({ seat, kind: "bid", n, suit, voice, only, two, text: bidText(n, suit, two ? 2 : Number(m.plus) === 1 ? 1 : 0, only) });
      g.high = { n, suit, seat }; g.passes = 0; g.mult = 1; // a double was on the bid before this one
    } else if (m.kind === "double") {
      if (!g.high || g.high.seat % 2 === seat % 2) return "You can only double the other team's bid.";
      if (g.mult > 1) return "This bid is doubled already.";
      g.bids.push({ seat, kind: "double", voice, text: "Double" });
      g.mult = 2; g.passes = 0; // it always counts, and everyone else gets a turn to bid higher or let it stand
    } else if (m.kind === "pass") {
      if (!g.high) return "The first bidder cannot pass. Bid 28 or more.";
      g.bids.push({ seat, kind: "pass", voice, text: "Pass" }); g.passes++;
    }
    else return "Not a bid.";
    g.turn = (seat + 1) % 6;
    if (g.high && g.passes >= 5) startPlay(g);
    return "";
  }
  if (g.phase === "play" && m.kind === "play" && m.card) {
    const card = g.hands[seat].find(c => same(c, m.card!));
    if (!card) return "You do not hold that card.";
    if (!legal(g.hands[seat], g.trick).includes(card)) return "You must follow " + NAME[g.trick[0].card.s] + ".";
    g.hands[seat] = g.hands[seat].filter(c => c !== card);
    g.trick.push({ seat, card });
    g.seen.push({ seat, card, led: g.trick[0].card.s });
    if (g.trick.length === 6) g.phase = "trick"; else g.turn = (seat + 1) % 6;
    return "";
  }
  return "You cannot do that now.";
}
function startPlay(g: Game) {
  g.phase = "play"; g.turn = (g.dealer + 1) % 6;
}
export function endTrick(g: Game) {
  const w = winning(g.trick, g.high!.suit).seat;
  g.got[w % 2] += pts(g.trick.map(t => t.card)); g.tricks[w % 2]++;
  g.last = g.trick; g.lastWinner = w; g.trick = []; g.turn = w; g.phase = "play";
  // The hand is over once the bid is made or can no longer be made. The cards left are not played.
  const side = g.high!.seat % 2, made = g.got[side] >= g.high!.n;
  if (!made && g.got[1 - side] <= 56 - g.high!.n) return;
  const win = made ? side : 1 - side, paid = stake(g.high!.n, g.mult, made || !g.risk); // a hand dealt before 1.0.10 has no risk, and ends by the points it started with
  g.tables = settle(g.tables, win, paid);
  g.result = { side, made, win, paid }; g.phase = g.tables[win] >= GOAL ? "over" : "done";
}

/** What one seat may know: its own cards plus everything already public. Virtual players get exactly this too. */
export function view(g: Game, seat: number) {
  const { hands, passes, ...pub } = g;
  const mine = seat >= 0 ? hands[seat] : [];
  return { ...pub, seat, hand: mine, counts: hands.map(h => h.length), legal: g.phase === "play" && g.turn === seat ? legal(mine, g.trick) : [] };
}
export type View = ReturnType<typeof view>;

// ---- virtual players: they only ever receive a View, never the Game ----
export const W = { base: 20.7, len: 2.1, j: 2.7, n: 1.3, oj: 2.1, on: 0.2, ntBase: 22.6, ntJ: 3.7, ntN: 0.8 }; // fitted on simulated deals;
export function estimate(hand: Card[], suit: string) {
  const c = (r: string, t: boolean) => hand.filter(x => x.r === r && (x.s === suit) === t).length;
  if (!isTrump(suit)) return W.ntBase + W.ntJ * c("J", false) + W.ntN * c("9", false);
  return W.base + W.len * hand.filter(x => x.s === suit).length + W.j * c("J", true) + W.n * c("9", true) + W.oj * c("J", false) + W.on * c("9", false);
}
/** What each bid promises. "Plus 1" shows a Jack of the suit, or its 9 once two players have shown the Jacks. "Plus 2" shows two Jacks ("JJ"), or Jack and 9 once a partner has shown the other Jack ("J9"). A bid one higher said as a plain number shows neither. */
type Shown = "J" | "9" | "JJ" | "J9" | "noJ" | "no9" | "";
const JACKS: Shown[] = ["J", "JJ", "J9"];
export function shows(bids: Bid[]): Shown[] {
  const jacks = new Map<string, Set<number>>(); let last = 27;
  return bids.map(b => {
    if (b.kind !== "bid") return "";
    const up = b.n! - last; last = b.n!;
    if (!isTrump(b.suit)) return "";
    const who = jacks.get(b.suit!) ?? new Set<number>(); jacks.set(b.suit!, who);
    if (b.two || b.text.startsWith("Plus 2 ")) { const partner = [...who].some(p => p !== b.seat && p >= 0 && p % 2 === b.seat % 2); who.add(b.seat); if (!partner) who.add(-1); return partner ? "J9" : "JJ"; } // -1: the second Jack, in the same hand
    const nine = who.size > 1 && !b.only;
    if (b.text.startsWith("Plus 1 ")) { if (!nine) who.add(b.seat); return nine ? "9" : "J"; }
    return up > 1 || who.has(b.seat) ? "" : nine ? "no9" : "noJ";
  });
}
/** Whether "plus 1" in this suit would be true for this hand now. */
function canShow(bids: Bid[], hand: Card[], suit: string, seat: number) {
  const next = shows([...bids, { seat, kind: "bid", n: 99, suit, text: "Plus 1 " }]).at(-1);
  return hand.some(c => c.s === suit && c.r === (next === "9" ? "9" : "J"));
}
/** The version of the players' brain, saved with every hand. Each fix that goes live adds one; CHANGES.md says what changed. */
export const VERSION = "1.0.23";
/** ms = how long to think before moving. 0 uses the quick rules only, which are also how imagined hands are played out. */
export function botMove(v: View, ms = THINK): Move {
  if (v.phase === "bid") {
    const m = ms ? thinkBid(v, ms) : botBid(v);
    // "Plus 1" is a promise (see shows), so they say it only when it is true. Any other raise is said as the plain number.
    if (m.kind !== "bid" || !isTrump(m.suit) || m.n !== (v.high?.n ?? 27) + 1) return m;
    // "Plus 1 only" is the Jack with no other card of the suit. "Plus 1" is the Jack with other cards to support it.
    if (canOnly(v.bids, v.hand, m.suit!, v.seat) && v.hand.filter(c => c.s === m.suit).length === 1) return { ...m, plus: 1, only: true };
    return canShow(v.bids, v.hand, m.suit!, v.seat) ? { ...m, plus: 1 } : m;
  }
  return { kind: "play", card: ms ? thinkCard(v, ms) : quickCard(v) };
}
export const THINK = Number(Bun.env.THINK ?? 500);
const LIKE = { j: 5, o: 1.5 }; // how much likelier a suit's bidder is to hold its Jacks, and its other cards

function botBid(v: View): Move {
  const me = v.seat, ally = (s: number) => s % 2 === me % 2;
  // Partners' bids add to a suit, opponents' bids take away from it.
  const score = (s: string) => {
    let e = estimate(v.hand, s);
    for (const p of [0, 1, 2, 3, 4, 5]) {
      if (p === me) continue;
      const b = v.bids.filter(x => x.seat === p && x.kind === "bid" && x.suit === s).at(-1);
      if (b) e += ally(p) ? 3 : -3;
    }
    return e;
  };
  const best = (!v.high ? highSuits(v.hand) : canNoTrump(v.bids, me) ? [...SUITS, "NT"] : SUITS).map(s => ({ s, e: score(s) })).sort((a, b) => b.e - a.e)[0];
  const hi = v.high;
  if (hi && v.mult < 2 && !ally(hi.seat) && score(hi.suit) > 56 - hi.n + 5) return { kind: "double" };
  if (!hi) return { kind: "bid", n: 28, suit: best.s };
  const n = hi.n + 1, mine = ally(hi.seat);
  if (best.e < n + 2 || (mine && (hi.suit === best.s || n >= 40 || best.e < score(hi.suit) + 2))) return { kind: "pass" };
  return { kind: "bid", n, suit: best.s };
}

function quickCard(v: View): Card {
  const mine = new Int32Array(24);
  for (const c of v.hand.map(cardNo)) mine[v.seat * 4 + ((c / 12) | 0)] |= 1 << c % 12;
  const pick = plain(tableOf(v, mine));
  return v.legal.find(c => cardNo(c) === pick)!;
}

// ---- thinking ahead: imagined deals are played on bit masks, one 12-bit mask per player and suit ----
// A card is suit * 12 + rank * 2 + copy, with ranks from the weakest: Q K 10 A 9 J. A "kind" is the card without its copy.
const RANKS = [...ORDER].reverse(), WORTH = RANKS.map(r => VAL[r]);
const cardNo = (c: Card) => SUITS.indexOf(c.s) * 12 + RANKS.indexOf(c.r) * 2 + c.d;
const COUNT = Uint8Array.from({ length: 4096 }, (_, m) => m.toString(2).replaceAll("0", "").length);
const HIGH = Int8Array.from({ length: 4096 }, (_, m) => 31 - Math.clz32(m)); // the best card in a mask, -1 when empty
const LOW = Int8Array.from({ length: 4096 }, (_, m) => 31 - Math.clz32(m & -m));
const ABOVE = RANKS.map((_, r) => (4095 << (r * 2 + 2)) & 4095);
/** A hand in progress. void[p] has a bit for every suit that player p has run out of. jacks[p] is how many trump Jacks player p has shown in the bidding. */
type Table = { hands: Int32Array; seen: Int32Array; void: Int32Array; trick: Int32Array; size: number; best: number; turn: number; got: [number, number]; trump: number; bidder: number; call: number[]; jacks: number[] };

function lay(t: Table, c: number) {
  const p = t.turn, s = (c / 12) | 0, b = c % 12;
  t.hands[p * 4 + s] &= ~(1 << b); t.seen[s] |= 1 << b;
  if (!t.size) t.best = p;
  else {
    const led = (t.trick[0] / 12) | 0, w = t.trick[(t.best - p + t.size + 6) % 6], ws = (w / 12) | 0;
    if (s !== led) t.void[p] |= 1 << led;
    if (s === ws ? b >> 1 > (w % 12) >> 1 : s === t.trump) t.best = p;
  }
  t.trick[t.size++] = c; t.turn = (p + 1) % 6;
  if (t.size === 6) {
    for (let i = 0; i < 6; i++) t.got[t.best % 2] += WORTH[(t.trick[i] % 12) >> 1];
    t.turn = t.best; t.size = 0;
  }
}
// Found by playing 40,000 hands for each setting. When a partner wins the round, give a 9, Ace or 10 but keep Jacks and high trumps, which win rounds of their own.
// give: how many better cards may still be out when a partner will probably win. 
const PLAIN = { j: 0.5, tj: -9, t9: -5, t1: -3, t0: -4, give: 3, short: 0.3 };
/** House plan for the side that won the bid: pull the other side's trumps first, until it has none. Says whether the player who leads should lead a trump now:
 * always on the first card of the hand, then with a trump that nothing outside can beat, or with any trump when a partner has shown a Jack that is still to come. */
function pulls(t: Table) {
  const me = t.turn, T = t.trump, m = T < 0 ? 0 : t.hands[me * 4 + T];
  if (!m || (t.bidder - me) % 2) return false;
  const left = 4095 & ~(t.seen[T] | m); // trumps that others may hold
  if (!left || t.void[(me + 1) % 6] & t.void[(me + 3) % 6] & t.void[(me + 5) % 6] & 1 << T) return false;
  if (!(t.seen[0] | t.seen[1] | t.seen[2] | t.seen[3])) return true;
  return !(ABOVE[HIGH[m] >> 1] & left) || left >> 10 > 0 && t.jacks[(me + 2) % 6] + t.jacks[(me + 4) % 6] > 0;
}
/** The sensible ordinary card for whoever is to play, from that player's own cards and what has been shown. */
function plain(t: Table): number {
  const me = t.turn, at = me * 4, H = t.hands, T = t.trump, n = t.size;
  if (!n) {
    const left = T < 0 ? 0 : 12 - COUNT[t.seen[T] | H[at + T]]; // trumps that others may hold
    const foes = t.void[(me + 1) % 6] | t.void[(me + 3) % 6] | t.void[(me + 5) % 6];
    if (pulls(t)) { const m = H[at + T], h = HIGH[m]; return T * 12 + (ABOVE[h >> 1] & ~(t.seen[T] | m) ? LOW[m] : h); }
    let pick = -1, len = 99;
    for (let s = 0; s < 4; s++) if (s !== T) {
      const m = H[at + s], h = HIGH[m];
      if (!m || ABOVE[h >> 1] & ~(t.seen[s] | m)) continue; // only a card that nothing outside can beat
      if (!(left && foes >> s & 1) && COUNT[m] < len) { len = COUNT[m]; pick = s * 12 + h; }
    }
    if (pick >= 0) return pick;
    const a = t.call[me];
    if (a >= 0 && H[at + a]) return a * 12 + LOW[H[at + a]];
    let short = -1, best = 99; // a low card from a short suit, to run out of it
    for (let s = 0; s < 4; s++) if (H[at + s] && s !== T) {
      const b = LOW[H[at + s]], v = COUNT[H[at + s]] * PLAIN.short + WORTH[b >> 1];
      if (v < best) { best = v; short = s * 12 + b; }
    }
    return short < 0 ? cheapest(H, at, T) : short;
  }
  const led = (t.trick[0] / 12) | 0, w = t.trick[(t.best - me + n + 6) % 6], ws = (w / 12) | 0, wr = (w % 12) >> 1;
  const own = H[at + led], ally = (t.best - me) % 2 === 0;
  let ruff = 0; // suits that an opponent still to play has run out of
  for (let k = 1; k <= 5 - n; k += 2) ruff |= t.void[(me + k) % 6];
  const last = n === 5, holds = (s: number, r: number) => last || (!(ABOVE[r] & ~(t.seen[s] | H[at + s])) && (s === T || T < 0 || !(ruff >> led & 1)));
  if (ally && holds(ws, wr)) return richest(H, at, T, own ? led : -1);
  if (ally && n >= 3 && !(ruff >> led & 1) && (ws === T || T < 0 || ws === led)) { // one opponent still to play: likely enough to stand
    if (COUNT[ABOVE[wr] & ~(t.seen[ws] | H[at + ws])] <= (n === 4 ? PLAIN.give : PLAIN.give - 1)) return richest(H, at, T, own ? led : -1);
  }
  if (!ally || wr < 3) {
    if (own) {
      const h = HIGH[own];
      if (ws === led && h >> 1 > wr && holds(led, h >> 1)) return led * 12 + h;
    } else if (T >= 0) {
      const beats = ws === T ? H[at + T] & ABOVE[wr] : H[at + T];
      if (beats) {
        for (let m = beats; m; m &= m - 1) if (holds(T, LOW[m] >> 1)) return T * 12 + LOW[m];
        for (let i = 0; i < n; i++) if (WORTH[(t.trick[i] % 12) >> 1]) return T * 12 + LOW[beats];
      }
    }
  }
  return own ? led * 12 + LOW[own] : cheapest(H, at, T);
}
function cheapest(H: Int32Array, at: number, T: number) {
  let pick = -1, low = 99;
  for (let s = 0; s < 4; s++) if (H[at + s]) {
    const b = LOW[H[at + s]], v = WORTH[b >> 1] + (s === T ? 2.5 : 0) + b / 100;
    if (v < low) { low = v; pick = s * 12 + b; }
  }
  return pick;
}
function richest(H: Int32Array, at: number, T: number, only: number) {
  let pick = -1, top = -99;
  for (let s = 0; s < 4; s++) if (H[at + s] && (only < 0 || s === only)) {
    for (let m = H[at + s]; m; m &= m - 1) {
      const b = LOW[m], k = b >> 1, v = s === T ? k > 4 ? PLAIN.tj : k > 3 ? PLAIN.t9 : k > 1 ? PLAIN.t1 : PLAIN.t0 : k > 4 ? PLAIN.j : WORTH[k];
      if (v > top) { top = v; pick = s * 12 + b; }
    }
  }
  return pick;
}

/** How well six hands fit the bidding, as a weight. Bidders are likely strong in their suit, and players who passed early are not. */
const FIT = { bid: 0.7, pass: 0.5, nt: 0.8, lie: 0.06, quiet: 0.35, alone: 0.4, high: 0.9, from: 37, backed: 4 };
function strength(H: Int32Array, p: number, s: number) {
  let e = W.base;
  for (let k = 0; k < 4; k++) { const m = H[p * 4 + k], j = COUNT[m >> 10], n = COUNT[(m >> 8) & 3]; e += k === s ? W.len * COUNT[m] + W.j * j + W.n * n : W.oj * j + W.on * n; }
  return e;
}
/** Imagines deals that fit everything this seat knows: its own hand, the cards shown, suits players ran out of, and the bidding. */
function dealer(v: View, ms: number) {
  const start = new Int32Array(24), shown = new Int32Array(4), out = new Int32Array(6), left = [...v.counts], pool: number[] = [];
  for (const x of v.seen) { const c = cardNo(x.card); shown[(c / 12) | 0] |= 1 << c % 12; if (x.led !== x.card.s) out[x.seat] |= 1 << SUITS.indexOf(x.led); }
  const had = new Int32Array(24); // what each player has already played counts towards what they bid on
  for (const x of v.seen) { const c = cardNo(x.card); had[x.seat * 4 + ((c / 12) | 0)] |= 1 << c % 12; }
  for (const c of v.hand.map(cardNo)) start[v.seat * 4 + ((c / 12) | 0)] |= 1 << c % 12;
  for (let c = 0; c < 48; c++) if (!((shown[(c / 12) | 0] | start[v.seat * 4 + ((c / 12) | 0)]) >> c % 12 & 1)) pool.push(c);
  left[v.seat] = 0;
  const said = v.bids.map(b => ({ ...b, s: SUITS.indexOf(b.suit ?? "") })), like = new Float64Array(6 * 48).fill(1);
  const told = shows(v.bids);
  // An opening 28 is forced: it says which suit the highest card is in, and nothing about strength.
  const opened = said.find(b => b.kind === "bid"), forced = opened?.n === 28 && opened.s >= 0 && opened.seat !== v.seat ? opened : null;
  if (forced && told[said.indexOf(forced)] === "noJ") for (let s = 0; s < 4; s++) like.fill(0.2, forced.seat * 48 + s * 12 + 10, forced.seat * 48 + s * 12 + 12);
  said.forEach((b, i) => {
    if (b.kind !== "bid" || b.s < 0) return;
    const say = told[i], at = b.seat * 48 + b.s * 12, out = had[b.seat * 4 + b.s] >> 10;
    for (let k = 0; k < 12; k++) {
      const J = k > 9, nine = k > 7 && !J;
      like[at + k] = b.only ? J ? out ? 0.3 : 15 : 0.3 : J ? JACKS.includes(say) ? out ? 1.5 : 12 : say === "noJ" ? 0.5 : Math.max(like[at + k], LIKE.o) : nine && (say === "J9" || say === "9") ? 6 : Math.max(like[at + k], LIKE.o);
    }
  });
  // The first thing each other player said is the most honest one. Later calls depend on partners.
  const first = said.filter((b, i) => b.seat !== v.seat && said.findIndex(x => x.seat === b.seat) === i && b.kind !== "double" && b !== forced).map(b => ({ ...b, at: said.slice(0, said.indexOf(b)).reduce((t, x) => x.kind === "bid" ? x.n! : t, 27) + 1 }));
  // A jump to 40 or more, and whether a partner had named the suit before it.
  const high = said.map((b, i) => ({ ...b, at: said.slice(0, i).reduce((t, x) => x.kind === "bid" ? x.n! : t, 27), backed: said.some((x, k) => k < i && x.kind === "bid" && x.s === b.s && x.seat !== b.seat && x.seat % 2 === b.seat % 2) }))
    .filter(b => b.kind === "bid" && b.s >= 0 && b.seat !== v.seat && b.n! >= 40 && b.at < 39);
  const free = new Int32Array(6), ws = new Float64Array(6), full = new Int32Array(24);
  const once = (go: number) => {
    const H = start.slice(); free.set(left);
    const order = pool.map(c => { let k = Math.random() * 0.4 - (c % 12 > 9 ? 0.5 : 0); for (let p = 0; p < 6; p++) if (free[p] && !(out[p] >> ((c / 12) | 0) & 1)) k++; return { c, k }; }).sort((a, b) => a.k - b.k);
    for (const { c } of order) {
      const s = (c / 12) | 0; let sum = 0, p = 0;
      for (; p < 6; p++) sum += ws[p] = free[p] && (go > 40 || !(out[p] >> s & 1)) ? free[p] * like[p * 48 + c] : 0;
      if (!sum) return null;
      let x = Math.random() * sum;
      for (p = 0; p < 5 && (x -= ws[p]) > 0; p++);
      while (!ws[p]) p = (p + 5) % 6;
      free[p]--; H[p * 4 + s] |= 1 << c % 12;
    }
    return H;
  };
  const fit = (H: Int32Array) => {
    let w = 1;
    for (let i = 0; i < 24; i++) full[i] = H[i] | had[i];
    if (forced) {
      const top = (m: number) => m ? (31 - Math.clz32(m)) >> 1 : -1, at = forced.seat * 4;
      if (Math.max(...[0, 1, 2, 3].map(s => top(full[at + s]))) > top(full[at + forced.s])) w *= FIT.lie;
    }
    said.forEach((b, i) => { // what each bid promised should be true of the imagined hand
      if (b.seat === v.seat || !told[i]) return;
      const m = full[b.seat * 4 + b.s], J = COUNT[m >> 10], nine = (m >> 8) & 3, say = told[i];
      if (say === "J" ? !J : say === "9" ? !nine : say === "JJ" ? J < 2 : say === "J9" ? J < 2 && !(J && nine) : false) w *= FIT.lie;
      else if (b.only) w *= FIT.alone ** (COUNT[m & 1023] + COUNT[(m >> 10)] - 1); // other cards of the suit, which a person may still have
      else if (say === "J" && COUNT[m] === 1 && said.some((x, k) => k < i && x.kind === "bid" && x.s === b.s && x.seat !== b.seat)) w *= FIT.alone; // would have been "only"
      else if (say === "noJ" ? J : say === "no9" ? nine : false) w *= FIT.quiet;
    });
    for (const b of said) if (b.kind === "bid" && b.seat !== v.seat && b.s < 0) { // no trump: strength in Jacks and 9s across the suits
      let e = W.ntBase; for (let s = 0; s < 4; s++) { const m = full[b.seat * 4 + s]; e += W.ntJ * COUNT[m >> 10] + W.ntN * COUNT[(m >> 8) & 3]; }
      w *= 0.05 + 1 / (1 + Math.exp(-FIT.nt * (e - 29)));
    }
    // Such a jump promises a strong hand in the suit, more so without a partner who named it.
    for (const b of high) w *= 0.05 + 1 / (1 + Math.exp(-FIT.high * (strength(full, b.seat, b.s) + (b.backed ? FIT.backed : 0) - FIT.from)));
    for (const b of first) if (b.kind === "pass" || b.s >= 0) {
      let e = 0; for (let s = 0; s < 4; s++) if (b.kind === "pass" || s === b.s) e = Math.max(e, strength(full, b.seat, s));
      w *= b.kind === "pass" ? 0.15 + 1 / (1 + Math.exp(FIT.pass * (e - b.at - 2))) : 0.05 + 1 / (1 + Math.exp(-FIT.bid * (e - b.at)));
    }
    return w;
  };
  // Imagine as many deals as time allows, then draw from them by how well each fits what was said and shown.
  const all: Int32Array[] = [], sum: number[] = [], end = performance.now() + ms;
  for (let go = 0, t = 0; all.length < 60 || go & 15 || performance.now() < end && all.length < 20000; go++) {
    const H = once(all.length ? go % 41 : go);
    if (H) { t += fit(H); all.push(H); sum.push(t); }
  }
  return () => {
    const x = Math.random() * sum[sum.length - 1];
    let lo = 0, hi = sum.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < x) lo = m + 1; else hi = m; }
    return all[lo].slice();
  };
}
function tableOf(v: View, hands: Int32Array, high = v.high!): Table {
  const t: Table = { hands: hands.slice(), seen: new Int32Array(4), void: new Int32Array(6), trick: new Int32Array(6), size: 0, best: 0, turn: v.seat, got: [v.got[0], v.got[1]], trump: SUITS.indexOf(high.suit), bidder: high.seat, call: [], jacks: [0, 0, 0, 0, 0, 0] };
  for (const x of v.seen) { const c = cardNo(x.card); t.seen[(c / 12) | 0] |= 1 << c % 12; if (x.led !== x.card.s) t.void[x.seat] |= 1 << SUITS.indexOf(x.led); }
  const told = shows(v.bids); // a shown Jack counts until that player has played it
  v.bids.forEach((b, i) => { if (b.suit === high.suit && JACKS.includes(told[i])) t.jacks[b.seat] = told[i] === "JJ" ? 2 : 1; });
  for (const x of v.seen) if (x.card.r === "J" && x.card.s === high.suit && t.jacks[x.seat]) t.jacks[x.seat]--;
  v.trick.forEach((x, i) => { t.trick[i] = cardNo(x.card); });
  t.size = v.trick.length;
  if (t.size) t.best = winning(v.trick, high.suit).seat;
  for (let p = 0; p < 6; p++) t.call[p] = SUITS.indexOf(v.bids.filter(b => b.kind === "bid" && b.seat % 2 === p % 2 && b.seat !== p && b.suit !== "NT").at(-1)?.suit ?? "");
  return t;
}
/** Plays on until the bid is certain to be made or lost. Returns whether it is made. */
function finish(t: Table, need: number, side: number) {
  while (t.got[side] < need && t.got[1 - side] <= 56 - need) lay(t, plain(t));
  return t.got[side] >= need;
}

/** Suits in which a partner has shown a Jack that is still to come. */
function promised(v: View) {
  const told = shows(v.bids), suits = new Set<string>();
  v.bids.forEach((b, i) => {
    if (b.seat === v.seat || b.seat % 2 !== v.seat % 2 || !JACKS.includes(told[i])) return;
    const gone = v.seen.filter(x => x.seat === b.seat && x.card.s === b.suit && x.card.r === "J").length;
    if (gone < (told[i] === "JJ" ? 2 : 1)) suits.add(b.suit!);
  });
  return suits;
}
/** House plan "handover": the player who leads plays their own Jacks first. When those are finished, they lead a card of a suit
 * in which a partner has shown a Jack, so that the partner wins the round and takes over. */
function handover(v: View, t: Table, own: Int32Array, opts: Card[]) {
  const foes = [1, 3, 5].map(k => (v.seat + k) % 6), left = t.trump < 0 ? 0 : 12 - COUNT[t.seen[t.trump] | own[v.seat * 4 + t.trump]];
  // Defending with the trump Jack alone while the other one is still out: lead it now. The first of two equal cards wins, and later it would fall to theirs.
  const alone = left && (t.bidder - v.seat) % 2 && own[v.seat * 4 + t.trump] >> 10 && COUNT[own[v.seat * 4 + t.trump]] === 1 && !(t.seen[t.trump] >> 10);
  if (alone) return opts.filter(c => c.s === v.high!.suit);
  const safe = (c: Card) => { // nobody on the other side is likely to trump it
    const s = SUITS.indexOf(c.s);
    return !left || foes.every(p => t.void[p] >> t.trump & 1) || !foes.some(p => t.void[p] >> s & 1) && 12 - COUNT[t.seen[s] | own[v.seat * 4 + s]] > 3;
  };
  const side = opts.filter(c => c.s !== v.high!.suit && safe(c)), jacks = side.filter(c => c.r === "J");
  if (jacks.length) return jacks;
  const suits = promised(v), give = side.filter(c => suits.has(c.s));
  return give.length ? give : opts;
}
/** For the handover: when throwing a card on another suit, do not part with the last card of a suit that a partner waits for. */
function keepOne(v: View, opts: Card[]) {
  if (opts[0].s === v.trick[0].card.s) return opts;
  const suits = promised(v), rest = opts.filter(c => !(suits.has(c.s) && c.s !== v.high!.suit && v.hand.filter(x => x.s === c.s).length === 1));
  return rest.some(c => c.s !== v.high!.suit) ? rest : opts;
}

/** Every player thinks alone: the imagined deals and the tree below are made new for each move from that player's own view, and thrown away after it.
 * One tree covers all the deals a player imagines, so nobody in it can use cards they would not see. */
const TUNE = { c: 0.35, points: 0.35, deal: 0.25, fpu: 0.2, depth: 99 };
function thinkCard(v: View, ms: number): Card {
  let opts = v.legal.filter((c, i) => v.legal.findIndex(x => x.r === c.r && x.s === c.s) === i);
  if (!v.trick.length) { // the house plan comes first: the best trump if nothing can beat it, or else the trump that thinking ahead likes most
    const own = new Int32Array(24); for (const c of v.hand.map(cardNo)) own[v.seat * 4 + ((c / 12) | 0)] |= 1 << c % 12;
    const t = tableOf(v, own), m = own[v.seat * 4 + t.trump];
    if (!pulls(t)) opts = handover(v, t, own, opts); else { const top = HIGH[m] >> 1, sure = !(ABOVE[top] & ~(t.seen[t.trump] | m)); opts = opts.filter(c => c.s === v.high!.suit && (!sure || c.r === RANKS[top])); }
  }
  else opts = keepOne(v, opts);
  if (opts.length === 1) return opts[0];
  const hi = v.high!, side = hi.seat % 2;
  if (v.got[side] >= hi.n || v.got[1 - side] > 56 - hi.n) ms = Math.min(ms, 40); // already won or lost
  const NODES = Math.min(60000, 500 + ms * 200 | 0), path: number[] = [];
  const kids = new Int32Array(NODES * 24), tries = new Int32Array(NODES * 24), chances = new Int32Array(NODES * 24), sums = new Float64Array(NODES * 24);
  let used = 1;
  const end = performance.now() + ms, deal = dealer(v, ms * TUNE.deal);
  const root = tableOf(v, new Int32Array(24)), decided = v.got[side] >= hi.n || v.got[1 - side] > 56 - hi.n;
  for (let k = 0; k & 15 || performance.now() < end; k++) {
    const t: Table = { ...root, hands: deal(), seen: root.seen.slice(), void: root.void.slice(), trick: root.trick.slice(), got: [...root.got] };
    let node = 0, cards = v.counts.reduce((a, b) => a + b); path.length = 0;
    let avg = 0.5; // how this line of play has gone so far, for the bidding side
    while (cards && path.length < TUNE.depth && (decided || (t.got[side] < hi.n && t.got[1 - side] <= 56 - hi.n))) {
      const at = t.turn * 4, led = t.size ? (t.trick[0] / 12) | 0 : -1, follow = led >= 0 && t.hands[at + led] ? led : -1, mine = t.turn % 2 === side;
      let pick = -1, best = -1, fresh = 0;
      for (let s = 0; s < 4; s++) if (follow < 0 || s === follow) for (let m = t.hands[at + s]; m;) {
        const b = LOW[m], i = node * 24 + s * 6 + (b >> 1); m &= ~(3 << (b & ~1));
        chances[i]++;
        let u: number;
        if (!tries[i]) { fresh++; u = (node ? TUNE.fpu + (mine ? avg : 1 - avg) : 10) + Math.random() * 0.01; }
        else { const mean = sums[i] / tries[i]; u = (mine ? mean : 1 - mean) + TUNE.c * Math.sqrt(Math.log(chances[i]) / tries[i]); }
        if (u > best) { best = u; pick = s * 12 + b; }
      }
      if (fresh && node) { const q = plain(t), i = node * 24 + (q >> 1); if (!tries[i]) pick = q; } // the ordinary card is tried first
      const i = node * 24 + (pick >> 1); path.push(i); lay(t, pick); cards--;
      if (!tries[i]) break;
      avg = sums[i] / tries[i];
      if (!kids[i]) {
        if (used >= NODES) break;
        kids[i] = used; used++;
      }
      node = kids[i];
    }
    // Making or beating the bid is what counts. Points only settle the order between equally good cards.
    const made = decided ? 0.5 : +finish(t, hi.n, side);
    if (decided) for (let c = t.hands.reduce((a, m) => a + COUNT[m], 0); c > 0; c--) lay(t, plain(t));
    const r = made * (1 - TUNE.points) + TUNE.points * (0.5 + (t.got[side] - t.got[1 - side]) / 112);
    for (const i of path) { tries[i]++; sums[i] += r; }
  }
  const n = (c: Card) => tries[cardNo(c) >> 1]; // the card looked at most is the best one
  return opts.reduce((a, c) => n(c) > n(a) ? c : a);
}

/** Tuned by playing thousands of deals against each other. keep: points held in reserve; the rest say how much better a call must look.
 * tellTo and habit: up to which bid a Jack is shown, and how much worse than passing that may look. */
export const BID = { keep: 0, more: 0.3, over: 0.2, double: -0.3, thin: 0.3, two: 0.1, show: 0.15, tell: 0.3, short: 4, some: 2, nt: 5, jump: 0.1, tellTo: 34, habit: 2.2, first: 1, score: 1 };
/** What a score is worth to a team that leads by that much, in points, the first points of a match being worth 1 each. It is the chance of winning the match,
 * from how often hands are won by 1, 2, 3 and 4 points. So points count for more or less when a team is close to the end of the match. */
const LEAD = (() => {
  const by = [0, 0.27, 0.37, 0.29, 0.07], chance = Array.from({ length: 2 * GOAL + 1 }, () => 0.5), at = (d: number) => d >= GOAL ? 1 : d <= -GOAL ? 0 : chance[d + GOAL];
  for (let k = 0; k < 1500; k++) for (let d = 1 - GOAL; d < GOAL; d++) chance[d + GOAL] = by.reduce((t, p, x) => t + p * (at(d + x) + at(d - x)) / 2, 0);
  const one = at(1) - at(0);
  return (d: number) => (at(d) - 0.5) / one;
})();
function thinkBid(v: View, ms: number): Move {
  const me = v.seat, hi = v.high, min = (hi?.n ?? 27) + 1, mine = !!hi && hi.seat % 2 === me % 2, end = performance.now() + ms, deal = dealer(v, ms * TUNE.deal);
  // The bidding side's points in each imagined deal, for every suit I could name and for the bid that stands.
  const calls = min > 56 ? [] : (canNoTrump(v.bids, me) ? [...SUITS, "NT"] : SUITS).map(suit => ({ suit, seat: me })), all = hi ? [...calls, { suit: hi.suit, seat: hi.seat }] : calls;
  const pts = all.map(() => [] as number[]);
  // Measured over thousands of hands: bids on a suit the player holds only a card or two of, and No trump, come in less often than they look.
  // A Jack or 9 not shown yet makes up for a short suit that a partner named.
  const off = all.map((c, i) => {
    if (i >= calls.length) return 0;
    if (!isTrump(c.suit)) return BID.nt;
    const n = v.hand.filter(x => x.s === c.suit).length, partner = v.bids.some(b => b.kind === "bid" && b.suit === c.suit && b.seat !== me && b.seat % 2 === me % 2);
    return n > 3 ? 0 : n === 3 || partner && canShow(v.bids, v.hand, c.suit, me) ? BID.some : BID.short;
  });
  const base = all.map(c => ({ ...tableOf(v, new Int32Array(24), { n: min, ...c }), turn: (v.dealer + 1) % 6 }));
  for (let k = 0; k < 40 || performance.now() < end; k++) {
    const H = deal();
    base.forEach((b, i) => {
      const t: Table = { ...b, hands: H.slice(), seen: new Int32Array(4), void: new Int32Array(6), trick: new Int32Array(6), got: [0, 0] };
      for (let c = 0; c < 48; c++) lay(t, plain(t));
      pts[i].push(t.got[all[i].seat % 2] - off[i]);
    });
  }
  const edge = (p: number[], n: number) => 2 * p.filter(x => x >= n + BID.keep).length / p.length - 1;
  // What a bid is worth to the team that makes it, by the match score as it stands. The other side doubles when that costs the bidders more.
  const lead = BID.score ? v.tables[me % 2] - v.tables[1 - me % 2] : 0;
  const worth = (p: number[], n: number, ahead = lead, double = 0) => { const made = (1 + edge(p, n)) / 2; return made * (LEAD(ahead + stake(n, double + 1)) - LEAD(ahead)) + (1 - made) * (LEAD(ahead - stake(n, double + 1, false)) - LEAD(ahead)); };
  const risky = (p: number[], n: number, ahead = lead) => Math.min(worth(p, n, ahead), worth(p, n, ahead, 1));
  // Passing leaves the standing bid as it is, doubled or not.
  const theirs = hi ? pts[all.length - 1] : [], stay = !hi ? 0 : v.mult > 1 ? (mine ? worth(theirs, hi.n, lead, 1) : -worth(theirs, hi.n, -lead, 1)) : mine ? risky(theirs, hi.n) : -worth(theirs, hi.n, -lead);
  let best = { s: "", n: 0, e: -99 }, raise = -99;
  const open28 = highSuits(v.hand), held = SUITS.filter(s => v.hand.some(x => x.s === s && x.r === "J")), backed = held.filter(s => v.hand.filter(x => x.s === s).length > 1), jacked = backed.length ? backed : held;
  calls.forEach((c, i) => {
    if (mine && c.suit === hi!.suit) raise = risky(pts[i].map(x => x + off[i]), min); // judged like the standing bid
    if (isTrump(c.suit) && !v.hand.some(x => x.s === c.suit)) return; // never a suit they have none of
    if (!hi && jacked.length && !jacked.includes(c.suit)) return; // the first bidder shows a Jack if there is one, best with other cards of its suit
    // Naming a suit without its Jack, or a partner's without the Jack or three cards, misleads partners. It needs a better reason.
    const own = v.hand.filter(x => x.s === c.suit), J = own.some(x => x.r === "J");
    if (J && own.length === 1 && onlyTheirs(v.bids, c.suit, me)) return;
    const partner = v.bids.some(b => b.kind === "bid" && b.suit === c.suit && b.seat !== me && b.seat % 2 === me % 2);
    const thin = isTrump(c.suit) && !J && !(partner && own.length > 2) ? BID.thin : 0;
    // Outbid, but a partner named this suit and I hold its Jack or 9: showing it now keeps partners in the bidding, which is worth a small risk.
    const tell = hi && !mine && partner && !v.bids.some(b => b.seat === me && b.suit === c.suit) && canShow(v.bids, v.hand, c.suit as any, me) ? BID.tell : 0;
    // Jumping before partners have heard from this player costs what they would have said.
    const early = v.bids.some(b => b.seat === me) ? 0 : BID.jump;
    // The first bidder says 28 in the suit of the highest card, or at least 29 in any other suit.
    const from = hi || open28.includes(c.suit) ? min : 29;
    // The first bidder never jumps: partners have not spoken yet, and starting low lets them show their Jacks.
    for (const n of hi ? [from, 40, 56] : [from]) if (n >= min) { const e = risky(pts[i], n) - thin + tell - (n > from ? early : 0); if (e > best.e) best = { s: c.suit, n, e }; }
  });
  // House plan: while the bidding is low, players show a Jack instead of passing, on their first turn or when the other side holds the bid.
  // Partners learn what the team has, and the other side does not get a cheap bid. They leave it only when passing looks far better on this hand.
  let show: Move | null = null;
  if (min <= BID.tellTo && (!mine || !v.bids.some(b => b.seat === me))) {
    let top = -99;
    calls.forEach((c, i) => {
      const own = v.hand.filter(x => x.s === c.suit);
      if (onlyTheirs(v.bids, c.suit, me)) return;
      // The Jack comes with another card of the suit, unless a partner already bid that suit ("plus 1 only").
      if (v.bids.some(b => b.seat === me && b.suit === c.suit) || !own.some(x => x.r === "J") || own.length < 2 && !canOnly(v.bids, v.hand, c.suit, me) || !canShow(v.bids, v.hand, c.suit, me)) return;
      const e = risky(pts[i], min), sum = pts[i].reduce((a, b) => a + b, 0) / pts[i].length;
      if (e > stay - BID.habit && sum > top) { top = sum; show = { kind: "bid", n: min, suit: c.suit, ...(canTwo(v.bids, v.hand, c.suit, me) && min < BID.tellTo ? { n: min + 1, plus: 2 } : {}) }; }
    });
  }
  const twice = hi ? -worth(theirs, hi.n, -lead, 1) : 0;
  if (hi && !mine && v.mult < 2 && !(show && BID.first) && edge(theirs, hi.n) < BID.double && twice >= best.e && twice >= stay) return { kind: "double" };
  if (!hi || best.e > stay + (mine ? BID.more : BID.over)) { // the first bidder cannot pass
    // Two Jacks, or Jack and 9: worth telling partners with "plus 2" when the extra point is cheap.
    const i = SUITS.indexOf(best.s);
    if (best.n === min && min < 56 && stake(min + 1) === stake(min) && canTwo(v.bids, v.hand, best.s, me) && !v.bids.some(b => b.seat === me && b.suit === best.s) && risky(pts[i], min + 1) > best.e - BID.two) return { kind: "bid", n: min + 1, suit: best.s, plus: 2 };
    return { kind: "bid", n: best.n, suit: best.s };
  }
  // A partner holds the bid in this suit and I can show its Jack or 9 with "plus 1": say so, once, when one more point costs next to nothing.
  if (mine && hi!.seat !== me && isTrump(hi!.suit) && !v.bids.some(b => b.seat === me && b.suit === hi!.suit) && canShow(v.bids, v.hand, hi!.suit, me) && raise > stay - BID.show)
    return { kind: "bid", n: min, suit: hi!.suit };
  if (show) return show;
  return { kind: "pass" };
}
