// The decks: your ship's three decks as a plan, and everything worked out from it. The 3D ship you walk (js/ship-build.js)
// and the deck plans you jump from (planSVG below) are both made from DECKS, so they always agree. Pure: no page, no
// WebGL; checked by test/ship.test.mjs.
//
// The plan is laid on a grid of 1 m squares, x running from stern to bow and z from port to starboard. Each room is a
// rectangle of squares; each door is 2 m wide, on the line between two rooms: 'v' on the line x = X from z to z + 2,
// 'h' on the line z = Z from x to x + 2. `aboard` lists the rooms off the bridge (js/rooms.js ids) that have a
// console in that room; 'bridge' is the helm itself. A room may say where you arrive from the plans, `at` [x, z], and
// what you look at from there, `look` [x, z], where a step inside its door would face a wall, a screen or the back of
// a chair (the bridge's, whose arrival a first visit starts from too). A cabin says whose it is, by role (`who`), not
// by name: the crew can be named later.

import { HELD, planetByName, artFor, seedOf, standable } from './worlds.js';
import { filesForStar, worldByName, grows } from './classes.js';

export const GRID_W = 48, GRID_D = 27, DOOR = 2;

// The Lodestar herself. A ship designed at fabrication's drafting table (js/mind.js) is walked by the same code: the
// page's ?ship= picks it (chosenPlan, below), checked by validatePlan first.
export const LODESTAR = [
  {
    name: 'Command',
    rooms: [
      { name: 'Command spine', short: 'Spine', type: 'corr', x: 4, z: 11, w: 32, d: 4, desc: 'The fore-aft passage, with the bridge at the bow end.' },
      { name: 'Bridge', short: 'Bridge', type: 'bridge', x: 36, z: 6, w: 9, d: 14, desc: 'The helm, the captain’s chair and windows on three sides. Her bow faces wherever the bridge’s viewscreen looks: take the helm to set course.', aboard: ['bridge', 'warp', 'system'], at: [37.4, 13.3], look: [45, 16.188] },
      { name: 'Ready room', short: 'Ready', type: 'office', x: 28, z: 5, w: 8, d: 6, desc: 'The captain’s office, with the log on the wall.', aboard: ['longway'] },
      { name: 'Briefing room', short: 'Briefing', type: 'brief', x: 18, z: 4, w: 10, d: 7, desc: 'The long table, the Academy’s test and a board of inquiry.', aboard: ['maru', 'directive'], at: [25.6, 9.5], look: [18, 7.5] },
      { name: 'Lift', short: 'Lift', type: 'lift', x: 14, z: 7, w: 4, d: 4, desc: 'Serves all three decks: 1, 2 or 3.' },
      { name: 'Communications', short: 'Comms', type: 'comms', x: 4, z: 5, w: 10, d: 6, desc: 'Subspace radio, hails and distress calls.', aboard: ['radio', 'contact', 'distress'] },
      { name: 'Astrometrics', short: 'Astro', type: 'astro', x: 4, z: 15, w: 12, d: 7, desc: 'The star chart, a dial of years and the real ships far from home.', aboard: ['astrometrics', 'temporal', 'missions'] },
      { name: 'Observation lounge', short: 'Lounge', type: 'lounge', x: 16, z: 15, w: 14, d: 7, desc: 'A full-width window on the starboard side, and a bar.', aboard: ['tonight'] },
      { name: 'Captain’s quarters', short: 'Captain', type: 'quarters', x: 30, z: 15, w: 6, d: 6, desc: 'A private cabin behind the bridge, with a three-level chess set.', who: 'captain' },
    ],
    doors: [['v', 36, 12], ['h', 31, 11], ['h', 22, 11], ['h', 15, 11], ['h', 8, 11], ['h', 9, 15], ['h', 22, 15], ['h', 32, 15]],
  },
  {
    name: 'Habitat',
    rooms: [
      { name: 'Habitat spine', short: 'Spine', type: 'corr', x: 4, z: 11, w: 38, d: 4, desc: 'Cabins, the medbay, the gym, the garden and the mess.' },
      { name: 'Lift', short: 'Lift', type: 'lift', x: 14, z: 7, w: 4, d: 4, desc: 'Serves all three decks: 1, 2 or 3.' },
      { name: 'Crew cabin A', short: 'Cabin A', type: 'quarters', x: 4, z: 6, w: 5, d: 5, desc: 'The chief engineer’s cabin, a deck above her engines, with a model ship on its shelf.', who: 'engineer' },
      { name: 'Crew cabin B', short: 'Cabin B', type: 'quarters', x: 9, z: 6, w: 5, d: 5, desc: 'The doctor’s cabin, along the spine from the medbay, with a case of books.', who: 'doctor' },
      { name: 'Crew cabin C', short: 'Cabin C', type: 'quarters', x: 18, z: 6, w: 6, d: 5, desc: 'The first officer’s cabin, with a chart of the star she holds at on the wall.', who: 'first' },
      { name: 'Medbay', short: 'Medbay', type: 'medbay', x: 24, z: 4, w: 10, d: 7, desc: 'Three biobeds under a surgical light.' },
      { name: 'Gym', short: 'Gym', type: 'gym', x: 34, z: 5, w: 8, d: 6, desc: 'Two treadmills, a weight rack and a mat.' },
      { name: 'Crew cabin D', short: 'Cabin D', type: 'quarters', x: 4, z: 15, w: 7, d: 6, desc: 'The science officer’s cabin, with a telescope at the window to starboard.', who: 'science' },
      { name: 'Crew cabin E', short: 'Cabin E', type: 'quarters', x: 11, z: 15, w: 7, d: 6, desc: 'A guest cabin, made up for whoever comes aboard.', who: 'guest' },
      { name: 'Arboretum', short: 'Garden', type: 'arbor', x: 18, z: 15, w: 12, d: 8, desc: 'The hydroponic garden, and everyone’s favourite room.' },
      { name: 'Mess hall', short: 'Mess', type: 'mess', x: 30, z: 15, w: 12, d: 8, desc: 'The galley counter, and windows on two sides.' },
    ],
    doors: [['h', 6, 11], ['h', 11, 11], ['h', 15, 11], ['h', 20, 11], ['h', 28, 11], ['h', 37, 11], ['h', 7, 15], ['h', 14, 15], ['h', 23, 15], ['h', 34, 15]],
  },
  {
    name: 'Engineering',
    rooms: [
      { name: 'Engineering spine', short: 'Spine', type: 'corr', x: 4, z: 11, w: 24, d: 4, desc: 'Main engineering at the bow end.' },
      { name: 'Lift', short: 'Lift', type: 'lift', x: 14, z: 7, w: 4, d: 4, desc: 'Serves all three decks: 1, 2 or 3.' },
      { name: 'Transporter room', short: 'Transporter', type: 'transporter', x: 4, z: 4, w: 10, d: 7, desc: 'Six pads, and the controls to beam an away team down.', aboard: ['away'], at: [12.5, 9.8], look: [9, 6.2] },
      { name: 'Fabrication', short: 'Fab', type: 'fab', x: 18, z: 5, w: 10, d: 6, desc: 'Parts printers, and the shipyard’s drawing board.', aboard: ['shipyard'] },
      { name: 'Main engineering', short: 'Engineering', type: 'eng', x: 28, z: 5, w: 14, d: 16, desc: 'The warp core and the master systems table.', aboard: ['engineering'] },
      { name: 'Cargo bay', short: 'Cargo', type: 'cargo', x: 4, z: 15, w: 14, d: 8, desc: 'Stores and sample containers.' },
      { name: 'Survey lab', short: 'Lab', type: 'lab', x: 18, z: 15, w: 10, d: 7, desc: 'Planet files and the xenobiology benches.', aboard: ['survey', 'xeno'] },
    ],
    doors: [['v', 28, 12], ['h', 8, 11], ['h', 15, 11], ['h', 22, 11], ['h', 10, 15], ['h', 22, 15]],
  },
];

// The ship being walked: the Lodestar, or one from the drafting table named by the page's ?ship= (kept in engage.ships).
// Outside a page (the tests) it is always the Lodestar.
export const SHIPS_KEY = 'engage.ships';
export function chosenPlan(search = globalThis.location?.search, store = globalThis.localStorage) {
  try {
    const id = new URLSearchParams(search || '').get('ship');
    if (!id || !store) return null;
    const list = JSON.parse(store.getItem(SHIPS_KEY) || '[]');
    const s = Array.isArray(list) ? list.find(x => x && x.id === id) : null;
    const v = s && validatePlan(s);
    return v && v.ok ? { ...s, decks: v.decks } : null;
  } catch { return null; }
}

