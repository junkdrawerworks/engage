// The decks' plan, without a browser:  node --test test/ship.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { DECKS, PLAN, ABOARD, GRID_W, GRID_D, DOOR, planSVG, labelFor, emWidth, listed, roomSaid, readingOrder, pushOut, wallSegments, shipAxes, toShip, markerAt, facing, outsideFrom, underWay, START_YAW, START_PITCH, bearingOf, starLook, NEAR_PC, DISC, sunDisc, glareFor, belowHer, filedAt, PLANET_ACROSS, PLANET_DROP, FIRST_SPOT, PLANET_ARC, planetSpot, litFrom, roomLink, atConsole, consoleAt, settle, clearance, doorFor, standAt, FACES, yawToward, inside, seatAt, sitAt, standFrom, plateAt, directory } from '../js/ship-plan.js';
import { ROOMS } from '../js/rooms.js';
import { holdDistanceAU, SUN_RADIUS_AU } from '../js/physics.js';
import { HELD, planetByName, artFor, seedOf } from '../js/worlds.js';
import { buildCatalog } from '../js/catalog.js';

test('every room fits the grid, and no two rooms share a square', () => {
  for (const dk of PLAN) {
    let squares = 0;
    for (const r of dk.rooms) {
      assert.ok(r.x >= 1 && r.z >= 1 && r.x + r.w < GRID_W && r.z + r.d < GRID_D, `${r.name} on deck ${dk.di + 1} runs off the grid`);
      squares += r.w * r.d;
    }
    const filled = dk.grid.reduce((n, row) => n + row.filter(c => c >= 0).length, 0);
    assert.equal(filled, squares, `two rooms overlap on deck ${dk.di + 1}`);
  }
});

test('every door joins a corridor to a room along a wall they share, clear of the corners', () => {
  for (const dk of PLAN) for (const d of dk.doors) {
    const where = `the ${d.o} door at ${d.x},${d.z} on deck ${dk.di + 1}`;
    assert.ok(d.a >= 0 && d.b >= 0 && d.a !== d.b, `${where} opens onto nothing`);
    assert.equal(dk.rooms[d.corr].type, 'corr', `${where} doesn't open onto a corridor`);
    for (let k = 0; k < DOOR; k++) {
      const [a, b] = d.o === 'v' ? [dk.cell(d.x - 1, d.z + k), dk.cell(d.x, d.z + k)] : [dk.cell(d.x + k, d.z - 1), dk.cell(d.x + k, d.z)];
      assert.deepEqual([a, b], [d.a, d.b], `${where} isn't on one wall all the way across`);
    }
    // The panels slide a metre each way into pockets: the wall must run on a metre past each side.
    for (const k of [-1, DOOR]) {
      const [a, b] = d.o === 'v' ? [dk.cell(d.x - 1, d.z + k), dk.cell(d.x, d.z + k)] : [dk.cell(d.x + k, d.z - 1), dk.cell(d.x + k, d.z)];
      assert.ok(a !== b, `${where} has no wall beside it for its pocket`);
    }
  }
});

test('every room can be walked to from the lift', () => {
  for (const dk of PLAN) {
    const lift = dk.rooms.find(r => r.type === 'lift');
    const seen = new Set([lift.i]), todo = [lift.i];
    while (todo.length) {
      const i = todo.pop();
      for (const d of dk.doors) for (const [from, to] of [[d.a, d.b], [d.b, d.a]]) if (from === i && !seen.has(to)) { seen.add(to); todo.push(to); }
    }
    assert.equal(seen.size, dk.rooms.length, `deck ${dk.di + 1} has rooms no door reaches: ${dk.rooms.filter(r => !seen.has(r.i)).map(r => r.name)}`);
  }
});

test('the lift stands in the same place on every deck', () => {
  const lifts = PLAN.map(dk => dk.rooms.find(r => r.type === 'lift')).map(r => [r.x, r.z, r.w, r.d].join());
  assert.equal(new Set(lifts).size, 1);
});

test('every room off the bridge has its console aboard, once, and the helm is on the bridge', () => {
  const aboard = PLAN.flatMap(dk => dk.rooms.flatMap(r => r.aboard));
  assert.equal(new Set(aboard).size, aboard.length, 'a room has two consoles');
  assert.deepEqual([...aboard].sort(), [...ROOMS.filter(r => r.id !== 'decks').map(r => r.id), 'bridge'].sort());
  assert.equal(PLAN[ABOARD.get('bridge').deck].rooms[ABOARD.get('bridge').room].name, 'Bridge');
  assert.equal(ROOMS.find(r => r.id === 'decks').href, 'ship.html');
});

test('the console you are at is the screen you look at, in reach of its nearest point', () => {
  // The briefing room's 3.6 m wall screen, facing east, and two 1.2 m desk screens a metre apart facing east.
  const maru = { id: 'maru', x: 18.09, z: 7.5, dir: 'E', len: 3.6, wall: true, room: 3 };
  const sys = { id: 'system', x: 16.42, z: 17.4, dir: 'E', len: 1.2, wall: false, room: 7 }, sky = { ...sys, id: 'tonight', z: 19.4 };
  // Near its south end, 1.2 m from its corner and 2.2 m from its middle, looking at it: in reach of its end.
  assert.equal(consoleAt([maru], 3, 19.2, 9.7, 1.1)?.id, 'maru');
  // From across the room, 2.4 m back, facing it: a wall screen reaches 3 m; a desk's only 2.3.
  assert.equal(consoleAt([maru], 3, 20.5, 9.6, Math.PI / 2)?.id, 'maru');
  assert.equal(consoleAt([{ ...maru, wall: false }], 3, 20.5, 9.6, Math.PI / 2), null);
  // Behind it, through a wall, or looking away: none.
  assert.equal(consoleAt([maru], 3, 18, 7.5, Math.PI / 2), null);
  assert.equal(consoleAt([maru], 0, 19.2, 7.5, Math.PI / 2), null);
  assert.equal(consoleAt([maru], 3, 19.2, 7.5, -Math.PI / 2), null);
  // Of two side by side, the one whose screen the middle of the view crosses, though the other is nearer your feet.
  assert.equal(consoleAt([sys, sky], 7, 17.55, 18.15, 2.182)?.id, 'tonight');
  assert.equal(consoleAt([sys, sky], 7, 17.45, 18.45, 1.134)?.id, 'system');
  const at = atConsole(sky, 17.55, 18.15, 2.182);
  assert.ok(at.cross && at.look > 0.99 && Math.abs(at.d - 1.30) < 0.01, JSON.stringify(at));
  // Looking between them, the one most nearly ahead, though the other is nearer.
  const [a, b] = [sys, sky].map(s => atConsole(s, 17.6, 18.3, Math.PI / 2 + 0.25));
  assert.ok(!a.cross && !b.cross && a.d < b.d && b.look > a.look, JSON.stringify([a, b]));
  assert.equal(consoleAt([sys, sky], 7, 17.6, 18.3, Math.PI / 2 + 0.25)?.id, 'tonight');
});

// The prompt offered a console off the screen: 1.6 m in front of the helm and turned 66 degrees away, looking at ops and
// the windows, it still said Take the helm, on a PC and on a phone. A console is offered only while some of its screen
// is 3 degrees inside the view's edge, and once offered, to the edge itself. The helm's 1.46 m screen, from 1.6 m in
// front of its middle, spans 24.6 degrees either side; a PC's view is 84 degrees across (42 either side), and a phone's
// held upright 61 (30.5).
test('a console is offered only while its screen is on screen', () => {
  const helm = { id: 'bridge', x: 43.4, z: 11.5, dir: 'W', len: 1.462, wall: false, room: 1 }, DEG = Math.PI / 180;
  const x = helm.x - 1.6, z = helm.z, ahead = Math.atan2(-1, 0); // facing its screen, toward the bow
  const turned = (deg, half, keep = null) => [-1, 1].map(s => consoleAt([helm], 1, x, z, ahead + s * deg * DEG, { half: half * DEG, keep })?.id ?? null);
  const both = id => [id, id];
  assert.equal(atConsole(helm, x, z, ahead).seen, 0);
  assert.ok(Math.abs(atConsole(helm, x, z, ahead + 60 * DEG).seen / DEG - 35.44) < 0.05, `turned 60 degrees its screen's near end is ${atConsole(helm, x, z, ahead + 60 * DEG).seen / DEG} degrees off`);
  // A PC: turned 30 and 60 degrees either way some of the screen is in view; at 66 none of it is.
  for (const [deg, id] of [[0, 'bridge'], [30, 'bridge'], [60, 'bridge'], [66, null]]) assert.deepEqual(turned(deg, 42), both(id), `on a PC turned ${deg} degrees`);
  // A phone held upright: offered at 20 and 45, not at 60.
  for (const [deg, id] of [[20, 'bridge'], [45, 'bridge'], [60, null]]) assert.deepEqual(turned(deg, 30.5), both(id), `on a phone turned ${deg} degrees`);
  // At the edge: turned 64.5 degrees (its end 40 degrees off, inside the view's 42 but not 3 degrees in) it isn't
  // offered afresh, but the helm offered already stays offered.
  assert.deepEqual(turned(64.5, 42), both(null));
  assert.deepEqual(turned(64.5, 42, helm), both('bridge'));
  assert.deepEqual(turned(64.5, 42, { id: 'warp' }), both(null), 'another console offered kept the helm');
  // With no view given, as before: in reach and within about 70 degrees.
  assert.deepEqual([66, 72].map(deg => consoleAt([helm], 1, x, z, ahead + deg * DEG)?.id ?? null), ['bridge', null]);
});

