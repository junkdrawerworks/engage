// The decks in Chromium through the real page, on their own:  node test/decks.mjs  (needs Playwright)
// npm test runs it too. It takes a minute or two, so a change to the decks can be checked without the whole of test/e2e.mjs.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
let down = false; // the server gone too: in some Chromium builds the browser's offline switch alone doesn't stop the service worker's requests
const server = createServer(async (req, res) => {
  if (down) { req.socket.destroy(); return; }
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  try { const body = await readFile(join(root, path)); res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'text/html' }); res.end(body); } catch { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const SEED = () => { if (!localStorage.getItem('engage.v1')) localStorage.setItem('engage.v1', JSON.stringify({ seenIntro: true, opts: { sound: false } })); };
const watch = p => { p.on('pageerror', e => problems.push(e.message)); p.on('console', m => { if (m.type() === 'error') problems.push(m.text()); }); return p; };
// The mouse locked to the view, as the page sees it (a real lock crashes headless Chromium here while the view changes).
const LOCK = () => {
  let el = null;
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => el });
  const change = () => setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')));
  Element.prototype.requestPointerLock = function () { el = this; change(); return Promise.resolve(); };
  Document.prototype.exitPointerLock = function () { if (el) { el = null; change(); } };
};
// The deck buttons (the plans' tabs, or the lift's) whose name runs past the button's edge, and those whose name sits
// under its number rather than beside it.
const cutOff = (p, sel) => p.$$eval(sel, bs => bs.filter(b => b.scrollWidth > b.clientWidth).map(b => b.textContent));
const wrapped = (p, sel) => p.$$eval(sel, bs => bs.filter(b => b.querySelector('span').getBoundingClientRect().top - b.querySelector('b').getBoundingClientRect().top > 4).map(b => b.textContent));

