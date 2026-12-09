// The captain's log as one voyage: its days, its pages, its rows by star and its search.
//   node --test test/voyage.test.mjs
process.env.TZ = 'UTC'; // the day headings follow the calendar where the captain is: here, Greenwich
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VOYAGES, HAUL, arrivedAt, autopilotNext, flown, haulSeconds, landedNote, landsAt, leftSaid, legLine, nextStop, routeLength, sameFlight, setOut, tidyFlight, tidyVoyage, voyageById } from '../js/voyages.js';
import { DESTINATIONS } from '../js/destinations.js';
import { LONG_LOG, PAGE, byDay, byStar, clockTime, dayHeading, entryTime, matches, newest, timeline } from '../js/logbook.js';

const at = iso => Date.parse(iso);
const entry = (iso, star = 1, title = 'Vega', more = {}) => ({ id: at(iso), star, title, stardate: '2026.880', intro: `At ${title}.`, sections: [], ly: 1, ...more });

test('an arrival is dated by the moment it was written, or else by its stardate', () => {
  assert.equal(entryTime(entry('2026-11-18T14:32:00Z')), at('2026-11-18T14:32:00Z'));
  // Stardate 2026.880 is 88% of the way through 2026: 18 November, about 5 am.
  const t = entryTime({ stardate: '2026.880' });
  assert.equal(new Date(t).toISOString().slice(0, 10), '2026-11-18');
  assert.equal(entryTime({ stardate: 'nonsense' }), null);
  assert.equal(entryTime({ id: 3, stardate: '2026.880' }), t, 'an id that is no moment');
});

test('a day is headed with its weekday and date, and how many arrivals it had', () => {
  const now = at('2026-11-19T09:00:00Z');
  assert.equal(dayHeading(at('2026-11-18T14:32:00Z'), 6, now), 'Wednesday 18 November · 6 arrivals');
  assert.equal(dayHeading(at('2026-11-18T14:32:00Z'), 1, now), 'Wednesday 18 November · 1 arrival');
  assert.equal(dayHeading(at('2026-11-18T14:32:00Z'), 0, now), 'Wednesday 18 November', 'a day of supplemental lines only');
  assert.equal(dayHeading(at('2025-12-31T23:00:00Z'), 2, now), 'Wednesday 31 December 2025 · 2 arrivals', 'another year says which');
  assert.equal(clockTime(at('2026-11-18T14:32:00Z')), '2:32 pm');
  assert.equal(clockTime(at('2026-11-18T00:05:00Z')), '12:05 am');
});

test('the log comes in days, newest first, and the newest 50 arrivals at a time', () => {
  const log = [];
  // 120 arrivals, three an hour from the morning of 16 November: newest first, as the bridge keeps them.
  for (let n = 0; n < 120; n++) log.unshift(entry(new Date(at('2026-11-16T08:00:00Z') + n * 20 * 60000).toISOString(), n + 1, `Star ${n + 1}`));
  const all = timeline(log);
  assert.equal(all.length, 120);
  assert.deepEqual(all.slice(0, 3).map(x => x.k), [0, 1, 2], 'each arrival knows its place in the log');
  const days = byDay(all);
  assert.deepEqual(days.map(d => [d.key, d.arrivals]), [['2026-11-17', 72], ['2026-11-16', 48]]);
  assert.equal(days.reduce((n, d) => n + d.arrivals, 0), 120);
  assert.equal(PAGE, 50);
  const first = newest(all, PAGE);
  assert.equal(first.filter(x => x.entry).length, 50);
  assert.deepEqual([first[0].k, first[49].k], [0, 49]);
  assert.equal(newest(all, 500).length, 120, 'asking for more than there are gives them all');
});

test('a supplemental line goes in among the arrivals by its time, and arrivals with no time keep their order at the end', () => {
  const log = [entry('2026-11-18T15:00:00Z', 2, 'Altair'), entry('2026-11-18T09:00:00Z', 1, 'Vega'), { star: 3, title: 'Old', sections: [] }, { star: 4, title: 'Older', sections: [] }];
  const supps = [{ t: at('2026-11-18T12:00:00Z'), room: 'maru', text: 'Supplemental: sat the Kobayashi Maru.' }, { t: at('2026-11-17T12:00:00Z'), room: 'xeno', text: 'Supplemental: kept a creature.' }];
  const all = timeline(log, supps);
  assert.deepEqual(all.map(x => x.entry?.title ?? x.supp.room), ['Altair', 'maru', 'Vega', 'xeno', 'Old', 'Older']);
  const days = byDay(all);
  assert.deepEqual(days.map(d => [d.key, d.arrivals, d.supps]), [['2026-11-18', 2, 1], ['2026-11-17', 0, 1], ['undated', 2, 0]]);
  // A page of one arrival takes the lines between it and the next arrival, which waits for Show earlier.
  assert.deepEqual(newest(all, 1).map(x => x.entry?.title ?? x.supp.room), ['Altair', 'maru']);
});

test('by star: one row for each star, the most recently visited first, with its visits and its first and last', () => {
  const log = [entry('2026-11-18T15:00:00Z', 2, 'Altair'), entry('2026-11-18T09:00:00Z', 1, 'Vega'), entry('2026-11-10T09:00:00Z', 2, 'Altair'), entry('2026-11-01T09:00:00Z', 2, 'Altair')];
  const rows = byStar(log);
  assert.deepEqual(rows.map(r => [r.title, r.n]), [['Altair', 3], ['Vega', 1]]);
  assert.equal(rows[0].last, log[0]);
  assert.equal(rows[0].first, log[3]);
  assert.equal(rows[1].first, rows[1].last);
});

test('a search finds a star’s name, the line under it or anything its entry says, whatever the capitals and accents', () => {
  const e = { title: 'Proxima Centauri', intro: 'We’ve dropped out of warp at Proxima Centauri.', sections: [['Planets', 'Proxima b orbits in the habitable zone.'], ['', 'Alnitak is brighter.']] };
  assert.ok(matches({ entry: e }, 'proxima'));
  assert.ok(matches(e, 'HABITABLE'));
  assert.ok(matches(e, 'álnitak'));
  assert.ok(!matches(e, 'Vega'));
  assert.ok(matches(e, '  '), 'nothing typed finds everything');
  assert.ok(matches({ supp: { text: 'Supplemental: sat the Kobayashi Maru.' } }, 'kobayashi'));
  assert.equal(LONG_LOG, 30);
});

