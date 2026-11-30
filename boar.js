// Sangliers : modèle sculpté en code, pelage, course articulée, comportement.
import * as THREE from '../vendor/three.module.min.js';
import { heightAt } from './world.js';

export const KINDS = {
  male: { label: 'Gros mâle', scale: 1.09, color: 0x75655a, points: 30, speed: 4.6, tusks: true },
  boar: { label: 'Sanglier', scale: 0.87, color: 0x8a7462, points: 10, speed: 4.4 },
  sow: { label: 'Laie meneuse', scale: 0.93, color: 0x947f6b, points: -50, speed: 4.2 },
  cub: { label: 'Marcassin', scale: 0.44, color: 0xc29a66, points: -70, speed: 4.2, stripes: true },
};

// Profil du corps le long de l'échine (z vers la tête) : [z, dessus, dessous, demi-largeur]
const PROFILE = [
  [-0.7, 0.66, 0.5, 0.03],
  [-0.66, 0.71, 0.42, 0.11],
  [-0.58, 0.75, 0.38, 0.17],
  [-0.44, 0.78, 0.36, 0.21],
  [-0.26, 0.79, 0.35, 0.225],
  [-0.06, 0.82, 0.35, 0.235],
  [0.12, 0.89, 0.36, 0.245],
  [0.26, 0.92, 0.38, 0.24],
  [0.38, 0.88, 0.41, 0.22],
  [0.48, 0.82, 0.42, 0.195],
  [0.58, 0.745, 0.425, 0.17],
  [0.68, 0.67, 0.425, 0.148],
  [0.78, 0.6, 0.425, 0.128],
  [0.86, 0.555, 0.425, 0.114],
  [0.92, 0.535, 0.425, 0.106],
  [0.95, 0.53, 0.428, 0.102],
  [0.962, 0.505, 0.455, 0.04],
];

function profileAt(z) {
  for (let i = 0; i < PROFILE.length - 1; i++) {
    const a = PROFILE[i], b = PROFILE[i + 1];
    if (z >= a[0] && z <= b[0]) {
      const t = (z - a[0]) / (b[0] - a[0]);
      return { top: a[1] + (b[1] - a[1]) * t, bottom: a[2] + (b[2] - a[2]) * t, w: a[3] + (b[3] - a[3]) * t };
    }
  }
  const l = PROFILE[z < PROFILE[0][0] ? 0 : PROFILE.length - 1];
  return { top: l[1], bottom: l[2], w: l[3] };
}

// ---------- Textures ----------

function furTexture(stripes) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#bdbdbd';
  g.fillRect(0, 0, 256, 256);
  if (stripes) {
    // rayures claires du marcassin, dans le sens du corps
    for (let i = 0; i < 6; i++) {
      g.fillStyle = 'rgba(255,240,205,0.75)';
      g.fillRect(8 + i * 42, 0, 12, 256);
      g.fillStyle = 'rgba(70,48,28,0.55)';
      g.fillRect(24 + i * 42, 0, 14, 256);
    }
  }
  // poils : traits fins orientés vers l'arrière, pointes plus claires
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, l = 6 + Math.random() * 14;
    const v = Math.random();
    g.strokeStyle = v < 0.55 ? `rgba(30,25,22,${0.25 + Math.random() * 0.4})` : v < 0.85 ? `rgba(120,100,82,${0.2 + Math.random() * 0.3})` : `rgba(235,225,205,${0.2 + Math.random() * 0.35})`;
    g.lineWidth = 0.7 + Math.random() * 0.9;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (Math.random() - 0.5) * 3, y - l);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// Soies dressées (crinière, ventre, joues) : touffes en transparence
function bristleTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 64);
  g.lineCap = 'round';
  for (let i = 0; i < 700; i++) {
    const x = Math.random() * 256, h = 18 + Math.random() * 44, lean = (Math.random() - 0.5) * 16;
    const tip = Math.random() < 0.3;
    g.strokeStyle = tip ? `rgba(175,160,140,0.9)` : `rgba(${28 + Math.random() * 30},${24 + Math.random() * 24},${20 + Math.random() * 20},0.95)`;
    g.lineWidth = 1 + Math.random() * 1.4;
    g.beginPath();
    g.moveTo(x, 64);
    g.quadraticCurveTo(x + lean * 0.3, 64 - h * 0.6, x + lean, 64 - h);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// ---------- Géométrie ----------

// Fusionne des géométries (position, normale, uv, couleur) après transformation
function merge(parts) {
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const nm = new THREE.Matrix3(), v = new THREE.Vector3();
  for (const p of parts) {
    const g = p.geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color;
    const m = p.m || new THREE.Matrix4();
    nm.getNormalMatrix(m);
    const base = pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      nor.push(v.x, v.y, v.z);
      if (U) uv.push(U.getX(i) * (p.uvScale || 1), U.getY(i) * (p.uvScale || 1)); else uv.push(0, 0);
      if (C) col.push(C.getX(i), C.getY(i), C.getZ(i)); else col.push(p.c[0], p.c[1], p.c[2]);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
    else for (let i = 0; i < P.count; i++) idx.push(base + i);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  out.computeBoundingSphere();
  return out;
}

function bodyGeometry() {
  const R = 26, pos = [], uv = [], col = [], idx = [];
  const zs = [];
  for (let z = PROFILE[0][0]; z < 0.945; z += 0.03) zs.push(z);
  zs.push(0.95, 0.962);
  zs.forEach((z) => {
    const p = profileAt(z);
    const cy = (p.top + p.bottom) / 2, hh = (p.top - p.bottom) / 2;
    const snout = z > 0.8 ? (z - 0.8) / 0.16 : 0;
    for (let j = 0; j <= R; j++) {
      const a = (j / R) * Math.PI * 2 - Math.PI / 2;
      const cs = Math.cos(a), sn = Math.sin(a);
      // section en « superellipse » : flancs plats, dos plus étroit (crête), ventre arrondi
      const ex = Math.sign(cs) * Math.pow(Math.abs(cs), 0.8);
      const ey = Math.sign(sn) * Math.pow(Math.abs(sn), 0.9);
      let w = p.w * (sn > 0 ? 1 - 0.32 * sn * sn : 1 - 0.12 * sn * sn);
      // épaule et jambon qui débordent sur les flancs, au-dessus des pattes
      const bulge = 0.13 * Math.exp(-Math.pow((z - 0.25) / 0.11, 2)) + 0.15 * Math.exp(-Math.pow((z + 0.46) / 0.13, 2));
      w *= 1 + bulge * Math.max(0, 1 - Math.abs(sn + 0.25) * 1.4);
      // bajoues
      if (z > 0.5 && z < 0.8) w *= 1 + 0.12 * Math.sin(((z - 0.5) / 0.3) * Math.PI) * Math.max(0, -sn);
      pos.push(ex * w, cy + ey * hh, z);
      uv.push((j / R) * 3, z * 2.4);
      // teinte : dos et flancs grisonnants, ventre, groin et tour des yeux plus sombres
      const mask = z > 0.62 && z < 0.76 && sn > -0.2 && sn < 0.5 ? 0.8 : 1;
      const shade = (0.62 + 0.38 * (0.5 + 0.5 * sn)) * (1 - 0.4 * snout) * mask;
      col.push(shade, shade * 0.97, shade * 0.95);
    }
  });
  for (let i = 0; i < zs.length - 1; i++) for (let j = 0; j < R; j++) {
    const a = i * (R + 1) + j, b = a + 1, c = a + R + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function torsoGeometry() {
  const parts = [{ geo: bodyGeometry() }];
  const M = (x, y, z, rx, ry, rz, s) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(...(s || [1, 1, 1])));
    return m;
  };
  // groin
  parts.push({ geo: new THREE.CylinderGeometry(0.098, 0.1, 0.035, 20), m: M(0, 0.478, 0.958, Math.PI / 2, 0, 0, [1.12, 1, 0.82]), c: [0.4, 0.29, 0.28] });
  for (const sx of [-1, 1]) {
    parts.push({ geo: new THREE.SphereGeometry(0.02, 8, 6), m: M(sx * 0.038, 0.48, 0.976, 0, 0, 0, [0.8, 1.1, 0.5]), c: [0.04, 0.03, 0.03] });
    parts.push({ geo: new THREE.BoxGeometry(0.008, 0.012, 0.26), m: M(sx * 0.1, 0.445, 0.82, 0.05, sx * -0.1), c: [0.08, 0.06, 0.05] });
    // oreilles pointues, un peu couchées vers l'arrière
    const hp = profileAt(0.5);
    parts.push({ geo: new THREE.ConeGeometry(0.055, 0.14, 5), m: M(sx * 0.085, hp.top + 0.04, 0.47, -0.55, 0, -sx * 0.45, [1, 1, 0.45]), c: [0.55, 0.52, 0.5] });
    // yeux
    const ep = profileAt(0.7);
    parts.push({ geo: new THREE.SphereGeometry(0.019, 10, 8), m: M(sx * ep.w * 0.86, ep.top - 0.075, 0.69), c: [0.02, 0.015, 0.012] });
  }
  // queue avec touffe
  parts.push({ geo: new THREE.CylinderGeometry(0.013, 0.008, 0.26, 5), m: M(0, 0.55, -0.72, -0.35), c: [0.45, 0.42, 0.4] });
  parts.push({ geo: new THREE.ConeGeometry(0.025, 0.07, 5), m: M(0, 0.43, -0.77, Math.PI - 0.35), c: [0.25, 0.22, 0.2] });
  return merge(parts);
}

// Soies : rubans verticaux le long de la crête, du ventre et des joues
function bristleGeometry() {
  const pos = [], uv = [], idx = [];
  const ribbon = (pts) => {
    // pts : liste de { x, y, z, h, lean } ; ruban vertical de hauteur h
    const base = pos.length / 3;
    let u = 0;
    pts.forEach((p, i) => {
      if (i > 0) u += Math.hypot(p.z - pts[i - 1].z, p.y - pts[i - 1].y) * 4;
      pos.push(p.x, p.y, p.z, p.x + (p.lean || 0) * p.h, p.y + p.h * (p.dir || 1), p.z - p.h * 0.35);
      uv.push(u, 0, u, 1);
    });
    for (let i = 0; i < pts.length - 1; i++) {
      const a = base + i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  };
  for (const lean of [-0.45, 0, 0.45]) {
    const pts = [];
    for (let z = -0.6; z <= 0.62; z += 0.06) {
      const p = profileAt(z);
      const hump = Math.exp(-Math.pow((z - 0.2) / 0.28, 2));
      pts.push({ x: lean * 0.03, y: p.top - 0.025, z, h: 0.05 + 0.1 * hump - (lean ? 0.02 : 0), lean });
    }
    ribbon(pts);
  }
  // frange du ventre et barbe des joues
  for (const sx of [-1, 1]) {
    const belly = [];
    for (let z = -0.42; z <= 0.36; z += 0.06) {
      const p = profileAt(z);
      belly.push({ x: sx * p.w * 0.6, y: p.bottom + 0.05, z, h: 0.06, dir: -1, lean: sx * 0.6 });
    }
    ribbon(belly);
    const cheek = [];
    for (let z = 0.42; z <= 0.76; z += 0.05) {
      const p = profileAt(z);
      cheek.push({ x: sx * p.w * 0.85, y: p.bottom + 0.07, z, h: 0.055, dir: -1, lean: sx * 0.9 });
    }
    ribbon(cheek);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // éclairage doux : normales vers le haut
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}

// Poils en volume : copies successives du corps, gonflées et couchées vers l'arrière,
// découpées par une texture de brins. Plus la couche est haute, moins il reste de brins.
function strandTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 7000; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 0.7 + Math.random() * 1.1;
    const v = Math.random();
    const col = v < 0.4 ? [62, 52, 44] : v < 0.8 ? [128, 108, 88] : [220, 210, 190];
    const gr = g.createRadialGradient(x, y, 0, x, y, r * 1.6);
    gr.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},1)`);
    gr.addColorStop(0.6, `rgba(${col[0]},${col[1]},${col[2]},0.9)`);
    gr.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
    g.fillStyle = gr;
    g.fillRect(x - r * 2, y - r * 2, r * 4, r * 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  return t;
}

function shellGeometry(body, layers) {
  const P = body.attributes.position, N = body.attributes.normal, U = body.attributes.uv, C = body.attributes.color;
  const pos = [], nor = [], uv = [], col = [], idx = [];
  for (let L = 1; L <= layers; L++) {
    const t = L / layers, base = (L - 1) * P.count;
    const out = 0.006 + 0.032 * t;
    for (let i = 0; i < P.count; i++) {
      const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i);
      // les poils retombent un peu et se couchent vers l'arrière
      pos.push(P.getX(i) + nx * out, P.getY(i) + ny * out - 0.006 * t * t, P.getZ(i) + nz * out - 0.022 * t);
      nor.push(nx, ny, nz);
      uv.push(U.getX(i), U.getY(i));
      const k = 0.8 + 0.45 * t;
      col.push(Math.min(1, C.getX(i) * k), Math.min(1, C.getY(i) * k), Math.min(1, C.getZ(i) * k), 1 - 0.5 * t);
    }
    for (let i = 0; i < body.index.count; i++) idx.push(base + body.index.getX(i));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

let shared = null;

// Distance jusqu'à laquelle on dessine le poil (réduite si l'appareil peine)
let furDistance = 45;
export function setFurDistance(d) { furDistance = d; }

function init() {
  // patte : partie haute (épaule ou cuisse) puis canon et onglon, articulés au genou
  const upper = new THREE.CylinderGeometry(0.1, 0.055, 0.37, 8);
  upper.translate(0, -0.135, 0);
  const lower = merge([
    { geo: new THREE.CylinderGeometry(0.045, 0.031, 0.22, 7).translate(0, -0.11, 0), c: [1, 1, 1] },
    { geo: new THREE.CylinderGeometry(0.03, 0.042, 0.065, 7).translate(0, -0.25, 0.008), c: [0.25, 0.22, 0.2] },
  ]);
  const fur = furTexture(false), furStripes = furTexture(true), bristle = bristleTexture(), strands = strandTexture();
  const bodyOnly = bodyGeometry();
  shared = {
    torso: torsoGeometry(),
    shell: shellGeometry(bodyOnly, 7),
    shellSmall: shellGeometry(bodyOnly, 4),
    bristles: bristleGeometry(),
    upper,
    lower,
    tusk: new THREE.ConeGeometry(0.017, 0.11, 6),
    ivory: new THREE.MeshStandardMaterial({ color: 0xe6dcc4, roughness: 0.45 }),
    mats: {},
  };
  for (const k in KINDS) {
    const K = KINDS[k];
    const map = K.stripes ? furStripes : fur;
    const base = new THREE.Color(K.color);
    shared.mats[k] = {
      body: new THREE.MeshStandardMaterial({ color: base, map, bumpMap: fur, bumpScale: 1.6, roughness: 0.92, metalness: 0, vertexColors: true }),
      leg: new THREE.MeshStandardMaterial({ color: base.clone().multiplyScalar(0.55), map: fur, roughness: 0.95, metalness: 0, vertexColors: true }),
      shell: new THREE.MeshStandardMaterial({ color: base.clone().multiplyScalar(K.stripes ? 1 : 1.15), map: strands, vertexColors: true, alphaTest: 0.5, roughness: 1, metalness: 0 }),
      bristle: new THREE.MeshStandardMaterial({ color: base.clone().lerp(new THREE.Color(0x2a221c), K.stripes ? 0.2 : 0.55), map: bristle, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1, metalness: 0 }),
    };
  }
}

// Allures : avant gauche, avant droite, arrière gauche, arrière droite
const LEGS = [
  { x: 0.115, z: 0.27, y: 0.6, front: true, off: 0 },
  { x: -0.115, z: 0.27, y: 0.6, front: true, off: 0.75 },
  { x: 0.12, z: -0.44, y: 0.6, front: false, off: Math.PI },
  { x: -0.12, z: -0.44, y: 0.6, front: false, off: Math.PI + 0.75 },
];

export class Boar {
  constructor(kind) {
    if (!shared) init();
    const K = KINDS[kind];
    this.kind = kind;
    this.K = K;
    this.alive = true;
    this.wounded = false;
    this.penalized = false;
    this.alerted = false;
    this.baseSpeed = K.speed * (0.9 + Math.random() * 0.25);
    this.speed = this.baseSpeed;
    this.phase = Math.random() * 6;
    this.heading = 0;
    this.route = [];
    this.wp = 0;
    this.deadT = 0;
    this.group = new THREE.Group();
    this.group.scale.setScalar(K.scale * (0.94 + Math.random() * 0.12));
    this.torso = new THREE.Group();
    this.group.add(this.torso);

    const M = shared.mats[kind];
    const body = new THREE.Mesh(shared.torso, M.body);
    body.userData.part = 'body';
    body.castShadow = true;
    this.torso.add(body);
    const bristles = new THREE.Mesh(shared.bristles, M.bristle);
    this.torso.add(bristles);
    this.shell = new THREE.Mesh(K.stripes ? shared.shellSmall : shared.shell, M.shell);
    this.torso.add(this.shell);
    this.dustT = Math.random() * 0.2;
    if (K.tusks) {
      for (const sx of [-1, 1]) {
        const tusk = new THREE.Mesh(shared.tusk, shared.ivory);
        tusk.position.set(sx * 0.105, 0.455, 0.86);
        tusk.rotation.set(0.15, 0, -sx * 0.6);
        this.torso.add(tusk);
      }
    }

    this.legs = [];
    for (const L of LEGS) {
      const hip = new THREE.Group();
      hip.position.set(L.x, L.y, L.z);
      const up = new THREE.Mesh(shared.upper, M.leg);
      up.userData.part = 'leg';
      up.castShadow = true;
      hip.add(up);
      const knee = new THREE.Group();
      knee.position.y = -0.3;
      const low = new THREE.Mesh(shared.lower, M.leg);
      low.userData.part = 'leg';
      knee.add(low);
      hip.add(knee);
      this.group.add(hip);
      this.legs.push({ hip, knee, L });
    }
    this.group.traverse((o) => { o.userData.boar = this; });
  }

  place(x, z) {
    this.group.position.set(x, heightAt(x, z), z);
  }

  setRoute(points) {
    this.route = points;
    this.wp = 0;
    const p = points[0];
    this.heading = Math.atan2(p.x - this.group.position.x, p.z - this.group.position.z);
    this.group.rotation.y = this.heading;
  }

  // Fuite au coup de feu : accélère et change de direction
  alert() {
    if (!this.alive || this.alerted) return;
    this.alerted = true;
    this.speed = Math.min(8, this.baseSpeed * (1.35 + Math.random() * 0.25)) * (this.wounded ? 0.55 : 1);
    const pos = this.group.position;
    let a = this.heading + (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.8);
    // ne pas foncer sur le mirador
    const toStand = Math.atan2(-pos.x, -pos.z);
    const diff = Math.atan2(Math.sin(a - toStand), Math.cos(a - toStand));
    if (Math.abs(diff) < 0.6) a = toStand + Math.sign(diff || 1) * 0.9;
    this.route = [
      { x: pos.x + Math.sin(a) * 30, z: pos.z + Math.cos(a) * 30 },
      { x: pos.x + Math.sin(a) * 160, z: pos.z + Math.cos(a) * 160 },
    ];
    this.wp = 0;
  }

  wound() {
    this.wounded = true;
    this.speed *= 0.55;
  }

  kill() {
    this.alive = false;
    this.deadT = 0;
    this.fallSide = Math.random() < 0.5 ? -1 : 1;
  }

  // Explosion : l'animal s'envole puis retombe
  launch(vx, vy, vz) {
    this.kill();
    this.fly = { vx, vy, vz, sx: (Math.random() - 0.5) * 9, sz: (Math.random() - 0.5) * 9 };
  }

  // Jet d'eau : bond sur place puis fuite
  splash() {
    if (!this.alive) return false;
    const now = performance.now();
    if (this.lastSplash && now - this.lastSplash < 900) return false;
    this.lastSplash = now;
    this.hopT = 0.55;
    this.alerted = false;
    this.alert();
    return true;
  }

  pose(ph, amp, flex) {
    for (const { hip, knee, L } of this.legs) {
      const p = ph + L.off;
      hip.rotation.x = -Math.sin(p) * amp;
      const lift = Math.max(0, Math.cos(p));
      knee.rotation.x = (L.front ? 1 : 0.8) * flex * lift;
    }
  }

  // Renvoie false quand l'animal doit être retiré de la scène
  update(dt, world) {
    const g = this.group, pos = g.position;
    if (this.fly) {
      const f = this.fly;
      f.vy -= 9.8 * dt;
      pos.x += f.vx * dt; pos.y += f.vy * dt; pos.z += f.vz * dt;
      g.rotation.x += f.sx * dt; g.rotation.z += f.sz * dt;
      this.pose(this.phase += dt * 20, 0.9, 1.2);
      const gy = heightAt(pos.x, pos.z);
      if (pos.y <= gy && f.vy < 0) {
        pos.y = gy;
        this.fly = null;
        g.rotation.x = 0;
        g.rotation.z = this.fallSide * 1.45;
        this.deadT = 0.5;
        this.speed = 0;
      }
      return true;
    }
    if (!this.alive) {
      this.deadT += dt;
      const t = Math.min(1, this.deadT / 0.45);
      const k = 1 - (1 - t) * (1 - t);
      g.rotation.z = this.fallSide * k * 1.45;
      const slide = this.speed * Math.max(0, 1 - this.deadT * 1.6) * dt;
      pos.x += Math.sin(this.heading) * slide;
      pos.z += Math.cos(this.heading) * slide;
      pos.y = heightAt(pos.x, pos.z) + k * 0.2 * g.scale.x;
      for (const { hip, knee } of this.legs) { hip.rotation.x *= 0.9; knee.rotation.x *= 0.9; }
      return this.deadT < 30;
    }
    const camDist = Math.hypot(pos.x, pos.z);
    this.shell.visible = camDist < furDistance;
    if (this.shell.visible && !this.K.stripes) this.shell.geometry = camDist < 20 ? shared.shell : shared.shellSmall;
    const target = this.route[this.wp];
    if (!target) return false;
    const dx = target.x - pos.x, dz = target.z - pos.z, dist = Math.hypot(dx, dz);
    if (dist < 3) {
      this.wp++;
      if (this.wp >= this.route.length) return false;
    }
    const want = Math.atan2(dx, dz);
    const diff = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
    const turn = 2.6 * dt;
    this.heading += Math.max(-turn, Math.min(turn, diff));
    pos.x += Math.sin(this.heading) * this.speed * dt;
    pos.z += Math.cos(this.heading) * this.speed * dt;
    world.pushOut(pos, 0.35 * g.scale.x);
    // garder ses distances avec le mirador
    const r = Math.hypot(pos.x, pos.z);
    if (r < 6) { pos.x *= 6 / r; pos.z *= 6 / r; }
    g.rotation.y = this.heading;
    // léger roulis dans les virages
    g.rotation.z = -Math.max(-0.12, Math.min(0.12, diff * 0.25));

    // galop : foulée proportionnelle à la vitesse, pattes fléchies au retour
    const stride = this.speed / (1.25 * g.scale.x);
    this.phase += dt * stride * 2.2;
    const run = Math.min(1, this.speed / 6);
    const amp = (0.35 + 0.4 * run) * (this.wounded ? 0.6 : 1);
    this.pose(this.phase, amp, 0.6 + 0.7 * run);
    const ph = this.phase;
    this.torso.position.y = Math.abs(Math.sin(ph + 0.4)) * (0.025 + 0.035 * run);
    this.torso.rotation.x = Math.sin(ph + 0.9) * (0.03 + 0.05 * run) + (this.wounded ? 0.08 : 0);
    pos.y = heightAt(pos.x, pos.z);
    if (this.hopT > 0) {
      this.hopT -= dt;
      const t = 1 - Math.max(0, this.hopT) / 0.55;
      pos.y += Math.sin(t * Math.PI) * 0.9 * g.scale.x;
      this.torso.rotation.x -= Math.sin(t * Math.PI) * 0.35;
    }
    return r < 125;
  }
}
