// Sons fabriqués en code (aucun fichier audio à charger), avec spatialisation 3D.
let ctx = null, master = null, sfxBus = null, noiseBuf = null, reverb = null, enabled = true;

export function setSoundEnabled(v) {
  enabled = v;
  if (master) master.gain.value = v ? 0.9 : 0;
}

function makeImpulse(seconds, decay) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return b;
}

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = enabled ? 0.9 : 0;
  master.connect(ctx.destination);
  sfxBus = ctx.createGain();
  sfxBus.connect(master);
  // réverbération de la forêt
  reverb = ctx.createConvolver();
  reverb.buffer = makeImpulse(2.6, 3);
  const wet = ctx.createGain();
  wet.gain.value = 0.35;
  reverb.connect(wet).connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // vent dans les arbres
  const wind = ctx.createBufferSource();
  wind.buffer = noiseBuf;
  wind.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 420;
  bp.Q.value = 0.4;
  const wg = ctx.createGain();
  wg.gain.value = 0.035;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.11;
  const lg = ctx.createGain();
  lg.gain.value = 0.02;
  lfo.connect(lg).connect(wg.gain);
  wind.connect(bp).connect(wg).connect(master);
  wind.start();
  lfo.start();
}

// Point de sortie : direct, ou placé dans l'espace (pos = {x, y, z})
function out(pos, wetAmount) {
  let node;
  if (pos) {
    const p = ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 8;
    p.rolloffFactor = 1.1;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
    else p.setPosition(pos.x, pos.y, pos.z);
    p.connect(sfxBus);
    node = p;
  } else node = sfxBus;
  if (wetAmount) {
    const w = ctx.createGain();
    w.gain.value = wetAmount;
    w.connect(reverb);
    const split = ctx.createGain();
    split.connect(node);
    split.connect(w);
    return split;
  }
  return node;
}

export function updateListener(camera) {
  if (!ctx) return;
  const L = ctx.listener;
  const e = camera.matrixWorld.elements;
  const fx = -e[8], fy = -e[9], fz = -e[10], ux = e[4], uy = e[5], uz = e[6];
  const px = e[12], py = e[13], pz = e[14];
  if (L.forwardX) {
    const t = ctx.currentTime;
    L.positionX.setValueAtTime(px, t); L.positionY.setValueAtTime(py, t); L.positionZ.setValueAtTime(pz, t);
    L.forwardX.setValueAtTime(fx, t); L.forwardY.setValueAtTime(fy, t); L.forwardZ.setValueAtTime(fz, t);
    L.upX.setValueAtTime(ux, t); L.upY.setValueAtTime(uy, t); L.upZ.setValueAtTime(uz, t);
  } else {
    L.setPosition(px, py, pz);
    L.setOrientation(fx, fy, fz, ux, uy, uz);
  }
}

function burst(t, dur, freq, type, gain, q, dest) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q || 0.7;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(dest || out(null));
  src.start(t, Math.random());
  src.stop(t + dur + 0.05);
  return f;
}

function tone(t, dur, f0, f1, type, gain, dest, attack) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + (attack || 0.005));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dest || out(null));
  o.start(t);
  o.stop(t + dur + 0.02);
  return o;
}

export function playShot(kind) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const dest = out(null, kind === 'water' || kind === 'bow' ? 0 : 0.9);
  if (kind === 'rifle') {
    const f = burst(t, 0.35, 5200, 'lowpass', 1.0, 0.7, dest);
    f.frequency.exponentialRampToValueAtTime(500, t + 0.3);
    tone(t, 0.3, 130, 38, 'sine', 0.9, dest);
    burst(t + 0.16, 1.5, 900, 'lowpass', 0.18);
    burst(t + 0.42, 1.9, 480, 'lowpass', 0.1);
    burst(t + 0.45, 0.05, 2600, 'bandpass', 0.25, 3);
    burst(t + 0.62, 0.04, 3400, 'bandpass', 0.2, 3);
    burst(t + 0.95, 0.06, 2200, 'bandpass', 0.28, 3);
  } else if (kind === 'smg') {
    const f = burst(t, 0.12, 4200, 'lowpass', 0.55, 0.7, dest);
    f.frequency.exponentialRampToValueAtTime(700, t + 0.1);
    tone(t, 0.08, 160, 60, 'sine', 0.4, dest);
  } else if (kind === 'rocket') {
    const f = burst(t, 0.9, 900, 'bandpass', 0.7, 0.6, dest);
    f.frequency.exponentialRampToValueAtTime(3000, t + 0.6);
    tone(t, 0.25, 90, 40, 'sine', 0.6, dest);
  } else if (kind === 'bow') {
    tone(t, 0.18, 220, 180, 'triangle', 0.25, dest);
    burst(t, 0.08, 1800, 'bandpass', 0.2, 2, dest);
    burst(t + 0.02, 0.35, 700, 'highpass', 0.06, 0.5, dest);
  } else if (kind === 'water') {
    burst(t, 0.07, 2400 + Math.random() * 600, 'bandpass', 0.12, 1.5, dest);
  }
}

export function playExplosion(pos) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const dest = out(pos, 1.2);
  const f = burst(t, 2.2, 1800, 'lowpass', 1.6, 0.7, dest);
  f.frequency.exponentialRampToValueAtTime(120, t + 1.8);
  tone(t, 1.0, 70, 25, 'sine', 1.4, dest);
  for (let i = 0; i < 6; i++) burst(t + 0.2 + Math.random() * 0.8, 0.06, 2500, 'bandpass', 0.15, 3, dest);
}