test('you arrive in each room a step inside its door, or where it says, inside the room', () => {
  for (const dk of PLAN) dk.rooms.forEach((r, i) => {
    const s = dk.spawn[i];
    assert.equal(dk.cell(Math.floor(s.x), Math.floor(s.z)), i, `${r.name}: you arrive outside it`);
    assert.ok(Number.isFinite(s.yaw));
    if (!r.at) return;
    // Where it says, a body's width (0.3 m) clear of its walls, looking at what it says.
    assert.deepEqual([s.x, s.z], r.at, `${r.name}: you arrive somewhere else`);
    assert.ok(Math.min(s.x - r.x, r.x + r.w - s.x, s.z - r.z, r.z + r.d - s.z) >= 0.3, `${r.name}: you arrive in its wall`);
    const [fx, fz] = facing(s.yaw), [lx, lz] = r.look, d = Math.hypot(lx - s.x, lz - s.z);
    assert.ok(Math.abs(fx - (lx - s.x) / d) < 1e-9 && Math.abs(fz - (lz - s.z) / d) < 1e-9, `${r.name}: you arrive looking elsewhere`);
  });
  // The transporter room faces you toward its pads, not its console a metre off; the briefing room down its table; the
  // bridge past the captain's chair to the helm, ops and the windows, as a first visit starts (a step inside its door
  // faced the chair's back).
  const said = PLAN.flatMap(dk => dk.rooms.filter(r => r.at).map(r => r.name));
  assert.deepEqual(said.sort(), ['Bridge', 'Briefing room', 'Transporter room']);
});

