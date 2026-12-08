// The rooms off the bridge, in the order the welcome card and Bridge settings list them. A new room is one more line
// here: both lists are drawn from this table. `href` is the room's page beside the bridge; `button` is the id of the
// link to it on the bridge (the round buttons, the decks' among them, and the warp scale under the warp slider), or
// null for a room the bridge reaches from the captain's log instead (the system view and the away team, from a star's
// planets; subspace radio, from a star's line about Earth's broadcasts, and from Set course; astrometrics, from a
// star's own line and the log's chart; the distress call, the temporal observatory, the long way home, main
// engineering and the shipyard (and from the warp scale), from this list alone until the bridge's round buttons are
// settled; the Prime Directive, from this list and the Kobayashi Maru's briefing); `icon`
// is the inside of that button's 24 × 24 drawing, so the list shows the same picture as the button. The decks walk the
// whole ship, and every other room has a console aboard (js/ship-plan.js). Pure, checked by
// test/bridge.test.mjs.

export const ROOMS = [
  {
    id: 'decks', href: 'ship.html', button: 'open-decks', name: 'The decks',
    line: 'Walk your ship from the bridge to main engineering, with the real stars out her windows.',
    icon: '<path d="M2.5 12l3-5h11l5 5-5 5h-11z"/><path d="M5.5 9.5h11.5M5.5 14.5h11.5M9.5 7v10"/>',
  },
  {
    id: 'survey', href: 'survey.html', button: 'open-survey', name: 'Planetary survey',
    line: 'Starfleet’s planet classes, beside the real planets astronomers have found.',
    icon: '<circle cx="12" cy="12" r="5.5"/><path d="M4.2 15.6c-1.6 1.5-2 2.8-1.2 3.4 1.6 1.2 7-1.6 12-6.2s7.8-9.2 6.6-10.4c-.6-.6-1.9-.3-3.4.8"/>',
  },
  {
    id: 'system', href: 'system.html', button: null, name: 'System view',
    line: 'Fly in to a star’s real planets, and place one of your own round any star.',
    icon: '<circle cx="12" cy="12" r="2.2"/><circle cx="12" cy="12" r="6"/><path d="M21.5 12a9.5 9.5 0 1 1-2.8-6.7"/><circle cx="20.2" cy="7.4" r="1.5"/>',
  },
  {
    id: 'away', href: 'away.html', button: null, name: 'Away team',
    line: 'Beam down and stand on a real planet, under its own sun.',
    icon: '<path d="M3 20.5h18"/><circle cx="12" cy="9.5" r="2"/><path d="M9.5 20.5v-4.5l2.5-2 2.5 2v4.5"/><path d="M7 3.5l1.6 2.6M17 3.5l-1.6 2.6M12 2.5v3"/>',
  },
  {
    id: 'xeno', href: 'xeno.html', button: 'open-xeno', name: 'Xenobiology lab',
    line: 'Grow a creature for any world, shaped by its gravity, light and air.',
    icon: '<path d="M9.5 3h5M10.5 3v5.6L5.2 17.8A2.2 2.2 0 0 0 7.1 21h9.8a2.2 2.2 0 0 0 1.9-3.2L13.5 8.6V3"/><path d="M7.4 14.5h9.2"/><circle cx="10.6" cy="17.6" r=".9"/><circle cx="13.8" cy="16.6" r=".6"/>',
  },
  {
    id: 'maru', href: 'maru.html', button: 'open-maru', name: 'Kobayashi Maru',
    line: 'The Academy’s no-win test: 381 aboard, and the Klingons coming.',
    icon: '<path d="M12 2.8c-2.4 5.2-4.6 11.6-6.2 18.4 1.9-2.4 4-3.6 6.2-3.6s4.3 1.2 6.2 3.6C16.6 14.4 14.4 8 12 2.8z"/>',
  },
  {
    id: 'directive', href: 'directive.html', button: null, name: 'The Prime Directive',
    line: 'A child on a world without warp calls for help. A board of inquiry grades what you do.',
    icon: '<path d="M12 3v17M5 20.5h14"/><path d="M4 7.5h16"/><path d="M6.5 7.5L4 13.5a2.6 2.6 0 0 0 5 0zM17.5 7.5L15 13.5a2.6 2.6 0 0 0 5 0z"/>',
  },
  {
    id: 'contact', href: 'contact.html', button: 'open-contact', name: 'First contact',
    line: 'An unknown ship hails you in a language made of stories.',
    icon: '<path d="M4.5 4.5h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4.5 4v-4h-1a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z"/><path d="M7.5 9l1.5 2.5L10.5 9M13 8.5v4M15.5 10.5h2"/>',
  },
  {
    id: 'missions', href: 'missions.html', button: 'open-missions', name: 'Long missions',
    line: 'Where the Voyagers and the other real ships are right now.',
    icon: '<path d="M4.6 9.6a8.2 8.2 0 0 0 9.8 9.8z"/><path d="M9.5 14.5l3-3"/><path d="M14.5 6.2a3.6 3.6 0 0 1 3.3 3.3M14.8 2.6a7.2 7.2 0 0 1 6.6 6.6"/>',
  },
  {
    id: 'astrometrics', href: 'astrometrics.html', button: null, name: 'Astrometrics',
    line: 'Every star on one wall by colour and true brightness, the Sun’s whole life, and the neighbourhood in 3D.',
    icon: '<path d="M4 3.5v16.5h16.5"/><circle cx="8" cy="7" r="1"/><circle cx="10.5" cy="10" r="1"/><circle cx="13.5" cy="13" r="1"/><circle cx="17" cy="16.5" r="1"/><circle cx="16.5" cy="7.5" r="1.4"/><circle cx="8.5" cy="16.5" r=".8"/>',
  },
  {
    id: 'temporal', href: 'temporal.html', button: null, name: 'Temporal observatory',
    line: 'Turn a dial of years and watch the real constellations come apart, 100,000 years either way.',
    icon: '<path d="M6.5 3h11M6.5 21h11"/><path d="M8 3c0 5.5 8 5.5 8 9s-8 3.5-8 9M16 3c0 5.5-8 5.5-8 9s8 3.5 8 9"/><path d="M10 18.5l2-1.5 2 1.5"/>',
  },
  {
    id: 'radio', href: 'radio.html', button: null, name: 'Subspace radio',
    line: 'Which real stars are hearing Earth’s broadcasts from 1969 tonight, and the messages in flight.',
    icon: '<path d="M12 21V11"/><circle cx="12" cy="9" r="1.6"/><path d="M8.6 12.4a4.8 4.8 0 0 1 0-6.8M15.4 5.6a4.8 4.8 0 0 1 0 6.8M5.8 15.2a8.8 8.8 0 0 1 0-12.4M18.2 2.8a8.8 8.8 0 0 1 0 12.4"/><path d="M8.5 21h7"/>',
  },
  {
    id: 'distress', href: 'distress.html', button: null, name: 'Distress call',
    line: 'Survivors describe their sky. Find their star on Earth’s real sky before their air runs out.',
    icon: '<path d="M12 3.5l1.5 3.2 3.5.4-2.6 2.4.7 3.5L12 11.3 8.9 13l.7-3.5L7 7.1l3.5-.4z"/><path d="M4.8 15.5a10 10 0 0 0 14.4 0M7.6 18.6a6.5 6.5 0 0 0 8.8 0"/><path d="M12 20.5v.01"/>',
  },
  {
    id: 'longway', href: 'longway.html', button: null, name: 'The long way home',
    line: 'Stranded 70,000 light years out: choose your warp and your stops, a quarter-year at a time.',
    icon: '<circle cx="5" cy="5" r="1.7"/><circle cx="19" cy="19" r="2.3"/><path d="M6.8 6.2c5.5.6 7.5 2.6 4.2 5.6s-1.6 5.6 5.4 6.2" stroke-dasharray="2 2.2"/>',
  },
  {
    id: 'engineering', href: 'engineering.html', button: null, name: 'Main engineering',
    line: 'Keep a warp core steady through a shift of orders, and see what each warp factor costs in antimatter.',
    icon: '<rect x="9" y="2.5" width="6" height="19" rx="2"/><path d="M6 7h12M6 12h12M6 17h12"/>',
  },
  {
    id: 'tonight', href: 'tonight.html', button: 'open-sky', name: 'Tonight’s sky',
    line: 'Hold your phone up and see which stars over your head Starfleet knows.',
    icon: '<path d="M2.5 19.5c3-2.4 6.2-3.6 9.5-3.6s6.5 1.2 9.5 3.6"/><path d="M12 3.2l1.1 2.7 2.7 1.1-2.7 1.1L12 10.8l-1.1-2.7-2.7-1.1 2.7-1.1z"/><path d="M18.4 9.2l.5 1.2 1.2.5-1.2.5-.5 1.2-.5-1.2-1.2-.5 1.2-.5zM5.6 8.8l.4.9.9.4-.9.4-.4.9-.4-.9-.9-.4.9-.4z"/>',
  },
  {
    id: 'warp', href: 'warp.html', button: 'open-scale', name: 'Warp scale',
    line: 'Race ships to the Moon, Vulcan, the galactic core and Andromeda.',
    icon: '<path d="M3 8h8M5 12h10M3 16h8"/><path d="M15 7l5 5-5 5"/>',
  },
  {
    id: 'shipyard', href: 'shipyard.html', button: null, name: 'The shipyard',
    line: 'Design starships of your own, fill Starfleet’s requisition of the day, and race them on the warp scale.',
    icon: '<path d="M2.5 4v16M21.5 4v16M2.5 20h19"/><ellipse cx="8.5" cy="10.5" rx="4.5" ry="1.6"/><path d="M10.5 12l2 2.5h2.5"/><rect x="12.5" y="6.5" width="7" height="2" rx="1"/><path d="M14.5 8.5l-1.5 3.5"/>',
  },
];

