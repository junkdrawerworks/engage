// The ship's mind: the computer at the lift, the crew's personal logs, and the drafting table's ships, each written by
// Claude with your own Anthropic API key. The key stays in this browser (localStorage, engage.ai) and is sent only to
// api.anthropic.com. Without one, the decks work as before and these screens say how to add it.
// The prompts and the readers of the answers are pure (checked by test/mind.test.mjs); ask() is the only call out.

export const AI_KEY = 'engage.ai', CREW_KEY = 'engage.crew', SHIPS_KEY = 'engage.ships';
// The computer and the logs want a quick answer; a ship's plan wants care.
export const MODELS = { quick: 'claude-haiku-5-5', careful: 'claude-sonnet-5-5' };
const store = () => globalThis.localStorage;
const readJSON = (k, d) => { try { const v = JSON.parse(store().getItem(k) || 'null'); return v ?? d; } catch { return d; } };
const writeJSON = (k, v) => { try { store().setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export const ai = {
  get key() { const k = readJSON(AI_KEY, {}).key; return typeof k === 'string' ? k : ''; },
  get on() { return !!this.key; },
  save(key) { return writeJSON(AI_KEY, { key: String(key || '').trim() }); },
  forget() { try { store().removeItem(AI_KEY); } catch { /* nothing kept */ } },
};

// One request. Throws { code, message } in words for the screen.
export async function ask({ system, messages, model = MODELS.quick, maxTokens = 2000, fetchFn = globalThis.fetch }) {
  if (!ai.on) throw { code: 'no_key', message: 'Add your Anthropic API key first.' };
  let r;
  try {
    r = await fetchFn('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': ai.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model, max_tokens: maxTokens, system, messages }),
    });
  } catch { throw { code: 'network', message: 'Couldn’t reach the Anthropic API. Check the connection.' }; }
  if (r.status === 401) throw { code: 'not_granted', message: 'The API key was refused. Check it, or add it again.' };
  if (r.status === 429) throw { code: 'rate_limited', message: 'Too many requests just now. Wait a moment.' };
  if (!r.ok) { let m = ''; try { m = (await r.json()).error?.message || ''; } catch { /* no body */ } throw { code: 'error', message: m || `The API answered ${r.status}.` }; }
  const j = await r.json();
  if (j.stop_reason === 'max_tokens') throw { code: 'cut_off', message: 'The answer was cut off. Try again.' };
  if (j.stop_reason === 'refusal') throw { code: 'refused', message: 'Claude declined that one.' };
  return (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
}

// The last JSON object in a reply (fenced or not) that parses. Throws when there is none.
export function readJSON_(text) {
  const t = String(text || '');
  const tries = [...t.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map(m => m[1]).reverse();
  const last = t.lastIndexOf('}');
  for (let i = t.indexOf('{'); i >= 0 && i < last; i = t.indexOf('{', i + 1)) tries.push(t.slice(i, last + 1));
  for (const s of tries) { try { const j = JSON.parse(s); if (j && typeof j === 'object' && !Array.isArray(j)) return j; } catch { /* next */ } }
  throw { code: 'invalid_json', message: 'The answer wasn’t readable. Try again.' };
}
export { readJSON_ as readReply };

const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f<>]/g, '').trim().slice(0, n);

