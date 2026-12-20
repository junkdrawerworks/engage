// The ship's mind (js/mind.js) and the plan checker for ships from the drafting table (validatePlan, computerAt in
// js/ship-plan.js). Pure: no page, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computerSystem, readComputer, crewSystem, crewUser, readCrew, designSystem, readDesign, readReply, ask, ai, newShipId } from '../js/mind.js';
import { validatePlan, LODESTAR, ROOM_TYPES, GRID_W, GRID_D, buildDeck, computerAt, plateAt, chosenPlan, PLAN, DECKS } from '../js/ship-plan.js';

const FREIGHTER = JSON.parse(readFileSync(new URL('./fixtures/freighter.json', import.meta.url)));
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

test('outside a page the decks are the Lodestar, unchanged', () => {
  assert.equal(DECKS, LODESTAR);
  assert.equal(PLAN.length, 3);
});

test('the Lodestar passes the checker, as drawn and with her doors left to it', () => {
  assert.deepEqual(validatePlan({ decks: LODESTAR }).errors, []);
  const v = validatePlan({ decks: LODESTAR.map(D => ({ ...D, doors: [] })) });
  assert.ok(v.ok, v.errors.join('; '));
  v.decks.forEach((D, i) => { const dk = buildDeck(D, i); assert.ok(dk.rooms.every((r, k) => r.type === 'corr' || dk.doors.some(d => d.room === k)), `every room on ${dk.name} has a door`); });
});

test('a designed ship is checked, given doors and consoles, and builds', () => {
  const v = validatePlan(FREIGHTER);
  assert.ok(v.ok, v.errors.join('; '));
  v.decks.forEach((D, i) => {
    const dk = buildDeck(D, i);
    assert.ok(computerAt(dk), `a computer by the lift on ${dk.name}`);
    assert.ok(plateAt(dk), `a deck plate on ${dk.name}`);
  });
  const homes = Object.fromEntries(v.decks.flatMap(D => D.rooms.filter(r => r.aboard).flatMap(r => r.aboard.map(id => [id, r.name]))));
  assert.equal(homes.bridge, 'Flight deck');
  assert.equal(homes.shipyard, 'Machine shop');
  assert.equal(homes.maru, undefined, 'no briefing room, no Kobayashi Maru aboard');
});

test('the checker says what is wrong, in words', () => {
  const bad = structuredClone(FREIGHTER);
  bad.decks[0].rooms[1].w = 5;                       // a bridge too small
  bad.decks[1].rooms[1].x = 20;                      // the lift moved on deck 2
  bad.decks[2].rooms.push({ name: 'Cupboard', type: 'broom', x: 1, z: 1, w: 2, d: 2 });
  bad.decks[2].rooms.push({ name: 'Annex', type: 'gym', x: 18, z: 5, w: 8, d: 6 }); // on top of the gym
  bad.decks[1].rooms.find(r => r.type === 'lab').z = 4; // a lab laid out for the starboard side, put to port
  const v = validatePlan(bad);
  assert.equal(v.ok, false);
  const all = v.errors.join('\n');
  assert.match(all, /Flight deck \(bridge\) is 5 x 14/);
  assert.match(all, /lift must be at x 14, z 7/);
  assert.match(all, /unknown kind "broom"/);
  assert.match(all, /overlaps/);
  assert.match(all, /Sample lab \(lab\) must be on the starboard side/);
  assert.equal(validatePlan({ decks: [] }).ok, false);
  assert.equal(validatePlan(null).ok, false);
  assert.equal(validatePlan({ decks: [{}, {}, {}] }).ok, false);
});