test('the plans have a room for each room, each named where it fits', () => {
  for (const dk of PLAN) {
    const svg = planSVG(dk, { fur: [[1, 1, 2, 2]] });
    assert.equal(svg.match(/<g class="rm/g).length, dk.rooms.length);
    assert.match(svg, /class="me"/);
  }
  assert.doesNotMatch(planSVG(PLAN[0], { names: false }), /<text/);
  assert.match(markerAt(1, 2, 0), /^translate\(1\.00 2\.00\) rotate\(-90\.0\)$/);
});

// The plans' names are sized in CSS pixels, not metres: a PC's side column draws the sheet 344 px wide, 7.8 px to the
// metre, where names sized in metres came out at 7.4 px and numbers at 4.9 px, whatever the text size. At 7.8 px to the
// metre every name is 11 px or more (the usual text size), 12.5 at Large and 14 at Largest, and fits across its room,
// and a 390 px phone (7.3) and a 768 px tablet (15.5) the same; a number goes under a name only where it would be 9 px
// or more. On the tablet's sheet the full names come back.
test('the plans’ names are a size you can read, and fit their rooms', () => {
  const rooms = PLAN.flatMap(dk => dk.rooms);
  assert.ok(Math.abs(emWidth('Communications') - 7.84) < 0.1, 'the lettering is measured wrong');
  for (const px of [7.3, 7.8, 15.5]) for (const minPx of [11, 12.5, 14]) for (const r of rooms) {
    const { text, size, no } = labelFor(r, px, minPx), at = `${r.name} at ${px} px to the metre and ${minPx} px text:`;
    assert.ok(size * px >= minPx - 1e-9, `${at} "${text}" is written at ${(size * px).toFixed(1)} px`);
    assert.ok(emWidth(text) * size <= r.w - 0.3 + 1e-9, `${at} "${text}" is wider than the room`);
    assert.ok([r.name, r.short, r.no].includes(text));
    if (no) assert.ok(size * px * 0.66 >= 9 && 2 * size <= r.d - 0.6, `${at} its number is written where it doesn't fit`);
  }
  const full = px => rooms.filter(r => labelFor(r, px, 11).text === r.name).map(r => r.name);
  assert.ok(full(15.5).length > full(7.8).length, 'the tablet’s sheet doesn’t bring the full names back');
  for (const r of rooms) if (r.w >= 7 || r.type === 'lift') assert.ok(full(15.5).includes(r.name), `${r.name} isn't named in full on a tablet`);
  assert.ok(!labelFor(rooms[0], 7.8, 11).no, 'a number 7 px tall is written under a name');
  // As the sheet draws it: at the size chosen, on a plate inside the room.
  const svg = planSVG(PLAN[0], { px: 7.8, minPx: 14 }), comms = PLAN[0].rooms.find(r => r.name === 'Communications');
  const g = svg.match(/<g class="rm[^"]*" data-deck="0" data-room="5".*?<\/g>/)[0], name = svg.match(/<g class="names"[^>]*>.*?<g data-room="5">(.*?)<\/g>/)[1];
  assert.match(name, new RegExp(`^<text x="9" y="[\\d.]+" font-size="${Math.ceil(14 / 7.8 * 1000) / 1000}" text-anchor="middle">Comms</text>`));
  const [, x, y, w, h] = g.match(/<rect class="plate" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/).map(Number);
  assert.ok(x >= comms.x && y >= comms.z && x + w <= comms.x + comms.w && y + h <= comms.z + comms.d, 'the name’s plate runs out of its room');
});

// The marker for where you stand once covered the name of the room you stood in (the B of "Bridge" on a first visit, half
// of "Lift" in a lift on a phone): the names and numbers are drawn after it, in one group a screen reader skips, since
// each room's title already names it; each room's dark plate stays in its button, under the marker.
test('the plans’ names lie over the marker for where you stand, and aren’t read twice', () => {
  for (const dk of PLAN) {
    const svg = planSVG(dk);
    const me = svg.indexOf('<g class="me"'), names = svg.indexOf('<g class="names" aria-hidden="true">');
    assert.ok(me > 0 && names > me, `deck ${dk.di + 1}'s names are drawn under the marker`);
    assert.equal(svg.slice(0, names).match(/<text/g), null, `deck ${dk.di + 1} has a name outside the names' group`);
    assert.equal(svg.slice(names).match(/<g data-room="\d+">/g).length, dk.rooms.length, `a room on deck ${dk.di + 1} has no name`);
    assert.equal(svg.match(/<rect class="plate"/g).length, dk.rooms.length);
    for (const g of svg.match(/<g class="rm.*?<\/g>/g)) assert.match(g, /<rect class="plate"[^>]*\/><\/g>$/, 'a room’s plate isn’t in its button');
  }
});

// Each room on the plans is a button you can reach from the keyboard (they were plain groups in a picture, which takes
// no focus and whose insides a screen reader doesn't offer): tabindex 0, the role of a button, and a name that starts
// with its number and says its consoles, in reading order (the port side stern to bow, the spine and the rooms across
// it, then the starboard side); the sheet itself a group named for its deck.
test('the plans’ rooms are buttons, named and in reading order', () => {
  const named = id => (id === 'bridge' ? 'Helm' : ROOMS.find(r => r.id === id).name);
  assert.equal(listed(['A']), 'A');
  assert.equal(listed(['A', 'B']), 'A and B');
  assert.equal(listed(['A', 'B', 'C']), 'A, B and C');
  assert.equal(roomSaid(PLAN[0].rooms.find(r => r.name === 'Communications'), named), '1-06 Communications, 3 consoles: Subspace radio, First contact and Distress call');
  assert.equal(roomSaid(PLAN[0].rooms.find(r => r.name === 'Bridge'), named), '1-02 Bridge, 3 consoles: Helm, Warp scale and System view');
  assert.equal(roomSaid(PLAN[0].rooms.find(r => r.name === 'Observation lounge'), named), '1-08 Observation lounge, one console: Tonight’s sky');
  assert.equal(roomSaid(PLAN[0].rooms[0], named), '1-01 Command spine');
  assert.deepEqual(readingOrder(PLAN[0]).map(r => r.name), ['Communications', 'Lift', 'Briefing room', 'Ready room', 'Command spine', 'Bridge', 'Astrometrics', 'Observation lounge', 'Captain’s quarters']);
  assert.deepEqual(readingOrder(PLAN[2]).map(r => r.name), ['Transporter room', 'Lift', 'Fabrication', 'Engineering spine', 'Main engineering', 'Cargo bay', 'Survey lab']);
  for (const dk of PLAN) {
    const svg = planSVG(dk, { named });
    assert.match(svg, new RegExp(`^<svg class="plan" viewBox="[^"]+" role="group" aria-label="Deck ${dk.di + 1}, ${dk.name}">`));
    const gs = [...svg.matchAll(/<g class="rm[^"]*" data-deck="(\d)" data-room="(\d+)" tabindex="0" role="button"><title>([^<]+)<\/title><rect class="fl"[^>]*\/><rect class="ring"/g)];
    assert.equal(gs.length, dk.rooms.length, `deck ${dk.di + 1}'s rooms aren't all buttons with a name and a ring`);
    assert.deepEqual(gs.map(m => +m[2]), readingOrder(dk).map(r => r.i), 'the rooms are out of reading order');
    for (const [, d, i, title] of gs) {
      const r = dk.rooms[+i];
      assert.equal(+d, dk.di);
      assert.ok(title.startsWith(`${r.no} ${r.name}`), `${title} doesn't start with its number and name`);
    }
  }
});

test('a walker is held out of the walls and the furniture', () => {
  const dk = PLAN[0], segs = wallSegments(dk);
  // The command spine's port wall runs along z = 11: walk into it and stay a body's width away.
  const p = { x: 6.5, z: 11.1 };
  pushOut(p, segs, []);
  assert.ok(p.z >= 11.3 - 1e-9, `the walker went into the wall: ${p.z}`);
  const q = { x: 5, z: 13 };
  pushOut(q, segs, [[4.8, 12.8, 5.6, 13.4]]);
  assert.ok(q.x <= 4.5 + 1e-9 || q.z <= 12.5 + 1e-9 || q.z >= 13.7 - 1e-9 || q.x >= 5.9 - 1e-9, 'the walker stayed inside a table');
  // A doorway lets you through: no wall where the bridge door is.
  const r = { x: 36, z: 13 };
  pushOut(r, segs, []);
  assert.deepEqual([r.x, r.z], [36, 13]);
});

// Round things stop her round their edge: the warp core's rail, astrometrics' table, main engineering's pillars, the
// plants' pots and the arboretum's trees collided as the squares round them, so walking at the core from a corner of its
// square held her 3.2 m from its middle (1.2 m short of its rail) where head on she came to 2.35 m.
test('round things stop you as round', async () => {
  const ship = await built(), RAD = 0.3;
  const round = d => ship.decks[d].cols.filter(c => c.length > 4);
  const core = round(2).find(c => c[4] === 2.05), table = round(0).find(c => c[4] === 1.3), pillars = round(2).filter(c => c[4] === 0.55);
  assert.ok(core && table && pillars.length === 4, 'the warp core’s rail, astrometrics’ table or engineering’s pillars aren’t round');
  const segs = wallSegments(PLAN[2]);
  for (const c of [core, ...pillars, table]) {
    const cx = (c[0] + c[2]) / 2, cz = (c[1] + c[3]) / 2, at = a => ({ x: cx + Math.cos(a) * (c[4] + 0.1), z: cz + Math.sin(a) * (c[4] + 0.1) });
    for (const a of [Math.PI / 4, 3 * Math.PI / 4, -Math.PI / 4, 0]) {
      const p = at(a);
      pushOut(p, new Map(), [c], RAD);
      const d = Math.hypot(p.x - cx, p.z - cz);
      assert.ok(Math.abs(d - (c[4] + RAD)) < 0.01, `pushed out of a round thing ${c[4]} m across its middle at ${(a * 180 / Math.PI).toFixed(0)} degrees, she stood ${d.toFixed(2)} m from it`);
      assert.ok(Math.abs(clearance(p.x, p.z, new Map(), [c]) - RAD) < 0.01 && !inside(p.x, p.z, c));
    }
  }
  // Walking at the core from a corner of its square, on the deck itself: she comes to its rail.
  const p = { x: 35 - 2.2, z: 13 - 2.2 }, dk = PLAN[2], { cols } = ship.decks[2];
  for (let i = 0; i < 200; i++) { p.x += 0.02; p.z += 0.02; pushOut(p, segs, cols, RAD); }
  assert.ok(Math.hypot(p.x - 35, p.z - 13) < 2.05 + RAD + 0.02, `walking at the warp core from a corner held her ${Math.hypot(p.x - 35, p.z - 13).toFixed(2)} m from its middle`);
  // The plans draw them round.
  assert.match(planSVG(dk, { fur: cols }), /a2\.05 2\.05 0 1 0 4\.1 0/);
});

// Walking into a round thing never leaves her stuck. Round, the ready room's plant pushed her out along its radius,
// toward the bridge's wall, where the couch's end beside it pushed her back: running (or walking at a slow frame rate)
// along the couch, she came to the one spot in the 0.44 m gap between them where those pushes and the wall's undo every
// step, and no key moved her again. From every clear spot within 1.6 m of every round thing's edge, she walks 2 m 24
// ways as step() in js/ship.js does (steps of up to 0.12 m, each pushed out of the walls and the furniture and undone if
// it would leave the hull), in the steps a run or a slow frame makes; then a few short steps some way take her off.
test('walking into a round thing never leaves her stuck', async () => {
  const ship = await built(), RAD = 0.3, G = 0.2, stuck = [];
  for (const dk of PLAN) {
    const { segs, cols } = ship.decks[dk.di];
    const sub = (p, dx, dz) => { const ox = p.x, oz = p.z; p.x += dx; p.z += dz; pushOut(p, segs, cols, RAD); if (dk.cell(Math.floor(p.x), Math.floor(p.z)) < 0) { p.x = ox; p.z = oz; } };
    const free = p => Array.from({ length: 16 }, (_, k) => k * Math.PI / 8).some(a => { const q = { ...p }; for (let i = 0; i < 4; i++) sub(q, Math.cos(a) * 0.053, Math.sin(a) * 0.053); return Math.hypot(q.x - p.x, q.z - p.z) > 0.05; });
    for (const c of cols.filter(c => c.length > 4)) {
      const cx = (c[0] + c[2]) / 2, cz = (c[1] + c[3]) / 2, R = c[4] + RAD + 1.6;
      for (let x = cx - R; x <= cx + R; x += G) for (let z = cz - R; z <= cz + R; z += G) {
        if (Math.hypot(x - cx, z - cz) > R || dk.cell(Math.floor(x), Math.floor(z)) < 0 || clearance(x, z, segs, cols) < RAD) continue;
        for (const st of [0.09, 0.1067, 0.12]) for (let k = 0; k < 24; k++) {
          const a = k * Math.PI / 12, p = { x, z };
          for (let i = 0; i < Math.ceil(2 / st); i++) sub(p, Math.cos(a) * st, Math.sin(a) * st);
          if (!free(p) && stuck.length < 5) stuck.push(`deck ${dk.di + 1}, ${dk.rooms[dk.cell(Math.floor(p.x), Math.floor(p.z))].name}: walking ${k * 15} degrees from ${x.toFixed(1)}, ${z.toFixed(1)} left her stuck at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
        }
      }
    }
  }
  assert.deepEqual(stuck, []);
});

// The captain's chair and the lounge's couches are seats: offered from behind or beside them as well as in front,
// within 0.9 m of the box each stands in and looked at; she sits in the chair's middle, along a couch where she came to
// it, facing the way it faces, and stands up 0.9 m behind it, clear of it.
test('a seat is offered from behind it, and she sits facing its way', async () => {
  const ship = await built(), seats = ship.decks[0].seats, chair = seats.find(s => s.id === 'captain');
  assert.deepEqual(seats.map(s => s.id), ['captain', 'lounge-1', 'lounge-2', 'lounge-3']);
  const bridge = chair.room, bow = yawToward(1, 0);
  assert.equal(seatAt(seats, bridge, 38.5, 13, bow)?.id, 'captain', 'behind the captain’s chair, facing it');
  assert.equal(seatAt(seats, bridge, 39.5, 14.1, yawToward(0, -1))?.id, 'captain', 'beside it, facing it');
  assert.equal(seatAt(seats, bridge, 38.5, 13, -bow), null, 'behind it, facing away');
  assert.equal(seatAt(seats, bridge, 37.4, 13.3, bow), null, 'where a first visit starts, 1.7 m behind it');
  assert.equal(seatAt(seats, bridge + 1, 38.5, 13, bow), null, 'from another room');
  assert.deepEqual(sitAt(chair, 38.5, 13.3), { x: 39.5, z: 13, yaw: bow });
  const couch = seats[1], at = sitAt(couch, 21.5, 18.4);
  assert.deepEqual([at.x, at.z], [20.6, 19.5], 'she doesn’t sit along the couch where she came to it, as far as it seats one');
  const up = standFrom(chair, 39.5, 13), cols = ship.decks[0].cols, segs = wallSegments(PLAN[0]);
  assert.ok(Math.abs(up.x - 38.6) < 1e-9 && up.z === 13 && clearance(up.x, up.z, segs, cols) >= 0.3, `stood up from the chair at ${JSON.stringify(up)}`);
  const off = standFrom(couch, at.x, at.z);
  assert.ok(clearance(off.x, off.z, segs, cols) >= 0.3 && PLAN[0].cell(Math.floor(off.x), Math.floor(off.z)) === couch.room, `stood up from a couch at ${JSON.stringify(off)}`);
});

// The ship built for real from js/ship-build.js with three.js, no page, once, for the tests that need its furniture.
let builtShip = null;
async function built() {
  if (builtShip) return builtShip;
  const ctx = { exports: {}, module: {} };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('../js/three.min.js', import.meta.url), 'utf8'), ctx);
  const THREE = ctx.exports, { buildShip } = await import('../js/ship-build.js'), M = () => new THREE.MeshBasicMaterial();
  return (builtShip = buildShip(THREE, new THREE.Scene(), { screen: M, station: M, sign: M, dot: null, plasma: new THREE.Texture() }));
}

// A saved spot inside the furniture (a stale save, or any save once a seat or a console moves) walked her through its
// wall into the next room, or held her fast. On load it is settled: kept where a body fits, else the nearest spot
// within a metre in the same room where one does, else that room's arrival spot.
// Stepping out of a lift you faced a blank wall, and only the room's badge said which deck it was. Across the spine from
// each lift's doors a plate says, and lists the deck's rooms each way along the spine, from the plan.
test('a deck plate hangs across from each lift, and lists the deck’s rooms each way', async () => {
  const ship = await built();
  assert.deepEqual(PLAN.map(plateAt), [{ x: 16, z: 15, nz: -1 }, { x: 20, z: 15, nz: -1 }, { x: 16, z: 15, nz: -1 }]);
  for (const dk of PLAN) {
    const p = plateAt(dk), spine = dk.rooms.findIndex(r => r.type === 'corr'), at = `deck ${dk.di + 1}'s plate`;
    // Its housing, 3.3 m wide, is on the spine's own wall all the way across: no door, no window, clear of every door's
    // pockets and of the spine's posts, and nothing that opens a room or a page is within it.
    const [x0, x1] = [p.x - 1.65, p.x + 1.65];
    for (let x = Math.floor(x0); x < Math.ceil(x1); x++) {
      const e = dk.edges.find(e => e.o === 'h' && e.z === p.z && e.x === x);
      assert.ok(e && !e.dr && !e.win && [e.a, e.b].includes(spine) && !e.ext, `${at} hangs over a door, a window or no wall at x ${x}`);
    }
    for (const d of dk.doors) assert.ok(!(d.o === 'h' && d.z === p.z && x1 > d.x - 1 && x0 < d.x + DOOR + 1), `${at} is over the pockets of ${dk.rooms[d.room].name}'s door`);
    const posts = ship.decks[dk.di].cols.filter(c => Math.abs((c[1] + c[3]) / 2 - p.z) < 0.2 && c[2] > x0 && c[0] < x1);
    assert.deepEqual(posts, [], `${at} runs into the spine's posts`);
    for (const s of [...ship.decks[dk.di].stations, ...ship.decks[dk.di].links]) assert.ok(!(Math.abs(s.z - p.z) < 1 && s.x > x0 - 1 && s.x < x1 + 1), `${at} is by ${s.id}'s screen`);
    // Its face is where the plan says, facing the lift's doors.
    const face = ship.decks[dk.di].plate;
    face.updateMatrixWorld(true);
    const n = Array.from(face.getWorldDirection(face.position.clone()).toArray(), v => Math.round(v * 1000) / 1000 + 0); // three.js runs in a context of its own
    assert.deepEqual([face.position.x, face.position.z, n], [p.x, p.z + p.nz * 0.031, [0, 0, p.nz]], `${at}'s face isn't at its spot, facing the lift`);
    // Every room off the spine but the lift, once; those forward of the plate to its left as she faces it, nearest first.
    const dir = directory(dk), listedHere = [...dir.left, ...dir.right].map(r => r.name).sort();
    assert.deepEqual(listedHere, dk.rooms.filter(r => r.type !== 'corr' && r.type !== 'lift').map(r => r.name).sort(), `${at} doesn't list every room once`);
    assert.deepEqual([dir.deck, dir.name], [dk.di + 1, dk.name]);
    // The plate has room for five rows a side (decks 1 and 2 fill one side): a sixth would be left off it, not squeezed in.
    assert.ok(dir.left.length <= 5 && dir.right.length <= 5, `${at} lists more rooms on one side than it has rows for`);
  }
  assert.deepEqual(directory(PLAN[0]), {
    deck: 1, name: 'Command',
    left: [['1-04', 'Briefing room'], ['1-08', 'Observation lounge'], ['1-03', 'Ready room'], ['1-09', 'Captain’s quarters'], ['1-02', 'Bridge']].map(([no, name]) => ({ no, name })),
    right: [['1-07', 'Astrometrics'], ['1-06', 'Communications']].map(([no, name]) => ({ no, name })),
  });
  assert.deepEqual(directory(PLAN[1]).left.map(r => r.name), ['Crew cabin C', 'Arboretum', 'Medbay', 'Mess hall', 'Gym']);
  assert.deepEqual(directory(PLAN[1]).right.map(r => r.name), ['Crew cabin E', 'Crew cabin B', 'Crew cabin D', 'Crew cabin A']);
  assert.deepEqual(directory(PLAN[2]).left.map(r => r.name), ['Fabrication', 'Survey lab', 'Main engineering']);
  assert.deepEqual(directory(PLAN[2]).right.map(r => r.name), ['Cargo bay', 'Transporter room']);
  // A plate on the port wall, facing +z, would have the bow to its right.
  const port = directory(PLAN[0], { x: 16, z: 11, nz: 1 });
  assert.deepEqual([port.left.map(r => r.name), port.right.length], [['Astrometrics', 'Communications'], 5]);
});

// The arboretum's trees reached through its walls, one 5 cm into the spine (through the deck plate there), one 30 cm out
// through the starboard windows. Every round thing aboard (a pot, a tree's crown, a pillar, a ring) stays in its room:
// each corner of it, at its widest, in the room its middle is in. (Screens, signs and the doors' panels, flat or boxed,
// sit on the walls or slide into them by design.)
test('nothing round aboard reaches through a wall', async () => {
  const ship = await built();
  for (const dk of PLAN) {
    for (const o of ship.decks[dk.di].grp.children) {
      if (!o.isMesh || ['BufferGeometry', 'PlaneGeometry', 'BoxGeometry'].includes(o.geometry.type)) continue;
      o.updateMatrixWorld(true);
      const pa = o.geometry.attributes.position, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity], v = o.position.clone();
      for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); lo[0] = Math.min(lo[0], v.x); lo[1] = Math.min(lo[1], v.z); hi[0] = Math.max(hi[0], v.x); hi[1] = Math.max(hi[1], v.z); }
      const mx = (lo[0] + hi[0]) / 2, mz = (lo[1] + hi[1]) / 2, room = dk.cell(Math.floor(mx), Math.floor(mz));
      const out = [[lo[0], lo[1]], [hi[0], lo[1]], [lo[0], hi[1]], [hi[0], hi[1]], [mx, lo[1]], [mx, hi[1]], [lo[0], mz], [hi[0], mz]].filter(([x, z]) => dk.cell(Math.floor(x), Math.floor(z)) !== room);
      assert.deepEqual(out, [], `deck ${dk.di + 1}: something round (${o.geometry.type}) in ${dk.rooms[room]?.name} at ${mx.toFixed(2)}, ${mz.toFixed(2)} reaches through a wall`);
    }
  }
});

// A door opens for someone coming to it, and stays open while she stands in its doorway: every door opened for anyone
// within 2.7 m of its middle, so standing in a spine opened the doors on both sides of it, and a door she never walked
// through opened behind her on every arrival from the plans.
test('a door opens for someone coming to it', () => {
  const ready = PLAN[0].doors.find(d => PLAN[0].rooms[d.room].name === 'Ready room'); // on the line z = 11, its middle x = 32
  const bridge = PLAN[0].doors.find(d => PLAN[0].rooms[d.room].name === 'Bridge'); // on the line x = 36, its middle z = 13
  assert.deepEqual([ready.o, ready.cx, ready.cz, bridge.o, bridge.cx, bridge.cz], ['h', 32, 11, 'v', 36, 13]);
  const at = (dr, x, z, dx, dz) => { const w = doorFor(dr, x, z, dx, dz); return [w.near, w.doorway, w.coming]; };
  assert.deepEqual(at(ready, 32, 13), [true, false, false], 'standing 2 m off it');
  assert.deepEqual(at(ready, 32, 13, 0, -0.05), [true, false, true], 'walking at it');
  assert.deepEqual(at(ready, 32, 9, 0, 0.05), [true, false, true], 'walking at it from the room');
  assert.deepEqual(at(ready, 32, 13, 0, 0.05), [true, false, false], 'walking away from it');
  assert.deepEqual(at(ready, 32, 13, 0.05, 0), [true, false, false], 'walking past it');
  assert.deepEqual(at(ready, 31, 13, 0.05, -0.02), [true, false, false], 'heading for the wall past it: across its line 4 m on');
  assert.deepEqual(at(ready, 33, 12.5, -0.03, -0.03), [true, false, true], 'coming to it slantwise');
  assert.deepEqual(at(ready, 32.5, 11.4), [true, true, false], 'standing in its doorway');
  assert.deepEqual(at(ready, 32, 13.3, 0, -0.05), [false, false, false], 'more than 2.2 m off its line');
  assert.deepEqual(at(ready, 33.4, 12, 0, -0.05), [false, false, false], 'more than 1.3 m along its line from its middle');
  assert.deepEqual(at(bridge, 34.5, 13.2, 0.05, 0), [true, false, true], 'walking at a door across the spine’s end');
  assert.deepEqual(at(bridge, 37.4, 13.3), [true, false, false], 'where the bridge’s arrival stands');
  // Coming, how far she has to go before it must be open (0.8 m off its line), and her step toward it.
  const w = doorFor(ready, 32, 13, 0, -0.05);
  assert.ok(Math.abs(w.left - 1.2) < 1e-9 && Math.abs(w.toward - 0.05) < 1e-9);
});

test('a saved spot is settled where she fits', async () => {
  const cols = (await built()).decks.map(dk => dk.cols), segs = PLAN.map(wallSegments);
  const room = s => PLAN[s.d].rooms[PLAN[s.d].cell(Math.floor(s.x), Math.floor(s.z))]?.name;
  const clear = s => clearance(s.x, s.z, segs[s.d], cols[s.d]);
  // Inside The long way home's desk in the ready room: beside it, in the ready room, facing as she was.
  const desk = settle({ d: 0, x: 28.42, z: 9.4, yaw: 1.2, pitch: 0.2 }, cols);
  assert.equal(room(desk), 'Ready room');
  assert.ok(clear(desk) >= 0.3 - 1e-9 && Math.hypot(desk.x - 28.42, desk.z - 9.4) <= 1, `the desk's spot settled at ${JSON.stringify(desk)}, ${clear(desk).toFixed(3)} m clear`);
  assert.deepEqual([desk.yaw, desk.pitch], [1.2, 0.2]);
  // The middle of astrometrics' round table, 1.3 m in from its edge: the room's arrival spot, facing the table.
  const table = settle({ d: 0, x: 10, z: 18.5, yaw: 0, pitch: 0.3 }, cols);
  assert.equal(room(table), 'Astrometrics');
  assert.deepEqual(table, { d: 0, ...PLAN[0].spawn[6], pitch: 0 });
  // On the transporter's platform, a raised floor she stands on: kept as it is, so coming back finds her on the pad.
  assert.deepEqual(settle({ d: 2, x: 9, z: 6.2, yaw: 0, pitch: 0.3 }, cols), { d: 2, x: 9, z: 6.2, yaw: 0, pitch: 0.3 });
  // On a wall line: just inside the room whose square it is in.
  const wall = settle({ d: 0, x: 14, z: 9, yaw: 0, pitch: 0 }, cols);
  assert.equal(room(wall), 'Lift');
  assert.ok(Math.abs(wall.x - 14.3) < 0.01 && wall.z === 9, JSON.stringify(wall));
  // A spot where she fits is kept as it was, the pitch held to what the mouse can look and a yaw that isn't a number
  // the room's arrival one.
  assert.deepEqual(settle({ d: 0, x: 37.4, z: 13.3, yaw: 2, pitch: 3.1 }, cols), { d: 0, x: 37.4, z: 13.3, yaw: 2, pitch: 1.35 });
  assert.deepEqual(settle({ d: 0, x: 37.4, z: 13.3, yaw: 'x', pitch: -9 }, cols), { d: 0, x: 37.4, z: 13.3, yaw: PLAN[0].spawn[1].yaw, pitch: -1.35 });
  assert.equal(settle({ d: 0, x: 37.4, z: 13.3, yaw: 2, pitch: NaN }, cols).pitch, 0);
  // Not a spot in a room aboard: off the grid, between rooms, not a number, no such deck, or no save at all.
  for (const s of [{ d: 0, x: 99, z: 9 }, { d: 0, x: 2, z: 2 }, { d: 0, x: NaN, z: 9 }, { d: 0, x: 10, z: Infinity }, { d: 7, x: 10, z: 13 }, { d: 0.5, x: 10, z: 13 }, { x: 10, z: 13 }, null, 'x', [], 42]) assert.equal(settle(s, cols), null, JSON.stringify(s));
  // Every room's arrival spot fits, and is kept as it is.
  for (const dk of PLAN) dk.spawn.forEach((a, i) => assert.deepEqual(settle({ d: dk.di, ...a, pitch: 0 }, cols), { d: dk.di, ...a, pitch: 0 }, `${dk.rooms[i].name}'s arrival spot moved`));
});

// The deck plans show where each console is (they were drawn as plain furniture, and most stand in rooms named for
// something else): each a short amber bar on its front edge, inside its room, and a button after all the rooms, named
// for its room ("Warp scale console"), in the rooms' reading order. Picked, you stand in front of it, facing its
// middle: in its room, clear of the walls and the furniture (its chair among it), in its reach, and it the console
// offered there, on a phone held upright as on a PC; square to it where nothing stands in the way.
test('every console is on the plans, with a place to stand in front of it', async () => {
  const ship = await built(), segs = PLAN.map(wallSegments), name = id => (id === 'bridge' ? 'Helm' : ROOMS.find(r => r.id === id).name);
  const same = (a, b) => Math.abs(Math.sin(a - b)) < 1e-9 && Math.cos(a - b) > 0; // two yaws the same way
  for (const dk of PLAN) {
    const { stations, cols } = ship.decks[dk.di], consoles = stations.map(({ mesh, ...st }, k) => ({ ...st, k, name: name(st.id) }));
    const svg = planSVG(dk, { consoles });
    const cs = [...svg.matchAll(/<g class="cn" data-deck="(\d)" data-console="(\d+)" tabindex="0" role="button"><title>([^<]+)<\/title><rect class="hit" ([^/]+)\/><rect class="bar" ([^/]+)\/><\/g>/g)];
    assert.equal(cs.length, stations.length, `deck ${dk.di + 1}'s consoles aren't all buttons with a bar`);
    if (stations.length) assert.ok(svg.indexOf('<g class="cn"') > svg.lastIndexOf('<g class="rm'), 'a console comes before a room');
    const order = readingOrder(dk).map(r => r.i);
    assert.deepEqual(cs.map(m => stations[+m[2]].room), [...cs.map(m => stations[+m[2]].room)].sort((a, b) => order.indexOf(a) - order.indexOf(b)), 'the consoles are out of the rooms’ reading order');
    for (const [, d, k, title, , bar] of cs) {
      const st = stations[+k], r = dk.rooms[st.room], at = `${title} on deck ${dk.di + 1}`;
      assert.equal(+d, dk.di);
      assert.equal(title, `${name(st.id)} console`);
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map(a => +bar.match(new RegExp(`${a}="([\\d.]+)"`))[1]);
      assert.ok(x >= r.x && y >= r.z && x + w <= r.x + r.w && y + h <= r.z + r.d, `${at}'s bar runs out of ${r.name}`);
      assert.ok(Math.abs(Math.max(w, h) - st.len) < 0.02 && Math.min(w, h) <= 0.3 + 1e-9, `${at}'s bar is ${w} x ${h} m for a screen ${st.len} m wide`);
      const spot = standAt(st, stations, dk, segs[dk.di], cols);
      assert.ok(spot, `nowhere to stand at ${at}`);
      assert.equal(dk.cell(Math.floor(spot.x), Math.floor(spot.z)), st.room, `${at}'s spot is outside ${r.name}`);
      assert.ok(clearance(spot.x, spot.z, segs[dk.di], cols) >= 0.3, `${at}'s spot is in the furniture or a wall`);
      assert.ok(same(spot.yaw, yawToward(st.x - spot.x, st.z - spot.z)), `${at}'s spot doesn't face its middle`);
      assert.ok(spot.out >= 0.9 - 1e-9 && spot.out <= (st.wall ? 2.8 : 1.6), `${at}'s spot is ${spot.out.toFixed(2)} m out`);
      for (const half of [Math.PI / 6, Math.atan(Math.tan(42 * Math.PI / 180))]) assert.equal(consoleAt(stations, st.room, spot.x, spot.z, spot.yaw, { half }), st, `${at} isn't offered from its spot`);
      assert.ok(atConsole(st, spot.x, spot.z, spot.yaw).cross, `the middle of the view doesn't cross ${at}'s screen from its spot`);
    }
  }
  // Square to every desk but the Kobayashi Maru's wall, whose long table and its chairs stand before it.
  for (const dk of PLAN) for (const st of ship.decks[dk.di].stations) {
    const spot = standAt(st, ship.decks[dk.di].stations, dk, segs[dk.di], ship.decks[dk.di].cols);
    if (!st.wall) assert.ok(same(spot.yaw, yawToward(-FACES[st.dir][0], -FACES[st.dir][1])), `${st.id}'s spot isn't square to it`);
    // A PC's view (42 degrees each side at 1280 x 800) holds the whole of each desk's screen: main engineering's, 2.6 m
    // wide, ran off both sides from 1.2 m. (The Prime Directive's briefing table stands 1.05 m in front of its desk.)
    if (!st.wall && st.id !== 'directive') {
      const [ax, az] = [-FACES[st.dir][1], FACES[st.dir][0]], ends = [1, -1].map(k => [st.x + ax * k * st.len / 2, st.z + az * k * st.len / 2]);
      const off = Math.max(...ends.map(([x, z]) => { const a = yawToward(x - spot.x, z - spot.z) - spot.yaw; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); }));
      assert.ok(off <= 40.5 * Math.PI / 180, `${st.id}'s screen runs ${(off * 180 / Math.PI).toFixed(1)} degrees off the middle of the view from its spot`);
    }
  }
  // Behind a chair: subspace radio's chair stands 0.85 m in front of its desk, so she stands beyond it.
  const comms = ship.decks[0].stations.find(s => s.id === 'radio'), at = standAt(comms, ship.decks[0].stations, PLAN[0], segs[0], ship.decks[0].cols);
  assert.ok(at.out > 1.35, `subspace radio's spot is ${at.out.toFixed(2)} m out, in its chair`);
  // Nowhere fits: null.
  assert.equal(standAt(comms, ship.decks[0].stations, PLAN[0], segs[0], [[0, 0, 48, 27]]), null);
});

test('her bow points where the viewscreen looks, and her axes are square', () => {
  const ax = shipAxes(1.2, 0.3);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const [a, b] of [['f', 'u'], ['f', 'r'], ['u', 'r']]) assert.ok(Math.abs(dot(ax[a], ax[b])) < 1e-12, `${a} and ${b} aren't square`);
  for (const k of ['f', 'u', 'r']) assert.ok(Math.abs(dot(ax[k], ax[k]) - 1) < 1e-12);
  assert.deepEqual(toShip(ax, ax.f).map(v => +v.toFixed(12)), [1, 0, 0]);
  assert.ok(ax.u[2] > 0, 'up is not toward the celestial north');
  assert.equal(DECKS.length, 3);
});

// The bridge mends a damaged save (tidy() in js/app.js) and carries on; the decks read the same save by the same rules,
// so what the bridge carries on with can't stop them.
test('the decks read the bridge’s save by the bridge’s rules', () => {
  const entry = (star, more = {}) => ({ star, stardate: 79123.4, sections: [['Arrived', 'Proxima Centauri']], ...more });
  // No save, or something that isn't one: Sol, the bridge's start, an empty log.
  for (const s of [null, undefined, 'x', 42, [], [entry(5)]]) assert.deepEqual(outsideFrom(s, 100), { at: 0, offset: null, yaw: START_YAW, pitch: START_PITCH, log: [] }, `the save ${JSON.stringify(s)}`);
  // A good save comes through whole.
  const good = { at: 7, offset: [0.1, -0.2, 0.3], yaw: 1.2, pitch: -0.4, log: [entry(7), entry(3)] };
  assert.deepEqual(outsideFrom(good, 100), { at: 7, offset: [0.1, -0.2, 0.3], yaw: 1.2, pitch: -0.4, log: good.log });
  // The log keeps only entries, for a star the catalogue has: no null (which stopped the decks dead), no junk.
  assert.deepEqual(outsideFrom({ log: [null] }, 100).log, []);
  const junk = ['x', 42, { star: 'Vega' }, { star: 3 }, { star: -1, sections: [] }, { star: 2.5, sections: [] }, { star: 3, sections: 'x' }, { star: 3, sections: ['x'] }, entry(150), true, 0];
  assert.deepEqual(outsideFrom({ log: [...junk, entry(3)] }, 100).log, [entry(3)]);
  assert.deepEqual(outsideFrom({ log: 'lots' }, 100).log, []);
  // A star she can't be at puts her back at Sol with no offset of her own: past the catalogue's end, negative, not a
  // whole number, not a number, or missing.
  for (const at of [100, 999999, -3, 2.5, '7', null, NaN, undefined]) {
    const o = outsideFrom({ at, offset: [1, 2, 3], yaw: 0.5 }, 100);
    assert.deepEqual([o.at, o.offset, o.yaw], [0, null, 0.5], `at ${at}`);
  }
  assert.equal(outsideFrom({ at: 99 }, 100).at, 99);
  // Before the catalogue is in, any star passes; once it is, one past its end doesn't.
  assert.equal(outsideFrom({ at: 999999 }).at, 999999);
  assert.deepEqual(outsideFrom({ log: [entry(999999)] }).log, [entry(999999)]);
  // A bow or an offset that isn't numbers: the bridge's start, and no offset.
  const bad = outsideFrom({ at: 7, offset: [0, 'x', 0], yaw: 'north', pitch: Infinity }, 100);
  assert.deepEqual([bad.offset, bad.yaw, bad.pitch], [null, START_YAW, START_PITCH]);
  assert.equal(outsideFrom({ at: 7, offset: [0, 0] }, 100).offset, null);
});

// A long-haul flight (Bridge settings) takes minutes, and the decks may be open while the bridge isn't: where she is
// comes from the bridge's note of the flight and the clock.
test('the decks have her at warp while a long-haul flight goes on, and at her new star once its time is up', () => {
  const o = { at: 0, offset: [0.1, 0, 0], yaw: 1, pitch: 0.2, log: [] };
  const f = { from: 0, to: 7, t0: 1000, ms: 180000, warp: 9, bow: [2.5, -0.3], offset: [0, 0, -4e-6], yaw: 2.4, pitch: -0.1 };
  // No flight: as the save has her.
  assert.deepEqual(underWay(o, null, 5000), { ...o, flight: null, landed: null });
  // Under way: still from her star, her bow toward the one she is bound for, halfway between them once charted.
  const going = underWay(o, f, 61000, [1, 2, 3]);
  assert.deepEqual([going.at, going.offset, going.yaw, going.pitch, going.flight.left, going.landed], [0, [1, 2, 3], 2.5, -0.3, 120000, null]);
  assert.deepEqual(underWay(o, f, 61000).offset, [0.1, 0, 0], 'before the stars are charted, where she left');
  // A moment before the end, still at warp; at the end, holding at the star as the note says the bridge holds her.
  assert.ok(underWay(o, f, 180999).flight);
  const there = underWay(o, f, 181000, [1, 2, 3]);
  assert.deepEqual([there.at, there.offset, there.yaw, there.pitch, there.flight, there.landed], [7, [0, 0, -4e-6], 2.4, -0.1, null, f]);
  assert.notEqual(there.offset, f.offset, 'the note’s own offset was handed out');
});

test('where her star is, in words', () => {
  const at = (deg, up = 0, side = 1) => { const a = deg * Math.PI / 180, s = Math.sin(a); return [Math.cos(a), s * up, s * side]; };
  assert.equal(bearingOf([1, 0, 0]), 'off the bow');
  assert.equal(bearingOf(at(39)), 'off the bow');
  assert.equal(bearingOf(at(41)), 'to starboard');
  assert.equal(bearingOf(at(90, 0, -1)), 'to port');
  assert.equal(bearingOf(at(139, 0, -1)), 'to port');
  assert.equal(bearingOf(at(141)), 'astern');
  assert.equal(bearingOf([-1, 0, 0]), 'astern');
  assert.equal(bearingOf([-2, 0.1, 0.1]), 'astern'); // not a unit vector
  assert.equal(bearingOf(at(90, 0.8, 0.6)), 'overhead');
  assert.equal(bearingOf(at(70, -0.8, 0.6)), 'under her keel');
  assert.equal(bearingOf(at(90, 0.6, -0.8)), 'to port');
});

// The stars out the windows are drawn as the viewscreen draws them (STAR_VS in js/sky.js), so Orion reads the same from
// the decks as on the bridge: Sirius, Betelgeuse and Rigel stand out, and a magnitude 6 star is a faint point.
test('the stars outside are as bright and as big as on the viewscreen', () => {
  for (const [m, size] of [[-1.46, 14.5], [0, 10.1], [3, 4.8], [6, 2.3]]) assert.ok(Math.abs(starLook(m).size - size) <= 0.1, `a magnitude ${m} star is ${starLook(m).size.toFixed(2)} px`);
  assert.equal(starLook(3).light, 1);
  assert.equal(starLook(-1.46).light, 1);
  assert.ok(Math.abs(starLook(6).light - 0.21) < 0.005, `a magnitude 6 star is at ${starLook(6).light.toFixed(3)} of full light`);
  // The faintest drawn (magnitude 7) is smaller and dimmer still, and nothing is drawn under the viewscreen's 1.6 px or
  // over its 30.
  assert.ok(starLook(7).light < starLook(6).light && starLook(7).size < starLook(6).size);
  assert.equal(starLook(12).size, 1.6);
  assert.equal(starLook(-27).size, 30);
  // And a star is a sun, with a disc and glare, as near as it is on the viewscreen.
  assert.equal(NEAR_PC, Number(readFileSync(new URL('../js/sky.js', import.meta.url), 'utf8').match(/const NEAR_PC = ([\d.]+)/)[1]));
});

// The bridge holds at an ordinary star where its disc is 1.25 degrees in radius (holdDistanceAU in js/physics.js): Vega's
// is then 2.5 degrees across out the windows, as on the viewscreen. The decks once drew it at about half that.
test('a sun’s disc is drawn as wide as it really looks', () => {
  // Where the disc's picture is half bright, as a share of its radius, from its own gradient.
  let half = 1;
  for (let k = 1; k < DISC.length; k++) {
    const [r0, a0] = DISC[k - 1], [r1, a1] = DISC[k];
    if (a0 >= 0.5 && a1 < 0.5) { half = r0 + (r1 - r0) * (a0 - 0.5) / (a0 - a1); break; }
  }
  const D = 4500, radius = 2.4, theta = radius * SUN_RADIUS_AU / holdDistanceAU(radius);
  assert.ok(Math.abs(theta - 1.25 * Math.PI / 180) < 1e-4);
  const drawn = sunDisc(theta, D) * half, truly = 2 * D * Math.tan(theta);
  assert.ok(Math.abs(drawn / truly - 1) < 0.1, `Vega's disc is drawn ${(drawn / truly).toFixed(2)} times its true width`);
  // A sun far off still shows a disc.
  assert.equal(sunDisc(1e-6, D), 28);
});

// A sun's glare is as wide as it is bright from where she holds, by the viewscreen's rule (drawSun in js/sky.js). It kept
// one size whatever the sun, so the Sun from Earth's orbit, dead ahead after a flight home, read as one more bright star.
test('a sun’s glare is as wide as it is bright', () => {
  const D = Math.PI / 180, sunAt1AU = glareFor(4.83 + 5 * Math.log10(1 / 206264.8 / 10), 0.00465);
  assert.ok(Math.abs(sunAt1AU.glow / D - 7.64) < 0.01 && sunAt1AU.bright === 1, `the Sun from Earth’s orbit has a glare of ${(sunAt1AU.glow / D).toFixed(2)} degrees`);
  assert.ok(Math.abs(Math.tan(sunAt1AU.extent) / Math.tan(sunAt1AU.glow) - 5) < 1e-9, 'the glare isn’t drawn out to five glows');
  // Toliman from Alpha Centauri A: about half as wide. A star as bright as Vega from Earth: a fraction of a degree, dimmer.
  const toliman = glareFor(-18.8, 1.6e-4), vega = glareFor(0, 1e-8);
  assert.ok(Math.abs(toliman.glow / D - 3.85) < 0.05, `Toliman’s glare is ${(toliman.glow / D).toFixed(2)} degrees`);
  assert.ok(vega.glow / D < 0.3 && vega.bright < 0.7);
  // Brighter is never narrower, up to where the viewscreen's glare stops growing (magnitude −23.7 or so).
  for (let m = 6; m > -30; m -= 0.5) assert.ok(glareFor(m - 0.5, 0).glow >= glareFor(m, 0).glow);
  assert.ok(glareFor(-20, 0).glow > glareFor(-15, 0).glow * 1.5);
});

// The planet below is painted as the viewscreen paints it in orbit (heldPlanet and drawPlanet in js/app.js) and the system
// view does: its art by artFor, from its star's light, and its seed from its name. The decks once had their own seed,
// and Earth and Proxima b out the windows had other continents than on the viewscreen. It is below her only at the five
// stars where the bridge holds in a planet's orbit: at nine more the decks put the survey's first world there, and said
// she was above Ægir at Epsilon Eridani, 0.16 AU off the star with Ægir 3.5 AU out, and above HR 8799's four giants as one.
test('the planet below is the bridge’s own, painted the same', () => {
  const cat = buildCatalog(readFileSync(new URL('../data/stars.bin', import.meta.url)).buffer, JSON.parse(readFileSync(new URL('../data/stars.json', import.meta.url), 'utf8')));
  const starOf = name => { const i = cat.byName.get(name); return { lum: cat.lum[i], temp: cat.temp[i] }; };
  for (const [name, planet] of [['Sol', 'Earth'], ['Proxima Centauri', 'Proxima b']]) {
    const held = planetByName(HELD[name]), b = belowHer(name, starOf(name));
    assert.deepEqual({ name: b.name, art: b.art, seed: b.seed }, { name: planet, art: artFor(held.planet, starOf(name)), seed: seedOf(held.planet.name) }, `${name}'s planet is painted otherwise`);
  }
  assert.deepEqual([belowHer('Sol', starOf('Sol')).seed, belowHer('Proxima Centauri', starOf('Proxima Centauri')).seed], [4698, 8286]);
  // Proxima b is on the survey's Class M file; Earth on none.
  assert.equal(belowHer('Proxima Centauri', starOf('Proxima Centauri')).filed.cls.id, 'M');
  assert.equal(belowHer('Sol', starOf('Sol')).filed, null);
  // The five are the bridge's own (HELD), each its planet below; anywhere else nothing is, surveyed worlds or not.
  for (const name of Object.keys(HELD)) assert.equal(belowHer(name, starOf(name))?.name, planetByName(HELD[name]).planet.name, `${name} has no planet below`);
  for (const name of ['Ran', 'HIP 114189', 'Pollux', 'Copernicus', 'Helvetios', 'τ Boötis', 'ε Indi', 'β Pictoris', 'Gliese 667C', 'Vega']) assert.equal(belowHer(name, starOf(name)), null, `${name} has a planet below`);
  // What the survey files there is still what the survey lab's console opens: Ægir's file at Epsilon Eridani.
  assert.deepEqual(filedAt('Ran', null).cls.id, 'J');
  assert.equal(filedAt('Vega', null), null);
  // As wide as on the viewscreen (PLANET_SIZE in js/app.js), and below her: on a first visit forward of her starboard beam.
  assert.equal(PLANET_ACROSS, 18 * Math.PI / 180);
  assert.ok(FIRST_SPOT[1] < 0 && FIRST_SPOT[0] > 0 && FIRST_SPOT[2] > 0 && Math.abs(Math.hypot(...FIRST_SPOT) - 1) < 1e-12);
  assert.ok(Math.abs(Math.asin(-FIRST_SPOT[1]) - PLANET_DROP) < 1e-12);
});

// The planet below sits on her side away from her star, where the bridge's side windows show it at least half lit. It
// was always ahead of her starboard beam, so after a flight, her bow toward the star, it was lit from behind: a dark
// disc with a thin rim, 14% lit. A first visit, with the Sun astern, keeps that spot, 88% lit.
test('the planet below shows at least half lit through her side windows', () => {
  const D = Math.PI / 180, sun = (az, el) => [Math.cos(el * D) * Math.cos(az * D), Math.sin(el * D), Math.cos(el * D) * Math.sin(az * D)];
  const off = p => Math.atan2(p[2], p[0]) / D;
  assert.equal(planetSpot([-1, 0, 0]), FIRST_SPOT, 'a first visit’s planet moved');
  assert.ok(litFrom(FIRST_SPOT, [-1, 0, 0]) > 0.87);
  assert.ok(litFrom(FIRST_SPOT, [1, 0, 0]) < 0.15, 'the old spot wasn’t dark after a flight');
  // Her star dead ahead, as on every arrival: abaft the starboard beam, a little over half lit; higher (a phone lifts the
  // star above the log) more.
  const ahead = planetSpot([1, 0, 0]);
  assert.ok(Math.abs(off(ahead) - 100) < 1e-9 && litFrom(ahead, [1, 0, 0]) > 0.58, `with the star ahead it is ${off(ahead).toFixed(1)} degrees off the bow`);
  assert.ok(litFrom(planetSpot(sun(0, 20)), sun(0, 20)) > litFrom(ahead, [1, 0, 0]) + 0.01);
  // Her star to starboard puts it to port, nearly full; to port, the first visit's spot to starboard serves.
  assert.ok(off(planetSpot(sun(90, 0))) < 0 && litFrom(planetSpot(sun(90, 0)), sun(90, 0)) > 0.95);
  assert.equal(planetSpot(sun(-90, 0)), FIRST_SPOT);
  // Wherever her star is, but far under her keel, it is half lit or more, below her horizon by PLANET_DROP, and between
  // 41 and 100 degrees off the bow to one side or the other, where the side windows show it.
  for (let az = -180; az < 180; az += 5) for (let el = -50; el <= 85; el += 5) {
    const s = sun(az, el), p = planetSpot(s), a = Math.abs(off(p));
    assert.ok(litFrom(p, s) >= 0.5, `with her star ${az} degrees round and ${el} up the planet is ${(litFrom(p, s) * 100).toFixed(0)}% lit`);
    assert.ok(Math.abs(Math.asin(-p[1]) - PLANET_DROP) < 1e-12 && a >= PLANET_ARC[0] / D - 1e-9 && a <= PLANET_ARC[1] / D + 1e-9, `with her star ${az} degrees round and ${el} up the planet is ${a.toFixed(0)} degrees off the bow`);
  }
});

// The consoles open their rooms at where she is, by the links the rooms already take from one another.
test('a console opens its room at where she is', () => {
  const cat = buildCatalog(readFileSync(new URL('../data/stars.bin', import.meta.url)).buffer, JSON.parse(readFileSync(new URL('../data/stars.json', import.meta.url), 'utf8')));
  const at = name => { const i = cat.byName.get(name), below = belowHer(name, { lum: cat.lum[i], temp: cat.temp[i] }); return { star: name, home: i === 0, below, filed: filedAt(name, below) }; };
  const links = here => Object.fromEntries(ROOMS.filter(r => r.id !== 'decks').map(r => [r.id, roomLink(r.id, r.href, here)]));
  const plain = Object.fromEntries(ROOMS.filter(r => r.id !== 'decks').map(r => [r.id, r.href]));
  // Proxima Centauri: Proxima b below, with ground, on the survey's Class M file, a world the lab grows for.
  assert.deepEqual(links(at('Proxima Centauri')), {
    ...plain, away: 'away.html#world=Proxima%20b', xeno: 'xeno.html#world=Proxima%20b', survey: 'survey.html#M',
    system: 'system.html#star=Proxima%20Centauri&planet=Proxima%20b', astrometrics: 'astrometrics.html#star=Proxima%20Centauri',
    tonight: 'tonight.html#star=Proxima%20Centauri', radio: 'radio.html#star=Proxima%20Centauri',
  });
  // In Earth orbit: Earth below, on no survey file; Earth's sky, astrometrics and the radio room are at home already.
  assert.deepEqual(links(at('Sol')), { ...plain, away: 'away.html#world=Earth', system: 'system.html#star=Sol&planet=Earth' });
  // Epsilon Eridani (Ran): nothing below her, the bridge holding nowhere near Ægir; the survey still opens Ægir's Class J
  // file, a giant the lab grows nothing for, and the system view opens at the star, its worlds round it.
  const ran = links(at('Ran'));
  assert.deepEqual([ran.away, ran.xeno, ran.survey, ran.system], ['away.html', 'xeno.html', 'survey.html#J', 'system.html#star=Ran']);
  // HR 8799's four giants, under one survey label the planet table hasn't got: their file, and her star, but no planet.
  const hr = links(at('HIP 114189'));
  assert.deepEqual([hr.away, hr.survey, hr.system], ['away.html', 'survey.html#T', 'system.html#star=HIP%20114189']);
  // Vega: no planet at all.
  assert.deepEqual(links(at('Vega')), { ...plain, system: 'system.html#star=Vega', astrometrics: 'astrometrics.html#star=Vega', tonight: 'tonight.html#star=Vega', radio: 'radio.html#star=Vega' });
  // The planets with ground are the five the bridge holds in orbit of (HELD in js/worlds.js), and the lab grows for three
  // of them (not Luyten b, nor Earth, which is on no file).
  const stars = Object.keys(HELD).concat(['Ran', 'Pollux', 'Copernicus', 'Helvetios', 'τ Boötis', 'ε Indi', 'β Pictoris', 'HIP 114189', 'Gliese 667C']);
  assert.deepEqual(stars.filter(s => links(at(s)).away !== 'away.html').sort(), Object.keys(HELD).sort());
  assert.deepEqual(stars.filter(s => links(at(s)).xeno !== 'xeno.html').sort(), ['Copernicus', 'Proxima Centauri', 'TRAPPIST-1', 'Teegarden\'s Star']);
});

// Two faces in one plane, looking the same way and overlapping, flicker against each other as you walk (the depth test
// can't tell which is in front). Built for real from js/ship-build.js with three.js, no page: no lit face (the door
// jambs' strips, the consoles' and the tables' glow) shares its plane with a wall's, a pocket's or an open door panel's
// face, and no panel's lit seam with its panel's. Faces no eye can see (facing up above eye level, down below it) don't count.
test('nothing lit flickers against what it is set into', async () => {
  const ctx = { exports: {}, module: {} };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('../js/three.min.js', import.meta.url), 'utf8'), ctx);
  const THREE = ctx.exports, { buildShip, DECK_STEP } = await import('../js/ship-build.js');
  const M = () => new THREE.MeshBasicMaterial(), scene = new THREE.Scene();
  const ship = buildShip(THREE, scene, { screen: M, station: M, sign: M, dot: null, plasma: new THREE.Texture() });
  // Each face as { a: its axis, s: the way it looks along it, d: its plane, u0..u1 and v0..v1: its extent }.
  const quads = mesh => {
    const p = mesh.geometry.attributes.position.array, n = mesh.geometry.attributes.normal.array, out = [];
    for (let i = 0; i < p.length; i += 18) { // a quad is two triangles, six corners
      const a = [0, 1, 2].find(k => Math.abs(n[i + k]) > 0.999);
      if (a === undefined) continue;
      const at = k => [0, 1, 2, 3, 4, 5].map(j => p[i + j * 3 + (a + k) % 3]);
      out.push({ a, s: Math.sign(n[i + a]), d: p[i + a], u0: Math.min(...at(1)), u1: Math.max(...at(1)), v0: Math.min(...at(2)), v1: Math.max(...at(2)) });
    }
    return out;
  };
  const boxFaces = o => {
    const b = new THREE.Box3().setFromObject(o), lo = b.min.toArray(), hi = b.max.toArray();
    return [0, 1, 2].flatMap(a => [-1, 1].map(s => ({ a, s, d: s < 0 ? lo[a] : hi[a], u0: lo[(a + 1) % 3], u1: hi[(a + 1) % 3], v0: lo[(a + 2) % 3], v1: hi[(a + 2) % 3] })));
  };
  ship.decks.forEach((dk, di) => {
    const floor = -di * DECK_STEP, seen = f => f.a !== 1 || (f.s > 0 ? f.d - floor < 1.55 : f.d - floor > 1.7);
    const clash = (f, g) => seen(f) && f.a === g.a && f.s === g.s && Math.abs(f.d - g.d) < 1e-4
      && Math.min(f.u1, g.u1) - Math.max(f.u0, g.u0) > 1e-4 && Math.min(f.v1, g.v1) - Math.max(f.v0, g.v0) > 1e-4;
    const merged = dk.grp.children.filter(m => m.isMesh && m.geometry.attributes.color);
    const lit = quads(merged.find(m => m.material.type === 'MeshBasicMaterial' && !m.material.transparent));
    const solid = new Map();
    for (const f of quads(merged.find(m => m.material.type === 'MeshLambertMaterial'))) { const k = `${f.a}${f.s}${Math.round(f.d * 100)}`; solid.set(k, [...(solid.get(k) || []), f]); }
    const near = f => [-1, 0, 1].flatMap(e => solid.get(`${f.a}${f.s}${Math.round(f.d * 100) + e}`) || []);
    const where = f => `deck ${di + 1}, ${'xyz'[f.a]} = ${f.d.toFixed(3)} at ${f.u0.toFixed(2)}, ${f.v0.toFixed(2)}`;
    for (const f of lit) assert.ok(!near(f).some(g => clash(f, g)), `a lit face flickers against a wall: ${where(f)}`);
    for (const dr of dk.doors) {
      dr.p.forEach((m, k) => { m.position[dr.ax] = dr.base[k] + (k ? 1 : -1) * dr.travel; }); // open, as near a door it is
      scene.updateMatrixWorld(true);
      for (const m of dr.p) {
        const seam = m.children[0], panel = (m.remove(seam), boxFaces(m));
        m.add(seam);
        for (const f of panel) assert.ok(!lit.some(g => clash(f, g)), `an open door flickers against its jamb's strip: ${where(f)}`);
        for (const f of boxFaces(seam)) assert.ok(!panel.some(g => clash(f, g)), `a door's seam flickers against its panel: ${where(f)}`);
      }
    }
  });
});

// On a first visit from a shared link the modules came in rounds, each asked for only once the one importing it had
// run, after three.js, and the stars only after all of them (on Fast 3G the keys walked at 5.6 s and the sky was up at
// 9.2 s). ship.html asks for them all at once: every module js/ship.js imports, directly or not, and nothing else, so a
// new import can't drop out of the list.
test('the decks’ page asks at once for every module they load', () => {
  const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const seen = new Set(), walk = f => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const m of read(f).matchAll(/^\s*(?:import|export)\s[^'"]*?\bfrom\s*['"](\.[^'"]+)['"]|^\s*import\s*['"](\.[^'"]+)['"]/gm)) walk(new URL(m[1] || m[2], `http://x/${f}`).pathname.slice(1));
  };
  walk('js/ship.js');
  const html = read('ship.html'), head = html.slice(0, html.indexOf('</head>'));
  const pre = [...head.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(m => m[1]);
  assert.ok(seen.size > 10, `only ${seen.size} modules found`);
  assert.deepEqual([...pre].sort(), [...seen].sort(), 'ship.html’s modulepreload links aren’t exactly the modules the decks load');
  assert.equal(new Set(pre).size, pre.length, 'a module is preloaded twice');
  // Among the first things the page asks for, with its fonts.
  assert.ok(head.indexOf('rel="modulepreload"') < head.indexOf('rel="stylesheet"'));
});

// Walls hold however slow the frame: js/ship.js's step() moves her at most 0.12 m between pushes (its sub-steps), and
// from anywhere she fits on any deck a move that long, any way, ends in the same room or through a doorway, never across
// a wall, out of the hull or inside the furniture. A single push of about 0.33 m can cross a wall: the margin this keeps
// is what a new seat, a step-up or a round collider must not eat into. If step()'s 0.12 m changes, STEP changes with it.
test('a sub-step can never carry her through a wall or into the furniture', async () => {
  const ship = await built(), RAD = 0.3, STEP = 0.12, G = 0.2;
  for (const dk of PLAN) {
    const { segs, cols } = ship.decks[dk.di], door = new Set(dk.edges.filter(e => e.dr).map(e => `${e.o}${e.x},${e.z}`));
    const fits = (x, z) => dk.cell(Math.floor(x), Math.floor(z)) >= 0 && clearance(x, z, segs, cols) >= RAD - 1e-9;
    for (let x = G / 2; x < GRID_W; x += G) for (let z = G / 2; z < GRID_D; z += G) {
      if (!fits(x, z)) continue;
      for (let k = 0; k < 16; k++) {
        const a = k * Math.PI / 8, p = { x: x + Math.cos(a) * STEP, z: z + Math.sin(a) * STEP };
        pushOut(p, segs, cols, RAD);
        const from = dk.cell(Math.floor(x), Math.floor(z)), to = dk.cell(Math.floor(p.x), Math.floor(p.z)), where = `deck ${dk.di + 1} from ${x.toFixed(2)}, ${z.toFixed(2)}`;
        assert.ok(to >= 0, `${where}: a sub-step left the hull`);
        assert.ok(!cols.some(c => inside(p.x, p.z, c)), `${where}: a sub-step ended inside the furniture`);
        if (to !== from) {
          // Into another room only across a doorway's line.
          const v = Math.floor(x) !== Math.floor(p.x), line = v ? `v${Math.max(Math.floor(x), Math.floor(p.x))},${Math.floor(z)}` : `h${Math.floor(x)},${Math.max(Math.floor(z), Math.floor(p.z))}`;
          assert.ok(door.has(line), `${where}: a sub-step went through a wall into ${dk.rooms[to].name}`);
        }
      }
    }
  }
});