// The decks: your ship, walked in first person. Every room off the bridge has a console aboard, and the helm is on the
// bridge; the plans jump you to any room; a console opens its room, and coming back finds you where you left. Out the
// windows is the sky from wherever the bridge left her, with the planet below where the bridge holds in its orbit,
// and the plans' title block names her as Bridge settings does.
{
  const sc = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await sc.addInitScript(() => { if (!localStorage.getItem('engage.v1')) localStorage.setItem('engage.v1', JSON.stringify({ seenIntro: true, opts: { sound: false } })); });
  const p = await sc.newPage();
  p.on('pageerror', e => problems.push(e.message));
  p.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  const decksReady = () => p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await p.goto(base + 'ship.html');
  await decksReady();
  // The Milky Way's map is drawn without mipmaps, as the viewscreen draws it: from them, the smallest was taken where its
  // two edges meet (right ascension 12h), and a dark hairline crossed the band there.
  await p.waitForFunction(() => shipDecks.milkyWay, null, { timeout: 30000 });
  assert.deepEqual(await p.evaluate(() => shipDecks.milkyWay), { mipmaps: false, linear: true }, 'the Milky Way is drawn from mipmaps');
  // The things that move aboard (the star chart's hologram, the warp core's plasma, the transporter's pads, the moving
  // screens) move; with Reduce motion they hold still (below). The warp core pulses (it glowed steadily), the
  // arboretum's pond shimmers (it was a flat blue box) and the corridors' status lights cycle.
  const [runs, moved0] = await p.evaluate(() => [shipDecks.animRuns, shipDecks.motion]);
  await p.waitForTimeout(1000);
  const [runs1, moved1] = await p.evaluate(() => [shipDecks.animRuns, shipDecks.motion]);
  assert.ok(runs1 > runs, 'nothing aboard moved');
  assert.ok(moved1.core !== moved0.core && moved1.pond > moved0.pond && moved1.status > moved0.status, `the core, the pond or the status lights held still: ${JSON.stringify([moved0, moved1])}`);
  // Reduce motion turned on with the page open (from the system's settings): they hold still, the core at its brightest
  // as with Reduce motion on from the start (it stayed wherever its pulse was, dim or bright).
  await p.waitForFunction(() => shipDecks.motion.core < 0.5, null, { timeout: 5000 });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  const heldNow = await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(shipDecks.motion)))));
  assert.equal(heldNow.core, 1, `with Reduce motion turned on, the core held at ${heldNow.core.toFixed(2)}, not at its brightest`);
  await p.waitForTimeout(300);
  assert.deepEqual(await p.evaluate(() => shipDecks.motion), heldNow, 'things aboard moved after Reduce motion was turned on');
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  // In Earth orbit the Sun is the one sun outside, a disc and its glare.
  assert.deepEqual(await p.evaluate(() => shipDecks.suns), ['Sol']);
  const { ROOMS: LIST } = await import('../js/rooms.js');
  const stations = await p.evaluate(() => [0, 1, 2].flatMap(d => shipDecks.stations(d).map(s => ({ ...s, d }))));
  assert.deepEqual(stations.map(s => s.id).sort(), [...LIST.filter(r => r.id !== 'decks').map(r => r.id), 'bridge'].sort(), 'a room off the bridge has no console aboard');
  // Every screen is drawn at its own shape: its picture's width over its height within 10% of its plane's (a picture
  // 2:1 was put on every console, 1.4 to 3 times too wide, and the fabrication printers' was squeezed to a third), in a
  // canvas at least 256 px tall and at most 2048 wide.
  const screens = await p.evaluate(() => shipDecks.screens());
  assert.ok(screens.length >= 45, `only ${screens.length} screens aboard`);
  for (const s of screens) {
    const off = (s.picture[0] / s.picture[1]) / (s.w / s.h), at = `${s.shows}'s screen on deck ${s.deck + 1}, ${s.w.toFixed(2)} x ${s.h.toFixed(2)} m,`;
    assert.ok(off > 0.9 && off < 1.1, `${at} has a picture ${s.picture.map(Math.round).join(' x ')}`);
    assert.ok(s.canvas[1] >= 256 && s.canvas[0] <= 2048, `${at} is drawn in a canvas ${s.canvas.join(' x ')}`);
  }
  // The ceiling lights are fittings, each panel in a rim 4 cm wide or more (they were flat squares, and on the dark
  // ceilings read as holes cut in them), its colour softened toward a dark ceiling's; the bridge has a ring of strip
  // lights round the command area and no grid of squares, and the arboretum six framed skylights where it had one slab.
  const fittings = await p.evaluate(() => [0, 1, 2].flatMap(d => shipDecks.lights(d)));
  assert.ok(fittings.length > 60 && fittings.every(l => l.rim >= 0.04), `a ceiling light without its rim: ${JSON.stringify(fittings.find(l => !(l.rim >= 0.04)))}`);
  assert.deepEqual(fittings.filter(l => l.room === 'Bridge').map(l => l.kind), ['ring'], 'the bridge’s ceiling isn’t lit by a ring round the command area');
  assert.deepEqual(fittings.filter(l => l.room === 'Arboretum').map(l => l.kind), Array(6).fill('skylight'), 'the arboretum hasn’t six skylights');
  const comms = fittings.filter(l => l.room === 'Communications');
  assert.ok(comms.length && comms.every(l => l.color !== '#d8ecff'), 'communications’ dark ceiling has its lights at full white');
  // Each light's rim shows against its ceiling: a shade darker on a light ceiling, and on the five dark ceilings (the
  // bridge's ring among them) lighter, like brushed metal, but well short of the light it holds, so it doesn't read as
  // a second light (a darker rim was lost against a dark ceiling). Dark is by the ceiling's own colour, as the build
  // decides it.
  const lum = h => { const n = parseInt(h.slice(1), 16); return ((n >> 16 & 255) * 0.2126 + (n >> 8 & 255) * 0.7152 + (n & 255) * 0.0722) / 255; };
  const darkRooms = [...new Set(fittings.filter(l => lum(l.ceiling) < 0.35).map(l => l.room))].sort();
  assert.deepEqual(darkRooms, ['Astrometrics', 'Bridge', 'Communications', 'Main engineering', 'Transporter room'], 'the dark ceilings aren’t the five');
  for (const l of fittings) {
    const [rim, ceil, light] = [l.rimColor, l.ceiling, l.color].map(lum), dark = darkRooms.includes(l.room);
    assert.ok(dark ? rim > ceil * 1.25 && rim < light * 2 / 3 : rim < ceil * 0.8, `${l.room}’s ${l.kind} has a rim ${l.rimColor} on its ceiling ${l.ceiling}, under its light ${l.color}`);
  }
  // A first visit starts on the bridge at Earth, behind the captain's chair facing the bow, the helm listed beside it.
  assert.deepEqual(await p.evaluate(() => { const s = shipDecks.state; return [s.d, s.x, s.z]; }), [0, 37.4, 13.3], 'a first visit starts somewhere else');
  assert.equal(await p.locator('#here-name').innerText(), 'Bridge');
  assert.equal(await p.locator('#here-deck').textContent(), 'Deck 1, Command · 1-02');
  // The bridge from the plans lands where a first visit starts, facing the same way: they are one view (a jump landed
  // 1.9 m behind the captain's chair, facing straight down the bow at its back).
  const firstVisit = await p.evaluate(() => shipDecks.state);
  await p.evaluate(() => shipDecks.jump(0, 1));
  await p.waitForFunction(() => shipDecks.state.pitch === 0, null, { timeout: 5000 });
  assert.deepEqual(await p.evaluate(() => { const s = shipDecks.state; return [s.d, s.x, s.z, s.yaw]; }), [0, 37.4, 13.3, firstVisit.yaw], 'the bridge from the plans lands somewhere a first visit doesn’t');
  // The lamp that rides with her is a metre over her head at a quarter strength, looking ahead or down: at her eye, at
  // half strength, it lit whatever wall she faced brightest in its middle, like a torch.
  const lampAt = pitch => p.evaluate(pitch => {
    shipDecks.place(1, 6.5, 8.6, -Math.PI / 2, pitch); // crew cabin A, facing its wall
    return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(shipDecks.lamp))));
  }, pitch);
  for (const pitch of [0, -1.2]) assert.deepEqual(await lampAt(pitch), { x: 0, y: 1, z: 0, intensity: 0.25 }, `looking at pitch ${pitch}, the lamp isn’t over her head`);
  // The note under the view says what the keys do (the arrows beside W and S turn her; they don't step aside).
  assert.match(await p.locator('#walk-note').innerText(), /^W A S D walk, Shift runs and ← → turn\. Click the view to look with the mouse; Esc frees it\. At a console showing a room, E opens it\.$/);
  // Every arrival stands clear of the furniture by a body's width (0.3 m): a first visit's, and each room's from the
  // plans, the transporter room's (facing its pads from the far corner) and the briefing room's (down the table) among them.
  const { PLAN } = await import('../js/ship-plan.js');
  // A panel of status lights in every other bay of each spine, at the most: on one of its walls, clear of every door's
  // pockets, and not across from the lift's doors (kept for a deck plate: x 16 on decks 1 and 3, x 20 on deck 2).
  for (const dk of PLAN) {
    const sp = await p.evaluate(d => shipDecks.status(d), dk.di), spine = dk.rooms.find(r => r.type === 'corr'), at = `deck ${dk.di + 1}'s spine`;
    assert.ok(sp.length >= 2, `${at} has ${sp.length} status panels`);
    for (const s of sp) {
      assert.ok(s.z === spine.z || s.z === spine.z + spine.d, `${at} has a status panel off its walls, at ${s.x}, ${s.z}`);
      const door = dk.doors.find(d => d.o === 'h' && d.z === s.z && s.x + 0.55 > d.x - 1 && s.x - 0.55 < d.x + 3);
      assert.ok(!door, `${at}'s status panel at x ${s.x} is over the pockets of ${door && dk.rooms[door.room].name}'s door`);
      assert.ok(!(s.z === 15 && s.x === [16, 20, 16][dk.di]), `${at}'s status panel is across from the lift's doors`);
    }
    const bays = sp.map(s => (s.x - spine.x - 4) / 4).sort((a, b) => a - b);
    assert.ok(bays.every((b, i) => Number.isInteger(b) && (!i || b - bays[i - 1] >= 2)), `${at} has status panels in neighbouring bays, or between them: ${bays}`);
  }
  const clear = (x, z, boxes) => Math.min(...boxes.map(([x0, z0, x1, z1]) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1))));
  const furniture = await p.evaluate(() => [0, 1, 2].map(d => shipDecks.furniture(d)));
  assert.ok(clear(37.4, 13.3, furniture[0]) >= 0.3, 'a first visit starts in the furniture');
  for (const dk of PLAN) dk.rooms.forEach((r, i) => {
    const s = dk.spawn[i], gap = clear(s.x, s.z, furniture[dk.di]);
    assert.ok(gap >= 0.3, `you arrive in ${r.name} on deck ${dk.di + 1} ${gap.toFixed(2)} m from its furniture`);
  });
  await p.evaluate(() => shipDecks.jump(2, 2));
  await p.waitForFunction(() => shipDecks.room?.name === 'Transporter room', null, { timeout: 5000 });
  assert.deepEqual(await p.evaluate(() => { const s = shipDecks.state; return [s.x, s.z]; }), [12.5, 9.8], 'the plans’ transporter room lands you somewhere else');
  // Only the deck she's on is drawn whole; of the other two, only their shells (walls, floors, hull, strips and glass, all
  // that shows of them through a window), not their screens, doors and fittings: a jump from the plans swaps them.
  const drawn = () => p.evaluate(() => [0, 1, 2].map(d => { const s = shipDecks.shown(d); return s.drawn === s.of ? 'whole' : s.drawn === s.shell ? 'shell' : `${s.drawn} of ${s.of}`; }));
  assert.deepEqual(await drawn(), ['shell', 'shell', 'whole'], 'after a jump to deck 3, the decks aren’t drawn as deck 3 whole and the others’ shells');
  await p.evaluate(() => shipDecks.place(0, 37.4, 13.3, 0));
  assert.match(await p.locator('#here-desc').innerText(), /Out there now: Earth below, the Sun astern\.$/);
  assert.deepEqual(await p.locator('#here-aboard a').evaluateAll(as => as.map(a => a.getAttribute('href'))), ['./', 'warp.html', 'system.html#star=Sol&planet=Earth']);
  assert.equal(await p.evaluate(() => shipDecks.outside.planet), 'Earth');
  // Painted as the viewscreen and the system view paint it, from the same seed, and as wide: 18 degrees across (it was 41).
  assert.deepEqual(await p.evaluate(() => shipDecks.below), { name: 'Earth', art: 'earth', seed: 4698 });
  await p.waitForFunction(() => shipDecks.planetShown, null, { timeout: 15000 });
  assert.equal(await p.evaluate(() => shipDecks.planetSeen.across), 18, 'the planet below isn’t as wide as on the viewscreen');
  // On a first visit, with the Sun astern, it is forward of her starboard beam, mostly lit.
  const first = await p.evaluate(() => shipDecks.planetSeen);
  assert.ok(first.lit > 0.85 && first.dir[0] > 0 && first.dir[2] > 0, `on a first visit the planet below is ${Math.round(first.lit * 100)}% lit, the way ${first.dir}`);
  // Unnamed, the title block says where to name her, the bridge a link to it (a first visit from a link hasn't seen it).
  assert.match(await p.locator('#block').innerText(), /Unnamed: name her on the bridge, in Bridge settings/);
  assert.deepEqual(await p.locator('#block a').evaluateAll(as => as.map(a => [a.textContent, a.getAttribute('href')])), [['the bridge', './']]);
  // The consoles open their rooms at where she is. In Earth orbit the transporter beams down to Earth and the system view
  // flies in to it; Earth's sky tonight, astrometrics and the survey open as ever.
  const linksIn = async (d, name) => {
    const ri = PLAN[d].rooms.findIndex(r => r.name === name), s = PLAN[d].spawn[ri];
    await p.evaluate(([d, x, z, yaw]) => shipDecks.place(d, x, z, yaw), [d, s.x, s.z, s.yaw]);
    return p.locator('#here-aboard a').evaluateAll(as => as.map(a => a.getAttribute('href')));
  };
  assert.deepEqual(await linksIn(2, 'Transporter room'), ['away.html#world=Earth']);
  assert.deepEqual(await linksIn(0, 'Observation lounge'), ['tonight.html']);
  assert.deepEqual(await linksIn(0, 'Astrometrics'), ['astrometrics.html', 'temporal.html', 'missions.html']);
  assert.deepEqual(await linksIn(2, 'Survey lab'), ['survey.html', 'xeno.html']);
  // The view is about 84 degrees across on a PC (and on a phone it follows the phone's shape: below).
  const pcFov = await p.evaluate(() => shipDecks.fov);
  assert.ok(Math.abs(pcFov - 84) < 1, `the view is ${pcFov.toFixed(1)} degrees across on a PC`);
  // The deck tabs beside the view each show their deck's number and name whole, on one line.
  assert.deepEqual(await cutOff(p, '#deck-tabs button'), [], 'a deck tab is cut off');
  assert.deepEqual(await wrapped(p, '#deck-tabs button'), [], 'a deck tab wraps');
  // The plans: another deck's sheet, and a room on it tapped, is a jump there.
  await p.click('#deck-tabs button[data-deck="2"]');
  assert.equal(await p.locator('#plan .rm').count(), 7);
  await p.locator('#plan .rm[data-room="4"] .fl').click({ force: true });
  await p.waitForFunction(() => shipDecks.room?.name === 'Main engineering', null, { timeout: 5000 });
  assert.equal(await p.locator('#where-on').textContent(), 'Main engineering3-05');
  // The tab names where you stand, as Engage's other rooms name what is on screen (it said The decks wherever she was).
  assert.equal(await p.title(), 'Main engineering · The decks · Engage');
  assert.deepEqual(await p.locator('#here-aboard a').evaluateAll(as => as.map(a => a.getAttribute('href'))), ['engineering.html']);
  // Walls hold: two seconds at a run into main engineering's bow bulkhead leaves you inside the room.
  await p.evaluate(() => { shipDecks.place(2, 40.5, 13, -Math.PI / 2); shipDecks.walk(2, 'KeyW'); });
  const held = await p.evaluate(() => shipDecks.state);
  assert.ok(held.x <= 42 - 0.29 && held.x > 40, `walked through the bulkhead to ${held.x}`);
  // Pressed against it with W held, she goes nowhere, and her eye doesn't bob as if she walked (it bobbed its full 5 cm
  // while she stood pinned against a wall or a desk, and where she stood was saved every 2 s).
  await p.evaluate(() => shipDecks.place(2, 41.68, 13, -Math.PI / 2));
  await p.waitForTimeout(300);
  await p.keyboard.down('KeyW');
  const pinned = await p.evaluate(() => new Promise(r => { const out = []; const f = () => { out.push(shipDecks.eye); if (out.length < 12) requestAnimationFrame(f); else r(out); }; requestAnimationFrame(f); }));
  await p.keyboard.up('KeyW');
  assert.ok(Math.max(...pinned) - Math.min(...pinned) < 0.002, `her eye bobs while she walks into a wall and goes nowhere: ${Math.min(...pinned).toFixed(4)} to ${Math.max(...pinned).toFixed(4)} m`);
  // Slow frames don't slow her: two seconds of W down the command spine in frames of a tenth of a second (10 a second)
  // cover what they do at 60 a second, and end inside the spine. (She moves in short steps, so the walls still hold.)
  const legs = await p.evaluate(() => [1 / 60, 0.1].map(dt => { shipDecks.place(0, 8, 13, -Math.PI / 2); shipDecks.walk(2, 'KeyW', dt); return { ...shipDecks.state, room: shipDecks.room?.name }; }));
  const [fast, slow] = legs.map(s => s.x - 8);
  assert.ok(Math.abs(slow - fast) <= 0.02 * fast, `2 s of W covered ${slow.toFixed(2)} m at 10 frames a second, ${fast.toFixed(2)} m at 60`);
  for (const s of legs) assert.ok(s.room === 'Command spine' && Math.abs(s.z - 13) < 1e-6, `2 s of W down the spine ended at ${s.x.toFixed(2)}, ${s.z.toFixed(2)} in ${s.room}`);
  assert.equal(await p.evaluate(() => shipDecks.maxDt), 0.1, 'a frame longer than a tenth of a second is counted short');
  // At main engineering's console, looking at it: the prompt names the room, and E opens it.
  const eng = stations.find(s => s.id === 'engineering');
  await p.evaluate(s => shipDecks.place(s.d, s.x, s.z + 1.2, 0), eng);
  await p.waitForFunction(() => shipDecks.near === 'engineering', null, { timeout: 5000 });
  assert.equal(await p.locator('#prompt').isVisible(), true);
  assert.equal(await p.locator('#prompt-name').innerText(), 'Main engineering');
  assert.equal(await p.locator('#prompt-go').getAttribute('href'), 'engineering.html');
  // Turned away from it, the prompt goes.
  await p.evaluate(s => shipDecks.place(s.d, s.x, s.z + 1.2, Math.PI), eng);
  await p.waitForFunction(() => shipDecks.near === null, null, { timeout: 5000 });
  await p.evaluate(s => shipDecks.place(s.d, s.x, s.z + 1.2, 0), eng);
  await p.waitForFunction(() => shipDecks.near === 'engineering', null, { timeout: 5000 });
  await p.locator('#view').focus();
  await Promise.all([p.waitForURL(/engineering\.html$/), p.keyboard.press('e')]);
  // A room opened from a console says Decks in its back link for that visit, a reload of it too, and the link leads back
  // to the decks at the console you left. It said Bridge, and only the browser's Back came back here, which an installed
  // app on an iPhone hasn't got. The same room opened any other way (a shared link, the bridge, another room) still says
  // Bridge, and so does any room you go on to from it.
  const back = () => p.locator('header a.back').evaluate(a => [a.textContent.trim(), a.getAttribute('href'), a.getAttribute('aria-label')]);
  const roomUp = () => p.waitForFunction(() => window.engineering, null, { timeout: 15000 });
  await roomUp();
  assert.deepEqual(await back(), ['Decks', 'ship.html', 'Back to the decks'], 'a room opened from a console on the decks has no way back to them');
  await p.reload();
  await roomUp();
  assert.deepEqual(await back(), ['Decks', 'ship.html', 'Back to the decks'], 'a room opened from the decks, reloaded, lost its way back to them');
  await Promise.all([p.waitForURL(/ship\.html$/), p.click('header a.back')]);
  await decksReady();
  assert.deepEqual(await p.evaluate(() => [shipDecks.room?.name, shipDecks.near]), ['Main engineering', 'engineering'], 'the way back from the room didn’t find you at its console');
  await p.goto(base + 'engineering.html');
  await roomUp();
  assert.deepEqual(await back(), ['Bridge', './', 'Back to the bridge'], 'a room opened from a link, after the decks, says Decks');
  await p.goto(base + 'ship.html');
  await decksReady();
  await p.waitForFunction(() => shipDecks.near === 'engineering', null, { timeout: 5000 });
  await p.locator('#view').focus();
  await Promise.all([p.waitForURL(/engineering\.html$/), p.keyboard.press('e')]);
  await roomUp();
  await p.goto(base + 'warp.html');
  await p.waitForFunction(() => window.warpScale, null, { timeout: 15000 });
  assert.equal(await p.locator('header a.back span').textContent(), 'Bridge', 'a room gone on to from one opened at the decks says Decks');
  await p.goto(base + 'engineering.html');
  await roomUp();
  assert.equal(await p.locator('header a.back span').textContent(), 'Bridge', 'a room opened again from another room says Decks');
  await p.goto(base + 'ship.html');
  await decksReady();
  assert.equal(await p.evaluate(() => shipDecks.room?.name), 'Main engineering', 'coming back didn’t find you where you left');
  // E in the dark of a move doesn't open the console she is leaving (the prompt stayed up under the fade, and E opened
  // main engineering's room): she lands where she was going. From the view during a jump, and from a room on the plans (Enter,
  // then E).
  for (const plans of [false, true]) {
    await p.evaluate(s => shipDecks.place(s.d, s.x, s.z + 1.2, 0), eng);
    await p.waitForFunction(() => shipDecks.near === 'engineering', null, { timeout: 5000 });
    if (plans) { await p.locator('#plan .rm[data-room="5"]').focus(); await p.keyboard.press('Enter'); } // the cargo bay
    else { await p.locator('#view').focus(); await p.evaluate(() => shipDecks.jump(0, 7)); } // the observation lounge
    await p.waitForTimeout(100);
    await p.keyboard.press('e');
    const to = plans ? 'Cargo bay' : 'Observation lounge', how = plans ? 'Enter on the plans' : 'a jump';
    await p.waitForFunction(to => shipDecks.room?.name === to, to, { timeout: 5000 }).catch(() => assert.fail(`E in the dark of ${how} opened ${p.url()}, the console she was leaving`));
    await p.waitForTimeout(600);
    assert.match(p.url(), /ship\.html$/, `E in the dark of ${how} opened ${p.url()}, the console she was leaving`);
  }
  // The bridge has three consoles that open rooms: the helm, and where those rooms' headers say they are, the warp scale
  // at the navigation console on the starboard side, forward of the captain's chair, and the system view at the science
  // console on the port side, each drawn and lit as the helm is (they stood in main engineering and the observation
  // lounge, and the bridge's other seven consoles opened nothing). E at the navigation console opens the warp scale.
  const bridgeConsoles = stations.filter(s => s.d === 0 && s.room === 1), [nav, sci] = ['warp', 'system'].map(id => bridgeConsoles.find(s => s.id === id));
  assert.deepEqual(bridgeConsoles.map(s => s.id).sort(), ['bridge', 'system', 'warp'], 'the bridge’s consoles open other rooms');
  assert.ok(nav.z > 13 && nav.x > 39.5 && sci.z < 13, `the warp scale’s console is at ${nav.x}, ${nav.z} and the system view’s at ${sci.x}, ${sci.z}`);
  assert.deepEqual(screens.filter(s => s.deck === 0 && (s.shows === 'warp' || s.shows === 'system')).map(s => s.shows).sort(), ['system', 'warp'], 'the bridge’s navigation and science consoles don’t show their rooms');
  for (const s of [sci, nav]) {
    await p.evaluate(s => { const [fx, fz] = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[s.dir]; shipDecks.place(0, s.x + fx * 1.2, s.z + fz * 1.2, Math.atan2(fx, fz)); }, s);
    await p.waitForFunction(id => shipDecks.near === id, s.id, { timeout: 5000 }).catch(() => assert.fail(`in front of the bridge’s ${s.id} console it isn’t offered`));
  }
  assert.equal(await p.locator('#prompt-go').getAttribute('href'), 'warp.html');
  await p.locator('#view').focus();
  await Promise.all([p.waitForURL(/warp\.html$/), p.keyboard.press('e')]);
  await p.goto(base + 'ship.html');
  await decksReady();
  assert.deepEqual(await p.evaluate(() => [shipDecks.room?.name, shipDecks.near]), ['Bridge', 'warp'], 'coming back from the warp scale didn’t find her at its console');
  // E with no console in front says why, in the prompt's place, for a moment, and to a screen reader by the status line
  // (the line on the view isn't in the page's reading until it shows): on the bridge, beside the captain's chair facing
  // port, to walk up to a console showing a room and face it; in a crew cabin, which has none, that nothing in there
  // opens a room. At the helm E still opens it.
  const frame2 = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  // How bright the middle of the view is, `size` px square, 0 to 255 (the view's own canvas, as the screen shows it).
  const bright = async (size = 60) => {
    const v = await p.locator('#view').boundingBox();
    const png = (await p.screenshot({ clip: { x: v.x + v.width / 2 - size / 2, y: v.y + v.height / 2 - size / 2, width: size, height: size } })).toString('base64');
    return p.evaluate(async src => {
      const img = new Image(); img.src = `data:image/png;base64,${src}`; await img.decode();
      const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }), g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
      return sum / (d.length / 4) / 3;
    }, png);
  };
  const said = () => p.evaluate(() => { const s = document.getElementById('said'); return s && s.checkVisibility() ? [s.textContent, document.getElementById('say').textContent.trim()] : null; });
  await p.evaluate(() => shipDecks.place(0, 39, 13, 0));
  await frame2();
  await p.locator('#view').focus();
  await p.keyboard.press('e');
  assert.deepEqual(await said(), ['Walk up to a console showing a room, and face it.', 'Walk up to a console showing a room, and face it.'], 'E with no console in front said nothing');
  assert.match(p.url(), /ship\.html$/);
  await p.waitForFunction(() => !document.getElementById('said').checkVisibility(), null, { timeout: 3000 }).catch(() => assert.fail('the line E gave stayed up'));
  await p.evaluate(() => shipDecks.place(1, 38, 8.5, 0)); // the gym: nothing in it opens anything (a cabin's desk opens its officer's log)
  await p.keyboard.press('e');
  assert.deepEqual(await said(), ['Nothing in here opens a room. The deck plans take you to one that does.', 'Nothing in here opens a room. The deck plans take you to one that does.'], 'E in the gym said nothing');
  const helm = stations.find(s => s.id === 'bridge');
  await p.evaluate(s => shipDecks.place(s.d, s.x - 1.2, s.z, -Math.PI / 2), helm); // its screen faces west
  await p.waitForFunction(() => shipDecks.near === 'bridge', null, { timeout: 5000 });
  assert.equal(await said(), null, 'the line E gave stayed up with the helm’s prompt');
  await Promise.all([p.waitForURL(u => new URL(u).pathname === '/'), p.keyboard.press('e')]);
  await p.goto(base + 'ship.html');
  await decksReady();
  // A lift: 2 takes you to deck 2, standing where you stood.
  await p.evaluate(() => shipDecks.place(2, 16, 9, 0));
  assert.equal(await p.locator('#lift-pick').isVisible(), true);
  assert.deepEqual(await cutOff(p, '#lift-pick button'), [], 'a deck in the lift is cut off');
  await p.locator('#view').focus();
  await p.keyboard.press('2');
  await p.waitForFunction(() => shipDecks.state.d === 1, null, { timeout: 5000 });
  assert.equal(await p.evaluate(() => shipDecks.room?.name), 'Lift');
  assert.equal(await p.title(), 'Lift, deck 2 · The decks · Engage', 'a lift’s tab doesn’t say its deck');
  assert.equal(await p.locator('#deck-tabs button[aria-pressed="true"]').getAttribute('data-deck'), '1');
  // A console is offered only in its own room: in the command spine, beside the ready room's and communications'
  // walls and looking at where The long way home's and Distress call's consoles stand behind them, nothing is.
  for (const [x, z, id] of [[28.8, 11.32, 'longway'], [13.2, 11.32, 'distress']]) {
    const s = stations.find(t => t.id === id);
    await p.evaluate(([x, z, yaw]) => shipDecks.place(0, x, z, yaw), [x, z, Math.atan2(-(s.x - x), -(s.z - z))]);
    await frame2();
    assert.equal(await p.evaluate(() => shipDecks.room?.name), 'Command spine');
    assert.equal(await p.evaluate(() => shipDecks.near), null, `${id}'s console is offered through the wall, from the spine`);
  }
  // The prompt goes by the screen you look at, not by the console nearest your feet: the Kobayashi Maru's 3.6 m wall
  // screen from near its south end and from across the briefing room, and of communications' two consoles side by side,
  // the one whose screen is before you, from nearer the other.
  for (const [x, z, yaw, id] of [[19.2, 9.7, 1.1, 'maru'], [20.5, 9.6, Math.PI / 2, 'maru'], [8.6, 9, -0.954, 'contact'], [9.4, 9, 0.954, 'radio']]) {
    await p.evaluate(([x, z, yaw]) => shipDecks.place(0, x, z, yaw), [x, z, yaw]);
    await frame2();
    assert.equal(await p.evaluate(() => shipDecks.near), id, `at ${x}, ${z} facing ${yaw} the prompt isn't for ${id}`);
  }
  // And only while some of its screen is on screen: 1.6 m in front of the helm, turned 66 degrees either way (looking at
  // ops, or the windows) it isn't offered, where it was to 69 degrees; turned 30 it is.
  const nearTurned = (page, deg) => page.evaluate(([s, deg]) => {
    const [fx, fz] = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[s.dir];
    shipDecks.place(0, s.x + fx * 1.6, s.z + fz * 1.6, Math.atan2(fx, fz) + deg * Math.PI / 180);
    return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(shipDecks.near))));
  }, [helm, deg]);
  for (const [deg, id] of [[66, null], [-66, null], [30, 'bridge']]) assert.equal(await nearTurned(p, deg), id, `on a PC, 1.6 m in front of the helm and turned ${deg} degrees, the prompt is for ${id}`);
  // A room tapped on the plans while the lift's fade is still running takes you to that room: not to the lift's deck at
  // the room's spot, which is crew cabin B's wall for communications.
  await p.evaluate(() => shipDecks.place(0, 16, 9, 0));
  await p.evaluate(async () => { shipDecks.ride(1); await new Promise(r => setTimeout(r, 100)); shipDecks.jump(0, 5); });
  await p.waitForTimeout(1300);
  assert.deepEqual(await p.evaluate(() => [shipDecks.state.d, shipDecks.room?.name]), [0, 'Communications'], 'a tap on the plans during a lift ride went astray');
  // Two quick taps 400 ms apart: the first one's fade ending (480 ms after it) doesn't hand the controls back while the
  // second is still under way: a lift ride asked for 250 ms after the second, in its dark (it lands at 260 ms, on a
  // timer set first, so it comes after), is refused, as in any fade.
  await p.evaluate(async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    shipDecks.jump(0, 4);
    await wait(400);
    shipDecks.jump(0, 4);
    await wait(250);
    shipDecks.ride(2);
  });
  await p.waitForTimeout(1400);
  assert.equal(await p.evaluate(() => shipDecks.state.d), 0, 'the controls came back before the second tap had landed');
  // A lift's deck pressed as the fade clears (its decks show at the fade's darkest) is ridden once the fade has cleared,
  // not dropped: 30, 100 and 180 ms after they show. Another move made before then forgets it, so it can't fire late.
  const pressAfter = (ms, then) => p.evaluate(([ms, then]) => new Promise(done => {
    shipDecks.place(0, 8, 13, -Math.PI / 2);
    const pick = document.getElementById('lift-pick');
    const seen = new MutationObserver(() => {
      if (pick.hidden) return;
      seen.disconnect();
      setTimeout(() => { pick.querySelector('button[data-deck="1"]').click(); if (then) shipDecks.jump(0, 7); done(); }, ms);
    });
    seen.observe(pick, { attributes: true, attributeFilter: ['hidden'] });
    shipDecks.jump(0, 4); // deck 1's lift
  }), [ms, then]);
  for (const ms of [30, 100, 180]) {
    await pressAfter(ms);
    await p.waitForFunction(() => shipDecks.state.d === 1 && shipDecks.room?.name === 'Lift', null, { timeout: 3000 }).catch(() => assert.fail(`deck 2 pressed ${ms} ms after the lift's decks showed wasn't ridden`));
  }
  await pressAfter(100, true);
  await p.waitForTimeout(1500);
  assert.deepEqual(await p.evaluate(() => [shipDecks.state.d, shipDecks.room?.name]), [0, 'Observation lounge'], 'a lift ride pressed as the fade cleared fired after another move');
  // The sky follows the bridge: holding at Proxima Centauri, under her own name.
  // She arrived as the bridge brings her in, facing the star (the viewscreen's heading, which is her bow) and a little
  // off it, so the bridge's card says the star is off the bow.
  const AU_PER_PC = 206264.8;
  const { proxima, toProxima, proximaColour, ran, alcyone, toAlcyone, rigil, toRigil } = await p.evaluate(async () => {
    const c = await (await import('./js/catalog.js')).loadCatalog(), out = {};
    for (const [k, name] of [['proxima', 'Proxima Centauri'], ['ran', 'Ran'], ['alcyone', 'Alcyone'], ['rigil', 'Rigil Kentaurus']]) {
      const i = c.byName.get(name), P = [...c.pos.slice(i * 3, i * 3 + 3)], l = Math.hypot(...P);
      out[k] = i; out[`to${k[0].toUpperCase()}${k.slice(1)}`] = P.map(v => v / l); // the way to it from Sol
      out[`${k}Colour`] = [...c.color.slice(i * 3, i * 3 + 3)].map(v => +v.toFixed(3));
    }
    return out;
  });
  await p.evaluate(([i, d]) => localStorage.setItem('engage.v1', JSON.stringify({ seenIntro: true, opts: { sound: false }, at: i, offset: d.map(v => -v * 1e-4), yaw: Math.atan2(d[1], d[0]), pitch: Math.asin(d[2]), ship: { name: 'Calypso', registry: 'NCC-74210' } })), [proxima, toProxima]);
  await p.reload();
  await decksReady();
  await p.evaluate(() => shipDecks.place(0, 37.4, 13.3, 0));
  assert.match(await p.locator('#here-desc').innerText(), /Out there now: Proxima b below, Proxima Centauri off the bow\.$/);
  assert.deepEqual(await p.evaluate(() => [shipDecks.outside.star, shipDecks.outside.planet]), ['Proxima Centauri', 'Proxima b']);
  assert.match(await p.locator('#block').innerText(), /USS Calypso, NCC-74210/);
  assert.equal(await p.locator('#ship-eyebrow').textContent(), 'Engage · USS Calypso', 'the header doesn’t name her');
  assert.match(await p.locator('#block').innerText(), /Holding at Proxima Centauri, above Proxima b/);
  // Her star lights the cabins in its own colour: a red dwarf's light is redder than the Sun's.
  assert.deepEqual(await p.evaluate(() => shipDecks.sunlight), { intensity: 0.25, color: proximaColour }, 'Proxima Centauri lights the cabins in another colour');
  assert.deepEqual(await p.evaluate(() => shipDecks.below), { name: 'Proxima b', art: 'earth', seed: 8286 }, 'Proxima b isn’t painted as the viewscreen paints it');
  // At Proxima Centauri the transporter beams down to Proxima b below, its console and the room's card alike; the lab grows
  // for it and the survey opens its file; the system view flies in to it; astrometrics, Earth's sky tonight and the radio
  // room turn to her star. A room with nothing to point at (the temporal archive) opens as ever.
  const away = stations.find(s => s.id === 'away'), [ax, az] = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[away.dir];
  await p.evaluate(([s, ax, az]) => shipDecks.place(s.d, s.x + ax * 1.2, s.z + az * 1.2, Math.atan2(ax, az)), [away, ax, az]);
  await p.waitForFunction(() => shipDecks.near === 'away', null, { timeout: 5000 });
  assert.equal(await p.locator('#prompt-go').getAttribute('href'), 'away.html#world=Proxima%20b', 'the transporter doesn’t beam down to the planet below');
  assert.deepEqual(await p.locator('#here-aboard a').evaluateAll(as => as.map(a => a.getAttribute('href'))), ['away.html#world=Proxima%20b']);
  assert.deepEqual(await linksIn(2, 'Survey lab'), ['survey.html#M', 'xeno.html#world=Proxima%20b']);
  assert.deepEqual(await linksIn(0, 'Observation lounge'), ['tonight.html#star=Proxima%20Centauri']);
  assert.deepEqual(await linksIn(0, 'Bridge'), ['./', 'warp.html', 'system.html#star=Proxima%20Centauri&planet=Proxima%20b']);
  assert.deepEqual(await linksIn(0, 'Astrometrics'), ['astrometrics.html#star=Proxima%20Centauri', 'temporal.html', 'missions.html']);
  assert.deepEqual(await linksIn(0, 'Communications'), ['radio.html#star=Proxima%20Centauri', 'contact.html', 'distress.html']);
  // After a flight her bow faces the star, and the planet below sits on her side away from it, abaft the starboard beam,
  // where the bridge's side windows show it at least half lit (ahead of the beam, as it always was, it was lit from
  // behind: a dark disc with a thin rim, 14% lit). From beside the starboard consoles, looking at it, it fills the
  // middle of the view.
  await p.waitForFunction(() => shipDecks.planetShown, null, { timeout: 15000 });
  const seen = await p.evaluate(() => shipDecks.planetSeen), abeam = Math.atan2(seen.dir[2], seen.dir[0]) * 180 / Math.PI;
  assert.ok(seen.lit >= 0.5 && abeam > 41 && abeam < 100.01 && seen.dir[1] < 0, `after a flight the planet below is ${abeam.toFixed(0)} degrees off the bow, ${Math.round(seen.lit * 100)}% lit`);
  await p.evaluate(d => shipDecks.place(0, 41, 17.6, Math.atan2(-d[0], -d[2]), Math.asin(d[1])), seen.dir);
  await frame2();
  const disc = await bright();
  assert.ok(disc > 25, `the planet below doesn’t show through the bridge’s starboard windows (the middle of the view is ${disc.toFixed(0)} bright)`);
  // The bridge flying her between Sol and Proxima Centauri in another tab: each new sky, its planet in view through the
  // bridge's starboard windows, leaves nothing behind on the graphics card (the planet's old texture went with it).
  const bridgeSaves = change => p.evaluate(change => { const s = JSON.parse(localStorage.getItem('engage.v1')); Object.assign(s, change); localStorage.setItem('engage.v1', JSON.stringify(s)); dispatchEvent(new StorageEvent('storage', { key: 'engage.v1' })); }, change);
  await p.evaluate(() => shipDecks.place(0, 41, 17.5, Math.atan2(-Math.cos(70 * Math.PI / 180), -Math.sin(70 * Math.PI / 180)), -0.1));
  const flown = [];
  for (const k of [1, 2, 3, 4]) {
    await bridgeSaves({ at: k % 2 ? 0 : proxima, offset: null });
    await p.waitForFunction(k => shipDecks.planetShown && shipDecks.outside.planet === (k % 2 ? 'Earth' : 'Proxima b'), k, { timeout: 15000 });
    await frame2();
    flown.push(await p.evaluate(() => shipDecks.gl));
  }
  assert.deepEqual(flown[3], flown[1], `each new sky left something on the graphics card: ${JSON.stringify(flown)}`);
  // A save that doesn't move her (the warp slider, a new name: the bridge saves for those too) leaves the sky as it is:
  // the planet doesn't blink out, nothing is painted again, and only the words follow. A turn of her bow makes a new sky
  // but keeps the planet as it was painted, and turned back as she was, nothing more is left on the graphics card.
  const made = () => p.evaluate(() => [shipDecks.skies, shipDecks.paints]);
  const [skies0, paints0] = await made();
  await bridgeSaves({ warp: 3, ship: { name: 'Endeavour', registry: 'NCC-71805' } });
  assert.equal(await p.evaluate(() => shipDecks.planetShown), true, 'a save that doesn’t move her blanked the planet');
  assert.deepEqual(await made(), [skies0, paints0], 'a save that doesn’t move her made the sky again');
  assert.match(await p.locator('#block').innerText(), /USS Endeavour, NCC-71805/);
  assert.equal(await p.locator('#ship-eyebrow').textContent(), 'Engage · USS Endeavour', 'the header doesn’t follow a new name');
  for (const yaw of [2.2, Math.atan2(toProxima[1], toProxima[0])]) {
    await bridgeSaves({ yaw });
    assert.equal(await p.evaluate(() => shipDecks.planetShown), true, 'a turn of her bow blanked the planet');
    await frame2();
  }
  assert.deepEqual(await made(), [skies0 + 2, paints0], 'a turn of her bow didn’t make a new sky, or painted the planet again');
  assert.deepEqual(await p.evaluate(() => shipDecks.gl), flown[3], 'a turn of her bow left something on the graphics card');
  // At the system view's console its Open link names the star she holds at, and follows her when the bridge moves on.
  const sys = stations.find(s => s.id === 'system'), [sx, sz] = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[sys.dir];
  await p.evaluate(([s, sx, sz]) => shipDecks.place(s.d, s.x + sx * 1.2, s.z + sz * 1.2, Math.atan2(sx, sz)), [sys, sx, sz]);
  await p.waitForFunction(() => shipDecks.near === 'system', null, { timeout: 5000 });
  assert.equal(await p.locator('#prompt-go').getAttribute('href'), 'system.html#star=Proxima%20Centauri&planet=Proxima%20b');
  await bridgeSaves({ at: 0, offset: null });
  assert.equal(await p.locator('#prompt-go').getAttribute('href'), 'system.html#star=Sol&planet=Earth', 'the system view’s console still links to the last star');
  // Stars go by the bridge's names: Epsilon Eridani, not the catalogue's Ran, and the Pleiades in the middle of a
  // sentence, not Alcyone. The system view's link keeps the catalogue's name, which is what that room looks up.
  // There the bridge holds close by the star, nowhere near a planet's orbit, so nothing is below her: the title block
  // and the card name no planet (they said she was above Ægir, 3.5 AU out), the system view opens at the star among its
  // worlds, the transporter opens as ever, and the survey still opens Ægir's file.
  await bridgeSaves({ at: ran });
  assert.match(await p.locator('#block').innerText(), /OUTSIDE\s+Holding at Epsilon Eridani$/);
  assert.equal(await p.evaluate(() => shipDecks.outside.star), 'Epsilon Eridani');
  assert.deepEqual(await p.evaluate(() => [shipDecks.outside.planet, shipDecks.planetShown]), [null, false], 'a planet is below her at Epsilon Eridani');
  assert.match(await p.locator('#here-desc').innerText(), /Out there now: Epsilon Eridani [a-z ]+\.$/);
  assert.equal(await p.locator('#prompt-go').getAttribute('href'), 'system.html#star=Ran');
  assert.deepEqual(await linksIn(2, 'Transporter room'), ['away.html']);
  assert.deepEqual(await linksIn(2, 'Survey lab'), ['survey.html#J', 'xeno.html']);
  await p.evaluate(([s, sx, sz]) => shipDecks.place(s.d, s.x + sx * 1.2, s.z + sz * 1.2, Math.atan2(sx, sz)), [sys, sx, sz]); // back at the bridge's science console
  await bridgeSaves({ at: alcyone });
  assert.match(await p.locator('#block').innerText(), /OUTSIDE\s+Holding at the Pleiades$/);
  // The suns outside are the stars within 0.01 pc of her (about 2,000 AU), as on the viewscreen. At Alpha Centauri, held
  // 0.26 AU off Rigil Kentaurus as the bridge holds there, Toliman is 25 AU off, about magnitude -19: a second sun, not
  // a point among the stars.
  await bridgeSaves({ at: rigil, offset: toRigil.map(v => -v * 0.26 / AU_PER_PC) });
  assert.deepEqual(await p.evaluate(() => shipDecks.suns), ['Rigil Kentaurus', 'Toliman']);
  // Each sun's glare is as wide as it is bright from where she holds, by the viewscreen's rule: Toliman, 25 AU off, a
  // lesser glare than the star she holds 0.26 AU from.
  const [rigilGlare, tolimanGlare] = await p.evaluate(() => shipDecks.glares);
  assert.ok(rigilGlare.glow > 2 * tolimanGlare.glow, `Rigil Kentaurus’s glare is ${rigilGlare.glow} degrees, Toliman’s ${tolimanGlare.glow}`);
  // Home from Proxima Centauri, her bow toward the Sun: the Sun from Earth's orbit outshines its side of the sky, its
  // glare 7.6 degrees as on the viewscreen. It was a small disc in a glare not much wider, one more bright star: the
  // middle of the view round it was 28 bright of 255, and is now about 80.
  await bridgeSaves({ at: 0, offset: toProxima.map(v => v / AU_PER_PC), yaw: Math.atan2(-toProxima[1], -toProxima[0]), pitch: Math.asin(-toProxima[2]) });
  await p.evaluate(() => shipDecks.place(0, 40.5, 13, -Math.PI / 2, 0));
  await frame2();
  assert.deepEqual(await p.evaluate(() => shipDecks.glares), [{ star: 'Sol', glow: 7.64, bright: 1 }]);
  const sunlit = await bright(120);
  assert.ok(sunlit > 55, `the Sun from Earth’s orbit doesn’t outshine the sky round it: the middle of the view is ${sunlit.toFixed(0)} bright`);
  // Held 14 light years out from the Pleiades, as the bridge holds there, the cluster's star is one among the others,
  // with no glare, and the card says where it is: off the bow, which faces it.
  await bridgeSaves({ at: alcyone, offset: toAlcyone.map(v => -v * 885000 / AU_PER_PC), yaw: Math.atan2(toAlcyone[1], toAlcyone[0]), pitch: Math.asin(toAlcyone[2]) });
  assert.deepEqual(await p.evaluate(() => shipDecks.suns), [], 'the Pleiades’ star, 14 light years off, is drawn as a sun');
  assert.equal(await p.evaluate(() => shipDecks.sunlight.intensity), 0, 'the Pleiades’ star, 14 light years off, lights the cabins');
  assert.match(await p.locator('#here-desc').innerText(), /Out there now: the Pleiades off the bow\.$/);
  // A save the bridge would mend doesn't stop the decks: with a null and junk in the log and a star past the
  // catalogue's end, they start, and she is at Sol with Earth below, as the bridge would have her.
  await p.evaluate(() => localStorage.setItem('engage.v1', JSON.stringify({ seenIntro: true, opts: { sound: false }, at: 999999, log: [null, 'x', 42, { star: 'Vega' }] })));
  await p.reload();
  await decksReady();
  assert.deepEqual(await p.evaluate(() => shipDecks.outside), { star: 'Sol', planet: 'Earth', at: 0 }, 'a star past the catalogue’s end isn’t Sol');
  assert.match(await p.locator('#block').innerText(), /OUTSIDE\s+Earth orbit$/i);
  // On a wide monitor the view widens with the window, the side column staying 380 px wide: at 1920 x 1080 it stopped at
  // a near-square 878 x 860, with 300 px of empty page either side.
  await p.setViewportSize({ width: 1920, height: 1080 });
  const wide = await p.evaluate(() => { const v = document.getElementById('view').getBoundingClientRect(), s = document.querySelector('.side').getBoundingClientRect(); return { w: v.width, h: v.height, side: s.width, left: v.left, right: innerWidth - s.right }; });
  assert.ok(wide.w / wide.h > 1.5 && Math.abs(wide.side - 380) < 0.5 && Math.abs(wide.left - wide.right) < 1, `at 1920 x 1080 the view is ${Math.round(wide.w)} x ${Math.round(wide.h)} beside a column ${wide.side} px wide, ${Math.round(wide.left)} px in from the left and ${Math.round(wide.right)} px from the right`);
  // With a mouse the sheet's rooms are enough: no list of them under it (a phone has one, below).
  assert.equal(await p.locator('#room-list').isVisible(), false, 'a PC has the list of rooms under the sheet');
  // On a phone: no sideways scroll, a pad to walk with, and Open to tap at a console.
  await p.setViewportSize({ width: 390, height: 844 });
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'the decks are wider than the phone');
  await sc.close();
  const ph = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await ph.addInitScript(() => { if (!localStorage.getItem('engage.v1')) localStorage.setItem('engage.v1', JSON.stringify({ seenIntro: true, opts: { sound: false } })); });
  const q = await ph.newPage();
  q.on('pageerror', e => problems.push(e.message));
  await q.goto(base + 'ship.html');
  await q.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  assert.equal(await q.locator('#pad').isVisible(), true, 'no pad to walk with on a phone');
  assert.match(await q.locator('#walk-note').innerText(), /At a console showing a room, tap it; in a lift, tap a deck\. The deck plans below take you to any room\.$/, 'the phone’s note under the view leaves out the consoles, the lift or the plans');
  // Held upright a phone sees the bridge's consoles and the windows, not a slice of one console; on its side, no fisheye.
  const upright = await q.evaluate(() => shipDecks.fov);
  assert.ok(upright >= 58, `the view is ${upright.toFixed(1)} degrees across on a phone held upright`);
  // The hint to drag and use the pad shows until you first look, but never over the lift's decks; one drag across the
  // view turns her and the hint goes for good. A finger on the view leaves no focus ring round it (a phone has no keys).
  const hintShown = () => q.evaluate(() => !document.getElementById('look-hint').hidden);
  assert.equal(await hintShown(), true, 'no hint on a phone at first');
  await q.evaluate(() => shipDecks.place(0, 16, 9.2, 0));
  await q.waitForTimeout(200);
  assert.equal(await hintShown(), false, 'the look hint lies over the lift’s decks');
  await q.evaluate(() => shipDecks.place(0, 8, 13, -Math.PI / 2));
  await q.waitForTimeout(200);
  assert.equal(await hintShown(), true, 'the hint didn’t come back out of the lift');
  const cdp = await ph.newCDPSession(q);
  const vb = await q.locator('#view').boundingBox(), yaw0 = (await q.evaluate(() => shipDecks.state)).yaw;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: vb.x + vb.width * 0.6, y: vb.y + vb.height * 0.4, id: 2 }] });
  for (let k = 1; k <= 4; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: vb.x + vb.width * 0.6 - k * 20, y: vb.y + vb.height * 0.4, id: 2 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.ok(Math.abs((await q.evaluate(() => shipDecks.state)).yaw - yaw0) > 0.1, 'a drag across the view didn’t turn her');
  await q.waitForTimeout(300);
  assert.equal(await hintShown(), false, 'the look hint came back after a drag');
  assert.equal(await q.evaluate(() => document.activeElement === document.getElementById('view')), false, 'a touch on the view gave it the keyboard and its focus ring');
  // The plans are below the view on a phone, out of sight: a button at the view's top right, 44 px each way, scrolls to
  // them, and a room tapped there brings the view back up with the fade, so you see where you arrive.
  const chip = await q.locator('#plans-chip').boundingBox(), vbox = await q.locator('#view').boundingBox();
  assert.ok(chip && chip.width >= 44 && chip.height >= 44, `the deck plans' button is ${chip?.width} x ${chip?.height} px`);
  assert.ok(chip.x >= vbox.x && chip.y >= vbox.y && chip.x + chip.width <= vbox.x + vbox.width && chip.y + chip.height <= vbox.y + vbox.height && chip.x + chip.width > vbox.x + vbox.width * 0.75, 'the deck plans’ button isn’t at the view’s top right');
  assert.equal(await q.locator('#plans-chip').innerText(), 'DECK PLANS');
  await q.locator('#plans-chip').tap();
  await q.waitForFunction(() => { const t = document.querySelector('.plans').getBoundingClientRect().top; return t >= 0 && t < innerHeight / 2; }, null, { timeout: 3000 })
    .catch(async () => assert.fail(`the deck plans' button left the plans' top at ${await q.evaluate(() => document.querySelector('.plans').getBoundingClientRect().top)} px`));
  await q.locator('#plan .rm[data-room="7"] .fl').tap({ force: true });
  await q.waitForFunction(() => { const t = document.getElementById('view').getBoundingClientRect().top; return t >= -1 && t <= 80; }, null, { timeout: 2000 })
    .catch(async () => assert.fail(`a room tapped on the plans left the view's top at ${await q.evaluate(() => document.getElementById('view').getBoundingClientRect().top)} px`));
  await q.waitForFunction(() => shipDecks.room?.name === 'Observation lounge', null, { timeout: 5000 });
  // Under the sheet a phone has the shown deck's rooms as buttons too (the sheet's rooms are 15 to 70 px a side there):
  // by number, two to a row, each 44 px tall at least, the room you're in marked. One tapped takes you there as the
  // sheet does, the view brought back up; another deck's tab shows its rooms.
  const list = () => q.locator('#room-list button').evaluateAll(bs => bs.map(b => { const r = b.getBoundingClientRect(); return { t: b.textContent, x: Math.round(r.left), h: r.height, w: r.width, cut: b.scrollWidth > b.clientWidth, cur: b.getAttribute('aria-current') }; }));
  let rooms = await list();
  assert.deepEqual(rooms.map(r => r.t), ['1-01 Command spine', '1-02 Bridge', '1-03 Ready room', '1-04 Briefing room', '1-05 Lift', '1-06 Communications', '1-07 Astrometrics', '1-08 Observation lounge', '1-09 Captain’s quarters']);
  assert.ok(rooms.every(r => r.h >= 44 && r.w >= 120 && !r.cut), `the rooms under the sheet are ${JSON.stringify(rooms.map(r => [r.t, Math.round(r.w), r.h, r.cut]))}`);
  assert.equal(new Set(rooms.map(r => r.x)).size, 2, 'the rooms under the sheet aren’t two to a row');
  assert.deepEqual(rooms.filter(r => r.cur).map(r => [r.t, r.cur]), [['1-08 Observation lounge', 'location']], 'the room you’re in isn’t marked in the list');
  assert.equal(await q.locator('#room-list').getAttribute('aria-label'), 'Rooms on deck 1, Command');
  await q.locator('#room-list button[data-room="2"]').tap();
  await q.waitForFunction(() => shipDecks.room?.name === 'Ready room', null, { timeout: 5000 }).catch(() => assert.fail('the ready room tapped in the list didn’t take you there'));
  await q.waitForFunction(() => { const t = document.getElementById('view').getBoundingClientRect().top; return t >= -1 && t <= 80; }, null, { timeout: 3000 })
    .catch(async () => assert.fail(`a room tapped in the list left the view's top at ${await q.evaluate(() => document.getElementById('view').getBoundingClientRect().top)} px`));
  assert.deepEqual((await list()).filter(r => r.cur).map(r => r.t), ['1-03 Ready room']);
  await q.locator('#deck-tabs button[data-deck="2"]').tap();
  rooms = await list();
  assert.deepEqual(rooms.map(r => r.t.slice(0, 4)), ['3-01', '3-02', '3-03', '3-04', '3-05', '3-06', '3-07'], 'deck 3’s tab didn’t list its rooms');
  assert.deepEqual(rooms.filter(r => r.cur), [], 'a room is marked on another deck’s list');
  await q.locator('#deck-tabs button[data-deck="0"]').tap();
  // At Bridge settings' largest text no name breaks inside a word ("Communica-tions" did): each word on one line.
  const brokenWords = () => q.locator('#room-list span').evaluateAll(ss => ss.flatMap(s => {
    const t = s.firstChild, out = [];
    for (const m of t.textContent.matchAll(/\S+/g)) { const r = document.createRange(); r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length); if (new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 1) out.push(m[0]); }
    return out;
  }));
  for (const text of ['largest', null]) {
    await q.evaluate(t => { localStorage.setItem('engage.prefs', JSON.stringify(t ? { text: t } : {})); dispatchEvent(new StorageEvent('storage', { key: 'engage.prefs' })); }, text);
    await q.waitForFunction(t => (document.documentElement.dataset.text || null) === t, text);
    assert.deepEqual(await brokenWords(), [], `a room's name breaks inside a word in the list at ${text || 'the usual'} text size`);
    assert.ok((await list()).every(r => r.h >= 44 && !r.cut), `a room in the list is cut off or too small at ${text || 'the usual'} text size`);
  }
  // A thumb resting on the pad near its middle doesn't walk her (6 px off it, held a second); pushed to the rim, it does.
  const thumb = async (off, ms) => {
    await q.locator('#pad').scrollIntoViewIfNeeded();
    const b = await q.locator('#pad').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y - off, id: 1 }] });
    await q.waitForTimeout(ms);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await q.evaluate(() => shipDecks.place(0, 8, 13, -Math.PI / 2));
  await q.waitForTimeout(300);
  const rest = await q.evaluate(() => shipDecks.state);
  await thumb(6, 1000);
  assert.deepEqual(await q.evaluate(() => shipDecks.state), rest, 'a thumb resting near the pad’s middle walked her');
  await thumb(46, 1000);
  assert.ok(await q.evaluate(() => shipDecks.state.x) > rest.x + 0.5, 'the pad pushed to its rim didn’t walk her');
  // Pushed out to its rim the pad runs, as Shift does on a PC (a phone topped out at a walk), and the knob shows it bright
  // amber. It runs on while the thumb wavers just inside the rim, and walks again once the thumb comes back in or lets go.
  // Short of the rim it walks. The note under the view says so.
  // (A touch's moves reach the page at the next frame, which is slow here: each check waits for the knob to follow.)
  const pb = await q.locator('#pad').boundingBox(), px = pb.x + pb.width / 2, py = pb.y + pb.height / 2;
  const padAt = async (type, off) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: px, y: py - off, id: 4 }] });
    await q.waitForFunction(o => { const k = document.getElementById('knob'), r = k.parentElement.getBoundingClientRect(); return Math.abs(new DOMMatrix(getComputedStyle(k).transform).f + Math.min(o, r.width / 2 - 12)) < 1; }, off, { timeout: 5000 });
  };
  const runState = () => q.evaluate(() => [shipDecks.running, document.getElementById('pad').classList.contains('run')]);
  await padAt('touchStart', 38);
  assert.deepEqual(await runState(), [false, false], 'the pad short of its rim runs');
  assert.equal(await q.locator('#knob').evaluate(k => getComputedStyle(k).boxShadow), 'none', 'the knob glows at a walk');
  await padAt('touchMove', 60);
  assert.deepEqual(await runState(), [true, true], 'the pad pushed to its rim doesn’t run');
  assert.deepEqual(await q.locator('#knob').evaluate(k => [getComputedStyle(k).backgroundColor, getComputedStyle(k).boxShadow !== 'none']), ['rgb(255, 181, 74)', true], 'the knob isn’t bright amber at the rim');
  await padAt('touchMove', 42);
  assert.deepEqual(await runState(), [true, true], 'a thumb wavering just inside the rim stopped the run');
  await padAt('touchMove', 36);
  assert.deepEqual(await runState(), [false, false], 'the thumb brought back in from the rim still runs');
  await padAt('touchMove', 60);
  assert.equal(await q.evaluate(() => shipDecks.running), true);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await q.waitForFunction(() => !document.getElementById('knob').style.transform, null, { timeout: 5000 });
  assert.deepEqual(await runState(), [false, false], 'the pad let go at its rim still runs');
  assert.match(await q.locator('#walk-note').innerText(), /^Walk with the pad, pushed to its rim to run, and drag anywhere else to look\./, 'the phone’s note doesn’t say the pad runs at its rim');
  // A phone's narrower view needs a real turn toward a console: the helm from 1.6 m, turned 60 degrees, is off the screen and
  // not offered; turned 20, it is.
  for (const [deg, id] of [[60, null], [-60, null], [20, 'bridge']]) assert.equal(await nearTurned(q, deg), id, `on a phone, 1.6 m in front of the helm and turned ${deg} degrees, the prompt is for ${id}`);
  await q.evaluate(s => shipDecks.place(s.d, s.x, s.z + 1.2, 0), eng);
  await q.waitForFunction(() => shipDecks.near === 'engineering', null, { timeout: 5000 });
  const open = await q.locator('#prompt-go').boundingBox();
  assert.ok(open && open.height >= 44, 'Open is too small to tap');
  assert.equal(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'the decks are wider than the phone');
  // A console's screen is a button too: 1.4 m from the survey's console, looking at its screen (which says TAP TO
  // OPEN), a tap on the middle of the view opens the survey. Turned to a wall, a tap there opens nothing, and a drag
  // across the screen turns the view and opens nothing.
  const survey = stations.find(s => s.id === 'survey'), at = (yaw, pitch) => q.evaluate(([s, yaw, pitch]) => shipDecks.place(s.d, s.x + 1.4, s.z, yaw, pitch), [survey, yaw, pitch]);
  const touch = async (dx = 0) => {
    const b = await q.locator('#view').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 3 }] });
    for (let k = 1; k <= 3 && dx; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + k * dx / 3, y, id: 3 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const look = Math.atan2(1.16 - 1.62, 1.44); // down at the middle of its screen
  await q.evaluate(() => document.getElementById('view').scrollIntoView());
  await at(0, look); // facing the lab's north wall
  await touch();
  await q.waitForTimeout(600);
  assert.match(q.url(), /ship\.html$/, 'a tap on a wall opened a room');
  await at(Math.PI / 2, look);
  await touch(60);
  await q.waitForTimeout(600);
  assert.match(q.url(), /ship\.html$/, 'a drag across a console’s screen opened its room');
  assert.ok(Math.abs((await q.evaluate(() => shipDecks.state)).yaw - Math.PI / 2) > 0.1, 'a drag across a console’s screen didn’t turn her');
  await at(Math.PI / 2, look);
  await Promise.all([q.waitForURL(/survey\.html$/, { timeout: 5000 }), touch()]).catch(async () => assert.fail(`a tap on the survey's screen left the page at ${q.url()}`));
  await q.goto(base + 'ship.html');
  await q.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await q.setViewportSize({ width: 844, height: 390 });
  await q.waitForFunction(() => shipDecks.fov > 70, null, { timeout: 5000 });
  const sideways = await q.evaluate(() => shipDecks.fov);
  assert.ok(sideways <= 105, `the view is ${sideways.toFixed(1)} degrees across on a phone on its side`);
  await ph.close();
}

