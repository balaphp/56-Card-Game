"use strict";
// Voice and video between the players, copied from the call in the 4-player chess app and rewritten for this page.
// Each pair of browsers has one direct connection with a sound and a picture channel, so a camera can go on and off without calling again.
// Of each pair, the player with the lower id makes the offer. Uses st, send, err, esc, team, A and token from page.html.
var Calls = (() => {
  const ICE = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
  const peers = new Map(); // id -> { pc, sid, waiting, stream, audio, video, mic, cam, since }
  const prefs = new Map(); // id -> { muted, hidden }, this player's own choice
  let joined = false, busy = false, sid = "", micTrack = null, camTrack = null, micOn = false, open = "", told = null, ringing = false;
  const can = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  const here = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const seatOf = id => st ? st.seats.findIndex(s => s && s.id === id) : -1;
  const myId = () => st && st.seat >= 0 ? st.seats[st.seat].id : "";
  const others = () => st ? st.seats.filter((s, i) => s && s.call && i !== st.seat) : [];
  const pref = id => prefs.get(id) || { muted: false, hidden: false };
  const post = (to, data) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: "rtc", to, data: { ...data, sid } })); };
  const ours = () => ({ type: "state", mic: micOn, cam: !!camTrack });
  const tellAll = () => { for (const id of peers.keys()) post(id, ours()); };

  // everything this file draws sits outside #root, because the page redraws #root on every move and that would restart the videos
  const layer = document.body.appendChild(document.createElement("div"));
  layer.id = "calls";
  const mine = film(true); mine.classList.add("own");
  const card = layer.appendChild(document.createElement("div"));
  card.className = "callcard"; card.hidden = true;

  function film(own) {
    const v = layer.appendChild(document.createElement("video"));
    v.autoplay = v.playsInline = v.muted = true; v.hidden = true; v.className = "film";
    if (own) v.setAttribute("aria-label", "Your camera");
    return v;
  }
  const show = (el, stream) => { if (el.srcObject !== stream) el.srcObject = stream; if (stream && el.paused) el.play().catch(() => {}); };

  function drop(id) {
    const p = peers.get(id); if (!p) return;
    peers.delete(id); p.pc.onconnectionstatechange = p.pc.ontrack = p.pc.onicecandidate = null;
    p.pc.close(); p.audio.remove(); p.video.remove(); if (open === id) open = "";
  }
  function peer(id, theirSid) {
    let p = peers.get(id);
    if (p && p.sid === theirSid) return p;
    drop(id); // they left and came back, for example by reloading the page
    const pc = new RTCPeerConnection(ICE);
    p = { pc, sid: theirSid, waiting: [], stream: new MediaStream(), audio: layer.appendChild(document.createElement("audio")), video: film(), mic: true, cam: false, since: Date.now() };
    p.audio.autoplay = true;
    p.video.addEventListener("click", () => { open = open === id ? "" : id; draw(); });
    peers.set(id, p);
    pc.ontrack = e => {
      p.stream.addTrack(e.track);
      if (e.track.kind === "audio") show(p.audio, new MediaStream([e.track])); else show(p.video, new MediaStream([e.track]));
    };
    pc.onicecandidate = e => { if (e.candidate) post(id, { type: "ice", candidate: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => { p.since = Date.now(); draw(); };
    return p;
  }
  async function attach(p) {
    for (const t of p.pc.getTransceivers()) {
      t.direction = "sendrecv";
      const video = t.receiver.track.kind === "video";
      await t.sender.replaceTrack(video ? camTrack : micTrack);
      if (video) { const q = t.sender.getParameters(); if (q.encodings && q.encodings[0]) { q.encodings[0].maxBitrate = 160000; await t.sender.setParameters(q).catch(() => {}); } }
    }
  }
  async function offer(id, p, iceRestart) {
    if (!(myId() < id)) return;
    if (!p.pc.getTransceivers().length) { p.pc.addTransceiver("audio"); p.pc.addTransceiver("video"); }
    else if (!iceRestart) return;
    p.since = Date.now();
    await p.pc.setLocalDescription(await p.pc.createOffer({ iceRestart }));
    await attach(p);
    post(id, { type: "offer", sdp: p.pc.localDescription });
  }
  async function heard(p) { for (const c of p.waiting.splice(0)) await p.pc.addIceCandidate(c).catch(() => {}); }

  // Messages from one player are handled in order, one at a time.
  const lines = new Map();
  function signal(m) { lines.set(m.from, (lines.get(m.from) || Promise.resolve()).then(() => handle(m.from, m.data)).catch(e => console.warn("call message", e))); }
  async function handle(id, d) {
    if (!joined) { if (d.type === "offer") post(id, { type: "bye" }); return; }
    if (d.type === "bye") { drop(id); return draw(); }
    if (!others().some(o => o.id === id)) return; // only people who are shown in the call
    if (d.type === "hello" || d.type === "ack") {
      const p = peer(id, d.sid);
      if (d.type === "hello") post(id, { type: "ack" });
      post(id, ours()); return offer(id, p);
    }
    if (d.type === "offer") {
      const p = peer(id, d.sid);
      await p.pc.setRemoteDescription(d.sdp); await heard(p); await attach(p);
      await p.pc.setLocalDescription(await p.pc.createAnswer());
      post(id, { type: "answer", sdp: p.pc.localDescription }); return post(id, ours());
    }
    const p = peers.get(id); if (!p || p.sid !== d.sid) return;
    if (d.type === "answer") { if (p.pc.signalingState === "have-local-offer") { await p.pc.setRemoteDescription(d.sdp); await heard(p); } }
    else if (d.type === "ice") { if (p.pc.remoteDescription) await p.pc.addIceCandidate(d.candidate).catch(() => {}); else p.waiting.push(d.candidate); }
    else if (d.type === "state") { p.mic = !!d.mic; p.cam = !!d.cam; draw(); }
  }

  function problem(e, what) {
    const n = e && e.name;
    err(n === "NotAllowedError" ? "The browser blocked the " + what + ". Allow it for this page, then try again." : n === "NotFoundError" ? "No " + what + " was found on this device." :
      n === "NotReadableError" ? "Another app is using the " + what + "." : "The " + what + " did not start.");
  }
  async function join() {
    if (!st || st.seat < 0 || joined || busy) return;
    if (!can()) {
      // This page came over plain Wi-Fi. The same seat carries on at the secure address; the part after # never leaves the phone.
      if (/^https:/.test(st.link)) { location.href = st.link + "#s=" + token; return; }
      return err("Calls need the secure link. On the computer that runs the game, open the menu and turn it on.");
    }
    busy = true; draw();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      micTrack = s.getAudioTracks()[0];
      if (!st || st.seat < 0) { micTrack.stop(); micTrack = null; return; }
      // Around a shared table screen everybody is in one room, where open microphones would echo.
      micOn = !st.hasScreen; micTrack.enabled = micOn;
      sid = Math.random().toString(36).slice(2) + Date.now().toString(36); joined = true; told = null;
      if (window.stopBidMic) stopBidMic();
      err(""); update2(); for (const o of others()) post(o.id, { type: "hello" });
      if (!micOn) err("You joined muted, because this table has a shared screen in the room. Tap Unmute to talk.");
    } catch (e) { problem(e, "microphone"); } finally { busy = false; draw(); }
  }
  function leave() {
    if (!joined) return;
    for (const id of [...peers.keys()]) { post(id, { type: "bye" }); drop(id); }
    joined = false; open = ""; if (micTrack) micTrack.stop(); micTrack = null; camOff();
    if (ws && ws.readyState === 1 && st) ws.send(JSON.stringify({ t: "incall", on: false }));
    draw();
  }
  function camOff() { if (camTrack) { camTrack.onended = null; camTrack.stop(); } camTrack = null; show(mine, null); swap(); }
  function swap() { for (const p of peers.values()) for (const t of p.pc.getTransceivers()) if (t.receiver.track.kind === "video") t.sender.replaceTrack(camTrack).catch(() => {}); }
  async function camera() {
    if (camTrack) { camOff(); tellAll(); return draw(); }
    if (busy) return; busy = true; draw();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, frameRate: { max: 15 }, facingMode: "user" } });
      const t = s.getVideoTracks()[0];
      if (!joined) return t.stop();
      camTrack = t; t.onended = () => { camOff(); tellAll(); draw(); }; // unplugged, or switched off by the browser
      show(mine, s); swap(); tellAll();
    } catch (e) { problem(e, "camera"); } finally { busy = false; draw(); }
  }
  function mute() { micOn = !micOn; if (micTrack) micTrack.enabled = micOn; tellAll(); draw(); }

  const icon = { phone: "<path d='M6 3h3l2 5-2.500 1.500a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z'/>", mic: "<rect x=9 y=3 width=6 height=11 rx=3 /><path d='M5 11a7 7 0 0 0 14 0M12 18v3'/>", cam: "<rect x=3 y=6 width=12 height=12 rx=2 /><path d='M15 11l6-3.500v9L15 13'/>", off: "<path d='M4 3l16 18'/>", end: "<path d='M3 14c4-5 14-5 18 0l-3 3-3.500-1.500V13q-2.500-.8-5 0v2.500L6 17z'/>" };
  const svg = x => "<svg viewBox='0 0 24 24' aria-hidden=true>" + x + "</svg>";
  const button = (act, label, words, pic, cls) => "<button data-k=c" + act + " data-a=" + act + " class='" + cls + "' aria-label='" + label + "' title='" + label + "'" + (busy ? " disabled" : "") + ">" + svg(pic) + words + "</button>";
  /** The button at the top of the page that starts or joins a call. Inside a call the bar below takes over. */
  function tools() {
    if (joined) return "";
    const n = others().length;
    return button("phone", n ? "Join the call" : "Start a call", n ? "Join" : "Call", icon.phone, n ? "tel ring1" : "tel");
  }
  /** Everything about the call this player is in, in one bar with words, so nobody takes its microphone for the one that hears bids. */
  function bar() {
    if (!joined) return "";
    const n = others().length + 1;
    return "<div class=cbar role=group aria-label='Your call'><span>" + (micOn ? n > 1 ? n + " in the call" : "Waiting for others" : "Muted") + "</span>" +
      button("cmute", micOn ? "Mute your microphone" : "Unmute your microphone", micOn ? "Mute" : "Unmute", icon.mic + (micOn ? "" : icon.off), micOn ? "" : "no") +
      button("ccam", camTrack ? "Turn your camera off" : "Turn your camera on", "", icon.cam + (camTrack ? "" : icon.off), "") + button("phone", "Leave the call", "Leave", icon.end, "end") + "</div>";
  }
  /** A small sign beside the face of everybody in the call: a phone, a muted microphone, or dots while connecting. */
  function badge(q) {
    if (!q || !q.call) return "";
    const p = peers.get(q.id), me = q.id === myId(), up = me || !joined || p && p.pc.connectionState === "connected";
    const t = !up ? "Connecting" : (me ? joined && !micOn : p && !p.mic) ? "Muted" : "In the call";
    return "<span class=inc title='" + t + "' aria-label='" + t + "'>" + (up ? svg(t === "Muted" ? icon.mic + icon.off : icon.phone) : "\u2026") + "</span>";
  }
  let drawn = "", carded = "";
  function draw() {
    const now = st ? tools() + bar() + st.seats.map(badge).join() : "";
    if (now !== drawn) { drawn = now; if (st) render(); }
    const p = peers.get(open), s = st && st.seats[seatOf(open)];
    const c = p && s ? "<div class=big></div><b>" + esc(s.name) + (p.mic ? "" : " (muted)") + "</b><div class=row><button data-c=hush>" + (pref(open).muted ? "Hear them again" : "Silence for me") + "</button><button data-c=hide>" + (pref(open).hidden ? "Show video" : "Hide video") + "</button><button class=go data-c=shut>Close</button></div>" : "";
    if (c !== carded) { card.innerHTML = c; carded = c; }
    card.hidden = !c;
    place();
  }
  layer.addEventListener("click", e => {
    const b = e.target.closest("[data-c]"); if (!b) return;
    const act = b.getAttribute("data-c"), flip = k => prefs.set(open, { ...pref(open), [k]: !pref(open)[k] });
    if (act === "hush") { flip("muted"); draw(); } else if (act === "hide") { flip("hidden"); draw(); } else if (act === "shut") { open = ""; draw(); }
  });
  const put = (v, r, extra) => { v.style.left = r.left + "px"; v.style.top = r.top + "px"; v.style.width = r.width + "px"; v.style.height = r.height + "px"; v.classList.toggle("wide", !!extra); };
  /** Lays each player's picture over their face at the table, after every redraw and resize. */
  function place() {
    for (const [id, p] of peers) {
      const i = seatOf(id), f = i >= 0 && document.querySelector(".seat [data-seat='" + i + "']"), up = p.pc.connectionState === "connected", big = open === id && card.querySelector(".big");
      p.audio.muted = pref(id).muted;
      p.video.hidden = !(up && p.cam && !pref(id).hidden && (f || big));
      p.video.classList.toggle("r", i % 2 === 0); p.video.setAttribute("aria-label", "Video of " + (i >= 0 ? st.seats[i].name : ""));
      if (big) put(p.video, big.getBoundingClientRect(), true); else if (f) put(p.video, f.getBoundingClientRect());
    }
    const n = document.querySelector(".seat.me .n"); mine.hidden = !(camTrack && n);
    if (n) { const r = n.getBoundingClientRect(), any = document.querySelector(".seat:not(.me) .face"), d = any ? any.offsetWidth : 48; put(mine, { left: r.left - d - 6, top: r.bottom - d, width: d, height: d }); }
  }

  /** After every message from the server. */
  function update2() {
    if (joined && !myId()) leave();
    if (joined && ws !== told && ws && ws.readyState === 1) { told = ws; ws.send(JSON.stringify({ t: "incall", on: true })); }
    for (const id of [...peers.keys()]) if (seatOf(id) < 0) drop(id);
    const now = others();
    if (now.length && !ringing && !joined && myId()) err(now[0].name + (now.length > 1 ? " and others are" : " is") + " in a call. Tap Join at the top.");
    ringing = now.length > 0;
    draw();
  }
  // A connection that broke, or never came up, is tried again. The one who made the offer does it.
  setInterval(() => {
    if (!joined) return;
    if (!myId()) return leave();
    for (const [id, p] of peers) {
      const c = p.pc.connectionState, wait = Date.now() - p.since, s = st.seats[seatOf(id)];
      if (s && s.on && s.call && (c === "failed" || c === "disconnected" && wait > 4000 || c !== "connected" && wait > 12000)) offer(id, p, true).catch(() => {});
    }
    for (const o of others()) if (!peers.has(o.id)) post(o.id, { type: "hello" });
  }, 3000);
  addEventListener("resize", () => place());
  addEventListener("scroll", () => place(), true);
  addEventListener("pagehide", leave);

  // ---- the secure link, turned on and off in the menu of the computer that runs the game ----
  async function link(on) {
    err(on ? "Starting the secure link. The first time it downloads Cloudflare's small link program, which takes up to a minute." : "Turning the secure link off.");
    const j = await fetch("/link?on=" + (on ? 1 : 0), { method: "POST" }).then(r => r.json()).catch(() => ({ error: "The game did not answer." }));
    err(j.error || (j.link ? "The secure link is on. Phones already at the table can press Call; others scan the new QR code or use the invite link." : "The secure link is off."));
  }
  return { join: () => joined ? leave() : join(), signal, update: update2, place, link, here, tools, bar, badge, mute, camera, get joined() { return joined; }, peers };
})();
