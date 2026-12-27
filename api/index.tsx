import QRCode from "qrcode";
import { createHash } from "node:crypto";
import { networkInterfaces } from "node:os";
import { existsSync, mkdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
/** Voice and video calls. */
/** The project's folder, where saved files go, and the folder with everything the browser loads. */
const ROOT = import.meta.dir + "/..", UI = ROOT + "/ui";
const calls: typeof import("./calls.ts") | null = await import(import.meta.dir + "/calls.ts").catch(() => null);
import { act, endTrick, NAME, newGame, ORDER, pow, pts, rand, settle, SUITS, TEAM, THINK, VERSION, view, winning, botMove } from "./game.ts";
import type { Game, Move, View } from "./game.ts";
/** Set where strangers can reach the game: the pages meant only for the computer that runs it are off, and visitors are told apart by the proxy's X-Real-IP. */
const HOSTED = Bun.env.HOSTED === "1";

// ---- tables and connections ----
type Seat = { name: string; token: string; bot: boolean; ready?: boolean; voice?: string; sex?: string };
type Room = { code: string; seats: (Seat | null)[]; screen: string; socks: Set<any>; g: Game | null; chat: { name: string; text: string }[]; timer: any; used: number; hist: Past[]; cast?: number[]; match?: string; talk?: number };
type Past = { win: number; paid: number; side: number; n: number; suit: string; got: number };
const rooms = new Map<string, Room>();
const BOTS = ["Valli", "Murugan", "Perumal", "Selvi", "Kathir", "Anbu"];
const SPEED = Number(Bun.env.SPEED ?? 1);
const online = (r: Room, i: number) => !!r.seats[i] && [...r.socks].some(w => w.data.token === r.seats[i]!.token);

// Everything is kept in MongoDB on this computer, in a database of the game's own. "tables" holds the open tables, so a restart or an
// update carries on where the game was. "games" holds one document per game, with all cards, bids and plays of every hand; only this computer can read those (see gameData).
// While MongoDB is not running, the same things go to files next to this one, and they move over as soon as it answers.
const STORE = Bun.env.TABLES_FILE ?? ROOT + "/.tables.json";
const RECORDS = Bun.env.GAMES_DIR ?? (STORE ? ROOT + "/games" : "");
const MONGO = Bun.env.MONGO_URL ?? (STORE ? "mongodb://127.0.0.1:27017" : "");
let db: any = null, saving: any = 0;
/** A game waits a week for its players, a table that never started a day, and a table where nobody sits ten minutes. */
const fresh = (r: any) => Date.now() - r.used < (r.g ? 7 * 24 : r.seats.some((s: any) => s && !s.bot) ? 24 : 1 / 6) * 3600e3;
/** The key to a seat stays in its owner's browser. The server only keeps this fingerprint of it. */
const print = (key: string) => createHash("sha256").update(key).digest("hex");
function open(saved: any) {
  if (typeof saved?.code !== "string" || !Array.isArray(saved.seats) || !fresh(saved)) return;
  const r: Room = { hist: [], ...saved, socks: new Set(), timer: 0 };
  // Up to 1.0.21 the keys themselves were saved.
  for (const s of r.seats) if (s && !s.bot && s.token.length !== 64) s.token = print(s.token);
  if (r.screen && r.screen.length !== 64) r.screen = print(r.screen);
  // The score follows from the hands played, so a table saved under an older scoring rule is put right here.
  if (r.g && r.g.phase !== "over") r.g.tables = r.hist.reduce((t, h) => settle(t, h.win, h.paid), [0, 0]);
  r.seats.forEach((s, i) => { if (s?.bot) s.name = BOTS[cast(r)[i]]; }); // a table saved under older names
  rooms.set(r.code, r);
}
const changed = new Set<string>(), closed = new Set<string>();
/** Saves this table soon, or all of them. Only tables this server has closed are ever deleted. */
function save(r?: Room) {
  if (r) changed.add(r.code); else for (const code of rooms.keys()) changed.add(code);
  if (saving || !STORE && !db) return;
  saving = setTimeout(() => { saving = 0; write(); }, 150);
}
async function write() {
  const plain = ({ socks, timer, ...r }: Room) => r;
  if (!db) return void await Bun.write(STORE, JSON.stringify([...rooms.values()].map(plain))).catch(() => {});
  const now = [...changed].flatMap(code => rooms.get(code) ?? []).map(plain), gone = [...closed].filter(code => !rooms.has(code));
  changed.clear(); closed.clear();
  if (now.length + gone.length) try {
    await db.collection("tables").bulkWrite([...gone.map(_id => ({ deleteOne: { filter: { _id } } })), ...now.map(r => ({ replaceOne: { filter: { _id: r.code }, replacement: r, upsert: true } }))]);
  } catch (e) { gone.forEach(code => closed.add(code)); now.forEach(r => changed.add(r.code)); lost(e); save(); }
}
function close(r: Room) { clearTimeout(r.timer); rooms.delete(r.code); closed.add(r.code); save(); }
function lost(e: any) {
  if (!db) return;
  console.error("MongoDB stopped answering, so the game saves to files for now: " + e?.message);
  db = null; setTimeout(attach, 15e3).unref();
}
type Hand = {
  match: string; hand: number; table: string; dealer: string; players: { name: string; team: string; virtual: boolean; cards: Record<string, string[]> }[];
  bids: { name: string; bid: string }[]; final: string; rounds: { cards: { name: string; card: string }[]; winner?: string; points?: number }[]; result: string; ended: string; version: string; saved: Date;
};
const two = (n: number) => String(n).padStart(2, "0");
/** A game (match) is named after when and where it started. */
function matchOf(r: Room) {
  const t = new Date();
  return r.match ||= `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())} ${two(t.getHours())}.${two(t.getMinutes())}.${two(t.getSeconds())} ${r.code}`;
}
/** The six digits shown on the screen to point at a game. They follow from its name, so games saved before there were numbers have one too. */
export function gameId(match: string) { let h = 2166136261; for (const c of match) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return String(100000 + h % 900000); }
const handNo = (r: Room) => r.hist.length + (r.g?.result ? 0 : 1);
const noted = new WeakMap<Game, string>();
/** Writes down the hand as it stands: the cards dealt, every bid and every card played. */
function record(r: Room, ended = "") {
  const g = r.g;
  if (!g || !RECORDS && !db) return;
  const now = [handNo(r), g.bids.length, g.seen.length, g.phase, ended].join();
  if (noted.get(g) === now) return; // a chat line or a new viewer changes nothing in the hand
  noted.set(g, now);
  const t = new Date(), hi = g.high, who = (i: number) => r.seats[i]?.name ?? "Seat " + (i + 1);
  const dealt = g.hands.map((h, i) => [...h, ...g.seen.filter(x => x.seat === i).map(x => x.card)]);
  const rounds: Hand["rounds"] = [];
  for (let i = 0; i < g.seen.length; i += 6) {
    const six = g.seen.slice(i, i + 6), cards = six.map(x => ({ name: who(x.seat), card: x.card.r + " " + NAME[x.card.s] }));
    rounds.push(six.length < 6 ? { cards } : { cards, winner: who(winning(six, hi!.suit).seat), points: pts(six.map(x => x.card)) });
  }
  keep({
    match: matchOf(r), hand: handNo(r), table: r.code, dealer: who(g.dealer),
    players: [1, 2, 3, 4, 5, 6].map(k => (g.dealer + k) % 6).map(i => ({
      name: who(i), team: TEAM[i % 2], virtual: !!r.seats[i]?.bot,
      cards: Object.fromEntries(SUITS.map(s => [NAME[s], dealt[i].filter(c => c.s === s).sort((a, b) => pow(b) - pow(a)).map(c => c.r as string)] as const).filter(x => x[1].length)),
    })),
    bids: g.bids.map(b => ({ name: who(b.seat), bid: b.text + (b.kind === "bid" && !b.text.startsWith(b.n + " ") ? ` (${b.n})` : "") })),
    final: g.phase !== "bid" && hi ? `${hi.n} ${hi.suit === "NT" ? "No trump" : NAME[hi.suit]} for ${TEAM[hi.seat % 2]}` + (g.mult > 1 ? ", doubled" : "") : "",
    rounds, result: g.result ? `${TEAM[g.result.side]} bid ${hi!.n} and ${g.result.made ? `got ${g.got[g.result.side]}` : `${TEAM[1 - g.result.side]} got ${g.got[1 - g.result.side]}, so it failed`}. ${TEAM[g.result.win]} wins ${g.result.paid}. Score: Red ${g.tables[0]}, Blue ${g.tables[1]}` + (g.phase === "over" ? ". Match over" : "") : "",
    ended, version: VERSION, saved: t,
  });
}
/** One document per game (match), with every hand inside it in order, the hand being played included. Saves wait for each other, so a later one always wins. */
let queue: Promise<any> = Promise.resolve();
function put(d: any, h: Hand) {
  const { match, table, ...hand } = h, others = { $filter: { input: { $ifNull: ["$hands", []] }, cond: { $ne: ["$$this.hand", h.hand] } } };
  const job = queue.then(() => d.collection("games").updateOne({ _id: match }, [{ $set: {
    id: gameId(match), table, saved: { $max: ["$saved", h.saved] }, hands: { $sortArray: { input: { $concatArrays: [others, [{ $literal: hand }]] }, sortBy: { hand: 1 } } },
  } }], { upsert: true }));
  queue = job.catch(() => {});
  return job;
}
/** The hand as saved in its game's document, if it is there. */
const saved = async (d: any, h: Hand) => (await d.collection("games").findOne({ _id: h.match, "hands.hand": h.hand }, { projection: { "hands.hand": 1, "hands.saved": 1 } }))?.hands.find((x: any) => x.hand === h.hand);
/** Hands on their way to MongoDB. While one is being written, only the newest state of each other hand is kept. */
const waiting = new Map<string, Hand>();
let flushing = false;
async function flush() {
  if (flushing) return;
  flushing = true;
  while (db && waiting.size) {
    const [key, h] = waiting.entries().next().value!; waiting.delete(key);
    try { await put(db, h); } catch (e) { lost(e); keep(h); }
  }
  flushing = false;
  if (!db) { const rest = [...waiting.values()]; waiting.clear(); rest.forEach(keep); }
}
/** The game matters more than its records, so trouble here is only reported. */
function keep(h: Hand) {
  if (db) { waiting.set(h.match + "|" + h.hand, h); return void flush(); }
  if (RECORDS) try {
    mkdirSync(`${RECORDS}/${h.match}`, { recursive: true });
    writeFileSync(`${RECORDS}/${h.match}/hand ${two(h.hand)}.txt`, asText(h));
  } catch (e) { console.error("Could not save the hand:", e); }
}
const asText = (h: Hand) => [
  `Table ${h.table}, hand ${h.hand}`, "Game: " + gameId(h.match), "Dealer: " + h.dealer, ...(h.version ? ["Version: " + h.version] : []), "", "STARTING CARDS",
  ...h.players.map(p => `${p.name} (${p.team}${p.virtual ? ", virtual" : ""}): ` + Object.entries(p.cards).map(([s, c]) => s + " " + c.join(" ")).join(", ")),
  "", "BIDS", ...h.bids.map((b, i) => `${i + 1}. ${b.name}: ${b.bid}`), ...(h.final ? ["Final bid: " + h.final] : []),
  "", "CARDS PLAYED", ...h.rounds.map((r, i) => `Round ${i + 1}: ` + r.cards.map(c => c.name + " " + c.card).join(", ") + (r.winner ? `. ${r.winner} wins ${r.points} points` : "")),
  ...(h.result ? ["", "RESULT: " + h.result] : []), ...(h.ended ? ["", h.ended] : []), "",
].join("\n");
/** Reads such a text file back into a hand. */
export function fromText(match: string, text: string, saved: Date): Hand {
  const part = (title: string) => text.split(`\n${title}\n`)[1]?.match(/^(.+\n)*/)![0].split("\n").filter(Boolean) ?? [], one = (r: RegExp) => r.exec(text)?.[1] ?? "";
  return {
    match, hand: +one(/^Table .*, hand (\d+)/), table: one(/^Table (.*), hand/), dealer: one(/^Dealer: (.*)$/m),
    players: part("STARTING CARDS").map(l => {
      const [, name, team, virtual, cards] = /^(.*) \((Red|Blue)(, virtual)?\): (.*)$/.exec(l)!;
      return { name, team, virtual: !!virtual, cards: Object.fromEntries(cards.split(", ").filter(Boolean).map(c => { const [suit, ...ranks] = c.split(" "); return [suit, ranks]; })) };
    }),
    bids: part("BIDS").filter(l => /^\d+\. /.test(l)).map(l => { const [, name, bid] = /^\d+\. (.*?): (.*)$/.exec(l)!; return { name, bid }; }),
    final: one(/^Final bid: (.*)$/m),
    rounds: part("CARDS PLAYED").map(l => {
      const won = /\. (.*) wins (\d+) points$/.exec(l), list = l.slice(0, won?.index).replace(/^Round \d+: /, "");
      const cards = list.split(", ").map(c => { const [, name, card] = /^(.*) (\S+ \S+)$/.exec(c)!; return { name, card }; });
      return won ? { cards, winner: won[1], points: +won[2] } : { cards };
    }),
    result: one(/^RESULT: (.*)$/m), ended: one(/^(.* left, so the game ended here\.)$/m), version: one(/^Version: (.*)$/m), saved,
  };
}
/** Every hand of one game, first to last. A game is asked for by its six digits, or by its table code for the latest game there. */
async function handsOf(id: string): Promise<Hand[]> {
  const code = codeOf(id);
  if (db) {
    const find = (by: object) => db.collection("games").findOne(by, { sort: { saved: -1 } }), d = await find({ id: code }) ?? await find({ table: code });
    return (d?.hands ?? []).map((h: any) => ({ match: d._id, table: d.table, ...h }));
  }
  if (!RECORDS || !existsSync(RECORDS)) return [];
  const paths = [...new Bun.Glob("*/hand *.txt").scanSync(RECORDS)], games = [...new Set(paths.map(x => x.split("/")[0]))].sort();
  const match = games.findLast(m => gameId(m) === code) ?? games.findLast(m => m.endsWith(" " + code));
  const list = await Promise.all(paths.filter(x => x.startsWith(match + "/")).map(async x => { const f = Bun.file(`${RECORDS}/${x}`); return fromText(match!, await f.text(), new Date(f.lastModified)); }));
  return list.sort((a, b) => a.hand - b.hand);
}
/** /game/482913 is the latest hand of that game, /game/482913/9 its hand 9 and /game/482913/all every hand. A table code works too, for its latest game. Text, or JSON with ?json.
 * It shows everybody's cards, so only this computer may ask: not a phone on the same Wi-Fi, and not a web page that points its own name here. */
async function gameData(req: Request, u: URL, from: string, code: string, which: string) {
  if (!/^(::ffff:)?127\.|^::1$/.test(from) || !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname) || req.headers.has("x-forwarded-for")) return new Response("Open this on the computer that runs the game.", { status: 403 });
  const all = await handsOf(code), hands = which === "all" ? all : which ? all.filter(h => h.hand === +which) : all.slice(-1);
  if (!hands.length) return new Response("No such hand.", { status: 404 });
  const headers = { "cache-control": "no-store" };
  return u.searchParams.has("json") ? Response.json(hands, { headers }) : new Response(hands.map(asText).join("\n----------\n\n"), { headers });
}
/** Connects to MongoDB and moves over whatever is still in files. The hand files stay as they are, and the first tables file is kept under another name. */
async function attach() {
  let client: any;
  try {
    const { MongoClient } = await import("mongodb");
    client = new MongoClient(MONGO, { serverSelectionTimeoutMS: 2000, connectTimeoutMS: 2000, ignoreUndefined: true });
    await client.connect();
    const d = client.db(Bun.env.MONGO_DB ?? "card56");
    for (const { _id, ...r } of await d.collection("tables").find().toArray()) {
      const here = rooms.get(r.code);
      if (!here || !here.socks.size && here.used < r.used) try { open(r); } catch (e) { console.error("Could not open a saved table:", e); }
    }
    if (RECORDS && existsSync(RECORDS)) for (const path of new Bun.Glob("*/hand *.txt").scanSync(RECORDS)) try {
      const file = Bun.file(`${RECORDS}/${path}`), h = fromText(path.split("/")[0], await file.text(), new Date(file.lastModified));
      const old = await saved(d, h);
      if (!old || old.saved < h.saved) await put(d, h);
    } catch (e) { console.error(`Could not move ${path}:`, e); }
    // Up to 1.0.3 each hand was a document of its own in "hands". Those stay as they are; whatever the games lack is copied in.
    for await (const { _id, ...h } of d.collection("hands").find()) { const old = await saved(d, h); if (!old || old.saved < h.saved) await put(d, h); }
    const days = Number(Bun.env.GAMES_KEEP_DAYS ?? 0);
    if (days > 0) await d.collection("games").createIndex({ saved: 1 }, { name: "keep", expireAfterSeconds: days * 86400 }).catch((e: any) => console.error("Old games are not removed:", e?.message));
    db = d; save();
    const first = STORE + ".before-mongodb";
    if (STORE && existsSync(STORE)) existsSync(first) ? unlinkSync(STORE) : renameSync(STORE, first);
    console.log("Saving to MongoDB, database " + d.databaseName);
  } catch (e: any) {
    client?.close().catch(() => {});
    console.log("MongoDB is not answering, so the game saves to files: " + e?.message);
    setTimeout(attach, 15e3).unref();
  }
}
if (STORE) try { for (const r of JSON.parse(await Bun.file(STORE).text())) try { open(r); } catch {} } catch {} // no saved tables yet
if (MONGO) await Promise.race([attach(), Bun.sleep(8000)]);
/** Changes when the page or a voice does, so open browsers reload and never keep playing an old recording. */
let versionNow = "", versionAt = 0;
const version = () => Date.now() - versionAt < 3000 ? versionNow : (versionAt = Date.now(), versionNow = String(Math.max(...["page.html", "calls.js", ...[..."0123456789abt"].map(v => "voices/" + v + ".bin"), "voices/local.bin"].filter(f => existsSync(UI + "/" + f)).map(f => Bun.file(UI + "/" + f).lastModified))));

