import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Configuração
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.body.classList.toggle('touch', isTouch);

const ARENA = 22;                          // meia largura da arena
const POOL = { x: 0, z: -3, w: 14, d: 9 }; // piscina no centro
const CONFETTI = ['#ffd23f', '#ff5c8a', '#22c7e0', '#fff6e0', '#ff7a1a', '#8f6bff'];
const BEST_KEY = 'patocalipse-recorde';

const ui = {
  hud: $('hud'), score: $('score'), lives: $('lives'), combo: $('combo'), banner: $('banner'),
  crosshair: $('crosshair'), boss: $('boss'), bossFill: $('boss-fill'), pops: $('pops'), flash: $('flash'),
  start: $('start'), loading: $('loading'), play: $('play'), bestStart: $('best-start'),
  pause: $('pause'), resume: $('resume'), mute: $('mute'), quit: $('quit'),
  over: $('over'), finalScore: $('final-score'), finalStats: $('final-stats'), best: $('best'),
  again: $('again'), menu: $('menu'),
  touch: $('touch'), stick: $('stick'), knob: $('knob'), fire: $('fire'), jump: $('jump'), pauseBtn: $('pause-btn'),
};

const fmt = (n) => n.toLocaleString('pt-BR');
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const inPoolAt = (x, z) => Math.abs(x - POOL.x) < POOL.w / 2 && Math.abs(z - POOL.z) < POOL.d / 2;

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
}
function saveBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)); } catch { /* sem armazenamento */ }
}

// ---------------------------------------------------------------------------
// Renderizador, cena e câmera
// ---------------------------------------------------------------------------

const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xffc46b, 34, 120);

const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 400);
camera.rotation.order = 'YXZ';
scene.add(camera);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------------------------------------------------------------------------
// Texturas desenhadas em canvas (nada pra baixar)
// ---------------------------------------------------------------------------

function canvasTex(size, draw, repeatX = 1, repeatY = repeatX) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}

const tiles = (a, b, grout, n) => (g, s) => {
  const q = s / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      g.fillStyle = (x + y) % 2 ? a : b;
      g.fillRect(x * q, y * q, q, q);
    }
  }
  g.strokeStyle = grout;
  g.lineWidth = s / 100;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    g.moveTo(i * q, 0); g.lineTo(i * q, s);
    g.moveTo(0, i * q); g.lineTo(s, i * q);
  }
  g.stroke();
};

const stripes = (colors, n) => (g, s) => {
  const q = s / n;
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[i % colors.length];
    g.fillRect(i * q, 0, q + 1, s);
  }
};

// ---------------------------------------------------------------------------
// Cenário: céu de fim de tarde, piscina, guarda-sóis, boias e bolas
// ---------------------------------------------------------------------------

const solids = []; // tudo que segura o jato d'água
const markSolid = (m) => { m.userData.target = true; m.userData.solid = true; solids.push(m); return m; };

const sky = new THREE.Mesh(
  new THREE.SphereGeometry(300, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x5b3cc4) },
      mid: { value: new THREE.Color(0xff8fb1) },
      low: { value: new THREE.Color(0xffc46b) },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 top; uniform vec3 mid; uniform vec3 low;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 c = mix(low, mid, smoothstep(-0.02, 0.22, h));
        c = mix(c, top, smoothstep(0.22, 0.85, h));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }),
);
scene.add(sky);

const sunDisk = new THREE.Mesh(
  new THREE.CircleGeometry(16, 48),
  new THREE.MeshBasicMaterial({ color: 0xfff1b8, fog: false }),
);
sunDisk.position.set(-150, 22, -170);
sunDisk.lookAt(0, 0, 0);
scene.add(sunDisk);

scene.add(new THREE.HemisphereLight(0xfff2e6, 0xff9a7a, 1.25));
const sun = new THREE.DirectionalLight(0xfff0d0, 2.4);
sun.position.set(-16, 22, -10);
sun.castShadow = true;
sun.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 80 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

// chão de fora (areia) e chão de dentro (azulejo)
const sand = new THREE.Mesh(
  new THREE.PlaneGeometry(600, 600),
  new THREE.MeshStandardMaterial({ color: 0xffd6a0, roughness: 1 }),
);
sand.rotation.x = -Math.PI / 2;
sand.position.y = -0.02;
sand.receiveShadow = true;
scene.add(sand);

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(ARENA * 2, ARENA * 2),
  new THREE.MeshStandardMaterial({
    map: canvasTex(512, tiles('#fffaf2', '#d4f3f7', '#b7dfe6', 8), ARENA / 2),
    roughness: 0.55,
  }),
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(markSolid(floor));

// muretas rosa
const wallMat = new THREE.MeshStandardMaterial({
  map: canvasTex(256, tiles('#ff8fb1', '#ffb3c9', '#e86b93', 4), 10, 0.6),
  roughness: 0.5,
});
for (const [x, z, w, d] of [
  [0, -ARENA, ARENA * 2 + 0.8, 0.8], [0, ARENA, ARENA * 2 + 0.8, 0.8],
  [-ARENA, 0, 0.8, ARENA * 2], [ARENA, 0, 0.8, ARENA * 2],
]) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 1.1, d), wallMat);
  wall.position.set(x, 0.55, z);
  wall.castShadow = wall.receiveShadow = true;
  scene.add(markSolid(wall));
}