test('each room adds a line to the log when something in it finishes, read from its own record', async () => {
  const { supplementals } = await import('../js/voyage.js');
  const now = at('2026-11-19T12:00:00Z');
  const lines = supplementals({
    maru: {
      runs: [
        { title: 'The lifeboat', line: 'Kobayashi Maru: The lifeboat, 150 home, C B B B', grades: [], at: '2026-11-18T10:00:00.000Z' },
        { title: 'Died trying', grades: [{ name: 'Compassion', letter: 'A' }, { name: 'Judgment', letter: 'C' }], at: '2026-11-17T10:00:00.000Z' }, // from before runs kept their line
        { title: '<b>no</b>', at: '2026-11-17T11:00:00.000Z' },
      ],
      officer: { taken: 2, passed: '2026-11-18T11:00:00.000Z' },
      rescue: { taken: 2, runs: [{ at: '2026-11-18T11:30:00.000Z', rescued: 480, of: 600, most: 480 }, { at: '2026-11-17T09:00:00.000Z', rescued: 390, of: 600, most: 450 }, { at: '2026-11-17T09:30:00.000Z', rescued: 'x' }] },
    },
    contact: { runs: [
      { title: 'First contact', people: 'Qaethuk', decoded: 9, of: 11, outcome: 'contact', at: '2026-11-18T12:00:00.000Z' },
      { title: 'Second contact', people: 'Qaethuk', decoded: 10, of: 12, outcome: 'friends', second: true, at: '2026-11-18T13:00:00.000Z' },
    ] },
    xeno: { jars: [{ id: 'M', seed: 42, at: '2026-11-18T14:00:00.000Z' }, { world: 'Proxima b', seed: 7, at: '2026-11-18T15:00:00.000Z' }, { id: 'H', seed: 3 }, { id: 'nonsense', seed: 1, at: '2026-11-18T15:00:00.000Z' }] },
    survey: { best: 7, streak: 2, seen: 30, bestAt: at('2026-11-18T16:00:00Z') },
    missions: { hails: { v1: at('2026-11-18T17:00:00Z'), nobody: at('2026-11-18T17:00:00Z'), v2: now + 3600000 } },
  }, now);
  assert.deepEqual(lines.map(l => [l.room, l.text, l.href]), [
    ['missions', 'Supplemental: hailed Voyager 1 from Earth.', 'missions.html#v1'],
    ['survey', 'Supplemental: a best streak of 7 in Cover your tracks.', 'survey.html#drill'],
    ['xeno', 'Supplemental: kept a creature grown for Proxima b in a jar.', 'xeno.html#world=Proxima%20b-7'],
    ['xeno', 'Supplemental: kept a creature from a Class M world in a jar.', 'xeno.html#M-42'],
    ['contact', 'Supplemental: the Qaethuk hailed again. Second contact, 10 of 12 phrases decoded.', 'contact.html'],
    ['contact', 'Supplemental: answered a hail from the Qaethuk. First contact, 9 of 11 phrases decoded.', 'contact.html'],
    ['maru', 'Supplemental: sat the Academy’s rescue test. 480 home, of the 480 it allowed: the most there was.', 'maru.html'],
    ['maru', 'Supplemental: passed the Bridge Officer’s Test.', 'maru.html'],
    ['maru', 'Supplemental: sat the Kobayashi Maru. The lifeboat, 150 home, C B B B.', 'maru.html'],
    ['maru', 'Supplemental: sat the Kobayashi Maru. Died trying, A C.', 'maru.html'],
    ['maru', 'Supplemental: sat the Academy’s rescue test. 390 home, of the 450 it allowed.', 'maru.html'],
  ]);
  assert.equal(lines[0].t, at('2026-11-18T17:00:00Z'));
  // Nothing on record, or records that aren't records: no lines.
  assert.deepEqual(supplementals({}), []);
  assert.deepEqual(supplementals({ maru: [], contact: 'x', xeno: { jars: 'x' }, survey: null, missions: { hails: [] } }), []);
});

test('rescues and trips home go in the log, and on the service record', async () => {
  const { supplementals, serviceRecord } = await import('../js/voyage.js');
  const now = at('2026-11-20T12:00:00Z');
  const distress = { answered: 3, rescued: 1, calls: [
    { day: '2026-11-18', star: 'Procyon', found: true, air: 42, open: 3, wrong: 1, at: '2026-11-18T10:00:00.000Z' },
    { day: null, star: 'Altair', found: false, air: 0, open: 5, wrong: 2, at: '2026-11-19T10:00:00.000Z' },
    { day: '2026-11-20', star: 'Vega', found: false, air: 0, open: 2, wrong: 0, at: '2026-11-20T10:00:00.000Z', left: true },
  ] };
  const longway = { trip: null, best: 58.25, homes: 2, arrivals: [{ at: '2026-11-19T11:00:00.000Z', years: 61, nebula: 2, world: 1 }, { at: '2026-11-19T12:00:00.000Z', years: 58.25, nebula: 3, world: 2 }] };
  assert.deepEqual(supplementals({ distress, longway }, now).map(l => [l.room, l.text, l.href]), [
    ['distress', 'Supplemental: answered a distress call and left it partway. They were at Vega.', 'distress.html'],
    ['longway', 'Supplemental: home from the Delta Quadrant in 58 years 3 months.', 'longway.html'],
    ['longway', 'Supplemental: home from the Delta Quadrant in 61 years.', 'longway.html'],
    ['distress', 'Supplemental: answered a distress call. Their air ran out; they were at Altair.', 'distress.html'],
    ['distress', 'Supplemental: answered a distress call. Found at Procyon with 42% of their air left.', 'distress.html'],
  ]);
  const rows = serviceRecord({ distress, longway });
  assert.deepEqual(rows.filter(r => ['distress', 'longway'].includes(r.room)).map(r => [r.name, r.line]), [['Distress calls', 'Rescued 1 of 3 calls'], ['The long way home', 'Home twice · best 58 years 3 months']]);
  assert.equal(serviceRecord({ longway: { trip: { seed: 4 } } }).find(r => r.room === 'longway').none, 'A trip home under way');
  assert.equal(serviceRecord({ longway: { homes: 1, best: 75 } }).find(r => r.room === 'longway').line, 'Home once · best 75 years');
});

test('a hail to a star goes in the log the day it is sent and the day it lands, and on the service record', async () => {
  const { supplementals, serviceRecord } = await import('../js/voyage.js');
  const { hailProgress } = await import('../js/radio.js');
  const now = at('2031-06-01T12:00:00Z');
  // Proxima, 4.24 light years: sent in November 2026, it landed in February 2031. Vega, 25 light years, is on its way.
  // A hail kept before the room kept the distance is timed by the catalogue's, handed in.
  const radio = { hails: [
    { star: 'Proxima Centauri', title: 'Proxima Centauri', sent: at('2026-11-19T12:00:00Z'), ly: 4.24 },
    { star: 'Vega', sent: at('2026-11-20T12:00:00Z') },
    { star: 'Nowhere', sent: now + 86400000 * 30 },
  ] };
  const lines = supplementals({ radio }, now, { lyOf: name => (name === 'Vega' ? 25.04 : undefined) });
  const lands = hailProgress(at('2026-11-19T12:00:00Z'), 4.24, now).arrives;
  assert.deepEqual(lines.map(l => [l.t, l.kind, l.text, l.href]), [
    [lands, 'landed', 'Supplemental: your hail reached Proxima Centauri, 4 years 3 months after it left Earth.', 'radio.html#hail=Proxima%20Centauri'],
    [at('2026-11-20T12:00:00Z'), 'starhail', 'Supplemental: hailed Vega on subspace radio. It gets there in 2051.', 'radio.html#hail=Vega'],
    [at('2026-11-19T12:00:00Z'), 'starhail', 'Supplemental: hailed Proxima Centauri on subspace radio. It gets there in 2031.', 'radio.html#hail=Proxima%20Centauri'],
  ]);
  // Before it lands, only the line for sending it.
  assert.equal(supplementals({ radio }, at('2027-01-01T00:00:00Z')).filter(l => l.kind === 'landed').length, 0);
  // The service record: how many have gone out and how many have landed, leading to the room.
  const row = serviceRecord({ radio }, now, { lyOf: () => 25.04 }).find(r => r.room === 'radio');
  assert.deepEqual([row.name, row.line, row.href], ['Hails to stars', '2 sent · 1 landed', 'radio.html#hail']);
  assert.equal(serviceRecord({ radio }, at('2027-01-01T00:00:00Z')).find(r => r.room === 'radio').line, '2 sent · none landed yet');
  assert.deepEqual(serviceRecord({}).find(r => r.room === 'radio').line, '');
});

