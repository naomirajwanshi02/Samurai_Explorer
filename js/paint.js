// Paints the illustration onto the 3D mesh.
// The model (js/samurai.js) is measured in picture pixels, so every point of it has a place in the painting:
// u = px / 1932, v = 1 - py / 1932, with px = 900 - 390 x and py = 1600 - 390 y (same numbers as W() in samurai.js).
// Seen from the picture's side the mesh shows the painting's own pixels (white paper is cut away, so the
// outline is the painter's); turn it round and the same mesh stays solid, with its plain colours on the
// sides and back that the painting cannot show.

import * as THREE from 'three';

const PIC = 1932, S = 390;

export function paintModel(root, { url = './assets/samurai-explorer.jpg?v=2', aniso = 8 } = {}){
  const tex = new THREE.Texture();
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const uniforms = { uPaint: { value: tex }, uReady: { value: 0 }, uMix: { value: 1 } };
  const img = new Image();
  img.onload = () => {
    tex.image = img; tex.needsUpdate = true; uniforms.uReady.value = 1;
    try { buildShell(root, img, uniforms); } catch (e) { console.error('shell', e); }
  };
  img.src = url;
  root.traverse((o) => {
    if (!o.isMesh) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => patch(m, uniforms));
  });
  return uniforms;
}

// mesh surfaces show the painting on the faces that look at the picture; shell surfaces (paintAll) on every face
function patch(m, uniforms){
  if (m.userData.patched) return;
  m.userData.patched = true;
  const all = !!m.userData.paintAll;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWN = normalize(mat3(modelMatrix) * objectNormal);')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWP; varying vec3 vWN;
uniform sampler2D uPaint; uniform float uReady; uniform float uMix;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
vec2 pUv = vec2((900.0 - vWP.x * ${S}.0) / ${PIC}.0, 1.0 - (1600.0 - vWP.y * ${S}.0) / ${PIC}.0);
vec4 pTex = texture2D(uPaint, pUv);
float pInk = 1.0 - smoothstep(0.80, 0.94, min(pTex.r, min(pTex.g, pTex.b)));
float pOn = step(0.0, pUv.x) * step(pUv.x, 1.0) * step(0.0, pUv.y) * step(pUv.y, 1.0);
vec3 pN = normalize(vWN);
float pView = smoothstep(0.78, 0.92, -normalize(cameraPosition - vWP).z);
float pFace = ${all ? 'smoothstep(0.35, 0.8, abs(pN.z))' : 'max(smoothstep(-0.15, 0.3, -pN.z), pView * step(vWP.z, 0.15))'};
// the paper around the figure is cut away on the faces that look at the picture
if (uReady > 0.5 && uMix > 0.5 && (${all ? 'pView > 0.4' : '(pView > 0.4 || pFace > 0.35)'}) && (pInk < 0.35 || pOn < 0.5)) discard;`)
      .replace('#include <colorspace_fragment>', `
if (uReady > 0.5){
  float pShade = 0.8 + 0.26 * max(normal.z, 0.0) + 0.1 * normal.y;
  float pm = pFace * pInk * pOn * uMix * 0.95;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, pTex.rgb * pShade, pm) + emissive * 0.85 * pm;
}
#include <colorspace_fragment>`);
  };
  m.customProgramCacheKey = () => `samurai-paint-${PIC}-${all}`;
  m.needsUpdate = true;
}


// ------------------------------------------------------------------ the shell
// Wherever the hand-built mesh does not reach the painting, an inflated copy of the painting's own outline fills
// the gap: every inked cell of the picture becomes a pillow whose thickness grows with the distance from the edge,
// placed just behind the mesh, so the mesh wins where both exist. Each piece joins the part it lies in (REGIONS),
// so it can be touched and lights up like the rest.

const CELL = 6, HCAP = 0.22, DMAX = 78, ZOFF = 0.06;
// picture rectangles → part id. First match wins.
const REGIONS = [
  ['maedate', 925, 340, 1040, 440], ['kuwagata', 880, 270, 1185, 445], ['face', 905, 470, 985, 552], ['kabuto', 880, 440, 1062, 562],
  ['arrows', 1120, 370, 1310, 565], ['yumi', 530, 190, 700, 525], ['ebira', 975, 520, 1150, 905], ['tachi', 1220, 855, 1495, 955],
  ['sode', 1090, 575, 1265, 865], ['sleeve', 690, 760, 880, 885], ['collar', 780, 560, 1020, 640], ['o-yoroi', 780, 560, 1035, 880],
  ['kusazuri', 790, 870, 1265, 1045], ['saddle-cords', 1030, 1080, 1130, 1270], ['hakama', 640, 930, 900, 1130], ['suneate', 700, 1090, 850, 1245],
  ['saddle', 830, 930, 1030, 1130], ['tiger-skin', 730, 1040, 1050, 1300], ['bridle', 620, 585, 790, 765], ['horse-head', 505, 465, 835, 720],
  ['mane', 760, 525, 885, 845], ['tail', 1445, 975, 1870, 1500], ['rump-tassels', 1110, 935, 1580, 1300], ['chest-tassels', 415, 945, 735, 1175],
];
const partAt = (px, py) => { for (const [id, x0, y0, x1, y1] of REGIONS) if (px >= x0 && px <= x1 && py >= y0 && py <= y1) return id; return py > 1230 ? 'horse-legs' : 'horse-body'; };

