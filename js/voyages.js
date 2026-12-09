// Voyages: named routes at the top of Set course, flown leg by leg. Each stop is a star with notes in the captain's
// log (js/destinations.js), so every arrival on the way has something to say. The bridge keeps one voyage under way
// as `voyage: { id, leg }` in its save, `leg` being the stop it is bound for next, counted from 0; each arrival at
// that stop carries `voyage: { id, leg, of }` in its log entry, counted from 1. A voyage is flown once an entry has
// its last leg: that is worked out from the log, so clearing the log clears it, and nothing else is stored.
// Pure: the bridge passes in how to find a star and where each one is.

export const VOYAGES = [
  {
    id: 'neighbours', name: 'The neighbours',
    line: 'The Sun’s nearest neighbours, one after another, and home.',
    stops: ['Proxima Centauri', 'Rigil Kentaurus', "Barnard's Star", 'Wolf 359', 'Lalande 21185', 'Sirius', 'Sol'],
  },
  {
    id: 'atlas', name: 'Starfleet’s atlas',
    line: 'Vulcan’s sun, the battle at Wolf 359, Altair VI, the Vega colony, Rigel VII and Farpoint, where Star Trek put them.',
    stops: ['Keid', 'Wolf 359', 'Altair', 'Vega', 'Rigel', 'Deneb'],
  },
  {
    id: 'planets', name: 'The planet hunt',
    line: 'Six stars with planets, nearest first, out to 51 Pegasi, the first star like the Sun found to have one.',
    stops: ['Proxima Centauri', 'Ran', "Teegarden's Star", 'Pollux', 'TRAPPIST-1', 'Helvetios'],
  },
  {
    id: 'winter', name: 'The winter sky taken apart',
    line: 'The six stars of the Winter Hexagon and Betelgeuse in its middle. From Earth one shape; out here, 9 to 860 light years deep.',
    stops: ['Sirius', 'Procyon', 'Pollux', 'Capella', 'Aldebaran', 'Betelgeuse', 'Rigel'],
  },
  {
    id: 'brightest', name: 'The brightest seven',
    line: 'The seven brightest stars in Earth’s night sky, brightest first (Alpha Centauri’s two count as one, as the eye sees them).',
    stops: ['Sirius', 'Canopus', 'Rigil Kentaurus', 'Arcturus', 'Vega', 'Capella', 'Rigel'],
  },
];

export const voyageById = id => VOYAGES.find(v => v.id === id) || null;

// The voyage under way as a save holds it, or null when what is there isn't one.
export function tidyVoyage(x) {
  if (!x || typeof x !== 'object') return null;
  const v = voyageById(x.id);
  return v && Number.isInteger(x.leg) && x.leg >= 0 && x.leg < v.stops.length ? { id: v.id, leg: x.leg } : null;
}

// Setting out on a voyage from star `at`: bound for its first stop, or for its second when the ship is at the first
// already (that leg counts as flown).
export function setOut(v, at, find) {
  return { id: v.id, leg: find(v.stops[0]) === at && v.stops.length > 1 ? 1 : 0 };
}

// The star a voyage under way is bound for next (its index in the catalogue), or null.
export function nextStop(voyage, find) {
  const v = voyage && voyageById(voyage.id);
  if (!v) return null;
  const i = find(v.stops[voyage.leg]);
  return i === undefined ? null : i;
}

// The ship has arrived at star `star`. When that is the stop the voyage was bound for, the entry's tag, the voyage
// as it now stands (null once its last leg is flown) and whether that was the last; otherwise null: a detour
// doesn't count against the voyage, and the next leg is still there to fly.
export function arrivedAt(voyage, star, find) {
  const v = voyage && voyageById(voyage.id);
  if (!v || find(v.stops[voyage.leg]) !== star) return null;
  const of = v.stops.length, leg = voyage.leg + 1;
  return { tag: { id: v.id, leg, of }, voyage: leg < of ? { id: v.id, leg } : null, done: leg === of };
}

// The voyages the log shows flown to their last leg.
export function flown(log) {
  const out = new Set();
  for (const e of log) {
    const t = e?.voyage;
    if (t && voyageById(t.id) && t.leg === t.of) out.add(t.id);
  }
  return out;
}

// How far the stops still to fly add up to, in parsecs, from position `from`: the stops from `leg` on, in order.
export function routeLength(v, leg, from, find, pos) {
  let at = from, d = 0;
  for (const name of v.stops.slice(leg)) {
    const i = find(name);
    if (i === undefined) continue;
    const p = pos(i);
    d += Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]);
    at = p;
  }
  return d;
}

// What an arrival on a voyage says in its log entry: "Leg 2 of 7 of The neighbours. Next, Barnard's Star." The
// last leg says the voyage is flown. `next` is the next stop's name as the log writes it.
export function legLine(tag, next) {
  const v = voyageById(tag.id);
  if (!v) return '';
  return tag.leg === tag.of ? `Leg ${tag.of} of ${tag.of}: ${v.name} is flown.` : `Leg ${tag.leg} of ${tag.of} of ${v.name}. Next, ${next}.`;
}