test('the log in one sentence: how long since it began, and what every room has done', async () => {
  const { story, sinceSaid, words } = await import('../js/voyage.js');
  const now = at('2027-01-20T12:00:00Z');
  const log = [entry('2026-11-18T15:00:00Z', 2, 'Altair'), entry('2026-11-17T09:00:00Z', 1, 'Vega'), entry('2026-11-16T09:00:00Z', 1, 'Vega'), entry('2025-11-16T09:00:00Z', 0, 'Earth orbit')];
  const rec = {
    maru: { runs: [{ title: 'The lifeboat', outcome: 'escaped' }, { title: 'Changed the rules', outcome: 'rewritten' }], taken: 3 },
    contact: { runs: [{ title: 'First contact', people: 'Qaethuk' }, { title: 'Second contact', people: 'Qaethuk', second: true }], met: 1 },
    xeno: { jars: [{ id: 'M', seed: 1 }] },
    missions: { hails: { v1: at('2026-12-01T12:00:00Z'), v2: at('2026-12-02T12:00:00Z'), nobody: at('2026-12-02T12:00:00Z') } },
  };
  // The first entry is home's, fourteen months before: home isn't a star visited, but it starts the voyage.
  assert.equal(story(rec, { log, now }), 'Fourteen months out: two stars, one new species, two failed exams, one exam rewritten, one creature in a jar, two ships hailed.');
  // A people answered again is no new species.
  const again = { contact: { runs: [{ title: 'First contact', outcome: 'contact', people: 'Mipen' }, { title: 'First contact', outcome: 'contact', people: 'Mipen' }], met: 1, contacts: 1 } };
  assert.equal(story(again, { log: [], supps: [{ t: now - 3 * 86400000 }], now }), 'Three days out: one new species.');
  assert.equal((await import('../js/voyage.js')).serviceRecord(again)[1].line, 'One people met · one contact made');
  assert.equal(story({ maru: { runs: [{ title: 'The lifeboat', outcome: 'escaped' }], taken: 1 } }, { log: [], supps: [{ t: now - 3 * 86400000 }], now }), 'Three days out: one failed exam.');
  assert.equal(story({}, { log: [], now }), null, 'nothing done, nothing said');
  assert.equal(story({}, { log: [entry('2027-01-20T11:00:00Z', 0, 'Earth orbit')], now }), null, 'a trip home is no star visited');
  assert.deepEqual([0.5, 1, 13, 14, 60, 61, 700, 731].map(d => sinceSaid(d * 86400000)),
    ['First day out', 'One day out', 'Thirteen days out', 'Two weeks out', 'Eight weeks out', 'Two months out', '22 months out', 'Two years out']);
  assert.equal(words(21), '21');
});

test('the service record: a row for each room’s record, saying what is on it or that nothing is yet', async () => {
  const { serviceRecord } = await import('../js/voyage.js');
  const { ENDINGS } = await import('../js/maru-sim.js');
  assert.equal(ENDINGS.length, 9, 'the service record counts the Kobayashi Maru’s endings out of nine');
  const empty = serviceRecord({});
  assert.deepEqual(empty.map(r => [r.name, r.line, r.none, r.href]), [
    ['Kobayashi Maru', '', 'Not sat yet', 'maru.html'],
    ['First contact', '', 'No one met yet', 'contact.html'],
    ['Cover your tracks', '', 'Not played yet', 'survey.html#drill'],
    ['Xenobiology lab', '', 'No creatures kept yet', 'xeno.html'],
    ['Long missions', '', 'No ships hailed yet', 'missions.html'],
    ['Hails to stars', '', 'No stars hailed yet', 'radio.html#hail'],
    ['Distress calls', '', 'No calls answered yet', 'distress.html'],
    ['The long way home', '', 'Not home yet', 'longway.html'],
    ['Main engineering', '', 'No shifts stood yet', 'engineering.html'],
    ['The Prime Directive', '', 'No hearings yet', 'directive.html'],
    ['The shipyard', '', 'No ships designed yet', 'shipyard.html'],
  ]);
  const now = at('2026-11-19T12:00:00Z');
  const rows = serviceRecord({
    maru: { runs: [{ title: 'The lifeboat' }, { title: 'Died trying' }], seen: ['The lifeboat', 'Held the line'], taken: 5, best: { Compassion: 'A', Judgment: 'B', Nerve: 'C', Restraint: 'x' }, officer: { taken: 1, passed: '2026-11-18T10:00:00.000Z' } },
    contact: { runs: [{ title: 'First contact', outcome: 'contact', people: 'Qaethuk' }, { title: 'Ships passing', outcome: 'alone', people: 'Mipen' }], met: 2, contacts: 1 },
    survey: { best: 7, streak: 0, seen: 12 },
    xeno: { jars: [{ id: 'M', seed: 1 }, { id: 'H', seed: 2 }] },
    missions: { hails: { v1: now - 1000, v2: now + 3600000 } },
  }, now);
  assert.deepEqual(rows.map(r => r.line), [
    '3 of 9 endings · best A B – C · Officer’s Test passed',
    'Two peoples met · one contact made',
    'Best streak 7',
    'Two creatures in jars',
    'One ship hailed',
    '', '', '', '', '', '',
  ]);
  // The shipyard: ships kept, and requisitions filled.
  const yard = { designs: [{ id: 'a', name: 'Meridian', hull: 'explorer', e: 40, s: 30, at: '2026-11-20T10:00:00.000Z', req: '2026-11-20' }, { id: 'b', name: 'Kestrel', hull: 'scout', e: 40, s: 30, at: '2026-11-20T11:00:00.000Z' }], filled: { '2026-11-20': 'a' } };
  assert.equal(serviceRecord({ shipyard: yard }).at(-1).line, 'Two ships kept · one requisition filled');
  assert.equal(serviceRecord({ shipyard: { designs: yard.designs.slice(1) } }).at(-1).line, 'One ship kept · no requisitions filled yet');
  const { supplementals } = await import('../js/voyage.js');
  assert.deepEqual(supplementals({ shipyard: yard }, at('2026-11-21T00:00:00Z')).map(l => [l.room, l.text]), [
    ['shipyard', 'Supplemental: laid down the USS Kestrel at the shipyard.'],
    ['shipyard', 'Supplemental: laid down the USS Meridian at the shipyard, and filled Starfleet’s requisition with her.'],
  ]);
  // Main engineering and the Prime Directive: the shifts stood and the hearings sat.
  const more = serviceRecord({ engineering: { shifts: 3, best: 0.8234 }, directive: { heard: [{ case: 'a', path: [], t: 1 }, { case: 'a', path: [], t: 2 }] } });
  assert.deepEqual(more.filter(r => ['engineering', 'directive'].includes(r.room)).map(r => r.line), ['Three shifts stood · best 82% held', 'Two hearings before the board of inquiry']);
  // The rescue test's best goes on the Kobayashi Maru's row, and is there before the Maru itself is sat.
  assert.equal(serviceRecord({ maru: { taken: 1, runs: [{ title: 'The lifeboat' }], best: {}, rescue: { taken: 3, best: 0.9134 } } })[0].line, '1 of 9 endings · best – – – – · rescue test best 91%');
  assert.equal(serviceRecord({ maru: { rescue: { taken: 1, best: 1 } } })[0].line, 'Not sat yet · rescue test best 100%');
  // Played but never right: a streak of nought is still a record.
  assert.equal(serviceRecord({ survey: { best: 0, seen: 3 } })[2].line, 'Best streak 0');
});