/** The address phones should open. A laptop on localhost gives out its home network address instead. */
function publicBase(req: Request, u: URL) {
  const lan = Object.entries(networkInterfaces()).filter(([n]) => !/^(lo|docker|br-|veth|utun|bridge|vmnet|awdl|llw)/.test(n))
    .flatMap(([, a]) => a ?? []).find(a => a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254."))?.address;
  if (/^(localhost|127\.)/.test(u.hostname)) return "http://" + (lan ?? u.hostname) + ":" + server.port;
  return (req.headers.get("x-forwarded-proto") === "https" ? "https://" : "http://") + u.host;
}

/** Table codes are chosen by the players: letters and numbers, in any case. */
const codeOf = (x: any) => (typeof x === "string" ? x.slice(0, 100) : "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
/** Seats open up before the first deal and between matches. Friends sit together on Red first (0, 2, 4), then Blue. */
const freeSeat = (r: Room) => r.g && r.g.phase !== "over" ? undefined : [0, 2, 4, 1, 3, 5].find(k => !r.seats[k] || r.seats[k]!.bot);
function sync(r: Room) {
  for (const ws of r.socks) {
    const seat = r.seats.findIndex(s => s && !s.bot && s.token === ws.data.token);
    ws.send(JSON.stringify({ t: "state", code: r.code, link: (calls?.secureLink() || ws.data.base) + "/?t=" + r.code, seat, screen: !!r.screen && ws.data.token === r.screen, hasScreen: !!r.screen, seats: r.seats.map((s, i) => s && { name: s.name, bot: s.bot, ready: !!s.ready, v: s.bot ? cast(r)[i] : voiceOf(r, i), sex: s.sex, on: s.bot || online(r, i), ...(calls && !s.bot ? { id: calls.publicId(s.token), call: calls.inCall(r, s.token) } : {}) }), chat: seat < 0 ? [] : r.chat, names: existsSync(UI + "/voices/local.bin"), hist: r.hist, page: version(), game: r.g ? { id: gameId(matchOf(r)), hand: handNo(r) } : null, g: r.g && view(r.g, seat) }));
  }
  record(r); plan(r); save(r);
}
function say(r: Room, name: string, text: string) { r.chat.push({ name, text }); if (r.chat.length > 40) r.chat.shift(); }
/** With a shared screen the game keeps pace with its commentary: virtual players and the end of a round wait until it has caught up. */
function pace(r: Room, ms: number, step: () => void) {
  r.timer = setTimeout(() => r.screen && r.talk && Date.now() - r.talk < 9000 ? pace(r, 150, step) : step(), ms);
}
const thinking = new WeakMap<Game, string>();
// Virtual players think in workers. When many tables wait, each gets less time, so that no table waits long.
type Job = { id: number; view: View; done: (m: Move) => void };
const jobs: Job[] = [], idle: Worker[] = [], CREW = Math.max(1, Math.min(2, navigator.hardwareConcurrency - 1));
let crew = 0, jobNo = 0;
function think(v: View) { return new Promise<Move>(done => { jobs.push({ id: ++jobNo, view: v, done }); work(); }); }
function work() {
  while (jobs.length && (idle.length || crew < CREW)) {
    const w = idle.pop() ?? (crew++, new Worker(import.meta.dir + "/brain.ts")), job = jobs.shift()!;
    const end = (m?: Move) => {
      clearTimeout(late); w.onmessage = w.onerror = null;
      if (m) idle.push(w); else { crew--; w.terminate(); } // a worker in trouble is replaced, and the player makes a quick move
      job.done(m ?? botMove(job.view, 0)); work();
    };
    const late = setTimeout(end, THINK + 15e3);
    w.onmessage = e => { if (e.data.id === job.id) end(e.data.move); };
    w.onerror = e => { console.error("A virtual player stumbled:", e.message); end(); };
    w.postMessage({ id: job.id, view: job.view, ms: Math.max(30, THINK / (1 + jobs.length / CREW)) });
  }
}
function plan(r: Room) {
  clearTimeout(r.timer);
  const g = r.g;
  if (!g || !r.socks.size) return; // nobody watching: the game waits
  if (g.phase === "trick") pace(r, 2300 * SPEED, () => {
    endTrick(g);
    if (g.result) r.hist.push({ win: g.result.win, paid: g.result.paid, side: g.result.side, n: g.high!.n, suit: g.high!.suit, got: g.got[g.result.side] });
    sync(r);
  });
  else if (g.phase === "bid" || g.phase === "play") {
    const i = g.turn;
    if (!r.seats[i]!.bot) return; // a person's turn waits for them, also when their phone is asleep
    const at = () => [g.phase, g.turn, g.bids.length, g.seen.length].join(), now = at();
    if (thinking.get(g) === now) return; // the move is on its way
    pace(r, (g.phase === "bid" ? 2200 : 1500) * SPEED, async () => {
      thinking.set(g, now);
      const move = await think(view(g, i));
      thinking.delete(g);
      if (r.g !== g || at() !== now || rooms.get(r.code) !== r) return; // dealt again or closed meanwhile
      act(g, i, move); sync(r);
    });
  }
}
/** Which of the six characters (a name, a face and a voice) goes with each seat: shuffled for every table, so the virtual players are a random pick. */
function cast(r: Room) {
  if (!r.cast) {
    r.cast = [0, 1, 2, 3, 4, 5];
    if (!r.g) for (let i = 5; i > 0; i--) { const j = rand(i + 1); [r.cast[i], r.cast[j]] = [r.cast[j], r.cast[i]]; }
  }
  return r.cast;
}
const virtual = (r: Room, i: number): Seat => ({ name: BOTS[cast(r)[i]], token: "", bot: true });
function fillBots(r: Room) {
  const c = cast(r), taken = (x: number) => r.seats.some(s => s && !s.bot && s.voice === String(x));
  for (let i = 0; i < 6; i++) if (!r.seats[i]) {
    // A character whose voice a person has stays away; the one that a person's seat leaves free comes instead.
    if (taken(c[i])) { const j = c.findIndex((x, k) => !taken(x) && r.seats[k] && !r.seats[k]!.bot && r.seats[k]!.voice); if (j >= 0) [c[i], c[j]] = [c[j], c[i]]; }
    r.seats[i] = virtual(r, i);
  }
}
/** The recorded voices for people: first the ones no virtual player has, then those of the virtual players. */
const VOICES: Record<string, string> = { m: "675412", f: "9ab830" };
/** Everybody at the table sounds different, so a person gets a free voice of the kind they asked for. */
function giveVoice(r: Room, i: number, sex: any) {
  const s = r.seats[i]!; if (sex !== "m" && sex !== "f" || s.sex === sex && s.voice) return;
  const used = r.seats.map((x, k) => x && k !== i ? x.bot ? String(cast(r)[k]) : voiceOf(r, k) : "");
  s.sex = sex; s.voice = [...VOICES[sex]].find(v => !used.includes(v)) ?? s.voice;
}
/** People who have not chosen yet speak in the voice that belongs to their seat. */
function voiceOf(r: Room, i: number) { return r.seats[i]!.voice || String(cast(r)[i]); }
function deal(r: Room) {
  const g = r.g;
  if (g && g.phase !== "done" && g.phase !== "over") return;
  if (!r.seats.some(s => s && !s.bot)) return;
  fillBots(r);
  if (!g || g.phase === "over") { r.hist = []; r.match = ""; }
  r.g = !g ? newGame(rand(6)) : newGame((g.dealer + 1) % 6, g.phase === "over" ? undefined : g.tables);
}
/** Deals once everybody who is seated and connected has said "I am ready". */
function ready(r: Room) {
  const here = r.seats.filter((s, i) => s && !s.bot && online(r, i)) as Seat[];
  if (!here.length || !here.every(s => s.ready) || r.g && r.g.phase !== "done" && r.g.phase !== "over") return;
  for (const s of r.seats) if (s) s.ready = false;
  deal(r);
}
const clean = (x: any, n: number) => (typeof x === "string" ? x.slice(0, 1000) : "").replace(/\s+/g, " ").trim().slice(0, n);

/** Somebody looking at the open table, on the laptop or a phone, sits down in the seat they tapped. */
function take(r: Room, ws: any, m: any, fail: (t: string) => void) {
  const name = clean(m.name, 16), to = Number(m.seat), token = ws.data.token;
  if (!name) return fail("Enter your name first.");
  if (r.g) return fail("The game has started, so you are watching.");
  if ([...rooms.values()].some(x => x.seats.some(s => s && !s.bot && s.token === token))) return fail("You are already in a game. Leave it first to join another.");
  if (!Number.isInteger(to) || to < 0 || to > 5 || r.seats[to]) return fail("That seat was just taken. Pick another.");
  r.seats[to] = { name, token, bot: false }; giveVoice(r, to, m.sex); say(r, "Table", name + " sat down.");
  return true;
}

/** Only the known fields of a move, each of the right kind. */
function moveOf(m: any, voice: boolean): Move {
  const text = (x: any) => typeof x === "string" ? x.slice(0, 10) : undefined, c = m?.card;
  return { kind: text(m?.kind) ?? "", n: Number.isInteger(m?.n) ? m.n : undefined, suit: text(m?.suit), only: m?.only === true, plus: m?.plus === 1 || m?.plus === 2 ? m.plus : undefined, voice,
    card: c && typeof c === "object" ? { r: text(c.r) ?? "", s: text(c.s) ?? "", d: Number(c.d) } : undefined };
}
/** At most so many per span of time for each key, such as an address. */
function limit(most: number, span: number) {
  const seen = new Map<string, { n: number; end: number }>();
  setInterval(() => { for (const [k, x] of seen) if (x.end < Date.now()) seen.delete(k); }, 60e3).unref();
  return (key: string) => {
    let x = seen.get(key);
    if (!x || x.end < Date.now()) seen.set(key, x = { n: 0, end: Date.now() + span });
    return ++x.n <= most;
  };
}
const mayCreate = limit(10, 600e3), mayAsk = limit(240, 60e3), perAddress = new Map<string, number>();
/** Every connection may send a short burst, then 15 messages a second, and one chat line a second. */
function allowed(d: any, chat: boolean) {
  const t = Date.now(), refill = (at: number, left: number, rate: number, most: number) => Math.min(most, left + (t - at) * rate / 1000);
  d.left = refill(d.at, d.left, 15, 90); d.lines = refill(d.at, d.lines, 1, 5); d.at = t;
  if (d.left < 1 || chat && d.lines < 1) return false;
  d.left--; if (chat) d.lines--;
  return true;
}

function onMessage(ws: any, m: any) {
  const fail = (text: string) => ws.send(JSON.stringify({ t: "err", text }));
  if (m.t === "hi") {
    const key = clean(m.token, 60), name = clean(m.name, 16), token = print(key);
    if (key.length < 16) return fail("Please reload the page.");
    // One player, one game: whoever already has a seat goes back to it and must leave before joining another.
    // A laptop that only shows the table holds no seat, so it is not bound by this.
    const want = codeOf(m.code), showsTable = !!m.screen || rooms.get(want)?.screen === token;
    let r = showsTable ? undefined : [...rooms.values()].find(x => x.seats.some(s => s && !s.bot && s.token === token));
    if (r) { if (want && want !== r.code) fail("You are already in a game. Leave it first to join another."); }
    else if (m.find && !showsTable) return ws.send(JSON.stringify({ t: "none" }));
    else if (m.create) {
      if (want.length < 4) return fail("Type a table code of at least four letters or numbers.");
      if (rooms.has(want)) return fail("Somebody just created that table. Press Join instead.");
      if (rooms.size >= 500) return fail("Too many tables are open. Try again later.");
      if (!mayCreate(ws.data.ip)) return fail("You opened many tables just now. Try again in ten minutes.");
      rooms.set(want, r = { code: want, seats: Array(6).fill(null), screen: m.screen ? token : "", socks: new Set(), g: null, chat: [], timer: 0, used: Date.now(), hist: [] });
    } else r = rooms.get(want);
    if (!r) return ws.send(JSON.stringify({ t: "gone", text: "That table is closed. Create it again." }));
    // People with a seat, and the shared screen, always get back in. Only viewers can fill a table.
    const known = (t: string) => t === r!.screen || r!.seats.some(s => s && !s.bot && s.token === t), others = [...r.socks].filter(w => w !== ws);
    if (others.filter(w => w.data.token === token).length >= 6) return fail("This table is open in too many tabs.");
    if (!known(token) && others.filter(w => !known(w.data.token)).length >= 24) return fail("That table is full.");
    // The seat the player picked before typing a name; somebody may have taken it meanwhile.
    const seated = r.seats.some(s => s && !s.bot && s.token === token), pick = Number.isInteger(m.seat) && m.seat >= 0 && m.seat < 6 ? m.seat as number : -1;
    if (name && !seated && pick >= 0 && freeSeat(r) !== undefined && r.seats[pick] && !r.seats[pick]!.bot) return fail("That seat was just taken. Pick another.");
    if (ws.data.room) { ws.data.room.socks.delete(ws); }
    ws.data = { ...ws.data, room: r, token }; r.socks.add(ws);
    if (name && r.screen !== token && !seated) {
      const i = freeSeat(r) === undefined ? undefined : pick >= 0 ? pick : freeSeat(r);
      if (i !== undefined) { r.seats[i] = { name, token, bot: false }; giveVoice(r, i, m.sex); say(r, "Table", name + " sat down."); }
      else fail("The game has started, so you are watching.");
    }
    return sync(r);
  }
  const r: Room | undefined = ws.data.room;
  if (!r) return;
  r.used = Date.now();
  const me = r.seats.findIndex(s => s && !s.bot && s.token === ws.data.token);
  if (m.t === "rtc" || m.t === "incall") { if (calls?.onCall(r, ws, me, m)) sync(r); return; }
  if (r.screen && ws.data.token === r.screen) {
    // The shared table screen can pass on a call it heard from the person whose turn it is.
    const g = r.g;
    if (m.t === "talk") { r.talk = m.on ? Date.now() : 0; return; } // the commentary is speaking, or has caught up
    if (m.t === "leave") { // the phones carry on without the shared screen; a table nobody sat at closes
      r.socks.delete(ws); ws.data.room = null; r.screen = "";
      if (!r.seats.some(s => s && !s.bot)) {
        close(r);
        for (const w of r.socks) { w.data.room = null; w.send(JSON.stringify({ t: "gone", text: "That table is closed." })); }
        return;
      }
    } else if (m.t === "take") { if (!take(r, ws, m, fail)) return; r.screen = ""; }
    else if (m.t === "call" && g?.phase === "bid" && m.seat === g.turn && !r.seats[g.turn]!.bot) {
      const e = act(g, g.turn, moveOf(m.move, true)); if (e) return fail(e);
    } else return;
    return sync(r);
  }
  if (me < 0) {
    if (m.t === "take") { if (take(r, ws, m, fail)) sync(r); return; }
    if (m.t !== "leave") return fail("You are watching this game.");
    r.socks.delete(ws); ws.data.room = null; return; // a viewer can go at any time
  }
  const g = r.g;
  if (m.t === "chat") { const x = clean(m.text, 160); if (x) say(r, r.seats[me]!.name, x); }
  else if (m.t === "sit") {
    const to = Number(m.seat);
    if (g) return fail("Seats are fixed once the match starts.");
    if (!Number.isInteger(to) || to < 0 || to > 5 || r.seats[to]) return fail("That seat is taken.");
    r.seats[to] = r.seats[me]; r.seats[me] = null;
  } else if (m.t === "leave") {
    const who = r.seats[me]!.name;
    r.socks.delete(ws); ws.data.room = null;
    if (g && g.phase !== "over") {
      // A game cannot go on without one of its players, so it ends for everyone.
      record(r, who + " left, so the game ended here.");
      close(r);
      for (const w of r.socks) { w.data.room = null; w.send(JSON.stringify({ t: "gone", text: who + " left, so the game has ended." })); }
      return;
    }
    say(r, "Table", who + " left the table.");
    r.seats[me] = g ? virtual(r, me) : null; ready(r);
  } else if (m.t === "ready") { r.seats[me]!.ready = m.on !== false; ready(r); }
  else if (m.t === "voice") giveVoice(r, me, m.sex);
  else if (m.t === "redeal" && g) {
    // Same dealer, new cards. The hand being played, or the one just finished, does not count.
    if (g.result) r.hist.pop();
    clearTimeout(r.timer); r.g = newGame(g.dealer, r.hist.reduce((t, h) => settle(t, h.win, h.paid), [0, 0]));
    for (const s of r.seats) if (s) s.ready = false;
    say(r, "Table", r.seats[me]!.name + " had this hand dealt again. The old one does not count.");
  }
  else if (m.t === "act" && g) { const e = act(g, me, moveOf(m.move, false)); if (e) return fail(e); }
  else return;
  sync(r);
}

setInterval(() => {
  for (const r of [...rooms.values()]) if (!r.socks.size && !fresh(r)) close(r);
}, 60e3).unref();

// While a new version takes over, the old one still saves for a moment. Tables that nobody has come back to yet are read again.
if (HOSTED) for (const s of [5, 15, 30, 60]) setTimeout(async () => {
  if (db) try { for (const { _id, ...r } of await db.collection("tables").find().toArray()) { const here = rooms.get(r.code); if (!closed.has(r.code) && (!here || !here.socks.size && here.used < r.used)) open(r); } } catch {}
}, s * 1000).unref();
process.on("SIGTERM", async () => { clearTimeout(saving); await Promise.race([write().then(flush), Bun.sleep(3000)]); process.exit(0); });

const addressOf = (req: Request, srv: any) => {
  const from = srv.requestIP(req)?.address || "";
  // The secure link's program runs on this computer and names the visitor, so its visitors are not counted as one.
  return HOSTED && req.headers.get("x-real-ip") || /^(::ffff:)?127\.|^::1$/.test(from) && req.headers.get("cf-connecting-ip") || from;
};
/** Another website's page may not open connections in its visitors' browsers. */
function sameSite(req: Request, u: URL) { const o = req.headers.get("origin"); try { return !o || new URL(o).host === u.host; } catch { return false; } }
const HEADERS = { "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin", "content-security-policy": "frame-ancestors 'none'; base-uri 'none'; object-src 'none'" };

export const server = Bun.serve({
  port: Number(Bun.env.PORT ?? 5656), hostname: "0.0.0.0", development: false,
  error(e) { console.error(e.message); return new Response("Something went wrong.", { status: 500 }); },
  async fetch(req, srv) {
    const u = new URL(req.url), p = u.pathname, ip = addressOf(req, srv);
    if (p === "/ws") {
      if (!sameSite(req, u)) return new Response("Not allowed", { status: 403 });
      if ((perAddress.get(ip) ?? 0) >= 60 || srv.pendingWebSockets >= 3000) return new Response("Too many connections", { status: 429 });
      return srv.upgrade(req, { data: { room: null, token: "", base: publicBase(req, u), ip, at: Date.now(), left: 90, lines: 5, over: 0 } as any }) ? undefined : new Response("Expected a WebSocket", { status: 400 });
    }
    const v = /^\/voices\/([0-9abt]|local)\.bin$/.exec(p);
    if (v) {
      // The page asks with its version, so a recording can stay in the browser until it changes.
      const file = Bun.file(UI + "/voices/" + v[1] + ".bin"), known = u.search === "?" + version();
      return (await file.exists()) ? new Response(file, { headers: { "cache-control": known ? "public, max-age=2592000, immutable" : "no-cache" } }) : new Response("Not found", { status: 404 });
    }
    if (p === "/health") return new Response("ok");
    if ((p === "/look" || p === "/qr") && !mayAsk(ip)) return new Response("Too many requests", { status: 429 });
    if (p === "/look") { // what the button on the opening page should do for this code
      const r = rooms.get(codeOf(u.searchParams.get("c")));
      return Response.json({ is: !r ? "new" : freeSeat(r) === undefined ? "watch" : "join", seats: r?.seats.map(s => s && !s.bot ? s.name : null) ?? [] }, { headers: { "cache-control": "no-store" } });
    }
    const game = /^\/game\/([^/]+)(?:\/(all|\d+))?$/.exec(p);
    if (game && !HOSTED) return gameData(req, u, srv.requestIP(req)?.address ?? "", codeOf(game[1]), game[2] ?? "");
    if (p === "/calls.js" && calls) return new Response(Bun.file(UI + "/calls.js"), { headers: { "cache-control": "no-cache" } });
    if (p === "/link" && calls && !HOSTED) return calls.linkRequest(req, u, srv.requestIP(req)?.address ?? "", srv.port!, () => rooms.forEach(sync));
    if (p === "/qr") {
      const code = codeOf(u.searchParams.get("c"));
      const svg = await QRCode.toString((calls?.secureLink() || publicBase(req, u)) + "/?t=" + code, { type: "svg", margin: 1 });
      return new Response(svg, { headers: { "content-type": "image/svg+xml" } });
    }
    if (p !== "/") return new Response("Not found", { status: 404 });
    const page = Bun.file(UI + "/page.html");
    return new Response(page, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", ...HEADERS } });
  },
  websocket: {
    maxPayloadLength: 65536 /* a call offer is about 6 KB */, idleTimeout: 90, backpressureLimit: 1 << 20, closeOnBackpressureLimit: true,
    open(ws: any) { perAddress.set(ws.data.ip, (perAddress.get(ws.data.ip) ?? 0) + 1); },
    message(ws: any, raw) {
      let m; try { m = JSON.parse(String(raw)); } catch { m = null; }
      if (!allowed(ws.data, m?.t === "chat")) { if (++ws.data.over > 300) ws.close(1008, "Too many messages"); return; }
      if (m && typeof m === "object") try { onMessage(ws, m); } catch (e: any) { console.error("Message not understood:", e?.message); }
    },
    close(ws: any) { const n = (perAddress.get(ws.data.ip) ?? 1) - 1; if (n > 0) perAddress.set(ws.data.ip, n); else perAddress.delete(ws.data.ip);
      const r = ws.data.room; if (r) { r.socks.delete(ws); r.used = Date.now(); sync(r);
      // Someone who has gone away does not hold up the others for long; a reload is back well within this time.
      setTimeout(() => { if (rooms.get(r.code) === r && r.seats.some(s => s?.ready)) { ready(r); sync(r); } }, 10000);
    } },
  },
});
console.log("56 table listening on " + server.port + ", source " + Bun.hash((await Bun.file(import.meta.path).text()).trim()).toString(16));