// ---- The computer ----
// ctx: { ship (her name, or ''), designed (a designed ship's class line, or null), where (where she is, in words),
// warp (bound for, in words, or null), here (the room she stands in, "2-05 Medbay"), rooms ([no, name, deck name, desc,
// consoles' names]), log ([[date, star, line]], newest first), order (today's order, in words, or null), crew ({ role:
// name }) }
export function computerSystem(ctx) {
  const rooms = ctx.rooms.map(([no, name, deck, desc, cons]) => `${no} ${name} (deck ${no[0]}, ${deck})${desc ? `: ${desc}` : ''}${cons.length ? ` Consoles: ${cons.join(', ')}.` : ''}`).join('\n');
  const log = ctx.log.slice(0, 8).map(([d, star, line]) => `- ${d}: ${star}${line ? ` (${line})` : ''}`).join('\n');
  const crew = Object.entries(ctx.crew || {}).map(([r, n]) => `${r}: ${n}`).join(', ');
  return `You are the ship's computer aboard ${ctx.ship || 'a starship'}${ctx.designed ? `, ${ctx.designed}` : ''}, in a Star Trek-style exploration game played in a web browser. The person speaking walks the ship's decks in first person. Answer as the computer: calm, precise, brief (one to three sentences), a little warm, never chatty. No markdown.

Where she is: ${ctx.where}.${ctx.warp ? ` At warp, ${ctx.warp}.` : ''}
Where the person stands: ${ctx.here}.
${ctx.order ? `Starfleet's order of the day: ${ctx.order}\n` : ''}${crew ? `Crew who have kept logs: ${crew}.\n` : ''}
The ship's rooms (number, name, deck):
${rooms}

The captain's log, newest first:
${log || '- nothing logged yet'}

You can take the person to a room: set "go" to its number (like "2-05") when they ask to go somewhere, to find something, or for directions, or when one room plainly answers their question ("somewhere quiet" might be the arboretum). Otherwise "go" is null. Questions about stars, the galaxy and Star Trek-style science you may answer from general knowledge, briefly; say so when you're unsure. You can't fly the ship or change anything: courses are set at the helm on the bridge, and say so if asked.

Reply with only this JSON: {"say": "<what you say>", "go": "<room number>" or null}`;
}
export function readComputer(text, rooms) {
  const j = readJSON_(text);
  const say = clean(j.say, 600) || 'Unable to comply.';
  const nos = new Set(rooms.map(r => r[0]));
  const go = typeof j.go === 'string' && nos.has(j.go.trim()) ? j.go.trim() : null;
  return { say, go };
}

// ---- Crew logs ----
export const ROLES = {
  engineer: { title: 'Chief engineer', room: 'their cabin, a deck above the engines' },
  doctor: { title: 'Chief medical officer', room: 'sickbay' },
  first: { title: 'First officer', room: 'their cabin' },
  science: { title: 'Science officer', room: 'their cabin, by the telescope' },
  guest: { title: 'Guest', room: 'the guest cabin' },
};
export const crew = {
  read() { const c = readJSON(CREW_KEY, {}); return { names: c.names && typeof c.names === 'object' ? c.names : {}, logs: c.logs && typeof c.logs === 'object' ? c.logs : {} }; },
  logs(role) { const l = this.read().logs[role]; return Array.isArray(l) ? l : []; },
  name(role) { const n = this.read().names[role]; return typeof n === 'string' ? n : ''; },
  // newest first, at most 24 a role
  add(role, entry, name) {
    const c = this.read();
    c.logs[role] = [entry, ...(Array.isArray(c.logs[role]) ? c.logs[role] : [])].slice(0, 24);
    if (name && !c.names[role]) c.names[role] = name;
    return writeJSON(CREW_KEY, c);
  },
  names() { return this.read().names; },
};
// ctx: { role, ship, where, warp, log ([[date, star, line]]), past ([text] their last entries, newest first), name
// (theirs, or ''), others ({ role: name }), thing (their cabin's thing: a model ship...), day (days she has served) }
export function crewSystem(ctx) {
  const r = ROLES[ctx.role] || ROLES.guest;
  const others = Object.entries(ctx.others || {}).filter(([k]) => k !== ctx.role).map(([k, n]) => `${(ROLES[k] || {}).title || k}: ${n}`).join('; ');
  return `You write personal log entries for the crew of ${ctx.ship || 'a starship'} in a Star Trek-style exploration game. This one is by the ${r.title.toLowerCase()}${ctx.name ? `, ${ctx.name}` : ''}, recorded in ${r.room}${ctx.thing ? ` (which has ${ctx.thing})` : ''}.

Write one entry of 90 to 150 words, in the first person, opening "Personal log" with a stardate. It's their own voice: what they did and noticed, what's on their mind, a small specific detail of shipboard life, something about the place she is at that their job would make them care about. Real astronomy only: use what's known about the star, and don't invent planets or aliens that aren't given. Never contradict the past entries; build on them, gently, as a life goes on. ${ctx.name ? '' : 'They have no name yet: give them one (a first and last name, any background) and use it.'} Other crew: ${others || 'not yet named'}. No markdown, no headings, no sign-off.

Reply with only this JSON: {"name": "<their full name>", "text": "<the entry>"}`;
}
export function crewUser(ctx) {
  const log = ctx.log.slice(0, 6).map(([d, star, line]) => `- ${d}: ${star}${line ? ` (${line})` : ''}`).join('\n');
  const past = (ctx.past || []).slice(0, 3).map((t, i) => `Entry ${i + 1} back: ${t}`).join('\n\n');
  return `Where she is now: ${ctx.where}.${ctx.warp ? ` At warp, ${ctx.warp}.` : ''} Days she has served: ${ctx.day ?? 'unknown'}.
The captain's log, newest first:
${log || '- nothing logged yet; she is in Earth orbit'}
${past ? `\nTheir last entries:\n${past}` : '\nThis is their first entry.'}`;
}
export function readCrew(text) {
  const j = readJSON_(text);
  const body = clean(j.text, 1400);
  if (body.length < 40) throw { code: 'invalid_json', message: 'The entry came back empty. Try again.' };
  return { name: clean(j.name, 40), text: body };
}

// ---- The drafting table ----
export const ships = {
  list() { const l = readJSON(SHIPS_KEY, []); return Array.isArray(l) ? l.filter(s => s && typeof s.id === 'string') : []; },
  // the newest twelve, keeping the one you're aboard (`keep`) whatever its age
  save(s, keep = null) { const rest = this.list().filter(x => x.id !== s.id); const list = [s, ...rest].slice(0, 12); const aboard = rest.find(x => x.id === keep); if (aboard && !list.includes(aboard)) list[11] = aboard; return writeJSON(SHIPS_KEY, list); },
  remove(id) { return writeJSON(SHIPS_KEY, this.list().filter(x => x.id !== id)); },
};
// types: ROOM_TYPES from js/ship-plan.js; example: the Lodestar's plan (LODESTAR), to show the shape.
export function designSystem(types, example, gridW, gridD) {
  const SIDE = { N: 'north of the corridor (its south wall on the corridor)', S: 'south of the corridor (its north wall on the corridor)', NS: 'north or south of the corridor', fore: 'past the corridor\'s bow end (east), with the corridor ending at its west wall' };
  const kinds = Object.entries(types).map(([k, t]) => `- ${k}: ${t.what}; at least ${t.w} x ${t.d} m${t.maxD ? `, at most ${t.maxW || 'any'} x ${t.maxD}` : ''}${t.side ? `; ${SIDE[t.side]}` : ''}`).join('\n');
  const ex = JSON.stringify({ name: 'Lodestar', cls: 'Lodestar-class explorer', line: 'A long-range explorer.', decks: example.map(D => ({ name: D.name, rooms: D.rooms.map(({ name, short, type, x, z, w, d, desc, who }) => ({ name, short, type, x, z, w, d, desc, ...(who ? { who } : {}) })), doors: D.doors })) });
  return `You design starship interiors for a Star Trek-style game where the player walks the decks in first person. The game builds the 3D ship and its deck plans from your plan, so the plan must follow these rules exactly.

The grid: each deck is ${gridW} m (x, stern 0 to bow ${gridW}) by ${gridD} m (z, port 0 to starboard ${gridD}), in whole metres. Rooms are rectangles {x, z, w, d}: x and z the corner nearest the stern and port side, w along x, d along z. Keep every room inside x 3 to ${gridW - 2} and z 3 to ${gridD - 3}. Rooms never overlap. A wall touching the outside of the ship has windows in some kinds of room.

Each kind of room's furniture is laid out for one side of the corridor (below), so put it on that side. Exactly 3 decks. On each deck: exactly one corridor (type corr, 3 to 5 m wide in z, long in x), and exactly one lift (4 x 4) at the same x and z on all three decks, touching the corridor. Every other room touches the corridor along a wall and has a door onto it.

Doors: leave "doors" as an empty list and the game puts one in the middle of each room's wall with the corridor, so every room (the lift too) must share at least 2 m of wall with the corridor (better 4 m). If you want a door somewhere particular, give it: ["h", x, z] on the line z = Z from x to x + 2 (a room north or south of the corridor), ["v", x, z] on the line x = X from z to z + 2 (a room fore or aft of the corridor's end); doors on one line at least 4 m apart.

Room kinds (type), what's built in them and their smallest size:
${kinds}

Exactly one bridge on the whole ship. Choose the kinds that suit the ship described; leave out what she wouldn't have (a freighter needs no observation lounge), but she always has a bridge, a corridor and a lift on each deck. Give every room a name (up to 32 letters), a short name (up to 12) and a desc: one sentence about this room on this ship, in the ship's own character (the furniture comes from its kind, so describe its feel and use). Name the decks (up to 18 letters). Give the ship a name, a class ("cls", like "Lodestar-class explorer") and a one-line description ("line").

The Lodestar's own plan, for the shape (not to copy):
${ex}

Reply with only the JSON plan: {"name", "cls", "line", "decks": [{"name", "rooms": [...], "doors": [...]}, ...3]}`;
}
export function readDesign(text) {
  const j = readJSON_(text);
  return { name: clean(j.name, 30) || 'Unnamed', cls: clean(j.cls, 40), line: clean(j.line, 200), decks: Array.isArray(j.decks) ? j.decks : [] };
}
export const newShipId = (now = Date.now(), rand = Math.random()) => `s${now.toString(36)}${Math.floor(rand * 1e6).toString(36)}`;