// A phone on its side: the header goes compact and the view takes the rest of the first screen, so the pad is whole on
// it, its foot inside the screen with room to spare, at the usual text size and at Largest (on a small phone it ran
// 13 px off the bottom, and at Largest on any phone on its side), with nothing scrolling sideways.
{
  for (const [w, h, text] of [[844, 390, 'standard'], [740, 360, 'largest']]) {
    const lc = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    await lc.addInitScript(SEED);
    await lc.addInitScript(t => localStorage.setItem('engage.prefs', JSON.stringify({ text: t })), text);
    const p = watch(await lc.newPage());
    await p.goto(base + 'ship.html');
    await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(200);
    const m = await p.evaluate(() => { const b = id => document.getElementById(id).getBoundingClientRect(); return { pad: b('pad').bottom, view: b('view').bottom, inner: innerHeight, wide: document.documentElement.scrollWidth > innerWidth, eyebrow: document.getElementById('ship-eyebrow').checkVisibility() }; });
    assert.ok(m.pad <= m.inner - 8 && m.view <= m.inner, `at ${w} x ${h}, ${text} text, the pad's foot is at ${m.pad} px and the view's at ${m.view} in a screen ${m.inner} px tall`);
    assert.equal(m.wide, false, `at ${w} x ${h}, ${text} text, the page scrolls sideways`);
    assert.equal(m.eyebrow, false, `at ${w} x ${h} the header isn't compact`);
    await lc.close();
  }
}

// Swipes near the screen's edges, on a phone with gesture navigation, where a swipe from either side is Back: the page
// doesn't overscroll sideways (Chrome's own swipe to go back), the view (the drag that looks) and the pad in it keep
// 24 px from the screen's sides upright and on a small phone's side, and a Back that comes while a finger is on the view
// or the pad, or within a second of the browser taking the touch from it, is a slip that leaves her where she was. At
// any other time one Back leaves. A room opened from a console within that second (a finger just off the pad) takes the
// slip's history entry, so Back from the room comes straight back to the decks, and one more Back leaves them.
{
  const ec = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await ec.addInitScript(SEED);
  const p = watch(await ec.newPage());
  const cdp = await ec.newCDPSession(p);
  const tap = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const middle = async sel => { const b = await p.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  // The page before the decks is on another origin, as a page Back leads to usually is (Back to this origin's picture of
  // the icon, which can't take part in the pages' cross-fade, raises an error about it).
  const before = base.replace('localhost', '127.0.0.1') + 'icon.svg';
  await p.goto(before);
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  assert.deepEqual(await p.evaluate(() => [getComputedStyle(document.documentElement).overscrollBehaviorX, getComputedStyle(document.getElementById('view')).touchAction]), ['none', 'none'], 'the page overscrolls sideways, or the view takes the browser’s gestures');
  for (const [w, h] of [[390, 844], [360, 780], [740, 360]]) {
    await p.setViewportSize({ width: w, height: h });
    const [l, r] = await p.evaluate(() => { const v = document.getElementById('view').getBoundingClientRect(); return [v.left, innerWidth - v.right]; });
    assert.ok(l >= 24 && r >= 24, `at ${w} x ${h} the view is ${l} px from the screen's left and ${r} px from its right`);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(() => shipDecks.place(0, 8, 13, -Math.PI / 2)); // the command spine, nothing to open in front
  await p.locator('#view').scrollIntoViewIfNeeded();
  await tap(...await middle('#view'));
  const here = await p.evaluate(() => shipDecks.state);
  await p.evaluate(() => { const cv = document.getElementById('ship-view'), b = cv.getBoundingClientRect(), at = { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, clientX: b.left + 30, clientY: b.top + b.height / 2 }; cv.dispatchEvent(new PointerEvent('pointerdown', at)); cv.dispatchEvent(new PointerEvent('pointercancel', at)); });
  await p.goBack();
  await p.waitForTimeout(300);
  assert.match(p.url(), /ship\.html$/, 'a Back just after the browser took a touch from the view left the decks');
  assert.deepEqual(await p.evaluate(() => shipDecks.state), here, 'a Back just after the browser took a touch from the view moved her');
  await p.waitForFunction(() => !history.state?.__edgeGuard, null, { timeout: 3000 }).catch(() => assert.fail('the slip’s history entry stayed'));
  await p.waitForTimeout(300);
  await p.goBack();
  assert.equal(p.url(), before, 'one Back a moment after the slip didn’t leave the decks');
  // A room opened from a console within a second of a finger on the pad, and Back from it.
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  const eng = await p.evaluate(() => shipDecks.stations(2).find(s => s.id === 'engineering'));
  await p.evaluate(s => shipDecks.place(2, s.x, s.z + 1.2, 0), eng);
  await p.waitForFunction(() => shipDecks.near === 'engineering', null, { timeout: 5000 });
  await p.locator('#view').scrollIntoViewIfNeeded();
  await tap(...await middle('#pad')); // the middle of the pad: she doesn't move
  assert.ok(await p.evaluate(() => !!history.state?.__edgeGuard), 'no slip’s entry after a finger on the pad');
  await Promise.all([p.waitForURL(/engineering\.html$/, { timeout: 5000 }), tap(...await middle('#prompt-go'))]);
  await p.waitForFunction(() => window.engineering, null, { timeout: 15000 });
  await p.waitForTimeout(500); // as long as a person takes to look, and the page's arrival to settle
  await p.goBack();
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 }).catch(async () => assert.fail(`Back from main engineering reached ${p.url()}`));
  assert.equal(await p.evaluate(() => shipDecks.near), 'engineering', 'Back from main engineering didn’t find her at its console');
  await p.goBack();
  assert.equal(p.url(), before, 'Back from a room opened just after a finger on the pad took two Backs to leave the decks');
  await ec.close();
}

// On a phone with both thumbs: the left on the pad, the right tapping. A second finger's tap makes no click in the
// browser (its pointer isn't the primary one), so with a thumb on the pad a tap on a deck in the lift, or on Open at a
// console, did nothing. Now it rides, or opens, once; and a one-finger tap still rides once. And the drags that look.
{
  const tc = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await tc.addInitScript(SEED);
  const p = watch(await tc.newPage());
  const cdp = await tc.newCDPSession(p);
  // In this Chromium touchEnd lifts the points it lists, and a touchMove that leaves a point out doesn't lift it.
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  const middle = async sel => { const b = await p.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await p.evaluate(() => shipDecks.place(0, 16, 9.2, 0)); // deck 1's lift, facing its panel
  await p.locator('#lift-pick').waitFor();
  await p.locator('#view').scrollIntoViewIfNeeded();
  await p.evaluate(() => { window.liftClicks = 0; document.getElementById('lift-pick').addEventListener('click', () => liftClicks++); });
  const pad = [...await middle('#pad'), 1]; // its middle: she stands still
  const withThumb = async sel => {
    const b = [...await middle(sel), 2];
    await touch('touchStart', [pad]);
    await p.waitForTimeout(100);
    await touch('touchStart', [pad, b]);
    await p.waitForTimeout(80);
    await touch('touchEnd', [b]);
  };
  await withThumb('#lift-pick button[data-deck="1"]');
  await p.waitForFunction(() => shipDecks.state.d === 1, null, { timeout: 1500 }).catch(() => assert.fail('a tap on 2 Habitat with a thumb on the pad didn’t ride'));
  await touch('touchEnd', []);
  await p.waitForTimeout(600); // the fade clears
  await p.locator('#lift-pick button[data-deck="2"]').tap();
  await p.waitForFunction(() => shipDecks.state.d === 2, null, { timeout: 3000 }).catch(() => assert.fail('a one-finger tap on 3 Engineering didn’t ride'));
  await p.waitForTimeout(600);
  assert.equal(await p.evaluate(() => liftClicks), 2, 'a tap in the lift was taken twice, or not at all');
  // The lift's own panel, in the middle of the view, takes a tap too: on a deck's row it rides there, as the bar's
  // buttons across the top of the view do (the far end of the screen from both thumbs); on its LIFT title, nowhere.
  const { PLAN } = await import('../js/ship-plan.js');
  const lift = PLAN[0].rooms.find(r => r.type === 'lift'), at = cy => [lift.x + lift.w / 2, 1.85 - cy / 256 * 0.9, lift.z + 0.13]; // its 0.9 m panel, drawn 256 tall
  const tapAt = async ([x, y]) => { await touch('touchStart', [[x, y, 5]]); await touch('touchEnd', []); };
  await p.evaluate(() => shipDecks.place(0, 16, 9.2, 0)); // deck 1's lift, facing its panel
  await p.waitForTimeout(300);
  const title = await p.evaluate(w => { const s = shipDecks.project(...w); return [s.x, s.y]; }, at(28)), row = await p.evaluate(w => { const s = shipDecks.project(...w); return [s.x, s.y]; }, at(58 + 64 + 26));
  await tapAt(title);
  await p.waitForTimeout(1200);
  assert.equal(await p.evaluate(() => shipDecks.state.d), 0, 'a tap on the lift panel’s title rode somewhere');
  await tapAt(row);
  await p.waitForFunction(() => shipDecks.state.d === 1, null, { timeout: 3000 }).catch(() => assert.fail('a tap on 2 Habitat on the lift’s own panel didn’t ride to deck 2'));
  await p.waitForTimeout(600);
  // A drag that starts on a console's prompt looks, as anywhere else on the view (the prompt took it, and she didn't
  // turn), and a tap on its words opens nothing. With one finger looking, a second finger landing on the view (a left
  // thumb just off the pad) leaves the look with the first (it took it, and the first finger's drag turned her nothing).
  const yaw = () => p.evaluate(() => shipDecks.state.yaw);
  const eng = await p.evaluate(() => shipDecks.stations(2).find(s => s.id === 'engineering'));
  await p.evaluate(s => shipDecks.place(2, s.x, s.z + 1.2, 0), eng);
  await p.waitForFunction(() => shipDecks.near === 'engineering', null, { timeout: 5000 });
  const [lx, ly] = await middle('#prompt-line'), y0 = await yaw();
  await touch('touchStart', [[lx - 40, ly, 3]]);
  for (let k = 1; k <= 6; k++) await touch('touchMove', [[lx - 40 + k * 10, ly, 3]]);
  await touch('touchEnd', []);
  assert.ok(Math.abs(await yaw() - y0) > 0.15, `a 60 px drag from the console's prompt turned her ${(await yaw() - y0).toFixed(3)} rad`);
  await p.evaluate(s => shipDecks.place(2, s.x, s.z + 1.2, 0), eng);
  await p.waitForFunction(() => shipDecks.near === 'engineering', null, { timeout: 5000 });
  await touch('touchStart', [[lx, ly, 3]]);
  await touch('touchEnd', []);
  await p.waitForTimeout(600);
  assert.match(p.url(), /ship\.html$/, 'a tap on the prompt’s words opened a room');
  await p.evaluate(() => shipDecks.place(1, 10, 13, -Math.PI / 2)); // the habitat spine
  const v = await p.locator('#view').boundingBox(), a = [v.x + v.width * 0.6, v.y + v.height * 0.35], b = [v.x + v.width * 0.35, v.y + v.height * 0.6, 4];
  const settle = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); // moves are handed on once a frame
  await touch('touchStart', [[...a, 3]]);
  await touch('touchMove', [[a[0] + 10, a[1], 3]]);
  await touch('touchStart', [[a[0] + 10, a[1], 3], b]);
  await settle();
  const y1 = await yaw();
  for (let k = 1; k <= 5; k++) { await touch('touchMove', [[a[0] + 10 + k * 10, a[1], 3], b]); await settle(); }
  const turned = await yaw() - y1;
  await touch('touchEnd', []);
  assert.ok(Math.abs(Math.abs(turned) - 0.225) < 0.03, `with a second finger down on the view, the first finger's 50 px turned her ${turned.toFixed(3)} rad`);
  // Leaving the decks with a thumb still pushing the pad (Open tapped with the other): a browser that keeps the page for
  // Back brings it back as it was, so the page lets go of the pad as it is left (pagehide), or she would walk on by
  // herself and the edge guard would hold its entry for good.
  await p.evaluate(() => shipDecks.place(1, 10, 13, -Math.PI / 2)); // the habitat spine, facing along it
  await touch('touchStart', [pad]);
  await touch('touchMove', [[pad[0], pad[1] - 40, 1]]);
  await p.waitForTimeout(400);
  assert.ok(await p.evaluate(() => shipDecks.state.x) > 10.1, 'the pad pushed forward didn’t walk her');
  const left = await p.evaluate(() => { dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); return shipDecks.state.x; });
  await p.waitForTimeout(400);
  assert.ok(Math.abs(await p.evaluate(() => shipDecks.state.x) - left) < 0.01, 'with the page left as a thumb pushed the pad, she walked on');
  await p.waitForFunction(() => !history.state?.__edgeGuard, null, { timeout: 3000 }).catch(() => assert.fail('with the page left as a thumb pushed the pad, the edge guard kept its entry'));
  await touch('touchEnd', []);
  await p.evaluate(s => shipDecks.place(2, s.x, s.z + 1.2, 0), eng);
  await p.waitForFunction(() => shipDecks.near === 'engineering', null, { timeout: 5000 });
  await Promise.all([p.waitForURL(/engineering\.html$/, { timeout: 5000 }), withThumb('#prompt-go')]).catch(() => assert.fail('a tap on Open with a thumb on the pad didn’t open main engineering'));
  await tc.close();
}

// Open tapped just after a thumb leaves the pad, the room slow to come: the edge guard takes its entry off a second after
// the thumb lifts, with a Back of its own, and that Back coming while the room was still loading called the room off, so
// the tap did nothing. The room opens, in the entry's place, and Back from it comes back to the decks.
{
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await c.addInitScript(SEED);
  await c.route(/engineering\.html/, async r => { await new Promise(res => setTimeout(res, 1800)); await r.continue(); });
  const p = watch(await c.newPage()), cdp = await c.newCDPSession(p);
  const tap = async ([x, y]) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const mid = async sel => { const b = await p.locator(sel).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  const eng = await p.evaluate(() => shipDecks.stations(2).find(s => s.id === 'engineering'));
  await p.evaluate(s => shipDecks.place(2, s.x, s.z + 1.2, 0), eng);
  await p.waitForFunction(() => shipDecks.near === 'engineering' && !document.getElementById('prompt').hidden, null, { timeout: 5000 });
  await tap(await mid('#pad'));
  await p.waitForFunction(() => history.state?.__edgeGuard, null, { timeout: 3000 });
  await tap(await mid('#prompt-go'));
  await p.waitForURL(/engineering\.html$/, { timeout: 15000 }).catch(() => assert.fail(`Open tapped just after a thumb left the pad left her at ${p.url()}`));
  await p.goBack();
  assert.match(p.url(), /ship\.html$/, 'Back from the room didn’t come back to the decks');
  await c.close();
}

// On a phone the console's prompt and the lift's three decks sit across the top of the view, under the room's badge:
// inside the view, clear of the pad, at 390 and 360 px wide and at the usual text size and Bridge settings' largest.
// Each deck's button is whole and at least 44 px each way, so a tap on 3 rides to deck 3 (a phone has no number keys).
// The prompt keeps to two lines of its room's line, beside its button, even at the helm, whose Take the helm is wide.
// In a narrow window with a mouse, the lift's decks share the view's width the same way. No deck's name is cut off, in
// the lift or on the plans' tabs: at the usual text size at 390 px each reads on one line, and where one doesn't fit,
// its name goes under its number.
{
  const SIZES = [[390, 844, 'standard'], [390, 844, 'largest'], [360, 780, 'standard'], [360, 780, 'largest'], [420, 800, 'largest', 'mouse']];
  for (const [w, h, text, mouse] of SIZES) {
    const at = `at ${w} px${mouse ? ' with a mouse' : ''}, ${text} text`;
    const c = await browser.newContext({ viewport: { width: w, height: h }, ...(mouse ? {} : { deviceScaleFactor: 2, isMobile: true, hasTouch: true }), serviceWorkers: 'block' });
    await c.addInitScript(SEED);
    await c.addInitScript(t => localStorage.setItem('engage.prefs', JSON.stringify({ text: t })), text);
    const p = watch(await c.newPage());
    await p.goto(base + 'ship.html');
    await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
    const rect = sel => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
    const inside = (a, b) => a.l >= b.l - 0.5 && a.t >= b.t - 0.5 && a.r <= b.r + 0.5 && a.b <= b.b + 0.5;
    const meet = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    await p.evaluate(() => shipDecks.place(0, 16, 9.2, 0)); // in deck 1's lift
    await p.locator('#lift-pick').waitFor();
    await p.locator('#view').scrollIntoViewIfNeeded();
    const view = await rect('#view'), screen = { l: 0, t: 0, r: w, b: h };
    // On a touch screen the deck plans' button sits at the top right, in the badge's row, clear of the lift's decks.
    const chip = mouse ? null : await rect('#plans-chip');
    if (chip) assert.ok(inside(chip, view) && chip.w >= 44 && chip.h >= 44 && !meet(chip, await rect('#where-on')), `${at}, the deck plans' button is ${JSON.stringify(chip)} in ${JSON.stringify(view)}`);
    for (const d of [0, 1, 2]) {
      const b = await rect(`#lift-pick button[data-deck="${d}"]`);
      assert.ok(inside(b, view) && inside(b, screen), `${at}, the lift's deck ${d + 1} runs out of the view: ${JSON.stringify(b)} in ${JSON.stringify(view)}`);
      assert.ok(b.w >= 44 && b.h >= 44, `${at}, the lift's deck ${d + 1} is ${b.w.toFixed(0)} x ${b.h.toFixed(0)} px`);
      if (chip) assert.ok(!meet(b, chip), `${at}, the lift's deck ${d + 1} lies under the deck plans' button`);
    }
    for (const sel of ['#lift-pick button', '#deck-tabs button']) {
      assert.deepEqual(await cutOff(p, sel), [], `${at}, a deck's name is cut off (${sel})`);
      if (w === 390 && text === 'standard') assert.deepEqual(await wrapped(p, sel), [], `${at}, a deck's name wraps (${sel})`);
    }
    if (!mouse) {
      await p.locator('#lift-pick button[data-deck="2"]').tap();
      await p.waitForFunction(() => shipDecks.state.d === 2, null, { timeout: 5000 }).catch(() => assert.fail(`${at}, tapping 3 in the lift didn't ride to deck 3`));
      await p.waitForTimeout(500);
      for (const id of ['longway', 'bridge', 'system']) { // the system view's console, on the bridge's port side, the longest name
        await p.evaluate(id => {
          const D = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }, s = [0, 1, 2].flatMap(d => shipDecks.stations(d).map(t => ({ ...t, d }))).find(t => t.id === id), [dx, dz] = D[s.dir];
          shipDecks.place(s.d, s.x + dx * 1.2, s.z + dz * 1.2, Math.atan2(dx, dz)); // 1.2 m in front of it, looking at it
        }, id);
        await p.waitForFunction(id => shipDecks.near === id, id, { timeout: 5000 });
        const [pr, go, tx, pad] = [await rect('#prompt'), await rect('#prompt-go'), await rect('.prompt-text'), await rect('#pad')];
        assert.ok(inside(pr, view), `${at}, ${id}'s prompt runs out of the view`);
        assert.ok(pr.h <= 110, `${at}, ${id}'s prompt is ${pr.h.toFixed(0)} px tall`);
        assert.ok(!meet(pr, pad), `${at}, ${id}'s prompt lies over the pad`);
        assert.ok(!meet(go, tx) && tx.w >= 80, `${at}, ${id}'s button leaves its words ${tx.w.toFixed(0)} px, or covers them`);
        const [badge, chip] = [await rect('#where-on'), await rect('#plans-chip')];
        assert.ok(!meet(pr, badge) && !meet(pr, chip), `${at}, ${id}'s prompt lies over the room's badge or the deck plans' button: ${JSON.stringify({ pr, badge, chip })}`);
      }
      // Every room's badge beside Deck plans and Full screen: its name and number inside it, clear of both buttons and the
      // view's edge, no word broken. (With Full screen beside Deck plans, Communications' number ran out of its badge under
      // Deck plans at the usual text size; where a word doesn't fit beside them, the buttons go above the badge.)
      const spots = await p.evaluate(async () => (await import('./js/ship-plan.js')).PLAN.flatMap((dk, d) => dk.rooms.map((r, i) => [d, dk.spawn[i], r.name])));
      for (const [d, s, name] of spots) {
        await p.evaluate(([d, s]) => shipDecks.place(d, s.x, s.z, s.yaw), [d, s]);
        const m = await p.evaluate(() => {
          const R = el => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
          const w = document.getElementById('where-on'), t = w.firstChild, full = document.getElementById('full');
          const broken = [...t.textContent.matchAll(/\S+/g)].filter(m => { const g = document.createRange(); g.setStart(t, m.index); g.setEnd(t, m.index + m[0].length); return new Set([...g.getClientRects()].map(x => Math.round(x.top))).size > 1; }).map(m => m[0]);
          return { text: w.textContent, badge: R(w), no: R(w.querySelector('span')), chip: R(document.getElementById('plans-chip')), full: full.hidden ? null : R(full), broken };
        });
        assert.ok(m.text.startsWith(name), `${at}, the badge says ${m.text} in ${name}`);
        assert.ok(inside(m.no, m.badge) && inside(m.badge, view), `${at}, ${name}'s number runs out of its badge, or the badge out of the view: ${JSON.stringify(m)}`);
        assert.ok(!meet(m.badge, m.chip) && !(m.full && meet(m.badge, m.full)), `${at}, ${name}'s badge lies under Deck plans or Full screen: ${JSON.stringify(m)}`);
        assert.deepEqual(m.broken, [], `${at}, ${name}'s badge breaks a word`);
      }
    }
    await c.close();
  }
}