test('the five-year mission: each trip’s ship time counts, and the arrival that reaches five years closes it', async () => {
  const { clockNow, clockSaid, entryYears, missions, missionTally, missionSaid, shipTimeSaid, story } = await import('../js/voyage.js');
  const { tripYears } = await import('../js/physics.js');
  // Warp 1 is light: a trip of 1.5 light years at warp 1 takes a year and a half of the mission.
  assert.equal(entryYears({ ly: 1.5, warp: 1 }), 1.5);
  assert.equal(entryYears({ ly: 498, warp: 6 }), tripYears(498, 6));
  // An entry from before the warp factor was kept: its trip line says it.
  assert.equal(entryYears({ ly: 10, sections: [['The trip', '10.0 ly from Sol in 2 days at warp 9.5. Light needs 10 years to cover that.']] }), tripYears(10, 9.5));
  assert.equal(entryYears({ ly: 0, warp: 9 }), 0, 'the first entry, from nowhere');
  assert.equal(entryYears({ ly: 3 }), 0, 'no warp factor to time it by');
  assert.deepEqual([0, 0.0001, 1.3123, 4.9999].map(clockSaid), ['Year 1, day 1 of 5', 'Year 1, day 1 of 5', 'Year 2, day 115 of 5', 'Year 5, day 365 of 5']);
  assert.equal(clockSaid(5), 'Five years: mission complete');
  // Newest first, as the bridge keeps the log: 2 + 2 years, then a trip that takes it past five, then a fresh start.
  const trip = (iso, years, star = 1) => entry(iso, star, `Star ${star}`, { ly: years, warp: 1 });
  const log = [trip('2026-11-19T12:00:00Z', 0.5, 5), trip('2026-11-18T12:00:00Z', 1.5, 4), trip('2026-11-17T12:00:00Z', 2, 3), trip('2026-11-16T12:00:00Z', 2, 2), trip('2026-11-15T12:00:00Z', 0, 0)];
  const all = missions(log);
  assert.deepEqual(all.map(m => [m.n, m.entries.length, m.closed, +m.years.toFixed(3)]), [[1, 4, true, 5.5], [2, 1, false, 0.5]]);
  assert.equal(all[0].last, log[1]);
  assert.deepEqual(clockNow(log), { n: 2, years: 0.5, done: 1, said: 'Year 1, day 183 of 5' });
  assert.equal(clockNow(log, 1).said, 'Year 2, day 183 of 5', 'ship time in flight counts as it goes');
  // Just closed: the next mission starts at the first day, with the next trip.
  assert.deepEqual(clockNow(log.slice(1)), { n: 2, years: 0, done: 1, said: 'Year 1, day 1 of 5' });
  assert.deepEqual(clockNow([]), { n: 1, years: 0, done: 0, said: 'Year 1, day 1 of 5' });
  // One trip of more than five years closes the mission it is in by itself.
  assert.deepEqual(missions([trip('2026-11-16T12:00:00Z', 2600, 9)]).map(m => [m.closed, m.years]), [[true, 2600]]);
  // A closed mission's summary counts its own stars and what the other rooms logged while it lasted.
  const supps = [
    { t: at('2026-11-17T13:00:00Z'), kind: 'sat' }, { t: at('2026-11-18T13:00:00Z'), kind: 'met' }, // in mission 2: after the arrival that closed 1
    { t: at('2026-11-16T13:00:00Z'), kind: 'jar' }, { t: at('2026-11-10T13:00:00Z'), kind: 'met' }, // in mission 1, which started with the log
  ];
  const fixed = [trip('2026-11-19T12:00:00Z', 0.5, 5), trip('2026-11-17T12:00:00Z', 5, 3), trip('2026-11-16T12:00:00Z', 1, 2)];
  const two = missions(fixed);
  assert.deepEqual(missionTally(two[0], two, supps), { stars: 2, ly: 6, met: 1, failed: 0, rewritten: 0, jars: 1, hails: 0 });
  assert.deepEqual(missionTally(two[1], two, supps), { stars: 1, ly: 0.5, met: 1, failed: 1, rewritten: 0, jars: 0, hails: 0 });
  assert.equal(missionSaid(missionTally(two[0], two, supps)), 'Two stars, one new species, one creature in a jar');
  assert.equal(shipTimeSaid(5.25), '5 years, 3 months');
  assert.equal(shipTimeSaid(0.01), 'under a month');
  // With the clock on, the log's sentence is the mission's.
  assert.equal(story({}, { log: fixed, supps, clock: true }), 'Year 1, day 183: one star, one new species, one failed exam.');
  assert.equal(story({}, { log: fixed.slice(1), supps: [], clock: true }), 'Year 1, day 1: mission two begins with the next trip.');
  assert.equal(story({}, { log: [], clock: true }), 'Year 1, day 1: the mission begins with the first trip.');
});

test('your ship: a name and a registry, tidied, and the USS in front unless she has a prefix of her own', async () => {
  const { cleanName, cleanRegistry, shipOf, fullName, shortName, withRegistry } = await import('../js/myship.js');
  assert.equal(cleanName('  Calypso  '), 'Calypso');
  assert.equal(cleanName('<b>Calypso</b>'), 'bCalypsob', 'no markup gets through');
  assert.equal(cleanName('Jean-Luc’s   Pride'), 'Jean-Luc’s Pride');
  assert.equal(cleanName('x'.repeat(40)).length, 30);
  assert.equal(cleanRegistry(' ncc-1701-d '), 'NCC-1701-D');
  assert.equal(cleanRegistry('NCC 74656!'), 'NCC74656');
  assert.equal(shipOf({}), null);
  assert.equal(shipOf({ ship: { name: '   ' } }), null, 'a blank name is no name');
  assert.deepEqual(shipOf({ ship: { name: 'Calypso', registry: 'ncc-74210', extra: 1 } }), { name: 'Calypso', registry: 'NCC-74210' });
  assert.deepEqual(shipOf({ ship: { name: 'Calypso', registry: 5 } }), { name: 'Calypso', registry: '' });
  const calypso = { name: 'Calypso', registry: 'NCC-74210' };
  assert.deepEqual([fullName(calypso), shortName(calypso), withRegistry(calypso)], ['USS Calypso', 'Calypso', 'USS Calypso, NCC-74210']);
  // A prefix typed in small letters, or as a phone's keyboard capitalises it, is still her prefix.
  assert.equal(cleanName('uss enterprise'), 'USS enterprise');
  assert.equal(fullName({ name: cleanName('Uss Enterprise') }), 'USS Enterprise');
  assert.equal(fullName({ name: cleanName('Iks Rotarran') }), 'IKS Rotarran');
  assert.equal(cleanName('Ussuri'), 'Ussuri', 'a name that only starts like a prefix is left alone');
  assert.equal(fullName({ name: cleanName('Ussuri') }), 'USS Ussuri');
  const botany = { name: 'SS Botany Bay', registry: '' };
  assert.deepEqual([fullName(botany), shortName(botany), withRegistry(botany)], ['SS Botany Bay', 'Botany Bay', 'SS Botany Bay']);
});

