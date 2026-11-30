// Armurerie : caractéristiques et modèles des armes tenues en main.
import * as THREE from '../vendor/three.module.min.js';

// mag : capacité. regen : secondes pour récupérer une munition (en continu).
// reloadAll : rechargement complet quand le chargeur est vide. cycle : délai entre deux tirs.
export const WEAPONS = {
  rifle: {
    name: 'Carabine', fun: false, type: 'hitscan', mag: 10, regen: 1.0, cycle: 0.8,
    spread: 0.01, aimSpread: 0, recoil: 0.05, sound: 'rifle',
    desc: 'Réaliste, la seule arme qui compte pour les records. 10 balles, une revient chaque seconde, réarmement de 0,8 s.',
  },
  smg: {
    name: 'Mitraillette', fun: true, type: 'hitscan', mag: 30, reloadAll: 2.5, cycle: 0.09, auto: true, burst: 3,
    spread: 0.035, aimSpread: 0.012, recoil: 0.012, sound: 'smg',
    desc: 'Automatique, chargeur de 30. Garde le doigt sur TIR en visée. Rechargement de 2,5 s.',
  },
  rocket: {
    name: 'Lance-roquettes', fun: true, type: 'rocket', mag: 3, regen: 3.5, cycle: 1.0,
    speed: 60, gravity: 2, radius: 6, spread: 0.01, aimSpread: 0, recoil: 0.09, sound: 'rocket',
    desc: "Roquette qui explose dans un rayon de 6 m : les animaux s'envolent et l'écran tremble.",
  },
  bow: {
    name: 'Arc', fun: true, type: 'arrow', mag: 12, regen: 1.6, cycle: 1.0, silent: true,
    speed: 58, gravity: 9.8, spread: 0.012, aimSpread: 0, recoil: 0.01, sound: 'bow',
    desc: "Flèche qui retombe avec la distance : vise un peu au-dessus. Silencieux, les animaux ne fuient pas.",
  },
  water: {
    name: 'Pistolet à eau', fun: true, type: 'water', mag: 60, regen: 0.06, cycle: 0.06, auto: true, burst: 6, silent: true,
    range: 26, spread: 0.02, aimSpread: 0.01, recoil: 0.002, sound: 'water',
    desc: 'Aucun dégât : le sanglier mouillé fait un bond et détale. +1 par douche. Portée 26 m.',
  },
};

// Corde de l'arc : pull de 0 (repos) à 1 (bandé)
export function setBowDraw(parts, pull) {
  const s = parts.string;
  if (!s) return;
  s.nock.position.z = 0.1 + pull * 0.42;
  for (const [m, y] of [[s.top, 0.62], [s.bottom, -0.62]]) {
    const dz = s.nock.position.z - 0.1, len = Math.hypot(y, dz);
    m.scale.set(1, len, 1);
    m.position.set(0, y / 2, 0.1 + dz / 2);
    m.rotation.x = Math.atan2(dz, y) * (y > 0 ? -1 : -1);
  }
}

export const WEAPON_ORDER = ['rifle', 'smg', 'rocket', 'bow', 'water'];

function mat(color, rough, metal) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal || 0 });
}

