// Voice and video calls: passes messages between the browsers in a call, and runs the free secure link.
// Sound and video go straight from browser to browser. Only the short messages that set a call up pass through here.
import { createHash, randomBytes } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";

// ---- calls ----
const salt = randomBytes(16);
/** What other players may know a player by. The token itself is the key to a seat and never leaves its own browser. */
export const publicId = (token: string) => createHash("sha256").update(salt).update(token).digest("hex").slice(0, 16);
export const inCall = (r: any, token: string) => [...r.socks].some((w: any) => w.data.token === token && w.data.call);

/** Handles the two call messages. Returns "sync" when everybody at the table should hear about it. */
export function onCall(r: any, ws: any, me: number, m: any) {
  if (me < 0) return; // only seated players can be in the call
  if (m.t === "incall") { ws.data.call = !!m.on; return "sync"; }
  if (!m.data || typeof m.data !== "object") return;
  if (!ws.data.call && m.data.type !== "bye") return; // nobody can listen in without being shown in the call
  const to = r.seats.find((s: any, i: number) => s && !s.bot && i !== me && publicId(s.token) === m.to);
  if (!to) return;
  const text = JSON.stringify({ t: "rtc", from: publicId(ws.data.token), data: m.data });
  for (const w of r.socks) if (w.data.token === to.token && (w.data.call || m.data.type === "bye")) w.send(text);
}

// ---- the secure link ----
// Browsers give a page the microphone and camera only on https or localhost. Cloudflare's free quick tunnel puts an https address
// in front of this server, with no account. It is off until somebody turns it on at this computer.
const DIR = Bun.env.LINK_DIR || import.meta.dir + "/../.link", LOG = DIR + "/log.txt", STATE = DIR + "/state.json";
let link = "", pid = 0, busy: Promise<string> | null = null;
/** The https address while the link is on, or "". */
export const secureLink = () => link;

const isTunnel = (p: number) => p > 1 && Bun.spawnSync(["ps", "-p", String(p), "-o", "command="]).stdout.toString().includes("cloudflared");
// The game restarts itself when its files change, and the tunnel keeps running through that with the same address.
try { const s = JSON.parse(readFileSync(STATE, "utf8")); if (isTunnel(s.pid)) { pid = s.pid; link = s.link; } else rmSync(STATE); } catch {}

async function program() {
  const own = DIR + "/cloudflared";
  const found = Bun.env.CLOUDFLARED || Bun.which("cloudflared") || ["/opt/homebrew/bin/cloudflared", "/usr/local/bin/cloudflared", own].find(existsSync);
  if (found) return found;
  if (process.platform !== "darwin") throw new Error("Install cloudflared first, then try again.");
  const res = await fetch(`https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-${process.arch === "arm64" ? "arm64" : "amd64"}.tgz`);
  if (!res.ok) throw new Error("Could not download Cloudflare's link program. Check the internet connection.");
  await Bun.write(DIR + "/cloudflared.tgz", res);
  const tar = Bun.spawnSync(["tar", "-xzf", DIR + "/cloudflared.tgz", "-C", DIR, "cloudflared"]);
  rmSync(DIR + "/cloudflared.tgz");
  if (tar.exitCode || !existsSync(own)) throw new Error("The download of Cloudflare's link program was damaged. Try again.");
  return own;
}

async function start(port: number) {
  mkdirSync(DIR, { recursive: true });
  const exe = await program(), log = openSync(LOG, "w");
  // It writes to a file, not to this process, so that it survives a restart of the game.
  const child = Bun.spawn([exe, "tunnel", "--no-autoupdate", "--url", "http://localhost:" + port], { stdin: "ignore", stdout: log, stderr: log });
  closeSync(log); child.unref(); pid = child.pid;
  let url = "";
  for (let i = 0; i < 120; i++) {
    await Bun.sleep(250);
    const text = readFileSync(LOG, "utf8");
    url ||= /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(text)?.[0] ?? "";
    if (url && /Registered tunnel connection/.test(text)) {
      writeFileSync(STATE, JSON.stringify({ pid, link: url }));
      return link = url;
    }
    if (child.exitCode !== null) break;
  }
  stop();
  throw new Error("Cloudflare did not give a link. Check the internet connection and try again.");
}
function stop() {
  if (pid && isTunnel(pid)) try { process.kill(pid); } catch {}
  pid = 0; link = ""; rmSync(STATE, { force: true });
}

/** GET /link tells whether the link is on, POST /link?on=1 or ?on=0 changes it. Only a page opened on this computer may ask. */
export async function linkRequest(req: Request, u: URL, from: string, port: number, changed: () => void) {
  const here = /^(::ffff:)?127\.|^::1$/.test(from) && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname) && !req.headers.has("x-forwarded-for");
  const origin = req.headers.get("origin");
  if (!here || origin && origin !== u.origin) return new Response("Open this on the computer that runs the game.", { status: 403 });
  if (link && !isTunnel(pid)) { stop(); changed(); }
  try {
    if (req.method === "POST") {
      if (u.searchParams.get("on") !== "1") stop();
      else if (!link) await (busy ??= start(port).finally(() => { busy = null; }));
      changed();
    }
    return Response.json({ link }, { headers: { "cache-control": "no-store" } });
  } catch (e: any) { return Response.json({ link: "", error: e?.message ?? "The link did not start." }, { headers: { "cache-control": "no-store" } }); }
}