// Autopilot: where the ship goes next on its own. A voyage under way flies its next leg. Otherwise, the nearest star
// of the first tier (the destinations with notes) not yet in the log, then of the next tier (the brightest named
// stars), and once every one has been visited, the one visited longest ago. Never the star the ship is at.
// `tiers` are lists of star indices, `distance(i)` how far star i is from the ship, `log` newest first. Autopilot
// writes only its first visit to each star in the log, so its later rounds aren't in it: `since` is the stars it has
// flown to this time without writing them, oldest first, and they count as visited later than anything in the log.
// Without them it would go back and forth between the two stars the log has longest ago.
export function autopilotNext({ at, log, tiers, distance, voyageNext = null, since = [] }) {
  if (voyageNext != null && voyageNext !== at) return voyageNext;
  const visited = new Set(log.map(e => e.star));
  for (const tier of tiers) {
    let best = null, bestD = Infinity;
    for (const i of tier) {
      if (i === at || visited.has(i)) continue;
      const d = distance(i);
      if (d < bestD) { best = i; bestD = d; }
    }
    if (best != null) return best;
  }
  // Everything visited: the star whose last visit is furthest back in the log.
  const last = new Map();
  // How far back each star's latest visit is: 0 the newest in the log, and below that, newer still, autopilot's own.
  for (let k = since.length - 1; k >= 0; k--) if (!last.has(since[k])) last.set(since[k], -(k + 1));
  log.forEach((e, k) => { if (!last.has(e.star)) last.set(e.star, k); });
  let best = null, oldest = -Infinity;
  for (const i of tiers.flat()) {
    if (i === at) continue;
    const k = last.get(i) ?? Infinity;
    if (k > oldest) { best = i; oldest = k; }
  }
  return best;
}

// ---------- Long-haul flights ----------
// With Long-haul flights on (Bridge settings), a flight takes a few real minutes rather than a few seconds, so she can
// be walked on the decks while she travels: a minute and a half, and a minute more for each tenfold of the distance in
// light years (about 2 minutes to the nearest stars, 3 to Vega, 4 to Betelgeuse and 5 to the farthest the catalogue
// has), never more than 6. Seconds, for a trip of `ly` light years.
export const HAUL = { base: 90, per: 60, most: 360 };
export const haulSeconds = ly => Math.min(HAUL.most, HAUL.base + HAUL.per * Math.log10(1 + Math.max(0, Number.isFinite(ly) ? ly : 0)));

// The bridge keeps a note of a long-haul flight under way in its save, as `flight`, so any room can tell where she is
// at any moment, with the bridge open or not: the star she left (`from`, where the save still has her until the bridge
// writes the arrival) and the one she is bound for (`to`), both by catalogue index; when she engaged (`t0`, ms since
// 1970) and how long the flight takes (`ms`); her warp factor; the way her bow faces in flight (`bow`, the viewscreen's
// yaw and pitch, toward the star); and where she will hold once there (`offset`, parsecs from the star) and how she
// will face (`yaw`, `pitch`), as the save keeps them. The note as a save holds it, or null when what is there isn't
// one, or is one from a star other than `at`, the one the save has her at (`count`: the catalogue's size). A flight
// longer than the longest there is, or engaged further ahead of the clock at `now` than that (a clock put back by
// more than a flight, or a note from nowhere), is no note: she can't be held at warp for longer than a flight takes.
export function tidyFlight(f, at, count = Infinity, now = Date.now()) {
  const num = x => typeof x === 'number' && Number.isFinite(x);
  const star = i => Number.isInteger(i) && i >= 0 && i < count;
  if (!f || typeof f !== 'object' || Array.isArray(f)) return null;
  if (!star(f.from) || !star(f.to) || f.from !== at || f.to === f.from) return null;
  if (!num(f.t0) || !num(f.ms) || f.ms <= 0 || f.ms > HAUL.most * 1000 || f.t0 > now + HAUL.most * 1000) return null;
  if (!num(f.warp) || !num(f.yaw) || !num(f.pitch)) return null;
  const three = a => Array.isArray(a) && a.length === 3 && a.every(num);
  if (!three(f.offset) || !(Array.isArray(f.bow) && f.bow.length === 2 && f.bow.every(num))) return null;
  return { from: f.from, to: f.to, t0: f.t0, ms: f.ms, warp: f.warp, bow: [...f.bow], offset: [...f.offset], yaw: f.yaw, pitch: f.pitch };
}
// Two notes of the same flight (one read again from the save, say).
export const sameFlight = (a, b) => !!(a && b && a.t0 === b.t0 && a.to === b.to && a.from === b.from);
// When a flight arrives, ms since 1970: its log entry is dated then, whenever the bridge comes to write it.
export const landsAt = f => f.t0 + f.ms;
// The note of a long-haul flight in a bridge's save (`save`, engage.v1 as kept) whose time is up at `now` though the
// bridge hasn't been opened since to write the arrival: she is at its `to`, not at the save's `at`. Null otherwise.
// The rooms that read where she is from the save (first contact, tonight's sky, the system view) go by it.
export function landedNote(save, now = Date.now()) {
  const f = save && typeof save === 'object' ? tidyFlight(save.flight, save.at, Infinity, now) : null;
  return f && now >= landsAt(f) ? f : null;
}
// How long a flight has still to go at `now`, as the bridge's readout and the decks say it: "3 min", rounded up, so the
// last minute says 1 min.
export const leftSaid = ms => `${Math.max(1, Math.ceil(ms / 60000))} min`;