// The deck plans' names are a size you can read: 11 CSS pixels at least at the usual text size and 14 at Bridge
// settings' Largest, on a PC's side column and on a phone alike (they were 7.4 px and their numbers 4.9 px, whatever
// the text size), each inside its room. A new text size from another tab, and a window made narrower, draw the sheet
// again for it, the marker for where you are still on it.
{
  const names = p => p.evaluate(() => {
    const k = document.querySelector('#plan svg').getBoundingClientRect().width / 44, box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, h: r.height }; };
    return [...document.querySelectorAll('#plan .rm')].flatMap(g => [...document.querySelectorAll(`#plan .names [data-room="${g.dataset.room}"] text`)].map((t, i) => ({ room: g.querySelector('title').textContent, text: t.textContent, under: i > 0, px: +t.getAttribute('font-size') * k, box: box(t), in: box(g.querySelector('.fl')) })));
  });
  const check = async (p, at, minPx) => {
    for (const d of [0, 1, 2]) {
      await p.click(`#deck-tabs button[data-deck="${d}"]`);
      for (const n of await names(p)) {
        const least = n.under ? 9 : minPx; // a number under its room's name: 9 px at least
        assert.ok(n.px >= least - 0.01 && n.box.h >= least, `${at}, "${n.text}" in ${n.room} is ${n.px.toFixed(1)} px (its box ${n.box.h.toFixed(1)} px tall)`);
        assert.ok(n.box.l >= n.in.l - 0.5 && n.box.r <= n.in.r + 0.5 && n.box.t >= n.in.t - 0.5 && n.box.b <= n.in.b + 0.5, `${at}, "${n.text}" runs out of ${n.room}: ${JSON.stringify(n)}`);
      }
    }
    await p.click('#deck-tabs button[data-deck="0"]');
  };
  for (const [w, h, text] of [[1280, 800, 'standard'], [1280, 800, 'largest'], [390, 844, 'standard'], [390, 844, 'largest']]) {
    const c = await browser.newContext({ viewport: { width: w, height: h }, ...(w < 500 ? { deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {}), serviceWorkers: 'block' });
    await c.addInitScript(SEED);
    await c.addInitScript(t => localStorage.setItem('engage.prefs', JSON.stringify({ text: t })), text);
    const p = watch(await c.newPage());
    await p.goto(base + 'ship.html');
    await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
    await check(p, `at ${w} px, ${text} text`, text === 'largest' ? 14 : 11);
    if (w === 390 && text === 'largest') {
      // Her registry stays whole in the title block: at this size the Vessel row broke after "NCC-".
      await p.evaluate(() => { localStorage.setItem('engage.v1', JSON.stringify({ seenIntro: true, opts: { sound: false }, ship: { name: 'Constellation', registry: 'NCC-1974' } })); dispatchEvent(new StorageEvent('storage', { key: 'engage.v1' })); });
      await p.waitForFunction(() => document.getElementById('block').innerText.includes('Constellation'), null, { timeout: 5000 });
      assert.deepEqual(await p.evaluate(() => { const r = document.querySelector('#block .reg'); return r && [r.textContent, r.getClientRects().length]; }), ['NCC-1974', 1], 'her registry breaks across two lines');
    }
    if (w === 1280 && text === 'standard') {
      await p.evaluate(() => { localStorage.setItem('engage.prefs', JSON.stringify({ text: 'largest' })); dispatchEvent(new StorageEvent('storage', { key: 'engage.prefs' })); });
      await p.waitForFunction(() => document.documentElement.dataset.text === 'largest');
      await check(p, 'at 1280 px, Largest chosen in another tab', 14);
      const before = (await names(p)).find(n => n.room.includes('Communications')).px;
      await p.setViewportSize({ width: 900, height: 800 }); // one column: the sheet the page's width
      await p.waitForFunction(px => { const g = [...document.querySelectorAll('#plan .rm')].find(g => g.querySelector('title').textContent.includes('Communications')), t = document.querySelector(`#plan .names [data-room="${g.dataset.room}"] text`); return +t.getAttribute('font-size') * document.querySelector('#plan svg').getBoundingClientRect().width / 44 > px + 2; }, before, { timeout: 3000 })
        .catch(() => assert.fail('a wider sheet kept the names at the size they had'));
      assert.equal(await p.locator('#plan .me').evaluate(m => m.style.display), '', 'the marker for where you are went when the sheet was drawn again');
      assert.ok((await names(p)).some(n => n.text === 'Communications'), 'the wider sheet doesn’t name Communications in full');
    }
    await c.close();
  }
}

// The deck plans from the keyboard and to a screen reader. Each room is a button, after the deck tabs in reading order
// (the port side stern to bow, then the spine and the bridge, then the starboard side), named with its number, its name
// and its consoles, in a sheet that is a group, not a picture (whose insides a screen reader doesn't offer). Enter or
// Space takes you there; the room keeps the keyboard, ringed, and is marked as where you are. The sheet drawn again for
// a new text size keeps both. P from the view hands the plans the keyboard, on the room you're in.
{
  const ac = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ac.addInitScript(SEED);
  const p = watch(await ac.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  const focused = () => p.evaluate(() => { const a = document.activeElement; return a?.closest('#plan .rm') ? a.querySelector('title').textContent : a?.id || a?.tagName; });
  // Nothing is said as the page opens (its heading is read); from now on, every line said is counted.
  await p.waitForTimeout(1000);
  assert.equal(await p.locator('#say').textContent(), '', 'a line was said as the page opened');
  await p.evaluate(() => { window.said = []; const el = document.getElementById('say'); new MutationObserver(() => said.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true }); });
  const lines = () => p.evaluate(() => said.splice(0));
  assert.equal(await p.locator('#plan svg').getAttribute('role'), 'group');
  assert.deepEqual(await p.locator('#plan .rm').evaluateAll(gs => gs.map(g => g.querySelector('title').textContent.slice(0, 4))), ['1-06', '1-05', '1-04', '1-03', '1-01', '1-02', '1-07', '1-08', '1-09']);
  assert.equal(await p.locator('.plans-head p').innerText(), 'Choose a room, or a console in amber, to go there.');
  await p.locator('#deck-tabs button[data-deck="2"]').focus();
  await p.keyboard.press('Tab');
  assert.equal(await focused(), '1-06 Communications, 3 consoles: Subspace radio, First contact and Distress call', 'Tab from the last deck tab didn’t reach the plans’ first room');
  assert.notEqual(await p.locator('#plan .rm:focus .ring').evaluate(r => getComputedStyle(r).stroke), 'none', 'the room with the keyboard shows no ring');
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => shipDecks.room?.name === 'Communications', null, { timeout: 5000 }).catch(() => assert.fail('Enter on Communications didn’t take you there'));
  assert.match(await focused(), /^1-06 Communications/, 'the room lost the keyboard when Enter took you there');
  assert.deepEqual(await p.locator('#plan .rm[aria-current]').evaluateAll(gs => gs.map(g => [g.querySelector('title').textContent.slice(0, 4), g.getAttribute('aria-current')])), [['1-06', 'location']]);
  await p.keyboard.press('Shift+Tab'); // the deck tabs
  await p.keyboard.press('Tab');
  await p.keyboard.press('Tab'); // the lift
  assert.match(await focused(), /^1-05 Lift/);
  await p.waitForTimeout(600); // the fade clears
  await p.keyboard.press('Space');
  await p.waitForFunction(() => shipDecks.room?.name === 'Lift', null, { timeout: 5000 }).catch(() => assert.fail('Space on the lift didn’t take you there'));
  // Space held there doesn't scroll the page.
  await p.evaluate(() => { window.repeats = []; addEventListener('keydown', e => { if (e.repeat) repeats.push(e.defaultPrevented); }); });
  await p.keyboard.down('Space'); await p.keyboard.down('Space'); await p.keyboard.up('Space');
  assert.deepEqual(await p.evaluate(() => repeats), [true], 'Space held on a room scrolls the page');
  await p.evaluate(() => { localStorage.setItem('engage.prefs', JSON.stringify({ text: 'largest' })); dispatchEvent(new StorageEvent('storage', { key: 'engage.prefs' })); });
  await p.waitForFunction(() => document.documentElement.dataset.text === 'largest');
  assert.match(await focused(), /^1-05 Lift/, 'the sheet drawn again for a new text size dropped the keyboard');
  assert.equal(await p.locator('#plan .rm[aria-current="location"]').getAttribute('data-room'), '4');
  // A setting that isn't the text size (the sound, with M; every setting sets the text size again) leaves the sheet as
  // it is drawn.
  await p.evaluate(() => { document.querySelector('#plan svg').dataset.kept = '1'; });
  await p.keyboard.press('m'); await p.keyboard.press('m');
  assert.equal(await p.evaluate(() => document.querySelector('#plan svg').dataset.kept), '1', 'the sound turned off and on drew the sheet again');
  await p.evaluate(() => shipDecks.place(0, 8, 13, -Math.PI / 2));
  await p.locator('#view').focus();
  await p.keyboard.press('p');
  assert.match(await focused(), /^1-01 Command spine/, 'P from the view didn’t hand the plans the keyboard');
  // The tabs only show another deck's sheet, and look it: no line says so on your own deck's; on another's a line says
  // where you are, and the title block names the sheet shown, not a deck you are on. Gone once you're on that deck.
  const offLine = () => p.evaluate(() => { const el = document.getElementById('sheet-off'); return el.checkVisibility() ? el.textContent : null; });
  assert.equal(await offLine(), null, 'a line says you’re elsewhere on your own deck’s sheet');
  await p.click('#deck-tabs button[data-deck="1"]');
  assert.equal(await offLine(), 'You’re on deck 1: Command spine.', 'deck 2’s sheet doesn’t say where you are');
  assert.match(await p.locator('#block').innerText(), /SHEET\s+2 of 3, Habitat/);
  assert.doesNotMatch(await p.locator('#block').innerText(), /^DECK/m);
  assert.notEqual(await p.locator('#deck-tabs button[aria-pressed="true"]').evaluate(b => getComputedStyle(b).borderBottomColor), 'rgba(0, 0, 0, 0)', 'the sheet shown has no underline');
  assert.equal(await p.locator('#deck-tabs button[aria-pressed="true"]').evaluate(b => getComputedStyle(b).backgroundColor), 'rgba(0, 0, 0, 0)', 'the tabs are drawn as the lift’s buttons');
  await p.evaluate(() => shipDecks.jump(1, 5)); // the medbay
  await p.waitForFunction(() => shipDecks.room?.name === 'Medbay', null, { timeout: 5000 });
  assert.equal(await offLine(), null, 'the line stayed once you were on the deck shown');
  // A screen reader hears one short line, not the whole card: the card isn't read out as it changes (it was, whole, at
  // every doorway: six crossings of the bridge's door queued 189 words); a doorway walked back and forth says nothing,
  // and the room you settle in is said once; a jump says where you land, once; a console in front of you is said once
  // it's there 0.4 s; and the sky made again (the bridge turning her in another tab) says nothing and leaves a console's
  // link with the keyboard.
  assert.equal(await p.locator('#here').getAttribute('aria-live'), null, 'the room’s card is read out whole as it changes');
  assert.equal(await p.locator('#say').getAttribute('role'), 'status');
  await p.evaluate(() => shipDecks.place(0, 36.4, 13, Math.PI / 2)); // on the bridge, facing its aft door
  await p.waitForTimeout(800);
  await lines();
  for (let k = 0; k < 6; k++) {
    await p.evaluate(k => shipDecks.walk(0.25, k % 2 ? 'KeyS' : 'KeyW'), k);
    assert.equal(await p.evaluate(() => shipDecks.room.name), k % 2 ? 'Bridge' : 'Command spine', 'the walk didn’t cross the bridge’s door');
    await p.waitForTimeout(250);
  }
  await p.waitForTimeout(800);
  assert.ok((await lines()).length <= 1, 'walking back and forth through a door said more than a line');
  await p.evaluate(() => shipDecks.walk(0.25, 'KeyW'));
  await p.waitForTimeout(900);
  assert.deepEqual(await lines(), ['Command spine, deck 1.'], 'the room settled in wasn’t said once');
  await p.evaluate(() => shipDecks.jump(2, 4));
  await p.waitForFunction(() => shipDecks.room?.name === 'Main engineering', null, { timeout: 5000 });
  await p.waitForTimeout(1200);
  const landed = await lines();
  assert.ok(landed.length === 1 && /^Main engineering, deck 3\. One console: Main engineering\./.test(landed[0]), `a jump to main engineering said ${JSON.stringify(landed)}`);
  await p.evaluate(() => shipDecks.jump(0, 1));
  await p.waitForFunction(() => shipDecks.room?.name === 'Bridge', null, { timeout: 5000 });
  await p.waitForTimeout(1200);
  const onBridge = await lines();
  assert.ok(onBridge.length === 1 && /^Bridge, deck 1\. Three consoles: Helm, Warp scale and System view\./.test(onBridge[0]), `a jump to the bridge said ${JSON.stringify(onBridge)}`);
  // 1.2 m in front of a console, looking at it (`turn` radians off that).
  const front = (s, turn = 0) => p.evaluate(([s, turn]) => { const [fx, fz] = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[s.dir]; shipDecks.place(0, s.x + fx * 1.2, s.z + fz * 1.2, Math.atan2(fx, fz) + turn); }, [s, turn]);
  const warp = await p.evaluate(() => shipDecks.stations(0).find(s => s.id === 'warp'));
  await front(warp);
  await p.waitForFunction(() => shipDecks.near === 'warp', null, { timeout: 5000 });
  await p.waitForTimeout(700);
  assert.deepEqual(await lines(), ['A console showing Warp scale is in front of you: E opens it.']);
  const comms = (await import('../js/ship-plan.js')).PLAN[0].spawn[5];
  await p.evaluate(s => shipDecks.place(0, s.x, s.z, s.yaw), comms);
  await p.waitForTimeout(800);
  await p.locator('#here-aboard a[data-room="contact"]').focus();
  await lines();
  const skies = await p.evaluate(() => shipDecks.skies), other = await ac.newPage();
  await other.goto(base + 'icon.svg');
  await other.evaluate(() => { const s = JSON.parse(localStorage.getItem('engage.v1')); s.yaw = 1.234; localStorage.setItem('engage.v1', JSON.stringify(s)); });
  await other.close();
  await p.waitForFunction(n => shipDecks.skies > n, skies, { timeout: 5000 }).catch(() => assert.fail('a turn of her bow in another tab made no new sky'));
  await p.waitForTimeout(800);
  assert.equal(await p.evaluate(() => document.activeElement.dataset?.room), 'contact', 'a new sky threw the keyboard off the console’s link');
  assert.deepEqual(await lines(), [], 'a new sky said something');
  // Names that read well, from the browser's own accessibility tree: the deck tabs and the lift's buttons "Deck 1,
  // Command" (they read "1COMMAND", the CSS capitals and no space), the tabs' group not the lift's words, the side panel
  // named, each console's link named by its room with its line as the description (not a 17-word name), the plans'
  // rooms as named buttons, and the prompt's Open naming its room. The console you stand at is marked in the list.
  const cdp = await ac.newCDPSession(p);
  await cdp.send('Accessibility.enable');
  const ax = async sel => {
    const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
    const [n] = (await cdp.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false })).nodes;
    return [n.role?.value, n.name?.value, n.description?.value || ''];
  };
  assert.deepEqual(await ax('#deck-tabs button[data-deck="0"]'), ['button', 'Deck 1, Command', '']);
  assert.deepEqual((await ax('#deck-tabs')).slice(0, 2), ['group', 'Show the plan of a deck']);
  assert.deepEqual((await ax('aside.side')).slice(0, 2), ['complementary', 'Where you are, and the deck plans']);
  // The view takes keys of its own, so it is an application (a screen reader then hands them on rather than keeping
  // them for its reading keys), named shortly and described by the note under it: its name was its whole instructions.
  assert.deepEqual(await ax('#view'), ['application', 'Your ship, in first person', await p.locator('#walk-note').innerText()]);
  const { ROOMS: LIST } = await import('../js/rooms.js');
  assert.deepEqual(await ax('#here-aboard a[data-room="radio"]'), ['link', 'Subspace radio', LIST.find(r => r.id === 'radio').line]);
  await p.click('#deck-tabs button[data-deck="0"]');
  assert.deepEqual(await ax('#plan .rm[data-room="5"]'), ['button', '1-06 Communications, 3 consoles: Subspace radio, First contact and Distress call', '']);
  await p.evaluate(() => shipDecks.place(0, 16, 9.2, 0)); // in deck 1's lift
  assert.deepEqual((await ax('#lift-pick button[data-deck="2"]')).slice(0, 2), ['button', 'Deck 3, Engineering']);
  await front(warp);
  await p.waitForFunction(() => shipDecks.near === 'warp', null, { timeout: 5000 });
  assert.deepEqual((await ax('#prompt-go')).slice(0, 2), ['link', 'Open Warp scale']);
  const current = () => p.locator('#here-aboard a').evaluateAll(as => as.map(a => [a.dataset.room, a.getAttribute('aria-current')]));
  assert.deepEqual(await current(), [['bridge', null], ['warp', 'true'], ['system', null]], 'the console you stand at isn’t marked in the list');
  await front(warp, Math.PI);
  await p.waitForFunction(() => shipDecks.near === null, null, { timeout: 5000 });
  assert.deepEqual(await current(), [['bridge', null], ['warp', null], ['system', null]], 'a console turned away from is still marked');
  const helm = await p.evaluate(() => shipDecks.stations(0).find(s => s.id === 'bridge'));
  await p.evaluate(s => shipDecks.place(0, s.x - 1.2, s.z, -Math.PI / 2), helm);
  await p.waitForFunction(() => shipDecks.near === 'bridge', null, { timeout: 5000 });
  assert.deepEqual((await ax('#prompt-go')).slice(0, 2), ['link', 'Take the helm']);
  assert.deepEqual(await current(), [['bridge', 'true'], ['warp', null], ['system', null]]);
  await ac.close();
}

// The deck plans show where each console is (most stand in rooms named for something else): each an amber bar on its
// room, and a click on it, or Enter on it from the keyboard (after all the rooms), takes you to stand in front of it,
// facing it, with its prompt up as the fade clears; the console keeps the keyboard. On a phone, a tap on one does the
// same and brings the view back up.
{
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await c.addInitScript(SEED);
  const p = watch(await c.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  const stations = await p.evaluate(() => shipDecks.stations(0));
  const k = id => stations.findIndex(s => s.id === id);
  const bars = await p.locator('#plan .cn').evaluateAll(gs => gs.map(g => [g.dataset.console, g.querySelector('title').textContent, getComputedStyle(g.querySelector('.bar')).fill]));
  assert.equal(bars.length, stations.length, 'a console on deck 1 has no bar on its plan');
  assert.ok(bars.every(([, , fill]) => fill === 'rgb(255, 181, 74)'), 'a console’s bar isn’t amber');
  assert.deepEqual(bars.find(([i]) => +i === k('warp')).slice(1, 2), ['Warp scale console']);
  const landed = id => p.waitForFunction(id => shipDecks.near === id && !document.getElementById('prompt').hidden, id, { timeout: 5000 }).catch(async () => assert.fail(`picking ${id} on the plans left her at ${JSON.stringify(await p.evaluate(() => [shipDecks.state, shipDecks.near]))}`));
  await p.locator(`#plan .cn[data-console="${k('warp')}"] .bar`).click({ force: true });
  await landed('warp');
  assert.equal(await p.locator('#prompt-name').innerText(), 'Warp scale');
  assert.equal(await p.locator('#here-name').innerText(), 'Bridge');
  const at = await p.evaluate(() => shipDecks.state), warp = stations[k('warp')];
  assert.ok(Math.abs(Math.cos(at.yaw) + 1) < 1e-6 && at.z < warp.z && Math.abs(at.x - warp.x) < 1e-6 && at.pitch < 0, `at the warp scale's console she faces ${at.yaw.toFixed(2)}, pitch ${at.pitch.toFixed(2)}, from ${at.x}, ${at.z}`);
  // From the keyboard: the consoles come after the rooms, and Enter on one takes you there, the console keeping the keyboard.
  await p.locator('#plan .rm').last().focus();
  await p.keyboard.press('Tab');
  assert.equal(await p.evaluate(() => document.activeElement.closest('.cn')?.querySelector('title').textContent), 'Subspace radio console', 'Tab from the last room didn’t reach the first console');
  await p.locator(`#plan .cn[data-console="${k('maru')}"]`).focus();
  await p.keyboard.press('Enter');
  await landed('maru');
  assert.equal(await p.evaluate(() => document.activeElement.closest('.cn')?.dataset.console), String(k('maru')), 'the console lost the keyboard');
  await c.close();
  const ph = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await ph.addInitScript(SEED);
  const q = watch(await ph.newPage());
  await q.goto(base + 'ship.html');
  await q.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await q.locator('#deck-tabs button[data-deck="2"]').tap();
  const survey = (await q.evaluate(() => shipDecks.stations(2))).findIndex(s => s.id === 'survey');
  await q.locator(`#plan .cn[data-console="${survey}"] .hit`).tap({ force: true });
  await q.waitForFunction(() => shipDecks.near === 'survey' && !document.getElementById('prompt').hidden, null, { timeout: 5000 }).catch(() => assert.fail('the survey’s console tapped on the plans didn’t take you there'));
  await q.waitForFunction(() => { const t = document.getElementById('view').getBoundingClientRect().top; return t >= -1 && t <= 80; }, null, { timeout: 3000 })
    .catch(async () => assert.fail(`a console tapped on the plans left the view's top at ${await q.evaluate(() => document.getElementById('view').getBoundingClientRect().top)} px`));
  await ph.close();
}

// A Full screen button on the view: a small round button at its top right (beside Deck plans on a phone), 44 px each
// way to tap, fills the whole screen with the view, edge to edge, and turns into Exit full screen; pressed again it puts
// the page back as it was. The pad and the lift's decks stay on the view, and the Keys card comes up over it; on a
// phone, Deck plans first puts the page back, then goes to the plans. Where the browser can't go full screen (an
// iPhone) there's no button.
{
  for (const phone of [false, true]) {
    const c = await browser.newContext({ ...(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } }), serviceWorkers: 'block' });
    await c.addInitScript(SEED);
    const p = watch(await c.newPage());
    await p.goto(base + 'ship.html');
    await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
    const press = sel => (phone ? p.locator(sel).tap() : p.locator(sel).click());
    const at = phone ? 'on a phone' : 'on a PC', viewBox = () => p.evaluate(() => { const r = document.getElementById('view').getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); });
    const [b, v] = await Promise.all(['#full', '#view'].map(sel => p.locator(sel).boundingBox()));
    assert.ok(b.width >= 44 && b.height >= 44 && b.x + b.width <= v.x + v.width && b.x > v.x + v.width * 0.75 && b.y >= v.y && b.y < v.y + 40, `${at} the Full screen button is at ${JSON.stringify(b)} on a view at ${JSON.stringify(v)}`);
    if (phone) {
      const chip = await p.locator('#plans-chip').boundingBox();
      assert.ok(chip.x + chip.width <= b.x + 1 && Math.abs(chip.y - b.y) < 1, 'the Full screen button isn’t beside Deck plans');
    }
    assert.equal(await p.locator('#full').getAttribute('aria-label'), 'Full screen');
    const before = await viewBox();
    await press('#full');
    await p.waitForFunction(() => !!document.fullscreenElement, null, { timeout: 5000 }).catch(() => assert.fail(`${at} the Full screen button didn’t go full screen`));
    await p.waitForFunction(() => { const r = document.getElementById('view').getBoundingClientRect(), c = document.getElementById('ship-view'); return r.left === 0 && r.top === 0 && r.width === innerWidth && r.height === innerHeight && c.clientWidth === innerWidth && c.clientHeight === innerHeight; }, null, { timeout: 5000 })
      .catch(async () => assert.fail(`${at}, full screen, the view is ${JSON.stringify(await viewBox())}`));
    assert.equal(await p.locator('#full').getAttribute('aria-label'), 'Exit full screen');
    assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('view')).borderRadius), '0px', 'full screen, the view keeps its rounded corners');
    if (phone) {
      const pad = await p.locator('#pad').boundingBox();
      assert.ok(pad.x >= 24 && pad.y + pad.height <= 844, `full screen, the pad is at ${JSON.stringify(pad)}`);
      await p.evaluate(() => shipDecks.place(0, 16, 9.2, 0)); // in deck 1's lift
      await p.waitForFunction(() => !document.getElementById('lift-pick').hidden, null, { timeout: 5000 });
      const lift = await p.locator('#lift-pick').boundingBox(), top = await p.locator('#view-top').boundingBox();
      assert.ok(lift.y >= top.y + top.height && lift.x >= 0 && lift.x + lift.width <= 390, `full screen, the lift's decks are at ${JSON.stringify(lift)}`);
      await press('#lift-pick button[data-deck="2"]');
      await p.waitForFunction(() => shipDecks.state.d === 2, null, { timeout: 5000 }).catch(() => assert.fail('full screen, the lift’s 3 didn’t ride'));
      assert.equal(await p.evaluate(() => !!document.fullscreenElement), true, 'a ride left full screen');
      await press('#plans-chip');
      await p.waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 }).catch(() => assert.fail('Deck plans didn’t put the page back from full screen'));
      await p.waitForFunction(() => { const t = document.querySelector('.plans').getBoundingClientRect().top; return t >= 0 && t < innerHeight / 2; }, null, { timeout: 3000 })
        .catch(async () => assert.fail(`from full screen, Deck plans left the plans' top at ${await p.evaluate(() => document.querySelector('.plans').getBoundingClientRect().top)} px`));
    } else {
      await p.keyboard.press('?');
      const card = await p.locator('.keys-box').boundingBox();
      assert.equal(await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('#keys-card'), [card.x + card.width / 2, card.y + card.height / 2]), true, 'full screen, the Keys card is under the view');
      await p.keyboard.press('Escape');
      assert.equal(await p.evaluate(() => !!document.fullscreenElement), true, 'Escape on the Keys card left full screen');
      await press('#full');
      await p.waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 }).catch(() => assert.fail('Exit full screen didn’t'));
      await p.waitForFunction(b => { const r = document.getElementById('view').getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join() === b.join(); }, before, { timeout: 5000 })
        .catch(async () => assert.fail(`back from full screen the view is ${JSON.stringify(await viewBox())}, not ${JSON.stringify(before)}`));
      assert.equal(await p.locator('#full').getAttribute('aria-label'), 'Full screen');
      assert.equal(await p.evaluate(() => document.activeElement?.id), 'view', 'the Full screen button kept the keyboard from the view');
      // Back from a room opened while full screen, a browser keeping the page may bring it back drawn full screen, without
      // a word that it no longer is (the view over the whole page, and the plans out of reach): it is drawn as it is.
      await p.evaluate(() => { document.documentElement.classList.add('view-full'); document.getElementById('full').setAttribute('aria-label', 'Exit full screen'); dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
      assert.deepEqual(await p.evaluate(() => [document.documentElement.classList.contains('view-full'), document.getElementById('full').getAttribute('aria-label')]), [false, 'Full screen'], 'brought back by Back, the page is drawn full screen');
    }
    await c.close();
  }
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await c.addInitScript(SEED);
  await c.addInitScript(() => { for (const k of ['fullscreenEnabled', 'webkitFullscreenEnabled']) Object.defineProperty(Document.prototype, k, { configurable: true, get: () => false }); });
  const p = watch(await c.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  assert.equal(await p.locator('#full').isVisible(), false, 'a browser that can’t go full screen has the button');
  assert.equal(await p.locator('#plans-chip').isVisible(), true);
  await c.close();
}