test('ship’s records: everything Engage keeps in one file, read back, and added to what is here or put in its place', async () => {
  const { FORMAT, VERSION, pack, unpack, fileName, contents, plan, rawOf, carried, jarsLeft } = await import('../js/records.js');
  // The file's promise: these names, this shape.
  assert.equal(FORMAT, 'Engage ship’s records');
  assert.equal(VERSION, 1);
  const raw = {
    'engage.v1': JSON.stringify({ at: 2, log: [entry('2026-11-18T15:00:00Z', 2, 'Altair'), entry('2026-11-17T15:00:00Z', 1, 'Vega')], ly: 30, opts: { sound: false }, seenIntro: true }),
    'engage.maru.v1': JSON.stringify({ runs: [{ id: 'a', title: 'The lifeboat', at: '2026-11-17T10:00:00.000Z', grades: [] }], taken: 9, seen: ['The lifeboat'], best: { Compassion: 'C' } }),
    'engage.xeno.v1': JSON.stringify({ jars: [{ id: 'M', seed: 1 }, { world: 'Proxima b', seed: 2 }] }),
    'engage.oneswitch': 'on',
    'engage.asked-to-keep': '1',
    'another-tool': 'not ours',
  };
  const file = pack(Object.entries(raw), new Date('2026-11-19T12:00:00Z'));
  assert.deepEqual(Object.keys(file), ['format', 'version', 'saved', 'keys']);
  assert.equal(file.saved, '2026-11-19T12:00:00.000Z');
  assert.deepEqual(Object.keys(file.keys), ['engage.v1', 'engage.maru.v1', 'engage.xeno.v1', 'engage.oneswitch'], 'another tool’s key, or this browser’s own, went into the file');
  assert.equal(file.keys['engage.oneswitch'], 'on');
  assert.equal(rawOf(file.keys['engage.oneswitch']), 'on', 'a key that keeps text gets text back');
  assert.equal(rawOf(file.keys['engage.v1']), raw['engage.v1']);
  assert.ok(carried('engage.contact.v1') && !carried('engage.asked-to-keep') && !carried('engagement'));
  assert.equal(fileName(new Date('2026-11-19T12:00:00Z')), 'engage-records-2026-11-19.json');
  assert.equal(contents(file), '2 log entries, 2 creatures in jars, 9 simulations');
  // Read back, through text as it would be from a file.
  const back = unpack(JSON.stringify(file));
  assert.deepEqual(back.file.keys, file.keys);
  assert.match(unpack('not json').why, /isn’t a copy of Engage’s records/);
  assert.match(unpack(JSON.stringify({ format: 'something else', version: 1, keys: {} })).why, /isn’t a copy/);
  assert.match(unpack(JSON.stringify({ ...file, version: 2 })).why, /newer Engage/);
  assert.deepEqual(Object.keys(unpack(JSON.stringify({ ...file, keys: { ...file.keys, 'other.thing': 1 } })).file.keys), Object.keys(file.keys), 'a key that isn’t Engage’s came back');
  // Replace: the copy as it is, and Engage's keys it doesn't have let go.
  const now = { 'engage.v1': { at: 0, log: [entry('2026-11-19T09:00:00Z', 3, 'Sirius')], ly: 8, opts: { sound: true }, seenIntro: true, ship: { name: 'Calypso', registry: '' } }, 'engage.survey.v1': { best: 3, seen: 5 }, 'engage.xeno.v1': { jars: [{ id: 'M', seed: 1 }] } };
  const replace = plan(back.file, now, 'replace');
  assert.deepEqual(replace.remove, ['engage.survey.v1']);
  assert.deepEqual(replace.write, back.file.keys);
  // Add: the logs put together, newest first, without doubles; here's settings and ship stay; counts go up by what was added.
  const add = plan(back.file, now, 'add').write;
  assert.deepEqual(add['engage.v1'].log.map(e => e.title), ['Sirius', 'Altair', 'Vega']);
  assert.equal(add['engage.v1'].ly, 8 + 2);
  assert.deepEqual([add['engage.v1'].at, add['engage.v1'].opts, add['engage.v1'].ship.name], [0, { sound: true }, 'Calypso']);
  assert.deepEqual(add['engage.xeno.v1'].jars, [{ id: 'M', seed: 1 }, { world: 'Proxima b', seed: 2 }], 'a jar kept twice');
  assert.equal(add['engage.maru.v1'].taken, 9, 'a key not here is taken as it is');
  assert.equal('engage.survey.v1' in add, false, 'a key only here is left alone');
  // Added twice, nothing doubles.
  const twice = plan(back.file, add, 'add').write;
  assert.equal(twice['engage.v1'].log.length, 3);
  assert.equal(twice['engage.v1'].ly, 10);
  // Two records of the Kobayashi Maru and first contact: runs put together, counts and bests as they should be.
  const maru = plan({ keys: { 'engage.maru.v1': { runs: [{ id: 'b', title: 'Died trying', at: '2026-11-18T10:00:00.000Z' }, { id: 'a', title: 'The lifeboat', at: '2026-11-17T10:00:00.000Z' }], taken: 4, seen: ['Died trying', 'The lifeboat'], best: { Compassion: 'A', Nerve: 'B' }, officer: { taken: 1, passed: '2026-11-18T11:00:00.000Z' } } } },
    { 'engage.maru.v1': JSON.parse(raw['engage.maru.v1']) }, 'add').write['engage.maru.v1'];
  assert.deepEqual(maru.runs.map(r => r.id), ['a', 'b']);
  assert.equal(maru.taken, 10, 'nine here and one the copy adds');
  assert.deepEqual(maru.seen, ['The lifeboat', 'Died trying']);
  assert.deepEqual(maru.best, { Compassion: 'A', Nerve: 'B' });
  assert.equal(maru.officer.passed, '2026-11-18T11:00:00.000Z');
  // The rescue test's record rides in the Maru's: runs together, counts up by what was added, the better best.
  const r1 = { at: '2026-11-18T10:00:00.000Z', rescued: 400, of: 600, most: 450 }, r2 = { at: '2026-11-19T10:00:00.000Z', rescued: 450, of: 600, most: 450 };
  const rescue = plan({ keys: { 'engage.maru.v1': { runs: [], rescue: { taken: 2, best: 1, full: 1, runs: [r1, r2], daily: { date: '2026-11-19', line: 'b' } } } } },
    { 'engage.maru.v1': { runs: [], rescue: { taken: 1, best: 0.889, full: 0, runs: [r1], daily: { date: '2026-11-18', line: 'a' } } } }, 'add').write['engage.maru.v1'].rescue;
  assert.deepEqual([rescue.taken, rescue.best, rescue.full, rescue.runs.length, rescue.daily.line], [2, 1, 1, 2, 'b']);
  // The shipyard: the ships on either, once each, and every requisition filled.
  const ship = (id, name) => ({ id, name, hull: 'scout', e: 40, s: 30, at: '2026-11-20T10:00:00.000Z' });
  const yard = plan({ keys: { 'engage.shipyard.v1': { designs: [ship('a', 'Meridian'), ship('c', 'Clarion')], filled: { '2026-11-19': 'c' } } } },
    { 'engage.shipyard.v1': { designs: [ship('a', 'Meridian'), ship('b', 'Kestrel')], filled: { '2026-11-20': 'a' } } }, 'add').write['engage.shipyard.v1'];
  assert.deepEqual([yard.designs.map(d => d.id), yard.filled], [['a', 'b', 'c'], { '2026-11-19': 'c', '2026-11-20': 'a' }]);
  const contact = plan({ keys: { 'engage.contact.v1': { runs: [{ id: 'x', title: 'First contact', outcome: 'contact', people: 'Mipen', at: '2026-11-18T10:00:00.000Z' }], met: 1, contacts: 1, best: { decoded: 9, of: 10 }, friends: [{ people: 'Mipen', seed: 4 }] } } },
    { 'engage.contact.v1': { runs: [{ id: 'y', title: 'Ships passing', outcome: 'alone', people: 'Qaethuk', at: '2026-11-17T10:00:00.000Z' }], met: 1, contacts: 0, best: { decoded: 3, of: 10 } } }, 'add').write['engage.contact.v1'];
  assert.deepEqual([contact.runs.map(r => r.id), contact.met, contact.contacts, contact.best, contact.friends.map(f => f.people)], [['y', 'x'], 2, 1, { decoded: 9, of: 10 }, ['Mipen']]);
  // The same people on both copies is one people met: the Mipen answered here and on the copy count once.
  const bothMet = plan({ keys: { 'engage.contact.v1': { runs: [{ id: 'z', title: 'First contact', outcome: 'contact', people: 'Mipen', at: '2026-11-19T10:00:00.000Z' }], met: 1, contacts: 1, friends: [{ people: 'Mipen', seed: 4 }] } } },
    { 'engage.contact.v1': { runs: [{ id: 'x', title: 'First contact', outcome: 'contact', people: 'Mipen', at: '2026-11-18T10:00:00.000Z' }], met: 1, contacts: 1, friends: [{ people: 'Mipen', seed: 4 }] } }, 'add').write['engage.contact.v1'];
  assert.deepEqual([bothMet.runs.length, bothMet.met, bothMet.contacts, bothMet.peoples], [2, 1, 1, ['Mipen']]);
  // What has been earned on the bridge (days served, orders, rank, commendations): everything on either copy.
  const earned = plan({ keys: { 'engage.v1': { log: [], duty: { days: ['2026-11-02'], orders: [], rank: 3, medals: { rescue: '2026-11-02' } } } } },
    { 'engage.v1': { log: [], duty: { days: ['2026-11-01'], orders: ['2026-11-01'], rank: 1 } } }, 'add').write['engage.v1'].duty;
  assert.deepEqual([earned.days, earned.orders, earned.rank, earned.medals], [['2026-11-01', '2026-11-02'], ['2026-11-01'], 3, { rescue: '2026-11-02' }]);
  // Subspace radio: one hail to each star, the later of two.
  const radio = plan({ keys: { 'engage.radio.v1': { hails: [{ star: 'Vega', sent: 5 }, { star: 'Altair', sent: 2 }] } } }, { 'engage.radio.v1': { hails: [{ star: 'Vega', sent: 3 }, { star: 'Sirius', sent: 4 }] } }, 'add').write['engage.radio.v1'];
  assert.deepEqual(radio.hails.map(h => [h.star, h.sent]), [['Vega', 5], ['Sirius', 4], ['Altair', 2]]);
  // The lab's shelf holds 40: what is here stays, and the copy fills what room is left.
  const full = { jars: Array.from({ length: 39 }, (_, n) => ({ id: 'M', seed: n + 1 })) };
  const more = { jars: [{ id: 'H', seed: 1 }, { id: 'H', seed: 2 }, { id: 'M', seed: 1 }] };
  assert.equal(plan({ keys: { 'engage.xeno.v1': more } }, { 'engage.xeno.v1': full }, 'add').write['engage.xeno.v1'].jars.length, 40);
  assert.equal(jarsLeft(full, more), 1);
  // The Sun's hello, said on either copy, has been said.
  assert.equal(plan({ keys: { 'engage.v1': { log: [], sunHello: true } } }, { 'engage.v1': { log: [] } }, 'add').write['engage.v1'].sunHello, true);
  assert.equal(plan({ keys: { 'engage.v1': { log: [] } } }, { 'engage.v1': { log: [] } }, 'add').write['engage.v1'].sunHello, undefined);
  // The tribbles' jar is apart from the shelf: the copy's comes over when there is none here, and one here stays.
  const tribble = { at: '2026-11-18T10:00:00.000Z' };
  assert.deepEqual(plan({ keys: { 'engage.xeno.v1': { jars: [], tribble } } }, { 'engage.xeno.v1': full }, 'add').write['engage.xeno.v1'].tribble, tribble);
  assert.deepEqual(plan({ keys: { 'engage.xeno.v1': { jars: [], tribble } } }, { 'engage.xeno.v1': { jars: [], tribble: { at: '2026-11-20T10:00:00.000Z' } } }, 'add').write['engage.xeno.v1'].tribble, { at: '2026-11-20T10:00:00.000Z' });
  // Hails: the later of the two to each ship.
  assert.deepEqual(plan({ keys: { 'engage.missions.v1': { hails: { v1: 5, v2: 9 } } } }, { 'engage.missions.v1': { hails: { v1: 7 } } }, 'add').write['engage.missions.v1'].hails, { v1: 7, v2: 9 });
});