// The smallest each kind of room can be and still hold what the builder puts in it (the Lodestar's own rooms, which
// are furnished for those sizes), and the consoles off the bridge that belong in each kind, for a designed ship.
export const ROOM_TYPES = {
  // side: where it lies to the corridor (N to port, S to starboard, fore past its bow end), as its furniture is laid out
  corr: { w: 12, d: 3, maxD: 5, what: 'the deck\'s corridor (exactly one a deck, 3 to 5 m wide, running fore and aft)' },
  bridge: { side: 'fore', w: 9, d: 14, what: 'the helm, the captain\'s chair, navigation and science consoles, windows' },
  office: { side: 'N', w: 8, d: 6, what: 'the ready room: the captain\'s desk and the log on the wall' },
  brief: { side: 'N', w: 10, d: 7, what: 'a long briefing table' },
  lift: { side: 'N', w: 4, d: 4, maxW: 4, maxD: 4, what: 'the lift, exactly 4 x 4 m, at the same place on every deck' },
  comms: { side: 'N', w: 10, d: 6, what: 'communications consoles' },
  astro: { side: 'S', w: 12, d: 7, what: 'astrometrics: the star chart\'s hologram table' },
  lounge: { side: 'S', w: 14, d: 7, what: 'an observation lounge with couches, a bar and a big window' },
  quarters: { side: 'NS', w: 5, d: 5, what: 'a cabin: bed, desk, shelf; give each a who: captain, engineer, doctor, first, science or guest' },
  medbay: { side: 'N', w: 10, d: 7, what: 'three biobeds and a surgical light' },
  gym: { side: 'N', w: 8, d: 6, what: 'treadmills, a weight rack and a mat' },
  arbor: { side: 'S', w: 12, d: 8, what: 'a hydroponic garden' },
  mess: { side: 'S', w: 12, d: 8, what: 'tables, a galley counter and the board of orders' },
  transporter: { side: 'N', w: 10, d: 7, what: 'the transporter platform and its controls' },
  fab: { side: 'N', w: 10, d: 6, what: 'parts printers and the drafting table' },
  eng: { side: 'fore', w: 14, d: 16, what: 'main engineering: the warp core and the master systems table' },
  cargo: { side: 'S', w: 14, d: 8, what: 'a cargo bay with crates' },
  lab: { side: 'S', w: 10, d: 7, what: 'a survey lab with planet files and xenobiology benches' },
};
const CONSOLE_HOME = { bridge: ['bridge', 'warp', 'system'], office: ['longway'], brief: ['maru', 'directive'], comms: ['radio', 'contact', 'distress'],
  astro: ['astrometrics', 'temporal', 'missions'], lounge: ['tonight'], transporter: ['away'], fab: ['shipyard'], eng: ['engineering'], lab: ['survey', 'xeno'] };
const WHO = new Set(['captain', 'engineer', 'doctor', 'first', 'science', 'guest']);
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const int = v => (Number.isInteger(v) ? v : NaN);

// A designed ship checked and tidied: { ok, errors, decks } with decks in DECKS' shape, consoles placed by room kind
// (the first room of a kind on the ship gets its consoles). Errors are plain sentences, for the designer to fix.
export function validatePlan(p) {
  const errors = [];
  const decksIn = Array.isArray(p?.decks) ? p.decks : [];
  if (decksIn.length !== 3) errors.push(`She needs exactly 3 decks (has ${decksIn.length}).`);
  const decks = [];
  let lift = null, bridges = 0;
  const homed = new Set();
  decksIn.slice(0, 3).forEach((D, di) => {
    const at = `Deck ${di + 1}`;
    const rooms = [];
    for (const r of Array.isArray(D?.rooms) ? D.rooms : []) {
      const t = ROOM_TYPES[r?.type];
      const name = clean(r?.name, 32) || 'Room';
      if (!t) { errors.push(`${at}: ${name} has an unknown kind "${clean(r?.type, 20)}".`); continue; }
      const [x, z, w, d] = [int(r.x), int(r.z), int(r.w), int(r.d)];
      if ([x, z, w, d].some(Number.isNaN)) { errors.push(`${at}: ${name} needs whole-number x, z, w and d.`); continue; }
      if (x < 3 || z < 3 || x + w > GRID_W - 2 || z + d > GRID_D - 3) errors.push(`${at}: ${name} runs off the deck (x 3 to ${GRID_W - 2}, z 3 to ${GRID_D - 3}).`);
      if (w < t.w || d < t.d) errors.push(`${at}: ${name} (${r.type}) is ${w} x ${d}; that kind needs at least ${t.w} x ${t.d}.`);
      if ((t.maxW && w > t.maxW) || (t.maxD && d > t.maxD)) errors.push(`${at}: ${name} (${r.type}) is too big: at most ${t.maxW || 'any'} x ${t.maxD}.`);
      const room = { name, short: clean(r.short, 12) || name.split(' ').pop().slice(0, 12), type: r.type, x, z, w, d, desc: clean(r.desc, 160) || '' };
      if (r.type === 'quarters') room.who = WHO.has(r.who) ? r.who : 'guest';
      if (r.type === 'bridge') bridges++;
      rooms.push(room);
    }
    // overlaps
    const grid = Array.from({ length: GRID_D }, () => new Array(GRID_W).fill(-1));
    rooms.forEach((r, i) => { for (let z = r.z; z < r.z + r.d; z++) for (let x = r.x; x < r.x + r.w; x++) { if (z < 0 || x < 0 || z >= GRID_D || x >= GRID_W) continue; if (grid[z][x] >= 0) { errors.push(`${at}: ${r.name} overlaps ${rooms[grid[z][x]].name}.`); return; } grid[z][x] = i; } });
    const cell = (x, z) => (x < 0 || z < 0 || x >= GRID_W || z >= GRID_D ? -1 : grid[z][x]);
    const corrs = rooms.filter(r => r.type === 'corr'), lifts = rooms.filter(r => r.type === 'lift');
    if (corrs.length !== 1) errors.push(`${at}: needs exactly one corridor (corr), has ${corrs.length}.`);
    if (lifts.length !== 1) errors.push(`${at}: needs exactly one lift, has ${lifts.length}.`);
    else if (!lift) lift = lifts[0];
    else if (lifts[0].x !== lift.x || lifts[0].z !== lift.z) errors.push(`${at}: the lift must be at x ${lift.x}, z ${lift.z}, as on deck 1.`);
    // doors: 2 m on the line between the corridor and a room
    const doors = [];
    const links = rooms.map(() => new Set());
    for (const dr of Array.isArray(D?.doors) ? D.doors : []) {
      const [o, x, z] = Array.isArray(dr) ? dr : [];
      if ((o !== 'v' && o !== 'h') || !Number.isInteger(x) || !Number.isInteger(z)) continue;
      const sides = [0, 1].map(k => (o === 'v' ? [cell(x - 1, z + k), cell(x, z + k)] : [cell(x + k, z - 1), cell(x + k, z)]));
      const [a, b] = sides[0];
      if (a < 0 || b < 0 || a === b || sides[1][0] !== a || sides[1][1] !== b) continue; // not on a wall between two rooms: the room gets a door of its own below
      if (rooms[a].type !== 'corr' && rooms[b].type !== 'corr') continue; // rooms open onto the corridor
      if (links[rooms[a].type === 'corr' ? b : a].size) continue; // one door a room
      links[a].add(b); links[b].add(a);
      doors.push([o, x, z]);
    }
    // A room left without a door gets one in the middle of the wall it shares with the corridor, at least 4 m from any
    // other door on that line (the doors' pockets run 2 m either side of their middles).
    const spineI = rooms.findIndex(r => r.type === 'corr'), c = rooms[spineI];
    const taken = (o, line, x) => doors.some(([o2, x2, z2]) => o2 === o && (o === 'h' ? z2 === line && Math.abs(x2 - x) < 4 : x2 === line && Math.abs(z2 - x) < 4));
    rooms.forEach((r, i) => {
      if (r.type === 'corr' || links[i].size || !c) return;
      let spot = null;
      const h = r.z + r.d === c.z ? c.z : r.z === c.z + c.d ? r.z : null;
      if (h != null) {
        const a = Math.max(r.x, c.x), b = Math.min(r.x + r.w, c.x + c.w), mid = Math.floor((a + b) / 2) - 1;
        for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4]) { const x = mid + k; if (x >= a && x + 2 <= b && !taken('h', h, x)) { spot = ['h', x, h]; break; } }
      }
      const v = r.x === c.x + c.w ? r.x : r.x + r.w === c.x ? c.x : null;
      if (!spot && v != null) {
        const a = Math.max(r.z, c.z), b = Math.min(r.z + r.d, c.z + c.d), mid = Math.floor((a + b) / 2) - 1;
        for (const k of [0, 1, -1, 2, -2]) { const z = mid + k; if (z >= a && z + 2 <= b && !taken('v', v, z)) { spot = ['v', v, z]; break; } }
      }
      if (spot) { doors.push(spot); links[i].add(spineI); links[spineI].add(i); }
      else errors.push(`${at}: ${r.name} doesn't share 2 m of wall with the corridor, so it can't have a door.`);
    });
    // each room on its side of the corridor, as its furniture is laid out (a lounge's window to starboard...)
    if (c) for (const r of rooms) {
      const t = ROOM_TYPES[r.type];
      if (!t.side) continue;
      const side = r.z + r.d === c.z ? 'N' : r.z === c.z + c.d ? 'S' : r.x === c.x + c.w ? 'fore' : null;
      const ok = t.side === 'NS' ? side === 'N' || side === 'S' : side === t.side;
      if (side && !ok) errors.push(`${at}: ${r.name} (${r.type}) must be ${t.side === 'fore' ? 'past the corridor\'s bow end' : t.side === 'N' ? 'on the port side of the corridor (north, its far wall at the corridor\'s z)' : 'on the starboard side of the corridor (south, starting at the corridor\'s far edge)'}.`);
    }
    // doors too close together on one line: their pockets would run into each other
    for (let k = 0; k < doors.length; k++) for (let m = k + 1; m < doors.length; m++) {
      const [o1, x1, z1] = doors[k], [o2, x2, z2] = doors[m];
      if (o1 === o2 && (o1 === 'h' ? z1 === z2 && Math.abs(x1 - x2) < 4 : x1 === x2 && Math.abs(z1 - z2) < 4)) errors.push(`${at}: the doors ['${o1}', ${x1}, ${z1}] and ['${o2}', ${x2}, ${z2}] are closer than 4 m.`);
    }
    // consoles off the bridge: in the first room of their kind on the ship
    for (const r of rooms) { const ids = (CONSOLE_HOME[r.type] || []).filter(id => !homed.has(id)); if (ids.length) { r.aboard = ids; ids.forEach(id => homed.add(id)); } }
    decks.push({ name: clean(D?.name, 18) || ['Upper', 'Middle', 'Lower'][di], rooms, doors });
  });
  if (bridges !== 1) errors.push(`She needs exactly one bridge (has ${bridges}).`);
  return { ok: !errors.length, errors: [...new Set(errors)].slice(0, 30), decks };
}