// The list as HTML. `base` goes in front of each page's name (the single-file copy points it at the live site) and
// `away` after it (that copy opens the rooms in a new tab).
export function roomList(base = '', away = '') {
  return `<ul class="rooms">${ROOMS.map(r => `<li><a href="${base}${r.href}"${away} data-room="${r.id}">`
    + `<span class="room-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${r.icon}</svg></span>`
    + `<span class="room-text"><b>${r.name}</b><span>${r.line}</span></span></a></li>`).join('')}</ul>`;
}

// What's new off the bridge since the last visit: the rooms not in `known`, the ids of those the bridge has already
// told of (none for a save from before it kept them, which is taken to know them all).
export const newRooms = known => (Array.isArray(known) ? ROOMS.filter(r => !known.includes(r.id)) : []);
// The line that says so, with a link to each: "New since your last visit: System view and Away team."
export function whatsNew(rooms, base = '', away = '') {
  const links = rooms.map(r => `<a href="${base}${r.href}"${away} data-room="${r.id}">${r.name.replace(/ /g, '\u00a0')}</a>`);
  const list = links.length > 1 ? `${links.slice(0, -1).join(', ')} and ${links[links.length - 1]}` : links[0] || '';
  return list ? `New since your last visit: ${list}.` : '';
}

// 5 April is First Contact Day: in 2063 Zefram Cochrane's Phoenix made Earth's first warp flight, and a Vulcan ship
// passing by came down to meet him (Star Trek: First Contact; Voyager's “Homestead” names the holiday). On that day,
// by the phone's own calendar, the bridge greets you with it in one line under where the ship is.
export const isFirstContactDay = (date = new Date()) => date.getMonth() === 3 && date.getDate() === 5;
export const firstContactDay = (base = '', away = '') =>
  `5 April, First Contact Day: in 2063 Zefram Cochrane flew the Phoenix to warp 1, and a passing Vulcan ship came down to meet him. <a href="${base}contact.html"${away}>First\u00a0contact</a>`;

// A count in words, for "all ten rooms": a room list is never long.
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
export const inWords = n => WORDS[n] ?? String(n);
