// Carte « Champ de maïs » : maïs instancié, ondulation au vent, tiges qui s'écartent au passage des sangliers.
import * as THREE from '../vendor/three.module.min.js';

// Un bloc de maïs devant le poste ; derrière, un grand champ moissonné ouvert jusqu'au bois (tirs lointains).
export const FIELD = { xMax: 150, frontNear: -25, frontFar: -165, openFar: 135, near: 66, band: 14 };

export function inCorn(x, z) {
  return Math.abs(x) < FIELD.xMax && z < FIELD.frontNear && z > FIELD.frontFar;
}

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Sol de chaume : terre claire et pailles coupées
export function stubbleGroundTexture(rand) {
  return canvasTex(1024, 1024, (g, s) => {
    g.fillStyle = '#6b5a42';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 220; i++) {
      const x = rand() * s, y = rand() * s, r = 30 + rand() * 80;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, rand() < 0.5 ? 'rgba(60,46,30,0.35)' : 'rgba(140,120,88,0.3)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // lignes de semis
    for (let y = 0; y < s; y += 32) {
      g.fillStyle = 'rgba(50,38,24,0.25)';
      g.fillRect(0, y + rand() * 4, s, 6);
    }
    const cols = ['#c9b27a', '#b39a62', '#d8c48e', '#a08850', '#8c7444', '#e0d09c'];
    for (let i = 0; i < 9000; i++) {
      const x = rand() * s, y = rand() * s, a = rand() * Math.PI, l = 4 + rand() * 14;
      g.strokeStyle = cols[(rand() * cols.length) | 0];
      g.globalAlpha = 0.6 + rand() * 0.4;
      g.lineWidth = 1 + rand() * 1.5;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    g.globalAlpha = 1;
  }, true);
}

// Chaume : petits chicots de tiges coupées
export function stubbleTexture(rand) {
  return canvasTex(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const cols = ['#c9b27a', '#b39a62', '#a08850', '#d8c48e'];
    for (let i = 0; i < 22; i++) {
      const x = 10 + rand() * (w - 20), hh = 30 + rand() * 80, ww = 4 + rand() * 5;
      g.fillStyle = cols[(rand() * cols.length) | 0];
      g.fillRect(x, h - hh, ww, hh);
      g.fillStyle = 'rgba(60,45,25,0.5)';
      g.fillRect(x, h - hh, ww, 3);
      // feuille sèche retombée
      if (rand() < 0.6) {
        g.strokeStyle = '#bba870';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(x + ww / 2, h - hh * 0.6);
        g.quadraticCurveTo(x + ww / 2 + (rand() - 0.5) * 60, h - hh * 0.9, x + (rand() - 0.5) * 80, h - 4);
        g.stroke();
      }
    }
  }, false);
}

// Touffe de 3 pieds de maïs en fin d'été
function cornTexture(rand) {
  return canvasTex(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.lineCap = 'round';
    const leafCols = ['#7e8a36', '#95993f', '#a9a04c', '#bfae62', '#c9b676', '#6c7a2e', '#8f8f3e'];
    const stalks = [w * 0.3, w * 0.52, w * 0.74];
    // on dessine les tiges de l'arrière vers l'avant
    for (const sx of stalks) {
      const top = 20 + rand() * 50;
      const lean = (rand() - 0.5) * 18;
      // tige
      g.strokeStyle = '#8b8a3e';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(sx, h);
      g.quadraticCurveTo(sx + lean * 0.4, h * 0.5, sx + lean, top);
      g.stroke();
      g.strokeStyle = 'rgba(40,40,10,0.35)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(sx + 2, h);
      g.quadraticCurveTo(sx + 2 + lean * 0.4, h * 0.5, sx + 2 + lean, top);
      g.stroke();
      // feuilles alternées
      const n = 9 + ((rand() * 3) | 0);
      for (let i = 0; i < n; i++) {
        const t = 0.12 + (i / n) * 0.8;
        const y = h - (h - top) * t;
        const x = sx + lean * t;
        const side = i % 2 ? 1 : -1;
        const len = (110 + rand() * 60) * (1 - t * 0.45);
        const rise = 40 + rand() * 50;
        const droop = 30 + rand() * 90;
        const lw = 9 + rand() * 6;
        g.fillStyle = leafCols[(rand() * leafCols.length) | 0];
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + side * len * 0.45, y - rise - lw, x + side * len, y - rise + droop);
        g.quadraticCurveTo(x + side * len * 0.45, y - rise + lw, x, y + lw * 0.8);
        g.fill();
        g.strokeStyle = 'rgba(230,225,170,0.35)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x, y + 2);
        g.quadraticCurveTo(x + side * len * 0.45, y - rise, x + side * len * 0.98, y - rise + droop);
        g.stroke();
      }
      // épi
      const ey = h - (h - top) * (0.45 + rand() * 0.1), ex = sx + lean * 0.5;
      g.fillStyle = '#b8ab64';
      g.beginPath();
      g.ellipse(ex + 7, ey, 7, 26, 0.25, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#7a5a2e';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(ex + 12, ey - 24);
      g.lineTo(ex + 18, ey - 36);
      g.stroke();
      // panicule
      g.strokeStyle = '#c4a85e';
      g.lineWidth = 2;
      for (let k = 0; k < 7; k++) {
        const a = -Math.PI / 2 + (k - 3) * 0.32;
        g.beginPath();
        g.moveTo(sx + lean, top);
        g.quadraticCurveTo(sx + lean + Math.cos(a) * 14, top + Math.sin(a) * 18, sx + lean + Math.cos(a) * 26, top + Math.sin(a) * 18 + 16);
        g.stroke();
      }
    }
  }, false);
}