// (after validatePlan's tables, which it uses)
export const DESIGNED = chosenPlan();
export const DECKS = DESIGNED ? DESIGNED.decks : LODESTAR;

// The room types whose walls to the outside are windows.
export const WINDOWED = new Set(['corr', 'bridge', 'office', 'lounge', 'quarters', 'gym', 'arbor', 'mess']);

// One deck worked out: its rooms numbered ("2-04"), which room each square is in, its doors with their middles and
// the room on the far side from the corridor, every wall segment between two different squares, and where you arrive
// in each room (where it says, if it does; else a step inside its door, facing in; a corridor, near its stern end
// facing the bow).
export function buildDeck(D, di) {
  const rooms = D.rooms.map((r, i) => ({ ...r, i, deck: di, no: `${di + 1}-${String(i + 1).padStart(2, '0')}`, aboard: r.aboard || [] }));
  const grid = Array.from({ length: GRID_D }, () => new Int16Array(GRID_W).fill(-1));
  for (const r of rooms) for (let z = r.z; z < r.z + r.d; z++) for (let x = r.x; x < r.x + r.w; x++) grid[z][x] = r.i;
  const cell = (x, z) => (x < 0 || z < 0 || x >= GRID_W || z >= GRID_D ? -1 : grid[z][x]);
  const doorAt = new Map();
  const doors = D.doors.map(([o, x, z]) => {
    const v = o === 'v';
    const a = v ? cell(x - 1, z) : cell(x, z - 1), b = cell(x, z);
    const corrA = rooms[a]?.type === 'corr';
    const dr = { o, x, z, cx: v ? x : x + 1, cz: v ? z + 1 : z, a, b, room: corrA ? b : a, corr: corrA ? a : b, side: corrA ? -1 : 1 };
    for (let k = 0; k < DOOR; k++) doorAt.set(v ? `v${x},${z + k}` : `h${x + k},${z}`, dr);
    return dr;
  });
  const edges = [];
  const edge = (o, x, z, a, b) => {
    if (a === b) return;
    const dr = doorAt.get(`${o}${x},${z}`) || null, ext = a < 0 || b < 0, inner = rooms[a < 0 ? b : a];
    edges.push({ o, x, z, a, b, dr, ext, win: ext && !dr && WINDOWED.has(inner.type) });
  };
  for (let x = 0; x <= GRID_W; x++) for (let z = 0; z < GRID_D; z++) edge('v', x, z, cell(x - 1, z), cell(x, z));
  for (let z = 0; z <= GRID_D; z++) for (let x = 0; x < GRID_W; x++) edge('h', x, z, cell(x, z - 1), cell(x, z));
  const spawn = rooms.map(r => {
    if (r.at) { const [x, z] = r.at, [lx, lz] = r.look || [r.x + r.w / 2, r.z + r.d / 2]; return { x, z, yaw: yawToward(lx - x, lz - z) }; }
    if (r.type === 'corr') return { x: r.x + 2.5, z: r.z + r.d / 2, yaw: -Math.PI / 2 };
    const dr = doors.find(d => d.room === r.i);
    if (!dr) return { x: r.x + r.w / 2, z: r.z + r.d / 2, yaw: 0 };
    const s = cell(dr.x, dr.z) === r.i ? 1 : -1, dx = dr.o === 'v' ? s : 0, dz = dr.o === 'v' ? 0 : s;
    return { x: dr.cx + dx * 1.3, z: dr.cz + dz * 1.3, yaw: yawToward(dx, dz) };
  });
  const xs = rooms.map(r => r.x), xe = rooms.map(r => r.x + r.w);
  return { di, name: D.name, rooms, grid, cell, doors, edges, spawn, x0: Math.min(...xs), x1: Math.max(...xe) };
}

export const PLAN = DECKS.map(buildDeck);

// Where each room off the bridge is aboard: id -> { deck, room }.
export const ABOARD = new Map(PLAN.flatMap(dk => dk.rooms.flatMap(r => r.aboard.map(id => [id, { deck: dk.di, room: r.i }]))));

// The camera's yaw that looks along (dx, dz) on the deck: yaw 0 looks toward -z, and turning left adds.
export function yawToward(dx, dz) { return Math.atan2(-dx, -dz); }
// The way a yaw looks, as [dx, dz].
export function facing(yaw) { return [-Math.sin(yaw), -Math.cos(yaw)]; }

// ---------- The deck plates ----------