// piscina
const waterTex = canvasTex(256, (g, s) => {
  g.fillStyle = '#1fb5da';
  g.fillRect(0, 0, s, s);
  g.lineWidth = 3;
  for (let i = 0; i < 16; i++) {
    g.strokeStyle = `rgba(255,255,255,${rand(0.25, 0.6)})`;
    const y = Math.random() * s;
    g.beginPath();
    for (let x = 0; x <= s; x += 8) g.lineTo(x, y + Math.sin((x / s) * Math.PI * 4 + i) * 7);
    g.stroke();
  }
}, 3, 2);
const water = new THREE.Mesh(
  new THREE.PlaneGeometry(POOL.w, POOL.d),
  new THREE.MeshStandardMaterial({ map: waterTex, roughness: 0.08, metalness: 0.1, color: 0xd8fbff }),
);
water.rotation.x = -Math.PI / 2;
water.position.set(POOL.x, 0.03, POOL.z);
water.receiveShadow = true;
scene.add(markSolid(water));

const rimMat = new THREE.MeshStandardMaterial({ color: 0xfffaf2, roughness: 0.4 });
for (const [x, z, w, d] of [
  [0, -POOL.d / 2, POOL.w + 0.8, 0.4], [0, POOL.d / 2, POOL.w + 0.8, 0.4],
  [-POOL.w / 2, 0, 0.4, POOL.d], [POOL.w / 2, 0, 0.4, POOL.d],
]) {
  const rim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, d), rimMat);
  rim.position.set(POOL.x + x, 0.09, POOL.z + z);
  rim.castShadow = rim.receiveShadow = true;
  scene.add(rim);
}

// boias flutuando
const rings = [];
const ringGeo = new THREE.TorusGeometry(0.75, 0.28, 14, 32);
[['#ff5c8a', '#fff6e0'], ['#22c7e0', '#fff6e0'], ['#ffd23f', '#ff7a1a']].forEach((cols, i) => {
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshStandardMaterial({
    map: canvasTex(128, stripes(cols, 8)), roughness: 0.3,
  }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(POOL.x - 4 + i * 4, 0.15, POOL.z + (i % 2 ? 2 : -1.5));
  ring.castShadow = true;
  scene.add(ring);
  rings.push(ring);
});

// guarda-sóis
const umbrellaCols = [['#ff5c8a', '#fff6e0'], ['#22c7e0', '#fff6e0'], ['#ffd23f', '#ff5c8a'], ['#8f6bff', '#fff6e0']];
const poleGeo = new THREE.CylinderGeometry(0.07, 0.07, 2.7, 8);
const canopyGeo = new THREE.ConeGeometry(2.3, 0.9, 16, 1, true);
const poleMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, roughness: 0.4 });
[[-15, -15], [15, -15], [-15, 13], [15, 13], [-17, -1], [17, 2]].forEach(([x, z], i) => {
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.set(x, 1.35, z);
  pole.castShadow = true;
  const canopy = new THREE.Mesh(canopyGeo, new THREE.MeshStandardMaterial({
    map: canvasTex(256, stripes(umbrellaCols[i % umbrellaCols.length], 16)),
    roughness: 0.6,
    side: THREE.DoubleSide,
  }));
  canopy.position.set(x, 2.85, z);
  canopy.castShadow = true;
  scene.add(markSolid(pole), markSolid(canopy));
});

// bolas de praia que dá pra chutar e acertar
const balls = [];
const ballGeo = new THREE.SphereGeometry(0.45, 24, 16);
const ballTex = canvasTex(256, stripes(['#ff5c8a', '#fff6e0', '#22c7e0', '#fff6e0', '#ffd23f', '#fff6e0'], 6));
[[-8, 6], [9, 7], [6, -12]].forEach(([x, z]) => {
  const mesh = new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.3 }));
  mesh.position.set(x, 0.45, z);
  mesh.castShadow = true;
  mesh.userData.target = true;
  const ball = { mesh, vel: new THREE.Vector3(), r: 0.45 };
  mesh.userData.ball = ball;
  scene.add(mesh);
  balls.push(ball);
});

// ---------------------------------------------------------------------------
// Patos
// ---------------------------------------------------------------------------

const DG = {
  body: new THREE.SphereGeometry(0.6, 24, 16),
  head: new THREE.SphereGeometry(0.38, 20, 14),
  beak: new THREE.SphereGeometry(0.2, 14, 10),
  eye: new THREE.SphereGeometry(0.075, 10, 8),
  shine: new THREE.SphereGeometry(0.026, 6, 4),
  brow: new THREE.BoxGeometry(0.2, 0.05, 0.05),
  tail: new THREE.ConeGeometry(0.22, 0.42, 12),
  wing: new THREE.SphereGeometry(0.32, 14, 10),
  lens: new THREE.BoxGeometry(0.24, 0.14, 0.05),
  bridge: new THREE.BoxGeometry(0.14, 0.035, 0.035),
};
const DM = {
  duck: new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.32 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xffc21a, roughness: 0.22, metalness: 0.35, emissive: 0xc77a00, emissiveIntensity: 0.55 }),
  boss: new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.3 }),
  beak: new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.4 }),
  black: new THREE.MeshStandardMaterial({ color: 0x170d33, roughness: 0.25 }),
  white: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  hit: new THREE.MeshBasicMaterial({ color: 0xffffff }),
};

