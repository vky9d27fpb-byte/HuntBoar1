// HuntBoar — menus, boucle de jeu, visée, tir, armes, vagues, score.
import * as THREE from './three.module.min.js';
import { buildWorld, heightAt, NEIGHBOURS, MAPS } from './world.js';
import { Boar, KINDS, setFurDistance } from './boar.js';
import { WEAPONS, WEAPON_ORDER, makeWeaponModel, setBowDraw } from './weapons.js';
import * as sfx from './audio.js';

const $ = (id) => document.getElementById(id);
const HUNT_DURATION = 240, EYE_HEIGHT = 3.9;
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- Réglages enregistrés ----------
const SETTINGS_KEY = 'huntboar.settings';
const DEFAULTS = { v: 2, dot: 2, reticle: 'duplex', optics: 'reddot', sens: 1, fireSide: 'left', sound: true, haptics: true, weapon: 'rifle', map: 'foret' };
let settings = { ...DEFAULTS };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch (e) { /* stockage indisponible */ }
// Mise à jour des anciens réglages : le point rouge devient l'optique par défaut
if (settings.v !== 2) { settings.v = 2; settings.optics = 'reddot'; }
if (!WEAPONS[settings.weapon]) settings.weapon = 'rifle';
if (!MAPS[settings.map]) settings.map = 'foret';
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* stockage indisponible */ }
}
const recordKey = (map) => 'huntboar.record.' + map;
function getRecord(map) {
  try { return parseInt(localStorage.getItem(recordKey(map)) || '0', 10) || 0; } catch (e) { return 0; }
}
function setRecord(map, v) {
  try { localStorage.setItem(recordKey(map), String(v)); } catch (e) { /* stockage indisponible */ }
}
function vibrate(ms) {
  if (settings.haptics && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) { /* non pris en charge */ } }
}
sfx.setSoundEnabled(settings.sound);

// ---------- Rendu ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const camera = new THREE.PerspectiveCamera(52, 1, 0.06, 1200);
camera.rotation.order = 'YXZ';
camera.position.set(0, EYE_HEIGHT, 0);
const muzzleLight = new THREE.PointLight(0xffc27a, 0, 14);
muzzleLight.position.set(0.17, -0.1, -1.2);
camera.add(muzzleLight);

let scene = null, world = null, loadedMap = null;

// ---------- Effets ----------
const softTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
let puffs = [], drops = [], fireball = null, boomLight = null, projectiles = [], stuck = [];

function makeFx() {
  puffs = [];
  for (let i = 0; i < 90; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, transparent: true, depthWrite: false, opacity: 0 }));
    s.visible = false;
    scene.add(s);
    puffs.push({ s, life: 0, max: 1, size: 1, rise: 0.5, op: 0.75 });
  }
  drops = [];
  const dropMat = new THREE.SpriteMaterial({ map: softTex, color: 0xcfeaff, transparent: true, depthWrite: false, opacity: 0.85 });
  for (let i = 0; i < 110; i++) {
    const s = new THREE.Sprite(dropMat);
    s.visible = false;
    scene.add(s);
    drops.push({ s, life: 0, v: new THREE.Vector3() });
  }
  fireball = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xffa040, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  fireball.visible = false;
  scene.add(fireball);
  boomLight = new THREE.PointLight(0xffa050, 0, 60);
  scene.add(boomLight);
  projectiles = [];
  stuck = [];
}

function puff(point, color, size, life, rise, op) {
  const p = puffs.find((q) => q.life <= 0) || puffs[(Math.random() * puffs.length) | 0];
  p.s.position.copy(point);
  p.s.material.color.set(color);
  p.size = size;
  p.max = p.life = life || 0.6;
  p.rise = rise === undefined ? 0.5 : rise;
  p.op = op || 0.75;
  p.s.visible = true;
}

function disposeScene(sc) {
  sc.remove(camera);
  sc.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) {
      for (const k of ['map', 'bumpMap']) if (m[k] && m[k] !== softTex) m[k].dispose();
      m.dispose();
    }
  });
}

function loadMap(id) {
  if (scene) disposeScene(scene);
  for (const b of boars) b.group.parent && b.group.parent.remove(b.group);
  boars = [];
  scene = new THREE.Scene();
  scene.add(camera);
  world = buildWorld(scene, renderer, id);
  if (!renderer.shadowMap.enabled) world.sun.castShadow = false;
  makeFx();
  loadedMap = id;
}

// ---------- Arme en main ----------
let weaponId = settings.weapon, W = WEAPONS[weaponId], weapon = null;
function equip(id) {
  if (weapon) camera.remove(weapon.group);
  weaponId = id;
  W = WEAPONS[id];
  weapon = makeWeaponModel(id);
  camera.add(weapon.group);
}
equip(weaponId);

// ---------- État ----------
let mode = 'menu';
let yaw = 0, pitch = -0.08, yawT = 0, pitchT = -0.08, recoil = 0, shake = 0;
let aiming = false, zoom = 4;
let ammo = W.mag, regenT = 0, reloadT = 0, cycleT = 0, burstLeft = 0, triggerHeld = false, emptyT = 0;
let timeLeft = HUNT_DURATION, waveTimer = 3;
let boars = [];
let stats;
let lastHud = '';
let ambient = { bark: 3, beaters: 6, grunt: 2 };

function resetStats() {
  stats = { score: 0, shots: 0, hits: 0, kills: { male: 0, boar: 0, sow: 0, cub: 0 }, bonus: {}, bonusPts: 0, danger: 0, showers: 0, streak: 0, chain: 0, lastKill: -99, fun: false };
}
resetStats();