// Le maïs vu d'en haut, pour le champ lointain
function cornTopTexture(rand) {
  return canvasTex(512, 512, (g, s) => {
    g.fillStyle = '#6f7430';
    g.fillRect(0, 0, s, s);
    const cols = ['#858a3a', '#9c9a48', '#b3a85c', '#5b6326', '#c1b070', '#787f34'];
    for (let i = 0; i < 4000; i++) {
      const x = rand() * s, y = rand() * s, a = rand() * Math.PI, l = 10 + rand() * 26;
      g.strokeStyle = cols[(rand() * cols.length) | 0];
      g.lineWidth = 3 + rand() * 4;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    for (let i = 0; i < 900; i++) {
      g.fillStyle = 'rgba(205,180,110,0.8)';
      g.fillRect(rand() * s, rand() * s, 3, 3);
    }
  }, true);
}

const MAX_RUSTLE = 12;

export function buildCorn(scene, rand, aniso, heightAt) {
  const uniforms = {
    uTime: { value: 0 },
    uBoars: { value: Array.from({ length: MAX_RUSTLE }, () => new THREE.Vector4(0, 0, 0, 0)) },
  };

  // Touffe : deux paires de cartes croisées (faces avant et arrière, normale vers le haut)
  const W = 1.15, H = 2.6;
  const pos = [], nor = [], uv = [], idx = [];
  for (let c = 0; c < 2; c++) {
    const an = c * Math.PI * 0.5 + 0.4, dx = Math.cos(an) * W * 0.5, dz = Math.sin(an) * W * 0.5;
    const b = pos.length / 3;
    pos.push(-dx, -0.05, -dz, dx, -0.05, dz, dx, H, dz, -dx, H, -dz);
    for (let k = 0; k < 4; k++) nor.push(0.35 * Math.sin(an), 0.8, -0.35 * Math.cos(an));
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);

  const tex = cornTexture(rand);
  tex.anisotropy = aniso;
  const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, roughness: 0.9, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.uniforms.uBoars = uniforms.uBoars;
    sh.vertexShader = `uniform float uTime;\nuniform vec4 uBoars[${MAX_RUSTLE}];\n` + sh.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 wp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
        vec2 base = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
      #else
        vec2 base = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
      #endif
      wp = modelMatrix * wp;
      float hk = clamp(position.y / 2.6, 0.0, 1.0);
      float hk2 = hk * hk;
      float gust = sin(uTime * 0.37 + base.x * 0.013) * 0.5 + 0.7;
      float w = sin(uTime * 1.5 + base.x * 0.17 + base.y * 0.11) + 0.45 * sin(uTime * 2.6 + base.x * 0.31 - base.y * 0.2);
      wp.x += w * 0.1 * hk2 * gust;
      wp.z += w * 0.05 * hk2 * gust;
      for (int i = 0; i < ${MAX_RUSTLE}; i++) {
        vec4 b = uBoars[i];
        if (b.w <= 0.0) continue;
        vec2 dv = base - b.xy;
        float d = length(dv);
        float push = (1.0 - smoothstep(b.z * 0.3, b.z + 1.6, d)) * b.w;
        if (push > 0.0) {
          vec2 dir = dv / (d + 0.001);
          wp.xz += dir * push * 0.95 * hk;
          wp.y -= push * 0.45 * hk2;
          wp.x += sin(uTime * 23.0 + base.y * 3.1) * 0.08 * push * hk;
          wp.z += cos(uTime * 19.0 + base.x * 2.7) * 0.06 * push * hk;
        }
      }
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;`
    );
  };

  // Placement en rangs, uniquement près du poste (au-delà : masse du champ)
  const spots = [];
  for (let z = FIELD.frontFar; z < FIELD.frontNear; z += 0.82) {
    for (let x = -FIELD.xMax; x < FIELD.xMax; x += 0.72) {
      const jx = x + (rand() - 0.5) * 0.3, jz = z + (rand() - 0.5) * 0.12;
      if (!inCorn(jx, jz)) continue;
      // vrais pieds près du poste et sur toute la lisière, au-delà : masse du champ
      if (Math.hypot(jx, jz) > FIELD.near && jz < FIELD.frontNear - FIELD.band) continue;
      if (rand() < 0.04) continue; // quelques manques
      spots.push(jx, jz);
    }
  }
  const count = spots.length / 2;
  const corn = new THREE.InstancedMesh(geo, mat, count);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const x = spots[i * 2], z = spots[i * 2 + 1];
    q.setFromAxisAngle(up, rand() * Math.PI * 2);
    const k = 0.88 + rand() * 0.24;
    sc.set(k, k * (0.92 + rand() * 0.16), k);
    p.set(x, heightAt(x, z), z);
    m4.compose(p, q, sc);
    corn.setMatrixAt(i, m4);
  }
  corn.receiveShadow = true;
  corn.frustumCulled = false;
  scene.add(corn);

  // Champ lointain : dessus du maïs et parois le long de la bande de chaume
  const topTex = cornTopTexture(rand);
  topTex.repeat.set(60, 60);
  topTex.anisotropy = aniso;
  const topMat = new THREE.MeshStandardMaterial({ map: topTex, roughness: 1, metalness: 0 });
  topMat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec2 vWxz;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWxz = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = 'varying vec2 vWxz;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `if (length(vWxz) < ${(FIELD.near - 3).toFixed(1)} || vWxz.y > ${(FIELD.frontNear - FIELD.band + 2).toFixed(1)}) discard;\n#include <clipping_planes_fragment>`);
  };
  for (const [z0, z1] of [[FIELD.frontFar, FIELD.frontNear]]) {
    const top = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.xMax * 2, z1 - z0), topMat);
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, 2.3, (z0 + z1) / 2);
    scene.add(top);
  }
  // Fond opaque derrière la lisière : on ne voit jamais à travers le champ
  const backMat = new THREE.MeshStandardMaterial({ color: 0x343a1c, roughness: 1, metalness: 0 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.xMax * 2, 2.4), backMat);
  back.position.set(0, 1.15, FIELD.frontNear - FIELD.band + 0.5);
  scene.add(back);
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.frontNear - FIELD.frontFar, 2.4), backMat);
    side.rotation.y = Math.PI / 2;
    side.position.set(sx * (FIELD.xMax - 0.6), 1.15, (FIELD.frontNear + FIELD.frontFar) / 2);
    scene.add(side);
  }

  // Les sangliers qui courent dans le maïs font bouger les tiges
  const update = (time, boars) => {
    uniforms.uTime.value = time;
    const list = uniforms.uBoars.value;
    let n = 0;
    for (const b of boars) {
      if (n >= MAX_RUSTLE) break;
      const pz = b.group.position;
      if (!inCorn(pz.x, pz.z) || Math.hypot(pz.x, pz.z) > FIELD.near + 2) continue;
      const strength = b.alive ? 1 : Math.max(0, 1 - b.deadT * 0.5);
      if (strength <= 0) continue;
      list[n++].set(pz.x, pz.z, 0.9 * b.group.scale.x, strength);
    }
    for (; n < MAX_RUSTLE; n++) list[n].w = 0;
  };

  return { update, count };
}
