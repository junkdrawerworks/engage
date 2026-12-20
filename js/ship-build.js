// Builds the decks in 3D from the plan (js/ship-plan.js): floors, ceilings and walls from its squares and edges, the
// sliding doors, the lights and every room's furniture, and the consoles that open the rooms off the bridge. Needs
// three.js (the global THREE, from js/three.min.js). The screens, signs and the warp core's glow come from the room's
// script through `kit`, so this file draws no text.
import { DOOR, PLAN, wallSegments, plateAt, computerAt } from './ship-plan.js';

export const H = 3, DECK_STEP = 4; // ceiling height, and the distance from one deck's floor to the next

// Each kind of room: floor, wall, upper wall, skirting, stripe, ceiling, light.
const T = {
  corr: { f: '#474e59', w: '#cdd2d9', u: '#9ea7b3', b: '#2b3139', s: '#3fa9df', c: '#d9dde3', l: '#eaf6ff' },
  bridge: { f: '#1c2536', w: '#55617a', u: '#353f56', b: '#121824', s: '#ffb54a', c: '#273044', l: '#bcd8ff' },
  office: { f: '#5a4636', w: '#d8d2c8', u: '#a99d8d', b: '#3a2e25', s: '#c9873a', c: '#e7e2da', l: '#fff1dc' },
  brief: { f: '#2f3846', w: '#c4cad3', u: '#8e98a6', b: '#232a34', s: '#3fa9df', c: '#d4d9df', l: '#eef6ff' },
  lift: { f: '#30343b', w: '#8a929e', u: '#5d6570', b: '#1f2329', s: '#ffb54a', c: '#6b737e', l: '#ffe2b0' },
  comms: { f: '#262e3a', w: '#7d8899', u: '#4d5869', b: '#1a2029', s: '#86d8ff', c: '#3a4352', l: '#d8ecff' },
  lab: { f: '#3d4652', w: '#e3e7ec', u: '#b5bdc8', b: '#2a313a', s: '#36c3a8', c: '#eef1f4', l: '#f2fbff' },
  astro: { f: '#141a26', w: '#2c3546', u: '#1f2735', b: '#0d121b', s: '#86d8ff', c: '#1a2130', l: '#4fb6e6' },
  lounge: { f: '#4a3a30', w: '#cfc6ba', u: '#9b8f80', b: '#30261f', s: '#c9873a', c: '#ddd5ca', l: '#ffe9cc' },
  quarters: { f: '#6a5644', w: '#e2dcd2', u: '#b3a898', b: '#3e3329', s: '#9c7bd1', c: '#ece7df', l: '#fff0d8' },
  medbay: { f: '#c9d2da', w: '#eef2f5', u: '#c8d1d9', b: '#8a96a2', s: '#e5484d', c: '#f3f6f8', l: '#ffffff' },
  gym: { f: '#33393f', w: '#cdd2d6', u: '#9aa1a8', b: '#22272c', s: '#7bd14f', c: '#d8dcdf', l: '#f4fff0' },
  arbor: { f: '#5b4a35', w: '#c9d1bf', u: '#9aa58e', b: '#3b3124', s: '#6fae4a', c: '#dfe6d4', l: '#e6dcb8' },
  mess: { f: '#6b5240', w: '#dcd4c8', u: '#ab9e8c', b: '#3f3127', s: '#e0912f', c: '#e8e2d8', l: '#ffeccc' },
  eng: { f: '#262b31', w: '#59616b', u: '#3b424b', b: '#181c21', s: '#ff7a2f', c: '#30363e', l: '#ffcf9e' },
  cargo: { f: '#3b3f45', w: '#8d939a', u: '#666d75', b: '#26292d', s: '#f2c230', c: '#7c838b', l: '#fff6e0' },
  transporter: { f: '#2b3038', w: '#8f99a6', u: '#5f6976', b: '#1d2128', s: '#86d8ff', c: '#4a535f', l: '#e8f6ff' },
  fab: { f: '#3a3f46', w: '#b9c0c8', u: '#858e98', b: '#272b31', s: '#ff7a2f', c: '#c4cad1', l: '#fff2e2' },
};
// Each wall face in bands from the floor up: [from, to, colour, how much darker its foot is].
const BANDS = {
  wall: [[0, 0.14, 'b'], [0.14, 1.04, 'w', 0.78], [1.04, 1.12, 's'], [1.12, H - 0.45, 'w'], [H - 0.45, H, 'u']],
  win: [[0, 0.14, 'b'], [0.14, 0.62, 'w', 0.78], [2.78, H, 'u']],
  door: [[2.3, H - 0.45, 'w'], [H - 0.45, H, 'u']],
};
const DIRS = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const PLANE = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 }; // a plane's turn to face each way