// Across the spine from each lift's doors, a plate on the wall says which deck this is and which way along the spine
// each room lies, as Star Trek's deck directories do. It hangs in the bay of the spine's posts facing the lift's doors,
// or the next bay toward the bow where a door's pockets take that one: x 16 on decks 1 and 3, x 20 on deck 2 (the corridor
// in js/ship-build.js keeps that bay clear of status panels for it). Returns { x, z, nz }, the middle of its bay on the
// wall's line and the way it faces along z (+1 or -1, toward the lift), or null on a deck whose spine has no lift.
export function plateAt(dk) {
  const spine = dk.rooms.find(r => r.type === 'corr');
  const lift = spine && dk.doors.find(d => d.o === 'h' && dk.rooms[d.room].type === 'lift' && (d.z === spine.z || d.z === spine.z + spine.d));
  if (!lift) return null;
  const z = lift.z === spine.z ? spine.z + spine.d : spine.z;
  const pockets = (a, b) => dk.doors.some(d => d.o === 'h' && d.z === z && b > d.x - 1 && a < d.x + DOOR + 1);
  for (let c = spine.x + 4 + 4 * Math.floor((lift.x + DOOR / 2 - spine.x - 2) / 4); c < spine.x + spine.w; c += 4) {
    if (!pockets(c - 2, c + 2)) return { x: c, z, nz: z === spine.z ? 1 : -1 };
  }
  return null;
}
// Where the ship's computer is on a deck: a screen on the corridor's wall beside the lift's doors, clear of every door's
// pockets, facing into the corridor: { x, z, nz }, or null if there's no room for it.
export function computerAt(dk) {
  const spine = dk.rooms.find(r => r.type === 'corr');
  const lift = spine && dk.doors.find(d => d.o === 'h' && dk.rooms[d.room].type === 'lift' && (d.z === spine.z || d.z === spine.z + spine.d));
  if (!lift) return null;
  const mid = lift.x + DOOR / 2, half = 0.6, plate = plateAt(dk), across = lift.z === spine.z ? spine.z + spine.d : spine.z;
  const clear = (c, z) => c - half > spine.x + 0.3 && c + half < spine.x + spine.w - 0.3
    && !dk.doors.some(d => d.o === 'h' && d.z === z && c + half > d.x - 1.05 && c - half < d.x + DOOR + 1.05)
    && !(plate && plate.z === z && Math.abs(plate.x - c) < 1.65 + half + 0.2);
  // beside the lift's doors if there's room, else across the corridor from them, beside the deck plate
  for (const z of [lift.z, across]) for (const k of [2.9, -2.9, 4.1, -4.1, 5.3, -5.3]) if (clear(mid + k, z)) return { x: mid + k, z, nz: z === spine.z ? 1 : -1 };
  return null;
}
// What a deck's plate lists, for someone facing it: the deck's number and name, and every room off its spine but the
// lift, each where its door meets the spine (along it), in two lists, the rooms to the plate's left and to its right,
// nearest first (two the same way, by number). Each room is { no, name }.
export function directory(dk, plate = plateAt(dk)) {
  const spine = dk.rooms.findIndex(r => r.type === 'corr'), left = [], right = [];
  const rows = dk.doors.filter(d => d.corr === spine && dk.rooms[d.room].type !== 'lift')
    .map(d => ({ r: dk.rooms[d.room], at: d.o === 'v' ? d.x : d.cx }))
    .sort((a, b) => Math.abs(a.at - plate.x) - Math.abs(b.at - plate.x) || a.r.i - b.r.i);
  // Facing a plate that faces -z, she faces +z, and the bow (+x) is on her left; facing one that faces +z, on her right.
  for (const { r, at } of rows) ((at - plate.x) * -plate.nz > 0 ? left : right).push({ no: r.no, name: r.name });
  return { deck: dk.di + 1, name: dk.name, left, right };
}

// ---------- Doors ----------

// A door, for her at (x, z) having just stepped (dx, dz): whether it is `near` (within 1.3 m of its middle along its
// line and 2.2 m of the line on either side), whether she stands in its doorway (near, and within 0.6 m of the line),
// and whether she is `coming` to it: near, stepping toward the line on a heading that crosses it within 1.3 m of its
// middle (not walking past it, nor standing before it). It opens for someone coming to it and stays open while she is in
// the doorway. Coming, `toward` is her step toward the line and `left` how far she still has to come before it must be
// fully open (0.8 m from the line), so it can keep pace with her however fast she comes.
export function doorFor(dr, x, z, dx = 0, dz = 0) {
  const v = dr.o === 'v', across = v ? x - dr.cx : z - dr.cz, along = v ? z - dr.cz : x - dr.cx, a = Math.abs(across);
  const near = Math.abs(along) <= 1.3 && a <= 2.2;
  const toward = -Math.sign(across) * (v ? dx : dz);
  const coming = near && toward > 1e-6 && Math.abs(along + (v ? dz : dx) * a / toward) <= 1.3;
  return { near, doorway: near && a <= 0.6, coming, toward: coming ? toward : 0, left: a - 0.8 };
}

// ---------- At a console ----------

// The way each console's screen faces, toward whoever stands at it.
export const FACES = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
// A console (as js/ship-build.js keeps it: its middle x, z, the way its screen faces, its screen's width `len`, and
// whether it's on a wall) seen from (x, z) looking along yaw, or null when it's out of reach or you're behind it. Its
// reach is to the nearest point of its screen, not its middle, so a long screen is in reach from its ends: 2.3 m for a
// desk's, 3 m for a screen on a wall, and you in front of its face by 0.15 m at least. `look` is how nearly ahead that
// point is (1 straight ahead, 0 square to the side), `cross` whether the middle of the view crosses the screen, and
// `seen` how far to the side of where you look the nearest part of the screen is, in radians: 0 when the middle of the
// view crosses it, else the angle to the nearer of its two ends (seen from in front, the way to a point on a straight
// screen turns one way only as the point runs along it, so its ends bound it).
export function atConsole(st, x, z, yaw) {
  const [sx, sz] = FACES[st.dir], ax = -sz, az = sx, half = st.len / 2;
  const along = (px, pz) => (px - st.x) * ax + (pz - st.z) * az;
  const u = Math.max(-half, Math.min(half, along(x, z)));
  const dx = st.x + ax * u - x, dz = st.z + az * u - z, d = Math.hypot(dx, dz);
  if (d > (st.wall ? 3 : 2.3) || d < 1e-3 || -(dx * sx + dz * sz) < 0.15) return null;
  const [fx, fz] = facing(yaw), toward = fx * sx + fz * sz, out = -((st.x - x) * sx + (st.z - z) * sz); // out: how far in front
  const cross = toward < -1e-9 && Math.abs(along(x + fx * out / -toward, z + fz * out / -toward)) <= half;
  const end = s => { const ex = st.x + ax * s * half - x, ez = st.z + az * s * half - z; return Math.acos(Math.max(-1, Math.min(1, (ex * fx + ez * fz) / Math.hypot(ex, ez)))); };
  return { d, look: (dx * fx + dz * fz) / d, cross, seen: cross ? 0 : Math.min(end(-1), end(1)) };
}
// How far to the side a screen's nearest point may be (about 70 degrees), and how far in from the edge of the view some
// of the screen must show to be offered.
const LOOK = 0.35, EDGE = 3 * Math.PI / 180;
// The console you're at, of those in the room you stand in (none through a wall): in reach, its screen's nearest point
// within about 70 degrees of where you look and some of its screen on screen, and of those the one whose screen the
// middle of the view crosses, or else the one most nearly ahead. `half` is half the view's width (radians): a screen
// is on screen while some of it is 3 degrees inside the view's edge, and the console offered now (`keep`) stays offered
// to the edge itself, so it doesn't flicker on and off there. Only side to side: standing at a desk, its screen is
// below the foot of a PC's view, and still offered.
export function consoleAt(stations, room, x, z, yaw, { half = Infinity, keep = null } = {}) {
  let best = null, bestAt = null;
  const most = Math.min(Math.acos(LOOK), half - EDGE);
  for (const st of stations) {
    if (st.room !== room) continue;
    const at = atConsole(st, x, z, yaw);
    if (!at || at.look < LOOK || at.seen > most + (keep && st.id === keep.id ? EDGE : 0)) continue;
    if (!best || at.cross > bestAt.cross || (at.cross === bestAt.cross && at.look > bestAt.look)) { best = st; bestAt = at; }
  }
  return best;
}

// ---------- Seats ----------