export function playImpact(pos, soft) {
  if (!ctx) return;
  burst(ctx.currentTime + 0.05, soft ? 0.08 : 0.18, soft ? 900 : 260, 'lowpass', soft ? 0.25 : 0.5, 0.7, out(pos));
}

export function playHit() {
  if (!ctx) return;
  burst(ctx.currentTime + 0.05, 0.18, 260, 'lowpass', 0.5);
}

export function playEmpty() {
  if (!ctx) return;
  burst(ctx.currentTime, 0.04, 3000, 'bandpass', 0.2, 4);
}

export function playPenalty() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(t, 0.16, 200, 200, 'square', 0.12);
  tone(t + 0.18, 0.16, 150, 150, 'square', 0.12);
}

export function playSplash(pos) {
  if (!ctx) return;
  const t = ctx.currentTime;
  burst(t, 0.3, 1400, 'bandpass', 0.35, 0.8, out(pos));
  // cri de surprise
  tone(t + 0.05, 0.22, 520, 900, 'sawtooth', 0.12, out(pos));
}

// Grognement de sanglier
export function playGrunt(pos, big) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const dest = out(pos, 0.4);
  const n = 1 + ((Math.random() * 3) | 0);
  for (let i = 0; i < n; i++) {
    const t0 = t + i * (0.22 + Math.random() * 0.1);
    const f = (big ? 70 : 95) * (0.85 + Math.random() * 0.3);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * 1.2, t0);
    o.frequency.exponentialRampToValueAtTime(f * 0.8, t0 + 0.2);
    const am = ctx.createOscillator();
    am.frequency.value = 28 + Math.random() * 12;
    const amg = ctx.createGain();
    amg.gain.value = 0.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
    am.connect(amg).connect(g.gain);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    o.connect(lp).connect(g).connect(dest);
    o.start(t0); am.start(t0);
    o.stop(t0 + 0.25); am.stop(t0 + 0.25);
  }
}

// Aboiements de chien de traque
export function playBark(pos) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const dest = out(pos, 0.6);
  const n = 2 + ((Math.random() * 3) | 0);
  const base = 380 + Math.random() * 220;
  for (let i = 0; i < n; i++) {
    const t0 = t + i * (0.28 + Math.random() * 0.12);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(base * 1.4, t0);
    o.frequency.exponentialRampToValueAtTime(base * 0.75, t0 + 0.12);
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass'; f1.frequency.value = 900; f1.Q.value = 2.5;
    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass'; f2.frequency.value = 1700; f2.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(1.0, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
    o.connect(f1).connect(g);
    o.connect(f2).connect(g);
    g.connect(dest);
    o.start(t0);
    o.stop(t0 + 0.16);
    burst(t0, 0.05, 1200, 'bandpass', 0.3, 2, dest);
  }
}

// Traqueurs : bâtons frappés et cris « ho ! »
export function playBeaters(pos) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const dest = out(pos, 0.7);
  const knocks = 3 + ((Math.random() * 4) | 0);
  for (let i = 0; i < knocks; i++) burst(t + i * 0.23, 0.05, 1500 + Math.random() * 400, 'bandpass', 0.6, 8, dest);
  const t0 = t + knocks * 0.23 + 0.1;
  for (let k = 0; k < 2; k++) {
    const tk = t0 + k * 0.45;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const f = 150 + Math.random() * 40;
    o.frequency.setValueAtTime(f, tk);
    o.frequency.linearRampToValueAtTime(f * 1.25, tk + 0.12);
    o.frequency.linearRampToValueAtTime(f * 0.9, tk + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, tk);
    g.gain.exponentialRampToValueAtTime(0.4, tk + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, tk + 0.38);
    for (const [fr, q] of [[650, 5], [1080, 6], [2400, 8]]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = fr; bp.Q.value = q;
      o.connect(bp).connect(g);
    }
    g.connect(dest);
    o.start(tk);
    o.stop(tk + 0.4);
  }
}

// Trompe de chasse (cor en ré) : 'start' ou 'end'
export function playHorn(kind) {
  if (!ctx) return;
  const D = 146.83;
  const seq = kind === 'end'
    ? [[4, 0.35], [5, 0.35], [6, 0.35], [8, 0.9], [6, 0.3], [5, 0.3], [4, 1.2]]
    : [[4, 0.22], [4, 0.22], [6, 0.22], [8, 0.5], [6, 0.22], [8, 0.22], [10, 0.8]];
  let t = ctx.currentTime + 0.05;
  const dest = out({ x: -30, y: 4, z: 40 }, 1.1);
  for (const [h, dur] of seq) {
    const f = D * h;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.04);
    g.gain.setValueAtTime(0.28, t + dur * 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2200; lp.Q.value = 1.5;
    for (const [mul, type, amp] of [[1, 'sawtooth', 0.6], [1.003, 'square', 0.25]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f * 0.97, t);
      o.frequency.linearRampToValueAtTime(f * mul, t + 0.05);
      const vib = ctx.createOscillator();
      vib.frequency.value = 5.2;
      const vg = ctx.createGain();
      vg.gain.value = f * 0.006;
      vib.connect(vg).connect(o.frequency);
      const og = ctx.createGain();
      og.gain.value = amp;
      o.connect(og).connect(lp);
      o.start(t); vib.start(t);
      o.stop(t + dur + 0.1); vib.stop(t + dur + 0.1);
    }
    lp.connect(g).connect(dest);
    t += dur + 0.04;
  }
}