// Voyages: named routes in Set course, flown leg by leg.
test('every stop on a voyage is a star with notes in the log, and the routes are four to six', () => {
  assert.ok(VOYAGES.length >= 4 && VOYAGES.length <= 6);
  const noted = new Set(DESTINATIONS.map(d => d.star));
  for (const v of VOYAGES) {
    assert.ok(v.stops.length >= 5, v.id);
    for (const s of v.stops) assert.ok(noted.has(s), `${v.name}: ${s} has no notes`);
    assert.equal(new Set(v.stops).size, v.stops.length, `${v.name} calls at a star twice`);
    assert.ok(v.line && v.name);
  }
  assert.deepEqual(voyageById('neighbours').stops, ['Proxima Centauri', 'Rigil Kentaurus', "Barnard's Star", 'Wolf 359', 'Lalande 21185', 'Sirius', 'Sol']);
});

test('a voyage is flown leg by leg: a detour waits, the right star moves it on, and the last leg flies it', () => {
  const names = ['Sol', 'Proxima Centauri', 'Rigil Kentaurus', "Barnard's Star", 'Wolf 359', 'Lalande 21185', 'Sirius', 'Vega'];
  const find = n => (names.includes(n) ? names.indexOf(n) : undefined);
  const v = voyageById('neighbours');
  let voyage = setOut(v, 0, find);
  assert.deepEqual(voyage, { id: 'neighbours', leg: 0 });
  assert.equal(nextStop(voyage, find), 1);
  // Setting out from its first stop, that leg counts as flown.
  assert.deepEqual(setOut(v, 1, find), { id: 'neighbours', leg: 1 });
  assert.equal(arrivedAt(voyage, 7, find), null, 'a detour to Vega moved the voyage on');
  const log = [];
  for (let leg = 1; leg <= 7; leg++) {
    const star = nextStop(voyage, find);
    const got = arrivedAt(voyage, star, find);
    assert.deepEqual(got.tag, { id: 'neighbours', leg, of: 7 });
    assert.equal(got.done, leg === 7);
    log.unshift({ star, voyage: got.tag });
    voyage = got.voyage;
    assert.equal(flown(log).has('neighbours'), leg === 7);
  }
  assert.equal(voyage, null, 'the voyage was still under way after its last leg');
  assert.equal(arrivedAt(null, 1, find), null);
  assert.equal(legLine({ id: 'neighbours', leg: 2, of: 7 }, 'Barnard’s Star'), 'Leg 2 of 7 of The neighbours. Next, Barnard’s Star.');
  assert.equal(legLine({ id: 'neighbours', leg: 7, of: 7 }, ''), 'Leg 7 of 7: The neighbours is flown.');
});

test('a voyage’s length is its legs from where the ship is, and a damaged save holds no voyage', () => {
  const pos = { a: [1, 0, 0], b: [1, 2, 0], c: [4, 6, 0] };
  const find = n => n;
  const v = { stops: ['a', 'b', 'c'] };
  assert.equal(routeLength(v, 0, [0, 0, 0], find, n => pos[n]), 1 + 2 + 5);
  assert.equal(routeLength(v, 2, [1, 2, 0], find, n => pos[n]), 5);
  assert.deepEqual(tidyVoyage({ id: 'atlas', leg: 3 }), { id: 'atlas', leg: 3 });
  for (const bad of [null, 'atlas', { id: 'nowhere', leg: 0 }, { id: 'atlas', leg: 6 }, { id: 'atlas', leg: -1 }, { id: 'atlas', leg: 1.5 }]) assert.equal(tidyVoyage(bad), null, JSON.stringify(bad));
  assert.equal(flown([{ voyage: { id: 'nowhere', leg: 3, of: 3 } }, null, { voyage: { id: 'atlas', leg: 5, of: 6 } }]).size, 0);
});