// The seat she can sit in from (x, z) looking along yaw, of `seats` (as js/ship-build.js keeps them) in the room she
// stands in: within `reach` of the box it stands in, from behind it or beside it as well as in front, its nearest point
// within about 70 degrees of where she looks; of two, the one most nearly ahead. Or null.
export function seatAt(seats, room, x, z, yaw, reach = 0.9) {
  const [fx, fz] = facing(yaw);
  let best = null, most = LOOK;
  for (const s of seats) {
    if (s.room !== room) continue;
    const [x0, z0, x1, z1] = s.box, nx = Math.max(x0, Math.min(x1, x)), nz = Math.max(z0, Math.min(z1, z)), d = Math.hypot(nx - x, nz - z);
    if (d > reach || d < 1e-3) continue;
    const look = ((nx - x) * fx + (nz - z) * fz) / d;
    if (look >= most) { best = s; most = look; }
  }
  return best;
}
// Where she sits in seat `s`, come to it from (x, z): its middle, or along a couch as far toward her as it seats one
// (`along`, either way), facing the way it faces. { x, z, yaw }.
export function sitAt(s, x, z) {
  const [fx, fz] = FACES[s.dir], ax = -fz, az = fx, u = Math.max(-s.along, Math.min(s.along, (x - s.x) * ax + (z - s.z) * az));
  return { x: s.x + ax * u, z: s.z + az * u, yaw: yawToward(fx, fz) };
}
// Where she stands up to from (x, z) in seat `s`: 0.9 m behind it.
export function standFrom(s, x, z) {
  const [fx, fz] = FACES[s.dir];
  return { x: x - fx * 0.9, z: z - fz * 0.9 };
}

// Where to stand at a console `st` of a deck `dk` (all of its consoles in `stations`): in front of it, facing the
// middle of its screen, where a body of radius `rad` fits clear of the walls (`segs`, as wallSegments gives them) and
// the furniture (`cols`), its chair among it, in the console's own room, and where the console is the one offered
// (consoleAt), on a phone held upright too (`half`, half the view's width: 30 degrees there). As near as fits to 1.2 m
// out from a desk's middle (0.9 m from its front edge), or for a desk over 2 m wide as far out as keeps its screen
// within 40 degrees of the middle of the view (a PC's shows 42 each side: main engineering's 2.6 m ran off both sides
// from 1.2 m), or 2.2 m from a screen on a wall (where the Kobayashi Maru's, 3.6 m wide, fits a PC's view), tried 5 cm
// at a time between 0.9 m (1.1 m from a wall) and 0.2 m short of its reach:
// square to its middle first (behind its chair, if it has one), then within 0.3 m of it, and only then off to one side
// along its screen. { x, z, yaw, out }, `out` how far in front of the console's middle; or null where nowhere fits.
export function standAt(st, stations, dk, segs, cols, rad = 0.3, half = Math.PI / 6) {
  const [sx, sz] = FACES[st.dir], ax = -sz, az = sx, far = (st.wall ? 3 : 2.3) - 0.2;
  const best = st.wall ? 2.2 : Math.max(1.2, st.len / 2 / Math.tan(40 * Math.PI / 180));
  const outs = [];
  for (let i = 0, out = st.wall ? 1.1 : 0.9; out <= far + 1e-9; out = (st.wall ? 1.1 : 0.9) + ++i * 0.05) outs.push(out);
  outs.sort((a, b) => Math.abs(a - best) - Math.abs(b - best) || a - b);
  for (const most of [0, 0.3, st.len / 2]) {
    for (const out of outs) {
      for (let k = 0; k * 0.15 <= most + 1e-9; k++) {
        for (const u of k ? [k * 0.15, -k * 0.15] : [0]) {
          const x = st.x + sx * out + ax * u, z = st.z + sz * out + az * u, yaw = yawToward(st.x - x, st.z - z);
          if (dk.cell(Math.floor(x), Math.floor(z)) !== st.room || clearance(x, z, segs, cols) < rad) continue;
          if (consoleAt(stations, st.room, x, z, yaw, { half }) === st) return { x, z, yaw, out };
        }
      }
    }
  }
  return null;
}

// ---------- The deck plans ----------

// The sheet's window on the grid: every deck fits it.
export const VIEW = { x: 2.5, z: 2.5, w: 44, d: 22 };

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// How wide a line of the plans' lettering is, in ems: Chakra Petch's advance widths at weight 600 (measured in the
// browser and rounded up) for the letters the rooms' names use, and 0.72, wider than any of them, for anything else.
const EM = { ' ': 0.27, '’': 0.23, "'": 0.23, '-': 0.43, 0: 0.65, 1: 0.38, 2: 0.57, 3: 0.6, 4: 0.58, 5: 0.6, 6: 0.62, 7: 0.52, 8: 0.64, 9: 0.62,
  a: 0.57, b: 0.6, c: 0.55, d: 0.6, e: 0.58, f: 0.4, g: 0.6, h: 0.59, i: 0.27, j: 0.3, k: 0.56, l: 0.26, m: 0.86, n: 0.59, o: 0.59, p: 0.6, q: 0.59,
  r: 0.41, s: 0.53, t: 0.41, u: 0.59, v: 0.51, w: 0.73, x: 0.55, y: 0.59, z: 0.52,
  A: 0.64, B: 0.67, C: 0.65, D: 0.68, E: 0.6, F: 0.57, G: 0.67, H: 0.69, I: 0.3, L: 0.56, M: 0.8, O: 0.7, R: 0.67, S: 0.63, T: 0.58 };
export const emWidth = s => [...String(s)].reduce((a, c) => a + (EM[c] ?? 0.72), 0);

// How a room is labelled on a sheet `px` CSS pixels to the metre, with names no smaller than `minPx` CSS pixels (the
// reader's text size): its full name where that fits across the room at that size or larger (up to 0.95 m, as the
// plans always had it), else its short name, else its number alone; each tried first clear of the walls by 0.35 m a
// side, then by 0.15. `size` is in metres of the plan; `no` is the number to write under the name, where it would be 9
// px or more (two thirds of the name) and the room is deep enough for both lines, or null (the room's own name, its
// number and its consoles are always in its title and in the card beside the plans).
export function labelFor(r, px = 7.8, minPx = 11) {
  const fit = (s, m) => (r.w - m) * px / emWidth(s);
  for (const [text, isNo] of [[r.name, false], [r.short, false], [r.no, true]]) {
    for (const m of [0.7, 0.3]) {
      const most = fit(text, m);
      if (most < minPx) continue;
      const size = Math.max(minPx, Math.min(most, 0.95 * px)), small = size * 0.66;
      const no = !isNo && small >= 9 && emWidth(r.no) * small <= (r.w - 0.3) * px && 2 * size <= (r.d - 0.6) * px ? r.no : null;
      return { text, size: size / px, no, isNo };
    }
  }
  return { text: r.no, size: fit(r.no, 0.3) / px, no: null, isNo: true }; // nothing fits at the reader's size: as large as fits
}

// Names in a list, as a sentence says them: "A", "A and B", "A, B and C".
export const listed = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

// A room on the plans as a screen reader says it, and as its title shows: its number, its name and its consoles, by the
// names `named` gives their rooms ("1-06 Communications, 3 consoles: Subspace radio, First contact and Distress call").
export function roomSaid(r, named = id => id) {
  const n = r.aboard.length;
  return `${r.no} ${r.name}${n ? `, ${n === 1 ? 'one console' : `${n} consoles`}: ${listed(r.aboard.map(named))}` : ''}`;
}

// A deck's rooms in reading order: the port side from stern to bow, then the spine and any room across it (the bridge,
// main engineering), then the starboard side from stern to bow.
export function readingOrder(dk) {
  const sp = dk.rooms.find(r => r.type === 'corr'), side = r => (r.z + r.d <= sp.z ? 0 : r.z >= sp.z + sp.d ? 2 : 1);
  return [...dk.rooms].sort((a, b) => side(a) - side(b) || a.x - b.x);
}

