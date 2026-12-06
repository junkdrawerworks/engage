// The decks' plan, without a browser:  node --test test/ship.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DECKS, PLAN, ABOARD, GRID_W, GRID_D, DOOR, planSVG, labelFor, pushOut, wallSegments, shipAxes, toShip, markerAt, facing } from '../js/ship-plan.js';
import { ROOMS } from '../js/rooms.js';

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
  // The transporter room faces you toward its pads, not its console a metre off; the briefing room down its table.
  const said = PLAN.flatMap(dk => dk.rooms.filter(r => r.at).map(r => r.name));
  assert.deepEqual(said.sort(), ['Briefing room', 'Transporter room']);
});

test('the plans have a room for each room, each named where it fits', () => {
  for (const dk of PLAN) {
    const svg = planSVG(dk, { fur: [[1, 1, 2, 2]] });
    assert.equal(svg.match(/<g class="rm/g).length, dk.rooms.length);
    assert.match(svg, /class="me"/);
    for (const r of dk.rooms) {
      const { text, size } = labelFor(r);
      assert.ok(size >= 0.42 && text.length * 0.62 * size <= r.w + 0.2, `${r.name}'s label doesn't fit`);
    }
  }
  assert.doesNotMatch(planSVG(PLAN[0], { names: false }), /<text/);
  assert.match(markerAt(1, 2, 0), /^translate\(1\.00 2\.00\) rotate\(-90\.0\)$/);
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

test('her bow points where the viewscreen looks, and her axes are square', () => {
  const ax = shipAxes(1.2, 0.3);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const [a, b] of [['f', 'u'], ['f', 'r'], ['u', 'r']]) assert.ok(Math.abs(dot(ax[a], ax[b])) < 1e-12, `${a} and ${b} aren't square`);
  for (const k of ['f', 'u', 'r']) assert.ok(Math.abs(dot(ax[k], ax[k]) - 1) < 1e-12);
  assert.deepEqual(toShip(ax, ax.f).map(v => +v.toFixed(12)), [1, 0, 0]);
  assert.ok(ax.u[2] > 0, 'up is not toward the celestial north');
  assert.equal(DECKS.length, 3);
});