test('autopilot flies a voyage’s next leg, else the nearest star not yet in the log, else the one visited longest ago', () => {
  const far = { 1: 4, 2: 6, 3: 8, 4: 20, 5: 50 };
  const go = (at, log, voyageNext) => autopilotNext({ at, log: log.map(star => ({ star })), tiers: [[1, 2, 3], [4, 5]], distance: i => far[i], voyageNext });
  assert.equal(go(0, []), 1, 'not the nearest notable star');
  assert.equal(go(0, [1]), 2);
  assert.equal(go(1, []), 2, 'it stayed at the star it is at');
  assert.equal(go(0, [3, 2, 1]), 4, 'the next tier waited for the first to be done');
  assert.equal(go(0, [5, 4, 3, 2, 1]), 1, 'everything visited: the one visited longest ago is next');
  assert.equal(go(1, [5, 4, 3, 2, 1]), 2);
  assert.equal(go(0, [], 5), 5, 'a voyage under way did not fly its next leg');
  assert.equal(go(5, [], 5), 1);
  assert.equal(autopilotNext({ at: 0, log: [], tiers: [[0]], distance: () => 1 }), null, 'nowhere to go is nowhere');
  // Its later rounds aren't written in the log: the stars it has flown to since count as visited after the log's, so
  // it goes round them all rather than back and forth between the two the log has longest ago.
  const log = [5, 4, 3, 2, 1].map(star => ({ star }));
  let here = 0;
  const since = [], order = [];
  for (let n = 0; n < 15; n++) {
    here = autopilotNext({ at: here, log, tiers: [[1, 2, 3], [4, 5]], distance: i => far[i], since });
    since.push(here);
    order.push(here);
  }
  assert.deepEqual(order, [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5]);
  assert.equal(go(0, [5, 4, 3, 2, 1]), 1);
});

// ---------- Stellar cartography: the log's chart ----------
import { chartEdge, chartLine, chartOf, chartRadius, chartRings, chartXY, dotAt, galactic } from '../js/cartography.js';
import { roughLy } from '../js/physics.js';

const unit = (raDeg, decDeg) => { const r = raDeg * Math.PI / 180, d = decDeg * Math.PI / 180; return [Math.cos(d) * Math.cos(r), Math.cos(d) * Math.sin(r), Math.sin(d)]; };

test('the chart turns the catalogue’s axes to the galaxy’s: the centre ahead, the north galactic pole up', () => {
  // Sagittarius A*, RA 266.405°, Dec −28.936° (J2000), and the north galactic pole, RA 192.859°, Dec +27.128°.
  const core = galactic(unit(266.40499, -28.93617)), pole = galactic(unit(192.85948, 27.12825));
  assert.ok(core[0] > 0.9999 && Math.abs(core[1]) < 1e-3 && Math.abs(core[2]) < 1e-3, `the galactic centre is at ${core}`);
  assert.ok(pole[2] > 0.9999, `the pole is at ${pole}`);
  // Deneb, in Cygnus, is near galactic longitude 84°: off to the +y side.
  const deneb = galactic(unit(310.358, 45.280));
  assert.ok(deneb[1] > 0.9 && Math.abs(Math.atan2(deneb[1], deneb[0]) * 180 / Math.PI - 84.3) < 0.5);
});

// A catalogue of a few stars, in parsecs: home, one ahead toward the galactic centre, one toward Cygnus, one at the
// made-up distance of a star with none measured.
const toward = (raDeg, decDeg, pc) => unit(raDeg, decDeg).map(v => v * pc);
const chartCat = (() => {
  const where = [[0, 0, 0], toward(266.405, -28.936, 10 / 3.26156), toward(310.358, 45.280, 1400 / 3.26156), toward(10, 10, 1000), toward(100, 5, 2)];
  return { count: where.length, pos: new Float64Array(where.flat()), unmeasured: Uint8Array.from([0, 0, 0, 1, 0]) };
})();

test('the chart has each star once, the flights oldest first from home, and none it can’t place', () => {
  // Newest first: home → 1 → 2 → 1 → 3 (no distance) → 4 → home.
  const log = [0, 4, 3, 1, 2, 1].map(star => ({ star }));
  const c = chartOf(log, chartCat);
  assert.deepEqual(c.stars.map(s => [s.star, s.visits]).sort(), [[1, 2], [2, 1], [4, 1]]);
  assert.deepEqual(c.legs, [[0, 1], [1, 2], [2, 1], [4, 0]], 'the flight from the star with no distance was drawn, or one went missing');
  assert.equal(c.unplaced, 1);
  assert.ok(Math.abs(c.stars.find(s => s.star === 2).ly - 1400) < 1e-6);
  const deneb = c.stars.find(s => s.star === 2);
  assert.equal(c.reach, Math.hypot(deneb.x, deneb.y), 'the reach is the farthest star along the plane');
  assert.ok(Math.abs(deneb.z / deneb.ly - galactic(unit(310.358, 45.280))[2]) < 1e-6, 'its height off the plane is lost');
  assert.equal(c.stars.find(s => s.star === 1).last, 3, 'a star’s newest visit is its place in the log');
  // Nothing in the log, and entries that name no star in the catalogue, chart nothing.
  assert.deepEqual(chartOf([{ star: 99 }, { star: 'Vega' }, null], chartCat), { stars: [], legs: [], unplaced: 0, reach: 0 });
});

test('the chart’s rings are ten times as far apart each, from 10 light years out to past the farthest star', () => {
  assert.equal(chartEdge(0), 1000);
  assert.equal(chartEdge(980), 1000);
  assert.equal(chartEdge(1400), 10000);
  assert.equal(chartEdge(26670), 100000, 'the galactic centre');
  assert.deepEqual(chartRings(10000), [10, 100, 1000, 10000]);
  assert.equal(chartRadius(0, 1000), 0);
  assert.equal(chartRadius(1000, 1000), 1);
  assert.ok(Math.abs(chartRadius(100, 1000) - chartRadius(10, 1000) - (chartRadius(1000, 1000) - chartRadius(100, 1000))) < 0.03, 'the rings are not evenly spaced');
});

test('on the chart the galactic centre is up and Cygnus to the left, and a tap finds the nearest dot', () => {
  const [ux, uy] = chartXY({ x: 100, y: 0 }, 1000, 400);
  assert.ok(Math.abs(ux - 200) < 1e-9 && uy < 200);
  const [lx, ly] = chartXY({ x: 0, y: 100 }, 1000, 400);
  assert.ok(lx < 200 && Math.abs(ly - 200) < 1e-9);
  assert.deepEqual(chartXY({ x: 0, y: 0 }, 1000, 400), [200, 200]);
  const [ex] = chartXY({ x: 0, y: 1000 }, 1000, 400, 20);
  assert.ok(Math.abs(ex - 20) < 1e-9, 'the edge ring is not at the padding');
  const dots = [{ x: 10, y: 10, star: 1 }, { x: 30, y: 10, star: 2 }];
  assert.equal(dotAt(dots, 18, 10).star, 1);
  assert.equal(dotAt(dots, 22, 11).star, 2);
  assert.equal(dotAt(dots, 100, 100), null);
});

test('the line under the chart counts the stars, names the farthest and owns up to the ones left off', () => {
  const titles = { 1: 'Ahead', 2: 'Deneb', 4: 'Aside' };
  const c = chartOf([0, 4, 3, 1, 2, 1].map(star => ({ star })), chartCat);
  assert.equal(chartLine(c, i => titles[i], roughLy), '3 stars charted, the farthest Deneb, 1,400 light years out. One star with no measured distance is left off: nobody knows where to draw it.');
  assert.equal(chartLine(chartOf([{ star: 1 }], chartCat), i => titles[i], roughLy), '1 star charted: Ahead, 10 light years out.');
  assert.equal(chartLine(chartOf([], chartCat), i => titles[i], roughLy), 'Nothing charted yet beyond home.');
});

// ---------- A picture of a log entry ----------
import { entryCard, squareAround, ENTRY_CARD } from '../js/logbook.js';