// A deck's plan as SVG: each room a button (data-room; tabindex 0, its name from roomSaid in its title, which is its
// name for a screen reader too, and an inset ring that shows when it has the keyboard), in reading order; the walls
// drawn from the same edges the 3D walls are built from (the hull heavier, windows as a double line), the doors' jambs,
// the furniture's footprints (`fur`, as pushOut takes them, a round thing drawn round), the consoles that open rooms
// (`consoles`: as consoleAt takes them, each with `k`, its place in its deck's list, and `name`, its room's) and a
// marker for where you are (class "me"), hidden until it's placed. Each console is a short amber bar on its front edge (a desk's operator side,
// a wall screen's face) and a button after all the rooms, in the rooms' reading order (data-console, its `k`; named
// "Warp scale console"), whose target runs from the console's middle to 1.3 m in front of it and 0.2 m past each end.
// With `names`, each room is labelled (labelFor, for a sheet `px` CSS pixels to the metre and names `minPx` pixels at
// least) on a dark plate, so the grid doesn't run through it. The names and numbers are drawn last, in one group a
// screen reader skips (each room's title names it), so they lie on top of the furniture, the consoles and the marker
// for where you stand, which once covered a room's name; a thin dark outline (css/ship.css) keeps them readable there.
export function planSVG(dk, { names = true, fur = [], consoles = [], uid = 'p', label = '', px = 7.8, minPx = 11, named = id => id } = {}) {
  let wall = '', hull = '', win = '', tick = '', furn = '', rooms = '', labels = '', cons = '';
  for (const e of dk.edges) {
    if (e.dr) continue;
    const s = e.o === 'v' ? `M${e.x} ${e.z}v1` : `M${e.x} ${e.z}h1`;
    if (e.win) win += s; else if (e.ext) hull += s; else wall += s;
  }
  for (const d of dk.doors) tick += d.o === 'v' ? `M${d.x - 0.3} ${d.z}h.6M${d.x - 0.3} ${d.z + DOOR}h.6` : `M${d.x} ${d.z - 0.3}v.6M${d.x + DOOR} ${d.z - 0.3}v.6`;
  const n = v => +v.toFixed(2);
  for (const [a, b, c, d, r] of fur) furn += r > 0 ? `M${n((a + c) / 2 - r)} ${n((b + d) / 2)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z` : `M${n(a)} ${n(b)}H${n(c)}V${n(d)}H${n(a)}Z`;
  for (const r of readingOrder(dk)) {
    let plate = '';
    if (names) {
      // Capitals stand 0.7 of the size above the line, and the number's line is two thirds of the name's: one line
      // sits on the room's middle, two share it.
      const { text: t, size: s, no, isNo } = labelFor(r, px, minPx), cx = r.x + r.w / 2, cy = r.z + r.d / 2;
      const y1 = no ? cy - 0.04 * s : cy + 0.35 * s, y2 = cy + 0.74 * s;
      const pw = Math.min(r.w - 0.1, Math.max(emWidth(t) * s, no ? emWidth(no) * s * 0.66 : 0) + 0.5);
      const top = y1 - 0.95 * s, ph = Math.min(r.d - 0.1, (no ? y2 : y1) + 0.25 * s - top), up = v => Math.ceil(v * 1000) / 1000; // sizes rounded up, never under the reader's
      plate = `<rect class="plate" x="${n(cx - pw / 2)}" y="${n(top)}" width="${n(pw)}" height="${n(ph)}" rx=".2"/>`;
      labels += `<g data-room="${r.i}"><text${isNo ? ' class="no"' : ''} x="${cx}" y="${n(y1)}" font-size="${up(s)}" text-anchor="middle">${esc(t)}</text>`
        + (no ? `<text class="no" x="${cx}" y="${n(y2)}" font-size="${up(s * 0.66)}" text-anchor="middle">${no}</text>` : '') + '</g>';
    }
    const said = esc(roomSaid(r, named));
    rooms += `<g class="rm${r.aboard.length ? ' has-aboard' : ''}" data-deck="${dk.di}" data-room="${r.i}" tabindex="0" role="button"><title>${said}</title>`
      + `<rect class="fl" x="${r.x}" y="${r.z}" width="${r.w}" height="${r.d}"/><rect class="ring" x="${r.x + 0.3}" y="${r.z + 0.3}" width="${r.w - 0.6}" height="${r.d - 0.6}" rx=".3"/>${plate}</g>`;
    for (const c of consoles.filter(c => c.room === r.i)) {
      // A box `a` to `b` out from the console's middle and `along` wide, centred along it.
      const [sx, sz] = FACES[c.dir], box = (a, b, along) => {
        const lo = [c.x + sx * a, c.z + sz * a], hi = [c.x + sx * b, c.z + sz * b], half = along / 2;
        const x0 = sx ? Math.min(lo[0], hi[0]) : c.x - half, x1 = sx ? Math.max(lo[0], hi[0]) : c.x + half;
        const z0 = sz ? Math.min(lo[1], hi[1]) : c.z - half, z1 = sz ? Math.max(lo[1], hi[1]) : c.z + half;
        return `x="${n(x0)}" y="${n(z0)}" width="${n(x1 - x0)}" height="${n(z1 - z0)}"`;
      };
      cons += `<g class="cn" data-deck="${dk.di}" data-console="${c.k}" tabindex="0" role="button"><title>${esc(c.name)} console</title>`
        + `<rect class="hit" ${box(0, 1.3, c.len + 0.4)} rx=".25"/><rect class="bar" ${box(c.wall ? 0.02 : 0.06, c.wall ? 0.3 : 0.36, c.len)} rx=".08"/></g>`;
    }
  }
  const { x, z, w, d } = VIEW;
  return `<svg class="plan" viewBox="${x} ${z} ${w} ${d}" role="group" aria-label="${esc(label || `Deck ${dk.di + 1}, ${dk.name}`)}">`
    + `<defs><pattern id="${uid}a" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" class="g1"/></pattern>`
    + `<pattern id="${uid}b" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M5 0H0V5" class="g5"/></pattern></defs>`
    + `<rect x="${x}" y="${z}" width="${w}" height="${d}" fill="url(#${uid}a)"/><rect x="${x}" y="${z}" width="${w}" height="${d}" fill="url(#${uid}b)"/>`
    + `${rooms}<path class="fur" d="${furn}"/><path class="wall" d="${wall}"/><path class="hull" d="${hull}"/>`
    + `<path class="win" d="${win}"/><path class="win2" d="${win}"/><path class="tick" d="${tick}"/>`
    + (cons ? `<g class="consoles">${cons}</g>` : '')
    + `<g class="me" style="display:none"><circle r="1.5"/><path d="M1 0L-.7 .66L-.32 0L-.7 -.66Z"/></g>`
    + (labels ? `<g class="names" aria-hidden="true">${labels}</g>` : '') + '</svg>';
}

// The marker's transform for where you stand and which way you look.
export function markerAt(x, z, yaw) {
  const [fx, fz] = facing(yaw);
  return `translate(${x.toFixed(2)} ${z.toFixed(2)}) rotate(${(Math.atan2(fz, fx) * 180 / Math.PI).toFixed(1)})`;
}

// ---------- Walking ----------

// Keeps a walker of radius `rad` at (p.x, p.z) out of the walls (`segs`, a Map from "x,z" to [x0, z0, x1, z1] lines
// near that square) and the furniture (`cols`: boxes [x0, z0, x1, z1], and round things as the square round them with
// their radius, [x0, z0, x1, z1, r], which push her out round their edge: the warp core's rail held her 1.2 m off it at
// a corner of its square). Changes p in place.
export function pushOut(p, segs, cols, rad = 0.3) {
  const out = (x0, z0, x1, z1) => {
    const cx = Math.max(x0, Math.min(x1, p.x)), cz = Math.max(z0, Math.min(z1, p.z)), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
    if (d >= rad) return;
    if (d < 1e-5) {
      const m = Math.min(p.x - x0, x1 - p.x, p.z - z0, z1 - p.z);
      if (m === p.x - x0) p.x = x0 - rad; else if (m === x1 - p.x) p.x = x1 + rad; else if (m === p.z - z0) p.z = z0 - rad; else p.z = z1 + rad;
      return;
    }
    p.x = cx + dx / d * rad; p.z = cz + dz / d * rad;
  };
  const round = ([x0, z0, x1, z1, r]) => {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
    if (d >= r + rad) return;
    if (d < 1e-5) { p.x = cx - r - rad; return; }
    p.x = cx + dx / d * (r + rad); p.z = cz + dz / d * (r + rad);
  };
  for (let it = 0; it < 2; it++) {
    const ix = Math.floor(p.x), iz = Math.floor(p.z);
    for (let a = ix - 1; a <= ix + 1; a++) for (let b = iz - 1; b <= iz + 1; b++) for (const s of segs.get(`${a},${b}`) || []) out(...s);
    for (const c of cols) if (p.x > c[0] - 0.6 && p.x < c[2] + 0.6 && p.z > c[1] - 0.6 && p.z < c[3] + 0.6) { if (c.length > 4) round(c); else out(...c); }
  }
}
// Whether (x, z) is inside a piece of furniture (as pushOut takes them): in a box, or within a round thing's radius.
export const inside = (x, z, c) => (c.length > 4 ? Math.hypot(x - (c[0] + c[2]) / 2, z - (c[1] + c[3]) / 2) < c[4] : x > c[0] && x < c[2] && z > c[1] && z < c[3]);