// On a PC the keys walk her from the start, with nothing clicked, and still do after a room picked on the plans, a deck
// tab or a lift button: a click there hands the keyboard back to the view. The Keys card stops her: with the mouse
// locked and W held, ? frees the mouse (so the card's close button can be clicked) and nothing behind it moves.
{
  const kc = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await kc.addInitScript(SEED);
  await kc.addInitScript(LOCK);
  const p = watch(await kc.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  const at = () => p.evaluate(() => shipDecks.state);
  const walked = async what => {
    const a = await at();
    await p.keyboard.down('KeyW'); await p.waitForTimeout(1000); await p.keyboard.up('KeyW');
    const b = await at(), m = Math.hypot(b.x - a.x, b.z - a.z);
    assert.ok(m > 0.5, `W held for a second walked ${m.toFixed(2)} m ${what}`);
  };
  // With the mouse free, the hint to click and look sits at the foot of the view, where a console's prompt goes, and
  // gives way to it, and to the lift's decks.
  const hint = () => p.evaluate(() => { const h = document.getElementById('look-hint'), v = document.getElementById('view').getBoundingClientRect(); return h.hidden ? null : Math.round(v.bottom - h.getBoundingClientRect().bottom); });
  await p.evaluate(() => shipDecks.place(0, 8, 13, -Math.PI / 2)); // in the command spine, looking toward the bow
  await p.waitForTimeout(200);
  assert.ok((await hint()) !== null && (await hint()) <= 20, `the look hint isn't at the foot of the view (${await hint()} px up)`);
  await p.evaluate(() => shipDecks.place(0, 16, 9.2, 0));
  await p.waitForTimeout(200);
  assert.equal(await hint(), null, 'the look hint shows with the lift’s decks');
  const longway = await p.evaluate(() => shipDecks.stations(0).find(s => s.id === 'longway'));
  await p.evaluate(s => shipDecks.place(0, s.x + 1.2, s.z, Math.PI / 2), longway); // its screen faces east
  await p.waitForFunction(() => shipDecks.near === 'longway', null, { timeout: 5000 });
  assert.equal(await hint(), null, 'the look hint shows with a console’s prompt');
  // The arrows too, from the start with nothing clicked, as the note under the view and the Keys card say (they did
  // nothing until the view was clicked or W pressed): ← held turns her.
  await p.evaluate(() => shipDecks.place(0, 8, 13, -Math.PI / 2));
  const yaw0 = (await at()).yaw;
  await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(500); await p.keyboard.up('ArrowLeft');
  const turned = (await at()).yaw - yaw0;
  assert.ok(turned > 0.3, `← held half a second before anything was clicked turned her ${turned.toFixed(2)} rad`);
  await p.evaluate(() => document.activeElement.blur()); // nothing has the keyboard again, for W
  await p.evaluate(() => shipDecks.place(0, 8, 13, -Math.PI / 2));
  await walked('before anything was clicked');
  await p.locator('#plan .rm[data-room="7"] .fl').click({ force: true });
  await p.waitForFunction(() => shipDecks.room?.name === 'Observation lounge', null, { timeout: 5000 });
  await p.waitForTimeout(500); // the fade lifts
  await walked('after a room picked on the plans');
  await p.evaluate(() => shipDecks.place(0, 8, 13, -Math.PI / 2));
  await p.click('#deck-tabs button[data-deck="1"]');
  await walked('after a deck tab');
  await p.evaluate(() => shipDecks.place(0, 16, 9.2, Math.PI)); // in deck 1's lift, facing its door
  await p.click('#lift-pick button[data-deck="1"]');
  await p.waitForFunction(() => shipDecks.state.d === 1, null, { timeout: 5000 });
  await p.waitForTimeout(500);
  await walked('after a lift button');
  // Walking, her eye bobs a little; stopped, it settles back to 1.62 m.
  const eyes = async () => p.evaluate(() => new Promise(r => { const out = []; const f = () => { out.push(shipDecks.eye); if (out.length < 12) requestAnimationFrame(f); else r(out); }; requestAnimationFrame(f); }));
  await p.evaluate(() => shipDecks.place(0, 8, 13, -Math.PI / 2));
  await p.keyboard.down('KeyW');
  const bobbing = await eyes();
  await p.keyboard.up('KeyW');
  assert.ok(bobbing.some(y => Math.abs(y - 1.62) > 0.002), `no bob as she walked: ${bobbing}`);
  await p.waitForTimeout(500);
  assert.ok(Math.abs(await p.evaluate(() => shipDecks.eye) - 1.62) < 1e-9, 'her eye stayed off level after she stopped');
  // With the sound off, nothing says it played: not the doors opening, not the lift.
  await p.evaluate(() => { window.engageHeard = []; shipDecks.place(0, 28, 13, -Math.PI / 2); });
  await p.waitForTimeout(300);
  await p.evaluate(() => shipDecks.place(0, 23, 13, -Math.PI / 2)); // between the briefing room's and the lounge's doors
  await p.waitForTimeout(300);
  await p.evaluate(() => { shipDecks.place(0, 16, 9.2, Math.PI); shipDecks.ride(2); });
  await p.waitForFunction(() => shipDecks.state.d === 2, null, { timeout: 5000 });
  await p.waitForTimeout(500);
  // Nor the lift asked for the deck she's on, though its row lights.
  await p.keyboard.press('Digit3');
  assert.equal(await p.evaluate(() => shipDecks.liftLit?.deck), 2, 'with the sound off, the lift’s row for the deck she’s on didn’t light');
  // Nor the rooms' own sounds, a jump's shimmer or a console's chirp: the medbay a while, a jump to the bridge, the helm.
  await p.evaluate(() => shipDecks.place(1, 29, 7.5, 0));
  await p.waitForTimeout(1200);
  await p.evaluate(() => shipDecks.jump(0, 1));
  await p.waitForTimeout(700);
  const helmAt = await p.evaluate(() => shipDecks.stations(0).find(s => s.id === 'bridge'));
  await p.evaluate(s => shipDecks.place(0, s.x - 1.2, s.z, -Math.PI / 2), helmAt);
  await p.waitForFunction(() => shipDecks.near === 'bridge', null, { timeout: 5000 });
  assert.deepEqual(await p.evaluate(() => window.engageHeard), [], 'sounds played with the sound off');
  assert.equal(await p.evaluate(() => shipDecks.sound.voice), null, 'a room’s hum is set with the sound off');
  // Leaving the tab lets go of the keys (no key comes up in a tab you can't see) and keeps where you stand.
  const hide = h => p.evaluate(h => {
    for (const [k, v] of [['visibilityState', h ? 'hidden' : 'visible'], ['hidden', h]]) Object.defineProperty(document, k, { configurable: true, get: () => v });
    document.dispatchEvent(new Event('visibilitychange'));
  }, h);
  await p.evaluate(() => shipDecks.place(0, 8, 13, -Math.PI / 2));
  await p.locator('#view').focus();
  await p.keyboard.down('KeyW');
  await p.waitForTimeout(400);
  await hide(true);
  const left = await at();
  await p.waitForTimeout(500);
  assert.deepEqual(await at(), left, 'held keys walked her on in a hidden tab');
  const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('engage.ship')));
  assert.ok(kept.d === 0 && Math.abs(kept.x - left.x) < 0.01, `leaving the tab kept ${kept.x}, not where she stood (${left.x})`);
  await hide(false);
  await p.keyboard.up('KeyW');
  await p.evaluate(() => shipDecks.place(0, 8, 13, -Math.PI / 2));
  await p.mouse.click(400, 300);
  await p.waitForFunction(() => !!document.pointerLockElement, null, { timeout: 3000 });
  await p.keyboard.down('KeyW');
  await p.waitForTimeout(300);
  await p.keyboard.press('?');
  assert.equal(await p.locator('#keys-card').isVisible(), true);
  await p.waitForFunction(() => !document.pointerLockElement, null, { timeout: 1000 }).catch(() => assert.fail('the Keys card left the mouse locked'));
  const under = await at();
  await p.waitForTimeout(600);
  assert.deepEqual(await at(), under, 'she walked on behind the Keys card');
  await p.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', { movementX: 200, bubbles: true })));
  assert.equal((await at()).yaw, under.yaw, 'she turned behind the Keys card');
  await p.keyboard.up('KeyW');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('#keys-card').isVisible(), false);
  await kc.close();
}

// A lift ride has no fade (the view went dark and back for 650 ms): the lift's doors shut, the decks change behind
// them, and they open on the deck it comes to. Pressed in the doorway with the doors open, they shut before the decks
// change, and she is stepped back clear of them. With Reduce motion the ride is instant (below).
{
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await c.addInitScript(SEED);
  const p = watch(await c.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  // Each frame of a ride from deck `from` to `to`: the deck she's on, how dark the fade is, and how far open that deck's
  // lift doors are; until those on the deck it comes to are open.
  const rideFrames = (from, to) => p.evaluate(([from, to]) => new Promise(done => {
    const out = [], fade = document.getElementById('fade');
    const f = () => {
      const d = shipDecks.state.d, door = shipDecks.doors(d).find(x => x.room === 'Lift').open;
      const whole = [0, 1, 2].filter(k => { const s = shipDecks.shown(k); return s.drawn === s.of; }), shells = [0, 1, 2].filter(k => { const s = shipDecks.shown(k); return s.drawn === s.shell; });
      out.push({ d, fade: +getComputedStyle(fade).opacity, door, whole, shells });
      if (out.length < 300 && !(d === to && door === 1)) requestAnimationFrame(f); else done(out);
    };
    shipDecks.ride(to); requestAnimationFrame(f);
  }), [from, to]);
  await p.evaluate(() => shipDecks.place(0, 16, 10.9, Math.PI)); // in deck 1's lift, 10 cm inside its doors' line
  await p.waitForFunction(() => shipDecks.doors(0).find(x => x.room === 'Lift').open === 1, null, { timeout: 3000 });
  const seen = await rideFrames(0, 1), on1 = seen.findIndex(s => s.d === 1);
  assert.ok(on1 > 0 && seen.every(s => s.fade === 0), `a ride faded the view: ${JSON.stringify(seen.map(s => s.fade))}`);
  assert.ok(seen[on1 - 1].door <= 0.01, `the decks changed with the lift’s doors ${seen[on1 - 1].door} open`);
  assert.ok(seen.slice(0, on1).some(s => s.door > 0.2 && s.door < 0.99), 'the lift’s doors didn’t slide shut before the ride');
  assert.ok(seen[on1].door < 0.5 && seen.at(-1).door === 1, `the doors didn’t slide open on deck 2: ${JSON.stringify(seen.slice(on1).map(s => s.door))}`);
  assert.deepEqual(await p.evaluate(() => [shipDecks.room?.name, +shipDecks.state.x.toFixed(2), +shipDecks.state.z.toFixed(2)]), ['Lift', 16, 10.8], 'she didn’t ride in the lift, clear of its doors');
  // In every frame of the ride the deck she's on is drawn whole and the other two as their shells: they swap as the
  // decks change behind the shut doors, never with a deck half drawn.
  const swapped = seen.filter(s => s.whole.join() !== String(s.d) || s.shells.length !== 2);
  assert.deepEqual(swapped, [], 'in a frame of a ride, a deck she isn’t on was drawn whole, or hers wasn’t');
  // From inside it, its doors already shut, the same: shut throughout until they open on deck 3.
  await p.waitForTimeout(400);
  await p.evaluate(() => shipDecks.place(1, 16, 9.2, Math.PI));
  const again = await rideFrames(1, 2), on2 = again.findIndex(s => s.d === 2);
  assert.ok(on2 > 0 && again.every(s => s.fade === 0) && again.slice(0, on2).every(s => s.door === 0), `a ride from inside the lift: ${JSON.stringify(again)}`);
  await c.close();
}

// Stepping out of the lift on deck 1 or 3 she faced a blank wall, and only the room's badge said which deck it was. A
// plate across the spine from each lift's doors says, and lists the deck's rooms forward and aft of it, nearest first,
// from the plan. From where she steps out (on deck 2, turned to it: a door is across from the lift there) it is on the
// screen whole, facing her, its rooms' names at least 7 px tall on a phone 390 px wide and on a PC.
{
  for (const phone of [true, false]) {
    const c = await browser.newContext({ ...(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } }), serviceWorkers: 'block' });
    await c.addInitScript(SEED);
    // What each canvas has had written on it: the rooms' names and numbers are on their doors' signs too, so the plate's
    // words are looked for on the plate's own canvas, the one that says its DECK n and FORWARD.
    await c.addInitScript(() => { window.drawn = new Map(); const fill = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...r) { if (!drawn.has(this.canvas)) drawn.set(this.canvas, new Set()); drawn.get(this.canvas).add(String(t)); return fill.call(this, t, ...r); }; });
    const p = watch(await c.newPage());
    await p.goto(base + 'ship.html');
    await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
    await p.evaluate(() => document.fonts.ready);
    await p.locator('#view').scrollIntoViewIfNeeded();
    for (const d of [0, 1, 2]) {
      const plate = await p.evaluate(d => shipDecks.plate(d), d), at = `deck ${d + 1}'s plate${phone ? ' on a phone' : ''}`;
      assert.deepEqual([plate.x, plate.z, plate.y, plate.w, plate.h], [[16, 20, 16][d], 14.969, 1.65, 3.15, 1.4], `${at} isn't across from the lift`);
      // Stepped out of the lift's doors (x 16, z 11), facing across the spine, or on deck 2 turned to the plate.
      const yaw = Math.atan2(-(plate.x - 16), -(plate.z - 11.7));
      await p.evaluate(([d, yaw]) => shipDecks.place(d, 16, 11.7, yaw), [d, yaw]);
      const box = await p.evaluate(pl => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([u, v]) => shipDecks.project(pl.x + u * pl.w / 2, pl.dy + pl.y + v * pl.h / 2, pl.z)), { ...plate, dy: -d * 4 });
      const view = await p.locator('#ship-view').boundingBox();
      assert.ok(box.every(q => q.x >= view.x && q.x <= view.x + view.width && q.y >= view.y && q.y <= view.y + view.height), `${at} isn't wholly on screen from the lift's doors: ${JSON.stringify(box)}`);
      // A name's capitals are about 0.7 of the size it is written at, in the plate's 256 tall: by the plate's height on
      // screen at its middle (seen at a slant on deck 2, its far end smaller).
      const tall = (box[3].y - box[0].y + box[2].y - box[1].y) / 2, caps = tall * 0.7 * plate.names / 256;
      assert.ok(caps >= 7, `${at}'s room names are ${caps.toFixed(1)} px tall from the lift's doors`);
      const words = [`DECK ${d + 1}`, ['COMMAND', 'HABITAT', 'ENGINEERING'][d], 'FORWARD', 'AFT', ...[...plate.lists.left, ...plate.lists.right].flatMap(r => [r.no, r.name])];
      assert.deepEqual(await p.evaluate(([ws, head]) => { const on = [...drawn.values()].find(s => s.has(head) && s.has('FORWARD')); return on ? ws.filter(w => !on.has(w)) : ['(no plate)']; }, [words, words[0]]), [], `${at} doesn't say all it should`);
    }
    assert.deepEqual((await p.evaluate(() => shipDecks.plate(1))).lists.left.map(r => r.name), ['Crew cabin C', 'Arboretum', 'Medbay', 'Mess hall', 'Gym']);
    await c.close();
  }
}

// With the sound on, a lift ride as the first thing pressed plays the lift and starts the hum (it played nothing: the
// sound started only from a walk key, the pad, a touch on the view or a room on the plans), and the numpad's 1 to 3
// choose a deck in a lift as the number row's do. (What plays is checked by what the page says it played.)
{
  const uc = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await uc.addInitScript(() => {
    localStorage.setItem('engage.v1', JSON.stringify({ seenIntro: true, opts: { sound: true } }));
    localStorage.setItem('engage.ship', JSON.stringify({ d: 0, x: 16, z: 9, yaw: 0, pitch: 0 })); // in deck 1's lift
    window.engageHeard = [];
    // Whether the page has had a click, a tap or a key, as the browser says it: Playwright's own calls into the page
    // count as one, so here only a real press does.
    let pressed = false;
    Object.defineProperty(navigator, 'userActivation', { configurable: true, get: () => ({ hasBeenActive: pressed, isActive: false }) });
    for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => { pressed = true; }, true);
  });
  const p = watch(await uc.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  assert.equal(await p.evaluate(() => shipDecks.room?.name), 'Lift');
  // The lift asked for the deck she's on before anything on the page is pressed (here by the decks' own hook) plays
  // nothing and makes no audio context: a browser lets a page's sound start only after a click, a tap or a key.
  await p.evaluate(() => shipDecks.ride(0));
  assert.deepEqual(await p.evaluate(() => [engageHeard.slice(), shipDecks.sound.context]), [[], null], 'the lift answered with a sound before anything was pressed');
  await p.click('#lift-pick button[data-deck="1"]');
  await p.waitForFunction(() => shipDecks.state.d === 1, null, { timeout: 5000 });
  const heard = await p.evaluate(() => engageHeard.slice());
  assert.ok(heard.includes('lift') && heard.includes('hum'), `a lift ride as the first thing pressed played ${JSON.stringify(heard)}, not the lift and the hum`);
  await p.waitForTimeout(600); // the fade clears
  // The ride lands to the lift's own doors opening, after the lift.
  const rode = await p.evaluate(() => engageHeard.slice());
  assert.ok(rode.indexOf('lift') >= 0 && rode.lastIndexOf('door') > rode.indexOf('lift'), `a ride played ${JSON.stringify(rode)}, not the lift and then its doors`);
  await p.keyboard.press('Numpad3');
  await p.waitForFunction(() => shipDecks.state.d === 2, null, { timeout: 5000 }).catch(() => assert.fail('3 on the numpad, in a lift, didn’t ride to deck 3'));
  // The deck she's on, pressed again, answers (it did nothing, and said nothing): a soft blip, its row on the lift's
  // panel and its button lit and fading back over half a second, and a line for a screen reader; she stays put.
  await p.waitForTimeout(600);
  await p.evaluate(() => { engageHeard.length = 0; });
  await p.keyboard.press('Digit3');
  const lit0 = await p.evaluate(() => [shipDecks.liftLit, engageHeard.slice(), document.querySelector('#lift-pick button[data-deck="2"]').getAnimations().map(a => a.animationName), document.getElementById('say').textContent.trim()]);
  assert.ok(lit0[0]?.deck === 2 && lit0[0].k > 0.5 && !lit0[0].still, `the lift’s row for the deck she’s on isn’t lit: ${JSON.stringify(lit0[0])}`);
  assert.deepEqual(lit0.slice(1), [['blip'], ['lift-answer'], 'You’re on deck 3, Engineering.'], 'the lift’s button for the deck she’s on didn’t answer');
  await p.waitForTimeout(250);
  const lit1 = await p.evaluate(() => shipDecks.liftLit);
  assert.ok(lit1 && lit1.k > 0 && lit1.k < 1, `half way, the lift’s row is lit ${JSON.stringify(lit1)}, not fading`);
  await p.waitForFunction(() => shipDecks.liftLit === null && !document.querySelector('#lift-pick button.answer'), null, { timeout: 2000 }).catch(() => assert.fail('the lift’s row or button stayed lit'));
  assert.deepEqual(await p.evaluate(() => [shipDecks.state.d, shipDecks.room?.name, engageHeard.includes('lift')]), [2, 'Lift', false], 'the deck she’s on, pressed, took her somewhere');
  // A jump from the plans lands to a still room: no door opens behind her with a whoosh (every jump played one, the
  // door she arrives a step inside of opening as if she had walked through it).
  await p.waitForTimeout(600);
  await p.evaluate(() => { engageHeard.length = 0; shipDecks.jump(0, 7); });
  await p.waitForFunction(() => shipDecks.room?.name === 'Observation lounge', null, { timeout: 5000 });
  await p.waitForTimeout(600);
  assert.deepEqual(await p.evaluate(() => engageHeard.filter(n => n === 'door')), [], 'a jump from the plans landed to a door’s whoosh');
  // It lands to a soft shimmer, as one from the plans' consoles does.
  assert.ok(await p.evaluate(() => engageHeard.includes('shimmer')), 'a jump from the plans played no shimmer');
  await p.evaluate(() => { engageHeard.length = 0; document.querySelector('#plan .cn').dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  assert.ok(await p.evaluate(() => engageHeard.includes('shimmer')), 'a console picked on the plans played no shimmer');
  await p.waitForTimeout(700);
  // Each room has a voice of its own (the same hum played everywhere), crossfaded to through its door: the spines' and
  // the lifts' the ship's, the bridge brighter with its consoles chirping now and then, the cabins and the ready room
  // quieter, the medbay with a monitor's beep, main engineering deeper with a throb that swells with the warp core's
  // pulse.
  const voiceIn = (d, x, z) => p.evaluate(([d, x, z]) => { engageHeard.length = 0; shipDecks.place(d, x, z, 0); return shipDecks.sound.voice; }, [d, x, z]);
  assert.equal(await voiceIn(1, 29, 7.5), 'medbay');
  assert.ok(await p.evaluate(() => engageHeard.includes('hum medbay')), 'the hum didn’t go to the medbay’s');
  await p.waitForFunction(() => engageHeard.filter(n => n === 'monitor').length >= 2, null, { timeout: 4000 }).catch(() => assert.fail('the medbay’s monitor didn’t beep'));
  assert.equal(await voiceIn(1, 20, 13), 'ship');
  await p.waitForTimeout(1500);
  assert.deepEqual(await p.evaluate(() => engageHeard), ['hum ship'], 'out in the spine, the medbay’s monitor still beeped');
  assert.equal(await voiceIn(0, 38, 13), 'bridge');
  await p.waitForFunction(() => engageHeard.includes('chatter'), null, { timeout: 7000 }).catch(() => assert.fail('the bridge’s consoles didn’t chirp'));
  assert.equal(await voiceIn(1, 6.5, 8.6), 'quiet', 'crew cabin A isn’t quiet');
  assert.equal(await voiceIn(0, 32, 8.6), 'quiet', 'the ready room isn’t quiet');
  assert.equal(await voiceIn(2, 31, 9), 'engine');
  // The throb's swell started as the core brightens through the middle of its pulse (corePulse: a quarter of its 2.4 s
  // from its dimmest), so the two keep time.
  const throbAt = await p.evaluate(() => shipDecks.sound.throbAt), phase = ((throbAt / 1000) % 2.4 + 2.4) % 2.4;
  assert.ok(Math.abs(phase - 0.6) < 0.02, `the throb starts ${phase.toFixed(3)} s into the core's pulse, not 0.6`);
  // A console coming within reach chirps, once: the helm.
  const helm = await p.evaluate(() => shipDecks.stations(0).find(s => s.id === 'bridge'));
  await p.evaluate(s => { engageHeard.length = 0; shipDecks.place(0, s.x - 1.2, s.z, -Math.PI / 2); }, helm);
  await p.waitForFunction(() => shipDecks.near === 'bridge', null, { timeout: 5000 });
  await p.waitForTimeout(600);
  assert.deepEqual(await p.evaluate(() => engageHeard.filter(n => n === 'chirp')), ['chirp'], 'the helm coming within reach didn’t chirp once');
  // Open, and a console's link in the room's card, blip as E does (the rooms they open aren't gone to here).
  await p.evaluate(() => addEventListener('click', e => e.preventDefault()));
  for (const sel of ['#prompt-go', '#here-aboard a']) {
    await p.evaluate(() => { engageHeard.length = 0; });
    await p.locator(sel).first().click();
    assert.ok(await p.evaluate(() => engageHeard.includes('blip')), `${sel} didn’t blip`);
  }
  await uc.close();
}

// With the sound on, what plays is heard (each sound says its name to a listening test once it has played; how it
// sounds can't be checked here): the first key pressed, a walk, starts the hum; walking up to a door plays its whoosh
// as it opens; and E at a console blips as its room opens (read from the page as it is left). Then Back from the room,
// the way people come back: the decks as she left them, at the console with its prompt up, no key held, walking at a
// press and drawing, the room's way back to the decks forgotten, and the sound not left suspended.
{
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await c.addInitScript(() => {
    if (!localStorage.getItem('engage.v1')) localStorage.setItem('engage.v1', JSON.stringify({ seenIntro: true, opts: { sound: true } }));
    window.engageHeard = [];
    addEventListener('pagehide', () => { try { sessionStorage.setItem('heard', JSON.stringify(window.engageHeard)); } catch { /* not kept */ } });
  });
  const p = watch(await c.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await p.evaluate(() => shipDecks.place(0, 32, 13.6, 0)); // the command spine, facing the ready room's door
  await p.waitForTimeout(300);
  assert.deepEqual(await p.evaluate(() => engageHeard.slice()), [], 'a sound played before anything was pressed');
  await p.keyboard.down('KeyW');
  await p.waitForFunction(() => engageHeard.includes('door'), null, { timeout: 5000 }).catch(() => {});
  await p.keyboard.up('KeyW');
  const walked = await p.evaluate(() => engageHeard.slice());
  assert.ok(walked[0] === 'hum' && walked.includes('door'), `walking to a door with the sound on played ${JSON.stringify(walked)}, not the hum and then the door`);
  const eng = await p.evaluate(() => shipDecks.stations(2).find(s => s.id === 'engineering'));
  await p.evaluate(s => shipDecks.place(2, s.x, s.z + 1.2, 0), eng);
  await p.waitForFunction(() => shipDecks.near === 'engineering', null, { timeout: 5000 });
  await p.locator('#view').focus();
  await Promise.all([p.waitForURL(/engineering\.html$/), p.keyboard.press('e')]);
  await p.waitForFunction(() => window.engineering, null, { timeout: 15000 });
  assert.ok(await p.evaluate(() => JSON.parse(sessionStorage.getItem('heard') || '[]').includes('blip')), 'E at a console played no blip as its room opened');
  await p.waitForTimeout(400);
  await p.goBack();
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 }).catch(() => assert.fail(`Back from main engineering reached ${p.url()}`));
  await p.waitForFunction(() => shipDecks.near === 'engineering', null, { timeout: 5000 }).catch(() => assert.fail('Back from main engineering didn’t find her at its console'));
  const back = await p.evaluate(() => ({ room: shipDecks.room?.name, prompt: !document.getElementById('prompt').hidden, from: sessionStorage.getItem('engage.from'), sound: shipDecks.sound.context }));
  assert.deepEqual({ ...back, sound: back.sound === 'suspended' ? 'suspended' : 'fine' }, { room: 'Main engineering', prompt: true, from: null, sound: 'fine' }, `back from main engineering by Back: ${JSON.stringify(back)}`);
  const still0 = await p.evaluate(() => [shipDecks.state.x, shipDecks.state.z, shipDecks.animRuns]);
  await p.waitForTimeout(500);
  const still1 = await p.evaluate(() => [shipDecks.state.x, shipDecks.state.z, shipDecks.animRuns]);
  assert.ok(still1[0] === still0[0] && still1[1] === still0[1] && still1[2] > still0[2], `back by Back she moved by herself, or nothing aboard moved: ${JSON.stringify([still0, still1])}`);
  await p.locator('#view').focus();
  await p.keyboard.down('KeyS'); await p.waitForTimeout(400); await p.keyboard.up('KeyS');
  assert.ok(await p.evaluate(z => shipDecks.state.z > z + 0.3, still1[1]), 'back by Back, S didn’t walk her');
  await c.close();
}

// The hum rendered as each room's voice sounds (only what the page plays can be checked here, not how it sounds): the
// ship's carries above 300 Hz, where a phone's or a laptop's speaker plays (99% of it was below), about as loud as it
// was; the bridge's brighter, the cabins' quieter and main engineering's louder, with its throb.
{
  const c = await browser.newContext({ viewport: { width: 640, height: 480 }, serviceWorkers: 'block' });
  await c.addInitScript(SEED);
  const p = watch(await c.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  // Of 65,536 samples at 44.1 kHz: the level (dB below full scale), and the share of the energy above 300 Hz (%).
  const measure = x => {
    const N = 65536, re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)));
    for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= N; len <<= 1) {
      const a = -2 * Math.PI / len;
      for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) {
        const co = Math.cos(a * k), si = Math.sin(a * k), h = i + k + len / 2, vr = re[h] * co - im[h] * si, vi = re[h] * si + im[h] * co;
        re[h] = re[i + k] - vr; im[h] = im[i + k] - vi; re[i + k] += vr; im[i + k] += vi;
      }
    }
    let all = 0, high = 0;
    for (let k = 1; k < N / 2; k++) { const e = re[k] ** 2 + im[k] ** 2; all += e; if (k * 44100 / N >= 300) high += e; }
    return { db: 20 * Math.log10(Math.sqrt(x.slice(0, N).reduce((s, v) => s + v * v, 0) / N)), high: 100 * high / all };
  };
  const v = {};
  for (const type of ['corr', 'bridge', 'quarters', 'eng']) v[type] = measure(await p.evaluate(t => shipDecks.hum(t), type));
  const said = JSON.stringify(Object.fromEntries(Object.entries(v).map(([k, m]) => [k, [+m.db.toFixed(1), +m.high.toFixed(1)]])));
  assert.ok(v.corr.high > 6 && v.corr.high < 18, `the ship's hum has ${v.corr.high.toFixed(1)}% of its energy above 300 Hz: ${said}`);
  assert.ok(v.corr.db > -34 && v.corr.db < -29, `the ship's hum is at ${v.corr.db.toFixed(1)} dB (it was about -31.7): ${said}`);
  assert.ok(v.bridge.high > v.corr.high + 5, `the bridge's hum isn't brighter: ${said}`);
  assert.ok(v.quarters.db < v.corr.db - 3, `a cabin's hum isn't quieter: ${said}`);
  assert.ok(v.eng.db > v.corr.db + 0.8, `main engineering's hum isn't louder: ${said}`);
  await c.close();
}