// ---------- Interface ----------
function toast(text, cls) {
  const d = document.createElement('div');
  d.className = 'toast ' + (cls || '');
  d.textContent = text;
  $('toasts').appendChild(d);
  setTimeout(() => d.remove(), 1900);
}
function addBonus(name, pts) {
  stats.score += pts;
  stats.bonusPts += pts;
  stats.bonus[name] = (stats.bonus[name] || 0) + 1;
  toast(name + ' +' + pts, 'good');
}

// Vraie lunette seulement pour la carabine réglée sur « lunette »
function usesScope() {
  return weaponId === 'rifle' && settings.optics === 'scope';
}
function setAiming(v) {
  aiming = v;
  const scope = v && usesScope();
  $('scope').hidden = !scope;
  $('reddot').hidden = !v || scope;
  $('zoomWrap').hidden = !scope;
  $('fireBtn').hidden = !v;
  $('hip').hidden = v;
  $('aimBtn').classList.toggle('on', v);
  weapon.group.visible = !v;
  if (!v) triggerHeld = false;
}
function baseFov() {
  return innerWidth >= innerHeight ? 52 : 78;
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- Réticules ----------
const RETICLES = {
  duplex: 'Duplex',
  fin: 'Croix fine',
  point: 'Croix et point',
  cercle: 'Cercle',
  chevron: 'Chevron',
};
function reticleSVG(style, color, glow) {
  const c = color;
  const thin = (x1, y1, x2, y2, w) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w || 0.7}"/>`;
  const post = (x1, y1, x2, y2) => thin(x1, y1, x2, y2, 4.5);
  let s = '';
  if (style === 'duplex') {
    s = post(-100, 0, -28, 0) + post(28, 0, 100, 0) + post(0, 28, 0, 100) + post(0, -100, 0, -28) + thin(-28, 0, 28, 0) + thin(0, -28, 0, 28);
  } else if (style === 'fin') {
    s = thin(-100, 0, 100, 0, 0.6) + thin(0, -100, 0, 100, 0.6);
  } else if (style === 'point') {
    s = thin(-100, 0, -6, 0, 0.6) + thin(6, 0, 100, 0, 0.6) + thin(0, -100, 0, -6, 0.6) + thin(0, 6, 0, 100, 0.6) + `<circle r="2.2" fill="${glow || c}"/>`;
  } else if (style === 'cercle') {
    s = thin(-100, 0, -20, 0, 0.6) + thin(20, 0, 100, 0, 0.6) + thin(0, -100, 0, -20, 0.6) + thin(0, 20, 0, 100, 0.6) + `<circle r="16" fill="none" stroke="${c}" stroke-width="0.9"/><circle r="1.8" fill="${glow || c}"/>`;
  } else {
    s = post(-100, 0, -22, 0) + post(22, 0, 100, 0) + post(0, 22, 0, 100) + `<path d="M -6 9 L 0 0 L 6 9" fill="none" stroke="${glow || c}" stroke-width="1.6"/>`;
  }
  return `<svg viewBox="-100 -100 200 200" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
}
function redDotSVG() {
  const r = '#ff3b2f';
  return `<svg viewBox="-10 -10 20 20"><circle r="1.25" fill="${r}"/></svg>`;
}
function applyReticle() {
  $('reticle').innerHTML = reticleSVG(settings.reticle, '#0b0b0b', '#ff3b2f');
  $('reddotMark').innerHTML = redDotSVG(settings.reticle);
  // intensité du point rouge : de 1 (discret) à 5 (très lumineux)
  const lvl = Math.min(5, Math.max(1, settings.dot | 0));
  const mark = $('reddotMark');
  mark.style.opacity = [0.4, 0.55, 0.7, 0.85, 1][lvl - 1];
  mark.style.filter = lvl <= 2 ? 'none' : `drop-shadow(0 0 ${(lvl - 2) * 0.6}px rgba(255,60,40,.85))`;
}

function applySettingsUI() {
  document.body.classList.toggle('fire-right', settings.fireSide === 'right');
  applyReticle();
  sfx.setSoundEnabled(settings.sound);
}

// ---------- Visée ----------
let aimId = null, lastX = 0, lastY = 0, downX = 0, downY = 0, downT = 0;
canvas.addEventListener('pointerdown', (e) => {
  if (aimId !== null) return;
  aimId = e.pointerId;
  lastX = downX = e.clientX;
  lastY = downY = e.clientY;
  downT = performance.now();
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== aimId || mode !== 'play') return;
  const k = 0.0042 * (camera.fov / 52) * settings.sens;
  yawT -= (e.clientX - lastX) * k;
  pitchT = Math.max(-0.95, Math.min(0.6, pitchT - (e.clientY - lastY) * k));
  lastX = e.clientX;
  lastY = e.clientY;
});
const endAim = (e) => {
  if (e.pointerId !== aimId) return;
  aimId = null;
  const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
  if (e.type === 'pointerup' && mode === 'play' && moved < 10 && performance.now() - downT < 300) {
    burstLeft = W.auto ? W.burst : 1;
  }
};
canvas.addEventListener('pointerup', endAim);
canvas.addEventListener('pointercancel', endAim);
$('aimBtn').addEventListener('click', () => { if (mode === 'play') setAiming(!aiming); });
$('fireBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  $('fireBtn').setPointerCapture(e.pointerId);
  triggerHeld = true;
  if (!W.auto) burstLeft = 1;
});
const release = () => { triggerHeld = false; };
$('fireBtn').addEventListener('pointerup', release);
$('fireBtn').addEventListener('pointercancel', release);
$('zoom').addEventListener('input', (e) => { zoom = parseFloat(e.target.value); $('zoomVal').textContent = '×' + zoom; });
addEventListener('keydown', (e) => {
  if (mode !== 'play' || e.repeat) return;
  if (e.code === 'Space') { triggerHeld = true; if (!W.auto) burstLeft = 1; }
  if (e.code === 'KeyZ' || e.code === 'ShiftLeft') setAiming(!aiming);
});
addEventListener('keyup', (e) => { if (e.code === 'Space') triggerHeld = false; });

// ---------- Tir ----------
const raycaster = new THREE.Raycaster();
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _m = new THREE.Vector3();

function tryFire() {
  if (mode !== 'play' || cycleT > 0) return;
  if (ammo <= 0) {
    burstLeft = 0;
    if (emptyT <= 0) { sfx.playEmpty(); emptyT = 0.6; if (!W.reloadAll) toast('Plus de munitions', 'bad'); }
    return;
  }
  ammo--;
  cycleT = W.cycle;
  if (burstLeft > 0) burstLeft--;
  if (W.reloadAll && ammo === 0) reloadT = 0;
  doFire();
}

function muzzleWorld(target) {
  return target.set(0.17, -0.12, -0.9).applyMatrix4(camera.matrixWorld);
}

function doFire() {
  stats.shots++;
  if (W.fun) stats.fun = true;
  sfx.playShot(W.sound);
  camera.updateMatrixWorld(true);
  camera.getWorldPosition(_o);
  camera.getWorldDirection(_d);
  const sp = aiming ? W.aimSpread : W.spread;
  if (sp > 0) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * sp;
    _d.x += Math.cos(a) * r; _d.y += Math.sin(a) * r * 0.7; _d.z += Math.sin(a) * r;
    _d.normalize();
  }
  recoil += W.recoil * (aiming ? 0.35 : 1);
  vibrate(W.type === 'rocket' ? 70 : W.type === 'water' ? 0 : 25);
  if (!W.silent) {
    muzzleLight.intensity = W.type === 'rocket' ? 90 : 60;
    $('flash').classList.remove('go');
    void $('flash').offsetWidth;
    $('flash').classList.add('go');
  }

  if (W.type === 'hitscan') {
    const block = world.rayBlock(_o, _d, 400);
    raycaster.set(_o, _d);
    raycaster.far = block.dist;
    const hit = firstBoarHit();
    if (hit) handleHit(hit.object.userData.boar, hit.point, hit.object.userData.part, hit.distance);
    else {
      stats.streak = 0;
      if (block.kind !== 'none') {
        _p.copy(_o).addScaledVector(_d, block.dist - 0.1);
        puff(_p, block.kind === 'tree' ? 0x8a7a66 : 0x6b5a40, block.kind === 'tree' ? 0.7 : 1.3);
      }
    }
    checkDanger(_o, _d);
  } else if (W.type === 'rocket' || W.type === 'arrow') {
    spawnProjectile(W.type, _o, _d);
    if (weapon.parts.warhead) weapon.parts.warhead.visible = false;
    if (weapon.parts.arrow) weapon.parts.arrow.visible = false;
    checkDanger(_o, _d);
  } else if (W.type === 'water') {
    const block = world.rayBlock(_o, _d, W.range);
    raycaster.set(_o, _d);
    raycaster.far = Math.min(block.dist, W.range);
    const hit = firstBoarHit();
    if (hit) {
      const b = hit.object.userData.boar;
      if (b.splash()) {
        stats.showers++;
        stats.hits++;
        stats.score += 1;
        sfx.playSplash(b.group.position);
        toast('Douche ! +1', 'good');
      }
    }
    muzzleWorld(_m);
    for (let i = 0; i < 3; i++) {
      const dp = drops.find((q) => q.life <= 0);
      if (!dp) break;
      dp.s.position.copy(_m);
      dp.v.copy(_d).multiplyScalar(17 + Math.random() * 3);
      dp.v.x += (Math.random() - 0.5) * 0.6; dp.v.y += (Math.random() - 0.5) * 0.6 + 1.2; dp.v.z += (Math.random() - 0.5) * 0.6;
      dp.life = 1.3;
      dp.s.scale.setScalar(0.07 + Math.random() * 0.06);
      dp.s.visible = true;
    }
  }
  if (!W.silent) for (const b of boars) b.alert();
}

function firstBoarHit() {
  const targets = boars.filter((b) => b.alive).map((b) => b.group);
  for (const h of raycaster.intersectObjects(targets, true)) {
    if (h.object.userData.part) return h;
  }
  return null;
}

function scoreKill(b, oneShot, dist) {
  const K = b.K;
  stats.kills[b.kind]++;
  if (K.points > 0) {
    stats.score += K.points;
    toast(K.label + ' +' + K.points, 'good');
    if (oneShot) addBonus('Une seule balle', 5);
    if (dist >= 80) addBonus('Tir lointain', 10);
    const now = HUNT_DURATION - timeLeft;
    stats.chain = now - stats.lastKill < 4 ? stats.chain + 1 : 1;
    stats.lastKill = now;
    if (stats.chain === 2) addBonus('Doublé', 15);
    if (stats.chain === 3) addBonus('Triplé', 30);
  }
}

function penalize(b) {
  const K = b.K;
  if (K.points < 0 && !b.penalized) {
    b.penalized = true;
    stats.score += K.points;
    sfx.playPenalty();
    vibrate(120);
    toast(K.label + ' ' + K.points, 'bad');
  }
}

function handleHit(b, point, part, distance) {
  stats.hits++;
  stats.streak++;
  sfx.playHit();
  puff(point, 0x5a1410, 0.5 * b.group.scale.x + 0.3);
  const local = b.group.worldToLocal(point.clone());
  const front = part === 'body' && local.z > -0.18;
  const wasWounded = b.wounded;
  penalize(b);
  if (front || wasWounded) {
    b.kill();
    scoreKill(b, !wasWounded, distance);
  } else {
    b.wound();
    b.alert();
    toast('Blessé : il faut une 2ᵉ balle');
  }
  if (stats.streak >= 5) { stats.streak = 0; addBonus('Série de 5', 20); }
}

// Tir dangereux : la trajectoire passe à moins de 10 m d'un voisin (sans compter les arbres)
function checkDanger(o, d) {
  let len = 400;
  for (let t = 1; t < 400; t += 1) {
    if (o.y + d.y * t < heightAt(o.x + d.x * t, o.z + d.z * t)) { len = t; break; }
  }
  for (const n of NEIGHBOURS) {
    const ny = heightAt(n.x, n.z) + 3.6;
    _p.set(n.x, ny, n.z).sub(o);
    const t = Math.max(0, Math.min(len, _p.dot(d)));
    const dx = o.x + d.x * t - n.x, dy = o.y + d.y * t - ny, dz = o.z + d.z * t - n.z;
    if (Math.hypot(dx, dy, dz) < 10) {
      stats.score -= 100;
      stats.danger++;
      sfx.playPenalty();
      vibrate(200);
      toast('Tir dangereux vers un voisin −100', 'bad');
      return;
    }
  }
}

// ---------- Projectiles (roquette, flèche) ----------
const rocketGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.5, 10).rotateX(Math.PI / 2);
const arrowGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.75, 6).rotateX(Math.PI / 2);
const rocketMat = new THREE.MeshStandardMaterial({ color: 0x5a5f48, roughness: 0.6, metalness: 0.3 });
const arrowMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.7 });
const fletchMat = new THREE.MeshStandardMaterial({ color: 0xd04020, roughness: 0.9 });

function spawnProjectile(type, o, d) {
  const mesh = new THREE.Mesh(type === 'rocket' ? rocketGeo : arrowGeo, type === 'rocket' ? rocketMat : arrowMat);
  if (type === 'arrow') {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.035, 0.09), fletchMat);
    f.position.z = 0.32;
    mesh.add(f);
  }
  muzzleWorld(_m);
  mesh.position.copy(_m).lerp(o, 0.5);
  scene.add(mesh);
  projectiles.push({ type, mesh, vel: d.clone().multiplyScalar(W.speed), g: W.gravity, life: 7, trail: 0, start: o.clone() });
}

const _prev = new THREE.Vector3(), _dir = new THREE.Vector3();
function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const pr = projectiles[i], m = pr.mesh;
    pr.life -= dt;
    _prev.copy(m.position);
    pr.vel.y -= pr.g * dt;
    m.position.addScaledVector(pr.vel, dt);
    _dir.subVectors(m.position, _prev);
    const len = _dir.length();
    _dir.divideScalar(len || 1);
    m.lookAt(_m.copy(m.position).add(_dir));
    if (pr.type === 'rocket') {
      pr.trail -= dt;
      if (pr.trail <= 0) { pr.trail = 0.02; puff(m.position, 0xbdbab0, 0.5, 1.3, 0.3, 0.55); }
    }
    // collision : sanglier, tronc ou sol sur le trajet de cette image
    let hitPoint = null, boarHit = null;
    const block = world.rayBlock(_prev, _dir, len);
    raycaster.set(_prev, _dir);
    raycaster.far = block.kind === 'tree' ? block.dist : len;
    const h = firstBoarHit();
    if (h) { hitPoint = h.point; boarHit = h; }
    else if (block.kind === 'tree') hitPoint = _prev.clone().addScaledVector(_dir, block.dist);
    else if (m.position.y <= heightAt(m.position.x, m.position.z)) {
      hitPoint = m.position.clone();
      hitPoint.y = heightAt(hitPoint.x, hitPoint.z);
    }
    if (hitPoint || pr.life <= 0) {
      projectiles.splice(i, 1);
      if (pr.type === 'rocket') {
        scene.remove(m);
        explode(hitPoint || m.position.clone());
      } else if (boarHit) {
        scene.remove(m);
        const dist = pr.start.distanceTo(hitPoint);
        handleHit(boarHit.object.userData.boar, hitPoint, boarHit.object.userData.part, dist);
      } else if (hitPoint) {
        m.position.copy(hitPoint).addScaledVector(_dir, -0.25);
        stuck.push({ mesh: m, life: 8 });
        sfx.playImpact(hitPoint, true);
        stats.streak = 0;
      } else scene.remove(m);
    }
  }
  for (let i = stuck.length - 1; i >= 0; i--) {
    stuck[i].life -= dt;
    if (stuck[i].life <= 0) { scene.remove(stuck[i].mesh); stuck.splice(i, 1); }
  }
}

let boomT = 0;
function explode(point) {
  sfx.playExplosion(point);
  vibrate(160);
  fireball.position.copy(point).add(_m.set(0, 1, 0));
  fireball.visible = true;
  boomT = 0.45;
  boomLight.position.copy(point).add(_m.set(0, 2, 0));
  boomLight.intensity = 400;
  const dist = point.distanceTo(camera.position);
  shake = Math.max(shake, 0.05 * Math.max(0.25, 1 - dist / 120));
  for (let i = 0; i < 10; i++) {
    _p.copy(point).add(_m.set(rnd(-2, 2), rnd(0.3, 2.5), rnd(-2, 2)));
    puff(_p, i < 4 ? 0x5a4632 : 0x5c5a55, rnd(3, 5.5), rnd(1.8, 3), rnd(0.6, 1.4), 0.7);
  }
  let hits = 0;
  for (const b of boars) {
    if (!b.alive) continue;
    const bp = b.group.position;
    const d = Math.hypot(bp.x - point.x, bp.z - point.z, (bp.y + 0.5) - point.y);
    if (d > W.radius) continue;
    const k = 1 - d / W.radius;
    const hx = (bp.x - point.x) / (d || 1), hz = (bp.z - point.z) / (d || 1);
    penalize(b);
    b.launch(hx * (4 + 8 * k), 7 + 9 * k, hz * (4 + 8 * k));
    scoreKill(b, true, camera.position.distanceTo(bp));
    hits++;
  }
  if (hits) { stats.hits += hits; stats.streak += hits; if (stats.streak >= 5) { stats.streak = 0; addBonus('Série de 5', 20); } }
  else stats.streak = 0;
  for (const b of boars) b.alert();
}

// ---------- Vagues ----------
// Forêt : départ caché dans les arbres à 55-75 m, passage à 6-25 m du poste, puis fuite
function forestRoute() {
  const th = rnd(-1.4, 1.4), R = rnd(60, 74) + (Math.abs(th) < 0.6 ? 8 : 0);
  const x0 = Math.sin(th) * R, z0 = -Math.cos(th) * R;
  const side = Math.random() < 0.5 ? -1 : 1;
  if (Math.random() < 0.5) {
    // traversée de la clairière devant le mirador
    const zc = rnd(-15, -7);
    return { x0, z0, route: [{ x: -side * rnd(10, 18), z: zc - rnd(2, 5) }, { x: side * rnd(2, 6), z: zc }, { x: side * rnd(28, 38), z: zc + rnd(-3, 6) }, { x: side * 135, z: rnd(-40, 40) }] };
  }
  // passage au ras du mirador, puis vers l'arrière
  const x2 = side * rnd(6, 12);
  return { x0, z0, route: [{ x: x2, z: rnd(-12, -7) }, { x: x2 * 1.1, z: rnd(-1, 5) }, { x: x2 + side * rnd(10, 40), z: 135 }] };
}

// Maïs : départ caché dans le maïs, sortie à 8-30 m du poste, traversée du chaume
function cornRoute() {
  const x0 = rnd(-55, 55), z0 = rnd(-70, -48);
  const side = Math.random() < 0.5 ? -1 : 1;
  const xc = side * rnd(6, 18);
  const w = { x: xc + rnd(-8, 8), z: rnd(-42, -32) };
  if (Math.random() < 0.72) {
    const xe = xc + side * rnd(5, 25);
    return { x0, z0, route: [w, { x: xc, z: -26 }, { x: xc + rnd(-5, 5), z: rnd(-5, 5) }, { x: xe, z: 135 }] };
  }
  // ou le long de la lisière, à découvert
  return { x0, z0, route: [w, { x: xc, z: -27 }, { x: xc + side * rnd(15, 25), z: rnd(-16, -9) }, { x: side * 135, z: rnd(-25, 10) }] };
}

function spawnWave() {
  if (boars.filter((b) => b.alive).length > 30) return;
  const r = Math.random();
  let kinds;
  if (r < 0.1) {
    // grosse compagnie de sangliers, sans laie
    kinds = [];
    const n = 4 + ((Math.random() * 4) | 0);
    for (let i = 0; i < n; i++) kinds.push('boar');
  } else if (r < 0.3) kinds = Math.random() < 0.3 ? ['male', 'male'] : ['male'];
  else if (r < 0.38) {
    // laie meneuse et ses marcassins (à ne pas tirer)
    kinds = ['sow'];
    const n = 2 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) kinds.push('cub');
  } else {
    kinds = [];
    const n = 2 + ((Math.random() * 4) | 0);
    for (let i = 0; i < n; i++) kinds.push('boar');
    if (Math.random() < 0.25) kinds.push('male');
  }
  const { x0, z0, route } = loadedMap === 'mais' ? cornRoute() : forestRoute();
  const R = Math.hypot(x0, z0), dirx = x0 / R, dirz = z0 / R;
  const speed = rnd(4.1, 5.5);
  kinds.forEach((kind, i) => {
    const b = new Boar(kind);
    const ox = i === 0 ? 0 : rnd(-2.6, 2.6), back = i * rnd(1.6, 2.6);
    b.place(x0 + ox + dirx * back, z0 + dirz * back);
    b.baseSpeed = speed * (kind === 'cub' ? 1 : rnd(0.96, 1.04));
    b.speed = b.baseSpeed;
    b.setRoute(route.map((p) => ({ x: p.x + ox, z: p.z + rnd(-1, 1) })));
    scene.add(b.group);
    boars.push(b);
  });
}

// ---------- Ambiance sonore ----------
function updateAmbient(dt) {
  ambient.bark -= dt; ambient.beaters -= dt; ambient.grunt -= dt;
  if (ambient.bark <= 0) {
    ambient.bark = rnd(4, 10);
    sfx.playBark({ x: rnd(-110, 110), y: 1, z: rnd(-175, -110) });
  }
  if (ambient.beaters <= 0) {
    ambient.beaters = rnd(8, 16);
    sfx.playBeaters({ x: rnd(-120, 120), y: 1.7, z: rnd(-190, -140) });
  }
  if (ambient.grunt <= 0) {
    ambient.grunt = rnd(1.5, 4);
    const near = boars.filter((b) => b.alive && b.group.position.length() < 90);
    if (near.length) {
      const b = near[(Math.random() * near.length) | 0];
      sfx.playGrunt(b.group.position, b.kind === 'male');
    }
  }
}

// ---------- Partie ----------
function showScreen(id) {
  for (const s of ['menu', 'maps', 'custom', 'armory', 'end']) $(s).hidden = s !== id;
}

function startHunt() {
  sfx.initAudio();
  for (const b of boars) scene.remove(b.group);
  for (const pr of projectiles) scene.remove(pr.mesh);
  for (const s of stuck) scene.remove(s.mesh);
  boars = []; projectiles = []; stuck = [];
  resetStats();
  equip(settings.weapon);
  ammo = W.mag; regenT = 0; reloadT = 0; cycleT = 0; burstLeft = 0; triggerHeld = false;
  timeLeft = HUNT_DURATION; waveTimer = 0.4;
  ambient = { bark: 2, beaters: 4, grunt: 2 };
  yaw = yawT = 0; pitch = pitchT = -0.1; recoil = 0; shake = 0;
  setAiming(false);
  showScreen(null);
  $('hud').hidden = false;
  $('aimBtn').hidden = false;
  $('weaponName').textContent = W.name;
  lastHud = '';
  mode = 'play';
  sfx.playHorn('start');
}

function endHunt() {
  mode = 'end';
  setAiming(false);
  $('hud').hidden = true;
  $('aimBtn').hidden = true;
  sfx.playHorn('end');
  const map = loadedMap;
  const rec = getRecord(map);
  const counts = !stats.fun;
  const isRec = counts && stats.score > rec;
  if (isRec) setRecord(map, stats.score);
  const acc = stats.shots ? Math.round((stats.hits / stats.shots) * 100) : 0;
  const rows = [];
  const row = (a, b, cls) => rows.push(`<tr class="${cls || ''}"><td>${a}</td><td>${b}</td></tr>`);
  for (const k of ['male', 'boar', 'sow', 'cub']) {
    const n = stats.kills[k];
    if (n) row(`${KINDS[k].label} × ${n}`, (KINDS[k].points > 0 ? '+' : '') + n * KINDS[k].points, KINDS[k].points < 0 ? 'bad' : '');
  }
  if (stats.showers) row(`Douches × ${stats.showers}`, '+' + stats.showers, 'good');
  if (!rows.length) row('Aucun animal au tableau', '0');
  for (const name in stats.bonus) row(`${name} × ${stats.bonus[name]}`, '');
  if (stats.bonusPts) row('Total des bonus', '+' + stats.bonusPts, 'good');
  if (stats.danger) row(`Tir dangereux × ${stats.danger}`, '−' + stats.danger * 100, 'bad');
  row('Précision', `${acc} % (${stats.hits}/${stats.shots})`);
  $('endBody').innerHTML = rows.join('');
  $('endScore').textContent = stats.score;
  $('endMap').textContent = MAPS[map].name + ' · ' + W.name;
  $('endRecord').textContent = !counts ? 'Arme fun : record non enregistré' : isRec ? 'Nouveau record !' : 'Record : ' + rec;
  showScreen('end');
}

// ---------- Menus ----------
function refreshMenu() {
  $('menuWeapon').textContent = WEAPONS[settings.weapon].name;
  $('menuMap').textContent = MAPS[settings.map].name;
}

function buildMapList() {
  $('mapList').innerHTML = Object.entries(MAPS).map(([id, m]) => {
    const r = getRecord(id);
    return `<button class="pick${id === settings.map ? ' on' : ''}" data-map="${id}"><b>${m.name}</b><span>${m.desc}</span><em>${r ? 'Record : ' + r : 'Pas encore de record'}</em></button>`;
  }).join('');
}

function buildArmory() {
  $('weaponList').innerHTML = WEAPON_ORDER.map((id) => {
    const w = WEAPONS[id];
    return `<button class="pick${id === settings.weapon ? ' on' : ''}" data-weapon="${id}"><b>${w.name}${w.fun ? ' <i>fun</i>' : ''}</b><span>${w.desc}</span></button>`;
  }).join('');
}

function seg(id, value) {
  for (const b of $(id).querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === String(value));
}
function buildCustom() {
  $('retList').innerHTML = Object.entries(RETICLES).map(([id, name]) =>
    `<button class="ret${id === settings.reticle ? ' on' : ''}" data-v="${id}" aria-label="${name}">${reticleSVG(id, 'currentColor', '#ff3b2f')}<span>${name}</span></button>`
  ).join('');
  seg('optSeg', settings.optics);
  seg('sideSeg', settings.fireSide);
  seg('soundSeg', settings.sound ? 'on' : 'off');
  seg('hapSeg', settings.haptics ? 'on' : 'off');
  seg('dotSeg', settings.dot);
  $('sens').value = settings.sens;
  $('sensVal').textContent = '×' + Number(settings.sens).toFixed(1).replace('.', ',');
}

// Plein écran (Android, iPad, ordinateur). Sur iPhone, Safari ne le permet pas : il faut ajouter le jeu à l'écran d'accueil.
const canFullscreen = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
function enterFullscreen() {
  const el = document.documentElement;
  if (document.fullscreenElement || document.webkitFullscreenElement) return Promise.resolve();
  const req = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen ? el.webkitRequestFullscreen() : null;
  return Promise.resolve(req).then(() => {
    try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* non pris en charge */ }
  });
}
function goMap(id) {
  if (canFullscreen) enterFullscreen().catch(() => {});
  settings.map = id;
  saveSettings();
  if (loadedMap === id) { startHunt(); return; }
  showScreen(null);
  $('loading').hidden = false;
  $('loadingText').textContent = 'Chargement : ' + MAPS[id].name + '…';
  requestAnimationFrame(() => requestAnimationFrame(() => {
    loadMap(id);
    $('loading').hidden = true;
    startHunt();
  }));
}

$('fullBtn').addEventListener('click', () => {
  if (!canFullscreen) { $('fullHint').hidden = false; return; }
  enterFullscreen().catch(() => { $('fullHint').hidden = false; });
});
$('start').addEventListener('click', () => { sfx.initAudio(); buildMapList(); showScreen('maps'); });
$('openCustom').addEventListener('click', () => { buildCustom(); showScreen('custom'); });
$('openArmory').addEventListener('click', () => { buildArmory(); showScreen('armory'); });
for (const id of ['mapsBack', 'customBack', 'armoryBack']) $(id).addEventListener('click', () => { refreshMenu(); showScreen('menu'); });
$('mapList').addEventListener('click', (e) => { const b = e.target.closest('[data-map]'); if (b) goMap(b.dataset.map); });
$('weaponList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-weapon]');
  if (!b) return;
  settings.weapon = b.dataset.weapon;
  saveSettings();
  equip(settings.weapon);
  buildArmory();
});
$('retList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-v]');
  if (!b) return;
  settings.reticle = b.dataset.v;
  saveSettings(); applyReticle(); buildCustom();
});
const segHandler = (id, apply) => $(id).addEventListener('click', (e) => {
  const b = e.target.closest('[data-v]');
  if (!b) return;
  apply(b.dataset.v);
  saveSettings(); applySettingsUI(); buildCustom();
});
segHandler('optSeg', (v) => { settings.optics = v; });
segHandler('sideSeg', (v) => { settings.fireSide = v; });
segHandler('soundSeg', (v) => { settings.sound = v === 'on'; if (settings.sound) sfx.initAudio(); });
segHandler('dotSeg', (v) => { settings.dot = parseInt(v, 10); });
segHandler('hapSeg', (v) => { settings.haptics = v === 'on'; if (settings.haptics) vibrate(30); });
$('sens').addEventListener('input', (e) => {
  settings.sens = parseFloat(e.target.value);
  $('sensVal').textContent = '×' + settings.sens.toFixed(1).replace('.', ',');
  saveSettings();
});
$('again').addEventListener('click', startHunt);
$('toMenu').addEventListener('click', () => { refreshMenu(); showScreen('menu'); mode = 'menu'; });
$('quit').addEventListener('click', () => { if (mode === 'play') { timeLeft = 0; } });

// ---------- Boucle ----------
let last = performance.now(), slow = 0, fast = 0, elapsed = 0;

let frames = 0;
function frame(now) {
  requestAnimationFrame(frame);
  frames++;
  if (!scene) return;
  const raw = (now - last) / 1000;
  last = now;
  tick(Math.min(raw, 0.05), raw);
  renderer.render(scene, camera);
}

function tick(dt, raw) {
  elapsed += dt;

  // qualité adaptative : on baisse la résolution, puis les ombres, si l'appareil peine
  if (raw > 0.026 && raw < 0.5) { slow += raw; fast = 0; } else { fast += raw; if (fast > 3) slow = 0; }
  if (slow > 2.5) {
    slow = 0;
    if (pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); resize(); }
    else if (renderer.shadowMap.enabled) { world.sun.castShadow = false; renderer.shadowMap.enabled = false; setFurDistance(20); }
    else setFurDistance(0);
  }

  if (mode === 'play') {
    timeLeft -= dt;
    if (cycleT > 0) cycleT = Math.max(0, cycleT - dt);
    if (emptyT > 0) emptyT -= dt;
    if (W.regen && ammo < W.mag) {
      regenT += dt;
      if (regenT >= W.regen) { regenT = 0; ammo++; }
    } else regenT = 0;
    if (W.reloadAll && ammo === 0) {
      reloadT += dt;
      if (reloadT >= W.reloadAll) { reloadT = 0; ammo = W.mag; }
    }
    if ((triggerHeld && W.auto) || burstLeft > 0) tryFire();
    if (weapon.parts.warhead) weapon.parts.warhead.visible = cycleT <= 0 && ammo > 0;
    if (weapon.parts.arrow) weapon.parts.arrow.visible = cycleT <= 0 && ammo > 0;
    waveTimer -= dt;
    if (waveTimer <= 0 && timeLeft > 6) { spawnWave(); waveTimer = rnd(1.8, 3.8); if (Math.random() < 0.4) setTimeout(() => { if (mode === 'play') spawnWave(); }, rnd(800, 2500)); }
    updateAmbient(dt);
    if (timeLeft <= 0) endHunt();
  } else if (mode === 'menu') {
    yaw = yawT = Math.sin(elapsed * 0.05) * 0.5;
    pitch = pitchT = -0.06;
  }

  if (mode !== 'menu') {
    for (let i = boars.length - 1; i >= 0; i--) {
      const b = boars[i];
      if (!b.update(dt, world)) { scene.remove(b.group); boars.splice(i, 1); continue; }
      if (b.alive && b.speed > 5 && b.group.position.lengthSq() < 4900) {
        b.dustT -= dt;
        if (b.dustT <= 0) {
          b.dustT = 0.14;
          const gp = b.group.position;
          _p.set(gp.x - Math.sin(b.heading) * 0.5 * b.group.scale.x, gp.y + 0.15, gp.z - Math.cos(b.heading) * 0.5 * b.group.scale.x);
          puff(_p, loadedMap === 'mais' ? 0xa8946c : 0x5e4c36, 0.7 * b.group.scale.x, 0.9, 0.25, 0.3);
        }
      }
    }
    updateProjectiles(dt);
  }
  world.update(elapsed, boars);

  // caméra : rattrapage rapide et doux de la visée (plus doux encore à la lunette)
  const follow = Math.min(1, dt * (aiming ? 22 : 32));
  yaw += (yawT - yaw) * follow;
  pitch += (pitchT - pitch) * follow;
  recoil -= recoil * Math.min(1, 9 * dt);
  shake -= shake * Math.min(1, 3.5 * dt);
  muzzleLight.intensity *= Math.max(0, 1 - 30 * dt);
  const scope = aiming && usesScope();
  const targetFov = scope ? baseFov() / zoom : aiming ? baseFov() / 1.3 : baseFov();
  if (Math.abs(camera.fov - targetFov) > 0.01) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, 18 * dt);
    camera.updateProjectionMatrix();
  }
  const sway = aiming ? 0.45 : 0.3;
  camera.rotation.set(
    pitch + recoil + Math.sin(elapsed * 1.1) * 0.0014 * sway + (Math.random() - 0.5) * shake,
    yaw + Math.cos(elapsed * 0.8) * 0.0017 * sway + (Math.random() - 0.5) * shake,
    (Math.random() - 0.5) * shake * 0.5
  );
  camera.updateMatrixWorld(true);
  sfx.updateListener(camera);

  // arme : recul et manœuvre (culasse pour la carabine)
  const R = weapon.rest;
  let work = 0;
  if (weaponId === 'rifle' && cycleT > 0) {
    const cyc = 1 - cycleT / W.cycle;
    work = cyc > 0.3 && cyc < 0.95 ? Math.sin(((cyc - 0.3) / 0.65) * Math.PI) : 0;
  }
  let draw = 0;
  if (weaponId === 'bow') {
    // la corde se détend au tir puis l'archer rebande l'arc
    const pull = ammo > 0 ? (cycleT > 0 ? Math.max(0, 1 - cycleT / W.cycle * 1.4) : 1) : 0;
    setBowDraw(weapon.parts, aiming ? pull : pull * 0.35);
  }
  weapon.group.position.set(R.x + work * 0.012, R.y - work * 0.02 + Math.sin(elapsed * 1.3) * 0.0015 - draw, R.z + recoil * 1.6);
  weapon.group.rotation.x = recoil * 1.2 - work * 0.06;
  weapon.group.rotation.y = work * 0.05;
  weapon.group.rotation.z = (weaponId === 'bow' ? -0.3 : 0) - work * 0.28;

  // effets
  for (const p of puffs) {
    if (p.life <= 0) continue;
    p.life -= dt;
    const t = 1 - p.life / p.max;
    p.s.scale.setScalar(p.size * (0.4 + t * 1.6));
    p.s.material.opacity = p.op * (1 - t);
    p.s.position.y += dt * p.rise;
    if (p.life <= 0) p.s.visible = false;
  }
  for (const dp of drops) {
    if (dp.life <= 0) continue;
    dp.life -= dt;
    dp.v.y -= 9.8 * dt;
    dp.s.position.addScaledVector(dp.v, dt);
    if (dp.life <= 0 || dp.s.position.y < heightAt(dp.s.position.x, dp.s.position.z)) { dp.life = 0; dp.s.visible = false; }
  }
  if (boomT > 0) {
    boomT -= dt;
    const t = 1 - Math.max(0, boomT) / 0.45;
    fireball.scale.setScalar(2 + t * 9);
    fireball.material.opacity = 1 - t;
    if (boomT <= 0) fireball.visible = false;
  }
  boomLight.intensity *= Math.max(0, 1 - 6 * dt);

  if (mode === 'play') {
    const tl = Math.max(0, Math.ceil(timeLeft));
    const reloading = W.reloadAll && ammo === 0;
    const hud = tl + '|' + stats.score + '|' + ammo + '|' + (cycleT > 0) + '|' + reloading;
    if (hud !== lastHud) {
      lastHud = hud;
      $('time').textContent = Math.floor(tl / 60) + ':' + String(tl % 60).padStart(2, '0');
      $('score').textContent = stats.score;
      $('ammo').textContent = reloading ? 'Rechargement…' : W.mag <= 12 ? '▮'.repeat(Math.min(ammo, W.mag)) + '▯'.repeat(Math.max(0, W.mag - ammo)) : ammo + ' / ' + W.mag;
      $('ammo').classList.toggle('busy', cycleT > 0 && !W.auto);
      $('fireBtn').classList.toggle('busy', (cycleT > 0 && !W.auto) || ammo === 0);
    }
  }
}

// ---------- Démarrage ----------
applySettingsUI();
refreshMenu();
loadMap(settings.map);
$('loading').hidden = true;
showScreen('menu');
requestAnimationFrame(frame);

// Accès pour les essais
window.__hb = {
  camera, renderer, startHunt, spawnWave, tryFire, setAiming, loadMap, endHunt,
  equip(id) { equip(id); ammo = W.mag; cycleT = 0; },
  get scene() { return scene; }, get boars() { return boars; }, get stats() { return stats; }, get world() { return world; },
  set aim(v) { yaw = yawT = v[0]; pitch = pitchT = v[1]; }, set fire(v) { burstLeft = v; },
  get settings() { return settings; },
  step(n, dt) { for (let i = 0; i < n; i++) tick(dt || 1 / 30, 0.01); },
  get dbg() { return { ammo, cycleT, burstLeft, mode, w: W.name, aiming, frames }; },
};
const qs = new URLSearchParams(location.search);
if (qs.get('map') && MAPS[qs.get('map')]) { settings.map = qs.get('map'); loadMap(settings.map); }
if (qs.get('weapon') && WEAPONS[qs.get('weapon')]) settings.weapon = qs.get('weapon');
if (qs.has('auto')) startHunt();