test('a room cut off from the corridor is refused; a stray door is ignored', () => {
  const p = structuredClone(FREIGHTER);
  p.decks[2].rooms.find(r => r.name === 'Exercise room').z = 1; // floats away from the corridor (z 1 to 7)
  p.decks[0].doors = [['h', 0, 0], ['q', 1, 1], 'nonsense'];
  const v = validatePlan(p);
  assert.match(v.errors.join('\n'), /Exercise room doesn't share 2 m of wall/);
  assert.ok(!v.errors.some(e => /\[/.test(e) && /'h', 0, 0/.test(e)));
});

test('names and words from a design are tidied', () => {
  const p = structuredClone(FREIGHTER);
  p.decks[0].rooms[0].name = '<b>Main</b>\u0007 corridor of a very very very long ship indeed';
  const v = validatePlan(p);
  assert.ok(v.ok);
  assert.ok(!/[<>\u0007]/.test(v.decks[0].rooms[0].name));
  assert.ok(v.decks[0].rooms[0].name.length <= 32);
});

test('?ship= picks a kept, valid design; anything else is the Lodestar', () => {
  const store = mem();
  store.setItem('engage.ships', JSON.stringify([{ id: 'a', name: 'Meridian Drift', decks: FREIGHTER.decks }, { id: 'b', name: 'Broken', decks: [] }]));
  assert.equal(chosenPlan('?ship=a', store).name, 'Meridian Drift');
  assert.equal(chosenPlan('?ship=b', store), null);
  assert.equal(chosenPlan('?ship=zz', store), null);
  assert.equal(chosenPlan('', store), null);
  store.setItem('engage.ships', 'not json');
  assert.equal(chosenPlan('?ship=a', store), null);
});

const CTX = { ship: 'USS Calypso', designed: null, where: 'Holding at Vega', warp: null, here: '1-02 Bridge, deck 1 (Command)',
  rooms: [['2-10', 'Arboretum', 'Habitat', 'The garden.', []], ['1-02', 'Bridge', 'Command', 'The helm.', ['Helm']]], log: [['Stardate 81000.1', 'Vega', '']], order: null, crew: { engineer: 'Imani Okafor' } };

test('the computer: its brief has the rooms by number and where she is; its answer is read safely', () => {
  const s = computerSystem(CTX);
  assert.match(s, /2-10 Arboretum \(deck 2, Habitat\)/);
  assert.match(s, /Holding at Vega/);
  assert.match(s, /engineer: Imani Okafor/);
  assert.deepEqual(readComputer('{"say": "Deck 2.", "go": "2-10"}', CTX.rooms), { say: 'Deck 2.', go: '2-10' });
  assert.equal(readComputer('Sure! ```json\n{"say": "x", "go": "9-99"}\n```', CTX.rooms).go, null, 'a room that isn\'t aboard is no room');
  assert.equal(readComputer('{"say": "", "go": null}', CTX.rooms).say, 'Unable to comply.');
  assert.throws(() => readComputer('no json here', CTX.rooms), e => e.code === 'invalid_json');
});

test('a crew log: brief, context, and the entry read back', () => {
  const ctx = { role: 'science', ship: 'USS Calypso', where: 'Holding at Vega', log: CTX.log, past: ['Earlier entry.'], name: '', others: { engineer: 'Imani Okafor' }, thing: 'a telescope', day: '3 arrivals logged' };
  assert.match(crewSystem(ctx), /science officer/);
  assert.match(crewSystem(ctx), /give them one/);
  assert.match(crewSystem(ctx), /Chief engineer: Imani Okafor/);
  assert.match(crewUser(ctx), /Entry 1 back: Earlier entry\./);
  const out = readCrew('{"name": "Tomas Reyes", "text": "Personal log, stardate 81234.5. Vega is a fast spinner, flattened at the poles; I watched her for an hour."}');
  assert.equal(out.name, 'Tomas Reyes');
  assert.throws(() => readCrew('{"name": "x", "text": "too short"}'));
});

test('the drafting table\'s brief lists every room kind with its sizes, and shows the Lodestar for shape', () => {
  const s = designSystem(ROOM_TYPES, LODESTAR, GRID_W, GRID_D);
  for (const k of Object.keys(ROOM_TYPES)) assert.match(s, new RegExp(`- ${k}: `));
  assert.match(s, /Exactly 3 decks/);
  assert.match(s, /"name":"Bridge"/);
  const d = readDesign('```json\n' + JSON.stringify(FREIGHTER) + '\n```');
  assert.equal(d.name, 'Meridian Drift');
  assert.equal(d.decks.length, 3);
  assert.equal(readReply('noise {"a": 1} more noise').a, 1);
  assert.match(newShipId(1700000000000, 0.5), /^s[a-z0-9]+$/);
});

test('ask: no key, no request; the key goes only in the API\'s headers; errors in words', async () => {
  const store = mem();
  globalThis.localStorage = store;
  let called = 0;
  const fake = (status, body) => async (url, init) => { called++; fake.last = { url, init }; return { status, ok: status < 300, json: async () => body }; };
  await assert.rejects(ask({ system: 's', messages: [], fetchFn: fake(200, {}) }), e => e.code === 'no_key');
  assert.equal(called, 0);
  ai.save('  sk-ant-abc  ');
  assert.equal(ai.key, 'sk-ant-abc');
  const f = fake(200, { content: [{ type: 'text', text: 'hi' }], stop_reason: 'end_turn' });
  assert.equal(await ask({ system: 's', messages: [{ role: 'user', content: 'q' }], fetchFn: f }), 'hi');
  assert.equal(fake.last.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(fake.last.init.headers['x-api-key'], 'sk-ant-abc');
  assert.ok(!fake.last.init.body.includes('sk-ant-abc'), 'the key isn\'t in the body');
  await assert.rejects(ask({ system: 's', messages: [], fetchFn: fake(401, {}) }), e => e.code === 'not_granted');
  await assert.rejects(ask({ system: 's', messages: [], fetchFn: fake(200, { content: [], stop_reason: 'max_tokens' }) }), e => e.code === 'cut_off');
  await assert.rejects(ask({ system: 's', messages: [], fetchFn: async () => { throw new Error('offline'); } }), e => e.code === 'network');
  ai.forget();
  assert.equal(ai.on, false);
  delete globalThis.localStorage;
});