// The doors open for someone coming to them. Standing in the command spine between the ready room's door and the
// captain's quarters' (2 m and 2.2 m off, where both opened), neither does. Walking at the ready room's door, it is fully
// open before she reaches its doorway, at a walk and at a run. And walking into crew cabin A to its bed, its door shuts
// behind her (every door stood open while she was within 2.7 m of its middle).
{
  const c = await browser.newContext({ viewport: { width: 640, height: 480 }, serviceWorkers: 'block' });
  await c.addInitScript(SEED);
  const p = watch(await c.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  const door = (d, room) => p.evaluate(([d, room]) => shipDecks.doors(d).find(x => x.room === room), [d, room]);
  await p.evaluate(() => shipDecks.place(0, 32, 13, -Math.PI / 2));
  await p.waitForTimeout(500);
  for (const room of ['Ready room', 'Captain’s quarters']) assert.deepEqual(await door(0, room), { room, open: 0, target: 0 }, `standing in the spine between two doors, the ${room}’s opened`);
  await p.locator('#view').focus();
  for (const run of [false, true]) {
    await p.evaluate(() => shipDecks.place(0, 32, 14, 0)); // facing the ready room's door, 3 m from its line (z = 11)
    await p.waitForTimeout(300);
    if (run) await p.keyboard.down('ShiftLeft');
    await p.keyboard.down('KeyW');
    // Each frame: how far she is from the door's line, and how far open it is.
    const seen = await p.evaluate(() => new Promise(r => {
      const out = [], t0 = performance.now();
      const f = () => { const s = shipDecks.state; out.push([s.z - 11, shipDecks.doors(0).find(x => x.room === 'Ready room').open]); if (s.z > 10 && performance.now() - t0 < 5000) requestAnimationFrame(f); else r(out); };
      requestAnimationFrame(f);
    }));
    await p.keyboard.up('KeyW');
    if (run) await p.keyboard.up('ShiftLeft');
    const at = seen.find(([a]) => Math.abs(a) <= 0.6);
    assert.ok(at && at[1] > 0.999, `${run ? 'running' : 'walking'} at the ready room’s door, it was ${at ? at[1].toFixed(2) : '?'} open at its doorway: ${JSON.stringify(seen.map(([a, o]) => [+a.toFixed(2), +o.toFixed(2)]))}`);
  }
  await p.evaluate(() => shipDecks.place(1, 6.3, 13.4, 0)); // in the habitat spine, facing crew cabin A's door
  await p.waitForTimeout(300);
  await p.keyboard.down('KeyW');
  await p.waitForFunction(() => shipDecks.state.z < 8.8, null, { timeout: 5000 }).catch(() => {});
  await p.keyboard.up('KeyW');
  assert.equal(await p.evaluate(() => shipDecks.room?.name), 'Crew cabin A');
  await p.waitForTimeout(700);
  assert.deepEqual(await door(1, 'Crew cabin A'), { room: 'Crew cabin A', open: 0, target: 0 }, 'crew cabin A’s door stayed open with her at its bed');
  await c.close();
}

// A console that notices you: the one within reach, whose prompt is up, is drawn lit (its screen brighter, its frame
// full amber, its PRESS E on an amber bar) until you turn or step away, and only that one (the only sign was the prompt).
// With the mouse locked a small dot marks the middle of the view, amber while a console is in front of you; with the
// mouse free there's no dot.
{
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await c.addInitScript(SEED);
  await c.addInitScript(LOCK);
  const p = watch(await c.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  const lit = () => p.evaluate(() => shipDecks.screens().filter(s => s.lit).map(s => s.shows));
  const dot = () => p.locator('#aim').evaluate(el => (getComputedStyle(el).display === 'none' ? null : getComputedStyle(el).backgroundColor));
  const warp = await p.evaluate(() => shipDecks.stations(0).find(s => s.id === 'warp'));
  const front = (turn, near) => p.evaluate(([s, turn]) => { const [fx, fz] = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[s.dir]; shipDecks.place(0, s.x + fx * 1.6, s.z + fz * 1.6, Math.atan2(fx, fz) + turn, -0.25); }, [warp, turn])
    .then(() => p.waitForFunction(id => shipDecks.near === id, near, { timeout: 5000 }));
  await front(Math.PI, null);
  assert.deepEqual(await lit(), [], 'a console is lit with none in reach');
  const dull = await p.evaluate(() => shipDecks.stationLight('warp'));
  await front(0, 'warp');
  assert.deepEqual(await lit(), ['warp'], 'the console in reach isn’t lit, or another is');
  const bright = await p.evaluate(() => shipDecks.stationLight('warp'));
  assert.ok(bright > dull * 1.3, `the console in reach is drawn ${bright.toFixed(1)} bright against ${dull.toFixed(1)} out of reach`);
  assert.equal(await dot(), null, 'the dot shows with the mouse free');
  await p.mouse.click(640, 300);
  await p.waitForFunction(() => document.getElementById('view').classList.contains('locked'), null, { timeout: 5000 });
  assert.equal(await dot(), 'rgb(255, 181, 74)', 'the dot isn’t amber with a console in front of you');
  const [d, v] = await Promise.all(['#aim', '#view'].map(sel => p.locator(sel).boundingBox()));
  assert.ok(Math.abs(d.x + d.width / 2 - (v.x + v.width / 2)) < 1.5 && Math.abs(d.y + d.height / 2 - (v.y + v.height / 2)) < 1.5, 'the dot isn’t in the middle of the view');
  await front(Math.PI, null);
  assert.deepEqual(await lit(), [], 'the console stayed lit once turned away from');
  assert.equal(await p.evaluate(() => shipDecks.stationLight('warp')), dull, 'the console turned away from isn’t drawn as it was');
  assert.equal(await dot(), 'rgba(232, 237, 246, 0.8)', 'the dot stayed amber with no console in front of you');
  await front(0, 'warp');
  await p.evaluate(() => document.exitPointerLock());
  await p.waitForFunction(() => !document.getElementById('view').classList.contains('locked'), null, { timeout: 5000 });
  assert.equal(await dot(), null, 'the dot stayed with the mouse freed');
  assert.deepEqual(await lit(), ['warp']);
  await c.close();
}

// The screens suit their rooms. Communications' 6.2 m wall listens on subspace, a channel for each of the last stars in
// the log with how far it is (it showed a spectral scan); each crew cabin's desk shows her name, off duty and the log's
// last stardate (each showed the ship's systems), and the captain's the service record; the medbay's three empty biobeds each show their number,
// ready, over a flat line (one heart beat in step over all three), and the doctor's desk keeps the beat. The moving
// screens of different shapes each move at a moment of their own (the bridge's systems consoles moved in step). And each
// door's sign has its room's name as large as fits, not squeezed into it (Observation lounge was 419 px squeezed into 350).
{
  const c = await browser.newContext({ viewport: { width: 640, height: 480 }, serviceWorkers: 'block' });
  await c.addInitScript(SEED);
  await c.addInitScript(() => {
    window.drawn = [];
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      window.drawn.push({ text: String(text), font: this.font, max: rest[0] ?? null, width: this.measureText(String(text)).width });
      return fill.call(this, text, x, y, ...rest);
    };
  });
  const p = watch(await c.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  const screens = await p.evaluate(() => shipDecks.screens());
  const where = kind => screens.filter(s => s.shows === kind).map(s => [s.deck, +s.w.toFixed(2)]);
  assert.deepEqual(where('comms'), [[0, 6.2]], 'communications’ wall doesn’t listen on subspace');
  // each crew cabin's desk has a screen of its own (its officer's log once there is one: js/ship-mind.js)
  assert.deepEqual(screens.filter(s => s.shows.startsWith('cabin:')).map(s => [s.deck, +s.w.toFixed(2)]), [[1, 0.6], [1, 0.6], [1, 0.6], [1, 0.6], [1, 0.6]], 'the cabins’ desks don’t show her name');
  assert.deepEqual(where('record'), [[0, 0.6]], 'the captain’s desk doesn’t show the service record');
  assert.deepEqual(['bed1', 'bed2', 'bed3', 'med'].map(where), [[[1, 0.76]], [[1, 0.76]], [[1, 0.76]], [[1, 0.7]]], 'the biobeds and the doctor’s desk show something else');
  const bridgeSys = screens.filter(s => s.shows === 'sys' && s.deck === 0 && s.x > 36);
  assert.equal(bridgeSys.length, 2); // ops, and the one on the aft wall: the starboard side's shows her position now
  for (const a of bridgeSys) for (const b of bridgeSys) assert.equal(a.phase === b.phase, a.picture[0] === b.picture[0], `the bridge’s systems screens ${a.picture[0]} and ${b.picture[0]} wide move ${a.phase === b.phase ? 'in step' : 'apart'}`);
  // What the screens say, with a log: Proxima Centauri and then Vega visited, home at Sol now.
  const [proxima, vega] = await p.evaluate(async () => { const c = await (await import('./js/catalog.js')).loadCatalog(); return ['Proxima Centauri', 'Vega'].map(n => c.byName.get(n)); });
  await p.evaluate(([proxima, vega]) => localStorage.setItem('engage.v1', JSON.stringify({ seenIntro: true, opts: { sound: false }, log: [{ star: vega, stardate: '2026.512', sections: [] }, { star: proxima, stardate: '2026.401', sections: [] }] })), [proxima, vega]);
  await p.reload();
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await p.evaluate(() => document.fonts.ready);
  await p.evaluate(() => shipDecks.place(0, 9, 9.5, 0)); // in communications, facing its wall
  await p.waitForTimeout(600);
  const drawn = await p.evaluate(() => window.drawn);
  const texts = new Set(drawn.map(d => d.text));
  for (const t of ['SUBSPACE', 'Vega', '25 light years', 'Proxima Centauri', '4.2 light years', 'LISTENING', 'YOUR SHIP', 'Off duty', 'Stardate 2026.512', 'BIOBED 1', 'BIOBED 2', 'BIOBED 3', 'Ready', 'BIOBED', 'Monitor']) assert.ok(texts.has(t), `no screen says ${t}`);
  // The bridge's Position screen gives the stardate under its title, as the bridge writes it (it said where she holds,
  // which its first row says again).
  const today = await p.evaluate(async () => `Stardate ${(await import('./js/physics.js')).stardate()}`);
  assert.ok(texts.has(today), `the Position screen doesn’t give ${today}`);
  const sign = drawn.filter(d => d.text === 'Observation lounge').pop(), px = +sign.font.match(/([\d.]+)px/)[1];
  assert.ok(sign.max === null && px < 46 && sign.width <= 350.5, `Observation lounge’s sign is ${sign.width.toFixed(0)} px wide at ${px} px${sign.max ? `, squeezed into ${sign.max}` : ''}`);
  const short = drawn.filter(d => d.text === 'Gym').pop();
  assert.ok(short.max === null && /^600 46(\.0)?px/.test(short.font), `a short name’s sign is drawn at ${short.font}`);
  // Between the legs of a voyage the plans' title block says which, and where she is bound, and the bridge's Position
  // screen says Bound for in place of the log's count: the decks read only her star, her bow and the log, so a voyage
  // half flown looked like any stop. With none under way, there is no Voyage row.
  assert.ok(texts.has('Log entries') && !texts.has('Bound for'));
  assert.doesNotMatch(await p.locator('#block').innerText(), /VOYAGE/);
  await p.evaluate(proxima => localStorage.setItem('engage.v1', JSON.stringify({ seenIntro: true, opts: { sound: false }, at: proxima, voyage: { id: 'neighbours', leg: 2 } })), proxima);
  await p.reload();
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  assert.match(await p.locator('#block').innerText(), /OUTSIDE\s+Holding at Proxima Centauri, above Proxima b\s+VOYAGE\s+The neighbours, leg 3 of 7: bound for Barnard’s Star$/);
  const bound = new Set((await p.evaluate(() => window.drawn)).map(d => d.text));
  assert.ok(bound.has('Bound for') && bound.has('Barnard’s Star') && !bound.has('Log entries'), 'the Position screen doesn’t say where the voyage is bound');
  await c.close();
}

// A spot saved inside the furniture (a stale save, or any save once a seat or a console moves) is settled as the decks
// open: in the ready room clear of The long way home's desk, where W walked her through its wall into the briefing
// room, and at astrometrics' arrival spot rather than the middle of its round table, where she was held fast.
// And when the browser won't keep where she stands, a line under the view says so, until it can again.
{
  const { PLAN, wallSegments, clearance } = await import('../js/ship-plan.js');
  for (const [d, x, z, yaw, name] of [[0, 28.42, 9.4, Math.PI / 2, 'Ready room'], [0, 10, 18.5, 0, 'Astrometrics']]) {
    const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    await c.addInitScript(SEED);
    await c.addInitScript(s => localStorage.setItem('engage.ship', JSON.stringify(s)), { d, x, z, yaw, pitch: 0 });
    const p = watch(await c.newPage());
    await p.goto(base + 'ship.html');
    await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
    const s = await p.evaluate(() => ({ ...shipDecks.state, room: shipDecks.room?.name, boxes: shipDecks.furniture() }));
    const gap = clearance(s.x, s.z, wallSegments(PLAN[d]), s.boxes);
    assert.ok(s.d === d && s.room === name && gap >= 0.3 - 1e-6, `a spot saved inside the furniture at ${x}, ${z} on deck ${d + 1} opened at ${s.x.toFixed(2)}, ${s.z.toFixed(2)} in ${s.room}, ${gap.toFixed(2)} m clear`);
    await p.evaluate(() => shipDecks.walk(1, 'KeyW'));
    assert.equal(await p.evaluate(() => shipDecks.room?.name), name, `a second of W from the spot saved at ${x}, ${z} carried her through a wall`);
    if (d === 0) {
      assert.equal(await p.locator('#unsaved').isVisible(), false, 'a line says where she stands isn’t kept, though it is');
      await p.evaluate(() => { window.setItemWas = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('No', 'SecurityError'); }; shipDecks.jump(0, 7); });
      await p.waitForFunction(() => document.getElementById('unsaved')?.checkVisibility(), null, { timeout: 5000 }).catch(() => assert.fail('a jump the browser wouldn’t keep said nothing'));
      assert.equal(await p.locator('#unsaved').innerText(), 'This browser isn’t letting the decks save: where you stand won’t be kept.');
      await p.evaluate(() => { Storage.prototype.setItem = setItemWas; shipDecks.jump(0, 5); });
      await p.waitForFunction(() => !document.getElementById('unsaved').checkVisibility(), null, { timeout: 5000 }).catch(() => assert.fail('the line stayed once where she stands was kept again'));
    }
    await c.close();
  }
}

// The transporter's platform is a raised floor she steps up onto, her eye rising 0.22 m with it over a moment (at once
// with Reduce motion), to stand on a pad with the operator's console facing her across them: it was a solid square she
// stopped 2.3 m short of. A spot kept on it is kept, so coming back finds her on the pad.
{
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await c.addInitScript(SEED);
  await c.addInitScript(() => { if (!sessionStorage.getItem('pad')) { sessionStorage.setItem('pad', '1'); localStorage.setItem('engage.ship', JSON.stringify({ d: 2, x: 9, z: 6.2, yaw: 0, pitch: 0 })); } });
  const p = watch(await c.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  // Her eye's height a frame or two on (the first frame's callback may come before the decks' own in that frame).
  const eye = (n = 2) => p.evaluate(n => new Promise(r => { const f = () => (--n ? requestAnimationFrame(f) : r(+shipDecks.eye.toFixed(3))); requestAnimationFrame(f); }), n);
  assert.deepEqual(await p.evaluate(() => { const s = shipDecks.state; return [s.d, s.x, s.z, shipDecks.room.name]; }), [2, 9, 6.2, 'Transporter room'], 'a spot kept on the transporter’s pads moved');
  assert.equal(await eye(), 1.84, 'standing on the transporter’s platform, her eye isn’t raised with it');
  // Off it to the west, and back on from there: the platform's edge is 2 m from its middle.
  await p.evaluate(() => { shipDecks.place(2, 9, 6.2, Math.PI / 2); shipDecks.walk(1.2, 'KeyW'); });
  assert.ok(await p.evaluate(() => shipDecks.state.x) < 6.6, 'she couldn’t step off the platform');
  await p.waitForTimeout(400);
  assert.equal(await eye(), 1.62, 'stepped off the platform, her eye stayed raised');
  const first = await p.evaluate(() => { shipDecks.place(2, 5.2, 6.2, -Math.PI / 2); shipDecks.walk(1.2, 'KeyW'); return new Promise(r => requestAnimationFrame(() => r(+shipDecks.eye.toFixed(3)))); });
  assert.ok(await p.evaluate(() => shipDecks.state.x) > 8, `walking at the platform she stopped at x ${await p.evaluate(() => shipDecks.state.x.toFixed(2))}`);
  assert.ok(first < 1.84, 'stepping up, her eye jumped to the platform’s height in a frame');
  await p.waitForTimeout(400);
  assert.equal(await eye(), 1.84, 'stepped onto the platform, her eye isn’t raised with it');
  // With Reduce motion she steps up at once.
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.evaluate(() => { shipDecks.place(2, 5.2, 6.2, -Math.PI / 2); });
  await p.waitForTimeout(200);
  await p.evaluate(() => shipDecks.walk(1.2, 'KeyW'));
  assert.equal(await eye(), 1.84, 'with Reduce motion, her eye rose onto the platform over more than a frame');
  await c.close();
}

// Cabins of their own, and things on the tables (the five cabins were one recipe repeated, the captain's included, and
// every table was bare). Each cabin is someone's, by role, in its line and its one thing of its own: the captain's
// three-level chess set, the chief engineer's model ship, the doctor's books, the first officer's chart of the star she
// holds at, the science officer's telescope at the window, and the guest cabin made up with towels. PADDs lie on the
// briefing table and the ready room's desk, mugs in the mess hall and at the lounge's bar, a towel on the gym's bench.
// The crew cabins' desk screens are left as they were. The telescope's tripod stops her round its feet.
{
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await c.addInitScript(SEED);
  await c.addInitScript(() => { window.drawn = new Set(); const fill = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...r) { window.drawn.add(String(t)); return fill.call(this, t, ...r); }; });
  const p = watch(await c.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  const lines = await p.evaluate(async () => { const { PLAN } = await import('./js/ship-plan.js'); return PLAN.flatMap(dk => dk.rooms.filter(r => r.type === 'quarters').map(r => [r.name, r.desc])); });
  assert.deepEqual(lines.map(([n, d]) => [n, d.split(',')[0].replace(/\.$/, '')]), [['Captain’s quarters', 'A private cabin behind the bridge'], ['Crew cabin A', 'The chief engineer’s cabin'], ['Crew cabin B', 'The doctor’s cabin'], ['Crew cabin C', 'The first officer’s cabin'], ['Crew cabin D', 'The science officer’s cabin'], ['Crew cabin E', 'A guest cabin']]);
  const props = await p.evaluate(() => [0, 1].flatMap(d => shipDecks.props(d)));
  const kinds = room => props.filter(([r]) => r === room).map(([, k]) => k).sort();
  assert.deepEqual(['Captain’s quarters', 'Crew cabin A', 'Crew cabin B', 'Crew cabin C', 'Crew cabin D', 'Crew cabin E'].map(kinds), [['chess set'], ['model ship'], ['books'], ['chart'], ['telescope'], ['towels']]);
  assert.ok(kinds('Briefing room').filter(k => k === 'PADD').length >= 3 && kinds('Ready room').includes('PADD'), 'no PADDs on the briefing table or the ready room’s desk');
  assert.ok(kinds('Mess hall').filter(k => k === 'mug').length >= 3 && kinds('Observation lounge').includes('mug'), 'no mugs in the mess hall or at the lounge’s bar');
  assert.deepEqual(kinds('Gym'), ['towel']);
  // The first officer's chart is of the star she holds at.
  await p.evaluate(() => document.fonts.ready);
  await p.evaluate(() => shipDecks.place(1, 21, 9.3, Math.PI / 2)); // in crew cabin C, facing the chart
  await p.waitForTimeout(300);
  for (const t of ['WHERE SHE HOLDS', 'Sol', 'Home']) assert.ok(await p.evaluate(t => drawn.has(t), t), `the first officer’s chart doesn’t say ${t}`);
  // The telescope's tripod stops her round its feet, not at a square.
  await p.evaluate(() => shipDecks.place(1, 7.6 - 1.2, 20.15 - 1.2, Math.atan2(-1, -1)));
  await p.evaluate(() => shipDecks.walk(1.5, 'KeyW'));
  const d = await p.evaluate(() => Math.hypot(shipDecks.state.x - 7.6, shipDecks.state.z - 20.15));
  assert.ok(d < 0.32 + 0.3 + 0.02, `walking at the telescope she stopped ${d.toFixed(2)} m from it`);
  // Walked at the ready room's plant along the couch at a slow frame rate (steps of a tenth of a second), she isn't left
  // stuck between its round pot, the couch's end and the bridge's wall: some way she walks off again.
  const off = await p.evaluate(() => {
    const sx = 35.5 + Math.cos(165 * Math.PI / 180) * 1.264, sz = 5.5 + Math.sin(165 * Math.PI / 180) * 1.264;
    shipDecks.place(0, sx, sz, Math.atan2(-(35.5 - sx), -(5.5 - sz)));
    shipDecks.walk(9, 'KeyW', 0.1);
    const at = shipDecks.state, gone = [];
    for (let k = 0; k < 8; k++) { shipDecks.place(0, at.x, at.z, k * Math.PI / 4); shipDecks.walk(0.5, 'KeyW'); gone.push(Math.hypot(shipDecks.state.x - at.x, shipDecks.state.z - at.z)); }
    return { at: [+at.x.toFixed(2), +at.z.toFixed(2)], most: +Math.max(...gone).toFixed(2) };
  });
  assert.ok(off.most > 0.5, `walked at the ready room’s plant along its couch, she was stuck at ${off.at}`);
  await c.close();
}

// Astrometrics' star chart shows where she has been (it was 1,100 random dots and twelve amber ones that meant nothing):
// the stars in the captain's log at their places on the galaxy's plane, on the log chart's own scale, her route a line
// through them from Sol, where she holds now pulsing slowly (held still with Reduce motion), and the thousand stars
// nearest the Sun round them. With an empty log, Sol and the neighbourhood, and the room's card says to set course from
// the helm. A new entry in the log, saved in another tab, is marked on it.
{
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await c.addInitScript(SEED);
  await c.addInitScript(() => {
    window.drawnOn = new Map(); // what each screen's canvas has had written on it
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) { if (!drawnOn.has(this.canvas)) drawnOn.set(this.canvas, new Set()); drawnOn.get(this.canvas).add(String(text)); return fill.call(this, text, ...rest); };
  });
  const p = watch(await c.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await p.evaluate(() => shipDecks.place(0, 10, 16.2, Math.PI)); // in astrometrics, facing its table
  const holo = () => p.evaluate(() => { const h = shipDecks.holo; return { stars: h.stars, legs: h.legs, nearby: h.nearby, here: h.here }; });
  assert.deepEqual(await holo(), { stars: 0, legs: 0, nearby: 1000, here: null }, 'with an empty log the chart isn’t Sol and the neighbourhood');
  assert.match(await p.locator('#here-desc').innerText(), /Nothing is marked on the chart over the table yet: set course from the helm/);
  const [proxima, vega, sirius] = await p.evaluate(async () => { const c = await (await import('./js/catalog.js')).loadCatalog(); return ['Proxima Centauri', 'Vega', 'Sirius'].map(n => c.byName.get(n)); });
  const entry = (star, sd) => ({ star, stardate: sd, sections: [] });
  const setLog = (log, at) => p.evaluate(([log, at]) => { const v = JSON.parse(localStorage.getItem('engage.v1')); v.log = log; v.at = at; localStorage.setItem('engage.v1', JSON.stringify(v)); dispatchEvent(new StorageEvent('storage', { key: 'engage.v1' })); }, [log, at]);
  // Proxima Centauri, then Vega, then home: two stars, three flights, and she holds at Sol.
  await setLog([entry(0, '2026.6'), entry(vega, '2026.5'), entry(proxima, '2026.4')], 0);
  await p.waitForFunction(() => shipDecks.holo.stars === 2, null, { timeout: 5000 });
  assert.deepEqual(await holo(), { stars: 2, legs: 3, nearby: 1000, here: null });
  assert.equal(await p.evaluate(() => shipDecks.holo.marked), true, 'home, where she holds isn’t marked at Sol');
  assert.match(await p.locator('#here-desc').innerText(), /The chart over the table marks the stars in her log, and her route from Sol\.$/);
  // On to Sirius: three stars, four flights, and Sirius, where she holds, marked out from the middle.
  await setLog([entry(sirius, '2026.7'), entry(0, '2026.6'), entry(vega, '2026.5'), entry(proxima, '2026.4')], sirius);
  await p.waitForFunction(() => shipDecks.holo.stars === 3, null, { timeout: 10000 });
  const h = await holo();
  assert.ok(h.legs === 4 && h.here && Math.hypot(h.here[0], h.here[2]) > 0.3 && Math.hypot(...h.here) < 1.46, `the chart at Sirius: ${JSON.stringify(h)}`);
  // Where she holds pulses, and holds still with Reduce motion.
  const sizes = await p.evaluate(() => new Promise(r => { const out = []; const f = () => { out.push(shipDecks.holo.size); if (out.length < 40) requestAnimationFrame(f); else r(out); }; requestAnimationFrame(f); }));
  assert.ok(Math.max(...sizes) - Math.min(...sizes) > 0.005, 'where she holds on the chart doesn’t pulse');
  await p.emulateMedia({ reducedMotion: 'reduce' });
  const still = await p.evaluate(() => new Promise(r => { const out = []; const f = () => { out.push(shipDecks.holo.size); if (out.length < 10) requestAnimationFrame(f); else r(out); }; requestAnimationFrame(f); }));
  assert.ok(still.slice(2).every(v => v === 0.13), `with Reduce motion, where she holds on the chart still pulses: ${still}`);
  // Filling it again leaves nothing behind on the graphics card.
  const gl0 = await p.evaluate(() => shipDecks.gl);
  for (let k = 0; k < 4; k++) { await setLog([entry(k % 2 ? vega : sirius, `2026.8${k}`), entry(0, '2026.6')], k % 2 ? vega : sirius); await p.waitForTimeout(150); }
  const gl1 = await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(shipDecks.gl)))));
  assert.ok(gl1.geometries <= gl0.geometries + 1, `filling the chart again left geometries behind: ${gl0.geometries} → ${gl1.geometries}`);
  // At a star with no measured distance (filed 1,000 parsecs out) she isn't on the chart: where she holds isn't marked (it
  // was marked at Sol, as if she were home), and the first officer's chart in cabin C says the distance isn't measured,
  // as the bridge does (it said 3,262 light years from Sol).
  const far = await p.evaluate(async () => { const c = await (await import('./js/catalog.js')).loadCatalog(); for (let i = 1; i < c.count; i++) if (c.unmeasured[i]) return i; });
  await p.evaluate(() => drawnOn.clear());
  await setLog([entry(far, '2026.9'), entry(0, '2026.6'), entry(vega, '2026.5')], far);
  await p.waitForFunction(() => shipDecks.holo.stars === 1 && shipDecks.holo.here === null, null, { timeout: 10000 });
  assert.equal(await p.evaluate(() => shipDecks.holo.marked), false, 'at a star with no measured distance, the chart marks where she holds');
  // What the first officer's chart says now (its line wraps on its narrow right side: "Distance not / measured", or
  // "3,262 light years / from Sol").
  const chartSays = () => p.evaluate(() => [...[...drawnOn.values()].find(t => t.has('WHERE SHE HOLDS')) || []]);
  await p.waitForFunction(() => [...drawnOn.values()].some(t => t.has('WHERE SHE HOLDS')), null, { timeout: 5000 });
  const says = await chartSays();
  assert.ok(says.some(t => /^Distance not/.test(t)) && !says.some(t => /light/.test(t)), `at a star with no measured distance, the first officer’s chart says ${JSON.stringify(says)}`);
  await c.close();
}

// Her dedication plaque hangs on the bridge's aft wall beside the door (named in Bridge settings, she was named nowhere on
// the bridge itself): her name in capitals, her registry, Lodestar class and Starfleet; a long name breaks onto two lines
// and the registry stays; unnamed, a Lodestar-class starship. A rename in another tab redraws it.
{
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await c.addInitScript(() => { if (!localStorage.getItem('engage.v1')) localStorage.setItem('engage.v1', JSON.stringify({ seenIntro: true, opts: { sound: false }, ship: { name: 'Calypso', registry: 'NCC-74210' } })); });
  const p = watch(await c.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await p.evaluate(() => document.fonts.ready);
  assert.deepEqual(await p.evaluate(() => shipDecks.plaque), ['USS CALYPSO', 'NCC-74210', 'LODESTAR CLASS', 'STARFLEET']);
  const plaque = (await p.evaluate(() => shipDecks.screens())).filter(s => s.shows === 'plaque');
  assert.ok(plaque.length === 1 && plaque[0].deck === 0 && Math.abs(plaque[0].x - 36.03) < 0.01 && plaque[0].z > 15 && plaque[0].z < 15.9, `the plaque isn’t on the bridge’s aft wall beside its door: ${JSON.stringify(plaque)}`);
  const rename = ship => p.evaluate(ship => { const v = JSON.parse(localStorage.getItem('engage.v1')); if (ship) v.ship = ship; else delete v.ship; localStorage.setItem('engage.v1', JSON.stringify(v)); dispatchEvent(new StorageEvent('storage', { key: 'engage.v1' })); }, ship);
  await rename({ name: 'Intrepid Voyager of Deep Space', registry: 'NCC-99021-A' });
  const long = await p.evaluate(() => shipDecks.plaque);
  assert.deepEqual(long.slice(-3), ['NCC-99021-A', 'LODESTAR CLASS', 'STARFLEET'], `a long name lost the plaque’s registry: ${JSON.stringify(long)}`);
  assert.equal(long.length, 5, `a long name didn’t break onto two lines: ${JSON.stringify(long)}`);
  assert.equal(long.slice(0, 2).join(' '), 'USS INTREPID VOYAGER OF DEEP SPACE');
  await rename(null);
  assert.deepEqual(await p.evaluate(() => shipDecks.plaque), ['A LODESTAR-CLASS STARSHIP', 'STARFLEET']);
  await c.close();
}

// Engage's day aboard (the habitat deck had nothing to open). The mess hall's board shows Starfleet's order of the day as
// the bridge gives it, where to carry it out and today's rooms, and E opens where: for a star, the helm with that course
// laid in; for a room's order, that room (its back link saying Decks); carried out, it says so in green and opens the
// captain's log. The captain's desk shows the service record from the bridge's save, and the captain's quarters' card
// says the rank and the days served. Nothing here writes the bridge's save.
{
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await c.addInitScript(SEED);
  await c.addInitScript(() => {
    window.drawn = new Set();
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) { window.drawn.add(String(text)); return fill.call(this, text, ...rest); };
  });
  const p = watch(await c.newPage());
  await p.clock.setFixedTime(new Date(2026, 11, 10, 12)); // 10 December 2026: proceed to Procyon
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready && shipDecks.day, null, { timeout: 30000 });
  await p.evaluate(() => document.fonts.ready);
  await p.evaluate(() => shipDecks.place(1, 32, 19.9, Math.PI / 2)); // in the mess hall, facing its west wall
  await p.waitForFunction(() => shipDecks.near === 'orders', null, { timeout: 5000 }).catch(() => assert.fail('at the mess hall’s board, it isn’t offered'));
  const prompt = () => p.evaluate(() => ['prompt-name', 'prompt-line', 'prompt-go'].map(id => document.getElementById(id).textContent).concat(document.getElementById('prompt-go').getAttribute('href')));
  assert.deepEqual(await prompt(), ['Orders from Starfleet', 'Proceed to Procyon and report on its planets.', 'Set course', './?course=Procyon']);
  assert.deepEqual(await p.locator('#here-aboard a').evaluateAll(as => as.map(a => [a.querySelector('b').textContent, a.getAttribute('href')])), [['Orders from Starfleet', './?course=Procyon']]);
  await p.waitForTimeout(300);
  for (const t of ['ORDERS FROM STARFLEET', 'Thursday 10 December', 'Carry it out: set course from the helm', 'TODAY', 'Today’s simulation', 'Today’s hail', 'Today’s distress call']) assert.ok(await p.evaluate(t => drawn.has(t), t), `the mess hall’s board doesn’t say ${t}`);
  // E: the helm, with the course laid in for Procyon.
  await p.keyboard.press('e');
  await p.waitForFunction(() => typeof window.engage?.jump === 'function' && engage.state.target != null && !location.search, null, { timeout: 30000 }).catch(() => assert.fail('E at the board didn’t open the helm'));
  assert.equal(await p.evaluate(() => engage.cat().names[engage.state.target]), 'Procyon', 'the helm opened from the board has no course laid in for Procyon');
  await p.goBack();
  await p.waitForFunction(() => window.shipDecks?.ready && shipDecks.day, null, { timeout: 30000 });
  // Carried out, from the bridge's own record (with the service record on the captain's desk, and the rank in the card).
  await p.evaluate(() => { const v = JSON.parse(localStorage.getItem('engage.v1')); v.duty = { days: ['2026-12-08', '2026-12-09', '2026-12-10'], orders: ['2026-12-10'], rank: 2, medals: { tour: '2026-12-09' } }; localStorage.setItem('engage.v1', JSON.stringify(v)); window.drawn.clear(); });
  await p.reload();
  await p.waitForFunction(() => window.shipDecks?.ready && shipDecks.day, null, { timeout: 30000 });
  await p.evaluate(() => document.fonts.ready);
  await p.evaluate(() => shipDecks.place(1, 32, 19.9, Math.PI / 2));
  await p.waitForFunction(() => shipDecks.near === 'orders', null, { timeout: 5000 });
  assert.deepEqual(await prompt(), ['Orders from Starfleet', 'Today’s orders are carried out.', 'Open the log', './#log']);
  await p.waitForTimeout(300);
  assert.ok(await p.evaluate(() => drawn.has('CARRIED OUT')), 'the board doesn’t say the order is carried out');
  for (const t of ['SERVICE RECORD', 'Lieutenant junior grade', 'Days served', '3', 'Orders carried out', '1', 'A week on duty']) assert.ok(await p.evaluate(t => drawn.has(t), t), `the captain’s desk doesn’t say ${t}`);
  await p.evaluate(() => shipDecks.place(0, 33, 16.3, 0));
  assert.match(await p.locator('#here-desc').innerText(), /Your rank: Lieutenant junior grade, 3 days served\.$/);
  // Another day, a room's order: the board opens that room, which says Decks in its back link.
  await p.clock.setFixedTime(new Date(2026, 11, 14, 12)); // answer today's hail in first contact
  await p.reload();
  await p.waitForFunction(() => window.shipDecks?.ready && shipDecks.day, null, { timeout: 30000 });
  await p.evaluate(() => shipDecks.place(1, 32, 19.9, Math.PI / 2));
  await p.waitForFunction(() => shipDecks.near === 'orders', null, { timeout: 5000 });
  assert.deepEqual((await prompt()).slice(2), ['Open', 'contact.html']);
  await Promise.all([p.waitForURL(/contact\.html$/, { timeout: 10000 }), p.keyboard.press('e')]);
  await p.waitForFunction(() => document.querySelector('a.back span')?.textContent === 'Decks', null, { timeout: 10000 }).catch(() => assert.fail('first contact opened from the board doesn’t lead back to the decks'));
  await p.goBack();
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  const saveNow = JSON.parse(await p.evaluate(() => localStorage.getItem('engage.v1')));
  assert.deepEqual(saveNow.duty, { days: ['2026-12-08', '2026-12-09', '2026-12-10'], orders: ['2026-12-10'], rank: 2, medals: { tour: '2026-12-09' } }, 'the decks wrote the bridge’s record');
  await c.close();
}

