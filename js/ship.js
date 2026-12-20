// The decks: walk your ship in first person. The ship is built from her plan (js/ship-plan.js, js/ship-build.js); out
// her windows is the real sky from wherever the bridge left her (engage.v1: the star she holds at, how far off it, and
// the way the viewscreen faces, which is her bow), with the planet below where the bridge holds in its orbit. Every
// room off the bridge has a console aboard: walk up to it and press E, or tap Open, or pick it from the list beside
// the plans. Where you stand is kept under engage.ship, so coming back finds you where you left.
/* global THREE */
import { setUpRoom, typing, cardOpen, FROM_DECKS } from './room.js';
import { keep, unkept, watch } from './store.js';
import { readShip, withRegistry, fullName } from './myship.js';
import { ROOMS } from './rooms.js';
import { loadCatalog } from './catalog.js';
import { DESTINATIONS } from './destinations.js';
import { tidyVoyage, voyageById, tidyFlight, landsAt, leftSaid } from './voyages.js';
import { paintSoon } from './planet-art.js';
import { AU_PER_PC, LY_PER_PC, stardate } from './physics.js';
import { chartOf, chartEdge, chartRadius, galactic } from './cartography.js';
import { SIGHT_FS, SIGHT_SHAPES, sightsIn, sightFrom, sightFade } from './sky.js';
import { PLAN, ABOARD, DESIGNED, VIEW, planSVG, standAt, markerAt, pushOut, shipAxes, toShip, outsideFrom, underWay, bearingOf, starLook, NEAR_PC, DISC, sunDisc, glareFor, VS_FOCAL, belowHer, filedAt, PLANET_ACROSS, planetSpot, roomLink, consoleAt, atConsole, listed, settle, doorFor, seatAt, sitAt, standFrom, plateAt, directory } from './ship-plan.js';
import { buildShip, H, DECK_STEP } from './ship-build.js';
import { guardEdges } from './edge-guard.js';
import { setUpMind } from './ship-mind.js';
import { crew as crewKept, ROLES } from './mind.js';

const $ = id => document.getElementById(id);
const DEG = Math.PI / 180, EYE = 1.62, RAD = 0.3, SKY = 5000, PLANET_D = 1500; // the stars' sphere, and how far off the planet below is drawn
// The longest frame counted in full (s): below 10 frames a second she slows rather than leaps. step() moves in short
// steps against the walls whatever the frame, a hidden tab draws no frames, and leaving the window lets go of the keys.
const MAX_DT = 0.1;
// A designed ship (?ship=, js/ship-plan.js) keeps where you stand on her apart from the Lodestar.
const KEY = DESIGNED ? `engage.ship.${DESIGNED.id}` : 'engage.ship', BRIDGE = 'engage.v1';
// The warp core's slow pulse: 0 at its dimmest and 1 at its brightest, CORE_PERIOD s from one brightest to the next, by
// the page's clock (ms, performance.now), so the engine room's throb (the sound below) swells with it.
const CORE_PERIOD = 2.4;
const corePulse = (ms = performance.now()) => 0.5 - 0.5 * Math.cos(2 * Math.PI * (ms / 1000) / CORE_PERIOD);
const coarse = matchMedia('(pointer: coarse)').matches;
const still = matchMedia('(prefers-reduced-motion: reduce)');
if (coarse) document.documentElement.classList.add('coarse');

// ---------- Sound: the hum aboard and each room's own, the doors, the lift, jumps and consoles ----------
// Each sound says its name to a test that listens, once it has played (nothing does with the sound off). All of it is
// quiet, and plays only with Engage's sound on (the speaker in the header, or M).
const heard = name => { try { window.engageHeard?.push(name); } catch { /* no test listening */ } };
// The hum is in two layers: a low rumble (brown noise under 170 Hz, and tones at 55 and 110.4 Hz), which a phone's or a
// laptop's small speaker barely plays, and over it air moving through the ship (white noise in a band round 420 Hz, and
// the 110.4 tone's octave), which they do. Each room's voice sets the two layers' levels and the air's pitch: the bridge
// a little brighter, with its consoles chirping softly now and then; the cabins, the captain's quarters and the ready
// room quieter; the medbay with a monitor's slow beep; main engineering deeper, with a throb (46 Hz and a band of noise
// round 150 Hz) that swells and fades with the warp core's pulse. Going through a door, one room's voice crossfades into
// the next's over about a second.
const VOICES = {
  ship: { low: 1, air: 1, pitch: 420, throb: 0 }, // the spines, the lifts, and the rooms with no voice of their own
  bridge: { low: 0.85, air: 1.15, pitch: 520, throb: 0, chatter: true },
  quiet: { low: 0.55, air: 0.5, pitch: 380, throb: 0 },
  medbay: { low: 0.8, air: 0.75, pitch: 460, throb: 0, monitor: true },
  engine: { low: 1.3, air: 0.85, pitch: 340, throb: 1 },
};
const voiceOf = type => ({ bridge: 'bridge', quarters: 'quiet', office: 'quiet', medbay: 'medbay', eng: 'engine' })[type] || 'ship';
// The noises the sounds are made from, in the context `ctx`: a second of white noise (the doors and the lift), and four
// seconds each of white noise (the air) and brown (the rumble), long enough not to be heard repeating.
function noises(ctx) {
  const rate = ctx.sampleRate, buf = (s, fill) => { const b = ctx.createBuffer(1, rate * s, rate); fill(b.getChannelData(0)); return b; };
  const white = ch => { for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1; };
  let l = 0;
  return { short: buf(1, white), white: buf(4, white), brown: buf(4, ch => { for (let i = 0; i < ch.length; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; ch[i] = l * 3.5; } }) };
}
// The hum built in `ctx`, played into `out`: its sources (not yet started), and what each room's voice sets (voiceTo).
// The throb's swell is 0.5 plus `depth` times what is fed into it: the warp core's pulse (syncThrob), or nothing.
function humGraph(ctx, out, n) {
  const g = v => { const x = ctx.createGain(); x.gain.value = v; return x; };
  const loop = (b, from = 0) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.from = from; return s; };
  const filter = (type, f, q) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; if (q) x.Q.value = q; return x; };
  const tone = f => { const o = ctx.createOscillator(); o.frequency.value = f; return o; };
  const low = g(1), air = g(1), throb = g(0), swell = g(0.5), depth = g(0.5), band = filter('bandpass', 420, 0.8);
  for (const x of [low, air, throb]) x.connect(out);
  swell.connect(throb); depth.connect(swell.gain);
  const rumble = loop(n.brown), hiss = loop(n.white), thrum = loop(n.white, 1.7);
  const t55 = tone(55), t110 = tone(110.4), t220 = tone(220.8), t46 = tone(46);
  rumble.connect(filter('lowpass', 170)).connect(g(0.22)).connect(low);
  t55.connect(g(0.04)).connect(low); t110.connect(g(0.013)).connect(low);
  hiss.connect(band).connect(filter('lowpass', 1100)).connect(g(0.155)).connect(air); t220.connect(g(0.006)).connect(air);
  t46.connect(g(0.05)).connect(swell); thrum.connect(filter('bandpass', 150, 1.5)).connect(g(0.1)).connect(swell);
  return { parts: [rumble, hiss, thrum, t55, t110, t220, t46], low, air, band, throb, depth };
}
// A room's voice `v` on the hum `h` from the context's time `at`, reached in about 3 × `k` s.
function voiceTo(h, v, at, k) {
  h.low.gain.setTargetAtTime(v.low, at, k); h.air.gain.setTargetAtTime(v.air, at, k);
  h.band.frequency.setTargetAtTime(v.pitch, at, k); h.throb.gain.setTargetAtTime(v.throb, at, k);
}
const sound = {
  on: true, ctx: null, master: null, noise: null, hum: null, lfo: null, room: 'corr', voice: null, timer: 0, throbAt: null,
  start() {
    if (!this.on || this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination);
      // The hum comes up over a second and a half rather than snapping on; the doors and blips play at once.
      const bus = this.ctx.createGain(), n = this.ctx.currentTime, made = noises(this.ctx);
      bus.gain.setValueAtTime(0.0001, n); bus.gain.setTargetAtTime(1, n, 0.5); bus.connect(this.master);
      this.noise = made.short;
      this.hum = humGraph(this.ctx, bus, made);
      for (const s of this.hum.parts) s.start(n, s.from);
      this.syncThrob();
      heard('hum');
      this.voice = null; this.set(this.room, true);
    } catch { this.ctx = null; }
  },
  stop() {
    clearTimeout(this.timer); this.timer = 0; this.voice = null;
    try { this.hum?.parts.forEach(n => n.stop()); this.lfo?.stop(); this.ctx?.close(); } catch { /* already stopped */ }
    this.ctx = null; this.hum = null; this.lfo = null; this.throbAt = null;
  },
  // A tab out of sight is silent, and picks up where it was when it comes back.
  pause() { this.ctx?.suspend().catch(() => {}); },
  resume() { if (this.on) this.ctx?.resume().then(() => this.syncThrob()).catch(() => {}); },
  // The voice of a room of the kind `type` (js/ship-plan.js's room types): crossfaded to, or at once (`now`). Kept for
  // the hum to start in, with the sound off.
  set(type, now = false) {
    this.room = type;
    const name = voiceOf(type);
    if (!this.ctx || name === this.voice) return;
    this.voice = name;
    voiceTo(this.hum, VOICES[name], this.ctx.currentTime, now ? 0.01 : 0.3);
    heard(`hum ${name}`);
    clearTimeout(this.timer); this.timer = 0;
    this.tick(name);
  },
  // The room's own sounds while you're in it: the bridge's consoles chirping every 2.5 to 6 s, and the medbay's monitor
  // beeping 1.1 times a second, the beat on the doctor's screen. Only while the sound runs and the tab is in sight.
  tick(name) {
    const v = VOICES[name];
    if (!v.chatter && !v.monitor) return;
    this.timer = setTimeout(() => {
      if (this.voice !== name) return;
      if (this.ctx?.state === 'running' && !document.hidden) { if (v.monitor) this.beep(); else this.chatter(); }
      this.tick(name);
    }, v.monitor ? 1000 / 1.1 : 2500 + Math.random() * 3500);
  },
  // The throb's swell, restarted in step with the warp core's pulse (corePulse): a sine started a quarter of a pulse after
  // the core is dimmest rises as it brightens. The page's clock and the sound's own part while the sound is suspended (a
  // tab out of sight), so it's set again as the sound starts and resumes. `throbAt` is when it starts, by the page's clock.
  syncThrob() {
    if (!this.ctx || !this.hum) return;
    const now = this.ctx.currentTime, P = CORE_PERIOD, wait = (((P / 4 - performance.now() / 1000) % P) + P) % P;
    try { this.lfo?.stop(); } catch { /* not started yet */ }
    this.lfo = this.ctx.createOscillator(); this.lfo.frequency.value = 1 / P;
    this.lfo.connect(this.hum.depth); this.lfo.start(now + wait);
    this.throbAt = performance.now() + wait * 1000;
  },
  // A short soft tone: `f` Hz gliding to `f1`, `dur` s long, up to `vol`, `at` s from now.
  ping(f, dur, vol, at = 0, f1 = f) {
    const t0 = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(f, t0); if (f1 !== f) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.012, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master); o.start(t0); o.stop(t0 + dur + 0.02);
  },
  beep() { heard('monitor'); this.ping(960, 0.09, 0.03); },
  chatter() { heard('chatter'); const N = [1318.5, 1568, 1760, 2093], a = N[Math.floor(Math.random() * 4)], b = N[Math.floor(Math.random() * 4)]; this.ping(a, 0.05, 0.018); this.ping(b, 0.05, 0.018, 0.07); },
  // A console come within reach: a quiet chirp. A jump from the plans: a soft shimmer, five high notes rising together.
  chirp() { if (!this.on || !this.ctx) return; heard('chirp'); this.ping(1760, 0.07, 0.035, 0, 2349); },
  shimmer() {
    if (!this.on || !this.ctx) return;
    heard('shimmer');
    [1568, 1976, 2349, 2794, 3136].forEach((f, i) => this.ping(f, 0.55 + i * 0.04, 0.016, i * 0.045, f * 1.06));
  },
  rush(f0, f1, dur, vol, name) {
    if (!this.on || !this.ctx) return;
    heard(name);
    try {
      const n = this.ctx.currentTime, s = this.ctx.createBufferSource(); s.buffer = this.noise;
      const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.3;
      bp.frequency.setValueAtTime(f0, n); bp.frequency.exponentialRampToValueAtTime(f1, n + dur);
      const g = this.ctx.createGain(); g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(vol, n + 0.05); g.gain.exponentialRampToValueAtTime(0.001, n + dur);
      s.connect(bp).connect(g).connect(this.master); s.start(); s.stop(n + dur + 0.05);
    } catch { /* not now */ }
  },
  door() { this.rush(900, 320, 0.38, 0.2, 'door'); },
  // Dropping out of warp at the end of a long-haul flight, heard aboard: the bridge's falling whoosh, softer.
  drop() { this.rush(2200, 140, 1.3, 0.2, 'drop'); },
  // The transporter: a shimmer rising over 1.3 s (noise in a narrow band climbing from 400 to 2,400 Hz as it swells),
  // with three soft notes rising through it.
  beam() {
    if (!this.on || !this.ctx) return;
    heard('beam');
    try {
      const n = this.ctx.currentTime, s = this.ctx.createBufferSource(), bp = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      s.buffer = this.noise; s.loop = true;
      bp.type = 'bandpass'; bp.Q.value = 4; bp.frequency.setValueAtTime(400, n); bp.frequency.exponentialRampToValueAtTime(2400, n + 1.3);
      g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(0.06, n + 1.05); g.gain.exponentialRampToValueAtTime(0.0001, n + 1.35);
      s.connect(bp).connect(g).connect(this.master); s.start(n); s.stop(n + 1.4);
      [1318.5, 1760, 2349].forEach((f, i) => this.ping(f, 0.5, 0.012, 0.3 + i * 0.25, f * 1.5));
    } catch { /* not now */ }
  },
  lift(down) { this.rush(down ? 900 : 220, down ? 220 : 900, 0.9, 0.16, 'lift'); }, // falling as she goes down a deck
  // The lift asked for the deck she's on: a soft blip, lower and quieter than a console's. Pressed first, it starts the
  // sound as a ride does; never before the page has had a click, a tap or a key.
  here() {
    if (!this.on || (!this.ctx && navigator.userActivation?.hasBeenActive === false)) return;
    this.start();
    if (!this.ctx) return;
    heard('blip');
    this.ping(660, 0.12, 0.05, 0, 587);
  },
  blip(freq = 880) {
    if (!this.on) return;
    this.start();
    if (!this.ctx) return;
    heard('blip');
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 1.5, t + 0.08);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.16);
  },
};

setUpRoom({ sound, keys: [['W S', 'Walk forward and back (↑ ↓ too)'], ['A D', 'Step to the side'], ['← →', 'Turn'], ['Page\u00a0Up Page\u00a0Down', 'Look up and down (Home levels)'], ['Shift', 'Run'], ['E', 'Open the room at the console in front of you; sit, or stand up; energise, on the transporter’s pads'], ['H', 'Take the helm, from the captain’s chair'], ['P', 'Go to the deck plans (Enter takes you to a room)'], ['1 to 3', 'Choose a deck, in a lift']] });

// ---------- Where the bridge left her ----------
const read = key => { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } };
// By the bridge's rules (js/ship-plan.js), and asked again once the catalogue is in, to drop a star it hasn't got; with
// the voyage under way, if one is, as the bridge keeps it (js/voyages.js), and the note of a long-haul flight under way.
const bridgeState = () => {
  const s = read(BRIDGE), o = outsideFrom(s, cat?.count);
  return { ...o, voyage: tidyVoyage(s?.voyage), ship: readShip(), note: tidyFlight(s?.flight, o.at, cat?.count ?? Infinity) };
};
let cat = null;
// What the bridge's save says (`saved`), and where she is now by it and the clock (`outside`, underWay in
// js/ship-plan.js): at warp during a long-haul flight, and at her new star once its time is up, bridge open or not.
let saved = bridgeState(), outside = nowOutside();
function nowOutside() { return underWay(saved, saved.note, Date.now(), midway(saved)); }
// Halfway along a long-haul flight, in parsecs from the star she left (null until the stars are charted): out there the
// windows show the sky between the two stars, neither of them near.
function midway(o) {
  const f = o.note;
  if (!f || !cat) return null;
  const P = i => [cat.pos[i * 3], cat.pos[i * 3 + 1], cat.pos[i * 3 + 2]], a = P(o.at), b = P(f.to);
  const home = o.offset || (o.at === 0 ? shipAxes(o.yaw, o.pitch).f.map(v => v / AU_PER_PC) : a.map(v => -v / Math.hypot(...a) * 1e-5));
  return home.map((v, k) => (v + b[k] - a[k]) / 2);
}