// The wall lines of a deck by square, for pushOut: every edge that isn't a doorway.
export function wallSegments(dk) {
  const segs = new Map();
  for (const e of dk.edges) {
    if (e.dr) continue;
    const k = `${e.x},${e.z}`;
    if (!segs.has(k)) segs.set(k, []);
    segs.get(k).push(e.o === 'v' ? [e.x, e.z, e.x, e.z + 1] : [e.x, e.z, e.x + 1, e.z]);
  }
  return segs;
}

// How far (x, z) is from the nearest wall line near it (`segs`, as wallSegments gives them) and the nearest piece of
// furniture in `cols` (a round thing's edge, not its square), in metres (a wall more than a square off counts as a
// square off).
export function clearance(x, z, segs, cols) {
  const gap = ([x0, z0, x1, z1, r]) => (r > 0 ? Math.max(0, Math.hypot(x - (x0 + x1) / 2, z - (z0 + z1) / 2) - r) : Math.hypot(x - Math.max(x0, Math.min(x1, x)), z - Math.max(z0, Math.min(z1, z))));
  let least = 1;
  const ix = Math.floor(x), iz = Math.floor(z);
  for (let a = ix - 1; a <= ix + 1; a++) for (let b = iz - 1; b <= iz + 1; b++) for (const s of segs.get(`${a},${b}`) || []) least = Math.min(least, gap(s));
  for (const c of cols) least = Math.min(least, gap(c));
  return least;
}

// Where she stands, from engage.ship as it was kept (`save`: { d, x, z, yaw, pitch }), with `cols` each deck's boxes she
// can't walk through: kept where a body of radius `rad` fits (in a room, and `rad` from every wall line and box), else
// the nearest spot within a metre in the same room where one does (looked for in rings 5 cm apart), else that room's
// arrival spot, facing as you arrive. A save inside a piece of furniture, which an old save becomes when the furniture
// moves, otherwise walks her through its wall into the next room or holds her fast. The yaw is kept if it is a number
// (else the room's arrival one) and the pitch held to what the mouse can look (±1.35). Null for a save that isn't a
// spot in a room aboard: the first visit's start then stands.
const WALLS = [];
export function settle(save, cols, rad = 0.3) {
  const s = save && typeof save === 'object' && !Array.isArray(save) ? save : {}, num = v => typeof v === 'number' && Number.isFinite(v);
  const dk = Number.isInteger(s.d) ? PLAN[s.d] : null;
  if (!dk || !num(s.x) || !num(s.z)) return null;
  const room = dk.cell(Math.floor(s.x), Math.floor(s.z));
  if (room < 0) return null;
  const segs = WALLS[s.d] || (WALLS[s.d] = wallSegments(dk)), boxes = cols?.[s.d] || [], arrive = dk.spawn[room];
  const fits = (x, z) => dk.cell(Math.floor(x), Math.floor(z)) === room && clearance(x, z, segs, boxes) >= rad - 1e-9;
  const yaw = num(s.yaw) ? s.yaw : arrive.yaw, pitch = num(s.pitch) ? Math.max(-1.35, Math.min(1.35, s.pitch)) : 0;
  if (fits(s.x, s.z)) return { d: s.d, x: s.x, z: s.z, yaw, pitch };
  for (let i = 1; i <= 20; i++) {
    const r = i * 0.05, n = Math.ceil(2 * Math.PI * r / 0.05);
    for (let k = 0; k < n; k++) {
      const a = 2 * Math.PI * k / n, x = s.x + r * Math.cos(a), z = s.z + r * Math.sin(a);
      if (fits(x, z)) return { d: s.d, x, z, yaw, pitch };
    }
  }
  return { d: s.d, x: arrive.x, z: arrive.z, yaw: arrive.yaw, pitch: 0 };
}

// ---------- Outside ----------

// The ship's axes in the catalogue's (x toward the March equinox, z toward the north celestial pole): her bow points
// where the bridge's viewscreen was looking (`yaw` round the pole, `pitch` above the equator, as js/sky.js has them),
// her deck is level with the viewscreen's horizon, and starboard is to its right. Returns { f, u, r }, unit vectors:
// a direction d in the catalogue is (d·f, d·u, d·r) in the ship's 3D space (x to the bow, y up, z to starboard).
export function shipAxes(yaw, pitch) {
  const cp = Math.cos(pitch);
  const f = [cp * Math.cos(yaw), cp * Math.sin(yaw), Math.sin(pitch)];
  let r = [f[1], -f[0], 0];
  const rl = Math.hypot(r[0], r[1]) || 1;
  r = [r[0] / rl, r[1] / rl, 0];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return { f, u, r };
}
export const toShip = ({ f, u, r }, d) => [d[0] * f[0] + d[1] * f[1] + d[2] * f[2], d[0] * u[0] + d[1] * u[1] + d[2] * u[2], d[0] * r[0] + d[1] * r[1] + d[2] * r[2]];

// Where a direction in her own space (x to the bow, y up, z to starboard) lies from her, in words: within 40 degrees of
// the bow "off the bow", more than 140 from it "astern", and between them "overhead" or "under her keel" where up or
// down is more of it than the side is, or else "to port" or "to starboard".
export function bearingOf([x, y, z]) {
  const a = Math.acos(Math.max(-1, Math.min(1, x / (Math.hypot(x, y, z) || 1)))) * 180 / Math.PI;
  if (a <= 40) return 'off the bow';
  if (a >= 140) return 'astern';
  if (Math.abs(y) > Math.abs(z)) return y > 0 ? 'overhead' : 'under her keel';
  return z > 0 ? 'to starboard' : 'to port';
}

// A star nearer her than this, in parsecs (about 2,000 AU), is drawn as a sun with a disc and glare, not a point among
// the stars: the viewscreen's rule (NEAR_PC in js/sky.js).
export const NEAR_PC = 0.01;

// A sun's disc, as a picture: solid to nine tenths of its radius and fading to nothing at its rim (the stops of a radial
// gradient, [where, how bright]), so half bright at 0.95 of it. sunDisc is how wide to draw it, `D` units off, for that
// half-bright edge to land on the sun's true angular radius `theta` (radians), as the viewscreen draws a disc; at least
// 28 units, so a far sun's disc still shows.
export const DISC = [[0, 1], [0.9, 1], [1, 0]];
export const sunDisc = (theta, D) => Math.max(28, 2 * D * Math.tan(theta) / 0.95);

// A sun's glare, by the viewscreen's own rule for it (drawSun in js/sky.js), for a sun of apparent magnitude `m` whose
// disc's radius is `theta` radians: from its light against a star at the limit, f = 10^(−0.4 (m − limit)), its glow g
// (pixels) is 0.35 × min(max(4 f^0.15, 3), 260) and 0.6 of the disc's radius more, and at a distance d from the middle the
// glare is 0.9 e^(−2.4 d/g) + 0.035 e^(−d/3g), drawn out to 5g (or 1.5 times the disc), as bright as `bright` (0 to 1,
// full for any sun). The viewscreen works in pixels at its usual 60 degree field of view; here those pixels are the
// angles they make there on a view 800 pixels tall, a PC's. So the brighter a sun looks from where she holds, the wider
// its glare: the Sun from Earth's orbit (magnitude −26.7) 7.6 degrees, Toliman from Alpha Centauri A (−18.8) 3.9.
// `glow` and `extent` in radians.
export const VS_FOCAL = 400 / Math.tan(30 * Math.PI / 180);
export function glareFor(m, theta, limit = 6.5) {
  const f = 10 ** (-0.4 * (m - limit)), disc = theta * VS_FOCAL;
  const g = 0.35 * Math.min(Math.max(4 * f ** 0.15, 3), 260) + 0.6 * disc;
  return { glow: Math.atan(g / VS_FOCAL), extent: Math.atan(Math.max(5 * g, 1.5 * disc) / VS_FOCAL), bright: Math.max(0, Math.min(1, 0.4 + Math.log10(f) / 12)) };
}