// The ready room's log screen opens the bridge with its captain's log showing (it named another part of Engage and led
// nowhere): walked up to, it lights up as a console does and E or Open opens it, and the room's card lists it after The
// long way home.
{
  const lc = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await lc.addInitScript(SEED);
  const p = watch(await lc.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await p.evaluate(() => shipDecks.place(0, 33.8, 7.75, -Math.PI / 2)); // in the ready room, facing its wall screen
  await p.waitForFunction(() => shipDecks.near === 'log', null, { timeout: 5000 }).catch(() => assert.fail('at the ready room’s log screen, it isn’t offered'));
  assert.deepEqual(await p.evaluate(() => ['prompt-name', 'prompt-go'].map(id => document.getElementById(id).textContent).concat(document.getElementById('prompt-go').getAttribute('href'), document.getElementById('prompt-go').getAttribute('aria-label'))), ['Captain’s log', 'Open', './#log', 'Open the captain’s log']);
  assert.ok(await p.evaluate(() => shipDecks.screens().some(s => s.shows === 'log' && s.lit)), 'the log screen in reach isn’t lit');
  assert.deepEqual(await p.locator('#here-aboard a').evaluateAll(as => as.map(a => [a.querySelector('b').textContent, a.getAttribute('href')])), [['The long way home', 'longway.html'], ['Captain’s log', './#log']]);
  await p.evaluate(() => shipDecks.place(0, 32, 9.6, Math.PI)); // turned away from it
  await p.waitForFunction(() => shipDecks.near !== 'log', null, { timeout: 5000 });
  assert.ok(await p.evaluate(() => !shipDecks.screens().some(s => s.shows === 'log' && s.lit)), 'the log screen stays lit, turned away from it');
  await p.evaluate(() => shipDecks.place(0, 33.8, 7.75, -Math.PI / 2));
  await p.waitForFunction(() => shipDecks.near === 'log', null, { timeout: 5000 });
  await p.keyboard.press('e');
  await p.waitForFunction(() => location.pathname === '/' && !document.getElementById('log')?.hidden && typeof window.engage?.jump === 'function', null, { timeout: 30000 }).catch(() => assert.fail('E at the ready room’s log screen didn’t open the bridge’s captain’s log'));
  await lc.close();
}

// Standing on the transporter's pads, E or Energise beams her down with the away team: a rising shimmer (only with the
// sound on), the view sparkling and washing out, then the away team on the planet below where it has ground. Back finds
// her on the pad, the view clear, walking again. With Reduce motion the view fades plainly; a phone taps Energise.
{
  const bc = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await bc.addInitScript(() => {
    if (!localStorage.getItem('engage.v1')) localStorage.setItem('engage.v1', JSON.stringify({ seenIntro: true, opts: { sound: true } }));
    window.engageHeard = [];
  });
  await bc.addInitScript(LOCK);
  const p = watch(await bc.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await p.locator('#ship-view').click(); // a click on the view starts the sound
  await p.evaluate(() => shipDecks.place(2, 9.4, 6.6, Math.PI)); // on the pads, facing the room's back wall
  await p.waitForFunction(() => shipDecks.near === 'pad', null, { timeout: 5000 }).catch(() => assert.fail('standing on the transporter’s pads, they aren’t offered'));
  const said = () => p.evaluate(() => ['prompt-name', 'prompt-line', 'prompt-act'].map(id => document.getElementById(id).textContent).concat(document.getElementById('prompt-go').hidden));
  assert.deepEqual(await said(), ['Transporter pad', 'Beam down to Earth.', 'Energise', true]);
  await p.evaluate(() => { engageHeard.length = 0; });
  await Promise.all([
    p.waitForURL(/away\.html#world=Earth$/, { timeout: 10000 }),
    (async () => {
      await p.keyboard.press('e');
      assert.ok(await p.evaluate(() => shipDecks.beaming && document.getElementById('view').classList.contains('beaming')), 'E on the pads didn’t start the beam’s sparkle');
      assert.ok(await p.evaluate(() => engageHeard.includes('beam')), 'the beam made no sound with the sound on');
      // Beaming, she stands still: the prompt is down and W doesn't walk her off the pad.
      await p.keyboard.down('w'); await p.waitForTimeout(250); await p.keyboard.up('w');
      assert.ok(await p.evaluate(() => document.getElementById('prompt').hidden && Math.hypot(shipDecks.state.x - 9.4, shipDecks.state.z - 6.6) < 1e-9), 'beaming, she walked, or the prompt stayed up');
    })(),
  ]).catch(e => assert.fail(`E on the transporter’s pads didn’t beam her down to Earth: ${e.message}`));
  await p.goBack();
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await p.waitForTimeout(300);
  const back = await p.evaluate(() => ({ x: +shipDecks.state.x.toFixed(2), z: +shipDecks.state.z.toFixed(2), room: shipDecks.room.name, beaming: shipDecks.beaming, lit: document.getElementById('view').classList.contains('beaming'), fade: document.getElementById('fade').style.opacity || '0', eye: +shipDecks.eye.toFixed(2) }));
  assert.deepEqual(back, { x: 9.4, z: 6.6, room: 'Transporter room', beaming: false, lit: false, fade: '0', eye: 1.84 }, 'Back from the away team didn’t find her on the pad, the view clear');
  await p.evaluate(() => shipDecks.walk(0.5, 'KeyW'));
  assert.ok(await p.evaluate(() => Math.hypot(shipDecks.state.x - 9.4, shipDecks.state.z - 6.6) > 0.5), 'back from the away team, she can’t walk');
  // Brought back whole by Back (a browser that keeps the page), the beam is over; and a browser that doesn't leave (the
  // away team's page not coming) clears the view a few seconds on, so she isn't left in its glare.
  await p.evaluate(() => shipDecks.place(2, 9.4, 6.6, Math.PI));
  await p.waitForFunction(() => shipDecks.near === 'pad', null, { timeout: 5000 });
  await p.route(/away\.html/, r => r.abort('aborted'));
  await p.keyboard.press('e');
  await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  assert.deepEqual(await p.evaluate(() => [shipDecks.beaming, document.getElementById('view').classList.contains('beaming')]), [false, false], 'brought back whole, the beam went on');
  await p.keyboard.press('e');
  await p.waitForFunction(() => !shipDecks.beaming && !document.getElementById('view').classList.contains('beaming'), null, { timeout: 9000 }).catch(() => assert.fail('the beam went on with the browser still on the decks'));
  // A room picked on the plans while the view sparkles takes the beam's place, and puts its sparkle out: it stayed over
  // the view for good, wherever she went.
  await p.evaluate(() => shipDecks.place(2, 9.4, 6.6, Math.PI));
  await p.waitForFunction(() => shipDecks.near === 'pad', null, { timeout: 5000 });
  await p.keyboard.press('e');
  assert.ok(await p.evaluate(() => {
    const was = shipDecks.beaming && document.getElementById('view').classList.contains('beaming');
    document.querySelector('#plan .rm[data-deck="2"][data-room="1"]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    return was;
  }), 'E on the pads didn’t start the beam');
  await p.waitForFunction(() => shipDecks.room.name !== 'Transporter room' && !shipDecks.beaming, null, { timeout: 5000 }).catch(() => assert.fail('a room picked on the plans mid-beam didn’t take its place'));
  await p.waitForTimeout(600);
  assert.equal(await p.evaluate(() => document.getElementById('view').classList.contains('beaming')), false, 'a room picked on the plans mid-beam left the beam’s sparkle over the view');
  await p.unroute(/away\.html/);
  // With the sound off, nothing plays; with Reduce motion the view fades plainly, and she still beams down.
  await p.evaluate(() => { const v = JSON.parse(localStorage.getItem('engage.v1')); v.opts.sound = false; localStorage.setItem('engage.v1', JSON.stringify(v)); });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.reload();
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await p.locator('#ship-view').click();
  await p.evaluate(() => { engageHeard.length = 0; shipDecks.place(2, 9.4, 6.6, Math.PI); });
  await p.waitForFunction(() => shipDecks.near === 'pad', null, { timeout: 5000 });
  await Promise.all([p.waitForURL(/away\.html#world=Earth$/, { timeout: 10000 }), (async () => {
    await p.keyboard.press('e');
    assert.deepEqual(await p.evaluate(() => [document.getElementById('view').classList.contains('beaming'), document.getElementById('fade').style.opacity, engageHeard.slice()]), [false, '1', []], 'with Reduce motion and the sound off, the beam sparkled or made a sound');
  })()]);
  await bc.close();
  // A phone taps Energise.
  const q = watch(await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' })).newPage());
  await q.context().addInitScript(SEED);
  await q.goto(base + 'ship.html');
  await q.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await q.locator('#view').scrollIntoViewIfNeeded();
  await q.evaluate(() => shipDecks.place(2, 9, 6.2, 0));
  await q.waitForFunction(() => shipDecks.near === 'pad', null, { timeout: 5000 });
  const en = await q.locator('#prompt-act').boundingBox();
  assert.ok(en && en.height >= 44 && en.x + en.width <= 390, 'Energise is too small to tap, or off the screen');
  await Promise.all([q.waitForURL(/away\.html#world=Earth$/, { timeout: 10000 }), q.locator('#prompt-act').tap()]).catch(() => assert.fail('a tap on Energise didn’t beam her down'));
  await q.context().close();
}

// Sit in the captain's chair (every seat aboard was a solid box she stopped short of). Walked up to from behind it, it
// is offered (Sit), and E sits her in it: she moves into it, her eye easing down to 1.2 m (with Reduce motion, at once),
// facing the bow over the helm and ops. Seated she still looks with the mouse and turns with the arrows; a step or E
// stands her up 0.9 m behind it, clear of it, her eye back at 1.62. In the chair Take the helm, or H, opens the bridge,
// and coming back finds her still in it. The observation lounge's couches face the big window the same way, and she
// sits along one where she came to it. On a phone, Sit is a button, a drag still looks seated and the pad stands her up.
{
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await c.addInitScript(SEED);
  await c.addInitScript(LOCK);
  const p = watch(await c.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  const eye = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(+shipDecks.eye.toFixed(3))))));
  const at = () => p.evaluate(() => { const s = shipDecks.state; return { x: +s.x.toFixed(3), z: +s.z.toFixed(3), yaw: +s.yaw.toFixed(3), seat: shipDecks.seated, room: shipDecks.room.name }; });
  const prompt = () => p.evaluate(() => { const $ = id => document.getElementById(id); return { up: !$('prompt').hidden, name: $('prompt-name').textContent, act: $('prompt-act').hidden ? null : $('prompt-act').textContent, go: $('prompt-go').hidden ? null : [$('prompt-go').textContent, $('prompt-go').getAttribute('href')] }; });
  await p.evaluate(() => shipDecks.place(0, 38.5, 13, -Math.PI / 2)); // 0.64 m behind the captain's chair, facing the bow
  await p.waitForFunction(() => shipDecks.near === 'captain', null, { timeout: 5000 }).catch(() => assert.fail('behind the captain’s chair, it isn’t offered'));
  assert.deepEqual(await prompt(), { up: true, name: 'Captain’s chair', act: 'Sit', go: null });
  await p.locator('#ship-view').click();
  // Sit (as E, below): her eye a frame on is still on its way down.
  const sinking = await p.evaluate(() => { document.getElementById('prompt-act').click(); return new Promise(r => requestAnimationFrame(() => r(+shipDecks.eye.toFixed(3)))); });
  await p.waitForFunction(() => shipDecks.seated === 'captain', null, { timeout: 5000 });
  await p.waitForTimeout(700);
  assert.deepEqual(await at(), { x: 39.5, z: 13, yaw: +(-Math.PI / 2).toFixed(3), seat: 'captain', room: 'Bridge' }, 'E didn’t sit her in the captain’s chair, facing the bow');
  assert.equal(await eye(), 1.2, 'seated, her eye isn’t at a seated height');
  assert.ok(sinking > 1.2, 'her eye dropped to a seated height in a frame');
  assert.deepEqual(await prompt(), { up: true, name: 'Captain’s chair', act: 'Stand', go: ['Take the helm', './'] });
  // Looking about seated: the mouse looks and the arrows turn, and she stays in the chair.
  await p.mouse.move(640, 400); await p.mouse.move(700, 380);
  await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(200); await p.keyboard.up('ArrowLeft');
  const looked = await at();
  assert.ok(looked.seat === 'captain' && looked.x === 39.5 && looked.yaw !== +(-Math.PI / 2).toFixed(3), `looking about seated moved her, or didn’t turn her: ${JSON.stringify(looked)}`);
  // Kept: a reload finds her in the chair.
  await p.reload();
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  assert.equal(await p.evaluate(() => shipDecks.seated), 'captain', 'a reload stood her up out of the captain’s chair');
  assert.equal(await eye(), 1.2);
  // A step stands her up behind it, clear of it, and she walks on from there.
  await p.locator('#ship-view').click();
  await p.keyboard.down('w'); await p.waitForTimeout(120); await p.keyboard.up('w');
  await p.waitForFunction(() => shipDecks.seated === null, null, { timeout: 5000 }).catch(() => assert.fail('W didn’t stand her up out of the captain’s chair'));
  await p.waitForTimeout(700);
  const up = await at();
  assert.ok(up.room === 'Bridge' && up.x <= 39.14 - 0.3 + 1e-6 && Math.abs(up.x - 38.6) < 0.05, `stood up, she is at ${JSON.stringify(up)}`);
  assert.equal(await eye(), 1.62, 'stood up, her eye stayed at a seated height');
  // E sits her again, and H takes the helm from the chair; Back finds her in it.
  await p.keyboard.press('e');
  await p.waitForFunction(() => shipDecks.seated === 'captain', null, { timeout: 5000 });
  await p.waitForTimeout(500);
  await Promise.all([p.waitForURL(u => new URL(u).pathname === '/', { timeout: 10000 }), p.keyboard.press('h')]).catch(() => assert.fail('H in the captain’s chair didn’t take the helm'));
  await p.goBack();
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  assert.equal(await p.evaluate(() => shipDecks.seated), 'captain', 'back from the helm, she isn’t in the captain’s chair');
  // E stands her up as well.
  await p.locator('#ship-view').click();
  await p.keyboard.press('e');
  await p.waitForFunction(() => shipDecks.seated === null, null, { timeout: 5000 }).catch(() => assert.fail('E didn’t stand her up'));
  // The lounge's couches, along them: from behind the first, 0.4 m along it from its middle, facing the window.
  await p.evaluate(() => shipDecks.place(0, 20, 18.5, Math.PI));
  await p.waitForFunction(() => shipDecks.near === 'lounge-1', null, { timeout: 5000 }).catch(() => assert.fail('behind a couch in the lounge, it isn’t offered'));
  assert.equal((await prompt()).name, 'A couch by the window');
  await p.keyboard.press('e');
  await p.waitForTimeout(700);
  const couch = await at();
  assert.deepEqual({ ...couch, yaw: Math.abs(couch.yaw) }, { x: 20, z: 19.5, yaw: +Math.PI.toFixed(3), seat: 'lounge-1', room: 'Observation lounge' }, 'E didn’t sit her on the couch, facing the window');
  assert.equal(await eye(), 1.12);
  // With Reduce motion she sits at once.
  await p.keyboard.press('e');
  await p.waitForFunction(() => shipDecks.seated === null, null, { timeout: 5000 });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.waitForTimeout(300);
  await p.evaluate(() => shipDecks.place(0, 38.5, 13, -Math.PI / 2));
  await p.waitForFunction(() => shipDecks.near === 'captain', null, { timeout: 5000 });
  await p.keyboard.press('e');
  assert.equal(await eye(), 1.2, 'with Reduce motion, she sat down over more than a frame');
  assert.equal((await at()).x, 39.5);
  await c.close();
  // A phone: Sit is a button to tap; a drag looks, seated; the pad stands her up.
  const q = watch(await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' })).newPage());
  await q.context().addInitScript(SEED);
  await q.goto(base + 'ship.html');
  await q.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await q.locator('#view').scrollIntoViewIfNeeded();
  await q.evaluate(() => shipDecks.place(0, 38.5, 13, -Math.PI / 2));
  await q.waitForFunction(() => shipDecks.near === 'captain', null, { timeout: 5000 });
  const sitB = await q.locator('#prompt-act').boundingBox();
  assert.ok(sitB && sitB.height >= 44, 'Sit is too small to tap');
  await q.locator('#prompt-act').tap();
  await q.waitForFunction(() => shipDecks.seated === 'captain', null, { timeout: 5000 }).catch(() => assert.fail('a tap on Sit didn’t sit her'));
  assert.equal(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Stand and Take the helm make the page wider than the phone');
  const helm = await q.locator('#prompt-go').boundingBox(), stand = await q.locator('#prompt-act').boundingBox();
  assert.ok(helm.height >= 44 && stand.height >= 44 && helm.x + helm.width <= 390 && stand.x >= 0, 'Stand or Take the helm is cut off or too small');
  await q.waitForTimeout(600);
  const cdp = await q.context().newCDPSession(q), v = await q.locator('#view').boundingBox(), yaw0 = await q.evaluate(() => shipDecks.state.yaw);
  for (const [type, dx] of [['touchStart', 0], ['touchMove', -40], ['touchMove', -80], ['touchEnd', 0]]) {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: v.x + v.width * 0.7 + dx, y: v.y + v.height * 0.6, id: 7 }] });
    await q.waitForTimeout(80);
  }
  assert.ok(await q.evaluate(y => shipDecks.seated === 'captain' && shipDecks.state.yaw !== y, yaw0), 'a drag seated didn’t look, or stood her up');
  const pb = await q.locator('#pad').boundingBox();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pb.x + pb.width / 2, y: pb.y + pb.height / 2 - 46, id: 8 }] });
  await q.waitForFunction(() => shipDecks.seated === null, null, { timeout: 5000 }).catch(() => assert.fail('the pad didn’t stand her up'));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await q.context().close();
}

// In a half-screen window the page is one column and scrolls. The arrows walk and turn her while the view is on screen,
// clicked or not, and scroll the page once it has scrolled away; P scrolls to the plans, and a room picked there brings
// the view back on screen. With the view clicked, the page's own keys (Space, the first key many press in a
// first-person view, Page Down, End) leave the page where it is while the view is on screen, and scroll it as ever once
// it has scrolled away; the wheel leaves the page where it is while the mouse is locked to the view, and with the mouse
// free it still scrolls.
{
  const hc = await browser.newContext({ viewport: { width: 960, height: 800 }, serviceWorkers: 'block' });
  await hc.addInitScript(SEED);
  await hc.addInitScript(LOCK);
  const p = watch(await hc.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  const was = await p.evaluate(() => shipDecks.state);
  await p.keyboard.down('ArrowDown'); await p.waitForTimeout(400); await p.keyboard.up('ArrowDown');
  const backed = await p.evaluate(() => shipDecks.state);
  assert.ok(Math.hypot(backed.x - was.x, backed.z - was.z) > 0.2, '↓ with the view on screen, before it was clicked, didn’t walk her');
  await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => scrollY), 0, '↓ with the view on screen scrolled the page');
  await p.evaluate(() => document.activeElement.blur()); // nothing has the keyboard again, for W
  // Walking with W hands the view the keyboard, as a click would: then Space doesn't scroll the page from under her.
  await p.evaluate(() => scrollTo(0, 0));
  await p.keyboard.press('KeyW');
  await p.keyboard.press('Space');
  await p.waitForTimeout(400);
  assert.equal(await p.evaluate(() => scrollY), 0, 'Space scrolled the page after she walked with W');
  await p.evaluate(() => scrollTo(0, 0));
  await p.keyboard.press('p');
  await p.waitForFunction(() => document.getElementById('plan').getBoundingClientRect().bottom <= innerHeight + 1, null, { timeout: 3000 });
  // Scrolled away from the view, the arrows scroll the page and don't move her.
  await p.waitForTimeout(400);
  const away = await p.evaluate(() => [shipDecks.state, scrollY]);
  await p.keyboard.press('ArrowUp');
  await p.waitForFunction(y => scrollY < y, away[1], { timeout: 3000 }).catch(() => assert.fail('↑ with the view scrolled away didn’t scroll the page'));
  await p.waitForTimeout(400);
  const up = await p.evaluate(() => scrollY);
  await p.keyboard.press('ArrowDown');
  await p.waitForFunction(y => scrollY > y, up, { timeout: 3000 }).catch(() => assert.fail('↓ with the view scrolled away didn’t scroll the page'));
  assert.deepEqual(await p.evaluate(() => shipDecks.state), away[0], 'the arrows moved her with the view scrolled away');
  await p.locator('#plan .rm[data-room="7"] .fl').click({ force: true });
  await p.waitForFunction(() => { const r = document.getElementById('view').getBoundingClientRect(); return r.top >= -1 && r.bottom <= innerHeight + 1; }, null, { timeout: 2000 })
    .catch(async () => assert.fail(`a room picked on the plans left the view off screen (top ${await p.evaluate(() => document.getElementById('view').getBoundingClientRect().top)} px)`));
  await p.evaluate(() => scrollTo(0, 0));
  await p.locator('#view').focus();
  for (const k of ['Space', 'PageDown', 'End']) {
    await p.keyboard.down(k); await p.keyboard.down(k); await p.keyboard.up(k); // pressed, and held long enough to repeat
    await p.waitForTimeout(400);
    assert.equal(await p.evaluate(() => scrollY), 0, `${k} scrolled the page out from under you`);
  }
  // There, Page Up and Page Down look up and down while held, as the mouse does (from the keys she could only turn, and
  // never look up at the sky out the windows), and Home levels the view; the page stays where it is.
  await p.keyboard.press('Home');
  assert.equal(await p.evaluate(() => shipDecks.state.pitch), 0, 'Home didn’t level the view');
  await p.keyboard.down('PageUp'); await p.waitForTimeout(500); await p.keyboard.up('PageUp');
  const lookedUp = await p.evaluate(() => shipDecks.state.pitch);
  assert.ok(lookedUp > 0.2, `Page Up held half a second looked up ${lookedUp.toFixed(2)} rad`);
  await p.keyboard.down('PageDown'); await p.waitForTimeout(300); await p.keyboard.up('PageDown');
  assert.ok(await p.evaluate(() => shipDecks.state.pitch) < lookedUp - 0.1, 'Page Down held didn’t look down');
  await p.keyboard.press('Home');
  assert.equal(await p.evaluate(() => shipDecks.state.pitch), 0, 'Home didn’t level the view');
  assert.equal(await p.evaluate(() => scrollY), 0, 'Page Up, Page Down or Home scrolled the page out from under you');
  // P scrolls to the plans below the view and hands them the keyboard: the room you're in has it.
  await p.keyboard.press('p');
  await p.waitForFunction(() => document.getElementById('plan').getBoundingClientRect().bottom <= innerHeight + 1, null, { timeout: 3000 });
  assert.ok(await p.evaluate(() => document.activeElement.matches('#plan .rm.here')), 'P didn’t hand the keyboard to the room you’re in on the plans');
  // From a room on the plans W walks her as from anywhere else: the view takes the keyboard back, and comes back on
  // screen in one column.
  const before = await p.evaluate(() => shipDecks.state);
  await p.keyboard.down('KeyW'); await p.waitForTimeout(500); await p.keyboard.up('KeyW');
  const after = await p.evaluate(() => shipDecks.state);
  assert.ok(Math.hypot(after.x - before.x, after.z - before.z) > 0.2, 'W on a room on the plans didn’t walk her');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'view', 'W on a room on the plans left them the keyboard');
  await p.waitForFunction(() => { const r = document.getElementById('view').getBoundingClientRect(); return r.top >= -1 && r.bottom <= innerHeight + 1; }, null, { timeout: 2000 })
    .catch(() => assert.fail('W on a room on the plans walked her with the view off screen'));
  // Scrolled away from the view (to the plans below it) with the view still holding the keyboard, the page's keys
  // scroll the page again: End to its foot, and Home back up to the view.
  await p.locator('#view').focus();
  await p.evaluate(() => document.getElementById('plan').scrollIntoView({ block: 'end' }));
  await p.keyboard.press('End');
  await p.waitForFunction(() => scrollY >= document.documentElement.scrollHeight - innerHeight - 1, null, { timeout: 3000 })
    .catch(async () => assert.fail(`End didn’t scroll the page from the plans to its foot (at ${await p.evaluate(() => scrollY)} px)`));
  await p.keyboard.press('Home');
  await p.waitForFunction(() => scrollY === 0, null, { timeout: 3000 }).catch(async () => assert.fail(`Home didn’t bring the page back up to the view (at ${await p.evaluate(() => scrollY)} px)`));
  await p.mouse.click(480, 300);
  await p.waitForFunction(() => !!document.pointerLockElement, null, { timeout: 3000 });
  await p.mouse.wheel(0, 400);
  await p.waitForTimeout(400);
  assert.equal(await p.evaluate(() => scrollY), 0, 'the wheel scrolled the page with the mouse locked to the view');
  await p.evaluate(() => { document.exitPointerLock(); document.activeElement.blur(); });
  await p.mouse.wheel(0, 400);
  await p.waitForFunction(() => scrollY > 0, null, { timeout: 3000 }).catch(() => assert.fail('the wheel no longer scrolls the page with the mouse free'));
  await hc.close();
}

