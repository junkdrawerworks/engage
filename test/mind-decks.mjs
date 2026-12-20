// The ship's mind on the decks, in Chromium through the real page, with the Anthropic API played by this script
// (nothing is sent anywhere): the computer answers and takes you to a room, a crew member records a log entry at
// their desk, the drafting table draws a ship (one bad plan, corrected), and her decks are walked.
//   node test/mind-decks.mjs   (needs Playwright; npm test runs it too)
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  try { const body = await readFile(join(root, p)); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const FREIGHTER = readFileSync(join(root, 'test', 'fixtures', 'freighter.json'), 'utf8');
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const sent = [];
let designs = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => problems.push(e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  await page.route('https://api.anthropic.com/**', async route => {
    const req = route.request(), body = JSON.parse(req.postData());
    sent.push({ body, headers: req.headers() });
    const sys = body.system || '';
    let text;
    if (sys.includes('ship\'s computer')) text = JSON.stringify({ say: 'The arboretum is on deck 2, aft of the cabins.', go: '2-10' });
    else if (sys.includes('personal log')) text = `Here it is:\n${JSON.stringify({ name: 'Imani Okafor', text: 'Personal log, stardate 81234.5. The core sang a little flat today, and I spent the morning chasing it through the conduits before I found a coupling that had worked loose. Small things, always small things.' })}`;
    else if (designs++ === 0) text = JSON.stringify({ name: 'Bad', decks: [{ name: 'Only', rooms: [], doors: [] }] });
    else text = '```json\n' + FREIGHTER + '\n```';
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ content: [{ type: 'text', text }], stop_reason: 'end_turn' }) });
  });
  await page.addInitScript(() => { if (!localStorage.getItem('engage.v1')) localStorage.setItem('engage.v1', JSON.stringify({ seenIntro: true, opts: { sound: false } })); });
  await page.goto(`${base}ship.html`);
  await page.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 180000 });

  // Every deck has the computer by its lift, the crew's desks have their logs, fabrication its drafting table.
  const links = await page.evaluate(() => [0, 1, 2].map(d => window.shipDecks.links(d).map(l => `${l.id}${l.who ? `:${l.who}` : ''}`)));
  for (const d of [0, 1, 2]) assert.ok(links[d].includes('computer'), `deck ${d + 1} has a computer by the lift`);
  for (const who of ['engineer', 'doctor', 'first', 'science', 'guest']) assert.ok(links[1].includes(`crewlog:${who}`), `the ${who}'s log`);
  assert.ok(links[2].includes('drafting'));

  // Without a key, the computer asks for one; nothing is sent.
  await page.click('#mind-chip');
  assert.ok(await page.isVisible('#key-in'), 'asks for a key');
  await page.fill('#key-in', 'not a key');
  await page.click('#key-form button');
  assert.equal(await page.evaluate(() => localStorage.getItem('engage.ai')), null, 'a bad key is not kept');
  await page.fill('#key-in', 'sk-ant-test-key');
  await page.click('#key-form button');
  assert.ok(await page.isVisible('#ask-in'), 'then the computer is ready');

  // The computer answers, with the key sent as the API wants it, and takes her to the room.
  await page.fill('#ask-in', 'Computer, where is the arboretum?');
  await page.click('#ask-form button');
  await page.waitForSelector('[data-go]');
  const h = sent[0].headers;
  assert.equal(h['x-api-key'], 'sk-ant-test-key');
  assert.equal(h['anthropic-dangerous-direct-browser-access'], 'true');
  assert.match(sent[0].body.system, /2-10 Arboretum/, 'the computer knows the rooms by number');
  assert.equal(sent.length, 1);
  await page.click('[data-go]');
  await page.waitForFunction(() => window.shipDecks.room?.name === 'Arboretum', null, { timeout: 10000 });
  assert.equal(await page.evaluate(() => document.getElementById('mind').open), false, 'the dialog closes for the walk');

  // Walking keys do nothing while the dialog is open.
  await page.click('#mind-chip');
  const before = await page.evaluate(() => window.shipDecks.state);
  await page.keyboard.down('KeyW'); await page.waitForTimeout(400); await page.keyboard.up('KeyW');
  const after = await page.evaluate(() => window.shipDecks.state);
  assert.equal(before.x, after.x); assert.equal(before.z, after.z);
  await page.keyboard.press('Escape');

  // A crew member's log at their desk.
  await page.evaluate(() => window.shipDecks.mind.open('crewlog', { role: 'engineer' }));
  await page.click('#rec');
  await page.waitForSelector('.mind-logs article');
  assert.match(await page.textContent('#mind-title'), /Imani Okafor/);
  assert.match(sent.at(-1).body.system, /chief engineer/);
  const crew = await page.evaluate(() => JSON.parse(localStorage.getItem('engage.crew')));
  assert.equal(crew.names.engineer, 'Imani Okafor');
  assert.equal(crew.logs.engineer.length, 1);
  await page.keyboard.press('Escape');

  // The drafting table: a bad plan goes back once with the checker's words, the corrected one is kept.
  await page.evaluate(() => window.shipDecks.mind.open('drafting'));
  await page.fill('#draft-in', 'A slow, roomy freighter with a garden in her hold');
  await page.click('#draft-form button');
  await page.waitForSelector('.mind-ships li', { timeout: 20000 });
  const asks = sent.filter(s => s.body.system.includes('starship interiors'));
  assert.equal(asks.length, 2, 'one try and one correction');
  assert.match(asks[1].body.messages.at(-1).content, /exactly 3 decks/);
  assert.equal(asks[1].body.model, 'claude-sonnet-5-5');
  const id = await page.evaluate(() => JSON.parse(localStorage.getItem('engage.ships'))[0].id);

  // Walk her.
  await page.goto(`${base}ship.html?ship=${id}`);
  await page.waitForFunction(() => window.shipDecks?.ready, null, { timeout: 180000 });
  assert.equal(await page.evaluate(() => window.shipDecks.designed), id);
  assert.match(await page.textContent('#ship-eyebrow'), /Meridian Drift/);
  assert.ok(await page.isVisible('#designed-back'));
  assert.equal(await page.evaluate(() => window.shipDecks.room?.name), 'Flight deck', 'she starts on her bridge');
  assert.match(await page.textContent('#deck-tabs'), /Works/);
  await page.evaluate(() => window.shipDecks.ride(2));
  await page.waitForTimeout(2500);
  assert.equal(await page.evaluate(() => window.shipDecks.state.d), 2);
  await page.screenshot({ path: join(root, 'test', 'last-designed.png') }).catch(() => {});
  // Her own place is kept apart from the Lodestar's.
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const kept = await page.evaluate(k => [localStorage.getItem(`engage.ship.${k}`), localStorage.getItem('engage.ship')], id);
  assert.ok(kept[0], 'where you stand on her is kept under her own key');
  assert.equal(JSON.parse(kept[1] || '{}').d ?? 1, 1, 'and the Lodestar\'s is left as it was');

  assert.deepEqual(problems, []);
  console.log('ship\'s mind on the decks: ok');
} finally {
  await browser.close();
  server.close();
}