function makeDuck(kind) {
  const g = new THREE.Group();
  const skin = DM[kind] || DM.duck;
  const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, shadow = false) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = shadow;
    g.add(m);
    return m;
  };
  add(DG.body, skin, 0, 0.5, 0, 1.1, 0.85, 1.25, true);
  add(DG.wing, skin, 0.55, 0.55, -0.05, 0.4, 0.7, 1);
  add(DG.wing, skin, -0.55, 0.55, -0.05, 0.4, 0.7, 1);
  add(DG.head, skin, 0, 1.1, 0.42, 1, 1, 1, true);
  add(DG.tail, skin, 0, 0.78, -0.72).rotation.x = -0.9;
  add(DG.beak, DM.beak, 0, 1.02, 0.82, 1.1, 0.45, 1.3);
  for (const s of [-1, 1]) {
    add(DG.eye, DM.black, 0.16 * s, 1.2, 0.74);
    add(DG.shine, DM.white, 0.16 * s + 0.025, 1.23, 0.81);
    add(DG.brow, DM.black, 0.16 * s, 1.32, 0.72).rotation.z = 0.5 * s; // cara de bravo
  }
  if (kind === 'boss') {
    add(DG.lens, DM.black, 0.15, 1.2, 0.8);
    add(DG.lens, DM.black, -0.15, 1.2, 0.8);
    add(DG.bridge, DM.black, 0, 1.22, 0.82);
  }
  g.userData.target = true;
  return g;
}

function setDuckMat(d, mat) {
  d.mesh.traverse((m) => {
    if (!m.isMesh) return;
    if (!m.userData.base) m.userData.base = m.material;
    m.material = mat || m.userData.base;
  });
}

const easeOutBack = (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;

// ---------------------------------------------------------------------------
// Pistola d'água (presa na câmera)
// ---------------------------------------------------------------------------

const gun = new THREE.Group();
{
  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.35, ...extra });
  const part = (geo, m, x, y, z, rx = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    gun.add(mesh);
    return mesh;
  };
  part(new THREE.BoxGeometry(0.15, 0.16, 0.46), mat(0xff7a1a), 0, 0, 0);
  part(new THREE.CylinderGeometry(0.078, 0.078, 0.26, 18), mat(0x22c7e0, { transparent: true, opacity: 0.8, roughness: 0.1 }), 0, 0.13, 0.04, Math.PI / 2);
  part(new THREE.CylinderGeometry(0.036, 0.036, 0.32, 12), mat(0xff5c8a), 0, 0.02, -0.36, Math.PI / 2);
  part(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 14), mat(0xfff6e0), 0, 0.02, -0.53, Math.PI / 2);
  part(new THREE.BoxGeometry(0.1, 0.21, 0.12), mat(0x5b3cc4), 0, -0.15, 0.13, 0.25);
  part(new THREE.BoxGeometry(0.17, 0.08, 0.15), mat(0xff5c8a), 0, -0.07, -0.15);
}
const muzzle = new THREE.Object3D();
muzzle.position.set(0, 0.02, -0.58);
gun.add(muzzle);
const GUN_BASE = new THREE.Vector3(0.25, -0.23, -0.5);
gun.position.copy(GUN_BASE);
gun.scale.setScalar(0.42);
gun.rotation.y = 0.05;
gun.visible = false;
camera.add(gun);

// ---------------------------------------------------------------------------
// Efeitos: confete, jatos d'água, textos flutuantes
// ---------------------------------------------------------------------------

const bursts = [];
const tmpColor = new THREE.Color();

function burst(pos, palette, count = 40, speed = 6, life = 1, size = 0.16, gravity = 14) {
  const geo = new THREE.BufferGeometry();
  const p = new Float32Array(count * 3);
  const c = new Float32Array(count * 3);
  const v = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(rand(-1, 1));
    const sp = speed * rand(0.35, 1);
    v[i * 3] = Math.sin(ph) * Math.cos(th) * sp;
    v[i * 3 + 1] = Math.abs(Math.cos(ph)) * sp + speed * 0.35;
    v[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * sp;
    p[i * 3] = pos.x; p[i * 3 + 1] = pos.y; p[i * 3 + 2] = pos.z;
    tmpColor.set(pick(palette));
    c[i * 3] = tmpColor.r; c[i * 3 + 1] = tmpColor.g; c[i * 3 + 2] = tmpColor.b;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const mat = new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, depthWrite: false });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  bursts.push({ pts, v, life, t: 0, gravity });
}

const jets = [];
const jetGeo = new THREE.CylinderGeometry(0.03, 0.07, 1, 8, 1, true);
jetGeo.translate(0, 0.5, 0);
const UP = new THREE.Vector3(0, 1, 0);

function jet(from, to) {
  const dir = to.clone().sub(from);
  const len = dir.length();
  const mesh = new THREE.Mesh(jetGeo, new THREE.MeshBasicMaterial({ color: 0xc9f7ff, transparent: true, opacity: 0.85, depthWrite: false }));
  mesh.position.copy(from);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  mesh.scale.set(1, len, 1);
  mesh.frustumCulled = false;
  scene.add(mesh);
  jets.push({ mesh, t: 0 });
}

const pops = [];
function popText(text, pos, cls = '') {
  const el = document.createElement('div');
  el.className = `pop ${cls}`;
  el.textContent = text;
  ui.pops.appendChild(el);
  pops.push({ el, pos: pos.clone(), t: 0 });
}