test('a log entry’s picture: its star, its stardate and what it says about seeing home', () => {
  const e = { star: 7, title: 'Proxima Centauri', stardate: '2026.886', intro: 'We’ve dropped out of warp at Proxima Centauri.', sections: [['The star', 'Red dwarf.'], ['Looking home', 'The Sun is a magnitude 0.4 star in Cassiopeia.']] };
  const c = entryCard(e);
  assert.deepEqual(c, { eyebrow: 'ENGAGE · CAPTAIN’S LOG', title: 'Proxima Centauri', stardate: 'Stardate 2026.886', home: 'The Sun is a magnitude 0.4 star in Cassiopeia.', file: 'proxima-centauri-stardate-2026-886.png' });
  assert.equal(entryCard({ title: 'τ Boötis', stardate: '2026.9' }).file, 'bootis-stardate-2026-9.png');
  assert.equal(entryCard(e, 'USS Meridian NCC-1987').eyebrow, 'CAPTAIN’S LOG · USS MERIDIAN NCC-1987');
  // Home has no line about seeing home: the opening line instead.
  assert.equal(entryCard({ title: 'Sol', stardate: '2026.9', intro: 'Back home, in Earth’s orbit.', sections: [] }).home, 'Back home, in Earth’s orbit.');
  assert.deepEqual([ENTRY_CARD.w, ENTRY_CARD.h], [1080, 1620]);
  // The viewscreen's square, round the star and inside the picture.
  assert.deepEqual(squareAround(780, 1688, 390, 300), { sx: 0, sy: 0, s: 780 });
  assert.deepEqual(squareAround(780, 1688, 390, 900), { sx: 0, sy: 510, s: 780 });
  assert.deepEqual(squareAround(2560, 1600, 1900, 800), { sx: 960, sy: 0, s: 1600 });
});

test('after first contact made, the log quotes the people’s toast: their new phrase for the day you met, and after second contact made, drinks to it again', async () => {
  const { supplementals } = await import('../js/voyage.js');
  const now = Date.parse('2026-11-20T12:00:00Z');
  const runs = [
    { title: 'First contact', people: 'Qaethuk', decoded: 9, of: 11, outcome: 'contact', toast: 'Temba and the stranger at Ruvok', at: '2026-11-20T09:00:00.000Z' },
    { title: 'Strangers still', people: 'Vonai', decoded: 2, of: 11, outcome: 'parted', toast: 'Never said', at: '2026-11-20T10:00:00.000Z' },
    { title: 'Second contact', people: 'Qaethuk', decoded: 10, of: 12, outcome: 'friends', second: true, toast: 'Temba and the stranger at Ruvok', at: '2026-11-20T11:00:00.000Z' },
    { title: 'Not them', people: 'Lirr', decoded: 6, of: 12, outcome: 'denied', second: true, toast: 'Never said', at: '2026-11-20T10:30:00.000Z' },
    { title: 'First contact', people: 'Lirr', decoded: 5, of: 11, outcome: 'contact', at: '2026-11-20T08:00:00.000Z' },
    { title: 'First contact', people: 'Osk', decoded: 5, of: 11, outcome: 'contact', toast: '<b>loud</b>', at: '2026-11-20T07:00:00.000Z' },
  ];
  assert.deepEqual(supplementals({ contact: { runs } }, now).map(l => l.text), [
    'Supplemental: the Qaethuk hailed again. Second contact, 10 of 12 phrases decoded. The Qaethuk drank to it again: “Temba and the stranger at Ruvok.”',
    'Supplemental: the Lirr hailed again. Not them, 6 of 12 phrases decoded.',
    'Supplemental: answered a hail from the Vonai. Strangers still, 2 of 11 phrases decoded.',
    'Supplemental: answered a hail from the Qaethuk. First contact, 9 of 11 phrases decoded. The Qaethuk raised a toast: “Temba and the stranger at Ruvok.”',
    'Supplemental: answered a hail from the Lirr. First contact, 5 of 11 phrases decoded.',
    'Supplemental: answered a hail from the Osk. First contact, 5 of 11 phrases decoded.',
  ]);
});

// Long-haul flights (Bridge settings): a few real minutes each, by distance, so the decks can be walked on the way.
test('a long-haul flight takes a minute and a half, and a minute more for each tenfold of the distance, up to 6', () => {
  const min = ly => +(haulSeconds(ly) / 60).toFixed(2);
  assert.deepEqual([0, 4.24, 25, 498, 3262, 6500].map(min), [1.5, 2.22, 2.91, 4.2, 5.01, 5.31]); // Proxima, Vega, Betelgeuse, the farthest from Sol, two far stars apart
  assert.equal(haulSeconds(1e9), HAUL.most);
  assert.equal(haulSeconds(-3), 90);
  assert.equal(haulSeconds(NaN), 90);
});

test('the note of a long-haul flight is read back, or not at all', () => {
  const f = { from: 3, to: 7, t0: 1.79e12, ms: 175000, warp: 9, bow: [1, 0.2], offset: [0, 1e-6, -2e-6], yaw: 1, pitch: 0.1 };
  assert.deepEqual(tidyFlight(f, 3, 100), f);
  assert.notEqual(tidyFlight(f, 3, 100).bow, f.bow);
  // From a star other than where the save has her (an old note, or another save's), or to a star there isn't.
  assert.equal(tidyFlight(f, 4, 100), null);
  assert.equal(tidyFlight({ ...f, to: 100 }, 3, 100), null);
  assert.equal(tidyFlight({ ...f, to: 3 }, 3, 100), null);
  for (const bad of [null, 'x', [], { ...f, t0: 'now' }, { ...f, ms: 0 }, { ...f, ms: -5 }, { ...f, ms: 4e6 }, { ...f, bow: [1] }, { ...f, offset: [0, 0] }, { ...f, yaw: NaN }, { ...f, warp: undefined }]) {
    assert.equal(tidyFlight(bad, 3, 100), null, JSON.stringify(bad));
  }
  // Nothing can hold her at warp for longer than the longest flight: not a note longer than that (it took 50 minutes,
  // and an hour would do), nor one engaged further ahead of the clock than that (the clock put back, or a note from
  // nowhere: one a day ahead held her at warp for a day). A clock put back by less keeps it.
  const now = f.t0 + 1000;
  assert.equal(tidyFlight({ ...f, ms: HAUL.most * 1000 }, 3, 100, now).ms, 360000);
  assert.equal(tidyFlight({ ...f, ms: 3000e3 }, 3, 100, now), null);
  assert.equal(tidyFlight({ ...f, t0: now + 864e5 }, 3, 100, now), null);
  assert.equal(tidyFlight({ ...f, t0: now + 1e15 }, 3, 100, now), null);
  assert.equal(tidyFlight({ ...f, t0: now + 60000 }, 3, 100, now).t0, now + 60000);
  // Her time up with the bridge not opened since: the rooms that read where she is from the save go by the note.
  assert.equal(landedNote({ at: 3, flight: f }, landsAt(f) - 1), null);
  assert.deepEqual(landedNote({ at: 3, flight: f }, landsAt(f)), f);
  assert.equal(landedNote({ at: 4, flight: f }, landsAt(f)), null);
  assert.equal(landedNote(null), null);
  assert.equal(landedNote({ at: 3 }), null);
  assert.ok(sameFlight(f, { ...f, bow: [0, 0] }));
  assert.ok(!sameFlight(f, { ...f, t0: f.t0 + 1 }));
  assert.ok(!sameFlight(f, null));
  assert.equal(landsAt(f), 1.79e12 + 175000);
  // The time left, in whole minutes rounded up: never 0 min.
  assert.deepEqual([175000, 120000, 60001, 60000, 1].map(leftSaid), ['3 min', '2 min', '2 min', '1 min', '1 min']);
});