// ---------- Screens, signs and consoles, drawn in Engage's colours ----------
const C = { bg: '#0b1222', deep: '#05070d', line: 'rgba(140, 180, 255, 0.32)', text: '#e8edf6', muted: '#93a0b8', amber: '#ffb54a', cyan: '#86d8ff', green: '#4fd1a5' };
const DISPLAY = '"Chakra Petch", "Arial Narrow", sans-serif', BODY = '"IBM Plex Sans", system-ui, sans-serif';
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
let deckNow = 0, plaqueSaid = [], navSaid = null; // the lines the plaque and the Position screen at warp were last drawn with, for tests
const platePx = []; // the size each deck's plate last wrote its rooms' names at (px of its 256 tall), for a test
// The lift's row for the deck she's on, answering as it is asked for: { d, t0, k, still }, k how pale it is (1 to 0).
let rowLit = null;
// Sets the font in steps from `from` px down to `to` px until `text` measures within `max`, and gives the size.
function fitFont(g, text, max, from, to, font) {
  let px = from;
  for (g.font = font(px); px > to && g.measureText(text).width > max;) g.font = font(--px);
  return px;
}
// A screen's frame, title and line under it. A title or line too long for the screen steps down a size or two before
// it is squeezed: a ship's 30-letter name and registry on the side elevation. A screen that opens something, within
// reach (`lit`), notices her as a console does: a shade brighter, its frame full amber.
const frame = (g, w, h, title, sub, lit = false) => {
  g.fillStyle = lit ? '#172a4d' : C.bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = lit ? C.amber : C.line; g.lineWidth = lit ? 6 : 3; g.strokeRect(8, 8, w - 16, h - 16);
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  const T = title.toUpperCase();
  g.fillStyle = C.amber; fitFont(g, T, w - 44, 22, 15, px => `600 ${px}px ${DISPLAY}`); g.fillText(T, 22, 42, w - 44);
  if (sub) { g.fillStyle = C.muted; fitFont(g, sub, w - 44, 16, 12, px => `${px}px ${BODY}`); g.fillText(sub, 22, 64, w - 44); }
};
// The lift panel's rows of decks, in its space 256 tall (and 256 wide): deck i's row from top + i × step, h tall, x in
// from each side. A tap on a phone finds its deck by them (liftRow).
const ROW = { top: 58, step: 64, h: 52, x: 18 };
// Each kind of screen, drawn in a space 256 tall and `w` wide, the screen's own shape: a long console has room to spare.
const shipsDrawn = () => { try { const l = JSON.parse(localStorage.getItem('engage.ships') || '[]'); return Array.isArray(l) ? l.filter(x => x && typeof x.name === 'string') : []; } catch { return []; } };
const DRAW = {
  // Where she is: the stardate as the bridge writes it, her star with the planet below circling it where there is one
  // (at Sol, Earth, before the stars are charted), and where she holds, her bow and the log. At warp in a long-haul
  // flight, the way from the star she left to the one she is bound for, in amber, with her mark along it as far as the
  // flight's time has gone, and where she is bound, when she arrives and her bow.
  nav(g, w, h, t) {
    frame(g, w, h, 'Position', `Stardate ${stardate()}`);
    const rx = w - 212, cx = rx / 2, cy = 160, a = t * 0.4, R = Math.min(118, cx - 30), r = R * 60 / 118;
    const f = outside.flight, ws = warpSaid();
    navSaid = f ? [['At warp, bound for', ws.to], ['Arriving in', ws.left], ['Bow toward', bowSaid()]] : null;
    if (f) {
      const x0 = 40, x1 = rx - 30, k = Math.min(1, Math.max(0, 1 - f.left / f.ms));
      g.strokeStyle = 'rgba(134, 216, 255, 0.45)'; g.lineWidth = 2; g.setLineDash([7, 7]); g.beginPath(); g.moveTo(x0, cy); g.lineTo(x1, cy); g.stroke(); g.setLineDash([]);
      g.fillStyle = C.muted; g.beginPath(); g.arc(x0, cy, 7, 0, 6.3); g.fill();
      g.fillStyle = C.amber; g.beginPath(); g.arc(x1, cy, 12, 0, 6.3); g.fill();
      g.fillStyle = C.cyan; g.beginPath(); g.moveTo(x0 + (x1 - x0) * k + 11, cy); g.lineTo(x0 + (x1 - x0) * k - 7, cy - 8); g.lineTo(x0 + (x1 - x0) * k - 7, cy + 8); g.closePath(); g.fill();
      navSaid.forEach(([k, v], i) => { g.fillStyle = C.muted; g.font = `15px ${BODY}`; g.fillText(k, rx, 100 + i * 46); g.fillStyle = i ? C.text : C.amber; g.font = `600 19px ${DISPLAY}`; g.fillText(v, rx, 122 + i * 46, w - 22 - rx); });
      return;
    }
    g.fillStyle = C.amber; g.beginPath(); g.arc(cx, cy, 14, 0, 6.3); g.fill();
    if (cat ? below : outside.at === 0) {
      g.lineWidth = 2; g.strokeStyle = 'rgba(134, 216, 255, 0.45)'; g.beginPath(); g.ellipse(cx, cy, R, r, -0.15, 0, 6.3); g.stroke();
      const px = cx + R * Math.cos(a) * Math.cos(-0.15) - r * Math.sin(a) * Math.sin(-0.15), py = cy + R * Math.cos(a) * Math.sin(-0.15) + r * Math.sin(a) * Math.cos(-0.15);
      g.fillStyle = C.cyan; g.beginPath(); g.arc(px, py, 6, 0, 6.3); g.fill();
    }
    const v = voyageSaid(), rows = [['Holding', outside.at === 0 ? 'Earth orbit' : starTitle(outside.at)], ['Bow toward', bowSaid()], v ? ['Bound for', v.bound] : ['Log entries', String(outside.log.length)]];
    rows.forEach(([k, v], i) => { g.fillStyle = C.muted; g.font = `15px ${BODY}`; g.fillText(k, rx, 100 + i * 46); g.fillStyle = C.text; g.font = `600 19px ${DISPLAY}`; g.fillText(v, rx, 122 + i * 46, w - 22 - rx); });
  },
  sys(g, w, h, t) {
    frame(g, w, h, 'Systems', 'All nominal');
    ['Warp core', 'Impulse', 'Life support', 'Sensors', 'Comms', 'Structural field'].forEach((k, i) => {
      const v = 0.6 + 0.16 * Math.sin(t * (0.6 + i * 0.17) + i * 1.7) + 0.08 * Math.sin(t * 1.9 + i), y = 84 + i * 26, bar = w - 240;
      g.fillStyle = C.muted; g.font = `15px ${BODY}`; g.fillText(k, 22, y + 13);
      g.fillStyle = 'rgba(255, 255, 255, 0.07)'; g.fillRect(170, y, bar, 14);
      g.fillStyle = C.green; g.fillRect(170, y, bar * Math.min(1, Math.max(0.05, v)), 14); // all nominal: amber is for what's active
      g.fillStyle = C.text; g.font = `600 14px ${DISPLAY}`; g.fillText(`${Math.round(v * 100)}%`, w - 62, y + 13);
    });
  },
  sci(g, w, h, t) {
    frame(g, w, h, 'Spectral scan', starTitle(outside.at));
    g.strokeStyle = 'rgba(134, 216, 255, 0.14)'; g.lineWidth = 1;
    for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(22, 92 + i * 28); g.lineTo(w - 22, 92 + i * 28); g.stroke(); }
    g.strokeStyle = C.cyan; g.lineWidth = 2; g.beginPath();
    const peak = w * 0.586;
    for (let x = 22; x < w - 22; x += 3) { const u = (x + t * 60) / 40, y = 200 - 38 * (0.5 + 0.5 * Math.sin(u)) * Math.abs(Math.sin(u * 0.37)) - 50 * Math.exp(-((x - peak) ** 2) / 400) - 10 * Math.sin(u * 3.1); if (x === 22) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke();
  },
  map(g, w, h) {
    frame(g, w, h, shipTitle(), 'Side elevation, three decks');
    const k = (w - 44) / Math.max(...PLAN.map(dk => dk.x1));
    PLAN.forEach((dk, i) => { const y = 90 + i * 50; g.fillStyle = i === deckNow ? 'rgba(255, 181, 74, 0.35)' : 'rgba(134, 216, 255, 0.22)'; g.fillRect(22 + dk.x0 * k, y, (dk.x1 - dk.x0) * k, 38); g.fillStyle = C.text; g.font = `600 17px ${DISPLAY}`; g.fillText(`${i + 1}  ${dk.name.toUpperCase()}`, 32 + dk.x0 * k, y + 25); });
  },
  med(g, w, h, t) {
    frame(g, w, h, 'Biobed', 'Monitor');
    g.strokeStyle = C.green; g.lineWidth = 2.5; g.beginPath();
    for (let x = 22; x < w - 22; x += 2) {
      let p = (x / 170 - t * 1.1) % 1; if (p < 0) p += 1;
      let y = 150;
      if (p > 0.2 && p < 0.24) y -= 12; else if (p > 0.3 && p < 0.33) y += 10; else if (p > 0.33 && p < 0.36) y -= 70; else if (p > 0.36 && p < 0.39) y += 24; else if (p > 0.5 && p < 0.6) y -= 14 * Math.sin((p - 0.5) * 31.4);
      if (x === 22) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  },
  // The lift's panel: a row for each deck, the one she's on in amber. Asked for that deck, its row answers (rowLit,
  // below): lit paler and back over half a second, or with Reduce motion ringed in white for as long, held still.
  lift(g, w, h) {
    g.fillStyle = C.bg; g.fillRect(0, 0, w, h); g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.fillStyle = C.amber; g.font = `600 24px ${DISPLAY}`; g.fillText('LIFT', 18, 38);
    PLAN.forEach((dk, i) => {
      const y = ROW.top + i * ROW.step, on = i === deckNow, lit = on && rowLit?.d === i ? rowLit.k : 0;
      g.fillStyle = on ? (lit ? `rgb(255, ${Math.round(181 + 59 * lit)}, ${Math.round(74 + 136 * lit)})` : C.amber) : 'rgba(255, 255, 255, 0.06)';
      g.fillRect(ROW.x, y, w - 2 * ROW.x, ROW.h);
      if (on && rowLit?.d === i && rowLit.still) { g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.strokeRect(ROW.x - 5, y - 5, w - 2 * ROW.x + 10, ROW.h + 10); }
      g.fillStyle = on ? '#1d1204' : C.text; g.font = `600 28px ${DISPLAY}`; g.fillText(String(i + 1), 32, y + 36); g.font = `18px ${BODY}`; g.fillText(dk.name, 66, y + 33, w - 84);
    });
  },
  log(g, w, h, t, s) {
    frame(g, w, h, 'Captain’s log', outside.log.length ? `${outside.log.length} ${outside.log.length === 1 ? 'entry' : 'entries'}` : 'No entries yet', s?.lit);
    const rows = outside.log.slice(0, 5);
    if (!rows.length) { g.fillStyle = C.muted; g.font = `17px ${BODY}`; g.fillText('Set course from the helm, and each arrival', 22, 110, w - 44); g.fillText('is written here.', 22, 134); return; }
    rows.forEach((e, i) => { const y = 102 + i * 30; g.fillStyle = C.cyan; g.font = `600 15px ${DISPLAY}`; g.fillText(String(e.stardate || ''), 22, y); g.fillStyle = C.text; g.font = `17px ${BODY}`; g.fillText(starTitle(e.star), 140, y, w - 162); });
  },
  // Communications' wall: subspace, at the star she holds at, a channel for each of the last stars in the log (how far
  // each is from her, and listening), over a slow trace of what comes in.
  comms(g, w, h, t) {
    frame(g, w, h, 'Subspace', starTitle(outside.at));
    g.strokeStyle = 'rgba(134, 216, 255, 0.35)'; g.lineWidth = 2; g.beginPath();
    for (let x = 22; x < w - 22; x += 3) { const u = x / 90 + t * 0.35, y = 176 + 26 * Math.sin(u) * Math.sin(u * 0.29 + 1.3) + 7 * Math.sin(u * 2.7 - t * 0.6); if (x === 22) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke();
    const stars = channels(), right = Math.min(w - 22, 760);
    if (!stars.length) { g.fillStyle = C.muted; g.font = `17px ${BODY}`; g.fillText('No stars in the log yet. Each one she reaches is listened for here.', 22, 110, w - 44); return; }
    stars.forEach(([name, ly], i) => {
      const y = 108 + i * 36;
      g.fillStyle = C.text; g.font = `600 19px ${DISPLAY}`; g.fillText(name, 22, y, right * 0.5 - 30);
      g.fillStyle = C.cyan; g.font = `17px ${BODY}`; g.fillText(ly, right * 0.5, y, right * 0.3 - 20);
      g.fillStyle = C.green; g.font = `600 15px ${DISPLAY}`; g.fillText('LISTENING', right * 0.8, y, right * 0.2);
    });
  },
  // A cabin's desk, the captain's too: her name, off duty, and the stardate of the log's last entry.
  cabin(g, w, h, t, s, role) {
    const kept = role ? crewKept.logs(role) : [];
    if (role && kept.length) {
      frame(g, w, h, crewKept.name(role) || ROLES[role]?.title || 'Personal log', 'Personal log', s?.lit);
      g.fillStyle = C.text; g.font = `16px ${BODY}`;
      wrap(g, kept[0].text.replace(/^Personal log,?\s*/i, ''), w - 44).slice(0, 4).forEach((ln, i) => g.fillText(ln, 22, 112 + i * 24));
      return;
    }
    frame(g, w, h, shipTitle(), 'Off duty', s?.lit);
    const last = outside.log[0];
    g.fillStyle = C.muted; g.font = `15px ${BODY}`; g.fillText('Captain’s log, last entry', 22, 122, w - 44);
    g.fillStyle = C.text; g.font = `600 30px ${DISPLAY}`; g.fillText(last ? `Stardate ${last.stardate}` : 'None yet', 22, 162, w - 44);
  },
  // The ship's computer beside each lift: its name, and how to talk to it.
  computer(g, w, h, t, s) {
    frame(g, w, h, 'Computer', 'Ask anything', s?.lit);
    g.strokeStyle = C.cyan; g.lineWidth = 3;
    for (let k = 0; k < 3; k++) { const r = 26 + k * 18 + 6 * Math.sin(t * 1.3 + k); g.globalAlpha = 0.65 - k * 0.18; g.beginPath(); g.arc(w / 2, h / 2 + 28, r, 0, Math.PI * 2); g.stroke(); }
    g.globalAlpha = 1; g.fillStyle = C.muted; g.font = `16px ${BODY}`; g.textAlign = 'center'; g.fillText('Where is…? Take me to…? What star is that?', w / 2, h - 22, w - 40); g.textAlign = 'left';
  },
  // The drafting table in fabrication: ships designed here, the newest first.
  drafting(g, w, h, t, s) {
    frame(g, w, h, 'Drafting table', 'Ships from a description', s?.lit);
    const list = shipsDrawn();
    g.font = `17px ${BODY}`;
    if (!list.length) { g.fillStyle = C.muted; g.fillText('Describe a ship, and walk her decks.', 22, 116, w - 44); return; }
    list.slice(0, 4).forEach((x, i) => { const y = 108 + i * 30; g.fillStyle = C.amber; g.font = `600 17px ${DISPLAY}`; g.fillText(x.name, 22, y, w * 0.45); g.fillStyle = C.text; g.font = `16px ${BODY}`; g.fillText(x.cls || '', w * 0.5, y, w * 0.48); });
  },
  // (the drafting screen lists ships from the drafting table)
  // The mess hall's board: Starfleet's order of the day as the bridge gives it, Carried out in green or where to carry
  // it out, and beside it today's rooms (Today on the bridge's), each ticked once it is done.
  orders(g, w, h, t, s) {
    frame(g, w, h, 'Orders from Starfleet', new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), s?.lit);
    if (!day) return;
    const col = Math.round(w * 0.58), o = day.order;
    g.fillStyle = C.text; g.font = `18px ${BODY}`;
    const lines = wrap(g, o.says, col - 34).slice(0, 4);
    lines.forEach((l, i) => g.fillText(l, 22, 102 + i * 25, col - 34));
    const y = 102 + lines.length * 25 + 14;
    if (day.done) { g.fillStyle = C.green; g.font = `600 19px ${DISPLAY}`; g.fillText('CARRIED OUT', 22, y); }
    else { g.fillStyle = C.cyan; g.font = `17px ${BODY}`; g.fillText(`Carry it out: ${o.kind === 'star' ? 'set course from the helm' : o.go || 'the helm'}`, 22, y, col - 34); }
    g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.moveTo(col - 6, 84); g.lineTo(col - 6, h - 24); g.stroke();
    g.fillStyle = C.muted; g.font = `600 13px ${DISPLAY}`; g.fillText('TODAY', col + 10, 96);
    day.items.slice(0, 7).forEach((x, i) => {
      const yy = 119 + i * 20;
      if (x.done) { g.strokeStyle = C.green; g.lineWidth = 2.5; g.beginPath(); g.moveTo(col + 10, yy - 5); g.lineTo(col + 14, yy - 1); g.lineTo(col + 21, yy - 10); g.stroke(); }
      else { g.strokeStyle = C.muted; g.lineWidth = 1.5; g.beginPath(); g.arc(col + 15, yy - 5, 4.5, 0, 6.3); g.stroke(); }
      g.fillStyle = x.done ? C.muted : C.text; g.font = `15px ${BODY}`; g.fillText(x.name, col + 30, yy, w - col - 52);
    });
  },
  // The captain's desk: the service record as the bridge keeps it, the rank held, days served, orders of the day
  // carried out and the commendations earned.
  record(g, w, h) {
    frame(g, w, h, 'Service record', day ? day.rank : '…');
    if (!day) return;
    [['Days served', day.days], ['Orders carried out', day.orders], ['Commendations', day.medals.length]].forEach(([k, v], i) => {
      const y = 112 + i * 34;
      g.fillStyle = C.muted; g.font = `16px ${BODY}`; g.fillText(k, 22, y);
      g.fillStyle = C.text; g.font = `600 22px ${DISPLAY}`; g.textAlign = 'right'; g.fillText(String(v), w - 22, y); g.textAlign = 'left';
    });
    const named = day.medals.length ? day.medals.join(', ') : 'None yet';
    g.fillStyle = day.medals.length ? C.amber : C.muted; fitFont(g, named, w - 44, 15, 12, px => `${px}px ${BODY}`); g.fillText(named, 22, 222, w - 44);
  },
  // The dedication plaque on the bridge's aft wall, by its door (in Star Trek, the plate naming the ship, her class and
  // her registry): her name in capitals, her registry, Lodestar class and Starfleet, in the screens' colours inside a
  // brass rule. A long name steps down from 46 px to 28 and then breaks onto two lines, so the registry always stays.
  // Unnamed, a Lodestar-class starship. No motto: Engage doesn't quote the shows.
  plaque(g, w, h) {
    const BRASS = '#c9a35a', ship = outside.ship, mid = w / 2;
    g.fillStyle = C.deep; g.fillRect(0, 0, w, h);
    g.strokeStyle = BRASS; g.lineWidth = 4; g.strokeRect(10, 10, w - 20, h - 20); g.lineWidth = 1.5; g.strokeRect(20, 20, w - 40, h - 40);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const spaced = (text, font, color, y, max = w - 72) => { g.font = font; g.fillStyle = color; g.fillText(text, mid, y, max); plaqueSaid.push(text); };
    const rule = y => { g.strokeStyle = BRASS; g.lineWidth = 2; g.beginPath(); g.moveTo(mid - 140, y); g.lineTo(mid + 140, y); g.stroke(); };
    plaqueSaid = [];
    if (!ship) {
      const t = 'A LODESTAR-CLASS STARSHIP', px = fitFont(g, t, w - 72, 32, 20, q => `600 ${q}px ${DISPLAY}`);
      spaced(t, `600 ${px}px ${DISPLAY}`, C.text, 118); rule(144); spaced('STARFLEET', `600 17px ${DISPLAY}`, C.muted, 184);
      g.textAlign = 'left'; return;
    }
    const name = fullName(ship).toUpperCase(), max = w - 72;
    let px = fitFont(g, name, max, 46, 28, q => `600 ${q}px ${DISPLAY}`), lines = [name];
    if (g.measureText(name).width > max) {
      // Two lines, broken at the space nearest the middle, each as large as both fit, up to 34 px.
      const sp = [...name.matchAll(/ /g)].map(m => m.index), cut = sp.sort((a, b) => Math.abs(a - name.length / 2) - Math.abs(b - name.length / 2))[0];
      lines = cut === undefined ? [name] : [name.slice(0, cut), name.slice(cut + 1)];
      px = Math.min(...lines.map(l => fitFont(g, l, max, 34, 20, q => `600 ${q}px ${DISPLAY}`)));
    }
    const reg = ship.registry, top = (lines.length > 1 ? 70 : 88) + (reg ? 0 : 12);
    lines.forEach((l, i) => spaced(l, `600 ${px}px ${DISPLAY}`, C.text, top + i * (px + 4)));
    let y = top + (lines.length - 1) * (px + 4);
    if (reg) { y += 36; spaced(reg, `600 24px ${DISPLAY}`, C.amber, y); }
    rule(y + 20); spaced('LODESTAR CLASS', `600 17px ${DISPLAY}`, C.muted, y + 50); spaced('STARFLEET', `600 15px ${DISPLAY}`, C.muted, y + 76);
    g.textAlign = 'left';
  },
  // The first officer's framed chart of the star she holds at: its name, the star in its own colour with rings round it,
  // and how far it is from Sol.
  chart(g, w, h) {
    g.fillStyle = '#0a1324'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(134, 216, 255, 0.1)'; g.lineWidth = 1; g.beginPath();
    for (let x = 16; x < w; x += 32) { g.moveTo(x, 0); g.lineTo(x, h); }
    for (let y = 16; y < h; y += 32) { g.moveTo(0, y); g.lineTo(w, y); }
    g.stroke();
    // At warp, the star she is bound for.
    const bound = outside.flight, cx = w * 0.3, cy = h * 0.58, at = bound ? bound.to : outside.at, rgb = cat ? [0, 1, 2].map(k => Math.round(255 * Math.min(1, cat.color[at * 3 + k]))) : [255, 181, 74];
    g.strokeStyle = 'rgba(134, 216, 255, 0.35)'; g.lineWidth = 1.5;
    for (const r of [40, 64, 92]) { g.beginPath(); g.ellipse(cx, cy, r, r * 0.42, -0.2, 0, 6.3); g.stroke(); }
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, 26);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, `rgb(${rgb})`); gr.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, 26, 0, 6.3); g.fill();
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = C.muted; g.font = `600 13px ${DISPLAY}`; g.fillText(bound ? 'BOUND FOR' : 'WHERE SHE HOLDS', 22, 36);
    const name = starTitle(at), x = w * 0.6, max = w - x - 18;
    g.fillStyle = C.text; fitFont(g, name, max, 26, 15, px => `600 ${px}px ${DISPLAY}`); g.fillText(name, x, 112, max);
    // A star with no measured distance is filed 1,000 parsecs out: the bridge's words for it, not 3,262 light years.
    const ly = cat && at !== 0 && !cat.unmeasured[at] ? Math.hypot(cat.pos[at * 3], cat.pos[at * 3 + 1], cat.pos[at * 3 + 2]) * LY_PER_PC : null;
    g.fillStyle = C.muted; g.font = `15px ${BODY}`;
    wrap(g, at === 0 ? 'Home' : cat?.unmeasured[at] ? 'Distance not measured' : ly ? `${ly < 10 ? ly.toFixed(1) : Math.round(ly).toLocaleString('en')} light years from Sol` : '', max).slice(0, 2).forEach((l, i) => g.fillText(l, x, 140 + i * 20, max));
  },
  // A fabrication printer's little upright screen: the job, a bar and how far along.
  print(g, w, h) {
    frame(g, w, h, 'Printing', 'Hull bracket');
    g.fillStyle = C.muted; g.font = `15px ${BODY}`; g.fillText('Layer 212 of 330', 22, 128, w - 44);
    g.fillStyle = 'rgba(255, 255, 255, 0.07)'; g.fillRect(22, 146, w - 44, 16);
    g.fillStyle = C.green; g.fillRect(22, 146, (w - 44) * 0.64, 16);
    g.fillStyle = C.text; g.font = `600 40px ${DISPLAY}`; g.fillText('64%', 22, 214);
  },
};
// The medbay's three biobeds, empty: each its number, ready, over a flat line (the doctor's desk keeps the beat).
for (const n of [1, 2, 3]) {
  DRAW[`bed${n}`] = (g, w, h) => {
    frame(g, w, h, `Biobed ${n}`, 'Ready');
    g.strokeStyle = 'rgba(79, 209, 165, 0.6)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(22, 160); g.lineTo(w - 22, 160); g.stroke();
  };
}
// The deck plates, across the spine from each lift's doors: the deck's number and name, and its rooms in two lists, those
// forward of the plate (to its left, as you face it) and those aft, nearest first, each by its number and name, from the
// plan (directory in js/ship-plan.js), so they stay true if the rooms change. In the signs' colours and letters.
PLAN.forEach((dk, d) => {
  DRAW[`plate${d + 1}`] = (g, w, h) => {
    const plate = plateAt(dk), dir = plate && directory(dk, plate);
    g.fillStyle = C.deep; g.fillRect(0, 0, w, h);
    g.fillStyle = C.amber; g.fillRect(0, 0, 10, h);
    g.strokeStyle = C.line; g.lineWidth = 2; g.strokeRect(5, 5, w - 10, h - 10);
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.fillStyle = C.amber; g.font = `600 44px ${DISPLAY}`; g.fillText(`DECK ${d + 1}`, 30, 48);
    const after = 30 + g.measureText(`DECK ${d + 1}`).width + 22;
    g.fillStyle = C.text; g.font = `600 34px ${DISPLAY}`; g.fillText(dk.name.toUpperCase(), after, 48, w - after - 24);
    g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.moveTo(30, 62); g.lineTo(w - 24, 62); g.stroke();
    if (!dir) return;
    // On the spine's starboard wall (every deck's is), you face it looking to starboard, and forward is to your left;
    // on its port wall it would be to your right.
    const fwdLeft = plate.nz < 0, mid = w / 2, cols = [[30, mid - 14, fwdLeft ? 'FORWARD' : 'AFT', dir.left, -1], [mid + 14, w - 24, fwdLeft ? 'AFT' : 'FORWARD', dir.right, 1]];
    // The rooms' names as large as they all fit, up to 30 px: a deck of short names (the cabins') reads from further off,
    // as deck 2's must, seen at a slant from its lift.
    const px = platePx[d] = Math.min(...cols.flatMap(([x0, x1, , rooms]) => rooms.map(r => fitFont(g, r.name, x1 - x0 - 54, 30, 18, q => `${q}px ${BODY}`))));
    for (const [x0, x1, label, rooms, way] of cols) {
      // The column's heading: an arrow at its outer edge, the way its rooms lie, and the word for it.
      g.fillStyle = C.cyan; g.beginPath();
      const ax = way < 0 ? x0 : x1, ay = 82;
      g.moveTo(ax, ay); g.lineTo(ax - way * 14, ay - 9); g.lineTo(ax - way * 14, ay + 9); g.closePath(); g.fill();
      g.font = `600 15px ${DISPLAY}`; g.textAlign = way < 0 ? 'left' : 'right'; g.fillText(label, way < 0 ? x0 + 22 : x1 - 22, ay + 6);
      g.textAlign = 'left';
      rooms.slice(0, 5).forEach((r, i) => {
        const y = 114 + i * 32;
        g.fillStyle = C.amber; g.font = `600 20px ${DISPLAY}`; g.fillText(r.no, x0, y, 48);
        g.fillStyle = C.text; g.font = `${px}px ${BODY}`; g.fillText(r.name, x0 + 54, y, x1 - x0 - 54);
      });
    }
  };
});
// The channels on communications' wall: the last stars in the log other than hers, newest first, each with how far it
// is from her in light years ('…' until the stars are charted).
function channels() {
  const out = [];
  for (const e of outside.log) {
    if (out.length === 4) break;
    if (e.star === outside.at || out.some(c => c.star === e.star)) continue;
    out.push({ star: e.star });
  }
  return out.map(({ star }) => {
    if (!cat) return [starTitle(star), '…'];
    const P = i => [cat.pos[i * 3], cat.pos[i * 3 + 1], cat.pos[i * 3 + 2]], a = P(outside.at), b = P(star);
    const ly = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * LY_PER_PC;
    return [starTitle(star), `${ly < 10 ? ly.toFixed(1) : Math.round(ly).toLocaleString('en')} light years`];
  });
}
// The screens that move (the systems' bars, the spectral trace, the biobed's beat, the subspace trace), redrawn every
// 0.15 s while they are in view on the deck you're on, each at a moment of its own (its canvas's `phase`, from its
// key), so the bridge's systems consoles of different lengths don't move in step.
const MOVING = new Set(['sys', 'sci', 'med', 'comms']);
const phaseOf = key => { let h = 0; for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0; return (h % 1000) / 10; };
// Every screen is drawn at its own shape, in a space 256 tall and 256 × its width ÷ height wide, into a canvas a power
// of two each way (so it keeps its mipmaps and reads cleanly from across a room on any graphics card), and mapped back
// to that shape on the screen. Screens of nearly one shape share a canvas: the shape is rounded to a quarter below 3:1
// and a half from there, never more than 7% off. The big still screens (0.8 m tall or more: the Maru's, the log's,
// the lift's, the tables') are drawn twice as fine. The moving ones are sent to the graphics card each time they move,
// which costs more than by the pixel past half a megabyte, so they keep the 512 × 256 canvas every screen had.
const shapeOf = a => (a < 3 ? Math.max(0.5, Math.round(a * 4) / 4) : Math.round(a * 2) / 2);
function screenCanvas(kind, aspect, fine, key = '') {
  const a = shapeOf(aspect), w = 256 * a, s = fine ? 2 : 1, across = MOVING.has(kind) ? 512 : 2 ** Math.ceil(Math.log2(w * s * 0.75));
  const c = canvas(Math.min(2048, across), 256 * s), tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return { kind, a, w, c, g: c.getContext('2d'), tex, mat: new THREE.MeshBasicMaterial({ map: tex }), meshes: [], phase: MOVING.has(kind) ? phaseOf(key) : 0 };
}
const SCR = new Map(); // `${kind} ${shape} ${scale}` -> its canvas and material, and its meshes on each deck
function screenMat(kind, aspect = 2, tall = 0.43) {
  const fine = tall >= 0.8 && !MOVING.has(kind), key = `${kind} ${shapeOf(aspect)} ${fine ? 2 : 1}`;
  if (!SCR.has(key)) { SCR.set(key, screenCanvas(kind, aspect, fine, key)); redraw(SCR.get(key)); }
  return SCR.get(key).mat;
}
// A screen that can't draw says so in the console and stays as it was, rather than stopping the decks.
const redraw = (s, t = 0) => {
  try { const [base, arg] = s.kind.split(':'); s.g.setTransform(s.c.width / s.w, 0, 0, s.c.height / 256, 0, 0); DRAW[base](s.g, s.w, 256, t + s.phase, s, arg); } catch (e) { console.error(e); }
  s.tex.needsUpdate = true;
};
const redrawKind = (k, t = 0) => { for (const s of SCR.values()) if (s.kind === k || s.kind.startsWith(`${k}:`)) redraw(s, t); };