const projected = new THREE.Vector3();
function updateFx(dt) {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    b.t += dt;
    const attr = b.pts.geometry.attributes.position;
    const p = attr.array;
    for (let j = 0; j < p.length; j += 3) {
      b.v[j + 1] -= b.gravity * dt;
      p[j] += b.v[j] * dt;
      p[j + 1] += b.v[j + 1] * dt;
      p[j + 2] += b.v[j + 2] * dt;
      if (p[j + 1] < 0.04) {
        p[j + 1] = 0.04;
        b.v[j] *= 0.5; b.v[j + 1] *= -0.3; b.v[j + 2] *= 0.5;
      }
    }
    attr.needsUpdate = true;
    b.pts.material.opacity = 1 - (b.t / b.life) ** 3;
    if (b.t >= b.life) {
      scene.remove(b.pts);
      b.pts.geometry.dispose();
      b.pts.material.dispose();
      bursts.splice(i, 1);
    }
  }

  for (let i = jets.length - 1; i >= 0; i--) {
    const j = jets[i];
    j.t += dt;
    j.mesh.material.opacity = 0.85 * (1 - j.t / 0.12);
    if (j.t >= 0.12) {
      scene.remove(j.mesh);
      j.mesh.material.dispose();
      jets.splice(i, 1);
    }
  }

  for (let i = pops.length - 1; i >= 0; i--) {
    const p = pops[i];
    p.t += dt;
    projected.copy(p.pos);
    projected.y += p.t * 1.4;
    projected.project(camera);
    const visible = projected.z < 1;
    const x = (projected.x * 0.5 + 0.5) * innerWidth;
    const y = (-projected.y * 0.5 + 0.5) * innerHeight;
    const s = p.t < 0.12 ? 0.6 + p.t * 4 : 1.08 - Math.min(p.t, 0.4) * 0.2;
    p.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s})`;
    p.el.style.opacity = visible ? String(Math.max(0, 1 - (p.t / 0.9) ** 2)) : '0';
    if (p.t >= 0.9) {
      p.el.remove();
      pops.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------------------
// Som sintetizado (sem arquivos de áudio)
// ---------------------------------------------------------------------------

let actx = null;
let master = null;
let muted = false;
let noiseBuf = null;

function audio() {
  if (!actx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    actx = new AC();
    master = actx.createGain();
    master.gain.value = 0.5;
    master.connect(actx.destination);
  }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}

function tone(type, f0, f1, dur, vol = 0.2, delay = 0) {
  if (!actx || muted) return;
  const t = actx.currentTime + delay;
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur, vol, freq) {
  if (!actx || muted) return;
  if (!noiseBuf) {
    noiseBuf = actx.createBuffer(1, actx.sampleRate * 0.5, actx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = actx.currentTime;
  const src = actx.createBufferSource();
  src.buffer = noiseBuf;
  const f = actx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(freq * 0.4, t + dur);
  f.Q.value = 0.9;
  const g = actx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur);
}

const sfx = {
  shoot() { noise(0.12, 0.22, 2600); tone('sine', 520, 260, 0.08, 0.05); },
  hit() { tone('triangle', 1300, 1600, 0.05, 0.07); },
  squeak(k = 1) { tone('square', 900 * k, 1900 * k, 0.07, 0.08); tone('square', 1800 * k, 650 * k, 0.14, 0.08, 0.07); },
  gold() { [1047, 1319, 1568, 2093].forEach((f, i) => tone('triangle', f, f, 0.12, 0.09, i * 0.06)); },
  quack() { tone('sawtooth', 380, 240, 0.16, 0.16); tone('sawtooth', 300, 190, 0.18, 0.13, 0.12); },
  boing() { tone('sine', 170, 540, 0.2, 0.2); },
  wave() { [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.16, 0.11, i * 0.09)); },
  boss() { [196, 233, 196, 147].forEach((f, i) => tone('sawtooth', f, f, 0.22, 0.1, i * 0.2)); },
  over() { [392, 330, 262, 196].forEach((f, i) => tone('triangle', f, f * 0.98, 0.32, 0.13, i * 0.22)); },
};

// ---------------------------------------------------------------------------
// Estado do jogo
// ---------------------------------------------------------------------------

let state = 'menu'; // menu | playing | paused | over
let time = 0;
let score = 0;
let kills = 0;
let lives = 5;
let wave = 0;
let toSpawn = 0;
let spawnGap = 1;
let spawnTimer = 0;
let between = 0;
let combo = 0;
let comboTimer = 0;
let invuln = 0;
let shake = 0;
let cooldown = 0;
let firing = false;
let jumpQueued = false;
let splashTimer = 0;
let menuAngle = 0.6;

const ducks = [];
const demoDucks = [];
const keys = {};
const stickVec = { x: 0, y: 0 };
const player = { pos: new THREE.Vector3(0, 0, 13), y: 0, vy: 0, eye: 1.6, yaw: 0, pitch: 0, bob: 0, recoil: 0 };
const MAX_LIVES = 5;

const RING_SVG = `<svg viewBox="0 0 40 40" aria-hidden="true">
  <circle cx="20" cy="20" r="13" fill="none" stroke="#2b1b5a" stroke-width="13"/>
  <circle cx="20" cy="20" r="13" fill="none" stroke="#fff6e0" stroke-width="8"/>
  <circle cx="20" cy="20" r="13" fill="none" stroke="#ff5c8a" stroke-width="8" stroke-dasharray="10.2 10.2"/>
