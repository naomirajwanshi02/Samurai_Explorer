// A Kamakura-period warrior on horseback, built procedurally to match the supplied illustration
// (assets/samurai-explorer.jpg). 1 unit = 1 m. The horse faces +x, y is up, the camera starts on the
// -z side, so the near (left) side of the rider is the side shown in the picture.
//
// Every place in the model is first measured in PICTURE pixels (W(px, py, z)): the picture is 1932 px
// wide as displayed, 390 px = 1 m, the hooves stand on py = 1600. That keeps the proportions of the
// painting exactly. Every touchable piece is a "part": a group whose userData.part is its key in js/data.js.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, canvasTex, mat, ball } from './kit.js?v=1';

const S = 390;
export const W = (px, py, z = 0) => new THREE.Vector3((900 - px) / S, (1600 - py) / S, z);
const K = (px) => px / S;                       // a length in picture pixels → metres
const V = (a) => a.map((p) => W(...p));

// ------------------------------------------------------------------ a tube of changing radius along a curve
export function tubeGeo(pts, radii, { segs = 24, radial = 10, sz = 1, zc = 0, cap = true } = {}){
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const fr = curve.computeFrenetFrames(segs, false);
  const rr = radii.length > 1 ? radii : [radii[0], radii[0]];
  const rAt = (t) => { const f = t * (rr.length - 1), i = Math.min(rr.length - 2, Math.floor(f)); return rr[i] + (rr[i + 1] - rr[i]) * (f - i); };
  const pos = [], nor = [], uv = [], idx = [];
  const ring = radial + 1;
  for (let i = 0; i <= segs; i++){
    const t = i / segs, p = curve.getPointAt(t), r = rAt(t), N = fr.normals[i], B = fr.binormals[i];
    for (let j = 0; j <= radial; j++){
      const a = (j / radial) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const nx = N.x * c + B.x * s, ny = N.y * c + B.y * s, nz = N.z * c + B.z * s;
      pos.push(p.x + nx * r, p.y + ny * r, zc + (p.z + nz * r - zc) * sz);
      const l = Math.hypot(nx, ny, nz / sz) || 1;
      nor.push(nx / l, ny / l, nz / sz / l);
      uv.push(t, j / radial);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++){
    const a = i * ring + j, b = a + ring;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  if (cap){
    for (const [i, flip] of [[0, true], [segs, false]]){
      const c = pos.length / 3, p = curve.getPointAt(i / segs), tg = curve.getTangentAt(i / segs).multiplyScalar(flip ? -1 : 1);
      pos.push(p.x, p.y, zc + (p.z - zc) * sz); nor.push(tg.x, tg.y, tg.z); uv.push(i / segs, 0);
      for (let j = 0; j < radial; j++){
        const a = i * ring + j;
        if (flip) idx.push(c, a + 1, a); else idx.push(c, a, a + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
const tube = (pts, radii, m, o) => new THREE.Mesh(tubeGeo(pts, radii, o), m);

// many thin tubes with their own colours, merged into one mesh (tails, manes, tassels)
function strands(defs, m){
  const geos = defs.map(({ pts, radii, color, opt }) => {
    const g = tubeGeo(pts, radii, { segs: 10, radial: 5, ...opt });
    const c = new THREE.Color(color), n = g.attributes.position.count, a = [];
    for (let i = 0; i < n; i++) a.push(c.r, c.g, c.b);
    g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3));
    return g;
  });
  const mm = m.clone(); mm.vertexColors = true;
  return new THREE.Mesh(mergeGeometries(geos), mm);
}

// a rounded box, a (across) × h (up) × d (front to back); optional textured walls
function rbox(a, h, d, r, m, { curve = 8 } = {}){
  const s = new THREE.Shape(), x = -a / 2, y = -d / 2;
  s.moveTo(x + r, y); s.lineTo(x + a - r, y); s.quadraticCurveTo(x + a, y, x + a, y + r); s.lineTo(x + a, y + d - r);
  s.quadraticCurveTo(x + a, y + d, x + a - r, y + d); s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: curve });
  g.rotateX(-Math.PI / 2);            // extrude → up
  g.rotateY(Math.PI / 2);             // "across" → z, "front to back" → x
  return new THREE.Mesh(g, m);
}

// ------------------------------------------------------------------ textures
function makeTextures(aniso){
  const R = rng(21);
  const T = {};
  const lam = (base, lace, dash, step = 16, rows = 8) => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const rh = h / rows;
    for (let r = 0; r < rows; r++){
      g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, r * rh, w, 3);
      g.fillStyle = lace;
      for (let x = 4; x < w; x += step) g.fillRect(x, r * rh + rh * .2, 4, rh * .6);
      g.fillStyle = dash;
      for (let x = 0; x < w; x += 12) g.fillRect(x + 1, r * rh + rh - 5, 7, 2.4);
    }
  }, { aniso });
  T.lamRed = lam('#4a120c', '#cf4a2c', '#dccdb0');
  T.lamDark = lam('#2a0c08', '#8c2a1c', '#a89878', 14, 6);
  T.lamBlue = lam('#1d2840', '#3f6aa8', '#dccdb0', 14, 6);

  T.mint = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#bcd8c2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e6f0e0'; for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 4);
    g.fillStyle = '#4a5a34';
    for (let y = 8; y < h; y += 32) for (let x = 6; x < w; x += 28) g.fillRect(x, y, 14, 13);
    g.fillStyle = '#7e9a6a';
    for (let y = 22; y < h; y += 32) for (let x = 6; x < w; x += 28) g.fillRect(x, y, 14, 3);
  }, { aniso });

  T.floral = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#f1c8a6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++){
      const x = R() * w, y = R() * h, a = R() * 3.14;
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = R() < .6 ? '#34479b' : '#5d8a4a';
      g.beginPath(); g.ellipse(0, 0, 11, 4, 0, 0, 6.3); g.fill();
      g.beginPath(); g.ellipse(0, 0, 4, 11, 0, 0, 6.3); g.fill();
      g.fillStyle = '#e7a98c'; g.beginPath(); g.arc(0, 0, 3, 0, 6.3); g.fill();
      g.restore();
    }
  }, { aniso });

  T.speckle = canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#efc7b0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++){ g.fillStyle = R() < .6 ? '#b9402e' : '#fff3e6'; g.fillRect(R() * w, R() * h, 2.5 + R() * 3, 2 + R() * 2.5); }
  }, { aniso });

  T.tiger = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#ebba52'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++){
      const x = R() * w, y = R() * h - 30, l = 50 + R() * 90, k = 1.6 + R() * 2.6, sw = (R() - .5) * 34;
      g.fillStyle = '#20281c';
      g.beginPath(); g.moveTo(x - k, y); g.quadraticCurveTo(x + sw, y + l * .5, x + sw * 1.6, y + l); g.quadraticCurveTo(x + sw * .4, y + l * .5, x + k, y); g.fill();
    }
    g.fillStyle = 'rgba(255,235,170,.35)'; for (let i = 0; i < 30; i++) g.fillRect(R() * w, R() * h, 18, 3);
  }, { aniso });

  T.leopard = canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#e4b95e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++){
      const x = R() * w, y = R() * h, r = 5 + R() * 5;
      g.strokeStyle = '#3a2412'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r, .5, 5.7); g.stroke();
      g.fillStyle = '#4c3018'; g.beginPath(); g.arc(x, y, r * .35, 0, 6.3); g.fill();
    }
  }, { aniso });

  T.saddle = canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#2f5d3c'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#a9bf7e'; g.lineWidth = 5;
    for (let y = 18; y < h; y += 28){ g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + (x / 16 % 2 ? 9 : -9)); g.stroke(); }
    g.strokeStyle = '#d6b45b'; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, h - 4);
  }, { aniso });

  T.cord = canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = '#f2efe6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#3c6ba6';
    for (let y = -64; y < h + 64; y += 24){ g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 36); g.lineTo(w, y + 54); g.lineTo(0, y + 18); g.fill(); }
  }, { aniso });

  T.wood = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#6e5238'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 3){ g.fillStyle = `rgba(${R() < .5 ? '30,16,6' : '190,150,100'},${.06 + R() * .12})`; g.fillRect(x, 0, 1 + R() * 2, h); }
    g.fillStyle = '#2f2014'; for (let y = 10; y < h; y += 32) g.fillRect(0, y, w, 4);
  }, { aniso });

  T.fletch = canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = '#f4eddb'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#20180f'; g.fillRect(0, 6, w, 20); g.fillRect(0, 36, w, 8);
    g.fillStyle = 'rgba(120,100,70,.35)'; for (let x = 4; x < w; x += 6) g.fillRect(x, 0, 1, h);
  }, { aniso });
  return T;
}