export function buildShip(THREE, scene, kit) {
  const col = h => (h instanceof THREE.Color ? h : new THREE.Color(h));
  const HULL = col('#353c46');
  const MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
  const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });
  const GLASS = new THREE.MeshBasicMaterial({ color: '#9fd8ff', transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false });
  const lm = {}, bm = {};
  const LM = k => lm[k] || (lm[k] = new THREE.MeshLambertMaterial({ color: k }));
  const BM = k => bm[k] || (bm[k] = new THREE.MeshBasicMaterial({ color: k }));
  let seed = 20261205, seed2 = 20261208;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  // The cabins' things of their own draw from a generator of their own, so the ship's older random touches (the books
  // on the shelves, the crates in the cargo bay) stay where they were.
  const own = () => (seed2 = seed2 * 16807 % 2147483647) / 2147483647;

  // Quads and boxes gathered into one mesh per deck and material.
  class Acc {
    constructor() { this.p = []; this.n = []; this.c = []; }
    q(a, b, c, d, n, k) {
      let K = (Array.isArray(k) ? k : [k, k, k, k]).map(col), P = [a, b, c, d];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      if ((u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2] < 0) { P = [a, d, c, b]; K = [K[0], K[3], K[2], K[1]]; }
      for (const i of [0, 1, 2, 0, 2, 3]) { this.p.push(...P[i]); this.n.push(...n); this.c.push(K[i].r, K[i].g, K[i].b); }
    }
    box(x0, y0, z0, x1, y1, z1, k) {
      k = col(k);
      const s = k.clone().multiplyScalar(0.9);
      this.q([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], k);
      this.q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], s);
      this.q([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], s);
      this.q([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], s);
      this.q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], s);
    }
    // A round rod from p0 to p1 ([x, y, z] each), `r` across its middle, as `n` flat sides, its ends capped: a mug, a
    // telescope's tube and its legs.
    tube(p0, p1, r, n, k) {
      const ax = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], L = Math.hypot(...ax), u = ax.map(v => v / L);
      const t = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], c1 = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]], l1 = Math.hypot(...c1);
      const v1 = c1.map(v => v / l1), v2 = [u[1] * v1[2] - u[2] * v1[1], u[2] * v1[0] - u[0] * v1[2], u[0] * v1[1] - u[1] * v1[0]];
      const d = a => [0, 1, 2].map(i => v1[i] * Math.cos(a) + v2[i] * Math.sin(a)), at = (p, a) => [0, 1, 2].map(i => p[i] + d(a)[i] * r);
      for (let i = 0; i < n; i++) {
        const a0 = i * 2 * Math.PI / n, a1 = (i + 1) * 2 * Math.PI / n;
        this.q(at(p0, a0), at(p0, a1), at(p1, a1), at(p1, a0), d((a0 + a1) / 2), k);
        this.q(p1, at(p1, a0), at(p1, a1), p1, u, k);
        this.q(p0, at(p0, a1), at(p0, a0), p0, u.map(v => -v), k);
      }
    }
    mesh(m) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
      return new THREE.Mesh(g, m);
    }
  }

  const anims = [];
  // The things that move, as they are now, for a test: the warp core's pulse (0 to 1), and the time the pond's
  // shimmer and the corridors' status lights are drawn at (s). Each moves only while the room's script runs `anims`,
  // which it doesn't with Reduce motion.
  const motion = { core: 1, pond: 0, status: 0 };
  const flat = 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  // The arboretum's pond: its water's blue, a shade lighter and darker where three slow waves cross it, with glints of
  // light where they meet.
  const POND = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 } }, vertexShader: flat,
    fragmentShader: 'uniform float t; varying vec2 vU; void main(){ vec2 p = vU * vec2(16.1, 11.9); float w = (sin(p.x * 1.1 + p.y * 0.4 + t * 0.9) + sin(p.y * 1.3 - p.x * 0.5 - t * 0.7) + sin(p.x * 0.6 + p.y * 1.7 + t * 1.3)) / 3.0; float g = pow(max(0.0, w), 4.0); gl_FragColor = vec4(vec3(0.184, 0.498, 0.659) * (0.88 + 0.12 * w) + vec3(0.55, 0.8, 0.9) * g * 0.55, 1.0); }',
  });
  anims.push(dt => { motion.pond = POND.uniforms.t.value += dt; });
  // The corridors' status panels: ten lights by three on each, most cyan, some green, a few amber (two thirds, a quarter and one in fifteen), each brightening and
  // dimming on its own slow cycle (7 to 18 s), so a panel's pattern changes as you pass. `seed` sets a panel apart.
  const STATUS = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 } },
    vertexShader: 'attribute float seed; varying vec2 vU; varying float vS; void main(){ vU = uv; vS = seed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float t; varying vec2 vU; varying float vS; void main(){ vec2 g = vU * vec2(10.0, 3.0), c = floor(g), f = fract(g); float r = fract(sin(dot(c + vec2(vS * 3.1, vS * 1.7), vec2(12.9898, 78.233))) * 43758.5453); float sq = step(0.22, f.x) * step(f.x, 0.78) * step(0.3, f.y) * step(f.y, 0.7); float on = smoothstep(0.3, 0.7, 0.5 + 0.5 * sin(t * (0.35 + 0.5 * r) + r * 6.2832)); vec3 k = r < 0.66 ? vec3(0.53, 0.85, 1.0) : r < 0.93 ? vec3(0.37, 0.88, 0.63) : vec3(1.0, 0.71, 0.29); gl_FragColor = vec4(mix(vec3(0.043, 0.071, 0.133), k * (0.16 + 0.84 * on), sq), 1.0); }',
  });
  anims.push(dt => { motion.status = STATUS.uniforms.t.value += dt; });
  const decks = PLAN.map(dk => {
    const Y = -dk.di * DECK_STEP, A = new Acc(), E = new Acc(), G = new Acc(), grp = new THREE.Group();
    scene.add(grp);
    const { rooms, cell, doors } = dk;
    const cols = [], stations = [], status = [], steps = []; // steps: raised floors she steps up onto, { x, z, r, h }
    // The seats she can sit in: the captain's chair and the observation lounge's couches, each kept with where she sits
    // (its middle, and how far along it either way she may sit), the way it faces, her eye's height seated, the box it
    // stands in (solid) and its room; the captain's chair with the helm before it.
    const seats = [];
    // The screens that open a page of Engage that isn't a room off the bridge (the ready room's log opens the bridge's
    // captain's log), kept as the consoles are, with `screen`, what they show.
    const links = [];
    let holo = null; // astrometrics' star chart, a group the room's script fills
    // The small things on the tables and each cabin's thing of its own, for a test: { room, kind }.
    const props = [];
    let here = -1; // the room being furnished
    const link = (mesh, cx, cz, len, dir, id, y, screen) => links.push({ kind: 'link', id, x: cx, z: cz, dir, len, wall: true, y, room: cell(Math.floor(cx + DIRS[dir][0] * 0.6), Math.floor(cz + DIRS[dir][1] * 0.6)), mesh, screen });
    let liftPanel = null; // the lift's panel of decks, which a tap on a phone rides by
    let plateFace = null; // the deck plate's face, across the spine from the lift's doors
    // The status panels' lit faces, gathered into one mesh for the deck: each a quad with its own seed.
    const SP = { p: [], uv: [], s: [] };
    const P4 = (e, ya, yb) => (e.o === 'v'
      ? [[e.x, Y + ya, e.z], [e.x, Y + ya, e.z + 1], [e.x, Y + yb, e.z + 1], [e.x, Y + yb, e.z]]
      : [[e.x, Y + ya, e.z], [e.x + 1, Y + ya, e.z], [e.x + 1, Y + yb, e.z], [e.x, Y + yb, e.z]]);
    const face = (e, ri, n, kind) => {
      const t = T[rooms[ri].type];
      for (const [ya, yb, k, dk2 = 1] of BANDS[kind]) { const c = col(t[k]), b = c.clone().multiplyScalar(dk2); A.q(...P4(e, ya, yb), n, [b, b, c, c]); }
    };

    // Walls, windows and the hull outside them.
    for (const e of dk.edges) {
      const kind = e.dr ? 'door' : e.win ? 'win' : 'wall', nA = e.o === 'v' ? [-1, 0, 0] : [0, 0, -1], nB = [-nA[0], 0, -nA[2]];
      if (e.a >= 0) face(e, e.a, nA, kind);
      if (e.b >= 0) face(e, e.b, nB, kind);
      if (e.ext) {
        const n = e.a < 0 ? nA : nB;
        if (e.win) { A.q(...P4(e, -1, 0.62), n, HULL); A.q(...P4(e, 2.78, H), n, HULL); } else A.q(...P4(e, -1, H), n, HULL);
      }
      if (e.win) {
        G.q(...P4(e, 0.62, 2.78), nA, HULL);
        const s = e.a >= 0 ? -1 : 1;
        if (e.o === 'v') {
          A.box(Math.min(e.x, e.x + s * 0.18), Y + 0.58, e.z, Math.max(e.x, e.x + s * 0.18), Y + 0.62, e.z + 1, '#c8ced6');
          if (e.z % 2 === 0) A.box(e.x - 0.05, Y + 0.62, e.z - 0.04, e.x + 0.05, Y + 2.78, e.z + 0.04, '#2a3038');
        } else {
          A.box(e.x, Y + 0.58, Math.min(e.z, e.z + s * 0.18), e.x + 1, Y + 0.62, Math.max(e.z, e.z + s * 0.18), '#c8ced6');
          if (e.x % 2 === 0) A.box(e.x - 0.04, Y + 0.62, e.z - 0.05, e.x + 0.04, Y + 2.78, e.z + 0.05, '#2a3038');
        }
      }
    }
    // Floors with a tile check and shading into the corners, ceilings, and the hull above and below.
    for (let z = 0; z < dk.grid.length; z++) for (let x = 0; x < dk.grid[0].length; x++) {
      const ri = dk.grid[z][x];
      if (ri < 0) continue;
      const t = T[rooms[ri].type], fc = col(t.f), cc = col(t.c), tile = (x + z) % 2 ? 1 : 0.94;
      const C4 = [[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]];
      const ao = C4.map(([cx, cz]) => { let s = 0; for (const [dx, dz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) s += cell(cx + dx, cz + dz) === ri ? 1 : 0; return s / 4; });
      A.q(...C4.map(([a, b]) => [a, Y, b]), [0, 1, 0], ao.map(s => fc.clone().multiplyScalar((0.64 + 0.36 * s) * tile)));
      A.q(...C4.map(([a, b]) => [a, Y + H, b]), [0, -1, 0], ao.map(s => cc.clone().multiplyScalar(0.78 + 0.22 * s)));
      A.q(...C4.map(([a, b]) => [a, Y + H, b]), [0, 1, 0], HULL);
      A.q(...C4.map(([a, b]) => [a, Y - 1, b]), [0, -1, 0], HULL);
    }

    // ---------- The kit of parts ----------
    let RS = '#4fb8e8'; // the room's stripe colour, for the glow strips on its consoles
    const box = (x0, z0, x1, z1, ya, yb, k, solid = 1) => {
      const a = Math.min(x0, x1), b = Math.min(z0, z1), c = Math.max(x0, x1), d = Math.max(z0, z1);
      A.box(a, Y + ya, b, c, Y + yb, d, k);
      if (solid) cols.push([a, b, c, d]);
    };
    const cb = (cx, cz, w, d, ya, yb, k, solid = 1) => box(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2, ya, yb, k, solid);
    const glow = (cx, cz, w, d, ya, yb, k) => E.box(cx - w / 2, Y + ya, cz - d / 2, cx + w / 2, Y + yb, cz + d / 2, k);
    const add = (m, x, y, z) => { m.position.set(x, Y + y, z); grp.add(m); return m; };
    const plane = (cx, cy, cz, w, h, dir, mat, tilt = 0) => {
      const m = add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat), cx, cy, cz);
      m.rotation.order = 'YXZ'; m.rotation.y = PLANE[dir]; m.rotation.x = -tilt;
      return m;
    };
    // A screen `w` by `h` (m), drawn by the room's script at that shape (`kit.screen` and `kit.station` are given each
    // screen's width over its height, and its height).
    const scr = (cx, cy, cz, w, h, dir, kind, tilt = 0) => plane(cx, cy, cz, w, h, dir, kit.screen(kind, w / h, h), tilt);
    // A cylinder; solid, it stops her round its edge, not at the square round it.
    const cyl = (cx, cz, r, ya, yb, k, solid = 1, mat) => {
      const m = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, yb - ya, 24), mat || LM(k)), cx, (ya + yb) / 2, cz);
      if (solid) cols.push([cx - r, cz - r, cx + r, cz + r, r]);
      return m;
    };
    // A console: a desk with a strip on the operator's side and a screen tilted back. `dir` is the way the screen
    // faces, toward whoever stands at it. Only a console that opens a room (given its screen, `mat`) has its strip lit
    // bright in the room's colour; on the others it is that colour sunk most of the way into the desk's, so from across
    // a room the ones to walk up to stand out by their light.
    const con = (cx, cz, len, dir, kind, mat) => {
      const [fx, fz] = DIRS[dir], al = fx !== 0, w = al ? 0.62 : len, d = al ? len : 0.62;
      cb(cx, cz, w, d, 0, 0.86, '#2b323c');
      cb(cx, cz, w + 0.06, d + 0.06, 0.86, 0.92, '#3d4653', 0);
      glow(cx + fx * 0.32, cz + fz * 0.32, al ? 0.02 : len * 0.9, al ? len * 0.9 : 0.02, 0.5, 0.54, mat ? RS : col(RS).lerp(col('#2b323c'), 0.7));
      return plane(cx - fx * 0.04, 1.16, cz - fz * 0.04, len * 0.86, 0.43, dir, mat || kit.screen(kind, 2 * len, 0.43), 0.42);
    };
    // A console that opens one of the rooms off the bridge (its id in js/rooms.js; 'bridge' for the helm). Its
    // screen shows the room's picture and name. With `wall`, it is a screen on the wall at (cx, cz) and no desk.
    // Each is kept with its screen's width along the wall or desk (`len`), whether it's on a wall, how high its screen's
    // middle is (`y`, m above the deck), the room it stands in, and its screen, which a tap on a phone opens.
    const station = (cx, cz, len, dir, id, { wall = false, h = 0.9, y = 1.6 } = {}) => {
      const mesh = wall ? plane(cx, y, cz, len, h, dir, kit.station(id, len / h, h)) : con(cx, cz, len, dir, null, kit.station(id, 2 * len, 0.43));
      stations.push({ id, x: cx, z: cz, dir, len: wall ? len : len * 0.86, wall, y: wall ? y : 1.16, room: cell(Math.floor(cx + DIRS[dir][0] * 0.6), Math.floor(cz + DIRS[dir][1] * 0.6)), mesh });
    };
    // A chair facing `dir`: a seat on a post (solid) and a back behind it. The captain's (`big`) is wider, with arms; its
    // back is a dark shell with the chair's colour as a cushion on the seat side and a headrest above it in a dark rim,
    // and its seat has a cushion a shade lighter than the seat (from behind, its back was one flat board of the chair's
    // colour filling the view).
    const chair = (cx, cz, dir, k = '#3b4a63', big = 0) => {
      const [fx, fz] = DIRS[dir], s = big ? 0.72 : 0.5;
      // A part `u` m toward the chair's front from its middle, `w` across it and `d` front to back.
      const part = (u, w, d, ya, yb, c, solid = 0) => cb(cx + fx * u, cz + fz * u, fx ? d : w, fz ? d : w, ya, yb, c, solid);
      cb(cx, cz, 0.12, 0.12, 0, 0.42, '#22272e', 0);
      part(0, s, s, 0.42, 0.52, k, 1);
      if (!big) { part(0.04 - s / 2, s, 0.08, 0.52, 0.98, k); return; }
      const shell = '#232a36', back = 0.07 - s / 2, face = 0.14 - s / 2; // the shell 0.14 thick at the back, and its front
      part((face + s / 2 - 0.02) / 2, s - 0.1, s / 2 - face - 0.02, 0.52, 0.58, col(k).lerp(col('#ffffff'), 0.1));
      part(back, s, 0.14, 0.52, 1.16, shell);
      part(face + 0.005, 0.6, 0.05, 0.58, 1.1, k); // 3 cm proud of the shell, its other 2 cm in it
      part(back - 0.01, 0.16, 0.08, 1.14, 1.2, shell);
      part(back, 0.44, 0.14, 1.18, 1.38, shell);
      part(face + 0.005, 0.36, 0.05, 1.21, 1.35, k);
      for (const g of [-1, 1]) cb(cx + (fz ? g * (s / 2 + 0.06) : 0), cz + (fx ? g * (s / 2 + 0.06) : 0), fx ? s * 0.85 : 0.12, fz ? s * 0.85 : 0.12, 0.52, 0.68, '#262b31', 0);
    };
    const table = (cx, cz, w, d, k, h = 0.74) => { cb(cx, cz, w, d, h - 0.05, h, k); cb(cx, cz, 0.24, 0.24, 0, h - 0.05, '#2b3139', 0); };
    const stool = (cx, cz, k = '#2f343b') => cb(cx, cz, 0.36, 0.36, 0, 0.46, k);
    const couch = (x0, z0, x1, z1, dir, k) => {
      const [fx, fz] = DIRS[dir];
      box(x0, z0, x1, z1, 0, 0.44, k);
      if (fx) { const bx = fx > 0 ? Math.min(x0, x1) : Math.max(x0, x1); box(bx, z0, bx + fx * 0.22, z1, 0.44, 0.86, k, 0); }
      else { const bz = fz > 0 ? Math.min(z0, z1) : Math.max(z0, z1); box(x0, bz, x1, bz + fz * 0.22, 0.44, 0.86, k, 0); }
    };
    const plant = (cx, cz, s = 1) => {
      cyl(cx, cz, 0.24 * s, 0, 0.5 * s, '#7a6a5a');
      const m = add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.42 * s, 0), LM('#4f8a3c')), cx, 0.86 * s, cz);
      m.rotation.set(rnd() * 3, rnd() * 3, 0);
    };
    const shelf = (x0, z0, x1, z1, h, gen = rnd) => {
      box(x0, z0, x1, z1, 0, h, '#4a3f36');
      const along = Math.abs(x1 - x0) > Math.abs(z1 - z0), a0 = along ? Math.min(x0, x1) : Math.min(z0, z1);
      const n = Math.floor((along ? Math.abs(x1 - x0) : Math.abs(z1 - z0)) / 0.22);
      for (let lv = 0.35; lv < h - 0.25; lv += 0.45) for (let i = 0; i < n; i++) {
        if (gen() < 0.25) continue;
        const hh = 0.2 + gen() * 0.14, k = ['#8a3b2e', '#2e5a7a', '#c9a24a', '#3f6b4a', '#d8d2c8'][Math.floor(gen() * 5)], a = a0 + 0.05 + i * 0.22;
        if (along) box(a, Math.min(z0, z1) - 0.02, a + 0.18, Math.max(z0, z1) + 0.02, lv, lv + hh, k, 0);
        else box(Math.min(x0, x1) - 0.02, a, Math.max(x0, x1) + 0.02, a + 0.18, lv, lv + hh, k, 0);
      }
    };
    const bed = (x0, za, x1, zb, head) => {
      const z0 = Math.min(za, zb), z1 = Math.max(za, zb), fz = DIRS[head][1], hz = fz < 0 ? z0 : z1;
      box(x0, z0, x1, z1, 0, 0.34, '#4a3b30');
      box(x0 + 0.04, z0 + 0.04, x1 - 0.04, z1 - 0.04, 0.34, 0.5, '#e9e5dd', 0);
      box(x0, hz, x1, hz - fz * 0.08, 0, 1, '#4a3b30', 0);
      box(x0 + 0.15, hz - fz * 0.12, x1 - 0.15, hz - fz * 0.5, 0.5, 0.6, '#f4f1ea', 0);
      box(x0 + 0.02, hz - fz * 0.62, x1 - 0.02, fz < 0 ? z1 - 0.02 : z0 + 0.02, 0.5, 0.56, '#4b5f8f', 0);
    };
    // A status panel on a spine's wall at (cx, z), facing `nz` (1 toward +z): a dark housing 1.1 by 0.56 m and 4 cm proud
    // of the wall, its middle 1.58 m up, and in it a face of lights (STATUS) a little smaller.
    const statusPanel = (cx, z, nz) => {
      A.box(cx - 0.55, Y + 1.3, Math.min(z, z + nz * 0.04), cx + 0.55, Y + 1.86, Math.max(z, z + nz * 0.04), '#1b2129');
      const zf = z + nz * 0.041, a = [cx - nz * 0.5, Y + 1.33, zf], b = [cx + nz * 0.5, Y + 1.33, zf], c = [cx + nz * 0.5, Y + 1.83, zf], d = [cx - nz * 0.5, Y + 1.83, zf];
      const uv = { a: [0, 0], b: [1, 0], c: [1, 1], d: [0, 1] }, sd = (dk.di * 5 + status.length) * 0.37 + 0.1;
      for (const [k, q] of [['a', a], ['b', b], ['c', c], ['a', a], ['c', c], ['d', d]]) { SP.p.push(...q); SP.uv.push(...uv[k]); SP.s.push(sd); }
      status.push({ x: cx, z, faces: nz > 0 ? 'S' : 'N' });
    };
    // Small things on the tables: a PADD (Starfleet's hand-held tablet), a dark slab with its screen lit, lying `along`
    // x or z; a mug, with its handle to the east; on top of a surface `y` high.
    const padd = (cx, cz, y, along = 'z') => {
      const w = along === 'z' ? 0.13 : 0.19, d = along === 'z' ? 0.19 : 0.13;
      props.push({ room: here, kind: 'PADD' });
      cb(cx, cz, w, d, y, y + 0.012, '#1f252d', 0);
      glow(cx, cz, w - 0.024, d - 0.024, y + 0.0125, y + 0.0145, '#3d86b8');
    };
    const mug = (cx, cz, y, k) => {
      props.push({ room: here, kind: 'mug' });
      A.tube([cx, Y + y, cz], [cx, Y + y + 0.095, cz], 0.04, 10, k);
      A.box(cx + 0.038, Y + y + 0.025, cz - 0.008, cx + 0.066, Y + y + 0.075, cz + 0.008, k);
    };
    // Each cabin's one thing of its own, by whose it is (`who` in js/ship-plan.js); `zf` is the line of the cabin's
    // window wall and `s` the way into the room from it (+1 or -1 along z).
    const MINE = {
      // A three-level chess set on a stand, on a small table beside the bed.
      captain(r) {
        const cx = r.x + 0.9, cz = r.z + 2.3;
        table(cx, cz, 0.55, 0.55, '#5a4636', 0.62);
        cb(cx, cz, 0.03, 0.03, 0.62, 0.99, '#8a94a2', 0);
        [[0.7, -0.09], [0.82, 0], [0.94, 0.09]].forEach(([h, off], b) => {
          if (off) cb(cx, cz + off / 2, 0.012, Math.abs(off), h - 0.012, h, '#8a94a2', 0);
          for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) box(cx - 0.1 + i * 0.05, cz + off - 0.1 + j * 0.05, cx - 0.05 + i * 0.05, cz + off - 0.05 + j * 0.05, h, h + 0.008, (i + j) % 2 ? '#d8d2c8' : '#2f3846', 0);
          for (const [i, j, k] of [[0, b, '#f2efe8'], [3, 3 - b, '#1c2027'], [b + 1, 1, b % 2 ? '#1c2027' : '#f2efe8']]) cb(cx - 0.075 + i * 0.05, cz + off - 0.075 + j * 0.05, 0.016, 0.016, h + 0.008, h + 0.038, k, 0);
        });
      },
      // A model ship on a shelf on the wall by the desk: a long hull, a round fore section, and two nacelles on pylons.
      engineer(r) {
        const x = r.x + r.w - 0.15, z = r.z + 3.3, y = 1.45;
        box(r.x + r.w - 0.3, z - 0.6, r.x + r.w - 0.005, z + 0.6, y - 0.03, y, '#6b4f3a', 0);
        for (const dz of [-0.45, 0.45]) box(r.x + r.w - 0.06, z + dz - 0.02, r.x + r.w - 0.005, z + dz + 0.02, y - 0.16, y - 0.03, '#4a3f36', 0);
        cb(x, z, 0.06, 0.06, y, y + 0.012, '#2b3139', 0); cb(x, z, 0.01, 0.01, y + 0.012, y + 0.07, '#2b3139', 0);
        cb(x, z + 0.02, 0.05, 0.3, y + 0.07, y + 0.11, '#c8ced6', 0);
        A.tube([x, Y + y + 0.105, z - 0.21], [x, Y + y + 0.125, z - 0.21], 0.09, 14, '#d4d9df');
        for (const side of [-1, 1]) { cb(x + side * 0.06, z + 0.1, 0.06, 0.012, y + 0.1, y + 0.112, '#9aa3ae', 0); cb(x + side * 0.09, z + 0.1, 0.03, 0.22, y + 0.1, y + 0.13, '#b9c0c8', 0); }
      },
      // A case of books on the wall by the desk.
      doctor(r) { shelf(r.x + r.w - 0.4, r.z + 2.6, r.x + r.w - 0.05, r.z + 4, 1.8, own); },
      // A chart of the star she holds at, framed on the wall at the foot of the bed (drawn by the room's script).
      first(r) {
        box(r.x, r.z + 2.85, r.x + 0.025, r.z + 3.65, 1.27, 1.83, '#6b4f3a', 0);
        scr(r.x + 0.03, 1.55, r.z + 3.25, 0.7, 0.5, 'E', 'chart');
      },
      // A telescope on a tripod at the window, looking out.
      science(r, zf, s) {
        const x = r.x + 3.6, z = zf + s * 0.85, top = [x, Y + 1.05, z];
        for (let k = 0; k < 3; k++) { const a = k * 2 * Math.PI / 3 + 0.4; A.tube([x + Math.cos(a) * 0.3, Y, z + Math.sin(a) * 0.3], top, 0.014, 6, '#2b3139'); }
        cb(x, z, 0.08, 0.08, 1.02, 1.1, '#3b424b', 0);
        A.tube([x, Y + 1.12, z + s * 0.32], [x, Y + 1.5, z - s * 0.42], 0.065, 14, '#e6e8ec');
        A.tube([x, Y + 1.47, z - s * 0.38], [x, Y + 1.52, z - s * 0.47], 0.075, 14, '#2b3139');
        A.tube([x, Y + 1.105, z + s * 0.33], [x, Y + 1.13, z + s * 0.4], 0.02, 8, '#1c2027');
        cols.push([x - 0.32, z - 0.32, x + 0.32, z + 0.32, 0.32]);
      },
      // Made up for whoever comes aboard: towels folded at the foot of the bed, and a card.
      guest(r, zf, s) {
        const z = zf + s * 1.85;
        box(r.x + 0.4, z - 0.15, r.x + 0.8, z + 0.15, 0.56, 0.62, '#f2efe8', 0);
        box(r.x + 0.45, z - 0.12, r.x + 0.75, z + 0.12, 0.62, 0.67, '#9fc3d8', 0);
        box(r.x + 0.95, z - 0.06, r.x + 1.07, z - 0.03, 0.56, 0.64, '#e8dcc0', 0);
      },
    };
    const floorRing = (cx, cz, s, k) => { for (const [a, b, w, d] of [[cx, cz - s / 2, s + 0.04, 0.04], [cx, cz + s / 2, s + 0.04, 0.04], [cx - s / 2, cz, 0.04, s + 0.04], [cx + s / 2, cz, 0.04, s + 0.04]]) glow(a, b, w, d, 0, 0.008, k); };

    // ---------- Each kind of room ----------
    const F = {
      // A spine's posts along its walls and the beams across its ceiling, each stopping 1 cm short of the wall line: ending
      // on it, their ends flickered through the wall into the rooms beside.
      corr(r) {
        for (let x = r.x + 2; x < r.x + r.w - 1; x += 4) {
          const clear = z => !doors.some(d => d.o === 'h' && d.z === z && x > d.x - 1.7 && x < d.x + DOOR + 1.7);
          if (clear(r.z)) cb(x, r.z + 0.075, 0.34, 0.13, 0, H, '#9aa3ae');
          if (clear(r.z + r.d)) cb(x, r.z + r.d - 0.075, 0.34, 0.13, 0, H, '#9aa3ae');
          cb(x, r.z + r.d / 2, 0.3, r.d - 0.02, H - 0.2, H, '#a6aeb8', 0);
        }
        glow(r.x + r.w / 2, r.z + 0.34, r.w - 0.6, 0.04, 0.004, 0.012, RS);
        glow(r.x + r.w / 2, r.z + r.d - 0.34, r.w - 0.6, 0.04, 0.004, 0.012, RS);
        // A status panel in every other bay between the posts, on whichever wall is clear of a door's pockets (the walls
        // taken in turn where both are), and not in the bay across from the lift's doors, where the deck plate hangs.
        const bays = [], pockets = (z, a, b) => doors.some(d => d.o === 'h' && d.z === z && b > d.x - 1 && a < d.x + DOOR + 1);
        for (let c = r.x + 4; c + 0.6 < r.x + r.w - 0.3; c += 4) bays.push(c);
        const plate = plateAt(dk), comp = computerAt(dk); // and not where the computer's screen is
        let first = r.z, last = -2; // the wall tried first, and the last bay given a panel
        bays.forEach((c, k) => {
          if (k === last + 1) return;
          const z = [first, 2 * r.z + r.d - first].find(z => !pockets(z, c - 0.65, c + 0.65) && !(plate && plate.x === c && plate.z === z) && !(comp && comp.z === z && Math.abs(comp.x - c) < 1.4));
          if (z === undefined) return;
          statusPanel(c, z, z === r.z ? 1 : -1);
          last = k; first = 2 * r.z + r.d - z;
        });
        // The deck plate (plateAt in js/ship-plan.js): a dark housing 3.3 by 1.5 m and 3 cm proud of the wall, its middle
        // 1.65 m up, between the bay's posts and clear of every door's pockets, and in it the plate's face, which the room's
        // script draws from the plan (the deck, and which way each room lies). Not solid: she keeps 0.3 m off the wall.
        // Its back stands 2 mm off the wall's line, behind the wall's face on the room's side, not in it.
        if (plate) {
          const { x, z, nz } = plate;
          A.box(x - 1.65, Y + 0.9, Math.min(z + nz * 0.002, z + nz * 0.03), x + 1.65, Y + 2.4, Math.max(z + nz * 0.002, z + nz * 0.03), '#151b23');
          plateFace = scr(x, 1.65, z + nz * 0.031, 3.15, 1.4, nz > 0 ? 'S' : 'N', `plate${dk.di + 1}`);
        }
        // The ship's computer, beside the lift's doors (computerAt in js/ship-plan.js): a screen in a dark housing that
        // opens the computer to talk to (js/ship-mind.js).
        const cp = computerAt(dk);
        if (cp) {
          const { x, z, nz } = cp, dir = nz > 0 ? 'S' : 'N';
          A.box(x - 0.68, Y + 1.05, Math.min(z + nz * 0.002, z + nz * 0.03), x + 0.68, Y + 1.95, Math.max(z + nz * 0.002, z + nz * 0.03), '#151b23');
          link(scr(x, 1.5, z + nz * 0.031, 1.2, 0.75, dir, 'computer'), x, z + nz * 0.031, 1.2, dir, 'computer', 1.5, 'computer');
        }
      },
      bridge(r) {
        const x0 = r.x, z0 = r.z, cx = x0 + r.w / 2, cz = z0 + r.d / 2;
        const disc = add(new THREE.Mesh(new THREE.CircleGeometry(2.4, 48), LM('#25365c')), cx - 0.7, 0.012, cz);
        disc.rotation.x = -Math.PI / 2;
        chair(cx - 1, cz, 'E', '#2f4a7a', 1); chair(cx - 1.1, cz - 1.6, 'E'); chair(cx - 1.1, cz + 1.6, 'E');
        seats.push({ kind: 'seat', id: 'captain', x: cx - 1, z: cz, along: 0, dir: 'E', eye: 1.2, box: [cx - 1.36, cz - 0.36, cx - 0.64, cz + 0.36], room: r.i, helm: true });
        station(x0 + r.w - 1.6, cz - 1.5, 1.7, 'W', 'bridge'); chair(x0 + r.w - 2.45, cz - 1.5, 'E');
        con(x0 + r.w - 1.6, cz + 1.5, 1.7, 'W', 'sys'); chair(x0 + r.w - 2.45, cz + 1.5, 'E');
        // The science console on the port side opens the system view, and the navigation console to starboard, forward of
        // the captain's chair, the warp scale, as those rooms' headers say; her position is on the screen beside it.
        station(cx - 1.2, z0 + 1.2, 2.4, 'S', 'system'); con(cx + 1.8, z0 + 1.2, 2, 'S', 'map');
        con(cx - 1.2, z0 + r.d - 1.2, 2.4, 'N', 'nav'); station(cx + 1.8, z0 + r.d - 1.2, 2, 'N', 'warp');
        con(x0 + 0.42, z0 + 2.8, 2.6, 'E', 'sys'); con(x0 + 0.42, z0 + r.d - 2.8, 2.6, 'E', 'sci');
        // Her dedication plaque on the aft wall, just starboard of the door: a brass plate, its face drawn by the room's
        // script, clear of the door's pocket (to z 15) and the aft console (from 15.87).
        box(x0, cz + 2.08, x0 + 0.02, cz + 2.82, 1.405, 1.795, '#a8874a', 0);
        scr(x0 + 0.03, 1.6, cz + 2.45, 0.7, 0.35, 'E', 'plaque');
        cb(x0 + 1.75, (z0 + 1 + cz - 1.25) / 2, 0.07, cz - 1.25 - z0 - 1, 0, 1, '#8d97a6');
        cb(x0 + 1.75, (cz + 1.25 + z0 + r.d - 1) / 2, 0.07, z0 + r.d - 1 - cz - 1.25, 0, 1, '#8d97a6');
      },
      office(r) {
        const x0 = r.x, z0 = r.z, cx = x0 + r.w / 2;
        cb(cx, z0 + 2.6, 3.4, 2.4, 0, 0.012, '#6e4a36', 0);
        cb(cx, z0 + 2, 2.1, 0.9, 0.7, 0.76, '#6b4f3a');
        cb(cx - 0.85, z0 + 2, 0.3, 0.8, 0, 0.7, '#4a382b', 0); cb(cx + 0.85, z0 + 2, 0.3, 0.8, 0, 0.7, '#4a382b', 0);
        scr(cx, 1.03, z0 + 2.3, 0.9, 0.5, 'N', 'sys', 0.2);
        padd(cx - 0.65, z0 + 1.85, 0.76); padd(cx + 0.72, z0 + 1.8, 0.76, 'x');
        chair(cx, z0 + 1.15, 'S', '#5a3a2e'); chair(cx - 0.7, z0 + 3.15, 'N', '#6d6457'); chair(cx + 0.7, z0 + 3.15, 'N', '#6d6457');
        // The couch's end stands more than her width clear of the plant's round pot in the corner: in the 0.44 m gap there
        // was, the pot pushing her one way and the couch's end the other held her fast against the wall.
        couch(x0 + r.w - 0.85, z0 + 1.45, x0 + r.w - 0.05, z0 + 4.3, 'W', '#5c6a7a');
        link(scr(x0 + r.w - 0.04, 1.8, z0 + 2.75, 2.4, 1.2, 'W', 'log'), x0 + r.w - 0.04, z0 + 2.75, 2.4, 'W', 'log', 1.8, 'log');
        shelf(x0 + 0.05, z0 + 0.8, x0 + 0.45, z0 + 3.2, 2.1);
        station(x0 + 0.42, z0 + 4.4, 1.4, 'E', 'longway');
        plant(x0 + r.w - 0.5, z0 + 0.5, 1.1);
      },
      brief(r) {
        const x0 = r.x, z0 = r.z, cx = x0 + r.w / 2, cz = z0 + r.d / 2;
        cb(cx, cz, 6.4, 1.6, 0.7, 0.76, '#3a4656');
        cb(cx - 2, cz, 0.4, 0.9, 0, 0.7, '#262d37', 0); cb(cx + 2, cz, 0.4, 0.9, 0, 0.7, '#262d37', 0);
        glow(cx, cz, 5.6, 0.06, 0.76, 0.765, RS);
        padd(cx - 2.4, cz - 0.5, 0.76); padd(cx, cz + 0.5, 0.76); padd(cx + 1.2, cz - 0.5, 0.76); padd(cx + 2.4, cz + 0.5, 0.76);
        for (let i = 0; i < 5; i++) { const x = cx - 2.4 + i * 1.2; chair(x, cz - 1.2, 'S'); chair(x, cz + 1.2, 'N'); }
        chair(cx - 3.6, cz, 'E');
        cb(x0 + 0.04, cz, 0.06, 3.9, 0.62, 2.72, '#151b23', 0);
        station(x0 + 0.09, cz, 3.6, 'E', 'maru', { wall: true, h: 1.8, y: 1.67 });
        station(x0 + r.w - 0.42, cz, 2.2, 'W', 'directive');
      },
      lift(r) {
        const x0 = r.x, z0 = r.z, cx = x0 + r.w / 2, cz = z0 + r.d / 2;
        cb(cx, z0 + 0.06, 1.1, 0.12, 0.8, 2, '#20262e', 0);
        liftPanel = scr(cx, 1.4, z0 + 0.13, 0.9, 0.9, 'S', 'lift');
        cb(x0 + 0.05, cz, 0.06, 2.8, 1, 1.04, '#c9ced6', 0); cb(x0 + r.w - 0.05, cz, 0.06, 2.8, 1, 1.04, '#c9ced6', 0);
        floorRing(cx, cz, 2.4, RS);
      },
      comms(r) {
        const x0 = r.x, z0 = r.z, cx = x0 + r.w / 2;
        cb(cx, z0 + 0.04, 6.6, 0.08, 0.85, 2.65, '#121820', 0);
        scr(cx, 1.75, z0 + 0.09, 6.2, 1.55, 'S', 'comms');
        station(cx - 2, z0 + 2.3, 2.2, 'S', 'radio'); chair(cx - 2, z0 + 3.15, 'N');
        station(cx + 2, z0 + 2.3, 2.2, 'S', 'contact'); chair(cx + 2, z0 + 3.15, 'N');
        station(x0 + r.w - 0.42, z0 + 4.2, 1.8, 'W', 'distress');
        for (let k = 0; k < 3; k++) {
          const zz = z0 + 1 + k * 1.45;
          cb(x0 + 0.36, zz, 0.66, 1.3, 0, 2.15, '#1b2129');
          for (let j = 0; j < 8; j++) { const y = 0.3 + j * 0.22; glow(x0 + 0.7, zz - 0.4 + ((j * 7 + k * 3) % 5) * 0.2, 0.02, 0.1, y, y + 0.04, j % 3 ? '#86d8ff' : '#5fe0a0'); }
        }
      },
      lab(r) {
        const x0 = r.x, z0 = r.z, cx = x0 + r.w / 2;
        cb(cx, z0 + r.d - 0.4, r.w - 1.2, 0.7, 0, 0.92, '#d9dee4');
        for (let i = 0; i < 8; i++) cyl(x0 + 1.2 + i * 1.05, z0 + r.d - 0.4, 0.13, 0.92, 1.42, '', 0, BM(i % 3 ? '#6af0c0' : '#86d8ff'));
        cb(cx, z0 + 3.4, 3.4, 1.2, 0, 0.92, '#c7ced6');
        scr(cx, 0.93, z0 + 3.4, 1.6, 0.9, 'N', 'sci', Math.PI / 2);
        for (const s of [-1.2, 0, 1.2]) stool(cx + s, z0 + 2.45);
        station(x0 + 0.42, z0 + 3.4, 2, 'E', 'survey');
        station(x0 + r.w - 0.42, z0 + 3.4, 2, 'W', 'xeno');
      },
      astro(r) {
        const cx = r.x + r.w / 2, cz = r.z + r.d / 2;
        cyl(cx, cz, 1.3, 0, 0.24, '#1a2030');
        const ring = add(new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.035, 8, 64), BM('#86d8ff')), cx, 0.25, cz);
        ring.rotation.x = Math.PI / 2;
        // The star chart's hologram over the table, which the room's script fills from the captain's log (`holo`). It
        // was 1,112 random points: as many numbers are still drawn from the generator here, so the ship's other random
        // touches (the books on the shelves, the crates in the cargo bay) stay where they were.
        const hg = new THREE.Group();
        add(hg, cx, 1.65, cz);
        holo = hg;
        for (let i = 0; i < 1112 * 3; i++) rnd();
        add(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.15, 1.4, 40, 1, true), new THREE.MeshBasicMaterial({ color: '#86d8ff', transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })), cx, 0.95, cz);
        anims.push(dt => { hg.rotation.y += dt * 0.12; });
        station(cx, r.z + r.d - 0.5, 2.6, 'N', 'astrometrics');
        station(r.x + 0.42, cz, 2.2, 'E', 'temporal');
        station(r.x + r.w - 0.42, cz, 2.2, 'W', 'missions');
      },
      lounge(r) {
        const z1 = r.z + r.d;
        for (let k = 0; k < 3; k++) {
          const xs = r.x + 2.1 + k * 4.1;
          couch(xs, z1 - 2.95, xs + 3, z1 - 2.2, 'S', '#7a5a48'); cb(xs + 1.5, z1 - 1.45, 1.6, 0.6, 0, 0.4, '#3b2f27');
          seats.push({ kind: 'seat', id: `lounge-${k + 1}`, x: xs + 1.5, z: z1 - 2.5, along: 1, dir: 'S', eye: 1.12, box: [xs, z1 - 2.95, xs + 3, z1 - 2.2], room: r.i });
        }
        cb(r.x + r.w - 2.4, r.z + 0.4, 4, 0.7, 0, 1.05, '#5a463a');
        cb(r.x + r.w - 2.4, r.z + 0.4, 4.1, 0.8, 1.05, 1.1, '#d8c9b2', 0);
        glow(r.x + r.w - 2.4, r.z + 0.76, 3.9, 0.02, 0.2, 0.24, RS);
        for (let i = 0; i < 4; i++) stool(r.x + r.w - 3.9 + i, r.z + 1.25, '#3a2f28');
        mug(r.x + r.w - 3.6, r.z + 0.55, 1.1, '#e8e4dc'); mug(r.x + r.w - 1.9, r.z + 0.6, 1.1, '#3f5f8f');
        station(r.x + 0.42, r.z + 4.4, 1.4, 'E', 'tonight');
        plant(r.x + r.w - 0.55, z1 - 0.55, 1.2);
      },
      quarters(r) {
        const winN = cell(r.x, r.z - 1) < 0, zf = winN ? r.z : r.z + r.d, s = winN ? 1 : -1, zd = winN ? r.z + r.d : r.z;
        bed(r.x + 0.05, zf + s * 0.08, r.x + 1.5, zf + s * 2.2, winN ? 'N' : 'S');
        box(r.x + r.w - 0.7, zf + s * 0.85, r.x + r.w - 0.05, zf + s * 2.15, 0.7, 0.76, '#7a6450');
        // The desk's screen: the captain's shows the service record; a crew cabin's her name, off duty, and the log's last
        // stardate.
        if (r.who === 'captain') scr(r.x + r.w - 0.12, 1.1, zf + s * 1.5, 0.6, 0.36, 'W', 'record');
        else { const who = r.who || 'guest'; link(scr(r.x + r.w - 0.12, 1.1, zf + s * 1.5, 0.6, 0.36, 'W', `cabin:${who}`), r.x + r.w - 0.12, zf + s * 1.5, 0.6, 'W', 'crewlog', 1.1, `cabin:${who}`); links[links.length - 1].who = who; }
        chair(r.x + r.w - 1.1, zf + s * 1.5, 'E', '#5d4f78');
        box(r.x + 0.05, zd - s * 0.05, r.x + 0.65, zd - s * 0.65, 0, 2, '#b9ad9c');
        cb(r.x + r.w / 2 + 0.3, r.z + r.d / 2, 1.8, 1.3, 0, 0.012, '#6a5a8a', 0);
        if (r.w >= 6) shelf(r.x + r.w - 0.45, zd - s * 0.9, r.x + r.w - 0.05, zd - s * 2.4, 1.6);
        if (MINE[r.who]) { MINE[r.who](r, zf, s); props.push({ room: r.i, kind: { captain: 'chess set', engineer: 'model ship', doctor: 'books', first: 'chart', science: 'telescope', guest: 'towels' }[r.who] }); }
      },
      medbay(r) {
        const x0 = r.x, z0 = r.z;
        for (const k of [0, 1, 2]) {
          const x = x0 + 2 + k * 3;
          cb(x, z0 + 1.6, 0.95, 2.05, 0, 0.6, '#cfd6dd'); cb(x, z0 + 1.65, 0.82, 1.85, 0.6, 0.7, '#9fc3d8', 0);
          glow(x, z0 + 2.64, 0.9, 0.02, 0.28, 0.32, RS);
          cb(x, z0 + 0.05, 0.9, 0.1, 1.25, 2.05, '#1a2129', 0); scr(x, 1.65, z0 + 0.11, 0.76, 0.46, 'S', `bed${k + 1}`);
        }
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.42, 0.08, 32), BM('#ffffff')), x0 + 5, 2.45, z0 + 1.6);
        cb(x0 + 5, z0 + 1.6, 0.06, 0.06, 2.49, H, '#9aa6b1', 0);
        cb(x0 + r.w - 0.3, z0 + 3.4, 0.55, 3.4, 0, 2, '#e9edf0'); glow(x0 + r.w - 0.58, z0 + 3.4, 0.02, 3.3, 1.1, 1.16, RS);
        table(x0 + 1.4, z0 + 5.4, 1.6, 0.8, '#bfc8d0'); link(scr(x0 + 1.4, 1, z0 + 5.6, 0.7, 0.4, 'N', 'med', 0.25), x0 + 1.4, z0 + 5.6, 0.7, 'N', 'crewlog', 1, 'med'); links[links.length - 1].who = 'doctor'; chair(x0 + 1.4, z0 + 4.6, 'S', '#4d6a86');
      },
      gym(r) {
        const x0 = r.x, z0 = r.z;
        for (const x of [x0 + 1.4, x0 + 3.2]) {
          cb(x, z0 + 1.9, 0.85, 1.9, 0, 0.2, '#24292e'); glow(x, z0 + 1.9, 0.6, 1.7, 0.2, 0.205, '#2f3a44');
          cb(x, z0 + 0.8, 0.85, 0.1, 0.2, 1.25, '#59626d', 0); glow(x, z0 + 0.86, 0.5, 0.02, 1, 1.2, RS);
        }
        cb(x0 + r.w - 0.35, z0 + 2.6, 0.5, 2.6, 0, 1.45, '#3c434b');
        for (let i = 0; i < 5; i++) cyl(x0 + r.w - 0.62, z0 + 1.6 + i * 0.5, 0.17, 0.9, 0.95, '#1d2125', 0);
        cb(x0 + 5.4, z0 + 3.9, 1.5, 0.42, 0, 0.46, '#4a5560'); cb(x0 + 2.3, z0 + 4.4, 3, 1.5, 0, 0.03, '#3f6b3a', 0);
        // A towel over the bench's end.
        props.push({ room: r.i, kind: 'towel' });
        box(x0 + 5.75, z0 + 3.66, x0 + 6.1, z0 + 4.14, 0.46, 0.475, '#e3eeec', 0);
        for (const z of [z0 + 3.66, z0 + 4.125]) box(x0 + 5.75, z, x0 + 6.1, z + 0.015, 0.22, 0.46, '#e3eeec', 0);
        cb(x0 + 0.03, z0 + 3.2, 0.04, 3.6, 0.3, 2.3, '#9fb7c9', 0);
      },
      arbor(r) {
        const x0 = r.x, z0 = r.z, cx = x0 + r.w / 2;
        for (const [bx, bz] of [[x0 + 2.4, z0 + 3], [x0 + r.w - 2.4, z0 + 3], [x0 + 2.4, z0 + 6], [x0 + r.w - 2.4, z0 + 6]]) {
          cb(bx, bz, 3.2, 1.5, 0, 0.55, '#7a5a3c'); cb(bx, bz, 3, 1.3, 0.55, 0.6, '#3e2c1f', 0);
          for (let i = 0; i < 3; i++) { const m = add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.32 + rnd() * 0.2, 0), LM(['#4f8a3c', '#6aa84f', '#3d7a4a'][i])), bx - 1 + i, 0.85 + rnd() * 0.15, bz + (rnd() - 0.5) * 0.4); m.rotation.set(rnd() * 3, rnd() * 3, 0); }
        }
        // Three trees, each crown kept a little inside the room's walls over its trunk: the one by the spine's wall reached
        // 5 cm through it into the spine, and the one by the starboard windows 30 cm out through them.
        for (const [tx, tz] of [[x0 + 1, z0 + 0.9], [x0 + r.w - 1, z0 + 0.9], [cx, z0 + r.d - 0.6]]) {
          cyl(tx, tz, 0.13, 0, 1.6, '#6b4a2e');
          const c = add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 0), LM('#3f7f3a')), tx, 2, Math.min(Math.max(tz, z0 + 1), z0 + r.d - 1));
          c.rotation.y = rnd() * 3;
        }
        cb(cx, z0 + 4.5, 2.6, 2, 0, 0.28, '#5f6c70'); cb(cx, z0 + 6.4, 2.2, 0.45, 0, 0.45, '#8a6a48');
        plane(cx, 0.285, z0 + 4.5, 2.3, 1.7, 'S', POND, Math.PI / 2); // the pond, which shimmers
      },
      mess(r) {
        const x0 = r.x, z0 = r.z;
        cb(x0 + r.w - 2.6, z0 + 0.4, 4.6, 0.7, 0, 1, '#cfc6b8'); cb(x0 + r.w - 2.6, z0 + 0.4, 4.7, 0.8, 1, 1.05, '#ece7df', 0);
        glow(x0 + r.w - 2.6, z0 + 0.04, 3.2, 0.04, 1.2, 2.1, '#ffb35a');
        // The tables stand a metre east of where they stood, so there is room to read the board on the west wall: Starfleet's
        // order of the day, which opens where to carry it out.
        for (const tx of [x0 + 3.2, x0 + 6.4, x0 + 9.6]) for (const tz of [z0 + 3.6, z0 + 6.2]) { table(tx, tz, 1.15, 1.15, '#7a5b44'); for (const [a, b] of [[-0.9, 0], [0.9, 0], [0, -0.9], [0, 0.9]]) stool(tx + a, tz + b); }
        for (const [x, z, k] of [[3.0, 3.45, '#e8e4dc'], [6.6, 6.35, '#c9873a'], [9.4, 3.8, '#3f5f8f'], [6.2, 3.5, '#e8e4dc']]) mug(x0 + x, z0 + z, 0.74, k);
        cb(x0 + 0.03, z0 + 4.9, 0.06, 2.56, 0.97, 2.33, '#151b23', 0);
        link(scr(x0 + 0.07, 1.65, z0 + 4.9, 2.4, 1.2, 'E', 'orders'), x0 + 0.07, z0 + 4.9, 2.4, 'E', 'orders', 1.65, 'orders');
        cb(x0 + 0.3, z0 + 1.6, 0.45, 0.8, 0, 1.4, '#9aa3ad'); glow(x0 + 0.53, z0 + 1.6, 0.02, 0.5, 0.9, 1.2, RS);
      },
      eng(r) {
        const x0 = r.x, z0 = r.z, cx = x0 + r.w / 2, cz = z0 + r.d / 2;
        cyl(cx, cz, 1.2, 0, 0.3, '#2a3038', 0); cyl(cx, cz, 1.2, H - 0.3, H, '#2a3038', 0);
        // The core pulses slowly: its column, its plasma and its glass brighten and dim together, by kit.pulse (0 at
        // its dimmest, 1 at its brightest, in time with the engine room's throb). Held still, it glows at its brightest,
        // as it did before it pulsed.
        const column = new THREE.MeshBasicMaterial({ color: '#e6f4ff' }), white = column.color.clone();
        const plasma = new THREE.MeshBasicMaterial({ map: kit.plasma, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
        const glass = new THREE.MeshBasicMaterial({ color: '#86d8ff', transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, H - 0.6, 16), column), cx, H / 2, cz);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, H - 0.6, 32, 1, true), plasma), cx, H / 2, cz);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, H - 0.6, 32, 1, true), glass), cx, H / 2, cz);
        motion.core = 1;
        anims.push(() => { const k = motion.core = kit.pulse(); column.color.copy(white).multiplyScalar(0.62 + 0.38 * k); plasma.opacity = 0.45 + 0.55 * k; glass.opacity = 0.05 + 0.05 * k; });
        for (const y of [0.7, 1.5, 2.3]) { const t = add(new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.04, 8, 48), LM('#8a94a2')), cx, y, cz); t.rotation.x = Math.PI / 2; }
        const rail = add(new THREE.Mesh(new THREE.TorusGeometry(2, 0.04, 8, 64), LM('#c9a35a')), cx, 1, cz);
        rail.rotation.x = Math.PI / 2;
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; cyl(cx + Math.cos(a) * 2, cz + Math.sin(a) * 2, 0.035, 0, 1, '#8a7a5a', 0); }
        cols.push([cx - 2.05, cz - 2.05, cx + 2.05, cz + 2.05, 2.05]); // the rail, round
        // A round line on the floor round the round core and its rail (a square one read wrong).
        const line = add(new THREE.Mesh(new THREE.RingGeometry(2.3, 2.36, 96), BM(RS)), cx, 0.008, cz);
        line.rotation.x = -Math.PI / 2;
        cb(x0 + 3.4, z0 + 3.6, 2.6, 1.4, 0, 0.9, '#2b323c'); scr(x0 + 3.4, 0.91, z0 + 3.6, 2.3, 1.15, 'S', 'map', Math.PI / 2);
        station(cx, z0 + 0.42, 3, 'S', 'engineering'); con(cx + 4.5, z0 + 0.42, 2.4, 'S', 'sys');
        con(x0 + r.w - 0.42, cz - 3, 3, 'W', 'nav'); con(x0 + r.w - 0.42, cz + 3, 3, 'W', 'sys');
        con(cx, z0 + r.d - 0.42, 3, 'N', 'sci'); con(cx - 4, z0 + r.d - 0.42, 2.4, 'N', 'nav');
        for (const [a, b] of [[x0 + 1.2, z0 + 1.4], [x0 + r.w - 0.8, z0 + 1.4], [x0 + 1.2, z0 + r.d - 1.4], [x0 + r.w - 0.8, z0 + r.d - 1.4]]) cyl(a, b, 0.55, 0, 2.6, '#6c7682');
        cb(cx, z0 + 1.3, r.w - 0.4, 0.22, H - 0.38, H - 0.16, '#7b6a52', 0); cb(cx, z0 + r.d - 1.3, r.w - 0.4, 0.22, H - 0.38, H - 0.16, '#7b6a52', 0);
        anims.push(dt => { kit.plasma.offset.y -= dt * 0.45; });
      },
      cargo(r) {
        const x0 = r.x, z0 = r.z, K = ['#5f6b78', '#7d6a4f', '#b8952a', '#4f6d5e'];
        for (let ix = 0; ix < 8; ix++) for (const zz of [z0 + r.d - 0.75, z0 + r.d - 2.05]) {
          if (rnd() < 0.18) continue;
          const x = x0 + 1 + ix * 1.5, n = rnd() < 0.5 ? 2 : 1;
          for (let l = 0; l < n; l++) { cb(x, zz, 1.1, 1.1, l * 1.12, l * 1.12 + 1.1, K[Math.floor(rnd() * 4)], l === 0); cb(x, zz, 1.12, 1.12, l * 1.12 + 0.45, l * 1.12 + 0.6, '#e3ddcf', 0); }
        }
        cb(x0 + 0.75, z0 + 1.2, 1.1, 1.1, 0, 1.1, K[0]); cb(x0 + 0.75, z0 + 2.5, 1.1, 1.1, 0, 1.1, K[3]);
        cb(x0 + r.w / 2, z0 + r.d - 3, r.w - 0.8, 0.08, 0, 0.008, '#d9b23a', 0);
        floorRing(x0 + r.w - 2.4, z0 + 2.4, 2.4, RS);
      },
      transporter(r) {
        const x0 = r.x, z0 = r.z, cx = x0 + r.w / 2, pz = z0 + 2.2;
        // The platform is a raised floor she steps up onto, to stand on a pad (it was a solid square she stopped short of),
        // and beam down from (`kind: 'pad'`).
        cyl(cx, pz, 2, 0, 0.22, '#3a4250', 0);
        steps.push({ kind: 'pad', id: 'pad', x: cx, z: pz, r: 2, h: 0.22, room: r.i });
        const edge = add(new THREE.Mesh(new THREE.TorusGeometry(2, 0.04, 8, 64), BM('#86d8ff')), cx, 0.23, pz);
        edge.rotation.x = Math.PI / 2;
        const padMat = new THREE.MeshBasicMaterial({ color: '#9fe4ff' });
        for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6; cyl(cx + Math.cos(a) * 1.15, pz + Math.sin(a) * 1.15, 0.38, 0.22, 0.25, '', 0, padMat); }
        cyl(cx, pz, 2, H - 0.25, H, '#2a3038', 0);
        const above = add(new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.05, 8, 64), BM('#86d8ff')), cx, H - 0.27, pz);
        above.rotation.x = Math.PI / 2;
        anims.push((dt, t) => { padMat.color.setHSL(0.54, 0.9, 0.62 + 0.1 * Math.sin(t * 2.2)); });
        station(cx, z0 + 4.7, 2.2, 'S', 'away');
        for (let k = 0; k < 3; k++) cb(x0 + 0.35, z0 + 1.4 + k * 1.1, 0.6, 0.9, 0, 2, '#9aa3ad');
        cb(x0 + r.w - 0.35, z0 + 2.2, 0.6, 2.4, 0, 1.1, '#6c7682');
      },
      fab(r) {
        const x0 = r.x, z0 = r.z;
        for (const x of [x0 + 2.2, x0 + r.w - 2.2]) { cb(x, z0 + 0.75, 2.1, 1.3, 0, 2.1, '#c3cad2'); glow(x, z0 + 1.41, 1.3, 0.02, 0.85, 1.65, '#ffb36b'); scr(x + 0.85, 1.35, z0 + 1.42, 0.3, 0.4, 'S', 'print'); }
        station(x0 + r.w / 2, z0 + 3.4, 2.4, 'S', 'shipyard');
        // The drafting table's screen on the west wall: ships designed from a description (js/ship-mind.js).
        link(scr(x0 + 0.06, 1.5, z0 + 3, 1.6, 0.9, 'E', 'drafting'), x0 + 0.06, z0 + 3, 1.6, 'E', 'drafting', 1.5, 'drafting');
        shelf(x0 + r.w - 0.45, z0 + 2.4, x0 + r.w - 0.05, z0 + 5.4, 2);
      },
    };

    // Doors: pockets the panels slide into, the panels with a lit seam, and over each on the corridor side a sign. The
    // pockets run from 1 to 2 m either side of the door's middle; each jamb's lit strip stands just in front of its
    // pocket (0.98 to 1 m) and each panel, open, just in front of that (`travel`), so no two faces share a plane, where
    // the two would flicker against each other as you walk. Each panel's seam stops just short of its end for the same
    // reason. Each pocket is solid as one box 0.24 m deep across the wall, and drawn as two halves: the corridor's in the
    // doors' grey, the room's in the room's own wall (its skirting, wall, stripe and upper wall), so a cabin's cream wall
    // runs on round its door rather than standing a dark grey slab either side of it.
    for (const dr of doors) {
      const v = dr.o === 'v', { cx, cz } = dr, room = rooms[dr.room], t = T[room.type], acc = t.s;
      dr.ax = v ? 'z' : 'x'; dr.open = 0; dr.tgt = 0; dr.travel = 0.97; dr.came = -Infinity; dr.hold = -Infinity;
      for (const s of [-1, 1]) {
        const lo = Math.min(s, 2 * s), hi = Math.max(s, 2 * s), cor = dr.side * 0.12; // along the line; the corridor's side
        // A slab of the pocket from `a` to `b` across the line (+ toward x or z), `ya` to `yb` high: drawn to 1 cm short
        // of its far end, which can lie on the line of a wall across it (at a spine's end, and between two cabins), where
        // the two faces flickered in that room's corner.
        const [l0, l1] = s < 0 ? [lo + 0.01, hi] : [lo, hi - 0.01];
        const slab = (a, b, ya, yb, k) => (v ? A.box(cx + Math.min(a, b), Y + ya, cz + l0, cx + Math.max(a, b), Y + yb, cz + l1, k)
          : A.box(cx + l0, Y + ya, cz + Math.min(a, b), cx + l1, Y + yb, cz + Math.max(a, b), k));
        slab(0, cor, 0, H, '#5b6470');
        for (const [ya, yb, k] of BANDS.wall) slab(0, -cor, ya, yb, t[k]);
        cols.push(v ? [cx - 0.12, cz + lo, cx + 0.12, cz + hi] : [cx + lo, cz - 0.12, cx + hi, cz + 0.12]);
        glow(v ? cx : cx + s * 0.99, v ? cz + s * 0.99 : cz, v ? 0.26 : 0.02, v ? 0.02 : 0.26, 0, 2.3, acc);
      }
      dr.p = [-1, 1].map(s => {
        const m = add(new THREE.Mesh(new THREE.BoxGeometry(v ? 0.1 : 1, 2.3, v ? 1 : 0.1), LM('#8b95a2')), v ? cx : cx + s * 0.5, 1.15, v ? cz + s * 0.5 : cz);
        const seam = new THREE.Mesh(new THREE.BoxGeometry(v ? 0.12 : 0.03, 2.1, v ? 0.03 : 0.12), BM(acc));
        seam.position.set(v ? 0 : -s * 0.48, 0, v ? -s * 0.48 : 0);
        m.add(seam);
        return m;
      });
      dr.base = dr.p.map(m => m.position[dr.ax]);
      const sign = add(new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.375), kit.sign(room.no, room.name)), cx + (v ? dr.side * 0.03 : 0), H - 0.36, cz + (v ? 0 : dr.side * 0.03));
      sign.rotation.y = v ? (dr.side < 0 ? -Math.PI / 2 : Math.PI / 2) : (dr.side < 0 ? Math.PI : 0);
    }
    // Lights, then each room's furniture. Each ceiling light is a fitting: its panel 1 cm under the ceiling in a rim 4 cm
    // wide and 4.5 cm deep, a shade of the ceiling's own colour darker, so it reads as a light and not as a hole cut in
    // the ceiling. On a dark ceiling (the bridge's, communications', astrometrics', main engineering's and the
    // transporter room's) a darker rim was lost against it, so there the rim is lighter than the ceiling, like brushed
    // metal (a third of the way from the ceiling's colour to a metal grey), and the panel's colour is softened a fifth
    // of the way toward the ceiling's. The bridge has a ring of strip lights round the command area in place of a grid
    // of squares, and the arboretum six framed skylights in a warmer light in place of one slab. Each fitting is kept
    // for a test (`lights`).
    const lights = [], METAL = col('#9aa3ad');
    for (const r of rooms) {
      const t = T[r.type], cc = col(t.c), dark = cc.r * 0.2126 + cc.g * 0.7152 + cc.b * 0.0722 < 0.35;
      const L = col(t.l).lerp(cc, dark ? 0.2 : 0), y = Y + H - 0.01, yb = Y + H - 0.045;
      const rimK = dark ? cc.clone().lerp(METAL, 0.35) : cc.clone().multiplyScalar(0.55);
      const edge = { rimColor: `#${rimK.getHexString()}`, ceiling: `#${cc.getHexString()}` };
      RS = t.s; here = r.i;
      const down = [0, -1, 0];
      // A panel from (x0, z0) to (x1, z1) in its rim (`rw` wide, 4 cm unless said).
      const pan = (x0, z0, x1, z1, k = L, kind = 'panel', rw = 0.04) => {
        E.q([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], down, k);
        A.box(x0 - rw, yb, z0 - rw, x1 + rw, Y + H, z0, rimK); A.box(x0 - rw, yb, z1, x1 + rw, Y + H, z1 + rw, rimK);
        A.box(x0 - rw, yb, z0, x0, Y + H, z1, rimK); A.box(x1, yb, z0, x1 + rw, Y + H, z1, rimK);
        lights.push({ room: r.i, kind, rim: rw, color: `#${k.getHexString()}`, ...edge, at: [x0, z0, x1, z1] });
      };
      if (r.type === 'corr') pan(r.x + 0.6, r.z + r.d / 2 - 0.2, r.x + r.w - 0.6, r.z + r.d / 2 + 0.2, L, 'strip');
      else if (r.type === 'arbor') {
        // Six skylights, three by two, over the beds and the pond: 0.2 m mullions between them and a frame round them,
        // where the room had one 9 x 5 m slab of cream.
        const x0 = r.x + 1.5, z0 = r.z + 1.5, x1 = r.x + r.w - 1.5, z1 = r.z + r.d - 1.5, m = 0.2, sw = (x1 - x0 - 2 * m) / 3, sd = (z1 - z0 - m) / 2;
        const warm = L.clone().lerp(col('#ffd98a'), 0.3);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) pan(x0 + i * (sw + m), z0 + j * (sd + m), x0 + i * (sw + m) + sw, z0 + j * (sd + m) + sd, warm, 'skylight', m / 2);
      } else if (r.type === 'astro') { pan(r.x + 0.3, r.z + 0.3, r.x + r.w - 0.3, r.z + 0.42, L, 'strip'); pan(r.x + 0.3, r.z + r.d - 0.42, r.x + r.w - 0.3, r.z + r.d - 0.3, L, 'strip'); }
      else if (r.type === 'bridge') {
        // A ring of strip lights over the command area's disc (2.4 m across its middle, 0.7 m aft of the room's), in a
        // channel 4 cm wide either side of it, in 48 straight pieces.
        const cx = r.x + r.w / 2 - 0.7, cz = r.z + r.d / 2, r0 = 2.52, r1 = 2.66, N = 48;
        const at = (rr, a, h) => [cx + rr * Math.cos(a), h, cz + rr * Math.sin(a)];
        for (let k = 0; k < N; k++) {
          const a = k * 2 * Math.PI / N, b = (k + 1) * 2 * Math.PI / N;
          E.q(at(r0, a, y), at(r1, a, y), at(r1, b, y), at(r0, b, y), down, L);
          for (const [ra, rb] of [[r0 - 0.04, r0], [r1, r1 + 0.04]]) {
            A.q(at(ra, a, yb), at(rb, a, yb), at(rb, b, yb), at(ra, b, yb), down, rimK); // the channel's lips
            const wall = ra < r0 ? rb : ra, nm = ra < r0 ? 1 : -1, n = [nm * Math.cos((a + b) / 2), 0, nm * Math.sin((a + b) / 2)];
            A.q(at(wall, a, yb), at(wall, b, yb), at(wall, b, Y + H), at(wall, a, Y + H), n, rimK); // and its sides
          }
        }
        lights.push({ room: r.i, kind: 'ring', rim: 0.04, color: `#${L.getHexString()}`, ...edge, at: [cx, cz, r0, r1] });
      } else {
        const nx = Math.max(1, Math.round(r.w / 3)), nz = Math.max(1, Math.round(r.d / 3));
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const px = r.x + r.w * (i + 0.5) / nx, pz = r.z + r.d * (j + 0.5) / nz; pan(px - 0.4, pz - 0.4, px + 0.4, pz + 0.4); }
      }
      F[r.type]?.(r);
    }
    // The deck's walls, floors, hull and boxed furniture in one mesh, its lit strips in another and its glass in a third:
    // all that shows of it from another deck, through a window. The decks' script draws only these of the decks she
    // isn't on, not their screens, doors, signs, status lights, cylinders, plants and the rest, each drawn on its own.
    const shell = [A.mesh(MAT), E.mesh(GLOW), G.mesh(GLASS)];
    grp.add(...shell);
    if (SP.p.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(SP.p, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(SP.uv, 2));
      g.setAttribute('seed', new THREE.Float32BufferAttribute(SP.s, 1));
      grp.add(new THREE.Mesh(g, STATUS));
    }
    return { Y, grp, shell, cols, segs: wallSegments(dk), doors, stations, liftPanel, plate: plateFace, lights, status, steps, seats, links, holo, props };
  });
  return { decks, anims, motion };
}