// With Reduce motion her eye doesn't bob as she walks, and nothing aboard moves. And the graphics lost mid-walk: the
// view says so.
{
  const rc = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await rc.addInitScript(SEED);
  const p = watch(await rc.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  await p.evaluate(() => shipDecks.place(0, 8, 13, -Math.PI / 2));
  await p.keyboard.down('KeyW');
  const eyes = await p.evaluate(() => new Promise(r => { const out = []; const f = () => { out.push(shipDecks.eye); if (out.length < 12) requestAnimationFrame(f); else r(out); }; requestAnimationFrame(f); }));
  await p.keyboard.up('KeyW');
  assert.ok(await p.evaluate(() => shipDecks.state.x) > 8.5, 'she didn’t walk');
  assert.ok(eyes.every(y => Math.abs(y - 1.62) < 1e-9), `her eye bobbed with Reduce motion on: ${eyes}`);
  // Nor does anything else move: the hologram, the warp core's plasma and its pulse (it glows at its brightest, as it
  // did before it pulsed), the pond, the corridors' status lights, the pads, the moving screens.
  const [runs, held] = await p.evaluate(() => [shipDecks.animRuns, shipDecks.motion]);
  await p.waitForTimeout(1000);
  assert.equal(await p.evaluate(() => shipDecks.animRuns), runs, 'things aboard moved with Reduce motion on');
  assert.deepEqual(await p.evaluate(() => shipDecks.motion), held, 'the core, the pond or the status lights moved with Reduce motion on');
  assert.deepEqual(held, { core: 1, pond: 0, status: 0 }, 'with Reduce motion on, the core doesn’t glow steadily at its brightest');
  // A lift ride is instant: on the deck it comes to as it's pressed, with no fade, and its doors open there.
  assert.equal(await p.evaluate(() => { shipDecks.place(0, 16, 9.2, Math.PI); shipDecks.ride(1); return shipDecks.state.d; }), 1, 'a ride with Reduce motion on wasn’t instant');
  await p.waitForFunction(() => shipDecks.doors(1).find(x => x.room === 'Lift').open === 1, null, { timeout: 3000 }).catch(() => assert.fail('the lift’s doors didn’t open after a ride with Reduce motion on'));
  assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('fade')).opacity), '0');
  // The deck she's on, asked for: its row and its button lit and held still a moment, not flashing.
  await p.keyboard.press('Digit2');
  const still0 = await p.evaluate(() => [shipDecks.liftLit, document.querySelector('#lift-pick button[data-deck="1"]').getAnimations().length, document.querySelector('#lift-pick button.answer')?.dataset.deck]);
  assert.deepEqual(still0, [{ deck: 1, k: 1, still: true }, 0, '1'], 'with Reduce motion, the lift’s row for the deck she’s on didn’t light, held still');
  await p.waitForTimeout(400);
  assert.deepEqual(await p.evaluate(() => shipDecks.liftLit), still0[0], 'with Reduce motion, the lift’s row faded');
  await p.waitForFunction(() => shipDecks.liftLit === null && !document.querySelector('#lift-pick button.answer'), null, { timeout: 2000 }).catch(() => assert.fail('with Reduce motion, the lift’s row stayed lit'));
  // The graphics lost (a driver reset, a laptop waking): the hint goes, where she stands is kept, and if the browser
  // hasn't handed them back after a moment, the view says so and offers a restart; given back, the card goes.
  await p.evaluate(() => { shipDecks.place(0, 9, 13, -Math.PI / 2); const cv = document.getElementById('ship-view'); window.lose = (cv.getContext('webgl2') || cv.getContext('webgl')).getExtension('WEBGL_lose_context'); lose.loseContext(); });
  await p.waitForFunction(() => document.getElementById('look-hint').hidden, null, { timeout: 2000 }).catch(() => assert.fail('the hint to look stayed up with the graphics lost'));
  assert.equal(await p.locator('#lost').isVisible(), false, 'the lost card came at once, before the browser had a moment to hand the graphics back');
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('engage.ship')).x), 9, 'where she stood wasn’t kept when the graphics went');
  await p.waitForFunction(() => !document.getElementById('lost').hidden, null, { timeout: 5000 }).catch(() => assert.fail('nothing said the view had lost its graphics'));
  assert.equal(await p.locator('#lost p').textContent(), 'The view lost its graphics. Where you stand is saved.');
  assert.equal(await p.locator('#lost-reload').textContent(), 'Restart the view');
  await p.evaluate(() => lose.restoreContext());
  await p.waitForFunction(() => document.getElementById('lost').hidden, null, { timeout: 5000 }).catch(() => assert.fail('the lost card stayed after the graphics came back'));
  // And the view carries on: she walks (the loss came just as she turned to things not drawn before, which three.js
  // can't make ready without the graphics, and that once stopped the view for good).
  const back = await p.evaluate(() => shipDecks.state.x);
  await p.keyboard.down('KeyW'); await p.waitForTimeout(600); await p.keyboard.up('KeyW');
  assert.ok(await p.evaluate(() => shipDecks.state.x) > back + 0.3, 'the view stopped for good after its graphics came back');
  await rc.close();
}

// The nebulae and clusters the bridge flies to are painted out the windows as its viewscreen paints them, by its own
// shader (the windows showed a single star where the viewscreen painted the cluster or the cloud). From Earth: the
// Hyades' haze round Aldebaran, the Pleiades, and the Orion Nebula's faint patch on the sword, but not the Ring, too small
// to see. At each as the bridge leaves her (flown there by the bridge itself, holding light years out with it ahead), it
// is ahead of her bow, as wide as it really looks from there; and from inside one (at Electra, in the Pleiades) that one
// isn't painted, as on the viewscreen.
{
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await c.addInitScript(SEED);
  const p = watch(await c.newPage());
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
  const home = await p.evaluate(() => shipDecks.sights);
  assert.deepEqual(home.map(s => s.id).sort(), ['hyades', 'orion', 'pleiades'], `from Earth the windows show ${JSON.stringify(home)}`);
  const at = id => home.find(s => s.id === id);
  // As wide as they look from Earth (the Hyades 5.5 degrees, the Pleiades 1.8), the Orion Nebula's patch faint (it is
  // about two thirds of a degree across, near the few pixels where the viewscreen lets it fade).
  assert.ok(Math.abs(at('hyades').across - 5.5) < 0.05 && Math.abs(at('pleiades').across - 110 / 60) < 0.05, `from Earth the Hyades and the Pleiades look ${at('hyades').across} and ${at('pleiades').across} degrees across`);
  assert.ok(at('orion').alpha > 0 && at('orion').alpha < 0.5 && at('hyades').alpha === 0.12 && at('pleiades').alpha > 0.5, `from Earth the sights are painted ${JSON.stringify(home)}`);
  // Each painted on a square facing her (what is reported is read back from the squares themselves).
  assert.ok(home.every(s => s.facing > 0.999), `from Earth a sight's square doesn't face her: ${JSON.stringify(home)}`);
  // Flown there by the bridge, which leaves her bow toward the star (within the few degrees it frames it off the middle
  // of its view), and as wide as it looks from where the bridge holds, by the bridge's own reckoning (js/sky.js).
  const { buildCatalog } = await import('../js/catalog.js'), { sightsIn, sightFrom } = await import('../js/sky.js');
  const cat = buildCatalog((await readFile(join(root, 'data/stars.bin'))).buffer, JSON.parse(await readFile(join(root, 'data/stars.json'), 'utf8')));
  const across = (save, id) => {
    const s = sightsIn(cat).find(x => x.o.id === id), seen = sightFrom(s, [0, 1, 2].map(k => cat.pos[save.at * 3 + k] + save.offset[k]));
    return 2 * Math.atan(s.half[0] / seen.dist) * 180 / Math.PI;
  };
  const flyTo = async name => {
    await p.goto(base);
    await p.waitForFunction(() => typeof window.engage?.jump === 'function' && engage.cat(), null, { timeout: 30000 });
    const i = await p.evaluate(name => { engage.jump(name); return engage.cat().byName.get(name); }, name);
    await p.waitForFunction(i => JSON.parse(localStorage.getItem('engage.v1')).at === i, i, { timeout: 10000 });
    await p.goto(base + 'ship.html');
    await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
    return [await p.evaluate(() => shipDecks.sights), await p.evaluate(() => JSON.parse(localStorage.getItem('engage.v1')))];
  };
  for (const [name, id] of [['Alcyone', 'pleiades'], ['θ¹ Orionis', 'orion'], ['NGC 6720 central star', 'ring']]) {
    const [seen, save] = await flyTo(name), s = seen.find(x => x.id === id), wide = across(save, id);
    assert.ok(s && s.dir[0] > 0.95 && s.alpha > 0.5 && s.facing > 0.999, `at ${name} ${id} isn't painted ahead of her bow, facing her: ${JSON.stringify(seen)}`);
    assert.ok(wide > 40 && Math.abs(s.across - wide) < 0.05, `at ${name} ${id} looks ${s.across} degrees across out the windows, not ${wide.toFixed(2)}`);
  }
  const [inside] = await flyTo('Electra');
  assert.ok(!inside.some(s => s.id === 'pleiades'), `inside the Pleiades, at Electra, the cluster is painted round her: ${JSON.stringify(inside)}`);
  await c.close();
}

// While the stars outside are charted, the ship is already there to walk: a small line under the room's badge says so,
// the hint to look shows, and the bridge's card says nothing yet of what's out there (at Proxima Centauri, not that the
// Sun is close by). On a phone the line gives way to the lift's decks, which go in its place. If the stars can't be
// charted the same line says so, and that the decks still work.
{
  const names = JSON.parse(await readFile(join(root, 'data/stars.json'), 'utf8')).names;
  for (const phone of [false, true]) {
    const lc = await browser.newContext({ ...(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } }), serviceWorkers: 'block' });
    await lc.addInitScript(i => localStorage.setItem('engage.v1', JSON.stringify({ seenIntro: true, opts: { sound: false }, at: i })), names.indexOf('Proxima Centauri'));
    const p = await lc.newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    let release;
    const held = new Promise(r => { release = r; });
    await p.route('**/data/stars.bin', async r => { await held; await r.continue(); });
    await p.goto(base + 'ship.html');
    await p.waitForFunction(() => window.shipDecks && document.getElementById('here-name').textContent, null, { timeout: 30000 });
    const rect = sel => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }, sel);
    const pill = p.locator('#loading');
    assert.equal(await pill.textContent(), 'Charting the stars outside…');
    assert.equal(await pill.isVisible(), true);
    const [line, badge, view] = [await rect('#loading'), await rect('#where-on'), await rect('#view')];
    assert.ok(line.t >= badge.b && line.t - view.t < 80 && line.b - view.t < 0.2 * (view.b - view.t), `the stars' line isn't under the room's badge at the top of the view: ${JSON.stringify({ line, badge, view })}`);
    if (phone) { const c = await rect('#plans-chip'); assert.ok(line.t >= c.b || line.r <= c.l, `the stars' line lies under the deck plans' button: ${JSON.stringify({ line, c })}`); }
    assert.equal(await p.locator('#look-hint').isVisible(), true, 'no hint to look while the stars are charted');
    assert.doesNotMatch(await p.locator('#here-desc').innerText(), /Out there now/, 'the card says what’s out there before the stars are charted');
    if (phone) {
      await p.evaluate(() => shipDecks.place(0, 16, 9.2, 0)); // in the lift
      await p.waitForFunction(() => getComputedStyle(document.getElementById('loading')).visibility === 'hidden', null, { timeout: 3000 }).catch(() => assert.fail('the stars’ line lies over the lift’s decks'));
      await p.evaluate(() => shipDecks.place(0, 37.4, 13.3, 0));
      assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('loading')).visibility), 'visible', 'the stars’ line didn’t come back out of the lift');
    }
    release();
    await p.waitForFunction(() => shipDecks.ready, null, { timeout: 30000 });
    assert.equal(await pill.isVisible(), false);
    assert.match(await p.locator('#here-desc').innerText(), /Out there now: Proxima b below/);
    if (!phone) {
      await p.unroute('**/data/stars.bin');
      await p.route('**/data/stars.json', r => r.fulfill({ status: 404, body: '' }));
      await p.reload();
      await p.waitForFunction(() => /^Couldn’t chart/.test(document.getElementById('loading').textContent), null, { timeout: 30000 });
      assert.equal(await pill.textContent(), 'Couldn’t chart the stars outside. The decks still work: reload to try again.');
      assert.equal(await pill.isVisible(), true);
      assert.equal(await p.locator('#look-hint').isVisible(), true, 'no hint to look with the stars uncharted');
      assert.doesNotMatch(await p.locator('#here-desc').innerText(), /Out there now/);
    }
    assert.deepEqual(errors, [], `errors while the stars were charted${phone ? ' on a phone' : ''}`);
    await lc.close();
  }
}

// Before the decks' script has run (seconds, on a first visit over a slow link), the page already speaks to what you're
// holding: a phone is told to walk with the pad, not W A S D and the mouse, and a PC the keys; the room's card and the
// plans' sheet and title block, empty until then, aren't shown as empty boxes; and the view's description is the one
// note shown.
{
  for (const phone of [true, false]) {
    const fc = await browser.newContext({ ...(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } }), serviceWorkers: 'block' });
    await fc.addInitScript(SEED);
    const p = watch(await fc.newPage());
    await p.route('**/js/ship.js', () => {}); // held: never answered
    await p.goto(base + 'ship.html', { waitUntil: 'commit' });
    await p.waitForFunction(() => document.readyState === 'interactive'); // parsed, the module still to come
    await p.evaluate(() => document.fonts.ready);
    assert.match(await p.locator('#walk-note').innerText(), phone ? /^Walk with the pad, pushed to its rim to run, and drag anywhere else to look\./ : /^W A S D walk, Shift runs/, `before the script, the ${phone ? 'phone' : 'PC'} is told how to walk with the other's controls`);
    assert.equal(await p.locator('#plans-how').innerText(), phone ? 'Tap a room, or a console in amber, to go there.' : 'Choose a room, or a console in amber, to go there.');
    for (const sel of ['#here', '#plan', '#block']) assert.equal(await p.locator(sel).isVisible(), false, `before the script, ${sel} shows empty`);
    assert.equal(await p.evaluate(() => window.shipDecks), undefined);
    await fc.close();
  }
}

// Without WebGL (a browser that has none, or Chrome after its graphics have crashed a few times) the decks still work as
// a directory of the rooms aboard: the view says why it's empty and what still works, the plans and the room's card are
// there, and a room picked on the plans is where you are, its consoles listed. And if the decks can't start at all (a
// script that won't load), the loading line says so rather than staying up for ever.
{
  const NOGL = () => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return ['webgl', 'webgl2', 'experimental-webgl'].includes(type) ? null : get.call(this, type, ...rest); };
  };
  const gc = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await gc.addInitScript(SEED);
  await gc.addInitScript(NOGL);
  const p = await gc.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/^THREE\.WebGLRenderer: Error creating WebGL context/.test(m.text())) errors.push(m.text()); });
  await p.goto(base + 'ship.html');
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 }).catch(async () => assert.fail(`without WebGL the decks never started: ${await p.locator('#loading').innerText()}`));
  assert.equal(await p.locator('#loading').innerText(), 'This browser can’t draw the decks (they need WebGL). The deck plans still take you to any room, and each room’s consoles are listed beside them.');
  for (const sel of ['#ship-view', '#pad', '#look-hint']) assert.equal(await p.locator(sel).isVisible(), false, `${sel} shows without WebGL`);
  assert.doesNotMatch(await p.locator('#walk-note').innerText(), /W A S D|pad|drag/, 'the note under the view tells you to walk without WebGL');
  assert.deepEqual(await p.locator('#view').evaluate(v => [v.getAttribute('role'), v.getAttribute('aria-label'), v.tabIndex]), [null, 'Your ship. This browser can’t draw the decks.', -1], 'without WebGL the empty view is offered as something to walk with the keys');
  assert.equal(await p.locator('#plan .rm').count(), 9);
  assert.equal(await p.locator('#here-name').innerText(), 'Bridge');
  assert.deepEqual(await p.locator('#here-aboard b').allInnerTexts(), ['Helm', 'Warp scale', 'System view']);
  await p.locator('#plan .rm[data-room="7"] .fl').tap({ force: true });
  await p.waitForFunction(() => document.getElementById('here-name').textContent === 'Observation lounge', null, { timeout: 5000 });
  assert.deepEqual(await p.locator('#here-aboard a').evaluateAll(as => as.map(a => a.getAttribute('href'))), ['tonight.html']);
  assert.deepEqual(errors, [], 'errors without WebGL');
  await p.route('**/js/ship.js', r => r.fulfill({ status: 404, body: '' }));
  await p.reload();
  await p.waitForFunction(() => document.getElementById('loading').textContent === 'The decks couldn’t be built in this browser. Try reloading.', null, { timeout: 10000 })
    .catch(async () => assert.fail(`with the decks' script missing the loading line says "${await p.locator('#loading').innerText()}"`));
  for (const sel of ['#walk-note', '#here', '.plans']) assert.equal(await p.locator(sel).isVisible(), false, `with the decks' script missing, ${sel} still shows`);
  await gc.close();
}

// Files that fail to load (a dropped connection, a blocked request). A module the decks are built from: the loading line
// says they couldn't be built, rather than charting the stars for ever. The module for Engage's day: the decks work, and
// the mess hall's board opens the helm in place of the day's order. The Milky Way's picture: the sky has its stars, its
// sun and the planet below without it. A font: the screens are drawn in the next one along.
{
  const run = async (file, then) => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    await c.addInitScript(SEED);
    const p = await c.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|Failed to fetch dynamically imported module|error loading dynamically imported module/i.test(m.text())) errors.push(m.text()); });
    await p.route(`**/${file}`, r => r.abort('failed'));
    await p.goto(base + 'ship.html');
    await then(p);
    assert.deepEqual(errors, [], `errors with ${file} failing to load`);
    await c.close();
  };
  await run('js/ship-build.js', async p => {
    await p.waitForFunction(() => document.getElementById('loading').textContent === 'The decks couldn’t be built in this browser. Try reloading.', null, { timeout: 15000 })
      .catch(async () => assert.fail(`with js/ship-build.js failing, the loading line says "${await p.locator('#loading').innerText()}"`));
    assert.equal(await p.locator('#loading').isVisible(), true);
  });
  await run('js/duty.js', async p => {
    await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
    await p.waitForTimeout(500);
    assert.equal(await p.evaluate(() => shipDecks.day), null);
    await p.evaluate(() => shipDecks.place(1, 32, 19.9, Math.PI / 2)); // in the mess hall, facing its board
    await p.waitForFunction(() => shipDecks.near === 'orders', null, { timeout: 5000 });
    assert.deepEqual(await p.evaluate(() => ['prompt-line', 'prompt-go'].map(id => document.getElementById(id).textContent).concat(document.getElementById('prompt-go').getAttribute('href'))), ['Starfleet’s order of the day.', 'Take the helm', './']);
    await p.evaluate(() => shipDecks.walk(1, 'KeyS'));
    assert.ok(await p.evaluate(() => shipDecks.state.x > 32.5), 'without the day’s module, she can’t walk');
  });
  await run('img/milkyway.png', async p => {
    await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
    await p.waitForFunction(() => shipDecks.planetShown, null, { timeout: 30000 }).catch(() => assert.fail('without the Milky Way’s picture, the planet below never came'));
    assert.deepEqual(await p.evaluate(() => [shipDecks.milkyWay, shipDecks.skies > 0, shipDecks.suns, document.getElementById('loading').hidden]), [null, true, ['Sol'], true]);
  });
  await run('fonts/chakra-petch-600.woff2', async p => {
    await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 });
    await p.evaluate(() => document.fonts.ready);
    assert.ok(await p.evaluate(() => shipDecks.stationLight('engineering') > 10), 'without its font, a console’s screen is blank');
  });
}

// The decks know when she is under way. With Long-haul flights on (Bridge settings) a flight takes a few real minutes,
// and the bridge keeps a note of it in its save. The decks read the note as they open, as the bridge saves in another
// tab and by their own clock, so with the bridge open or not they show her at warp (streaks past the windows, and where
// she is bound and when she arrives) and, when the time is up, at her new star.
{
  const lc = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await lc.addInitScript(SEED);
  const p = watch(await lc.newPage());
  const bridge = async (pg = p) => { await pg.goto(base); await pg.waitForFunction(() => typeof window.engage?.jump === 'function', null, { timeout: 30000 }); };
  const decks = async (pg = p) => { await pg.goto(base + 'ship.html'); await pg.waitForFunction(() => window.shipDecks?.ready && shipDecks.skies > 0, null, { timeout: 30000 }); };
  const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('engage.v1')));
  const wait = (pg, fn, what, ms = 30000) => pg.waitForFunction(fn, null, { timeout: ms, polling: 100 }).catch(() => assert.fail(what));
  // A page of the site with nothing on it, standing in for the clock: it moves the note's start back, so a flight minutes
  // long is a moment from its end, and an open decks page hears that as it hears the bridge saving.
  const clock = await lc.newPage();
  await clock.goto(base + 'icon.svg');
  const endIn = ms => clock.evaluate(ms => { const s = JSON.parse(localStorage.getItem('engage.v1')); s.flight.t0 = Date.now() - s.flight.ms + ms; localStorage.setItem('engage.v1', JSON.stringify(s)); return s.flight; }, ms);
  await bridge();
  const VEGA = await p.evaluate(() => engage.find('Vega'));
  await p.click('#open-settings');
  await p.check('#opt-long');
  await p.keyboard.press('Escape');
  await p.evaluate(() => { engage.target('Vega'); document.getElementById('engage').click(); });
  assert.equal((await saved()).flight?.to, VEGA, 'the bridge kept no note of the flight');

  // The decks in the same tab, the bridge closed: at warp, bound for Vega, 25 light years from Earth (2 min 55 s). Streaks
  // pass the windows, and the badge over the view says where she is bound and when she arrives, as do the plans' title
  // block, the bridge's card and its Position screen; Earth is no longer below her, and no sun is near.
  await decks();
  await wait(p, () => shipDecks.flight?.amount > 0.9, 'the streaks never came up');
  const f = await p.evaluate(() => shipDecks.flight);
  assert.deepEqual([f.to, f.line, f.badge, f.streaks], ['Vega', 'At warp, bound for Vega, arriving in 3\u00a0min', 'At warp · Vega in 3\u00a0min', true]);
  assert.deepEqual(f.nav, [['At warp, bound for', 'Vega'], ['Arriving in', '3\u00a0min'], ['Bow toward', 'Lyra']], 'the Position screen at warp');
  // "3 min" with a space that doesn't break, so a phone doesn't put the 3 at a line's end and "min" on the next.
  assert.match(await p.locator('#block').innerText(), /Outside\s+At warp, bound for Vega, arriving in 3\u00a0min/i);
  assert.match(await p.locator('#here-desc').innerText(), /Out there now: at warp, bound for Vega, arriving in 3\u00a0min\.$/);
  assert.deepEqual(await p.evaluate(() => [shipDecks.planetShown, shipDecks.suns, shipDecks.outside.at]), [false, [], 0]);
  // With Reduce motion, the words and no streaks.
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await wait(p, () => shipDecks.flight && !shipDecks.flight.streaks, 'with Reduce motion the streaks stayed');
  assert.equal(await p.evaluate(() => shipDecks.flight.badge), 'At warp · Vega in 3\u00a0min');
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  await wait(p, () => shipDecks.flight?.streaks, 'the streaks didn’t come back with Reduce motion off');
  // The helm from the captain's chair, mid-flight: the bridge flies on, and back on the decks she is still at warp.
  await bridge();
  assert.deepEqual(await p.evaluate(() => [!!engage.trip?.note, engage.state.at]), [true, 0], 'the bridge opened mid-flight didn’t fly on');
  await decks();
  assert.equal(await p.evaluate(() => shipDecks.flight?.to), 'Vega');

  // Two seconds from the end, she arrives by the decks' own clock with the bridge closed: Vega's sky, the badge saying
  // for a few seconds that she has dropped out of warp, and a screen reader told so; the streaks gone; the log left to
  // the bridge.
  const logged = (await saved()).log.length;
  const moved = await endIn(2500);
  await wait(p, () => shipDecks.landed === 'Vega', 'the decks never had her arrive');
  assert.deepEqual(await p.evaluate(() => [shipDecks.flight, shipDecks.outside.at, shipDecks.suns[0], shipDecks.badge, document.getElementById('say').textContent]),
    [null, VEGA, 'Vega', 'Bridge1-02Dropped out of warp at Vega', 'Dropped out of warp at Vega.']);
  assert.match(await p.locator('#block').innerText(), /Outside\s+Holding at Vega/i);
  assert.equal((await saved()).log.length, logged, 'the decks wrote in the log');
  await wait(p, () => shipDecks.badge === 'Bridge1-02', 'the badge kept saying she had dropped out of warp', 12000);
  // The bridge, opened, writes the arrival as if it had been open (test/e2e.mjs has more). A decks page open in another
  // tab follows it without making its sky again: it had her there already.
  const d2 = watch(await lc.newPage());
  await decks(d2);
  const skies = await d2.evaluate(() => shipDecks.skies);
  assert.equal(await d2.evaluate(() => shipDecks.landed), 'Vega');
  await bridge();
  const after = await saved();
  assert.deepEqual([after.at, after.flight, after.log.length, after.log[0].id], [VEGA, undefined, logged + 1, moved.t0 + moved.ms]);
  await wait(d2, () => shipDecks.landed === null, 'the other decks page didn’t hear the bridge');
  assert.deepEqual(await d2.evaluate(() => [shipDecks.skies, shipDecks.outside.at, shipDecks.flight]), [skies, VEGA, null], 'the decks made the sky again when the bridge wrote the arrival');

  // With the decks open in another tab: she goes to warp (a screen reader is told), and the log cleared mid-flight ends
  // the flight at Earth, the decks having her there without dropping out of warp anywhere.
  await p.evaluate(() => { engage.closeSheets(); engage.target('Sirius'); document.getElementById('engage').click(); });
  await wait(d2, () => shipDecks.flight?.to === 'Sirius', 'the decks in another tab didn’t see her go to warp');
  assert.match(await d2.evaluate(() => document.getElementById('say').textContent), /^At warp, bound for Sirius, arriving in [34]\u00a0min\.$/);
  await p.click('#open-settings');
  await p.click('#clear-log');
  await p.click('#clear-log');
  await wait(d2, () => !shipDecks.flight && shipDecks.outside.at === 0, 'the decks didn’t follow the log cleared mid-flight');
  assert.doesNotMatch(await d2.evaluate(() => shipDecks.badge + document.getElementById('say').textContent), /dropped out/i);
  await lc.close();
}

// Opened first, straight from a link, the decks keep Engage's offline copy: with no network and the server down, they
// open from it and build the ship. (The other checks keep the service worker out, so the copy isn't filled each time.)
{
  const oc = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await oc.addInitScript(SEED);
  const p = watch(await oc.newPage());
  await p.goto(base + 'ship.html');
  const until = async (ok, ms, what) => { for (const end = Date.now() + ms; !(await ok());) { assert.ok(Date.now() < end, what); await new Promise(r => setTimeout(r, 100)); } };
  await until(() => p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())), 10000, 'the decks never started the offline copy');
  // The worker is active only once its copy is whole.
  await until(() => p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active), 30000, 'the offline copy was never filled');
  down = true;
  await oc.setOffline(true);
  // Offline, every file the decks ask for comes from the copy: nothing fails, and nothing comes from anywhere else.
  const asked = [];
  p.on('requestfailed', r => asked.push({ url: r.url(), failed: r.failure()?.errorText }));
  p.on('response', r => asked.push({ url: r.url(), status: r.status(), copy: r.fromServiceWorker() }));
  await p.goto(base + 'ship.html').catch(() => {});
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 }).catch(() => assert.fail('the decks did not open offline'));
  // All of them: the stars and the planet below on them, the Milky Way, and Engage's fonts on the screens.
  await p.waitForFunction(() => shipDecks.planetShown && shipDecks.milkyWay, null, { timeout: 60000 }).catch(() => assert.fail('offline, the planet below or the Milky Way never came'));
  await p.evaluate(() => document.fonts.ready);
  assert.deepEqual(await p.evaluate(() => [document.fonts.check('600 20px "Chakra Petch"'), document.fonts.check('16px "IBM Plex Sans"')]), [true, true], 'offline, the decks’ fonts didn’t come from the copy');
  // A link with something after a "?" (as a message app adds) opens offline too.
  await p.goto(base + 'ship.html?fbclid=x').catch(() => {});
  await p.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 30000 }).catch(() => assert.fail('the decks with ?fbclid=x did not open offline'));
  // A console's room opens offline, at where she is (the system view, at Sol and Earth), and Back comes back to her there.
  const sys = await p.evaluate(() => shipDecks.stations(0).find(s => s.id === 'system'));
  await p.evaluate(s => shipDecks.place(0, s.x, s.z + 1.2, 0), sys);
  await p.waitForFunction(() => shipDecks.near === 'system', null, { timeout: 5000 });
  await p.locator('#view').focus();
  await Promise.all([p.waitForURL(/system\.html/, { timeout: 10000 }), p.keyboard.press('e')]).catch(() => assert.fail('offline, E at the system view’s console didn’t open it'));
  await p.waitForFunction(() => window.systemView, null, { timeout: 30000 }).catch(() => assert.fail('the system view didn’t open offline'));
  await p.goBack();
  await p.waitForFunction(() => window.shipDecks?.ready && shipDecks.near === 'system', null, { timeout: 30000 }).catch(() => assert.fail('offline, Back from the system view didn’t find her at its console'));
  const bad = asked.filter(a => a.failed || a.status !== 200 || !a.copy);
  assert.deepEqual(bad, [], 'offline, a file the decks asked for didn’t come from the copy');
  assert.ok(asked.length > 30, `offline, only ${asked.length} files were asked for`);
  await oc.setOffline(false);
  down = false;
  await oc.close();
}

assert.deepEqual(problems, [], 'problems on the decks');
await browser.close();
server.close();
console.log('decks: all good');