// ------------------------------------------------------------------ the model
export function buildSamurai({ aniso = 8 } = {}){
  const T = makeTextures(aniso);
  const R = rng(9);
  const root = new THREE.Group();
  const parts = {};
  const P = (id, parent = root) => { const g = new THREE.Group(); g.userData.part = id; parent.add(g); parts[id] = g; return g; };
  const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
  const tex = (map, rx, ry) => { const t = map.clone(); t.needsUpdate = true; t.repeat.set(rx, ry); return t; };

  const M = {
    horse: mat(0x47474d, { rough: .6 }), horseLight: mat(0x8e8d93, { rough: .7 }), hoof: mat(0x161517, { rough: .5 }),
    eye: mat(0xf1ead8, { rough: .3 }), pupil: mat(0x0b0a0a, { rough: .2 }),
    mane: mat(0xffffff, { rough: .8 }), red: mat(0xc43d24, { rough: .72 }), redDeep: mat(0x8c2415, { rough: .75 }),
    redFringe: mat(0xffffff, { rough: .78 }), gold: mat(0xc69a3a, { rough: .34, metal: .6 }), goldDull: mat(0xa88a52, { rough: .45, metal: .45 }),
    blue: mat(0x4676b8, { rough: .7 }), navy: mat(0x2c4a7e, { rough: .6 }), green: mat(0x7f8f4c, { rough: .85 }),
    black: mat(0x17161a, { rough: .45, metal: .2 }), lacquer: mat(0x24120c, { rough: .3, metal: .2 }),
    skin: mat(0xe5c7a1, { rough: .7 }), hair: mat(0x3a3a3c, { rough: .85 }), white: mat(0xf1ead6, { rough: .8 }),
    iron: mat(0x4c4034, { rough: .4, metal: .5 }), leather: mat(0x5d4430, { rough: .8 }), string: mat(0xe9dfc6, { rough: .8 }),
    bowBlack: mat(0x1a1410, { rough: .35, metal: .1 }), bowTan: mat(0xcba46a, { rough: .6 }),
    fur: mat(0xf0ece0, { rough: 1 }),
    lamRed: mat(0xffffff, { map: tex(T.lamRed, 2.6, 3.2), rough: .5, metal: .1 }),
    lamSkirt: mat(0xffffff, { map: tex(T.lamRed, 1.6, 1.6), rough: .5, metal: .1, side: THREE.DoubleSide }),
    lamShikoro: mat(0xffffff, { map: tex(T.lamDark, 7, 1), rough: .5, metal: .1, side: THREE.DoubleSide }),
    lamBlue: mat(0xffffff, { map: tex(T.lamBlue, 2, 1), rough: .5, side: THREE.DoubleSide }),
    mint: mat(0xffffff, { map: tex(T.mint, 1.5, 1.1), rough: .6, side: THREE.DoubleSide }),
    floral: mat(0xffffff, { map: tex(T.floral, 1.3, 1.3), rough: .85 }),
    speckle: mat(0xffffff, { map: tex(T.speckle, 1.2, 1), rough: .85, side: THREE.DoubleSide }),
    tiger: mat(0xffffff, { map: tex(T.tiger, 1.4, 1), rough: .9, side: THREE.DoubleSide }),
    leopard: mat(0xffffff, { map: tex(T.leopard, 3, 1), rough: .9 }),
    saddle: mat(0xffffff, { map: T.saddle, rough: .35, metal: .1 }),
    cord: mat(0xffffff, { map: tex(T.cord, 1, 5), rough: .8 }),
    wood: mat(0xffffff, { map: tex(T.wood, 1, 1.6), rough: .85 }),
    fletch: mat(0xffffff, { map: T.fletch, rough: .9, side: THREE.DoubleSide }),
  };

  // ============================================================ THE HORSE
  // ---- body
  {
    const g = P('horse-body');
    const spine = V([[690, 1130], [800, 1235], [1000, 1275], [1200, 1255], [1390, 1205]]);
    g.add(tube(spine, [K(170), K(196), K(198), K(202), K(190)].map((v) => v), M.horse, { segs: 30, radial: 20, sz: .74 }));
    g.add(ball(K(135), M.horse, ...W(725, 1070).toArray(), 1, 1, .8));     // shoulder
    g.add(ball(K(150), M.horse, ...W(1330, 1180).toArray(), 1, 1, .85));    // rump
    // neck
    g.add(tube(V([[720, 1090], [692, 940], [708, 800], [758, 675], [802, 575]]), [K(150), K(124), K(100), K(80), K(60)], M.horse, { segs: 24, radial: 16, sz: .66 }));
  }
  // ---- head
  {
    const g = P('horse-head');
    g.add(tube(V([[808, 548], [742, 572], [652, 586], [575, 586], [536, 576]]), [K(62), K(70), K(52), K(42), K(38)], M.horse, { segs: 16, radial: 14, sz: .8 }));
    g.add(ball(K(70), M.horse, ...W(735, 632).toArray(), 1, 1, .8));        // cheek
    g.add(ball(K(44), M.horseLight, ...W(542, 578).toArray(), 1, 1, .8));  // pale muzzle
    for (const z of [-1, 1]) {
      g.add(ball(K(20), M.eye, ...W(750, 570, z * .12).toArray(), 1, 1, .6));
      g.add(ball(K(11), M.pupil, ...W(754, 571, z * .135).toArray(), 1, 1, .7));
      g.add(ball(K(9), M.pupil, ...W(534, 578, z * .07).toArray(), 1, 1, .6));   // nostril
      const ear = new THREE.Mesh(new THREE.ConeGeometry(.05, .14, 8), M.horse);
      ear.position.copy(W(796, 492, z * .09)); ear.rotation.z = -.35; ear.rotation.x = z * .12; g.add(ear);
    }
  }
  // ---- bridle (red) + tassel + reins
  {
    const g = P('bridle');
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.098, .017, 8, 24), M.red);
    ring.position.copy(W(620, 588)); ring.rotation.y = Math.PI / 2; ring.scale.set(1, .9, 1); g.add(ring);
    for (const z of [-1, 1]){
      g.add(tube(V([[802, 520, z * .1], [770, 560, z * .13], [700, 606, z * .12], [640, 600, z * .1]]), [.018], M.red, { segs: 14, radial: 6 }));
      g.add(ball(K(13), M.goldDull, ...W(640, 568, z * .115).toArray()));
    }
    g.add(tube(V([[806, 524, -.1], [806, 520, 0], [806, 524, .1]]), [.02], M.red, { segs: 6, radial: 6 }));
    // the hanging tassel under the cheek
    const defs = [];
    for (let i = 0; i < 26; i++){
      const a = (i / 25 - .5), x = 700 + a * 100, z = -.14 + R() * .02;
      defs.push({ pts: V([[x * 1, 640, z], [x + a * 14, 690, z], [x + a * 40, 735 + R() * 18, z + a * .04]]), radii: [.017, .016, .01], color: R() < .5 ? 0xc43d24 : 0xa5301c });
    }
    g.add(strands(defs, M.redFringe));
    g.add(ball(K(14), M.red, ...W(702, 640, -.14).toArray()));
    g.add(tube(V([[640, 596, -.11], [660, 650, -.14], [700, 640, -.14]]), [.02], M.red, { segs: 10, radial: 6 }));
  }
  {
    const g = P('reins');
    for (const dz of [0, .04]){
      g.add(tube(V([[716, 778, -.27 + dz], [690, 720, -.2 + dz], [668, 660, -.12 + dz], [642, 604, -.1]]), [.013], M.blue, { segs: 14, radial: 6 }));
    }
    g.add(tube(V([[716, 786, -.27], [690, 850, -.26], [676, 910, -.22]]), [.014], M.blue, { segs: 10, radial: 6 }));
    g.add(ball(.034, M.red, ...W(676, 914, -.22).toArray()));
  }
  // ---- mane: white wisps along the back of the neck, blown toward the rider
  {
    const g = P('mane');
    const crest = [[800, 548], [806, 590], [800, 640], [790, 690], [790, 740], [800, 790], [815, 835]];
    const defs = [];
    for (let k = 0; k < 40; k++){
      const f = k / 39 * (crest.length - 1), i = Math.min(crest.length - 2, Math.floor(f)), u = f - i;
      const cx = crest[i][0] + (crest[i + 1][0] - crest[i][0]) * u, cy = crest[i][1] + (crest[i + 1][1] - crest[i][1]) * u;
      const z = -.08 + (R() - .5) * .16;
      const len = 90 + R() * 90, sw = 20 + R() * 40;
      const grey = 0xe6e6e2 - 0x0b0b0b * Math.floor(R() * 5);
      defs.push({
        pts: V([[cx, cy, z], [cx + len * .35, cy + len * .12 - sw * .3, z - .03], [cx + len * .72, cy + len * .5, z - .05], [cx + len * .8 + sw, cy + len * .95 + R() * 30, z - .04]]),
        radii: [K(15), K(14), K(8), K(2)], color: grey,
      });
    }
    g.add(strands(defs, M.mane));
  }
  // ---- tail: a grey fan that sweeps back, up and down
  {
    const g = P('tail');
    const path = [[1470, 1112], [1560, 1030], [1670, 1020], [1750, 1110], [1790, 1240], [1808, 1370], [1800, 1470]];
    const defs = [];
    for (let k = 0; k < 34; k++){
      const o = (k / 33 - .5) * 2, z = o * .13;
      const pts = path.map((p, i) => {
        const t = i / (path.length - 1);
        const nx = i ? path[i][0] - path[i - 1][0] : path[1][0] - path[0][0], ny = i ? path[i][1] - path[i - 1][1] : path[1][1] - path[0][1];
        const l = Math.hypot(nx, ny) || 1, px = -ny / l, py = nx / l;
        const off = o * (8 + t * 72) + (R() - .5) * 8 * t;
        return [p[0] + px * off, p[1] + py * off + (t > .6 ? (R() - .5) * 14 : 0), z * (.3 + t)];
      });
      const g0 = 0xb9b9b6 - 0x101010 * Math.floor(R() * 4) + (k % 5 === 0 ? -0x2a2a2a : 0);
      defs.push({ pts: V(pts), radii: [K(26), K(28), K(26), K(20), K(15), K(10), K(3)], color: g0, opt: { segs: 18 } });
    }
    g.add(strands(defs, M.mane));
  }
  // ---- legs
  {
    const g = P('horse-legs');
    const leg = (pts, radii, z) => {
      g.add(tube(V(pts.map((p) => [p[0], p[1], z])), radii.map(K), M.horse, { segs: 24, radial: 12, sz: .9, zc: z }));
      const h = pts[pts.length - 1], hp = W(h[0] + 4, h[1] - 10, z);
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(K(25), K(36), K(46), 14), M.hoof);
      hoof.position.copy(hp); hoof.rotation.z = -.35; g.add(hoof);
    };
    leg([[640, 1190], [520, 1248], [418, 1262], [428, 1370], [446, 1452], [462, 1506]], [92, 74, 46, 33, 28, 30], -.2);   // front, near
    leg([[640, 1190], [566, 1310], [506, 1420], [488, 1520], [472, 1572]], [90, 66, 40, 28, 30], .2);                         // front, far
    leg([[1280, 1290], [1140, 1385], [1050, 1440], [1005, 1500], [978, 1552], [962, 1578]], [118, 86, 54, 36, 27, 30], -.24); // hind, near
    leg([[1320, 1290], [1385, 1400], [1345, 1485], [1312, 1535], [1294, 1578]], [118, 80, 44, 30, 30], .24);                  // hind, far
  }

  // ============================================================ HORSE TRAPPINGS
  // red tassel fringes: strands hang from an attachment line and stream away
  const fringe = (g, attach, dir, len, count, zSpread, sweep) => {
    const defs = [];
    for (let i = 0; i < count; i++){
      const t = i / (count - 1), a = [attach[0][0] + (attach[1][0] - attach[0][0]) * t, attach[0][1] + (attach[1][1] - attach[0][1]) * t];
      const z = (R() - .5) * 2 * zSpread, L = len * (.6 + R() * .55), wv = (R() - .5) * sweep;
      const dx = dir[0] * L, dy = dir[1] * L;
      defs.push({
        pts: V([[a[0], a[1], z], [a[0] + dx * .35 + wv * .3, a[1] + dy * .3, z], [a[0] + dx * .7 - wv * .4, a[1] + dy * .68, z], [a[0] + dx + wv, a[1] + dy + R() * 20, z]]),
        radii: [K(20), K(24), K(21), K(11)], color: [0xc9402a, 0xb83822, 0xd44c2e, 0x9e2c1a][Math.floor(R() * 4)], opt: { segs: 12, sz: .7, zc: z },
      });
    }
    g.add(strands(defs, M.redFringe));
  };
  {
    const g = P('chest-tassels');
    g.add(tube(V([[704, 1010, -.3], [690, 1080, -.34], [676, 1150, -.3], [664, 1200, -.2]]), [.03], M.red, { segs: 12, radial: 8 }));
    g.add(tube(V([[704, 1010, .3], [690, 1080, .34], [676, 1150, .3], [664, 1200, .2]]), [.03], M.red, { segs: 12, radial: 8 }));
    fringe(g, [[700, 1000], [672, 1150]], [-1, .3], 270, 60, .3, 70);
    g.add(ball(.05, M.gold, ...W(700, 1004, -.3).toArray()));
  }
  {
    const g = P('rump-tassels');
    g.add(tube(V([[1100, 1010, -.3], [1250, 1000, -.36], [1380, 1050, -.34], [1440, 1130, -.26]]), [.03], M.red, { segs: 16, radial: 8 }));
    g.add(tube(V([[1100, 1010, .3], [1250, 1000, .36], [1380, 1050, .34], [1440, 1130, .26]]), [.03], M.red, { segs: 16, radial: 8 }));
    fringe(g, [[1130, 990], [1400, 1080]], [.28, .96], 270, 84, .34, 90);
  }
  // tiger-skin saddle blanket: a half-pipe round the barrel
  {
    const g = P('tiger-skin');
    const len = K(320), th = Math.PI * 1.25;
    const geo = new THREE.CylinderGeometry(1, 1, len, 40, 1, true, Math.PI / 2 - th / 2, th);
    geo.rotateZ(Math.PI / 2); geo.scale(1, .54, .42);
    const sk = new THREE.Mesh(geo, M.tiger); sk.position.copy(W(885, 1275)); g.add(sk);
    // scalloped front and back edges
    for (const e of [-1, 1]) g.add(tube(V([[885 + e * 160, 1120, -.4], [885 + e * 160, 1200, -.5], [885 + e * 160, 1330, -.4]]), [.015], M.black, { segs: 6, radial: 5 }));
  }
  // saddle (kura): green lacquered, a high front arch and a high back arch
  {
    const g = P('saddle');
    const c = W(905, 1050);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(.9, .07, .52), M.saddle); seat.position.set(c.x, c.y - .02, 0); g.add(seat);
    for (const [px, h, dx] of [[838, .42, .0], [1000, .5, .0]]){
      const w = W(px, 1050), arch = new THREE.Group(); arch.position.set(w.x, w.y, 0);
      for (const z of [-.23, .23]){
        const b = new THREE.Mesh(new THREE.BoxGeometry(.06, h, .05), M.saddle); b.position.set(0, h / 2, z); arch.add(b);
      }
      const top = new THREE.Mesh(new THREE.BoxGeometry(.07, .05, .52), M.saddle); top.position.set(0, h, 0); arch.add(top);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(.075, .02, .53), M.gold); trim.position.set(0, h + .03, 0); arch.add(trim);
      for (const z of [-.2, .2]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.2, .05, .05), M.saddle); l.position.set(px < 900 ? .08 : -.08, .03, z); arch.add(l); }
      g.add(arch);
    }
    g.add(tube(V([[838, 1010, -.26], [900, 1000, -.28], [1000, 1010, -.26]]), [.012], M.gold, { segs: 10, radial: 5 }));
  }
  // dangling striped cords at the back of the saddle
  {
    const g = P('saddle-cords');
    for (const [x, z] of [[1040, -.3], [1060, -.26]]){
      g.add(tube(V([[x, 1090, z], [x + 10, 1150, z], [x + 52, 1200, z - .02], [x + 62, 1260, z - .02]]), [.017], M.cord, { segs: 16, radial: 8 }));
      g.add(ball(.026, M.red, ...W(x + 62, 1264, z - .02).toArray()));
    }
  }

  // ============================================================ THE RIDER
  // ---- legs, boots, stirrup
  {
    const g = P('hakama');
    const near = [[905, 960, -.12], [815, 1000, -.28], [735, 1042, -.38]];
    g.add(tube(V(near), [K(78), K(66), K(52)], M.floral, { segs: 14, radial: 14, sz: 1 }));
    g.add(tube(V([[905, 960, .12], [830, 1010, .3], [760, 1060, .4]]), [K(70), K(58), K(46)], M.floral, { segs: 14, radial: 14 }));
    g.add(ball(K(48), M.floral, ...W(742, 1048, -.38).toArray(), 1, 1, 1));
    // the baggy hem of the trouser leg
    g.add(tube(V([[745, 1052, -.38], [770, 1100, -.38], [792, 1140, -.38]]), [K(54), K(48), K(40)], M.floral, { segs: 8, radial: 14 }));
  }
  {
    const g = P('suneate');
    g.add(tube(V([[775, 1110, -.38], [792, 1160, -.38], [800, 1196, -.38]]), [K(34), K(30), K(26)], M.black, { segs: 10, radial: 12 }));
    for (const y of [1130, 1155, 1180]) g.add(tube(V([[765, y - 8, -.38], [815, y + 4, -.38]]), [.012], M.string, { segs: 4, radial: 5 }));
    g.add(tube(V([[775, 1110, .38], [792, 1170, .38], [800, 1210, .38]]), [K(34), K(30), K(26)], M.black, { segs: 10, radial: 12 }));
  }
  {
    const g = P('boots');
    for (const z of [-.38, .38]){
      g.add(tube(V([[800, 1198, z], [770, 1214, z], [735, 1216, z]]), [K(38), K(30), K(24)], M.black, { segs: 10, radial: 12, sz: .85, zc: z }));
      g.add(tube(V([[800, 1182, z], [804, 1194, z]]), [K(40), K(40)], M.navy, { segs: 2, radial: 14 }));
      g.add(tube(V([[802, 1190, z], [806, 1203, z]]), [K(41), K(41)], M.red, { segs: 2, radial: 14 }));
    }
  }
  {
    const g = P('stirrup');
    const s = new THREE.Mesh(new THREE.TorusGeometry(.085, .014, 8, 20), M.iron);
    s.position.copy(W(760, 1230, -.38)); s.rotation.y = Math.PI / 2; g.add(s);
    g.add(tube(V([[850, 1010, -.34], [820, 1100, -.38], [775, 1190, -.38]]), [.016], M.leather, { segs: 10, radial: 6 }));
  }

  // ---- body armour (o-yoroi), turned toward the viewer
  const torso = new THREE.Group(); torso.position.copy(W(902, 880)); torso.rotation.y = .62; root.add(torso);
  {
    const g = P('o-yoroi', torso);
    g.add(rbox(.68, .8, .46, .1, M.lamRed));                                             // the box of the cuirass
    g.add(at(rbox(.72, .05, .5, .1, M.lacquer), 0, -.01, 0));
    g.add(at(rbox(.7, .035, .47, .1, M.lacquer), 0, .5, 0));
    g.add(at(rbox(.7, .03, .47, .1, M.gold), 0, .76, 0));
    // waist plate
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.04, .12, .22), M.white), .215, .08, 0));
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.045, .05, .08), M.gold), .22, .08, 0));
    // lacing across the chest
    for (const z of [-.18, .18]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.02, .56, .03), M.redDeep), .212, .24, z));
  }
  {
    const g = P('collar', torso);
    g.add(at(rbox(.58, .16, .4, .06, M.speckle), 0, .66, 0));
    g.add(at(rbox(.6, .02, .42, .06, M.blue), 0, .65, 0));
    g.add(at(rbox(.6, .02, .42, .06, M.blue), 0, .81, 0));
    for (const z of [-.2, .2]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.1, .2, .035), M.lamBlue), .02, .72, z * 1.2));
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(.115, .12, .12, 18), M.speckle);
    neck.position.set(0, .84, 0); g.add(neck);
  }
  {
    const g = P('kusazuri', torso);
    const panel = (w, x, z, ry) => {
      const holder = new THREE.Group(); holder.position.set(x, 0, z); holder.rotation.y = ry; g.add(holder);
      const pl = new THREE.Mesh(new THREE.BoxGeometry(w, .5, .03), M.lamSkirt);
      pl.position.set(0, -.27, .05); pl.rotation.x = -.3; holder.add(pl);
      const hem = new THREE.Mesh(new THREE.BoxGeometry(w + .01, .03, .045), M.lacquer);
      hem.position.set(0, -.5, .08); hem.rotation.x = -.2; holder.add(hem);
    };
    panel(.62, .26, 0, Math.PI / 2); panel(.62, -.26, 0, -Math.PI / 2);
    panel(.44, 0, -.36, Math.PI); panel(.44, 0, .36, 0);
  }
  {
    const g = P('sode', torso);
    const s = new THREE.Group(); s.position.set(-.05, .66, -.4); s.rotation.x = .16; g.add(s);
    for (let i = 0; i < 3; i++){
      const pl = new THREE.Mesh(new THREE.BoxGeometry(.4, .17, .03), M.mint);
      pl.position.set(0, -.08 - i * .15, -i * .02); s.add(pl);
      const e = new THREE.Mesh(new THREE.BoxGeometry(.41, .02, .038), i ? M.red : M.blue); e.position.set(0, -.165 - i * .15, -i * .02); s.add(e);
    }
    s.add(at(new THREE.Mesh(new THREE.BoxGeometry(.42, .04, .05), M.blue), 0, .02, 0));
    // far side, hidden behind the body from the start
    const f = s.clone(); f.position.z = .4; f.rotation.x = -.16; g.add(f);
  }
  {
    const g = P('agemaki', torso);
    const a = new THREE.Group(); a.position.set(-.215, .38, -.04); a.rotation.y = -Math.PI / 2; g.add(a);
    for (const s of [-1, 1]){
      const lp = new THREE.Mesh(new THREE.TorusGeometry(.055, .014, 8, 18), M.red); lp.position.set(s * .06, 0, 0); lp.scale.set(1, 1.25, 1); a.add(lp);
      a.add(tube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(s * .05, -.1, 0), new THREE.Vector3(s * .09, -.2, 0)], [.015, .013, .01], M.red, { segs: 6, radial: 6 }));
    }
    a.add(ball(.026, M.redDeep, 0, 0, 0));
  }

  // ---- arms: the near arm holds the reins and the bow, the far arm draws the string
  {
    const g = P('sleeve');
    g.add(tube(V([[858, 652, -.34], [845, 740, -.4], [828, 812, -.38], [770, 796, -.32], [742, 780, -.28]]), [K(44), K(44), K(42), K(40), K(30)], M.floral, { segs: 24, radial: 14 }));
    g.add(tube(V([[775, 794, -.31], [742, 780, -.28]]), [K(36), K(30)], M.navy, { segs: 4, radial: 12 }));       // gauntlet
    g.add(ball(K(34), M.leather, ...W(718, 776, -.27).toArray(), 1.05, .9, 1));                                       // fist
    g.add(tube(V([[870, 652, .3], [950, 640, .3], [1000, 590, .26], [950, 560, .12], [905, 556, .0]]), [K(44), K(42), K(38), K(32), K(28)], M.floral, { segs: 20, radial: 12 }));
    g.add(ball(K(32), M.leather, ...W(898, 556, -.02).toArray()));
  }
  // ---- head, helmet and face
  const head = new THREE.Group(); head.position.copy(W(945, 500)); head.rotation.y = 1.28; head.rotation.z = -.04; root.add(head);
  {
    const g = P('face', head);
    const skull = ball(.125, M.skin, .04, 0, 0, .9, 1.08, .92); g.add(skull);
    for (const z of [-1, 1]){
      g.add(ball(.02, M.pupil, .122, .03, z * .05, .45, .6, 1.6));
      g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.014, .014, .05), M.hair), .124, .062, z * .05));
      // moustache: sweeps out and down
      g.add(tube([new THREE.Vector3(.123, -.03, z * .004), new THREE.Vector3(.12, -.045, z * .045), new THREE.Vector3(.1, -.085, z * .09)], [.019, .015, .005], M.hair, { segs: 8, radial: 6 }));
    }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(.018, .05, 8), M.skin); nose.rotation.z = -Math.PI / 2; nose.position.set(.145, -.008, 0); g.add(nose);
    const beard = new THREE.Mesh(new THREE.ConeGeometry(.032, .09, 8), M.hair); beard.position.set(.1, -.14, 0); beard.rotation.z = .15; g.add(beard);
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.01, .006, .04), M.redDeep), .126, -.06, 0));
    // chin cord
    for (const z of [-1, 1]) g.add(tube([new THREE.Vector3(.0, .1, z * .12), new THREE.Vector3(.06, -.04, z * .115), new THREE.Vector3(.1, -.12, z * .03)], [.007], M.blue, { segs: 8, radial: 5 }));
  }
  {
    const g = P('kabuto', head);
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(.2, 32, 20, 0, Math.PI * 2, 0, Math.PI * .56), M.iron); bowl.position.set(0, .03, 0); bowl.scale.set(1, .95, 1); g.add(bowl);
    // rivet rows
    const rg = new THREE.SphereGeometry(.0085, 6, 5), geos = [];
    const m4 = new THREE.Matrix4();
    for (let r = 0; r < 4; r++){
      const el = .35 + r * .27, rad = .205 * Math.cos(el * .78), y = .03 + .195 * Math.sin(el) * .95 * 1.02, n = 18 - r * 2;
      for (let i = 0; i < n; i++){ const a = i / n * Math.PI * 2; const gg = rg.clone(); m4.makeTranslation(Math.cos(a) * rad, y, Math.sin(a) * rad); gg.applyMatrix4(m4); geos.push(gg); }
    }
    g.add(new THREE.Mesh(mergeGeometries(geos), M.gold));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.03, .01, 8, 16), M.gold); ring.rotation.x = Math.PI / 2; ring.position.set(0, .225, 0); g.add(ring);
    // visor over the brow, with the blue/gold rim
    const vis = new THREE.Mesh(new THREE.BoxGeometry(.1, .018, .36), M.iron); vis.position.set(.17, .15, 0); vis.rotation.z = -.2; g.add(vis);
    const vr = new THREE.Mesh(new THREE.BoxGeometry(.11, .01, .37), M.blue); vr.position.set(.172, .16, 0); vr.rotation.z = -.2; g.add(vr);
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(.03, .13, .13), M.gold), .205, .15, 0));   // the mount for the horns
  }
  {
    const g = P('shikoro', head);
    // four flaring tiers of laced plates round the back of the neck, and two turned-back wings by the face
    const tiers = [[.215, .255, .1, .0], [.255, .295, .1, -.1], [.295, .335, .1, -.2], [.335, .375, .1, -.3]];
    tiers.forEach(([rt, rb, h, y], i) => {
      const len = Math.PI * 1.45;
      const geo = new THREE.CylinderGeometry(rt, rb, h, 36, 1, true, -Math.PI / 2 - len / 2, len);
      const m = new THREE.Mesh(geo, i === 1 ? M.lamShikoro : i === 3 ? M.lamBlue : M.lamShikoro);
      m.position.set(-.01, y - .06, 0); g.add(m);
      const edge = new THREE.Mesh(new THREE.CylinderGeometry(rb + .004, rb + .006, .016, 36, 1, true, -Math.PI / 2 - len / 2, len), i % 2 ? M.white : M.blue);
      edge.position.set(-.01, y - .06 - h / 2, 0); g.add(edge);
    });
    for (const z of [-1, 1]){
      const wing = new THREE.Group(); wing.position.set(.03, -.02, z * .205); wing.rotation.y = z * .42; wing.rotation.x = z * .12; g.add(wing);
      const pl = new THREE.Mesh(new THREE.BoxGeometry(.2, .17, .03), M.speckle); pl.position.set(0, -.04, 0); wing.add(pl);
      const bt = new THREE.Mesh(new THREE.BoxGeometry(.205, .022, .036), M.blue); bt.position.set(0, -.13, 0); wing.add(bt);
      const tp = new THREE.Mesh(new THREE.BoxGeometry(.205, .02, .036), M.blue); tp.position.set(0, .05, 0); wing.add(tp);
    }
  }
  const hornShape = (sign) => {
    const N = 22, up = [], dn = [];
    for (let i = 0; i <= N; i++){
      const t = i / N, cu = .3 * Math.pow(t, 1.55), cv = .34 * Math.pow(t, .85);
      const t2 = Math.min(1, t + .02), du = .3 * Math.pow(t2, 1.55) - cu, dv = .34 * Math.pow(t2, .85) - cv;
      const l = Math.hypot(du, dv) || 1, nu = -dv / l, nv = du / l;
      const w = .006 + .036 * Math.sin(Math.PI * Math.min(1, t * 0.92 + .08)) * (1 - t * .35);
      up.push(new THREE.Vector2(sign * (cu + nu * w), cv + nv * w)); dn.push(new THREE.Vector2(sign * (cu - nu * w), cv - nv * w));
    }
    const pts = sign > 0 ? [...dn, ...up.reverse()] : [...up, ...dn.reverse()];
    return new THREE.Shape(pts);
  };
  {
    const g = P('kuwagata', head);
    for (const s of [-1, 1]){
      const geo = new THREE.ExtrudeGeometry(hornShape(s), { depth: .012, bevelEnabled: true, bevelThickness: .004, bevelSize: .004, bevelSegments: 1, curveSegments: 8 });
      geo.translate(0, 0, -.006); geo.rotateY(Math.PI / 2);
      const h = new THREE.Mesh(geo, M.goldDull); h.position.set(.22, .15, 0); h.rotation.x = 0; h.material = M.goldDull; g.add(h);
    }
  }
  {
    const g = P('maedate', head);
    const pts = [[-.07, 0], [-.07, .05], [-.095, .12], [-.045, .105], [-.04, .17], [-.012, .115], [.0, .2], [.026, .105], [.052, .15], [.048, .06], [.07, 0]].map(([x, y]) => new THREE.Vector2(x, y));
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: .012, bevelEnabled: true, bevelThickness: .004, bevelSize: .003, bevelSegments: 1 });
    geo.translate(0, 0, -.006); geo.rotateY(Math.PI / 2);
    const c = new THREE.Mesh(geo, M.goldDull); c.position.set(.16, .2, 0); c.rotation.z = .35; g.add(c);
  }

  // ============================================================ ARCHERY
  // the bow (yumi): long, held low, wrapped with rattan; the top tip rises above the horse's head
  {
    const g = P('yumi');
    const curve = new THREE.CatmullRomCurve3(V([[548, 205, .32], [592, 320, .3], [640, 455, .24], [690, 620, .1], [717, 776, -.06], [742, 900, -.1], [772, 1010, -.12]]), false, 'centripetal');
    const L = curve.getLength(), n = 34;
    for (let i = 0; i < n; i++){
      const a = i / n, b = (i + 1) / n, black = i % 3 !== 2;
      const seg = [0, .5, 1].map((k) => curve.getPointAt(a + (b - a) * k * (black ? 1 : 1)));
      g.add(tube(seg, [black ? .0225 : .0245], black ? M.bowBlack : M.bowTan, { segs: 3, radial: 8 }));
    }
    for (const t of [0, 1]) g.add(ball(.026, M.bowTan, ...curve.getPointAt(t).toArray()));
    // the grip
    g.add(tube([curve.getPointAt(.64), curve.getPointAt(.69)], [.03], M.leather, { segs: 2, radial: 8 }));
    g.userData.len = L;
  }
  {
    const g = P('bowstring');
    const top = W(548, 205, .32), low = W(772, 1010, -.12), hand = W(898, 556, -.04);
    g.add(tube([top, top.clone().lerp(hand, .5), hand], [.0055], M.string, { segs: 4, radial: 5 }));
    g.add(tube([hand, hand.clone().lerp(low, .5), low], [.0055], M.string, { segs: 4, radial: 5 }));
  }
  // the quiver (ebira), strapped at the back, with a fan of feathered arrows
  {
    const g = P('ebira');
    const body = tube(V([[985, 905, -.27], [1060, 740, -.28], [1142, 560, -.27]]), [K(40), K(46), K(52)], M.wood, { segs: 14, radial: 16, sz: .85, zc: -.27 });
    g.add(body);
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(.14, .018, 8, 20), M.leather);
    const mp = W(1142, 560, -.27); mouth.position.copy(mp); mouth.lookAt(mp.clone().add(W(1142, 560).sub(W(985, 905)))); mouth.scale.set(1, .85, 1); g.add(mouth);
    const rope = new THREE.Mesh(new THREE.TorusGeometry(.12, .018, 8, 18), M.green); rope.position.copy(W(1050, 700, -.28));
    rope.lookAt(rope.position.clone().add(W(1142, 560).sub(W(985, 905)))); g.add(rope);
    const rope2 = rope.clone(); rope2.position.copy(W(1020, 780, -.28)); g.add(rope2);
    g.add(ball(.04, M.blue, ...W(1070, 690, -.14).toArray()));
  }
  {
    const g = P('arrows');
    const base = W(1138, 560, -.27), dirPx = new THREE.Vector3(.3, -1, 0);
    for (let i = 0; i < 9; i++){
      const spread = (i - 4) / 4, zoff = ((i * 37) % 9 - 4) * .028;
      const dir = new THREE.Vector3(-(.28 + spread * .18) , 1, zoff * 1.1).normalize();     // up and toward the back
      const start = base.clone().add(new THREE.Vector3(spread * .03, -.02, zoff * .5));
      const shaft = start.clone().addScaledVector(dir, .62);
      g.add(tube([start, start.clone().addScaledVector(dir, .3), shaft], [.0075], M.white, { segs: 4, radial: 6 }));
      // three feather vanes round the shaft, black banded
      for (let k = 0; k < 3; k++){
        const f = new THREE.Mesh(new THREE.PlaneGeometry(.07, .3), M.fletch);
        const holder = new THREE.Group(); holder.position.copy(start.clone().addScaledVector(dir, .18));
        holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        holder.rotateY(k * Math.PI * 2 / 3 + i);
        f.position.x = .035; holder.add(f); g.add(holder);
      }
    }
  }
  // the sword (tachi) in a leopard-skin sheath, pointing to the rear
  {
    const g = P('tachi');
    g.add(tube(V([[1225, 905, -.3], [1360, 902, -.31], [1478, 892, -.31]]), [K(30), K(31), K(31)], M.leopard, { segs: 14, radial: 16 }));
    g.add(ball(K(31), M.leopard, ...W(1480, 892, -.31).toArray()));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(K(33), K(33), K(16), 16), M.gold); cap.rotation.z = Math.PI / 2; cap.position.copy(W(1236, 905, -.3)); g.add(cap);
    g.add(tube(V([[1230, 920, -.3], [1200, 970, -.3], [1150, 1010, -.3]]), [.012], M.red, { segs: 8, radial: 5 }));
  }

  // ============================================================ finish
  const pickables = [];
  for (const [id, g] of Object.entries(parts)){
    const clones = new Map();
    const own = (m) => { if (!clones.has(m)) clones.set(m, m.clone()); return clones.get(m); };
    g.traverse((o) => {
      if (!o.isMesh) return;
      o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material);
      pickables.push(o);
    });
    g.userData.mats = [...clones.values()];
    g.userData.id = id;
  }
  root.traverse((o) => { if (o.isMesh){ o.castShadow = true; o.receiveShadow = true; } });
  root.userData.parts = parts;
  root.userData.pickables = pickables;
  root.userData.center = W(960, 880);
  return root;
}