// Each room off the bridge, as its console shows it: its picture from js/rooms.js, its name and its line.
const HELM = { id: 'bridge', href: './', name: 'Helm', line: 'Set course for a real star, choose a warp factor and engage.', icon: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>' };
function roomById(id) { return id === 'bridge' ? HELM : ROOMS.find(r => r.id === id); }
// Once the stars are charted, at where she is: the transporter beams down to the planet below, and so on (roomLink).
const hrefFor = id => {
  const href = roomById(id)?.href || './';
  return cat ? roomLink(id, href, { star: cat.names[outside.at], home: outside.at === 0, below, filed: filedAt(cat.names[outside.at], below) }) : href;
};
// The screens aboard that open a page of Engage that isn't a room off the bridge, as a console's room is shown: its
// name (`said` in the middle of a sentence), its line, its link and the prompt's words for it, and its picture.
const LINKS = {
  // The mess hall's board opens where to carry out today's order (orderLink, below).
  orders: { name: 'Orders from Starfleet', said: 'Starfleet’s order of the day', line: () => (day ? (day.done ? 'Today’s orders are carried out.' : day.order.says) : 'Starfleet’s order of the day.'), href: () => orderLink().href, go: () => orderLink().go, label: () => orderLink().label,
    icon: '<path d="M6 21V3.5"/><path d="M6 4h11l-2.5 4L17 12H6"/>' },
  // The screens that open the ship's mind here (js/ship-mind.js), not another page: the computer by each lift, a crew
  // member's desk and fabrication's drafting table. `panel` names the dialog; `act` the prompt's button.
  computer: { panel: 'computer', name: 'Ship’s computer', said: 'The ship’s computer', line: 'Ask where anything is, to be taken there, or about the star outside.', act: 'Ask', label: 'Talk to the ship’s computer',
    icon: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="10"/>' },
  crewlog: { panel: 'crewlog', name: st => `${crewKept.name(st?.who) || ROLES[st?.who]?.title || 'Crew'}’s personal log`, said: 'A personal log', line: st => (crewKept.logs(st?.who).length ? 'Read their entries, or play the next.' : 'Play their first entry.'), act: 'Read', label: 'Read the personal log',
    icon: '<path d="M6 3.5h11a1.5 1.5 0 0 1 1.5 1.5v15H7.5A1.5 1.5 0 0 1 6 18.5z"/><circle cx="12.5" cy="10" r="2.5"/>' },
  drafting: { panel: 'drafting', name: 'Drafting table', said: 'The drafting table', line: 'Describe a ship, and walk her decks.', act: 'Draft', label: 'Open the drafting table',
    icon: '<path d="M3 20h18M5 20l7-14 7 14M8.5 13h7"/>' },
  log: { name: 'Captain’s log', said: 'The captain’s log', line: 'Every arrival she has logged, and the chart of where she has been.', href: () => './#log', go: 'Open', label: 'Open the captain’s log',
    icon: '<path d="M6 3.5h11a1.5 1.5 0 0 1 1.5 1.5v15H7.5A1.5 1.5 0 0 1 6 18.5z"/><path d="M6 18.5A1.5 1.5 0 0 1 7.5 17h11M9.5 7.5h6M9.5 10.5h6"/>' },
};
// Where a console, a screen or a card's link by its id opens; a link's words, given or worked out.
const hrefOf = id => (LINKS[id] ? (LINKS[id].panel ? '' : LINKS[id].href()) : hrefFor(id));
const val = (v, a) => (typeof v === 'function' ? v(a) : v);
// Draws a room's 24 × 24 picture (its SVG markup) onto a canvas, element by element, so the canvas stays clean for WebGL.
function drawIcon(g, markup, x, y, size, color) {
  const doc = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${markup}</svg>`, 'image/svg+xml');
  g.save(); g.translate(x, y); g.scale(size / 24, size / 24);
  g.strokeStyle = color; g.lineWidth = 1.7; g.lineCap = 'round'; g.lineJoin = 'round';
  const n = (el, a) => Number(el.getAttribute(a) || 0);
  for (const el of doc.documentElement.children) {
    const dash = el.getAttribute('stroke-dasharray');
    g.setLineDash(dash ? dash.split(/[\s,]+/).map(Number) : []);
    g.beginPath();
    const tag = el.tagName.toLowerCase();
    if (tag === 'path') { g.stroke(new Path2D(el.getAttribute('d'))); continue; }
    if (tag === 'circle') g.arc(n(el, 'cx'), n(el, 'cy'), n(el, 'r'), 0, Math.PI * 2);
    else if (tag === 'ellipse') g.ellipse(n(el, 'cx'), n(el, 'cy'), n(el, 'rx'), n(el, 'ry'), 0, 0, Math.PI * 2);
    else if (tag === 'rect') { const rx = n(el, 'rx'); if (g.roundRect) g.roundRect(n(el, 'x'), n(el, 'y'), n(el, 'width'), n(el, 'height'), rx); else g.rect(n(el, 'x'), n(el, 'y'), n(el, 'width'), n(el, 'height')); }
    g.stroke();
  }
  g.restore();
}
function wrap(g, text, maxW) {
  const words = text.split(' '), lines = [];
  let line = '';
  for (const w of words) { const t = line ? `${line} ${w}` : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  return lines;
}
// The consoles that open rooms, each drawn at its own shape as the screens are: the room's picture, then its name and
// line in a column from 162 to 22 short of the right edge. The one within reach, whose prompt is up, notices you
// (`lit`): its screen a shade brighter, its frame full amber, and its call to tap or press E on an amber bar.
const stationTex = new Map(); // `${id} ${shape} ${scale}` -> its canvas and material
function drawStation(s) {
  const r = roomById(s.id), g = s.g, w = s.w, h = 256, col = w - 184, lit = !!s.lit;
  g.setTransform(s.c.width / w, 0, 0, s.c.height / h, 0, 0);
  g.fillStyle = lit ? '#172a4d' : C.bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = lit ? C.amber : 'rgba(255, 181, 74, 0.6)'; g.lineWidth = lit ? 6 : 3; g.strokeRect(8, 8, w - 16, h - 16);
  g.fillStyle = lit ? 'rgba(255, 181, 74, 0.22)' : 'rgba(255, 181, 74, 0.1)'; g.fillRect(22, 40, 120, 120);
  drawIcon(g, r.icon, 34, 52, 96, C.amber);
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.fillStyle = C.text; g.font = `600 32px ${DISPLAY}`;
  const nameLines = wrap(g, r.name, col);
  nameLines.slice(0, 2).forEach((l, i) => g.fillText(l, 162, 72 + i * 34, col));
  g.fillStyle = lit ? '#b9c4d8' : C.muted; g.font = `17px ${BODY}`;
  wrap(g, r.line, col).slice(0, 3).forEach((l, i) => g.fillText(l, 162, 72 + Math.min(2, nameLines.length) * 34 + 6 + i * 22, col));
  const call = coarse ? (s.id === 'bridge' ? 'TAP TO TAKE THE HELM' : 'TAP TO OPEN') : 'PRESS E';
  g.font = `600 18px ${DISPLAY}`;
  if (lit) { g.fillStyle = C.amber; g.fillRect(14, h - 54, g.measureText(call).width + 16, 34); }
  g.fillStyle = lit ? '#1d1204' : C.amber; g.fillText(call, 22, h - 30);
  s.tex.needsUpdate = true;
}
// The console `st` drawn lit or not (it has one screen, under its own room's id), or a screen that opens something
// (its picture, by what it shows).
function lightStation(st, on) {
  if (st?.kind === 'link') { for (const s of SCR.values()) if (s.kind === st.screen && !!s.lit !== on) { s.lit = on; redraw(s, screenT()); } return; }
  if (st) for (const s of stationTex.values()) if (s.id === st.id && !!s.lit !== on) { s.lit = on; drawStation(s); }
}
function stationMat(id, aspect = 2, tall = 0.43) {
  const fine = tall >= 0.8, key = `${id} ${shapeOf(aspect)} ${fine ? 2 : 1}`;
  if (!stationTex.has(key)) {
    const s = { ...screenCanvas(null, aspect, fine), id };
    stationTex.set(key, s);
    drawStation(s);
  }
  return stationTex.get(key).mat;
}
const signs = [];
function signMat(no, name) {
  const c = canvas(512, 128), g = c.getContext('2d'), tex = new THREE.CanvasTexture(c);
  const draw = () => {
    g.fillStyle = C.deep; g.fillRect(0, 0, 512, 128); g.fillStyle = C.amber; g.fillRect(0, 0, 10, 128);
    // The room's name as large as fits in 350 px, up to 46 (squeezed to fit, a long one read as slanted).
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = C.text; g.font = `600 46px ${DISPLAY}`;
    g.font = `600 ${(46 * Math.min(1, 350 / g.measureText(name).width)).toFixed(1)}px ${DISPLAY}`; g.fillText(name, 34, 66);
    g.textAlign = 'right'; g.fillStyle = C.amber; g.font = `600 32px ${DISPLAY}`; g.fillText(no, 490, 66); g.textAlign = 'left';
    tex.needsUpdate = true;
  };
  draw(); signs.push(draw);
  return new THREE.MeshBasicMaterial({ map: tex });
}
const dot = (() => { const c = canvas(32, 32), g = c.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
const plasma = (() => {
  const c = canvas(64, 256), g = c.getContext('2d');
  for (let y = 0; y < 256; y++) { const v = y / 256, k = Math.max(0, Math.min(1, 0.35 + 0.35 * Math.sin(v * 6.283 * 3) + 0.3 * Math.sin(v * 6.283 * 7 + 1))); g.fillStyle = `rgba(${(90 + 120 * k) | 0},${(160 + 80 * k) | 0},255,${(0.25 + 0.6 * k).toFixed(2)})`; g.fillRect(0, y, 64, 1); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1.5); return t;
})();

// ---------- Engage's day aboard ----------
// What brings her captain back each day, as the bridge works it out and keeps it (js/duty.js): Starfleet's order of the
// day on the mess hall's board, whether it is carried out and today's rooms, and on the captain's desk the service
// record (the rank held, days served, orders carried out and the commendations earned, from the bridge's save). Read
// only: the decks never write the bridge's record. The modules come once the ship is up (nothing on a first look needs
// them), and it is all read again when the bridge or a room saves in another tab, when the tab comes back into view,
// and at midnight.
let day = null, dayMods = null;
function dayNow() {
  if (!dayMods) return;
  const { dayOf, orderOf, carriedOut, todayItems, tidyDuty, RANKS, COMMENDATIONS } = dayMods.duty;
  const rec = dayMods.voyage.readRecords(), today = dayOf(Date.now()), order = orderOf(today), duty = tidyDuty(read(BRIDGE)?.duty);
  const done = duty.orders.includes(today) || carriedOut(order, rec, outside.log, name => cat?.byName.get(name), outside.at).done;
  const friend = (Array.isArray(rec.contact?.friends) ? rec.contact.friends : []).filter(x => x && !x.again && typeof x.people === 'string').pop()?.people || null;
  day = { today, order, done, items: todayItems(rec, today, { friend }), rank: RANKS[duty.rank].name, days: duty.days.length, orders: duty.orders.length, medals: COMMENDATIONS.filter(c => duty.medals[c.id]).map(c => c.name) };
  redrawKind('orders'); redrawKind('record');
  if (curRoom >= 0) updateHere(true);
  if (near?.id === 'orders') showPrompt(near, true);
}
// Where the board opens, and the prompt's words for it: for a star, the helm with a course laid in for it (the bridge's
// ?course= link); for a room's order, that room; for any other (a new star, a voyage's leg, 100 light years), the helm;
// once carried out, the captain's log, where Today on the bridge has the report.
function orderLink() {
  const o = day?.order;
  if (!o) return { href: './', go: 'Take the helm', label: 'Take the helm' };
  if (day.done) return { href: './#log', go: 'Open the log', label: 'Open the captain’s log' };
  if (o.kind === 'star') return { href: `./?course=${encodeURIComponent(o.star)}`, go: 'Set course', label: `Set course for ${o.title}` };
  if (o.href) return { href: o.href, go: 'Open', label: `Open ${o.go}` };
  return { href: './', go: 'Take the helm', label: 'Take the helm' };
}

// ---------- The scene ----------
const view = $('view'), cv = $('ship-view');
// Without WebGL there's no view to draw (ren stays null), but the ship is still built, which needs none: the plans, the
// room's card and its consoles' links all work, and the view says why it's empty (see the end).
let ren = null;
try { ren = new THREE.WebGLRenderer({ canvas: cv, antialias: true }); } catch { /* no WebGL in this browser */ }
ren?.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
const scene = new THREE.Scene();
scene.background = new THREE.Color('#020409');
const cam = new THREE.PerspectiveCamera(72, 1, 0.05, 9000);
cam.rotation.order = 'YXZ';
scene.add(cam);
// The rooms are lit from above and all round, and by a lamp that rides a metre over her head at a quarter strength: a
// lamp at her eye, at half strength, lit whatever wall she faced brightest in its middle, like a torch. The light from
// above was raised to make up for it.
const LAMP = { above: 1, intensity: 0.25 };
scene.add(new THREE.HemisphereLight('#eef3ff', '#4d525a', 0.7), new THREE.AmbientLight('#ffffff', 0.2));
const sunLight = new THREE.DirectionalLight('#fff4e6', 0.25);
scene.add(sunLight);
const lamp = new THREE.PointLight('#fff1dc', LAMP.intensity, 14, 1.6);
scene.add(lamp);

// The core's pulse, held at its brightest with Reduce motion.
const ship = buildShip(THREE, scene, { screen: screenMat, station: stationMat, sign: signMat, dot, plasma, pulse: () => (still.matches ? 1 : corePulse()) });
// Where each screen is (its deck, and its meshes), so only the moving ones in view on the deck you're on are redrawn as
// they move.
{
  const byMat = new Map([...SCR.values()].map(s => [s.mat, s]));
  ship.decks.forEach((dk, d) => dk.grp.traverse(o => { const s = byMat.get(o.material); s?.meshes.push([d, o]); }));
}

// ---------- Outside: the real sky from where she is ----------
const sky = new THREE.Group();
scene.add(sky);
// What's out there, as the card and the title block say it: her star's name, the planet below and the way to the star
// in her own space. Unknown until the stars are charted, except at Sol: Earth below, and the Sun's way from the save.
let outsideSaid = null;
function saidBeforeStars() {
  if (outside.at !== 0) return null;
  const axes = shipAxes(outside.yaw, outside.pitch), home = outside.offset || axes.f.map(v => v / AU_PER_PC);
  return { star: 'Sol', planet: 'Earth', sun: toShip(axes, home.map(v => -v / (Math.hypot(...home) || 1))) };
}
// Stars by the bridge's names (titleFor and inTextFor in js/log.js): the title on a screen or in a list (The Pleiades,
// Epsilon Eridani), and the same in the middle of a sentence (at the Pleiades); the catalogue's name where the bridge
// has none of its own.
const NOTES = new Map(DESTINATIONS.map(d => [d.star, d]));
function starTitle(i) { return cat ? NOTES.get(cat.names[i])?.title || cat.names[i] || 'an unnamed star' : i === 0 ? 'Sol' : '…'; }
function starInText(i) { return (cat && NOTES.get(cat.names[i])?.inText) || starTitle(i); }
function whereSaid() { return outside.at === 0 ? 'Earth orbit' : `Holding at ${starInText(outside.at)}`; }
// A long-haul flight under way, as the decks say it: in a line ("At warp, bound for Vega, arriving in 3 min"), short
// for the badge over the view ("At warp · Vega in 3 min"), and its parts; or null.
function warpSaid() {
  const f = outside.flight;
  if (!f) return null;
  const left = leftSaid(landsAt(f) - Date.now()).replace(' ', ' '); // "3 min" kept on one line on a phone
  return { line: `At warp, bound for ${starInText(f.to)}, arriving in ${left}`, short: `At warp · ${starTitle(f.to)} in ${left}`, to: starTitle(f.to), left };
}
// Dropped out of warp, the moment she arrives with the decks open: the badge says so for a few seconds.
let dropSaid = '', dropTimer = 0;
function bowSaid() {
  if (!cat?.constellationToward) return '…';
  const { f } = shipAxes(outside.yaw, outside.pitch);
  return cat.constellationToward(f) || '…';
}
function shipTitle() { return DESIGNED ? DESIGNED.name : outside.ship ? withRegistry(outside.ship) : 'Your ship'; }
// The voyage under way, as the bridge's destination card says it: its name, the leg she is on (counted from 1), how
// many it has, and the stop it is bound for by the bridge's name for it; or null between voyages.
function voyageSaid() {
  const v = outside.voyage && voyageById(outside.voyage.id);
  if (!v) return null;
  const next = v.stops[outside.voyage.leg];
  return { name: v.name, leg: outside.voyage.leg + 1, of: v.stops.length, bound: DESTINATIONS.find(d => d.star === next)?.title || next }; // drawn on the screens before NOTES is made
}

// Everything the last sky made goes, its planet's texture with it (that sits in the shader's uniforms, not in the
// material's map); the suns' disc picture stays, being shared from one sky to the next, and so does the planet while it
// is still the one below her (dropPlanet lets it go when it isn't).
function clearSky() {
  for (const o of [...sky.children]) {
    if (o === planetMesh) continue;
    sky.remove(o); o.geometry?.dispose();
    const m = o.material;
    if (m?.map && m.map !== discTex) m.map.dispose();
    m?.uniforms?.map?.value?.dispose?.();
    m?.dispose?.();
  }
}
function dropPlanet() {
  if (!planetMesh) return;
  sky.remove(planetMesh); planetMesh.geometry.dispose(); planetMesh.material.uniforms.map.value.dispose(); planetMesh.material.dispose();
  planetMesh = null;
}
// The planet below (its mesh, painted texture and all) and which world it is; the paint jobs started and the skies
// made, for tests; what the sky was made from; the way to her star in ship space, which lights the planet; and the
// catalogue's names for the suns outside.
let planetMesh = null, planetKey = null, paintJob = 0, paints = 0, skies = 0, skyFrom = null, sunNow = [-1, 0, 0], planetAt = null, suns = [], glares = [];
let below = null; // what is below her (belowHer in js/ship-plan.js), once the stars are charted
let sights = null, sightsSaid = []; // the nebulae and clusters the bridge paints (js/sky.js), and those out there now
function buildSky() {
  if (!cat) return;
  skies++;
  skyFrom = { at: outside.at, offset: outside.offset, yaw: outside.yaw, pitch: outside.pitch, warp: !!outside.flight };
  clearSky();
  const axes = shipAxes(outside.yaw, outside.pitch);
  const P = i => [cat.pos[i * 3], cat.pos[i * 3 + 1], cat.pos[i * 3 + 2]];
  const home = outside.offset || (outside.at === 0 ? axes.f.map(v => v / AU_PER_PC) : P(outside.at).map(v => -v / Math.hypot(...P(outside.at)) * 1e-5));
  const camAbs = P(outside.at).map((v, k) => v + home[k]);
  // The stars, as bright as they look from here, drawn as the viewscreen draws them (starLook): a soft core and a faint
  // skirt, each star's light added in full to what's behind it. A star within 0.01 pc of her (about 2,000 AU) is a sun
  // instead, as on the viewscreen: the one she holds at, and any close by it (Toliman at Alpha Centauri). One she holds
  // at from farther off (light years out from the Pleiades) is a star among the others.
  const pos = [], colr = [], size = [], nearby = [], dpr = ren?.getPixelRatio() ?? 1;
  for (let i = 0; i < cat.count; i++) {
    const d = P(i).map((v, k) => v - camAbs[k]), dist = Math.hypot(...d);
    if (!(dist > 0)) continue;
    if (dist < NEAR_PC) { nearby.push({ i, d, dist }); continue; }
    const m = cat.absmag[i] + 5 * Math.log10(dist / 10);
    if (m > 7) continue;
    const s = toShip(axes, d.map(v => v / dist)), look = starLook(m);
    pos.push(s[0] * SKY, s[1] * SKY, s[2] * SKY);
    colr.push(cat.color[i * 3] * look.light, cat.color[i * 3 + 1] * look.light, cat.color[i * 3 + 2] * look.light);
    size.push(look.size * dpr);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('starColor', new THREE.Float32BufferAttribute(colr, 3));
  g.setAttribute('size', new THREE.Float32BufferAttribute(size, 1));
  sky.add(new THREE.Points(g, new THREE.ShaderMaterial({
    vertexShader: 'attribute float size; attribute vec3 starColor; varying vec3 vC; void main(){ vC = starColor; gl_PointSize = size; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float core = exp(-r * r * 6.0) + exp(-r * 3.0) * 0.22; gl_FragColor = vec4(vC * core, 1.0); }',
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  })));
  // The Milky Way, from the bridge's own map of it.
  if (milky) {
    sky.add(new THREE.Mesh(new THREE.SphereGeometry(SKY * 1.2, 48, 24), new THREE.ShaderMaterial({
      uniforms: { tex: { value: milky }, f: { value: new THREE.Vector3(...axes.f) }, u: { value: new THREE.Vector3(...axes.u) }, r: { value: new THREE.Vector3(...axes.r) } },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D tex; uniform vec3 f; uniform vec3 u; uniform vec3 r; varying vec3 vD; void main(){ vec3 s = normalize(vD); vec3 d = f * s.x + u * s.y + r * s.z; vec2 uv = vec2(atan(d.y, d.x) / 6.2831853 + 0.5, 0.5 + asin(clamp(d.z, -1.0, 1.0)) / 3.1415927); float g = texture2D(tex, uv).r; gl_FragColor = vec4(vec3(0.55, 0.62, 0.8) * g * 0.42, 1.0); }',
      side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true,
    })));
  }
  // The nebulae and clusters the bridge flies to, painted as its viewscreen paints them, by its own shader (js/sky.js):
  // each on a square facing her among the stars, as wide as it really looks from where she is, its long way level with
  // her deck. As on the viewscreen, none while she is inside one, and each fades out as it shrinks to a few pixels across
  // (at the viewscreen's usual 60 degrees, as the suns' glare is drawn: VS_FOCAL in js/ship-plan.js). From Earth, the
  // Hyades' haze round Aldebaran, the Pleiades and the Orion Nebula's patch on the sword; the Ring is too small to show.
  sights ||= sightsIn(cat);
  sightsSaid = [];
  for (const s of sights) {
    const seen = sightFrom(s, camAbs);
    if (!seen) continue;
    const tan = s.half.map(h => h / seen.dist), fade = sightFade(tan[0] * VS_FOCAL, 1), alpha = s.o.paint.alpha * fade;
    if (fade <= 0) continue;
    const dir = toShip(axes, seen.d.map(v => v / seen.dist)), D = SKY * 0.95, at = new THREE.Vector3(...dir).multiplyScalar(D);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * D * tan[0], 2 * D * tan[1]), new THREE.ShaderMaterial({
      uniforms: { u_shape: { value: SIGHT_SHAPES.indexOf(s.o.paint.shape) }, u_col: { value: new THREE.Vector3(...s.o.paint.color) }, u_core: { value: new THREE.Vector3(...(s.o.paint.core || s.o.paint.color)) }, u_alpha: { value: alpha }, u_seed: { value: s.seed } },
      vertexShader: 'varying vec2 v_uv; void main(){ v_uv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: SIGHT_FS,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    }));
    m.position.copy(at);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), at, new THREE.Vector3(0, 1, 0))); // facing her, level
    sky.add(m);
    // What is painted, read back from its square (for the tests): how strongly, how wide it looks from her, the way to its
    // middle, and how squarely it faces her (1 square on; one turned away wouldn't be drawn at all).
    const to = m.position.clone().normalize(), faces = new THREE.Vector3(0, 0, 1).applyQuaternion(m.quaternion).dot(to);
    sightsSaid.push({ id: s.o.id, alpha: +m.material.uniforms.u_alpha.value.toFixed(3), across: +(2 * Math.atan(m.geometry.parameters.width / 2 / m.position.length()) / DEG).toFixed(2), dir: to.toArray().map(v => +v.toFixed(4)), facing: +(-faces).toFixed(3) });
  }
  // The suns, the one she holds at first. The way to that star lights the planet below, and the cabins in its own colour
  // (a red dwarf's redder, Vega's bluer) if it is near enough to be a sun; and the card says where it is.
  nearby.sort((a, b) => (b.i === outside.at) - (a.i === outside.at) || a.i - b.i);
  glares = [];
  for (const s of nearby) addSun(s.i, toShip(axes, s.d.map(v => v / s.dist)), s.dist);
  suns = nearby.map(s => cat.names[s.i]);
  const toStar = home.map(v => -v);
  const sunDir = toShip(axes, toStar.map(v => v / (Math.hypot(...toStar) || 1)));
  sunLight.position.set(...sunDir);
  sunLight.color.setRGB(cat.color[outside.at * 3], cat.color[outside.at * 3 + 1], cat.color[outside.at * 3 + 2]);
  sunLight.intensity = nearby.some(s => s.i === outside.at) ? 0.25 : 0;
  sunNow = sunDir;
  // Below her, the planet whose orbit the bridge holds in (Earth at Sol, Proxima b at Proxima Centauri), painted as the
  // viewscreen and the system view paint it: once for each world, and kept (only moved and its light turned) while she
  // holds at the same star, so a turn of her bow doesn't blank it. It sits on her side away from the star, where the
  // bridge's side windows show it at least half lit (planetSpot). At any other star nothing is below her, nor at warp.
  below = outside.flight ? null : belowHer(cat.names[outside.at], { lum: cat.lum[outside.at], temp: cat.temp[outside.at] });
  planetAt = planetSpot(sunDir);
  outsideSaid = { star: starInText(outside.at), planet: below?.name || null, sun: sunDir };
  const key = below ? `${below.art} ${below.name} ${below.seed}` : null;
  if (key !== planetKey) {
    dropPlanet();
    planetKey = key;
    const job = ++paintJob, { art, seed } = below || {};
    if (below && ren) { paints++; paintSoon(art, seed, 512, () => job !== paintJob).then(map => { if (map && job === paintJob) addPlanet(map); }); }
  } else if (planetMesh) { planetMesh.material.uniforms.sun.value.set(...sunDir); planetMesh.position.set(...planetAt).multiplyScalar(PLANET_D); }
  fillHolo();
  updateHere(true);
  block();
  redrawKind('nav'); redrawKind('log'); redrawKind('cabin'); redrawKind('chart'); redrawKind('sci', screenT()); redrawKind('comms', screenT());
  // The console in front of you shows its link afresh, for where she is now.
  if (near) { const st = near; near = null; showPrompt(st); }
}
let milky = null;
// Smoothed, with no mipmaps, as the viewscreen uploads it: where the map's two edges meet (right ascension 12h) the
// angle the band is looked up by jumps, and from mipmaps the smallest would be taken there, a dark line across it.
new THREE.TextureLoader().load('img/milkyway.png', t => { t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; milky = t; buildSky(); });
// A sun's disc, as a picture shared by every sky.
const discTex = (() => {
  const c = canvas(128, 128), g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of DISC) gr.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
// A sun's glare, drawn on a square facing her by the viewscreen's own formula (glareFor), so its faint skirt fades out
// smoothly rather than in the steps of a picture: `k` is how many glows from its middle the square's edge is.
const GLARE = {
  vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform vec3 col; uniform float k; uniform float bright; varying vec2 vU; void main(){ float r = length(vU - 0.5) * 2.0, q = r * k; float g = exp(-q * 2.4) * 0.9 + exp(-q / 3.0) * 0.035; gl_FragColor = vec4(col * g * bright * (1.0 - smoothstep(0.85, 1.0, r)), 1.0); }',
};
// A sun, star `i` seen `dist` parsecs off the way `dir` (her own space): a disc in its colour as wide as it really looks
// from there (sunDisc), and its glare as wide as it is bright from there, by the viewscreen's rule (glareFor): the Sun
// from Earth's orbit outshines its side of the sky, and Toliman, a second sun at Alpha Centauri, has a lesser glare than
// the star she holds at. Every sun is made here, so they all look alike.
function addSun(i, dir, dist) {
  const theta = Math.min(0.2, (cat.radius[i] || 1) * 0.00465 / Math.max(dist * AU_PER_PC, 1e-6)), D = SKY * 0.9;
  const hex = new THREE.Color(cat.color[i * 3], cat.color[i * 3 + 1], cat.color[i * 3 + 2]);
  const look = glareFor(cat.absmag[i] + 5 * Math.log10(dist / 10), theta), w = 2 * D * Math.tan(look.extent);
  const disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex, color: hex, blending: THREE.AdditiveBlending, depthWrite: false }));
  const glare = new THREE.Mesh(new THREE.PlaneGeometry(w, w), new THREE.ShaderMaterial({
    ...GLARE, uniforms: { col: { value: hex }, k: { value: Math.tan(look.extent) / Math.tan(look.glow) }, bright: { value: look.bright } },
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  }));
  const at = new THREE.Vector3(...dir).multiplyScalar(D);
  disc.position.copy(at); glare.position.copy(at);
  glare.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), at.clone().normalize().negate());
  disc.scale.setScalar(sunDisc(theta, D));
  sky.add(glare, disc);
  glares.push({ star: cat.names[i], glow: +(look.glow / DEG).toFixed(2), bright: +look.bright.toFixed(3) });
}
function addPlanet(map) {
  const { w, h, color, cloud } = map, data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const o = j * w + i, t = ((h - 1 - j) * w + i) * 4, k = cloud ? cloud[o] / 255 * 0.85 : 0;
    data[t] = color[o * 3] * (1 - k) + 255 * k; data[t + 1] = color[o * 3 + 1] * (1 - k) + 255 * k; data[t + 2] = color[o * 3 + 2] * (1 - k) + 255 * k; data[t + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.needsUpdate = true; tex.wrapS = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
  const m = new THREE.Mesh(new THREE.SphereGeometry(PLANET_D * Math.sin(PLANET_ACROSS / 2), 96, 64), new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, sun: { value: new THREE.Vector3(...sunNow) } },
    vertexShader: 'varying vec3 vN; varying vec3 vP; varying vec2 vU; void main(){ vU = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform sampler2D map; uniform vec3 sun; varying vec3 vN; varying vec3 vP; varying vec2 vU; void main(){ vec3 n = normalize(vN); vec3 v = normalize(cameraPosition - vP); float l = dot(n, sun); float d = smoothstep(-0.08, 0.5, l); vec3 c = texture2D(map, vU).rgb; float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0); gl_FragColor = vec4(c * (0.03 + 1.04 * d) + vec3(0.55, 0.75, 1.0) * rim * 0.45 * smoothstep(-0.2, 0.4, l), 1.0); }',
  }));
  m.position.set(...planetAt).multiplyScalar(PLANET_D);
  m.rotation.z = 0.35;
  sky.add(m);
  planetMesh = m;
}

// ---------- At warp ----------
// In a long-haul flight dust streaks past her windows as it streaks past the viewscreen (drawWarp in js/sky.js), her bow
// the line of travel: motes in a tube along it, each `s` ahead of her (−40 to 40), `r` out from the line and at angle
// `a` round it, rushing aft at a pace of its own (`w`), drawn from where it is to where it was a moment before. Each is
// drawn on the sky's sphere, by the way to it, so only the windows show them, from anywhere aboard. They come up over
// the flight's first three seconds (or the first second the decks show it) and go over its last two. None with Reduce
// motion: the words still say she is at warp. Made the first time she goes to warp, and kept for the next.
const STREAKS = 800, STREAK_SPEED = 90, STREAK_LEN = 0.05 + STREAK_SPEED * 0.012;
let warpFx = null;
function streaksFor() {
  const on = !!outside.flight && !still.matches && !!ren;
  if (!on) { if (warpFx) warpFx.mesh.visible = false; return; }
  if (!warpFx) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(STREAKS * 6), col = new Float32Array(STREAKS * 6);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    const mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    mesh.frustumCulled = false; mesh.visible = false;
    scene.add(mesh);
    warpFx = { mesh, motes: new Float32Array(STREAKS * 4), since: 0, amount: 0 };
    for (let i = 0; i < STREAKS; i++) respawn(i, 40 - Math.random() * 80);
  }
  if (!warpFx.mesh.visible) { warpFx.since = performance.now(); warpFx.mesh.visible = true; }
}
function respawn(i, s) {
  const a = Math.random() * Math.PI * 2, r = 0.25 + Math.pow(Math.random(), 0.6) * 3.2;
  warpFx.motes.set([s, r, a, 0.4 + Math.random() * 0.6], i * 4);
}
function moveStreaks(dt) {
  const f = outside.flight, x = warpFx, D = SKY * 0.85, now = Date.now();
  if (!f) return;
  x.amount = Math.min(1, (now - f.t0) / 3000, (landsAt(f) - now) / 2000, (performance.now() - x.since) / 1000);
  x.amount = Math.max(0, x.amount);
  const pos = x.mesh.geometry.attributes.position, col = x.mesh.geometry.attributes.color, m = x.motes;
  for (let i = 0; i < STREAKS; i++) {
    const k = i * 4;
    m[k] -= STREAK_SPEED * dt * m[k + 3];
    if (m[k] < -40) respawn(i, 40 - Math.random() * 4);
    const [sx, r, a, w] = m.subarray(k, k + 4), y = r * Math.cos(a), z = r * Math.sin(a), t = sx + STREAK_LEN * w;
    const h = D / Math.hypot(sx, r), e = D / Math.hypot(t, r), fade = Math.min(1, (40 - sx) / 8, (sx + 40) / 8) * w * x.amount;
    pos.array.set([sx * h, y * h, z * h, t * e, y * e, z * e], i * 6);
    col.array.set([0.62 * fade, 0.78 * fade, fade, 0, 0, 0], i * 6);
  }
  pos.needsUpdate = true; col.needsUpdate = true;
}

// ---------- Astrometrics' star chart ----------
// The hologram over astrometrics' table is the chart of where she has been, as the captain's log charts it
// (js/cartography.js): the stars in the log at their real places on the galaxy's plane, out from Sol at its middle on
// the log chart's own scale (each ring ten times as far as the last), their heights above or below the plane on the
// same scale and flattened; her route a thin line through them from Sol, oldest flight first; and where she holds now
// pulsing slowly (held still with Reduce motion). The thousand stars nearest the Sun give it depth in faint blue. With
// an empty log it shows Sol and the neighbourhood. Filled once the stars are charted, and again when the log changes.
const HOLO_R = 1.45, HOLO_FLAT = 0.35;
let holoNear = null, holoKey = null, holoHere = null, holoSaid = null;
function holoAt(edge, x, y, z) {
  const d = Math.hypot(x, y), r = HOLO_R * chartRadius(d, edge), h = Math.sign(z) * HOLO_R * chartRadius(Math.abs(z), edge) * HOLO_FLAT;
  return d ? [x / d * r, h, -y / d * r] : [0, h, 0];
}
function fillHolo() {
  const hg = ship.decks.find(dk => dk.holo)?.holo, key = `${outside.at} ${outside.log.length} ${outside.log[0]?.id ?? outside.log[0]?.stardate}`;
  if (!hg || !cat || key === holoKey) return;
  holoKey = key;
  for (const o of [...hg.children]) { hg.remove(o); o.geometry.dispose(); o.material.dispose(); }
  if (!holoNear) {
    // The thousand stars nearest the Sun with measured distances, worked out once.
    const n = cat.count, d2 = new Float64Array(n), ids = [];
    for (let i = 1; i < n; i++) { if (cat.unmeasured[i]) continue; d2[i] = cat.pos[i * 3] ** 2 + cat.pos[i * 3 + 1] ** 2 + cat.pos[i * 3 + 2] ** 2; ids.push(i); }
    holoNear = ids.sort((a, b) => d2[a] - d2[b]).slice(0, 1000);
  }
  const chart = chartOf(outside.log, cat), edge = chartEdge(chart.reach), at = i => holoAt(edge, ...galacticLy(i));
  const points = (list, size, color, opacity = 1) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(), 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ map: dot, color, size, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    hg.add(m);
    return m;
  };
  points(holoNear.map(at), 0.02, '#86d8ff', 0.55);
  if (chart.legs.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(chart.legs.flatMap(([a, b]) => [...(a ? at(a) : [0, 0, 0]), ...(b ? at(b) : [0, 0, 0])]), 3));
    hg.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#86d8ff', transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })));
  }
  if (chart.stars.length) points(chart.stars.map(st => holoAt(edge, st.x, st.y, st.z)), 0.06, '#ffb54a');
  points([[0, 0, 0]], 0.08, '#ffe3a0'); // Sol
  const here = outside.at === 0 || cat.unmeasured[outside.at] ? null : at(outside.at);
  holoHere = points([here || [0, 0, 0]], HOLO_HERE, '#ffb54a');
  holoHere.visible = !!here || outside.at === 0; // at a star with no measured distance she isn't on the chart (it marked Sol)
  holoSaid = { stars: chart.stars.length, legs: chart.legs.length, nearby: holoNear.length, here: here && here.map(v => +v.toFixed(3)) };
}
// Where she holds now on the chart, pulsing slowly: its size (m), at rest and as it pulses at time t.
const HOLO_HERE = 0.13, holoPulse = t => HOLO_HERE * (0.75 + 0.25 * Math.sin(t * 1.6));
const galacticLy = i => galactic([cat.pos[i * 3], cat.pos[i * 3 + 1], cat.pos[i * 3 + 2]]).map(v => v * LY_PER_PC);

// ---------- Where you are ----------
// A first visit: where the plans land you on the bridge (its arrival in js/ship-plan.js), behind the captain's chair
// facing the bow and a little to starboard, so the chair, the helm and ops are before you with the windows and the
// planet below beyond them, looking a little down. The plans and a first visit are one view.
// Coming back, where you stood, settled clear of anything that stands there now (settle in js/ship-plan.js).
// Seated when she left (the captain's chair, a couch in the lounge: see Seats below), she is seated in it again, where
// along it she sat.
const BRIDGE_AT = ABOARD.get('bridge');
const P = { d: BRIDGE_AT.deck, ...PLAN[BRIDGE_AT.deck].spawn[BRIDGE_AT.room], pitch: -0.1 };
const allCols = ship.decks.map(dk => dk.cols);
let seated = null; // the seat she sits in
{
  const kept = read(KEY), num = v => typeof v === 'number' && Number.isFinite(v);
  const seat = kept && Number.isInteger(kept.d) && ship.decks[kept.d]?.seats.find(s => s.id === kept.seat);
  if (seat) {
    const at = sitAt(seat, num(kept.x) ? kept.x : seat.x, num(kept.z) ? kept.z : seat.z);
    Object.assign(P, { d: kept.d, x: at.x, z: at.z, yaw: num(kept.yaw) ? kept.yaw : at.yaw, pitch: num(kept.pitch) ? Math.max(-1.35, Math.min(1.35, kept.pitch)) : 0 });
    seated = seat;
  } else Object.assign(P, settle(kept, allCols, RAD));
}
// Where you stand is kept now and then (every 2 s while you move, at every jump or ride, on leaving). When the browser
// won't keep it, a line under the view says so, in the bridge's words, until it can again.
let curRoom = -1, moved = false, lastKept = 0, unsaved = '';
const unsavedEl = Object.assign(document.createElement('p'), { className: 'unsaved', id: 'unsaved', hidden: true });
$('walk-note').after(unsavedEl);
const save = () => {
  const why = keep(KEY, { d: P.d, x: +P.x.toFixed(3), z: +P.z.toFixed(3), yaw: +P.yaw.toFixed(4), pitch: +P.pitch.toFixed(4), ...(seated ? { seat: seated.id } : {}) });
  moved = false; lastKept = performance.now();
  if (why === unsaved) return;
  unsaved = why;
  unsavedEl.textContent = unkept(why, 'the decks', 'where you stand');
  unsavedEl.hidden = !why;
};
addEventListener('pagehide', save);

// ---------- The plans and the card beside them ----------
let sheet = 0, drawnW = 0;
const furOf = d => ship.decks[d].cols;
// The rooms' names are written for the sheet's size on screen and the reader's text size (Bridge settings): 11 CSS
// pixels at least at the usual size, 12.5 at Large and 14 at Largest. The sheet is drawn again when either changes.
const MIN_PX = { large: 12.5, largest: 14 };
// A room or a console that has the keyboard keeps it when its sheet is drawn again. On a touch screen, under the sheet,
// the shown deck's rooms are buttons too, by number, two to a row and big enough to tap (css/ship.css shows them there
// only).
function drawPlan(d) {
  const a = sheet === d ? document.activeElement : null, had = a?.closest?.('#plan .rm, #plan .cn');
  const hadL = a?.closest?.('#room-list button')?.dataset.room;
  sheet = d;
  drawnW = $('plan').clientWidth;
  const px = drawnW ? drawnW / VIEW.w : 7.8, minPx = MIN_PX[document.documentElement.dataset.text] || 11;
  const consoles = ship.decks[d].stations.map(({ mesh, ...s }, k) => ({ ...s, k, name: roomById(s.id).name }));
  $('plan').innerHTML = planSVG(PLAN[d], { fur: furOf(d), consoles, uid: `p${d}`, label: `Deck ${d + 1}, ${PLAN[d].name}`, px, minPx, named: id => roomById(id).name });
  if (had) $('plan').querySelector(had.classList.contains('cn') ? `.cn[data-console="${had.dataset.console}"]` : `.rm[data-room="${had.dataset.room}"]`)?.focus({ preventScroll: true });
  $('room-list').setAttribute('aria-label', `Rooms on deck ${d + 1}, ${PLAN[d].name}`);
  $('room-list').innerHTML = PLAN[d].rooms.map(r => `<button type="button" data-deck="${d}" data-room="${r.i}"><b>${r.no}</b> <span>${esc(r.name)}</span></button>`).join('');
  if (hadL != null) $('room-list').querySelector(`[data-room="${hadL}"]`)?.focus({ preventScroll: true });
  for (const b of $('deck-tabs').querySelectorAll('button')) b.setAttribute('aria-pressed', String(+b.dataset.deck === d));
  block();
  markHere();
}
new ResizeObserver(() => { const w = $('plan').clientWidth; if (w && Math.abs(w - drawnW) > 0.5) drawPlan(sheet); }).observe($('plan'));
// Every setting changed (the sound with M among them) sets the text size again: only a new one draws the sheet again.
new MutationObserver(ms => { if (ms.some(m => m.oldValue !== document.documentElement.getAttribute('data-text'))) drawPlan(sheet); })
  .observe(document.documentElement, { attributes: true, attributeFilter: ['data-text'], attributeOldValue: true });
// The plans' title block, and the header's line over The decks: her name where she has one. Unnamed, the Vessel row
// says where to name her, the bridge a link to it (the row written as HTML apart from the others, whose words are
// escaped).
function block() {
  const ship = outside.ship;
  $('ship-eyebrow').textContent = DESIGNED ? `Engage · Drafting table · ${DESIGNED.name}` : `Engage · ${ship ? fullName(ship) : 'Your ship'}`;
  const v = voyageSaid(), rows = [
    ['Class', DESIGNED ? (DESIGNED.cls || 'From the drafting table') : 'Lodestar'],
    ['Sheet', `${sheet + 1} of ${PLAN.length}, ${PLAN[sheet].name}`],
    ['Outside', warpSaid()?.line || whereSaid() + (outsideSaid?.planet && outside.at !== 0 ? `, above ${outsideSaid.planet}` : '')],
    // Between the legs of a voyage, which, and where she is bound ("The neighbours, leg 3 of 7: bound for Barnard's Star").
    ...(v ? [['Voyage', `${v.name}, leg ${v.leg} of ${v.of}: bound for ${v.bound}`]] : []),
  ];
  // Her registry is kept whole on one line: at the largest text on a phone it broke at its hyphen.
  const named = ship && withRegistry(ship), cut = ship?.registry ? named.lastIndexOf(', ') + 2 : -1;
  const vessel = !ship ? 'Unnamed: name her on <a href="./">the bridge</a>, in Bridge settings'
    : cut > 1 ? `${esc(named.slice(0, cut))}<span class="reg">${esc(named.slice(cut))}</span>` : esc(named);
  $('block').innerHTML = `<dt>Vessel</dt><dd>${vessel}</dd>` + rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// The badge at the top of the view: the room you're in, its number under its name where both don't fit, and under them
// in a long-haul flight where she is bound and when she arrives (or for a moment that she has).
function badge() {
  const r = PLAN[P.d].rooms[curRoom];
  if (!r) return;
  const line = warpSaid()?.short || dropSaid;
  $('where-on').innerHTML = `${esc(r.name)}<wbr><span>${r.no}</span>${line ? `<span class="under-way">${esc(line)}</span>` : ''}`;
}
// The room you're in, marked on the plans for the eye and for a screen reader.
function markHere() {
  for (const g of $('plan').querySelectorAll('.rm')) {
    const on = +g.dataset.deck === P.d && +g.dataset.room === curRoom;
    g.classList.toggle('here', on);
    if (on) g.setAttribute('aria-current', 'location'); else g.removeAttribute('aria-current');
  }
  for (const b of $('room-list').children) {
    if (+b.dataset.deck === P.d && +b.dataset.room === curRoom) b.setAttribute('aria-current', 'location'); else b.removeAttribute('aria-current');
  }
  // Another deck's sheet shown: where you are, so a tab isn't taken for a ride there.
  const off = sheet !== P.d && curRoom >= 0;
  $('sheet-off').hidden = !off;
  $('sheet-off').textContent = off ? `You’re on deck ${P.d + 1}: ${PLAN[P.d].rooms[curRoom].name}.` : '';
  placeMe();
}
// The marker for where you stand, on the sheet of the deck you're on.
function placeMe() {
  const me = $('plan').querySelector('.me');
  if (me) { const show = sheet === P.d; me.style.display = show ? '' : 'none'; if (show) me.setAttribute('transform', markerAt(P.x, P.z, P.yaw)); }
}
// The bridge and the lounge say what's out there: the planet below, if there is one, and where her star is. (The bridge
// faces the star on every arrival, and her bow follows the viewscreen, so after a flight the star is off her bow.)
function describe(r) {
  const o = outsideSaid;
  // The captain's quarters say her rank, and days served, as the desk's service record does.
  if (r.who === 'captain' && day) return `${r.desc} Your rank: ${day.rank}, ${day.days.toLocaleString('en-US')} ${day.days === 1 ? 'day' : 'days'} served.`;
  // Astrometrics says what its chart shows, and with an empty log where to start.
  if (r.type === 'astro' && holoSaid) return `${r.desc} ${holoSaid.stars ? 'The chart over the table marks the stars in her log, and her route from Sol.' : 'Nothing is marked on the chart over the table yet: set course from the helm, and each star she reaches is.'}`;
  if (r.type !== 'lounge' && r.type !== 'bridge') return r.desc;
  const w = warpSaid();
  if (w) return `${r.desc} Out there now: ${w.line.replace(/^At/, 'at')}.`;
  if (!o) return r.desc;
  const star = o.star === 'Sol' ? 'the Sun' : o.star;
  return `${r.desc} Out there now: ${o.planet ? `${o.planet} below, ` : ''}${star} ${bearingOf(o.sun)}.`;
}
// The card for the room you're in. Made again only when the room changes (`landed`: by a jump or a ride); a refresh
// (`force`: the sky made again, the bridge saving in another tab) changes its words and its consoles' links in place,
// so a link with the keyboard keeps it.
function updateHere(force = false, landed = false) {
  const dk = PLAN[P.d], ri = dk.cell(Math.floor(P.x), Math.floor(P.z));
  if (ri < 0 || (ri === curRoom && !force)) return;
  const changed = ri !== curRoom, was = curRoom, r = dk.rooms[ri];
  curRoom = ri;
  $('here').hidden = false; // hidden in the page until it has a room to show
  $('here-desc').textContent = describe(r);
  if (changed) {
    unsay();
    $('here-deck').textContent = `Deck ${P.d + 1}, ${dk.name} · ${r.no}`;
    $('here-name').textContent = r.name;
    badge();
    // The tab names where you stand, as the other rooms name what is on screen; a lift says its deck (the spines' names
    // say theirs). ship.html's own title is there for the first moment.
    document.title = `${r.type === 'lift' ? `Lift, deck ${P.d + 1}` : r.name} · The decks · Engage`;
    // Each console's link is named by its room, its line the description (not a 17-word name); after them, the room's
    // screens that open something.
    const ids = [...r.aboard, ...ship.decks[P.d].links.filter(l => l.room === ri).map(l => l.id)];
    $('here-aboard').innerHTML = ids.map(id => { const x = LINKS[id] || roomById(id); return `<li><a href="${esc(hrefOf(id))}" data-room="${id}" aria-labelledby="here-n-${id}" aria-describedby="here-l-${id}"><svg viewBox="0 0 24 24" aria-hidden="true">${x.icon}</svg><b id="here-n-${id}">${esc(x.name)}</b><span id="here-l-${id}">${esc(val(x.line))}</span></a></li>`; }).join('');
    markConsole();
    $('lift-pick').hidden = !ren || r.type !== 'lift';
    sound.set(r.type); // the hum crossfades to this room's voice
    roomChanged(was, landed);
  } else for (const a of $('here-aboard').querySelectorAll('a')) { a.href = hrefOf(a.dataset.room); if (LINKS[a.dataset.room]) a.querySelector('span').textContent = val(LINKS[a.dataset.room].line); }
  hint();
  markHere();
}

// ---------- Saying where you are ----------
// The card changes at every doorway and isn't read out. A screen reader is told one short line, once (say(), as the
// bridge tells what happens): the room you're in, once you've been in it 0.6 s, so a doorway walked back and forth
// says nothing, or at once on landing from a jump or a ride; and a console come into reach, once it has been in front
// of you 0.4 s. Nothing at page load, where the heading is read, nor when the sky is made again.
function say(text) {
  const el = $('say');
  el.textContent = el.textContent === text ? `${text}\u00a0` : text; // the same line twice is still said twice
}
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
let roomTimer = 0, roomSaid = null, consoleTimer = 0, consoleSaid = null;
function roomLine() {
  const r = PLAN[P.d].rooms[curRoom], n = r.aboard.length;
  if (r.type === 'lift' && ren) return `${r.name}, deck ${P.d + 1}. ${coarse ? 'Tap a deck.' : 'Press 1, 2 or 3 for a deck.'}`;
  return `${r.name}, deck ${P.d + 1}.${n ? ` ${WORDS[n] || n} ${n === 1 ? 'console' : 'consoles'}: ${listed(r.aboard.map(id => roomById(id).name))}.` : ''}`;
}
const consoleLine = st => (st.kind === 'link' ? `${LINKS[st.id].said} is in front of you: ${coarse ? 'tap Open' : 'E opens it'}.`
  : st.kind === 'pad' ? `You’re on the transporter’s pads: ${coarse ? 'tap Energise' : 'E energises'}, to beam down ${beamTo() ? `to ${beamTo()}` : 'with the away team'}.`
  : st.kind === 'seat' ? (st === seated ? sittingLine(st) : `${seatWords(st).said} is in front of you: ${coarse ? 'tap Sit' : 'E sits in it'}.`)
  : st.id === 'bridge' ? `The helm is in front of you: ${coarse ? 'tap Take the helm' : 'E takes it'}.`
    : `A console showing ${roomById(st.id).name} is in front of you: ${coarse ? 'tap Open' : 'E opens it'}.`);
function roomChanged(was, landed) {
  clearTimeout(roomTimer); roomTimer = 0;
  consoleSaid = null;
  const key = `${P.d} ${curRoom}`;
  if (landed) sayRoom();
  else if (was < 0) roomSaid = key; // the page opening, or a test placing her: nothing said
  else if (key !== roomSaid) roomTimer = setTimeout(sayRoom, 600);
}
// The room's line, and the console in front of you if it hasn't been said.
function sayRoom() {
  clearTimeout(roomTimer); roomTimer = 0;
  roomSaid = `${P.d} ${curRoom}`;
  const st = nearStation();
  if (st && st.id !== consoleSaid) { consoleSaid = st.id; say(`${roomLine()} ${consoleLine(st)}`); } else say(roomLine());
}
function consoleChanged(st) {
  clearTimeout(consoleTimer);
  if (st && st.id !== consoleSaid) consoleTimer = setTimeout(() => { if (near === st && !roomTimer) { consoleSaid = st.id; say(consoleLine(st)); } }, 400);
}

// ---------- Moving about ----------
const keys = new Set(), pad = { f: 0, s: 0, run: false };
// Shift runs on a PC, and on a phone the pad pushed to its rim (see padMove).
const running = () => keys.has('ShiftLeft') || keys.has('ShiftRight') || pad.run;
let inMove = false, active = false; // active: the view has the keyboard (clicked, or the mouse is locked to it)
const fadeEl = $('fade');
// One move at a time (a jump from the plans, which fades, or a lift ride, which doesn't): while one is under way
// (`inMove`) she doesn't walk, no console is offered (E, Open and a tap on a screen would act on where she was) and the
// view takes no taps; the new spot's console comes up once it ends. A jump asked for during another move takes its
// place. A lift ride never splits a move: one asked for before it lands is refused, and one asked for after (a jump's
// fade clearing, the lift's decks showing at its darkest, or a ride's doors opening) waits for it to end (pendingRide).
// Any other move first forgets it.
let moving = null, pendingRide = null;
// A move begun (`how` says what it is, kept with it): any other under way is called off, the lift's doors it held
// shut let go, and a beam's sparkle over the view put out (a room picked on the plans mid-beam left it there for good).
function begin(how = {}) {
  pendingRide = null;
  if (moving) { clearTimeout(moving.t); if (moving.door) moving.door.shut = false; if (moving.beam) view.classList.remove('beaming'); }
  inMove = true; showPrompt(null); hint();
  return (moving = { landed: false, t: 0, ...how });
}
// The move `m` over, if it is still the one under way: the controls back, and a lift ride asked for meanwhile ridden.
function end(m) {
  if (moving !== m) return;
  moving = null; inMove = false; hint();
  const d = pendingRide;
  pendingRide = null;
  if (d !== null && !$('lift-pick').hidden) ride(d);
}
// A jump: the view fades to dark, `fn` moves her there `ms` in, and it clears. With Reduce motion, or no view to fade,
// it's instant.
function transit(fn, ms = 260) {
  const m = begin();
  if (still.matches || !ren) { fadeEl.style.opacity = '0'; fn(); end(m); return; }
  fadeEl.style.opacity = '1';
  m.t = setTimeout(() => { fn(); m.landed = true; fadeEl.style.opacity = '0'; m.t = setTimeout(() => end(m), 220); }, ms);
}
function setDeck(d) {
  P.d = d; deckNow = d;
  // The deck she's on is drawn whole; of the other two only their shells (js/ship-build.js), all a window shows of them.
  // A ride changes it behind the lift's shut doors, a jump in the dark of its fade.
  ship.decks.forEach((dk, i) => { for (const c of dk.grp.children) c.visible = i === d || dk.shell.includes(c); });
  redrawKind('lift'); redrawKind('map');
  for (const b of $('lift-pick').querySelectorAll('button')) b.setAttribute('aria-current', String(+b.dataset.deck === d));
  if (sheet !== d) drawPlan(d);
  curRoom = -1;
}
// The doors: each opens for her as she comes to it, and stays open while she stands in its doorway (doorFor in
// js/ship-plan.js); with a whoosh only as it starts to open from shut. `came` is when she last came to it, so a step's
// pause doesn't shut it in her face; `hold` keeps the lift's doors open a moment after a ride, and `shut` keeps them
// shut while it rides. A move settles the doors of the deck she lands on at once and silently, so a jump arrives to a
// still room: none opens behind her.
const panels = dr => dr.p.forEach((m, k) => { m.position[dr.ax] = dr.base[k] + (k ? 1 : -1) * dr.open * dr.travel; });
function settleDoors(d) {
  for (const dr of ship.decks[d].doors) {
    dr.tgt = dr.open = doorFor(dr, P.x, P.z).doorway ? 1 : 0;
    dr.came = -Infinity; dr.hold = -Infinity; dr.shut = false;
    panels(dr);
  }
}
function moveDoors(dt, dx, dz) {
  for (const dr of ship.decks[P.d].doors) {
    const w = doorFor(dr, P.x, P.z, dx, dz);
    if (w.coming) dr.came = t;
    const tg = !dr.shut && ((w.near && (w.doorway || t - dr.came < 0.3)) || t < dr.hold) ? 1 : 0;
    if (tg && !dr.tgt && dr.open < 0.05 && ready) sound.door();
    dr.tgt = tg;
    // At its own pace, or faster as she comes, to be fully open by the time she is 0.8 m from it: at a run too.
    let rate = dt * 3.2;
    if (tg && w.coming) rate = Math.max(rate, w.left > w.toward ? (1 - dr.open) * w.toward / w.left : 1);
    dr.open += Math.sign(tg - dr.open) * Math.min(Math.abs(tg - dr.open), rate);
    panels(dr);
  }
}
// A jump from the plans, to a room (its arrival) or a console: a soft shimmer as the view fades.
function jump(d, ri) {
  const s = PLAN[d].spawn[ri];
  sound.shimmer();
  transit(() => { unseat(); setDeck(d); Object.assign(P, { x: s.x, z: s.z, yaw: s.yaw, pitch: 0 }); settleDoors(d); settleEye(); updateHere(false, true); save(); });
}
// A console picked on the plans (the `k`th of deck d's): you stand in front of it, facing it, its prompt up as the fade
// clears (standAt in js/ship-plan.js), looking down at its screen as far as a PC's view shows a desk's whole.
function toConsole(d, k) {
  const { stations, segs, cols } = ship.decks[d], st = stations[k], at = st && standAt(st, stations, PLAN[d], segs, cols, RAD);
  if (!at) { if (st) jump(d, st.room); return; }
  const pitch = Math.max(-0.3, Math.atan2(st.y - EYE, at.out));
  sound.shimmer();
  transit(() => { unseat(); setDeck(d); Object.assign(P, { x: at.x, z: at.z, yaw: at.yaw, pitch }); settleDoors(d); settleEye(); updateHere(false, true); save(); });
}
// ---------- The lift ----------
// A ride, with no fade: the lift's doors shut, the lift's sound plays as it goes, and behind the shut doors the decks
// change (the lift is alike on every deck, but for the lit row on its panel); then its doors open on the deck it comes
// to, with their whoosh, held open a moment. You see only the doors close and open. With Reduce motion it's instant.
// RIDE: how long the doors may take to shut before they're closed outright (if no frames are drawn to slide them), how
// long after they're shut the decks change, and how long after that the controls come back (s).
const RIDE = { shut: 0.7, change: 0.55, back: 0.2 };
const liftDoor = d => ship.decks[d].doors.find(dr => PLAN[d].rooms[dr.room].type === 'lift') || null;
function ride(d) {
  if (inMove) { if (moving?.landed) pendingRide = d === P.d ? null : d; return; }
  if (d === P.d) { answer(d); return; } // the deck you're on: nowhere to go, and the lift says so
  sound.start(); // a ride may be the first thing pressed: the hum comes up with the lift
  if (still.matches || !ren) { sound.lift(d > P.d); transit(() => rideTo(d)); return; }
  const door = liftDoor(P.d), m = begin({ ride: d, door });
  if (door) { door.shut = true; clearOfDoor(door); }
  const t0 = performance.now(), whenShut = () => {
    if (moving !== m) return;
    if (door && door.open > 0.01 && performance.now() - t0 < RIDE.shut * 1000) { m.t = setTimeout(whenShut, 40); return; }
    if (door) { door.open = door.tgt = 0; panels(door); }
    sound.lift(d > P.d); // falling as she goes down a deck
    m.t = setTimeout(() => { rideTo(d); m.landed = true; m.t = setTimeout(() => end(m), RIDE.back * 1000); }, RIDE.change * 1000);
  };
  whenShut();
}
// The lift asked for deck d, the one she's on (it did nothing, and said nothing): a soft blip, its row on the panel and
// its button lit a moment (ANSWER s; held still with Reduce motion, for ANSWER_STILL s), and a screen reader told.
const ANSWER = 0.5, ANSWER_STILL = 0.8;
let answerTimer = 0;
function answer(d) {
  sound.here();
  rowLit = { d, t0: t, k: 1, still: still.matches };
  redrawKind('lift');
  // Its button the same way (css/ship.css), from the start again if it is pressed again.
  const bs = $('lift-pick').querySelectorAll('button'), b = $('lift-pick').querySelector(`button[data-deck="${d}"]`);
  bs.forEach(x => x.classList.remove('answer'));
  clearTimeout(answerTimer);
  if (b) { void b.offsetWidth; b.classList.add('answer'); answerTimer = setTimeout(() => b.classList.remove('answer'), (rowLit.still ? ANSWER_STILL : ANSWER) * 1000); }
  say(`You’re on deck ${d + 1}, ${PLAN[d].name}.`);
}
// The row's light, each frame: fading back, or held and then let go.
function answerOn() {
  const k = (t - rowLit.t0) / (rowLit.still ? ANSWER_STILL : ANSWER);
  if (k >= 1 || rowLit.d !== P.d) { rowLit = null; redrawKind('lift'); return; }
  if (rowLit.still) return;
  const was = rowLit.k;
  rowLit.k = Math.round((1 - k) * 8) / 8; // in steps of an eighth, so the panel isn't drawn afresh every frame
  if (rowLit.k !== was) redrawKind('lift');
}
// She stands on deck d, in its lift where she stood in the last, its doors shut; they open with their whoosh, held open
// a moment.
function rideTo(d) {
  const was = liftDoor(P.d);
  if (was) was.shut = false;
  setDeck(d); settleDoors(d); settleEye();
  const door = liftDoor(d);
  if (door) { door.open = door.tgt = 0; panels(door); door.hold = t + 1.5; }
  updateHere(false, true); save();
}
// Standing where the lift's doors close (in its doorway, within 20 cm of their line, the panels would pass through her
// eye), she is stepped back into the lift clear of them.
function clearOfDoor(dr) {
  const ax = dr.o === 'v' ? 'x' : 'z', line = dr.o === 'v' ? dr.cx : dr.cz, into = -dr.side; // the lift's side of the line
  if ((P[ax] - line) * into < 0.2) P[ax] = line + into * 0.2;
}
// ---------- Seats ----------
// The captain's chair and the observation lounge's couches (js/ship-build.js keeps them). Walk up to one, from behind or
// beside it too, and E or Sit sits her in it: she moves into it over GLIDE s, her eye easing down to a seated height
// (1.2 m in the chair, 1.12 on a couch), facing the way it faces: over the helm and ops through the bow windows, or out
// of the lounge's big window. With Reduce motion she is seated at once. Seated she looks about as ever and turns with
// ← and →; a walking key, the pad or E stands her up 0.9 m behind it. In the captain's chair Take the helm, or H, takes
// the helm, and coming back from the bridge finds her still in it (the seat is kept with where she stands).
const GLIDE = 0.35;
let glide = null; // { from, to, t0 }: moving into a seat or out of it
const SEAT_WORDS = {
  captain: { name: 'Captain’s chair', said: 'The captain’s chair', line: 'Sit, and look out over her bow.' },
  lounge: { name: 'A couch by the window', said: 'A couch by the window', line: 'Sit, and look out of the big window.' },
};
const seatWords = st => SEAT_WORDS[st.id.startsWith('lounge') ? 'lounge' : st.id];
const sittingLine = st => (st.helm ? `You sit in the captain’s chair, looking out over her bow. ${coarse ? 'Tap Take the helm, or Stand.' : 'H takes the helm; E or a step stands you up.'}`
  : `You sit by the window. ${coarse ? 'Tap Stand, or use the pad.' : 'E or a step stands you up.'}`);
// She moves to `to` ({ x, z, yaw, pitch }) over GLIDE s, turning the shorter way; at once with Reduce motion.
function moveTo(to) {
  if (still.matches || !ren) { glide = null; Object.assign(P, to); save(); return; }
  const from = { x: P.x, z: P.z, yaw: P.yaw, pitch: P.pitch };
  to = { ...to, yaw: from.yaw + Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw)) };
  glide = { from, to, t0: t };
}
function glideOn() {
  const k = Math.min(1, (t - glide.t0) / GLIDE), e = k * k * (3 - 2 * k), { from, to } = glide;
  for (const a of ['x', 'z', 'yaw', 'pitch']) P[a] = from[a] + (to[a] - from[a]) * e;
  if (k >= 1) { glide = null; save(); }
}
function sit(st) {
  const at = sitAt(st, P.x, P.z);
  seated = st;
  keys.delete('KeyW'); keys.delete('KeyS'); keys.delete('KeyA'); keys.delete('KeyD'); keys.delete('ArrowUp'); keys.delete('ArrowDown');
  moveTo({ ...at, pitch: st.helm ? -0.04 : 0.06 }); // over the helm, or out of the lounge's window
  showPrompt(st, true);
  say(sittingLine(st));
}
// Up from the seat, 0.9 m behind it, settled clear of the furniture in the same room.
function stand() {
  const st = seated;
  if (!st) return;
  seated = null;
  const b = standFrom(st, glide ? glide.to.x : P.x, glide ? glide.to.z : P.z), at = settle({ d: P.d, x: b.x, z: b.z, yaw: P.yaw, pitch: P.pitch }, allCols, RAD) || b;
  moveTo({ x: at.x, z: at.z, yaw: P.yaw, pitch: P.pitch });
  showPrompt(null);
}
// ---------- The transporter ----------
// Standing on its platform, E or Energise beams her down with the away team: a rising shimmer, the view sparkling and
// washing out over BEAM s (with Reduce motion, a plain fade), then the away team opens on the planet below where it has
// ground (its console's link). Where she stands is kept first, so Back finds her on the pad, the view clear.
const BEAM = 1.2;
const beamTo = () => (hrefFor('away').includes('#world=') ? below?.name : null); // the planet below, where it has ground
function beam() {
  const href = hrefFor('away'), flat = still.matches || !ren, m = begin({ beam: true });
  save();
  sound.beam();
  if (flat) fadeEl.style.opacity = '1'; else view.classList.add('beaming');
  m.t = setTimeout(() => {
    leaving(href); go(href);
    // Still here a while on (the browser didn't leave): the view clears and she can walk on.
    m.t = setTimeout(() => unbeam(m), 4000);
  }, (flat ? 0.3 : BEAM) * 1000);
}
function unbeam(m) { if (moving !== m) return; clearTimeout(m.t); view.classList.remove('beaming'); fadeEl.style.opacity = '0'; end(m); }
// Back from the away team, the page as it was left: the beam over.
addEventListener('pageshow', () => { if (moving?.beam) unbeam(moving); });
// A jump, a ride or a test placing her takes her out of any seat at once.
function unseat() { seated = null; glide = null; }
function takeHelm() { save(); sound.blip(660); go('./'); }
function step(dt) {
  const k = keys;
  if (glide) return 0; // moving into a seat or out of it
  if (k.has('ArrowLeft')) P.yaw += dt * 1.9;
  if (k.has('ArrowRight')) P.yaw -= dt * 1.9;
  if (k.has('PageUp')) P.pitch = Math.min(1.35, P.pitch + dt * 1.2); // up and down as far as the mouse looks
  if (k.has('PageDown')) P.pitch = Math.max(-1.35, P.pitch - dt * 1.2);
  const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + pad.f;
  const s = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + pad.s;
  let mx = -Math.sin(P.yaw) * f + Math.cos(P.yaw) * s, mz = -Math.cos(P.yaw) * f - Math.sin(P.yaw) * s;
  const m = Math.hypot(mx, mz);
  if (m < 0.02) return 0;
  if (seated) { stand(); return 0; } // a step stands her up first
  const v = (running() ? 6.2 : 3.2) * Math.min(1, m), dist = v * dt;
  mx = mx / m * dist; mz = mz / m * dist;
  // In steps of 0.12 m at most, each pushed out of the walls and the furniture: a single push of about a third of a
  // metre can cross a wall, and test/ship.test.mjs keeps the margin for this step.
  const n = Math.ceil(dist / 0.12), dk = PLAN[P.d], { segs, cols } = ship.decks[P.d], x0 = P.x, z0 = P.z;
  for (let i = 0; i < n; i++) {
    const ox = P.x, oz = P.z;
    P.x += mx / n; P.z += mz / n;
    pushOut(P, segs, cols, RAD);
    if (dk.cell(Math.floor(P.x), Math.floor(P.z)) < 0) { P.x = ox; P.z = oz; }
  }
  // What she really covered: pressed against a wall or a desk she goes nowhere, so her eye doesn't bob as if she walked
  // and there's nothing new to keep; sliding along one, she bobs at the pace she goes.
  const got = Math.hypot(P.x - x0, P.z - z0);
  if (got < 1e-4) return 0;
  moved = true;
  return got;
}

// The console in front of you, if any: in the room you're in, its screen within reach, you on its screen's side and
// looking at it, some of it on screen; of two, the one you look at (consoleAt in js/ship-plan.js). The one offered now
// stays offered to the view's very edge.
let near = null;
const roomHere = () => PLAN[P.d].cell(Math.floor(P.x), Math.floor(P.z));
// Seated, it is her seat (to stand up from); on the transporter's platform, its pads, whichever way she faces; else a
// console, or a seat she can sit in (seatAt in js/ship-plan.js).
const PAD_R = 1.85; // on the platform (2 m across its middle): her body wholly on it
const usable = ship.decks.map(dk => [...dk.stations, ...dk.links]); // the consoles, and the screens that open something
const nearStation = () => {
  if (seated) return seated;
  const dk = ship.decks[P.d], room = roomHere();
  return dk.steps.find(s => s.kind === 'pad' && Math.hypot(P.x - s.x, P.z - s.z) <= PAD_R)
    || consoleAt(usable[P.d], room, P.x, P.z, P.yaw, { half: halfWide(), keep: near }) || seatAt(dk.seats, room, P.x, P.z, P.yaw);
};
// E with no console in front says why, for a moment, in the prompt's place (and to a screen reader by the status line):
// to walk up to one, or, in a room with none, that the plans take you to one that does. In a lift its decks are there
// to press instead. Another E says it again, and a console coming into reach, or another room, puts it away.
let saidTimer = 0;
function sayWhy() {
  if (!$('lift-pick').hidden) return;
  const usableHere = PLAN[P.d].rooms[curRoom]?.aboard.length || ship.decks[P.d].links.some(l => l.room === curRoom);
  const why = usableHere ? 'Walk up to a console showing a room, and face it.' : 'Nothing in here opens a room. The deck plans take you to one that does.';
  $('said').textContent = why;
  say(why); // the line on the view isn't in the page's reading until it shows, so it isn't a status line itself
  clearTimeout(saidTimer);
  saidTimer = setTimeout(unsay, 2500);
  hint();
}
function unsay() {
  clearTimeout(saidTimer);
  if (!$('said').textContent) return;
  $('said').textContent = '';
  hint();
}
// What the prompt shows for the thing `st` in front of her: its name and line, the button that acts on it here (`act`:
// Sit or Stand) and the link it opens (`href`, its words `link` and its name for a screen reader `label`), either or both.
function useOf(st) {
  if (st.kind === 'link') {
    const x = LINKS[st.id];
    if (x.panel) return { name: val(x.name, st), line: val(x.line, st), act: x.act, href: null };
    return { name: x.name, line: val(x.line), act: null, href: x.href(), link: val(x.go), label: val(x.label) };
  }
  if (st.kind === 'pad') { const to = beamTo(); return { name: 'Transporter pad', line: to ? `Beam down to ${to}.` : 'Beam down with the away team.', act: 'Energise', href: null }; }
  if (st.kind === 'seat') {
    const w = seatWords(st), on = st === seated;
    const line = !on ? w.line : coarse ? 'The pad stands you up too.' : st.helm ? 'E or a step stands you up; H takes the helm.' : 'E or a step stands you up.';
    return { name: w.name, line, act: on ? 'Stand' : 'Sit', href: on && st.helm ? './' : null, link: 'Take the helm', label: 'Take the helm' };
  }
  const r = roomById(st.id);
  // "Open" names its room for a screen reader, the word you see first ("Open Warp scale"); the helm's says what it says,
  // in its own letters rather than the capitals it is drawn in.
  return { name: r.name, line: r.line, act: null, href: hrefFor(st.id), link: st.id === 'bridge' ? 'Take the helm' : 'Open', label: st.id === 'bridge' ? 'Take the helm' : `Open ${r.name}` };
}
function showPrompt(st, force = false) {
  if (st === near && !force) return;
  lightStation(near, false); lightStation(st, true);
  near = st;
  view.classList.toggle('aimed', !!st); // the dot in the middle of the view, with the mouse locked, goes amber
  consoleChanged(st);
  markConsole();
  if (st) unsay();
  $('prompt').hidden = !st || !$('lift-pick').hidden;
  hint();
  if (!st) return;
  const u = useOf(st), go = $('prompt-go'), act = $('prompt-act');
  $('prompt-name').textContent = u.name;
  $('prompt-line').textContent = u.line;
  act.hidden = !u.act;
  act.textContent = u.act || '';
  act.classList.toggle('secondary', !!(u.act && u.href)); act.classList.toggle('primary', !(u.act && u.href));
  $('prompt').classList.toggle('two', !!(u.act && u.href));
  go.hidden = !u.href;
  if (u.href) { go.href = u.href; go.textContent = u.link; go.setAttribute('aria-label', u.label); }
}
// The console you stand at, marked in the list beside the view.
function markConsole() {
  for (const a of $('here-aboard').querySelectorAll('a')) {
    if (near && a.dataset.room === near.id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
  }
}
function openStation(st) {
  if (!st) return;
  save();
  sound.blip(660);
  leaving(hrefOf(st.id));
  go(hrefOf(st.id));
}
// E, or the prompt's button: a console opens its room, and a seat is sat in or stood up from.
function use(st) {
  if (st?.kind === 'link' && LINKS[st.id]?.panel) { sound.blip(660); mind.open(LINKS[st.id].panel, { role: st.who }); return; }
  if (st?.kind === 'seat') { if (st === seated) stand(); else sit(st); return; }
  if (st?.kind === 'pad') { beam(); return; }
  openStation(st);
}
// A room opened from a console here says Decks in its back link, and leads back here (wayBack in js/room.js): the decks
// leave its page (the path of `href`) in this tab's session storage as they open it. The helm opens the bridge itself,
// which needs no way back. Back on the decks, by that link or the browser's Back, it is cleared.
function leaving(href) {
  const to = new URL(href, location.href).pathname;
  if (to === new URL('./', location.href).pathname || to === new URL('index.html', location.href).pathname) return;
  try { sessionStorage.setItem(FROM_DECKS, JSON.stringify({ to })); } catch { /* the room says Bridge */ }
}
addEventListener('pageshow', () => { try { sessionStorage.removeItem(FROM_DECKS); } catch { /* nothing kept */ } });
// Leaving for a room. Within a second of a finger on the view or the pad, the edge guard's history entry for a slip is
// the current one (see guardEdges below): the room takes its place rather than going on top of it, so Back from the room
// comes straight back here and one more Back leaves the decks, as without the guard. The entry is made a plain one first:
// the guard takes it off a second after the finger lifts, with a Back of its own, and that Back coming while the room
// was still loading called the room off, so an Open tapped just then did nothing.
function go(href) {
  const st = history.state;
  if (!st?.__edgeGuard) { location.href = href; return; }
  const { __edgeGuard: _, ...rest } = st;
  try { history.replaceState(Object.keys(rest).length ? rest : null, ''); } catch { /* no history here */ }
  location.replace(href);
}
// The same for a link followed with a plain click or tap (Open, a console's link in the card, the Bridge link, the
// footer's): the click goes on to the link's own listeners (Open's saves where she stands).
document.addEventListener('click', e => {
  if (!history.state?.__edgeGuard || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest?.('a[href]');
  if (!a || a.target || a.hasAttribute('download') || (a.hash && a.pathname === location.pathname && a.origin === location.origin)) return;
  e.preventDefault();
  go(a.href);
}, true);
// A tap on a phone at (x, y) on the view: on a console's screen in the room you stand in, and in its reach, it opens
// that console's room, as E does (and a screen that opens something, what it opens). The ray goes from where her eye is now, the frame not yet drawn.
const ray = new THREE.Raycaster(), tapAt = new THREE.Vector2();
// In a lift, a tap on its own panel within 2.5 m rides to the deck whose row it is on, as the buttons do (her own deck
// and the LIFT title go nowhere).
function tapped(x, y) {
  if (inMove || cardOpen()) return;
  const r = cv.getBoundingClientRect(), { liftPanel } = ship.decks[P.d];
  tapAt.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2);
  placeCam(); cam.updateMatrixWorld();
  ray.setFromCamera(tapAt, cam);
  if (liftPanel && PLAN[P.d].rooms[roomHere()]?.type === 'lift') {
    const on = ray.intersectObject(liftPanel)[0], row = on && on.distance <= 2.5 ? liftRow(on.uv) : null;
    if (row !== null) ride(row);
    return;
  }
  const us = usable[P.d], hit = ray.intersectObjects(us.map(s => s.mesh))[0], st = hit && us.find(s => s.mesh === hit.object);
  if (st && st.room === roomHere() && atConsole(st, P.x, P.z, P.yaw)) openStation(st);
}
// The deck whose row on the lift's panel is at `uv` on it (the picture's top is v = 1), or null between and around them.
function liftRow(uv) {
  const cx = uv.x * 256, cy = (1 - uv.y) * 256, i = Math.floor((cy - ROW.top) / ROW.step);
  return i >= 0 && i < PLAN.length && cy - ROW.top - i * ROW.step < ROW.h && cx >= ROW.x && cx <= 256 - ROW.x ? i : null;
}

// ---------- Looking ----------
// looked: on a touch screen, a drag has turned the view or a thumb has been on the pad, and the hint has done its job.
// lost: the view's graphics are gone (see webglcontextlost below).
let lockOK = !coarse, everLocked = false, drag = null, looked = false, lost = false;
const locked = () => document.pointerLockElement === cv;
function lock() {
  if (!lockOK) return;
  try { const p = cv.requestPointerLock(); if (p?.catch) p.catch(() => { if (!everLocked) { lockOK = false; hint(); } }); } catch { lockOK = false; }
  hint();
}
function hint() {
  const on = locked();
  if (on) everLocked = true;
  view.classList.toggle('locked', on);
  view.classList.toggle('drag', !lockOK);
  // Out of the way while you look, during a jump, and while a console's prompt or the lift's decks are up (with the
  // mouse free on a PC it comes back with them gone; on a phone it goes for good once you've looked or walked). It shows
  // from the start, the ship being built before anything here runs: the stars outside needn't be charted yet.
  const h = $('look-hint');
  const said = !!$('said').textContent;
  h.hidden = !ren || lost || on || !!drag || inMove || (coarse && looked) || !$('prompt').hidden || !$('lift-pick').hidden || said;
  h.textContent = coarse ? 'Drag to look, and walk with the pad' : lockOK ? 'Click to look around' : 'Drag to look around';
  // On a touch screen the console's prompt and the lift's decks go where the stars' line is: it gives way to them.
  $('loading').classList.toggle('aside', coarse && (!$('prompt').hidden || !$('lift-pick').hidden || said));
}
document.addEventListener('pointerlockchange', () => { active = locked() || active; hint(); });
document.addEventListener('pointerlockerror', () => { if (!everLocked) lockOK = false; hint(); });
// The wheel scrolls the page, except while the mouse is locked to the view and you can't see the page move.
view.addEventListener('wheel', e => { if (locked()) e.preventDefault(); }, { passive: false });
document.addEventListener('mousemove', e => {
  if (!locked() || cardOpen()) return;
  P.yaw -= e.movementX * 0.0022;
  P.pitch = Math.max(-1.35, Math.min(1.35, P.pitch - e.movementY * 0.0022));
});
// On a phone the console's prompt and the lift's decks lie over the view, and a touch on their words or edges passes to
// it (css/ship.css): it looks, and is never taken for a tap on a console's screen that lies behind them.
const overBars = (x, y) => ['prompt', 'lift-pick'].some(id => {
  if ($(id).hidden) return false;
  const r = $(id).getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
});
cv.addEventListener('pointerdown', e => {
  sound.start();
  // A second finger on the view while one is looking (a left thumb landing just off the pad) leaves the look with the
  // first. A primary pointer means no other touch is down, so a look whose finger was never seen to lift gives way.
  if (drag && e.pointerType !== 'mouse' && !e.isPrimary) return;
  active = true;
  if (e.pointerType !== 'touch') view.focus({ preventScroll: true }); // a phone has no keys, and would keep a focus ring
  if (e.pointerType === 'mouse' && lockOK) { lock(); return; }
  // Where and when it began: a touch or a pen that barely moves and lifts within a moment is a tap, not a look.
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, tap: (e.pointerType === 'touch' || e.pointerType === 'pen') && !overBars(e.clientX, e.clientY) };
  try { cv.setPointerCapture(e.pointerId); } catch { /* fine */ }
  hint();
});
cv.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  if (e.clientX !== drag.x || e.clientY !== drag.y) looked = true;
  P.yaw -= (e.clientX - drag.x) * 0.0045;
  P.pitch = Math.max(-1.35, Math.min(1.35, P.pitch - (e.clientY - drag.y) * 0.0045));
  drag.x = e.clientX; drag.y = e.clientY;
});
const endDrag = e => { if (drag && e.pointerId === drag.id) { drag = null; hint(); } };
cv.addEventListener('pointerup', e => {
  const d = drag;
  endDrag(e);
  if (d?.tap && e.pointerId === d.id && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 10 && e.timeStamp - d.t0 < 350) tapped(e.clientX, e.clientY);
});
cv.addEventListener('pointercancel', endDrag);
// The view takes keys of its own (W A S D, E, the deck numbers, the arrows, Page Up and Down), so it is an application:
// a screen reader hands them on rather than keeping them for its own reading keys. Its name is short; how to walk is in
// the note under it, its description. With nothing to draw, there's nothing there to walk with the keys (see the end).
if (ren) { view.tabIndex = 0; view.setAttribute('role', 'application'); view.setAttribute('aria-describedby', 'walk-note'); }
view.setAttribute('aria-label', 'Your ship, in first person');
view.addEventListener('focus', () => { active = true; });
// Anything else taking the keyboard (the Keys card's close button among them) frees the mouse and stops her.
view.addEventListener('blur', () => { if (locked()) document.exitPointerLock(); active = false; keys.clear(); });

// A phone's pad: walk by how far the knob is pushed. Near the middle (under 18% of the way to the rim) is still, so a
// resting thumb doesn't creep; beyond it the walk still ramps from nothing to full speed at the rim. Pushed out to the
// rim she runs, as Shift runs on a PC, and the knob shows it bright: from 96% of the way out, and on until the thumb
// comes back inside 88%, so a thumb held at the rim doesn't flicker between the two.
const padEl = $('pad'), knob = $('knob'), DEAD = 0.18, RIM = [0.96, 0.88];
let padId = null;
const padMove = e => {
  if (e.pointerId !== padId) return;
  const r = padEl.getBoundingClientRect();
  let dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2;
  const m = Math.hypot(dx, dy), R = r.width / 2 - 12;
  if (m > R) { dx *= R / m; dy *= R / m; }
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
  const k = Math.min(m, R) / R, s = k < DEAD ? 0 : (k - DEAD) / (1 - DEAD) / k;
  pad.f = -dy / R * s; pad.s = dx / R * s;
  runPad(k >= RIM[pad.run ? 1 : 0]);
};
const runPad = on => { pad.run = on; padEl.classList.toggle('run', on); };
padEl.addEventListener('pointerdown', e => { sound.start(); looked = true; hint(); padId = e.pointerId; padEl.setPointerCapture(e.pointerId); padMove(e); });
padEl.addEventListener('pointermove', padMove);
const padEnd = e => { if (e.pointerId !== padId) return; padId = null; pad.f = pad.s = 0; runPad(false); knob.style.transform = ''; };
padEl.addEventListener('pointerup', padEnd);
padEl.addEventListener('pointercancel', padEnd);
padEl.hidden = !coarse || !ren;
// On a phone with gesture navigation a swipe from either side of the screen is Back. A Back that comes while a finger is
// on the view or the pad, or within a second of the browser taking the touch from it, is a slip: she stays where she is
// (the house kit's js/edge-guard.js, which holds one history entry for a slip in that time and none otherwise).
if (coarse && ren) guardEdges({ surfaces: [cv, padEl] });
// Leaving for a room with a thumb still on the pad (Open tapped with the other) or a finger still looking: a browser
// that keeps the page for Back would bring it back with that finger held, walking her by herself and holding the guard's
// entry. They are let go as the page is left, as when the browser takes a touch from it.
addEventListener('pagehide', () => {
  if (padId !== null) padEl.dispatchEvent(new PointerEvent('pointercancel', { pointerId: padId }));
  if (drag) cv.dispatchEvent(new PointerEvent('pointercancel', { pointerId: drag.id }));
});
// The view full screen: the round button at its top right puts the whole page full screen, as the bridge does for its
// autopilot, and the view fills it edge to edge (css/ship.css), the pad, a console's prompt and the lift's decks where
// they were on it; the button, Esc or Back puts the page back as it was. (With the mouse locked, the browser's first
// Esc frees it.) The button isn't there where the browser can't go full screen (an iPhone), nor without the view.
const fullBtn = $('full'), fullNow = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
fullBtn.hidden = !ren || !(document.fullscreenEnabled || document.webkitFullscreenEnabled);
function full(on) {
  if (on === fullNow()) return;
  const el = document.documentElement;
  try {
    const p = on ? (el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen())
      : (document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen());
    p?.catch?.(() => {});
  } catch { /* not allowed just now */ }
}
// `then`, once the page is back from full screen (at once if it isn't full screen).
function outOfFull(then) {
  if (!fullNow()) { then(); return; }
  const done = () => { if (fullNow()) return; document.removeEventListener('fullscreenchange', done); document.removeEventListener('webkitfullscreenchange', done); then(); };
  document.addEventListener('fullscreenchange', done); document.addEventListener('webkitfullscreenchange', done);
  full(false);
}
const fullChanged = () => {
  const on = fullNow();
  document.documentElement.classList.toggle('view-full', on);
  fullBtn.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
  fullBtn.title = on ? 'Exit full screen' : 'Full screen';
};
document.addEventListener('fullscreenchange', fullChanged);
document.addEventListener('webkitfullscreenchange', fullChanged);
// Back from a room opened while full screen: the browser may bring the page back as it was left, drawn full screen,
// without saying it no longer is; it is drawn as it is.
addEventListener('pageshow', fullChanged);
fullBtn.addEventListener('click', e => { full(!fullNow()); toView(e); });
// On a phone the plans are below the view: the button at its top right scrolls to them, as P does on a PC (from full
// screen, once the page is back).
$('plans-chip').addEventListener('click', () => outOfFull(() => $('plans-head').scrollIntoView({ block: 'start', behavior: still.matches ? 'auto' : 'smooth' })));
// What sits under the row along the top of the view sits under it however tall it is (a long name at a large text size
// takes two lines beside the button).
new ResizeObserver(() => view.style.setProperty('--row-h', `${$('view-top').offsetHeight}px`)).observe($('view-top'));
// Where the view starts on the page, for a phone on its side, whose view takes the rest of the first screen
// (css/ship.css): the header above it grows with the text size.
new ResizeObserver(() => view.style.setProperty('--view-top', `${Math.round(view.getBoundingClientRect().top + scrollY)}px`)).observe(document.querySelector('.top'));

// Keys: the letters (W A S D, Shift, E, P and the deck numbers, on the number row or the numpad) work whenever nothing
// else on the page has the keyboard, or a room on the deck plans has it (P puts it there), from the first moment. The
// arrows go by the rule the page's own keys go by (below): while the view is on screen, or the mouse is locked to it,
// they walk and turn her from the first moment too; scrolled away from it (to the plans below it, in one column) they
// scroll the page, clicked or not. Walking with W A S D or the arrows hands the view the keyboard, as a click would,
// and from the plans brings it back on screen if they had scrolled it away.
const WALK = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
const LETTERS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyH', 'KeyP', 'Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3']);
const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
// The page's own keys don't scroll the page out from under you while the view has the keyboard and is on screen (Space
// is the first key many press in a first-person view): there Page Up and Page Down look up and down while held, Home
// levels the view, and Space and End do nothing. Scrolled away from it (to the plans below it, in one column), they
// scroll the page as ever, back to it among other places.
const PAGE = new Set(['Space', 'PageUp', 'PageDown', 'Home', 'End']);
const inPlans = a => !!a?.closest?.('#plan .rm, #plan .cn');
const free = () => { const a = document.activeElement; return !a || a === document.body || a === document.documentElement || a === view || inPlans(a); };
// Most of the view on screen (in one column, on a phone or in a narrow window, the page scrolls and the plans are below it).
const onScreen = () => { const r = view.getBoundingClientRect(); return Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) >= 0.8 * Math.min(r.height, innerHeight); };
addEventListener('keydown', e => {
  if (typing(e) || cardOpen() || $('mind')?.open) return;
  const mine = active || locked();
  if (mine && PAGE.has(e.code) && (locked() || onScreen())) {
    e.preventDefault();
    if (e.code === 'PageUp' || e.code === 'PageDown') keys.add(e.code);
    else if (e.code === 'Home') P.pitch = 0;
    return;
  }
  if (ARROWS.has(e.code) && !locked() && !onScreen()) return;
  if (e.repeat && !WALK.has(e.code)) return;
  if (!mine && !((LETTERS.has(e.code) || ARROWS.has(e.code)) && free())) return;
  if (WALK.has(e.code)) {
    e.preventDefault();
    if (!mine && !e.code.startsWith('Shift')) { const fromPlans = inPlans(document.activeElement); view.focus({ preventScroll: true }); if (fromPlans) bringView(); }
    keys.add(e.code); sound.start(); return;
  }
  // E in the dark of a move does nothing: the console in front is the one she is leaving, and a line about walking up
  // to one would speak of that room too.
  if (e.code === 'KeyE') { e.preventDefault(); if (inMove) return; if (near) use(near); else sayWhy(); return; }
  if (e.code === 'KeyH') { if (seated?.helm && !inMove) { e.preventDefault(); takeHelm(); } return; }
  if (e.code === 'KeyP') { e.preventDefault(); toPlans(); return; }
  if (/^(Digit|Numpad)[1-3]$/.test(e.code) && !$('lift-pick').hidden) { e.preventDefault(); ride(+e.code.slice(-1) - 1); }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
// Leaving the tab: the keys are let go (no key comes up in a tab you can't see), where you stand is kept (the last moment
// a phone's browser can count on), and the hum stops until you're back.
document.addEventListener('visibilitychange', () => { if (document.hidden) { keys.clear(); save(); sound.pause(); } else sound.resume(); });
addEventListener('pagehide', () => sound.pause());
addEventListener('pageshow', e => { if (e.persisted && !document.hidden) sound.resume(); });

// Clicks: a room on the plans, a deck tab, the lift's buttons. A click with the mouse hands the keyboard back to the
// view, so the keys walk at once; a button pressed from the keyboard keeps it, and a phone has no keys to hand back.
const toView = e => { if (ren && e.detail > 0 && !coarse) view.focus({ preventScroll: true }); };
// After a jump from the plans, the view comes back on screen if most of it has scrolled away (in one column, on a
// phone or in a narrow window, the plans are below it), with the fade, so you see where you arrive.
const wide = matchMedia('(min-width: 1000px)');
function bringView() {
  if (!ren || onScreen()) return; // nothing to see there, or it's there already
  view.scrollIntoView({ block: wide.matches ? 'nearest' : 'start', behavior: still.matches ? 'auto' : 'smooth' });
}
$('plan').addEventListener('click', e => {
  const c = e.target.closest('.cn'), g = !c && e.target.closest('.rm');
  if (!c && !g) return;
  sound.start();
  if (c) toConsole(+c.dataset.deck, +c.dataset.console); else jump(+g.dataset.deck, +g.dataset.room);
  toView(e); bringView();
});
$('room-list').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { sound.start(); jump(+b.dataset.deck, +b.dataset.room); toView(e); bringView(); } });
// A room or a console on the plans from the keyboard: Enter or Space takes you there, and it keeps the keyboard (as the
// deck tabs and the lift's buttons keep it), so the view isn't scrolled to and you can go on along the plans.
$('plan').addEventListener('keydown', e => {
  const g = e.target.closest('.rm, .cn');
  if (!g || (e.key !== 'Enter' && e.key !== ' ')) return;
  e.preventDefault(); // Space held doesn't scroll the page either
  if (e.repeat) return;
  sound.start();
  if (g.classList.contains('cn')) toConsole(+g.dataset.deck, +g.dataset.console); else jump(+g.dataset.deck, +g.dataset.room);
});
// P: the mouse freed, the page out of full screen, the plans scrolled to, and the keyboard on the room you're in on the
// sheet shown (or its first).
function toPlans() {
  if (locked()) document.exitPointerLock();
  outOfFull(() => {
    $('plan').scrollIntoView({ block: 'nearest', behavior: still.matches ? 'auto' : 'smooth' });
    ($('plan').querySelector('.rm.here') || $('plan').querySelector('.rm'))?.focus({ preventScroll: true });
  });
}
$('deck-tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { drawPlan(+b.dataset.deck); toView(e); } });
$('lift-pick').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { ride(+b.dataset.deck); toView(e); } });
// A plain click or tap: one with a key held, or another button, opens the room in another tab or window, which is
// not on its way back here.
const plain = e => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
// Open and the room's links blip as E does.
$('prompt-go').addEventListener('click', e => { save(); sound.blip(660); if (near && plain(e)) leaving($('prompt-go').href); });
$('here-aboard').addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; save(); sound.blip(660); if (plain(e)) leaving(a.href); });
// Sit, Stand: as E.
$('prompt-act').addEventListener('click', e => { if (!inMove && near) use(near); toView(e); });
// A tap with a second finger (a thumb resting on the pad, the other tapping a deck in the lift, Open or Deck plans) makes
// no click in the browser, its pointer not being the primary one. Such a tap on a button or link over the view, one
// that barely moves and lifts within a moment on what it went down on, is clicked here as a one-finger tap would be; a
// click the browser might send for it as well is dropped.
let second = null, clicked = { el: null, t: -Infinity };
view.addEventListener('pointerdown', e => {
  if ((e.pointerType !== 'touch' && e.pointerType !== 'pen') || e.isPrimary) return;
  const el = e.target.closest?.('button, a');
  second = el ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, el } : null;
});
view.addEventListener('pointerup', e => {
  const s = second;
  if (!s || e.pointerId !== s.id) return;
  second = null;
  if (document.elementFromPoint(e.clientX, e.clientY)?.closest('button, a') !== s.el || Math.hypot(e.clientX - s.x, e.clientY - s.y) >= 12 || e.timeStamp - s.t >= 600) return;
  clicked = { el: s.el, t: performance.now() };
  s.el.click();
});
view.addEventListener('pointercancel', e => { if (second?.id === e.pointerId) second = null; });
addEventListener('click', e => {
  if (e.isTrusted && clicked.el && performance.now() - clicked.t < 400 && e.target.closest?.('button, a') === clicked.el) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);

// The graphics driver can reset under the page (a long freeze, a laptop waking). The browser usually hands the view
// back within a moment, and three.js carries on; if it doesn't, the view says so and offers a restart, as the bridge does.
let lostTimer = 0;
cv.addEventListener('webglcontextlost', () => {
  lost = true; save(); hint();
  clearTimeout(lostTimer);
  lostTimer = setTimeout(() => { $('lost').hidden = false; }, 2500);
});
cv.addEventListener('webglcontextrestored', () => { lost = false; clearTimeout(lostTimer); $('lost').hidden = true; hint(); });
$('lost-reload').addEventListener('click', () => location.reload());

// ---------- Drawing ----------
function resize() {
  const w = view.clientWidth, h = view.clientHeight;
  if (!w || !h) return;
  ren?.setSize(w, h, false);
  cam.aspect = w / h;
  // The field of view follows the screen's shape: about 84 degrees across, as on a PC, wherever that fits between 50 and
  // 90 degrees up and down, so a phone held upright sees more than a slice of the ship (about 61 degrees across) and a
  // phone on its side less than a fisheye (about 99).
  cam.fov = Math.min(90, Math.max(50, 2 * Math.atan(Math.tan(42 * DEG) / cam.aspect) / DEG));
  cam.updateProjectionMatrix();
}
// Half the view's width, in radians.
function halfWide() { return Math.atan(Math.tan(cam.fov * DEG / 2) * cam.aspect); }
new ResizeObserver(resize).observe(view);
resize();

let ready = false, last = performance.now(), t = 0, bob = 0, bobAmp = 0, lastScr = 0, animRuns = 0;
// How far her eye is raised (m): on the transporter's platform by its height, stepping up or down over 0.15 s as she
// steps on or off it (at once with Reduce motion, and on landing from a jump or a ride).
// Seated, it is lowered to the seat's eye height, easing down as she sits (and up as she stands) at the same pace.
let rise = 0;
const floorAt = (d = P.d, x = P.x, z = P.z) => ship.decks[d].steps.find(s => Math.hypot(x - s.x, z - s.z) <= s.r)?.h || 0;
const eyeTo = () => (seated ? seated.eye - EYE : floorAt());
const settleEye = () => { rise = eyeTo(); };
function easeEye(dt) {
  const to = eyeTo();
  rise = still.matches ? to : rise + Math.sign(to - rise) * Math.min(Math.abs(to - rise), dt * 0.22 / 0.15);
}
// The moment the moving screens are drawn at: now, or with Reduce motion a fixed one, so they still show their values.
const screenT = () => (still.matches ? 0 : t);
// Reduce motion turned on or off with the page open: the moving screens are drawn at their moment, and turned on, the
// things that move are set once where they rest (the warp core at its brightest, as from the start, not wherever its
// pulse was). The loop notices the change (stillWas): the media query's change event never came here, the loop reading
// `still.matches` every frame (a query nobody read did hear it).
let stillWas = still.matches;
function stillChanged() {
  stillWas = still.matches;
  streaksFor(); // none with Reduce motion, the words still up
  for (const s of SCR.values()) if (MOVING.has(s.kind)) redraw(s, screenT());
  if (still.matches) for (const a of ship.anims) a(0, t);
}
// Her eye where she stands, bobbing a little as she walks, and the lamp over her head (which doesn't bob, nor tip with
// her look). Both are `rise` higher on a raised floor (the transporter's platform).
function placeCam() {
  cam.position.set(P.x, -P.d * DECK_STEP + EYE + rise + (bobAmp ? Math.sin(bob * 2.2) * 0.025 * bobAmp : 0), P.z);
  cam.rotation.set(P.pitch, P.yaw, 0);
  lamp.position.set(P.x, -P.d * DECK_STEP + EYE + rise + LAMP.above, P.z);
}
// The moving screens at time t, those in view on the deck you're on (all of them on it with `all`).
const inView = new THREE.Frustum(), viewM = new THREE.Matrix4();
function redrawMoving(t, all = false) {
  cam.updateMatrixWorld();
  inView.setFromProjectionMatrix(viewM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  for (const s of SCR.values()) if (MOVING.has(s.kind) && s.meshes.some(([d, o]) => d === P.d && (all || inView.intersectsObject(o)))) redraw(s, t);
}
function loop(now) {
  const dt = Math.min(MAX_DT, (now - last) / 1000);
  last = now; t += dt;
  const x0 = P.x, z0 = P.z;
  if (glide) glideOn();
  const walked = inMove || cardOpen() ? 0 : step(dt); // keys are only held while the page lets them walk (see keydown)
  bob += walked * 2.3;
  // Her eye bobs as she walks, easing in and out over about 0.15 s so a stop settles; with Reduce motion it doesn't.
  bobAmp = still.matches ? 0 : Math.max(0, Math.min(1, bobAmp + (walked ? dt : -dt) / 0.15));
  updateHere();
  easeEye(dt);
  moveDoors(dt, P.x - x0, P.z - z0);
  // With Reduce motion everything aboard holds still: the hologram, the warp core's pulse and plasma, the pond, the
  // corridors' status lights, the pads, the planet below and the moving screens (drawn once, at a moment's values).
  if (still.matches !== stillWas) stillChanged();
  if (!still.matches) { for (const a of ship.anims) a(dt, t); animRuns++; }
  if (planetMesh && !still.matches) planetMesh.rotation.y += dt * 0.004;
  if (holoHere) holoHere.material.size = still.matches ? HOLO_HERE : holoPulse(t);
  if (rowLit) answerOn();
  // The new spot's console comes up as the move ends; one coming within reach chirps (a seat doesn't).
  const st = inMove ? null : nearStation();
  if (st && st !== near && st.kind !== 'seat') sound.chirp();
  showPrompt(st);
  placeCam();
  if (!still.matches && t - lastScr > 0.15) { lastScr = t; redrawMoving(t); }
  sky.position.copy(cam.position);
  // A long-haul flight arriving this frame, and its streaks while it goes.
  if (outside.flight && Date.now() >= landsAt(outside.flight)) follow();
  if (warpFx?.mesh.visible) { moveStreaks(dt); warpFx.mesh.position.copy(cam.position); }
  placeMe();
  if (moved && now - lastKept > 2000) save();
  // Not with the graphics lost: three.js hears of it a moment later, and meanwhile can't make anything new ready to draw.
  if (!document.hidden && !ren.getContext().isContextLost()) ren.render(scene, cam);
  requestAnimationFrame(loop);
}

// ---------- Start ----------
outsideSaid = saidBeforeStars();
setDeck(P.d);
settleDoors(P.d);
settleEye();
drawPlan(P.d);
updateHere(true);
hint();
if (ren) requestAnimationFrame(loop);
else {
  // No WebGL: the view says why it's empty and what still works, in the bridge's words, and the note under it matches.
  view.classList.add('no-view');
  $('loading').textContent = 'This browser can’t draw the decks (they need WebGL). The deck plans still take you to any room, and each room’s consoles are listed beside them.';
  view.setAttribute('aria-label', 'Your ship. This browser can’t draw the decks.');
  $('walk-note').textContent = 'Without the view, pick a room on the deck plans to go there, and a console from its list to open that room.';
}
Promise.all([import('./duty.js'), import('./voyage.js')]).then(([duty, voyage]) => {
  dayMods = { duty, voyage };
  dayNow();
  for (const key of Object.values(voyage.RECORDS)) watch(key, dayNow);
  setInterval(() => { if (day && duty.dayOf(Date.now()) !== day.today) dayNow(); }, 60000); // midnight
}, e => console.error(e));
loadCatalog().then(c => {
  cat = c;
  saved = bridgeState();
  outside = nowOutside();
  warpLine = warpSaid()?.short || '';
  buildSky();
  badge(); // the star she is bound for, by name
  streaksFor();
  dayNow(); // a star's order can be carried out now the stars are charted
  ready = true;
  if (ren) $('loading').hidden = true;
  hint();
}, () => {
  // Only the catalogue failing is reported as that (an error in making the sky shows as itself). Without WebGL the
  // view's own message stays.
  if (!ren) return;
  $('loading').textContent = 'Couldn’t chart the stars outside. The decks still work: reload to try again.';
  $('loading').classList.add('failed');
});
// The bridge flying her in another tab, or a new name in Bridge settings: the sky and the plans follow. The sky is made
// again only when she has moved or turned; a save that does neither (the warp slider, a setting, a log entry, or this
// tab coming back into view) leaves it as it is, and only the words follow.
watch(BRIDGE, () => {
  follow(true);
  redrawKind('map'); redrawKind('plaque');
  dayNow();
});
// Where she is, worked out again: from the bridge's save read afresh (`read`), or by the clock alone in a long-haul
// flight (see tick). Going to warp, arriving and a turn of her bow make the sky again; anything else changes only words.
function follow(read = false) {
  const was = outside;
  if (read) saved = bridgeState();
  outside = nowOutside();
  warpLine = warpSaid()?.short || '';
  navAt = outside.flight ? 1 - outside.flight.left / outside.flight.ms : 0;
  if (!cat) { outsideSaid = saidBeforeStars(); updateHere(true); }
  const f = skyFrom, o = outside;
  if (cat && !(f && f.at === o.at && f.yaw === o.yaw && f.pitch === o.pitch && f.warp === !!o.flight && JSON.stringify(f.offset) === JSON.stringify(o.offset))) buildSky();
  else if (read) { fillHolo(); updateHere(true); block(); redrawKind('nav'); redrawKind('log'); redrawKind('cabin'); redrawKind('comms', screenT()); }
  else { updateHere(true); block(); redrawKind('nav'); }
  badge();
  streaksFor();
  news(was);
}
// A long-haul flight, by the decks' own clock (the bridge needn't be open, or may be out of sight): the minutes left said
// afresh as they change, her mark moved along the Position screen's line, and the moment the flight's time is up, the
// sky at her new star. Every second, and every frame for the moment she arrives.
let warpLine = '', navAt = 0;
function tick() {
  const f = outside.flight;
  if (!f) return;
  if (Date.now() >= landsAt(f) || (warpSaid()?.short || '') !== warpLine) { follow(); return; }
  const k = 1 - (landsAt(f) - Date.now()) / f.ms;
  if (k - navAt >= 0.02) { navAt = k; redrawKind('nav'); }
}
setInterval(tick, 1000);
// Going to warp and dropping out of it, while the decks are open (not as they open, mid-flight or after): said to a
// screen reader, and on arrival in the badge for a few seconds, with the bridge's falling whoosh, softer.
function news(was) {
  if (!was.flight && outside.flight) say(`${warpSaid().line}.`);
  else if (was.flight && !outside.flight && outside.at === was.flight.to && Date.now() >= landsAt(was.flight) - 5000) {
    dropSaid = outside.at === 0 ? 'Dropped out of warp in Earth orbit' : `Dropped out of warp at ${starInText(outside.at)}`;
    say(`${dropSaid}.`);
    if (!document.hidden) sound.drop();
    clearTimeout(dropTimer);
    dropTimer = setTimeout(() => { dropSaid = ''; badge(); }, 8000);
    badge();
  }
}
// The screens' words wait for Engage's own fonts.
if (document.fonts?.load) Promise.all([document.fonts.load(`600 20px ${DISPLAY}`), document.fonts.load(`16px ${BODY}`)]).then(() => { for (const s of SCR.values()) redraw(s, screenT()); stationTex.forEach(drawStation); signs.forEach(f => f()); }).catch(() => {});

// For tests and screenshots.
// ---------- The ship's mind (js/ship-mind.js): the computer, the crew's logs, the drafting table ----------
const roomNo = no => { for (const dk of PLAN) { const r = dk.rooms.find(x => x.no === no); if (r) return [dk.di, r.i]; } return null; };
function mindCtx() {
  const r = PLAN[P.d].rooms[curRoom];
  return {
    ship: DESIGNED ? DESIGNED.name : outside.ship ? withRegistry(outside.ship) : '', designed: DESIGNED ? [DESIGNED.cls, DESIGNED.line].filter(Boolean).join(': ') : null,
    where: whereSaid(), warp: outside.flight ? `bound for ${starTitle(outside.flight.to)}` : null,
    here: r ? `${r.no} ${r.name}, deck ${P.d + 1} (${PLAN[P.d].name})` : `deck ${P.d + 1}`,
    rooms: PLAN.flatMap(dk => dk.rooms.filter(x => x.type !== 'corr').map(x => [x.no, x.name, dk.name, x.desc || '', x.aboard.map(id => roomById(id)?.name || id)])),
    log: outside.log.slice(0, 8).map(e => [e.stardate ? `Stardate ${e.stardate}` : '', starTitle(e.star), '']),
    order: day ? day.order.says : null, crew: crewKept.names(), day: outside.log.length ? `${outside.log.length} arrivals logged` : 'none yet',
  };
}
const mind = setUpMind({
  ctx: mindCtx,
  jumpTo: no => { const at = roomNo(no); if (at) jump(at[0], at[1]); },
  soundOn: () => sound.on,
  shipsChanged: () => redrawKind('drafting'),
  logsChanged: role => { redrawKind(`cabin:${role}`); showPrompt(near, true); },
  pause: () => { keys.clear(); try { document.exitPointerLock?.(); } catch { /* not locked */ } },
  resume: () => { if (!coarse) view.focus({ preventScroll: true }); },
});
$('mind-chip')?.addEventListener('click', () => mind.open('computer'));
// A ship from the drafting table: her name in the header, her decks' names on their buttons, and the way back.
if (DESIGNED) {
  for (const b of document.querySelectorAll('#lift-pick [data-deck], #deck-tabs [data-deck]')) { const dk = PLAN[+b.dataset.deck]; if (dk) { b.querySelector('span').textContent = dk.name; b.setAttribute('aria-label', `Deck ${dk.di + 1}, ${dk.name}`); } }
  const back = $('designed-back');
  if (back) back.hidden = false;
}
window.shipDecks = {
  get state() { return { ...P }; },
  mind, mindCtx, get designed() { return DESIGNED ? DESIGNED.id : null; },
  get room() { return PLAN[P.d].rooms[curRoom] || null; },
  get near() { return near?.id || null; },
  get outside() { return { star: outsideSaid?.star ?? null, planet: outsideSaid?.planet ?? null, at: outside.at }; },
  // A long-haul flight under way: the star she is bound for, the ms still to go, its words in the title block's Outside
  // row and the badge, the Position screen's rows as last drawn, and the streaks out the windows (whether they show, how
  // strongly, 0 to 1); null between flights. `landed`: the note of a flight whose time is up that the bridge hasn't
  // written into its save yet.
  get flight() {
    const f = outside.flight;
    return f && { to: starTitle(f.to), left: landsAt(f) - Date.now(), line: warpSaid().line, badge: $('where-on').querySelector('.under-way')?.textContent ?? null, nav: navSaid && navSaid.map(r => [...r]), streaks: !!warpFx?.mesh.visible, amount: warpFx?.amount ?? 0 };
  },
  get landed() { return outside.landed ? starTitle(outside.landed.to) : null; },
  get badge() { return $('where-on').textContent; }, // the badge over the view, as it reads
  stations: d => ship.decks[d ?? P.d].stations.map(({ mesh, ...s }) => s),
  aboard: id => ABOARD.get(id) || null,
  jump, ride,
  // Where a point aboard (x, height above deck 1, z) is on the screen, from her eye now.
  project(x, y, z) { placeCam(); cam.updateMatrixWorld(); const v = new THREE.Vector3(x, y, z).project(cam), r = cv.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; },
  place(d, x, z, yaw = P.yaw, pitch = 0) { pendingRide = null; unseat(); setDeck(d); Object.assign(P, { x, z, yaw, pitch }); settleDoors(d); settleEye(); updateHere(true); },
  get seated() { return seated?.id || null; }, // the seat she sits in
  get beaming() { return !!moving?.beam; }, // beaming down from the transporter's pads
  links: d => ship.decks[d ?? P.d].links.map(({ mesh, ...l }) => l), // the screens that open something, as consoles are kept
  get day() { return day && { ...day, link: orderLink() }; }, // Engage's day: the order of the day, today's rooms, the record
  get plaque() { return plaqueSaid.slice(); }, // the dedication plaque's lines, as last drawn
  // The small things on a deck's tables and its cabins' things of their own: [room, what].
  props: d => ship.decks[d ?? P.d].props.map(x => [PLAN[d ?? P.d].rooms[x.room].name, x.kind]),
  // Astrometrics' star chart: how many of the log's stars and flights it shows, the stars nearest the Sun round them,
  // where she holds now on it (m from its middle; null at Sol), how big that is drawn and whether it is (not at a star
  // with no measured distance).
  get holo() { return holoSaid && { ...holoSaid, size: holoHere.material.size, marked: holoHere.visible }; },
  seats: d => ship.decks[d ?? P.d].seats.map(s => ({ ...s, box: [...s.box] })), // the seats she can sit in on a deck
  // Each door on a deck: the room it opens into, how far open it is (0 shut, 1 open) and which way it is going.
  doors: d => ship.decks[d ?? P.d].doors.map(dr => ({ room: PLAN[d ?? P.d].rooms[dr.room].name, open: dr.open, target: dr.tgt })),
  walk(seconds, code = 'KeyW', dt = 1 / 60) { keys.add(code); for (let i = 0; i < Math.round(seconds / dt); i++) step(Math.min(dt, MAX_DT)); keys.delete(code); updateHere(); },
  get maxDt() { return MAX_DT; },
  get running() { return running(); }, // Shift held, or the pad pushed to its rim
  get eye() { return cam.position.y + P.d * DECK_STEP; }, // her eye's height above the deck, bob and all
  // The lamp that rides with her: where it is from her eye (m: x and z along the deck, y up) and how strong it is.
  get lamp() { return { x: +(lamp.position.x - cam.position.x).toFixed(3), y: +(lamp.position.y - (-P.d * DECK_STEP + EYE)).toFixed(3), z: +(lamp.position.z - cam.position.z).toFixed(3), intensity: lamp.intensity }; },
  // What she can't walk through: boxes [x0, z0, x1, z1], and round things [x0, z0, x1, z1, r] (the square round one).
  furniture: d => ship.decks[d ?? P.d].cols.map(c => [...c]),
  // Each ceiling light on a deck: its room, what kind (panel, strip, ring or skylight), its rim's width (m), its colour,
  // its rim's colour and the room's ceiling's, and where it is ([x0, z0, x1, z1], or a ring's [x, z, r0, r1]).
  lights: d => ship.decks[d ?? P.d].lights.map(l => ({ ...l, room: PLAN[d ?? P.d].rooms[l.room].name })),
  get fov() { return 2 * halfWide() / DEG; }, // the view's width, in degrees
  get ready() { return ready; },
  get planetShown() { return !!planetMesh; },
  // The planet below as she sees it: the way to it in her own space (x to the bow, y up, z to starboard), how wide it
  // looks (degrees) and how much of its face she sees lit (0 to 1, by the way to her star).
  get planetSeen() {
    if (!planetMesh) return null;
    const p = planetMesh.position.clone(), d = p.length(), u = p.clone().normalize(), s = new THREE.Vector3(...sunNow).normalize();
    return { dir: u.toArray().map(v => +v.toFixed(4)), across: +(2 * Math.asin(planetMesh.geometry.parameters.radius / d) / DEG).toFixed(2), lit: +((1 - u.dot(s)) / 2).toFixed(3) };
  },
  get below() { return below && { name: below.name, art: below.art, seed: below.seed }; }, // the planet below, and how it's painted
  get suns() { return suns.slice(); }, // the catalogue's names for the suns outside, the one she holds at first
  // The nebulae and clusters painted outside: each by the bridge's id for it, how strongly (0 to 1), how wide it looks
  // (degrees), the way to it in her own space (x to the bow, y up, z to starboard) and how squarely its square faces her.
  get sights() { return sightsSaid.map(s => ({ ...s, dir: s.dir.slice() })); },
  get glares() { return glares.map(g => ({ ...g })); }, // each sun's glare: its glow (degrees) and how bright (0 to 1)
  get sunlight() { return { intensity: sunLight.intensity, color: sunLight.color.toArray().map(v => +v.toFixed(3)) }; }, // her star's light in the cabins
  // How the Milky Way's map is drawn (null until it has loaded): from mipmaps or not, and smoothed both ways.
  get milkyWay() { return milky && { mipmaps: milky.generateMipmaps, linear: milky.minFilter === THREE.LinearFilter && milky.magFilter === THREE.LinearFilter }; },
  get skies() { return skies; }, // skies made, and planets painted, since the page opened
  get paints() { return paints; },
  // Every screen aboard: its deck, what it shows, its plane's width and height (m), the shape its picture is drawn at
  // (256 tall), its canvas's size, the moment of its own a moving one is drawn at (s ahead), and where it is.
  screens() {
    const all = new Map([...SCR.values(), ...stationTex.values()].map(s => [s.mat, s])), out = [];
    ship.decks.forEach((dk, d) => dk.grp.traverse(o => { const s = all.get(o.material); if (s) out.push({ deck: d, shows: s.id || s.kind, w: o.geometry.parameters.width, h: o.geometry.parameters.height, picture: [s.w, 256], canvas: [s.c.width, s.c.height], phase: s.phase || 0, x: o.position.x, z: o.position.z, lit: !!s.lit }); }));
    return out;
  },
  // How bright a console's screen is drawn (the mean of its picture's red, green and blue, 0 to 255).
  stationLight(id) {
    const s = [...stationTex.values()].find(x => x.id === id), d = s.g.getImageData(0, 0, s.c.width, s.c.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
    return sum / (d.length / 4) / 3;
  },
  get animRuns() { return animRuns; }, // frames in which the things that move aboard moved
  // The sound: the room voice the hum has now (null with the sound off or not yet started), when the engine room's
  // throb began swelling, by the page's clock (ms), and the state of its audio context (null while none is made).
  get sound() { return { voice: sound.voice, throbAt: sound.throbAt, context: sound.ctx?.state ?? null }; },
  // The lift's row for the deck she's on, answering a press of it: its deck, how pale it is drawn (1 to 0) and whether
  // it is held still (Reduce motion); null while it isn't lit.
  get liftLit() { return rowLit && { deck: rowLit.d, k: rowLit.k, still: rowLit.still }; },
  // The hum as a room of the kind `type` sounds, rendered offline for `secs` s: its samples, from 1 s in.
  async hum(type, secs = 2.5) {
    const c = new OfflineAudioContext(1, Math.round(44100 * secs), 44100), out = c.createGain();
    out.gain.value = 0.5; out.connect(c.destination); // as loud as the page's
    const h = humGraph(c, out, noises(c)), osc = c.createOscillator();
    voiceTo(h, VOICES[voiceOf(type)], 0, 0.001);
    osc.frequency.value = 1 / CORE_PERIOD; osc.connect(h.depth); osc.start(0);
    for (const s of h.parts) s.start(0, s.from);
    return Array.from((await c.startRendering()).getChannelData(0).subarray(44100));
  },
  // The things that move aboard as they are drawn now: the warp core's pulse (0 dimmest, 1 brightest), and the time the
  // pond's shimmer and the corridors' status lights are at (s).
  get motion() { return { ...ship.motion }; },
  status: d => ship.decks[d ?? P.d].status.map(s => ({ ...s })), // each status panel on a deck's spine: x, z, the way it faces
  // The plate across the spine from deck d's lift: its middle (x, z, and y above its deck), its width and height (m), what
  // it lists (directory in js/ship-plan.js), and the size its rooms' names were last written at (px of its 256 tall).
  plate(d = P.d) { const m = ship.decks[d].plate; return m && { x: m.position.x, y: +(m.position.y + d * DECK_STEP).toFixed(3), z: m.position.z, w: m.geometry.parameters.width, h: m.geometry.parameters.height, lists: directory(PLAN[d]), names: platePx[d] }; },
  // What three.js holds on the graphics card: geometries, textures and shader programs.
  get gl() { if (!ren) return null; const m = ren.info.memory; return { geometries: m.geometries, textures: m.textures, programs: ren.info.programs.length }; },
  get calls() { return ren ? ren.info.render.calls : 0; }, // draw calls in the last frame
  // Of each deck, how many of its objects are drawn, and how many make its shell (all of it but for the deck she's on).
  shown: d => { const dk = ship.decks[d]; return { drawn: dk.grp.children.filter(c => c.visible).length, of: dk.grp.children.length, shell: dk.shell.length }; },
};

// Opened first, straight from a link, the decks keep Engage's offline copy too.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