export function buildShell(root, img, uniforms){
  const N = Math.ceil(PIC / CELL);
  const c = document.createElement('canvas'); c.width = c.height = PIC;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, PIC, PIC); g.drawImage(img, 0, 0, PIC, PIC);
  const d = g.getImageData(0, 0, PIC, PIC).data;
  let mask = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++){
    let n = 0;
    for (let y = j * CELL; y < Math.min(PIC, (j + 1) * CELL); y += 2) for (let x = i * CELL; x < Math.min(PIC, (i + 1) * CELL); x += 2){
      const k = (y * PIC + x) * 4; if (Math.min(d[k], d[k + 1], d[k + 2]) < 226) n++;
    }
    mask[j * N + i] = n >= 2 ? 1 : 0;
  }
  // grow by one cell so the pillow reaches past the outline (the paper is cut away again in the shader)
  const grown = mask.slice();
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) if (!mask[j * N + i] && (mask[j * N + i - 1] || mask[j * N + i + 1] || mask[(j - 1) * N + i] || mask[(j + 1) * N + i])) grown[j * N + i] = 1;
  mask = grown;
  // distance from the outline, in cells (two-pass chamfer)
  const D = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) D[k] = mask[k] ? 1e4 : 0;
  const at = (i, j) => (i < 0 || j < 0 || i >= N || j >= N) ? 0 : D[j * N + i];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (D[j * N + i]) D[j * N + i] = Math.min(D[j * N + i], at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + 1.41, at(i + 1, j - 1) + 1.41);
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) if (D[j * N + i]) D[j * N + i] = Math.min(D[j * N + i], at(i + 1, j) + 1, at(i, j + 1) + 1, at(i + 1, j + 1) + 1.41, at(i - 1, j + 1) + 1.41);
  // corner heights
  const cornerH = (ci, cj) => {
    let s = 0, n = 0, out = false;
    for (const [di, dj] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]){
      const i = ci + di, j = cj + dj;
      if (i < 0 || j < 0 || i >= N || j >= N || !mask[j * N + i]){ out = true; continue; }
      s += D[j * N + i]; n++;
    }
    if (out || !n) return 0;
    const dpx = (s / n) * CELL;
    return HCAP * Math.sqrt(Math.min(1, dpx / DMAX));
  };
  // one pillow per part
  const groups = {};
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++){
    if (!mask[j * N + i]) continue;
    const id = partAt((i + .5) * CELL, (j + .5) * CELL);
    (groups[id] ||= []).push([i, j]);
  }
  const material = new THREE.MeshStandardMaterial({ color: 0x4a3f35, roughness: .85, metalness: 0, side: THREE.DoubleSide });
  material.userData.painted = false;
  material.userData.paintAll = true;
  patch(material, uniforms);
  root.updateMatrixWorld(true);
  const parts = root.userData.parts, pickables = root.userData.pickables;
  for (const [id, cells] of Object.entries(groups)){
    const host = parts[id]; if (!host) continue;
    const pos = [], idx = [], map = new Map();
    const vert = (ci, cj, side) => {
      const key = (cj * (N + 1) + ci) * 2 + side;
      let v = map.get(key);
      if (v === undefined){
        const h = cornerH(ci, cj);
        v = pos.length / 3; map.set(key, v);
        pos.push((900 - ci * CELL * 1) / S, (1600 - cj * CELL) / S, (side ? h : -h) + ZOFF);
      }
      return v;
    };
    for (const [i, j] of cells){
      const a = vert(i, j, 0), b = vert(i + 1, j, 0), cc = vert(i + 1, j + 1, 0), dd = vert(i, j + 1, 0);
      idx.push(a, cc, b, a, dd, cc);                       // the side that faces the picture (−z)
      const a2 = vert(i, j, 1), b2 = vert(i + 1, j, 1), c2 = vert(i + 1, j + 1, 1), d2 = vert(i, j + 1, 1);
      idx.push(a2, b2, c2, a2, c2, d2);
    }
    // x runs the other way on screen (+x is picture-left); vertices above were written in world metres
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    geo.applyMatrix4(new THREE.Matrix4().copy(host.matrixWorld).invert());     // parts inside the turned torso / head groups
    const m = material.clone(); m.userData.patched = false; patch(m, uniforms);
    const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.shell = true;
    host.add(mesh); pickables.push(mesh); host.userData.mats.push(m);
  }
}