</svg>`;
ui.lives.innerHTML = RING_SVG.repeat(MAX_LIVES);

function renderLives() {
  [...ui.lives.children].forEach((el, i) => el.classList.toggle('lost', i >= lives));
  ui.lives.setAttribute('aria-label', `${lives} vidas`);
}

function renderScore() {
  ui.score.textContent = fmt(score);
  ui.score.classList.remove('bump');
  void ui.score.offsetWidth;
  ui.score.classList.add('bump');
}

let bannerTimer = 0;
function banner(html) {
  ui.banner.innerHTML = html;
  ui.banner.classList.remove('show');
  void ui.banner.offsetWidth;
  ui.banner.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => ui.banner.classList.remove('show'), 1900);
}

let hitTimer = 0;
function crosshairHit() {
  ui.crosshair.classList.add('hit');
  clearTimeout(hitTimer);
  hitTimer = setTimeout(() => ui.crosshair.classList.remove('hit'), 90);
}

function showScreen(name) {
  ui.start.hidden = name !== 'start';
  ui.pause.hidden = name !== 'pause';
  ui.over.hidden = name !== 'over';
  ui.hud.hidden = name !== null && name !== 'pause';
  ui.touch.hidden = !isTouch || name !== null;
}

function clearDucks() {
  for (const d of ducks) scene.remove(d.mesh);
  ducks.length = 0;
}

function spawnDemoDucks() {
  for (let i = 0; i < 5; i++) {
    const kind = i === 2 ? 'gold' : 'duck';
    const mesh = makeDuck(kind);
    mesh.position.set(POOL.x + rand(-5, 5), -0.1, POOL.z + rand(-3, 3));
    mesh.rotation.y = rand(0, Math.PI * 2);
    scene.add(mesh);
    demoDucks.push({ mesh, phase: rand(0, 6), spin: rand(-0.4, 0.4) });
  }
}

function clearDemoDucks() {
  for (const d of demoDucks) scene.remove(d.mesh);
  demoDucks.length = 0;
}

function newGame() {
  clearDucks();
  clearDemoDucks();
  score = 0; kills = 0; lives = MAX_LIVES; wave = 0; toSpawn = 0; between = 1;
  combo = 0; comboTimer = 0; invuln = 0; shake = 0; cooldown = 0;
  player.pos.set(0, 0, 13); player.y = 0; player.vy = 0; player.yaw = 0; player.pitch = -0.05;
  ui.score.textContent = '0';
  ui.combo.classList.remove('show');
  ui.boss.hidden = true;
  renderLives();
}

function startWave() {
  wave++;
  toSpawn = 4 + wave * 3;
  spawnGap = Math.max(0.3, 1.3 - wave * 0.08);
  spawnTimer = 0.8;
  if (wave % 5 === 0) {
    spawnDuck('boss');
    banner(`Onda ${wave}<small>Chegou o Patão</small>`);
    sfx.boss();
  } else {
    banner(`Onda ${wave}`);
    sfx.wave();
  }
}

function spawnDuck(kind) {
  const scale = kind === 'boss' ? 2.4 : kind === 'gold' ? 0.85 : 1;
  const mesh = makeDuck(kind);
  let x = 0;
  let z = 0;
  for (let tries = 0; tries < 12; tries++) {
    const side = Math.floor(Math.random() * 4);
    const t = rand(-ARENA + 2, ARENA - 2);
    const e = ARENA - 1.5;
    [x, z] = side === 0 ? [t, -e] : side === 1 ? [t, e] : side === 2 ? [-e, t] : [e, t];
    if (Math.hypot(x - player.pos.x, z - player.pos.z) > 12) break;
  }
  mesh.position.set(x, 0, z);
  mesh.scale.setScalar(0.01);
  const base = 2.1 + Math.min(wave, 15) * 0.17;
  const d = {
    mesh, kind, scale,
    hp: kind === 'boss' ? 12 + wave : 1,
    speed: kind === 'boss' ? 1.5 + wave * 0.03 : kind === 'gold' ? base * 1.55 : base * rand(0.85, 1.15),
    points: kind === 'boss' ? 2000 : kind === 'gold' ? 500 : 100,
    hop: rand(0, 6), spawnT: 0, flash: 0, punch: 0,
  };
  d.maxHp = d.hp;
  mesh.userData.duck = d;
  scene.add(mesh);
  ducks.push(d);
}

function removeDuck(d) {
  scene.remove(d.mesh);
  ducks.splice(ducks.indexOf(d), 1);
}

function hitDuck(d, point) {
  d.hp -= 1;
  d.punch = 1;
  d.flash = 0.07;
  setDuckMat(d, DM.hit);
  burst(point, ['#c9f7ff', '#ffffff'], 8, 3, 0.4, 0.08);
  crosshairHit();
  if (d.hp <= 0) killDuck(d);
  else sfx.hit();
}

function killDuck(d) {
  combo = comboTimer > 0 ? combo + 1 : 1;
  comboTimer = 1.6;
  const mult = Math.min(combo, 8);
  const pts = d.points * mult;
  score += pts;
  kills++;
  renderScore();
  if (combo >= 2) {
    ui.combo.textContent = `Combo x${mult}`;
    ui.combo.classList.add('show');
  }
  const center = d.mesh.position.clone();
  center.y += 0.8 * d.scale;
  const big = d.kind === 'boss';
  burst(center, d.kind === 'gold' ? ['#ffd23f', '#fff1b8', '#ffb800', '#ffffff'] : CONFETTI,
    big ? 180 : 55, big ? 11 : 7, big ? 1.6 : 1.2, big ? 0.3 : 0.17);
  popText(`+${fmt(pts)}`, center, d.kind === 'duck' ? '' : d.kind);
  if (d.kind === 'gold') sfx.gold();
  sfx.squeak(big ? 0.45 : d.kind === 'gold' ? 1.3 : 1);
  if (big) shake = Math.max(shake, 0.4);
  removeDuck(d);
}

function bite(d) {
  if (invuln <= 0) {
    lives = Math.max(0, lives - (d.kind === 'boss' ? 2 : 1));
    renderLives();
    invuln = 0.8;
    shake = 0.45;
    ui.flash.classList.add('on');
    requestAnimationFrame(() => requestAnimationFrame(() => ui.flash.classList.remove('on')));
    sfx.quack();
  }
  if (d.kind === 'boss') {
    // o Patão empurra você longe em vez de sumir
    const away = player.pos.clone().sub(d.mesh.position).setY(0).normalize();
    player.pos.addScaledVector(away, 5);
    player.vy = 6;
  } else {
    const p = d.mesh.position.clone();
    p.y += 0.8;
    burst(p, ['#ffd23f', '#fff6e0'], 25, 4, 0.8, 0.14);
    removeDuck(d);
  }
  if (lives <= 0) gameOver();
}

function gameOver() {
  state = 'over';
  firing = false;
  if (document.pointerLockElement) document.exitPointerLock();
  const best = readBest();
  const record = score > best;
  if (record) saveBest(score);
  ui.finalScore.textContent = fmt(score);
  ui.finalStats.textContent = `${fmt(kills)} ${kills === 1 ? 'pato estourado' : 'patos estourados'}, chegou na onda ${wave}.`;
  ui.best.textContent = record ? 'Recorde novo!' : `Recorde: ${fmt(best)}`;
  gun.visible = false;
  sfx.over();
  showScreen('over');
}

function backToMenu() {
  state = 'menu';
  clearDucks();
  spawnDemoDucks();
  gun.visible = false;
  const best = readBest();
  ui.bestStart.textContent = best ? `Recorde: ${fmt(best)}` : '';
  showScreen('start');
}

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  firing = false;
  for (const k in keys) keys[k] = false;
  showScreen('pause');
}

// ---------------------------------------------------------------------------
// Entrar no jogo / pointer lock
// ---------------------------------------------------------------------------

let locked = false;

function setPlaying() {
  if (state === 'playing') return;
  state = 'playing';
  gun.visible = true;
  showScreen(null);
}

function enterPlay() {
  audio();
  if (isTouch || !canvas.requestPointerLock) { setPlaying(); return; }
  try {
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(setPlaying); // sem trava do mouse, joga assim mesmo
  } catch {
    setPlaying();
  }
}

document.addEventListener('pointerlockchange', () => {
  const wasLocked = locked;
  locked = document.pointerLockElement === canvas;
  if (locked) setPlaying();
  else if (wasLocked && state === 'playing') pause();
});
document.addEventListener('pointerlockerror', () => { if (state !== 'playing') setPlaying(); });

ui.play.addEventListener('click', () => { newGame(); enterPlay(); });
ui.again.addEventListener('click', () => { newGame(); enterPlay(); });
ui.resume.addEventListener('click', enterPlay);
ui.quit.addEventListener('click', backToMenu);
ui.menu.addEventListener('click', backToMenu);
ui.mute.addEventListener('click', () => {
  muted = !muted;
  ui.mute.textContent = muted ? 'Ligar som' : 'Desligar som';
});

canvas.addEventListener('click', () => {
  if (state === 'playing' && !locked && !isTouch && canvas.requestPointerLock) {
    try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* segue sem trava */ }
  }
});

document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// ---------------------------------------------------------------------------
// Controles: teclado e mouse
// ---------------------------------------------------------------------------

addEventListener('keydown', (e) => {
  if (state === 'playing') {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.code === 'Space' && !e.repeat) jumpQueued = true;
    if (e.code === 'KeyP' || (e.code === 'Escape' && !locked)) pause();
  }
  if (e.code === 'KeyM') {
    muted = !muted;
    ui.mute.textContent = muted ? 'Ligar som' : 'Desligar som';
  }
  keys[e.code] = true;
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

addEventListener('mousemove', (e) => {
  if (state !== 'playing' || isTouch) return;
  const mx = Math.max(-250, Math.min(250, e.movementX || 0));
  const my = Math.max(-250, Math.min(250, e.movementY || 0));
  player.yaw -= mx * 0.0022;
  player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch - my * 0.0022));
});
addEventListener('mousedown', (e) => { if (state === 'playing' && !isTouch && e.button === 0) firing = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) firing = false; });
addEventListener('contextmenu', (e) => { if (state === 'playing') e.preventDefault(); });

// ---------------------------------------------------------------------------
// Controles: toque (joystick à esquerda, mira à direita)
// ---------------------------------------------------------------------------

const stick = { id: null, cx: 0, cy: 0 };
const look = { id: null, x: 0, y: 0 };
const STICK_R = 55;

ui.touch.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button')) return;
  if (e.clientX < innerWidth * 0.45 && stick.id === null) {
    stick.id = e.pointerId;
    stick.cx = e.clientX;
    stick.cy = e.clientY;
    ui.stick.style.left = `${e.clientX}px`;
    ui.stick.style.top = `${e.clientY}px`;
  } else if (look.id === null) {
    look.id = e.pointerId;
    look.x = e.clientX;
    look.y = e.clientY;
  }
});
ui.touch.addEventListener('pointermove', (e) => {
  if (e.pointerId === stick.id) {
    let dx = e.clientX - stick.cx;
    let dy = e.clientY - stick.cy;
    const len = Math.hypot(dx, dy);
    if (len > STICK_R) { dx *= STICK_R / len; dy *= STICK_R / len; }
    ui.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    stickVec.x = dx / STICK_R;
    stickVec.y = -dy / STICK_R;
  } else if (e.pointerId === look.id) {
    player.yaw -= (e.clientX - look.x) * 0.006;
    player.pitch = Math.max(-1.3, Math.min(1.3, player.pitch - (e.clientY - look.y) * 0.006));
    look.x = e.clientX;
    look.y = e.clientY;
  }
});
const endTouch = (e) => {
  if (e.pointerId === stick.id) {
    stick.id = null;
    stickVec.x = stickVec.y = 0;
    ui.knob.style.transform = '';
  }
  if (e.pointerId === look.id) look.id = null;
};
ui.touch.addEventListener('pointerup', endTouch);
ui.touch.addEventListener('pointercancel', endTouch);

const holdButton = (el, down, up) => {
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('on'); down(); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) {
    el.addEventListener(ev, () => { el.classList.remove('on'); up(); });
  }
};
holdButton(ui.fire, () => { firing = true; }, () => { firing = false; });
holdButton(ui.jump, () => { jumpQueued = true; }, () => {});
ui.pauseBtn.addEventListener('click', pause);

// ---------------------------------------------------------------------------
// Atualização por quadro
// ---------------------------------------------------------------------------

const raycaster = new THREE.Raycaster();
raycaster.far = 90;
const CENTER = new THREE.Vector2(0, 0);
const muzzlePos = new THREE.Vector3();

function ownerOf(obj) {
  while (obj && !obj.userData.target) obj = obj.parent;
  return obj;
}

function shoot() {
  cooldown = 0.13;
  player.recoil = 1;
  sfx.shoot();
  camera.updateMatrixWorld();
  raycaster.setFromCamera(CENTER, camera);
  const targets = [...solids, ...ducks.map((d) => d.mesh), ...balls.map((b) => b.mesh)];
  const hit = raycaster.intersectObjects(targets, true)[0];
  const point = hit ? hit.point : raycaster.ray.at(60, new THREE.Vector3());
  muzzle.getWorldPosition(muzzlePos);
  jet(muzzlePos, point);
  if (!hit) return;
  const owner = ownerOf(hit.object);
  if (owner?.userData.duck) {
    hitDuck(owner.userData.duck, point);
  } else if (owner?.userData.ball) {
    const b = owner.userData.ball;
    b.vel.addScaledVector(raycaster.ray.direction, 9).setY(Math.max(b.vel.y, 0) + 5);
    burst(point, ['#c9f7ff', '#ffffff'], 10, 3, 0.4, 0.08);
    sfx.boing();
  } else {
    burst(point, ['#c9f7ff', '#ffffff', '#22c7e0'], 12, 3, 0.5, 0.08);
  }
}

function updatePlayer(dt) {
  const k = (c) => (keys[c] ? 1 : 0);
  let ix = Math.max(k('KeyD'), k('ArrowRight')) - Math.max(k('KeyA'), k('ArrowLeft')) + stickVec.x;
  let iz = Math.max(k('KeyW'), k('ArrowUp')) - Math.max(k('KeyS'), k('ArrowDown')) + stickVec.y;
  const len = Math.hypot(ix, iz);
  if (len > 1) { ix /= len; iz /= len; }

  const swimming = inPoolAt(player.pos.x, player.pos.z);
  const speed = (keys.ShiftLeft || keys.ShiftRight ? 10 : 6.5) * (swimming ? 0.6 : 1);
  const sin = Math.sin(player.yaw);
  const cos = Math.cos(player.yaw);
  player.pos.x += (ix * cos - iz * sin) * speed * dt;
  player.pos.z += (-ix * sin - iz * cos) * speed * dt;
  const lim = ARENA - 0.9;
  player.pos.x = Math.max(-lim, Math.min(lim, player.pos.x));
  player.pos.z = Math.max(-lim, Math.min(lim, player.pos.z));

  if (jumpQueued && player.y <= 0) player.vy = 8;
  jumpQueued = false;
  player.vy -= 24 * dt;
  player.y += player.vy * dt;
  if (player.y < 0) { player.y = 0; player.vy = 0; }

  const moving = len > 0.1 && player.y === 0;
  if (moving) player.bob += dt * speed * 1.7;
  player.eye += ((swimming ? 1.2 : 1.6) - player.eye) * Math.min(1, dt * 8);

  if (swimming && moving) {
    splashTimer -= dt;
    if (splashTimer <= 0) {
      splashTimer = 0.22;
      burst(new THREE.Vector3(player.pos.x, 0.1, player.pos.z), ['#c9f7ff', '#ffffff'], 10, 2.5, 0.5, 0.07);
    }
  }

  // empurra as bolas de praia ao encostar
  for (const b of balls) {
    const dx = b.mesh.position.x - player.pos.x;
    const dz = b.mesh.position.z - player.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < b.r + 0.5 && dist > 0.001) {
      b.vel.x += (dx / dist) * 6;
      b.vel.z += (dz / dist) * 6;
      b.vel.y = Math.max(b.vel.y, 2);
    }
  }

  camera.position.set(player.pos.x, player.eye + player.y + (moving ? Math.sin(player.bob) * 0.06 : 0), player.pos.z);
  if (shake > 0 && !reduceMotion) {
    camera.position.x += rand(-1, 1) * shake * 0.25;
    camera.position.y += rand(-1, 1) * shake * 0.25;
  }
  camera.rotation.set(player.pitch, player.yaw, 0);

  // balanço e coice da pistola
  player.recoil = Math.max(0, player.recoil - dt * 9);
  gun.position.set(
    GUN_BASE.x + (moving ? Math.sin(player.bob * 0.5) * 0.018 : 0),
    GUN_BASE.y + (moving ? Math.abs(Math.cos(player.bob * 0.5)) * 0.012 : 0) + player.recoil * 0.02,
    GUN_BASE.z + player.recoil * 0.07,
  );
  gun.rotation.x = player.recoil * 0.12;
}

function updateWaves(dt) {
  if (toSpawn > 0) {
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnTimer = spawnGap;
      toSpawn--;
      spawnDuck(Math.random() < Math.min(0.25, 0.06 + wave * 0.012) ? 'gold' : 'duck');
    }
  } else if (ducks.length === 0) {
    between += dt;
    if (between > 1.6) { between = 0; startWave(); }
  }
}

function updateDucks(dt) {
  let boss = null;
  for (let i = ducks.length - 1; i >= 0; i--) {
    const d = ducks[i];
    const m = d.mesh;
    if (d.kind === 'boss') boss = d;
    d.spawnT = Math.min(1, d.spawnT + dt * 2.5);

    const dx = player.pos.x - m.position.x;
    const dz = player.pos.z - m.position.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    m.position.x += (dx / dist) * d.speed * dt;
    m.position.z += (dz / dist) * d.speed * dt;

    d.hop += dt * (d.kind === 'boss' ? 4 : 8);
    const swimming = inPoolAt(m.position.x, m.position.z);
    m.position.y = swimming
      ? Math.sin(time * 3 + d.hop) * 0.04 - 0.12 * d.scale
      : Math.abs(Math.sin(d.hop)) * 0.45 * Math.sqrt(d.scale);

    const squash = swimming ? 1 : 1 + Math.cos(d.hop * 2) * 0.08;
    d.punch = Math.max(0, d.punch - dt * 6);
    const s = d.scale * easeOutBack(d.spawnT) * (1 + d.punch * 0.25);
    m.scale.set(s * (2 - squash), s * squash, s * (2 - squash));

    m.lookAt(player.pos.x, m.position.y, player.pos.z);
    m.rotateZ(Math.sin(d.hop) * (swimming ? 0.06 : 0.18));

    if (d.flash > 0) {
      d.flash -= dt;
      if (d.flash <= 0) setDuckMat(d, null);
    }

    if (dist < 0.75 * d.scale + 0.45 && player.y < 1.1 * d.scale) {
      bite(d);
      if (state !== 'playing') return;
    }
  }

  // patos não se atravessam
  for (let i = 0; i < ducks.length; i++) {
    for (let j = i + 1; j < ducks.length; j++) {
      const a = ducks[i].mesh.position;
      const b = ducks[j].mesh.position;
      const min = 0.75 * (ducks[i].scale + ducks[j].scale);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);
      if (dist < min && dist > 0.001) {
        const push = (min - dist) / 2;
        a.x -= (dx / dist) * push; a.z -= (dz / dist) * push;
        b.x += (dx / dist) * push; b.z += (dz / dist) * push;
      }
    }
  }

  ui.boss.hidden = !boss;
  if (boss) ui.bossFill.style.width = `${(boss.hp / boss.maxHp) * 100}%`;
}

function updateBalls(dt) {
  const lim = ARENA - 0.4;
  for (const b of balls) {
    const p = b.mesh.position;
    b.vel.y -= 18 * dt;
    p.addScaledVector(b.vel, dt);
    if (p.y < b.r) {
      p.y = b.r;
      b.vel.y = Math.abs(b.vel.y) > 1.5 ? -b.vel.y * 0.6 : 0;
      const f = Math.max(0, 1 - 1.6 * dt);
      b.vel.x *= f;
      b.vel.z *= f;
    }
    if (Math.abs(p.x) > lim - b.r) { p.x = Math.sign(p.x) * (lim - b.r); b.vel.x *= -0.7; }
    if (Math.abs(p.z) > lim - b.r) { p.z = Math.sign(p.z) * (lim - b.r); b.vel.z *= -0.7; }
    b.mesh.rotation.x += (b.vel.z * dt) / b.r;
    b.mesh.rotation.z -= (b.vel.x * dt) / b.r;
  }
}

function updateWorld(dt) {
  waterTex.offset.x += dt * 0.015;
  waterTex.offset.y += dt * 0.008;
  rings.forEach((r, i) => {
    r.position.y = 0.13 + Math.sin(time * 1.4 + i * 2) * 0.05;
    r.rotation.z += dt * 0.15 * (i % 2 ? 1 : -1);
  });
  for (const d of demoDucks) {
    d.mesh.position.y = Math.sin(time * 2 + d.phase) * 0.05 - 0.12;
    d.mesh.rotation.y += d.spin * dt;
    d.mesh.rotation.z = Math.sin(time * 1.6 + d.phase) * 0.08;
  }
}

function updateMenuCamera(dt) {
  if (!reduceMotion) menuAngle += dt * 0.07;
  camera.position.set(POOL.x + Math.sin(menuAngle) * 17, 5.5, POOL.z + Math.cos(menuAngle) * 17);
  camera.lookAt(POOL.x, 0.6, POOL.z);
}

const clock = new THREE.Clock();
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  time += dt;

  updateWorld(dt);
  updateBalls(dt);

  if (state === 'menu') updateMenuCamera(dt);

  if (state === 'playing') {
    invuln = Math.max(0, invuln - dt);
    shake = Math.max(0, shake - dt);
    cooldown -= dt;
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) { combo = 0; ui.combo.classList.remove('show'); }
    }
    updatePlayer(dt);
    updateWaves(dt);
    updateDucks(dt);
    if (firing && cooldown <= 0 && state === 'playing') shoot();
  }

  sunDisk.lookAt(camera.position);
  updateFx(dt);
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------------------
// Início
// ---------------------------------------------------------------------------

spawnDemoDucks();
const bestAtLoad = readBest();
ui.bestStart.textContent = bestAtLoad ? `Recorde: ${fmt(bestAtLoad)}` : '';
ui.loading.hidden = true;
ui.play.hidden = false;
document.body.classList.add('ready');
frame();

// atalho de teste: ?debug expõe o estado no console
if (new URLSearchParams(location.search).has('debug')) {
  window.patocalipse = { get state() { return state; }, ducks, player, newGame, setPlaying, spawnDuck, startWave };
}
