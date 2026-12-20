// The ship's mind on the decks: one dialog for the computer by each lift, a crew member's personal log at their desk,
// and fabrication's drafting table. What they know and do comes from the decks (js/ship.js passes `ctx` and the rest);
// the words come from Claude (js/mind.js), with your own API key.
import { ai, ask, MODELS, computerSystem, readComputer, crew, ROLES, crewSystem, crewUser, readCrew, ships, designSystem, readDesign, newShipId } from './mind.js';
import { validatePlan, ROOM_TYPES, LODESTAR, GRID_W, GRID_D, DESIGNED } from './ship-plan.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const THINGS = { engineer: 'a model ship on the shelf', doctor: 'a case of books', first: 'a chart of the star she holds at', science: 'a telescope at the window', guest: 'towels folded at the foot of the bed' };

// hooks: { ctx(): the computer's context (computerSystem's), jumpTo(no), soundOn(), shipsChanged(), logsChanged(role),
// pause(), resume() }
export function setUpMind(hooks) {
  const dlg = document.createElement('dialog');
  dlg.className = 'mind';
  dlg.id = 'mind';
  dlg.setAttribute('aria-labelledby', 'mind-title');
  dlg.innerHTML = `<div class="mind-head"><h2 id="mind-title"></h2><button type="button" class="mind-x" aria-label="Close" title="Close">×</button></div><div class="mind-body" id="mind-body"></div>`;
  document.body.append(dlg);
  const body = dlg.querySelector('#mind-body'), title = dlg.querySelector('#mind-title');
  dlg.querySelector('.mind-x').onclick = () => dlg.close();
  dlg.addEventListener('close', () => { try { speechSynthesis.cancel(); } catch { /* none */ } hooks.resume?.(); });
  let kind = null, role = null;
  const talk = []; // this visit's exchange with the computer: [who, text, go]
  let asking = false; // one question at a time

  function open(k, opts = {}) {
    kind = k; role = opts.role || null;
    hooks.pause?.();
    render();
    if (!dlg.open) dlg.showModal();
    setTimeout(() => body.querySelector('input:not([type=hidden]), textarea')?.focus(), 30);
  }
  const keyForm = why => `<div class="mind-key"><p>${why} Claude writes it, with your own Anthropic API key. Paste one here (from console.anthropic.com, API keys): it stays in this browser and is sent only to Anthropic.</p>
    <form class="mind-row" id="key-form"><input type="password" id="key-in" placeholder="sk-ant-…" autocomplete="off" spellcheck="false" aria-label="Anthropic API key"><button class="primary" type="submit">Save</button></form></div>`;
  const foot = () => (ai.on ? '<p class="mind-foot">Uses your Anthropic API key, kept in this browser. <button type="button" class="linkish" id="key-forget">Forget the key</button></p>' : '');
  function bindCommon() {
    const kf = body.querySelector('#key-form');
    if (kf) kf.querySelector('#key-in').oninput = e => e.target.setCustomValidity('');
    if (kf) kf.onsubmit = e => { e.preventDefault(); const v = body.querySelector('#key-in').value.trim(); if (!/^sk-/.test(v)) { body.querySelector('#key-in').setCustomValidity('That doesn’t look like an API key (it starts sk-).'); body.querySelector('#key-in').reportValidity(); return; } ai.save(v); render(); };
    const fg = body.querySelector('#key-forget');
    if (fg) fg.onclick = () => { ai.forget(); render(); };
  }
  function render() {
    if (kind === 'computer') renderComputer();
    else if (kind === 'crewlog') renderCrew();
    else renderDrafting();
    bindCommon();
  }

  // ---- the computer ----
  function renderComputer() {
    title.textContent = 'Ship’s computer';
    if (!ai.on) { body.innerHTML = keyForm('The computer answers questions about the ship and where she is, and takes you to any room.'); return; }
    body.innerHTML = `<ol class="mind-talk" id="talk" aria-live="polite">${talk.map(([who, text, go]) => `<li class="${who}">${esc(text)}${go ? ` <button type="button" class="primary small" data-go="${esc(go.no)}">Take me to ${esc(go.no)} ${esc(go.name)}</button>` : ''}</li>`).join('') || '<li class="computer">Working. Ask me where something is, to take you somewhere, or about the star outside.</li>'}</ol>
      <form class="mind-row" id="ask-form"><input type="text" id="ask-in" maxlength="300" placeholder="Computer, where is the arboretum?" autocomplete="off" aria-label="Ask the computer" ${asking ? 'disabled' : ''}><button class="primary" type="submit" ${asking ? 'disabled' : ''}>Ask</button></form>${foot()}`;
    const t = body.querySelector('#talk'); t.scrollTop = t.scrollHeight;
    for (const b of body.querySelectorAll('[data-go]')) b.onclick = () => { dlg.close(); hooks.jumpTo(b.dataset.go); };
    body.querySelector('#ask-form').onsubmit = async e => {
      e.preventDefault();
      const q = body.querySelector('#ask-in').value.trim();
      if (!q || asking) return;
      asking = true;
      talk.push(['you', q, null]);
      talk.push(['computer busy', 'Working…', null]);
      renderComputer(); bindCommon();
      const ctx = hooks.ctx();
      const turns = talk.filter(([w]) => w === 'you' || w === 'computer').slice(0, -1).slice(-8);
      while (turns.length && turns[0][0] !== 'you') turns.shift(); // the conversation sent always starts with the person
      const history = turns.map(([w, text]) => ({ role: w === 'you' ? 'user' : 'assistant', content: w === 'you' ? text : JSON.stringify({ say: text }) }));
      let reply;
      try { reply = readComputer(await ask({ system: computerSystem(ctx), messages: [...history, { role: 'user', content: q }], model: MODELS.quick, maxTokens: 1500 }), ctx.rooms); }
      catch (err) { reply = { say: err?.message || 'Unable to comply.', go: null, error: true }; }
      talk.splice(talk.findIndex(([w]) => w === 'computer busy'), 1);
      asking = false;
      const room = reply.go ? ctx.rooms.find(r => r[0] === reply.go) : null;
      talk.push([reply.error ? 'computer error' : 'computer', reply.say, room ? { no: room[0], name: room[1] } : null]);
      if (talk.length > 30) talk.splice(0, talk.length - 30);
      if (!dlg.open || kind !== 'computer') return;
      renderComputer(); bindCommon();
      if (!reply.error && hooks.soundOn()) speak(reply.say);
      body.querySelector('#ask-in')?.focus();
    };
  }
  function speak(text) {
    try {
      const u = new SpeechSynthesisUtterance(text);
      const v = speechSynthesis.getVoices().find(x => /en[-_](GB|US)/i.test(x.lang) && /female|samantha|serena|google uk english female|zira/i.test(x.name)) || speechSynthesis.getVoices().find(x => /^en/i.test(x.lang));
      if (v) u.voice = v;
      u.rate = 1.02; u.pitch = 1.05;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch { /* no speech here */ }
  }

  // ---- a crew member's personal log ----
  let writing = false;
  function renderCrew() {
    const r = ROLES[role] || ROLES.guest, name = crew.name(role), list = crew.logs(role);
    title.textContent = name ? `${name}, ${r.title.toLowerCase()}` : `${r.title}’s personal log`;
    const ctx = hooks.ctx();
    const fresh = list[0] && list[0].where === ctx.where;
    body.innerHTML = `${ai.on ? `<div class="mind-row"><button class="primary" type="button" id="rec" ${writing ? 'disabled' : ''}>${writing ? 'Recording…' : list.length ? 'Play the next entry' : 'Play the first entry'}</button><span class="mind-note">${fresh ? 'There’s already an entry from here.' : list.length ? `New since ${esc(list[0].where)}.` : ''}</span></div>` : keyForm('Each officer keeps a personal log, written as the ship travels.')}
      <div class="mind-logs">${list.map(x => `<article><p class="mind-when">${esc(x.date || '')} · ${esc(x.where)}</p><p>${esc(x.text)}</p></article>`).join('') || (ai.on ? '<p class="mind-note">No entries yet.</p>' : '')}</div>${foot()}`;
    const b = body.querySelector('#rec');
    if (b) b.onclick = async () => {
      writing = true; renderCrew(); bindCommon();
      const c = hooks.ctx(), names = crew.names();
      const lctx = { role, ship: c.ship, where: c.where, warp: c.warp, log: c.log, past: crew.logs(role).map(x => x.text), name: crew.name(role), others: names, thing: THINGS[role], day: c.day };
      let err = null;
      try {
        const out = readCrew(await ask({ system: crewSystem(lctx), messages: [{ role: 'user', content: crewUser(lctx) }], model: MODELS.quick, maxTokens: 2000 }));
        crew.add(role, { text: out.text, where: c.where, date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), made: Date.now() }, out.name);
        hooks.logsChanged?.(role);
      } catch (e) { err = e?.message || 'The entry couldn’t be recorded.'; }
      writing = false;
      if (!dlg.open || kind !== 'crewlog') return;
      renderCrew(); bindCommon();
      if (err) body.querySelector('.mind-note').textContent = err;
    };
  }

  // ---- the drafting table ----
  let drafting = false, draftNote = '';
  function renderDrafting() {
    title.textContent = 'Drafting table';
    const list = ships.list();
    body.innerHTML = `${ai.on ? `<form id="draft-form"><label for="draft-in">Describe a ship, and Claude draws her three decks for you to walk.</label>
        <textarea id="draft-in" rows="3" maxlength="600" placeholder="A cramped deep-space freighter with a hidden cargo deck and a tiny bridge" ${drafting ? 'disabled' : ''}></textarea>
        <div class="mind-row"><button class="primary" type="submit" ${drafting ? 'disabled' : ''}>${drafting ? 'Drafting…' : 'Draw her plans'}</button><span class="mind-note" id="draft-note">${esc(draftNote)}</span></div></form>` : keyForm('Describe a ship and walk her decks.')}
      ${DESIGNED ? `<p><a class="primary small" href="ship.html">Back aboard your own ship</a></p>` : ''}
      <ul class="mind-ships">${list.map(s => `<li><div><b>${esc(s.name)}</b> <span>${esc(s.cls || '')}</span><p>${esc(s.line || '')}</p></div><a class="primary small" href="ship.html?ship=${encodeURIComponent(s.id)}">${DESIGNED?.id === s.id ? 'Aboard' : 'Walk her'}</a><button type="button" class="small" data-del="${esc(s.id)}" aria-label="Scrap ${esc(s.name)}">Scrap</button></li>`).join('')}</ul>${foot()}`;
    for (const b of body.querySelectorAll('[data-del]')) b.onclick = () => { if (DESIGNED?.id === b.dataset.del) return; if (confirm('Scrap this design? It can’t be got back.')) { ships.remove(b.dataset.del); try { localStorage.removeItem(`engage.ship.${b.dataset.del}`); } catch { /* nothing kept */ } hooks.shipsChanged?.(); renderDrafting(); bindCommon(); } };
    const f = body.querySelector('#draft-form');
    if (f) f.onsubmit = async e => {
      e.preventDefault();
      const want = body.querySelector('#draft-in').value.trim();
      if (want.length < 8) { draftNote = 'Say a little more about her.'; renderDrafting(); bindCommon(); return; }
      drafting = true; draftNote = 'This takes a minute or two.'; renderDrafting(); bindCommon();
      try {
        const sys = designSystem(ROOM_TYPES, LODESTAR, GRID_W, GRID_D);
        const messages = [{ role: 'user', content: `The ship: ${want}` }];
        let plan = null, v = null;
        for (let k = 0; k < 3; k++) {
          const text = await ask({ system: sys, messages, model: MODELS.careful, maxTokens: 24000 });
          try { plan = readDesign(text); } catch { messages.push({ role: 'assistant', content: text }, { role: 'user', content: 'That wasn\'t readable as JSON. Reply with the whole plan as JSON only, nothing else.' }); v = { ok: false, errors: ['the plan wasn\'t readable'] }; continue; }
          v = validatePlan(plan);
          if (v.ok) break;
          draftNote = `Correcting her plans (${k + 1})…`;
          const nt = body.querySelector('#draft-note'); if (nt) nt.textContent = draftNote;
          messages.push({ role: 'assistant', content: text }, { role: 'user', content: `The game's plan checker found these problems:\n- ${v.errors.join('\n- ')}\nFix every one and reply with the whole corrected plan JSON only.` });
        }
        if (!v.ok) throw { message: `Her plans still had problems after three tries (${v.errors[0]}). Try again, or describe her differently.` };
        const s = { id: newShipId(), name: plan.name, cls: plan.cls, line: plan.line, want, made: Date.now(), decks: v.decks };
        ships.save(s, DESIGNED?.id);
        hooks.shipsChanged?.();
        draftNote = `${plan.name} is drawn: walk her decks below.`;
      } catch (err) { draftNote = err?.message || 'The drafting didn’t work. Try again.'; }
      drafting = false;
      if (dlg.open && kind === 'drafting') { renderDrafting(); bindCommon(); }
    };
  }
  return { open, get isOpen() { return dlg.open; }, talk };
}