// How a star of apparent magnitude `m` is drawn out the windows, by the viewscreen's own rule (STAR_VS in js/sky.js):
// from its light against a star at the limit, f = 10^(−0.4 (m − limit)), its light (0 to 1, full from about magnitude
// 3.5) and its size in CSS pixels (a magnitude 6 star 2.3 px at a fifth of full light, Sirius 14.5 px). The limit, 6.5,
// is the viewscreen's at a field of view of 60 degrees or more, as the decks' is.
export function starLook(m, limit = 6.5) {
  const f = 10 ** (-0.4 * (m - limit));
  return { size: Math.min(30, Math.max(1.6, 2 * f ** 0.27)), light: Math.min(1, 0.16 * f ** 0.6) };
}

// What is below her at a star (its catalogue name, and { lum, temp } from the catalogue), or null: the planet whose
// orbit the bridge holds in there, at the five stars where it holds in one (HELD in js/worlds.js: Earth at Sol, Proxima b
// at Proxima Centauri), the planet its viewscreen shows. Anywhere else the bridge holds close by the star, nowhere near a
// planet, and nothing is below her. `name` as the card says it; `planet` from the planet table; `filed`, the survey's file
// on it ({ world, cls }), or null (Earth is on none); and how it is painted, as the viewscreen and the system view paint
// it: `art` by artFor and `seed` by seedOf of its name.
export function belowHer(name, star) {
  const planet = HELD[name] && planetByName(HELD[name])?.planet;
  if (!planet) return null;
  return { name: planet.name, planet, filed: worldByName(planet.name) || null, art: artFor(planet, star), seed: seedOf(planet.name) };
}
// What the survey has on file at a star for the consoles to open: its file on the planet below, or else the first world
// it files at that star (Ægir at Epsilon Eridani, on the Class J file), or null.
export const filedAt = (name, below) => below?.filed || filesForStar(name)[0] || null;

// The planet below as the viewscreen draws it, 18 degrees across (PLANET_SIZE in js/app.js), so near is she to it on its
// orbit. Its middle is 6 degrees below her horizon: below her, and still high enough to show over the bridge's window
// sills from the middle of the bridge, which stand a metre under her eye (about 8 degrees down from 7 m off). On a first
// visit it is forward of her starboard beam, 41 degrees off the bow, where the bow and starboard windows meet.
export const PLANET_ACROSS = 18 * Math.PI / 180, PLANET_DROP = 6 * Math.PI / 180;
// The planet below's middle at `a` radians off the bow, to starboard (to port below 0), a unit vector in her own space.
const spotAt = a => { const c = Math.cos(PLANET_DROP); return [c * Math.cos(a), -Math.sin(PLANET_DROP), c * Math.sin(a)]; };
export const FIRST_SPOT = spotAt(Math.atan2(0.62, 0.72));
// How much of the planet's face she sees lit, the planet the way `p` from her and her star the way `sun` (both in her own
// space): her star far beyond it lights it from the star's way, so seen at an angle d from that way, (1 - cos d) / 2.
export const litFrom = (p, sun) => { const l = Math.hypot(...sun) || 1; return (1 - (p[0] * sun[0] + p[1] * sun[1] + p[2] * sun[2]) / l) / 2; };
// Where the side windows show the planet below: from FIRST_SPOT, where the bow and side windows meet, to 100 degrees off
// the bow, a little abaft the beam, either side.
export const PLANET_ARC = [Math.atan2(0.62, 0.72), 100 * Math.PI / 180];
// Where the planet below sits, with her star the way `sun` in her own space: on her side turned away from the star, so
// she sees it at least half lit through the bridge's side windows. A first visit's spot (the Sun astern) is kept while
// it shows three quarters lit or more; otherwise it goes where along PLANET_ARC, to port or to starboard, it is most lit,
// to starboard when the two sides are alike (her star dead ahead, as on every arrival).
export function planetSpot(sun) {
  if (litFrom(FIRST_SPOT, sun) >= 0.75) return FIRST_SPOT;
  const [A, B] = PLANET_ARC, away = Math.atan2(-sun[2], -sun[0]); // straight away from the star, along her deck
  const off = a => Math.abs(Math.atan2(Math.sin(a - away), Math.cos(a - away)));
  const best = (lo, hi) => (away >= lo && away <= hi ? away : off(lo) <= off(hi) ? lo : hi);
  const stbd = spotAt(best(A, B)), port = spotAt(best(-B, -A));
  return litFrom(port, sun) > litFrom(stbd, sun) + 1e-9 ? port : stbd;
}

// The link a console opens its room by, at where she is: `href` is the room's own link, and `here` { star, home, below,
// filed } the catalogue's name for the star she holds at, whether that is Sol, belowHer's planet below (or null) and
// what the survey has on file there (filedAt, or null). The transporter beams down to the planet below where it has
// ground; the survey lab opens its file on the world filed there, and the lab grows a creature for that world where it
// can; the system view opens at her star, flown in to the planet below; and away from home, astrometrics, Earth's sky
// tonight and the radio room turn to her star. Every other room, and each of these with nothing to point at, opens as
// ever. These are the links the rooms already take from one another.
export function roomLink(id, href, { star, home, below, filed = below?.filed }) {
  const enc = encodeURIComponent, planet = below?.planet;
  if (id === 'away') return planet && standable(planet) ? `${href}#world=${enc(planet.name)}` : href;
  if (id === 'xeno') return filed && grows(filed.world) ? `${href}#world=${enc(filed.world.name)}` : href;
  if (id === 'survey') return filed ? `${href}#${enc(filed.cls.id)}` : href;
  if (id === 'system') return `${href}#star=${enc(star)}${planet ? `&planet=${enc(planet.name)}` : ''}`;
  if (id === 'astrometrics' || id === 'tonight' || id === 'radio') return home ? href : `${href}#star=${enc(star)}`;
  return href;
}

// The bridge's own start: facing Orion, the Sun behind (as js/app.js has it).
export const START_YAW = 83 * Math.PI / 180, START_PITCH = 3 * Math.PI / 180;

// What the decks take from the bridge's save (engage.v1), kept by the bridge's own rules for those fields (tidy() in
// js/app.js), so a save the bridge would mend can't stop the decks: the star she holds at, or Sol where that isn't a
// star of the catalogue's `count` (then with no offset of her own); how far off it, or null; her bow; and the log's
// entries that are entries, for a star the catalogue has. Before the catalogue is in, pass no count: any star then
// passes, and the decks ask again once it is.
export function outsideFrom(save, count = Infinity) {
  const s = save && typeof save === 'object' && !Array.isArray(save) ? save : {};
  const num = x => typeof x === 'number' && Number.isFinite(x);
  const star = i => Number.isInteger(i) && i >= 0 && i < count;
  const at = star(s.at) ? s.at : 0;
  const offset = star(s.at) && Array.isArray(s.offset) && s.offset.length === 3 && s.offset.every(num) ? s.offset : null;
  const log = Array.isArray(s.log) ? s.log.filter(e => e && star(e.star) && Array.isArray(e.sections) && e.sections.every(Array.isArray)) : [];
  return { at, offset, yaw: num(s.yaw) ? s.yaw : START_YAW, pitch: num(s.pitch) ? s.pitch : START_PITCH, log };
}

// Where she is at `now` (ms since 1970), from what the decks take of the bridge's save (`o`, outsideFrom) and its note of
// a long-haul flight under way (`f`, tidyFlight in js/voyages.js), with the bridge open or not. Until the note's time is
// up she is at warp: her bow the way the viewscreen faced as she went (toward the star), and her place halfway between
// the two stars (`mid`, parsecs from the star she left, once the stars are charted; till then, where she left), with
// `flight` the note and `left`, the ms still to go. From then on she is at the star she was bound for, holding where the
// note says the bridge holds her and facing as it will have her, with `landed` the note until the bridge, opened, writes
// the arrival into its save.
export function underWay(o, f, now, mid = null) {
  if (!f) return { ...o, flight: null, landed: null };
  const left = f.t0 + f.ms - now;
  if (left > 0) return { ...o, offset: mid || o.offset, yaw: f.bow[0], pitch: f.bow[1], flight: { ...f, left }, landed: null };
  return { ...o, at: f.to, offset: f.offset.slice(), yaw: f.yaw, pitch: f.pitch, flight: null, landed: f };
}