// Renvoie { group, rest (position au repos), parts } pour l'arme tenue en main
export function makeWeaponModel(id) {
  const g = new THREE.Group();
  const H = Math.PI / 2;
  const add = (geo, m, x, y, z, rx, rz) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    if (rx) mesh.rotation.x = rx;
    if (rz) mesh.rotation.z = rz;
    g.add(mesh);
    return mesh;
  };
  const parts = {};
  let rest = new THREE.Vector3(0.2, -0.2, -0.5);

  if (id === 'rifle') {
    const walnut = mat(0x4a2c17, 0.55), steel = mat(0x1c1e21, 0.42, 0.35);
    add(new THREE.BoxGeometry(0.046, 0.085, 0.4), walnut, 0, -0.04, 0.2, -0.1);
    add(new THREE.BoxGeometry(0.044, 0.05, 0.36), walnut, 0, -0.012, -0.18);
    add(new THREE.BoxGeometry(0.038, 0.046, 0.22), steel, 0, 0.014, -0.02);
    add(new THREE.CylinderGeometry(0.0105, 0.012, 0.66, 10), steel, 0, 0.02, -0.45, H);
    add(new THREE.CylinderGeometry(0.0135, 0.0135, 0.3, 14), steel, 0, 0.062, -0.05, H);
    add(new THREE.CylinderGeometry(0.021, 0.015, 0.08, 14), steel, 0, 0.062, -0.235, H);
    add(new THREE.CylinderGeometry(0.017, 0.019, 0.06, 14), steel, 0, 0.062, 0.115, H);
    add(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6), steel, 0.04, 0.02, 0.03, 0, H);
    add(new THREE.SphereGeometry(0.011, 8, 6), steel, 0.066, 0.02, 0.03);
  } else if (id === 'smg') {
    const black = mat(0x202224, 0.5, 0.3), poly = mat(0x2d2f2a, 0.8);
    add(new THREE.BoxGeometry(0.05, 0.075, 0.34), black, 0, 0, -0.08);
    add(new THREE.CylinderGeometry(0.011, 0.011, 0.2, 10), black, 0, 0.012, -0.34, H);
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 10), black, 0, 0.012, -0.28, H);
    add(new THREE.BoxGeometry(0.034, 0.17, 0.05), poly, 0, -0.11, -0.12, 0.18);
    add(new THREE.BoxGeometry(0.036, 0.1, 0.045), poly, 0, -0.075, 0.04, -0.3);
    add(new THREE.BoxGeometry(0.03, 0.05, 0.2), poly, 0, -0.01, 0.17);
    add(new THREE.BoxGeometry(0.022, 0.03, 0.06), black, 0, 0.05, -0.08);
    rest = new THREE.Vector3(0.18, -0.19, -0.42);
  } else if (id === 'rocket') {
    const olive = mat(0x4a5130, 0.75), dark = mat(0x23261c, 0.6, 0.2), warhead = mat(0x6b6b5a, 0.5, 0.4);
    add(new THREE.CylinderGeometry(0.055, 0.055, 1.1, 18), olive, 0, 0, -0.15, H);
    add(new THREE.CylinderGeometry(0.068, 0.06, 0.12, 18), dark, 0, 0, 0.42, H);
    add(new THREE.CylinderGeometry(0.06, 0.068, 0.1, 18), dark, 0, 0, -0.68, H);
    add(new THREE.BoxGeometry(0.03, 0.12, 0.05), dark, 0, -0.1, -0.1, 0.2);
    add(new THREE.BoxGeometry(0.03, 0.06, 0.08), dark, 0.07, 0.04, -0.25);
    parts.warhead = add(new THREE.ConeGeometry(0.05, 0.2, 14), warhead, 0, 0, -0.82, -H);
    rest = new THREE.Vector3(0.27, -0.17, -0.36);
  } else if (id === 'bow') {
    const wood = mat(0x5a3a1e, 0.6), grip = mat(0x2a1c12, 0.9), stringMat = mat(0xd8d2c0, 0.8);
    // branches : courbe dans le plan vertical, le ventre vers l'avant
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.62, 0.1), new THREE.Vector3(0, -0.36, -0.03), new THREE.Vector3(0, 0, -0.08),
      new THREE.Vector3(0, 0.36, -0.03), new THREE.Vector3(0, 0.62, 0.1),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.013, 6, false), wood));
    add(new THREE.CylinderGeometry(0.022, 0.022, 0.13, 8), grip, 0, 0, -0.08);
    // corde en deux brins jusqu'au point d'encoche
    const nock = new THREE.Group();
    nock.position.set(0, 0, 0.1);
    g.add(nock);
    const strand = new THREE.CylinderGeometry(0.0022, 0.0022, 1, 4);
    const top = new THREE.Mesh(strand, stringMat), bottom = new THREE.Mesh(strand, stringMat);
    g.add(top, bottom);
    parts.string = { top, bottom, nock };
    const arrow = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.75, 6), mat(0x8a6a3a, 0.7));
    shaft.rotation.x = H;
    shaft.position.z = -0.375;
    arrow.add(shaft);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.05, 6), mat(0x9a9a9a, 0.4, 0.6));
    head.rotation.x = -H;
    head.position.z = -0.77;
    arrow.add(head);
    const fl = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.03, 0.08), mat(0xd04020, 0.9));
    fl.position.z = -0.06;
    arrow.add(fl);
    arrow.position.x = 0.012;
    nock.add(arrow);
    parts.arrow = arrow;
    g.scale.setScalar(0.75);
    rest = new THREE.Vector3(0.1, -0.06, -0.62);
  } else if (id === 'water') {
    const orange = mat(0xff7a1a, 0.4), blue = mat(0x2a7fff, 0.35), yellow = mat(0xffd23a, 0.4);
    const tank = new THREE.MeshStandardMaterial({ color: 0x7fd6ff, roughness: 0.1, transparent: true, opacity: 0.7 });
    add(new THREE.BoxGeometry(0.06, 0.08, 0.3), orange, 0, 0, -0.08);
    add(new THREE.CylinderGeometry(0.014, 0.01, 0.16, 10), blue, 0, 0.01, -0.3, H);
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 16), tank, 0, 0.08, -0.05, H);
    add(new THREE.BoxGeometry(0.04, 0.13, 0.05), blue, 0, -0.09, 0.03, -0.25);
    parts.pump = add(new THREE.BoxGeometry(0.05, 0.04, 0.1), yellow, 0, -0.045, -0.2);
    rest = new THREE.Vector3(0.17, -0.18, -0.42);
  }
  g.traverse((o) => { o.frustumCulled = false; });
  g.position.copy(rest);
  return { group: g, rest, parts };
}
