// Main game: first-person horror in an abandoned hospital.
// Skills actually applied here: camera-systems (exp-damped crouch/bob, trauma shake hook),
// game-feel (trauma^2 shake, FOV kick, hit flash), input-systems (action map, radial
// deadzone joystick), game-ui-ux (event/throttled HUD, safe-area), performance-optimization
// (dynamic resolution, capped pixel ratio, no per-frame allocations in hot loop),
// audio-design (buses/variation in audio.js), level-design (gated keys), survival (resources).
// Post (medium/high only, single pass): scene → HalfFloat render target → one
// fullscreen shader (cinematic vignette, animated grain, edge chromatic
// aberration, sanity/danger distortion+pulse, ACES + sRGB). Low quality — or
// any post failure — falls back to direct rendering + the DOM vignette.
import * as THREE from 'three';
import * as L from './logic.js';
import { buildWorld, doorCollider, ROOMS, roomAt, roomCenter } from './world.js';
import { buildMonster, animateMonster } from './monster.js';
import { buildHauntings, placeEyes, updateHauntings } from './hauntings.js';
import { HorrorAudio } from './audio.js';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEMO = params.get('demo');
const arNum = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const isTouch = params.has('touch') || matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

// ---------- quality (never default high; weak device → low) ----------
function resolveQuality() {
  const forced = params.get('quality');
  if (forced && L.QUALITY[forced]) return forced;
  const saved = (() => { try { return localStorage.getItem('horror-quality'); } catch { return null; } })();
  if (saved && saved !== 'auto' && L.QUALITY[saved]) return saved;
  return L.pickQuality({
    isMobile: isTouch, cores: navigator.hardwareConcurrency || 4,
    memoryGB: navigator.deviceMemory || (isTouch ? 4 : 8), dpr: devicePixelRatio || 1,
  });
}
let qualityName = resolveQuality();
let Q = L.QUALITY[qualityName];
$('quality-select').value = params.get('quality') || (() => { try { return localStorage.getItem('horror-quality') || 'auto'; } catch { return 'auto'; } })();
$('quality-select').addEventListener('change', (e) => {
  try { localStorage.setItem('horror-quality', e.target.value); } catch {}
  if (e.target.value !== 'auto') location.search = '?quality=' + e.target.value;
});

// ---------- renderer / scene (threejs-scene-setup) ----------
window.__boot?.(18, 'جارٍ تجهيز المحرك…');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: qualityName !== 'low', powerPreference: 'high-performance' });
} catch (e) {
  window.__bootError?.('جهازك لا يدعم WebGL اللازم لتشغيل اللعبة. جرّب متصفحًا أحدث.');
  throw e;
}
let pixelRatio = Math.min(devicePixelRatio || 1, Q.pixelRatio);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = Q.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04060a);
scene.fog = new THREE.FogExp2(0x060a10, qualityName === 'low' ? 0.045 : 0.034);
scene.add(new THREE.HemisphereLight(0x3a4f6e, 0x141008, 0.55));
const camera = new THREE.PerspectiveCamera(74, innerWidth / innerHeight, 0.08, 60);

window.__boot?.(38, 'جارٍ بناء المستشفى…');
const world = buildWorld(scene, Q);
const monsterModel = buildMonster(); scene.add(monsterModel.group);
const apparition = buildMonster(); scene.add(apparition.group); // peripheral-vision figure
apparition.aura.intensity = 0.7;
const haunt = buildHauntings(scene);

// Weeping statues (clean-room idea from The Weeping): stone figures in the
// forest that advance ONLY while unobserved or in darkness. Ready-made CC0
// entity model re-skinned as stone when it loads; procedural fallback until then.
const statues = [];
for (const [sx, sz] of [[-26, 38], [-6, 48]]) {
  const s = buildMonster();
  s.group.position.set(sx, 0, sz);
  s.group.visible = true;
  scene.add(s.group);
  statues.push({ model: s, x: sx, z: sz, homeX: sx, homeZ: sz, warned: false });
}
let gazePull = 0, evidenceCombined = false;

// ---------- ready-made CC0 models (see README credits) ----------
const gltfLoader = new GLTFLoader();
function dressModel(obj, darken = 0.72) {
  obj.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(m => { if (m.color) m.color.multiplyScalar(darken); m.roughness = Math.min(1, (m.roughness ?? 0.8) + 0.15); });
    }
  });
  return obj;
}
gltfLoader.load('assets/models/entity.glb', gltf => {
  for (const target of [apparition]) { // main monster uses animated model
    const model = dressModel(gltf.scene.clone(true), 0.52);
    model.scale.setScalar(1.52);           // ~2.9m tall
    model.position.y = 1.44;
    target.body.children.forEach(c => { c.visible = false; }); // hide procedural, keep rig motion
    target.body.add(model);
    target.readyModel = model;
    // burning pupils over the model's hollow eyes
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0xff2c14 });
    for (const sx of [-1, 1]) {
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), pupilMat);
      pupil.position.set(sx * 0.085, 2.60, 0.30);
      target.body.add(pupil);
    }
    const eyeLight = new THREE.PointLight(0xff3418, 0.35, 0.9, 2);
    eyeLight.position.set(0, 2.60, 0.42);
    target.body.add(eyeLight);
  }
  for (const st of statues) {
    const stone = gltf.scene.clone(true);
    stone.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true;
        o.material = new THREE.MeshStandardMaterial({ color: 0x5a5f5c, roughness: 0.95, metalness: 0.02 });
      }
    });
    stone.scale.setScalar(1.52); stone.position.y = 1.44;
    st.model.body.children.forEach(c => { c.visible = false; });
    st.model.body.add(stone);
  }
  window.__entityLoaded = true;
}, undefined, () => { window.__entityLoaded = false; }); // procedural fallback stays
// Animated ready-made entity (CC0, Grab3D Backrooms Entity rigged: walk+run
// skeletal clips, simplified 160k->40k tris, textures 1K, ~2MB). Main monster
// only; apparition/statues keep the static CC0 model. Falls back to static.
let entityMixer = null, entityWalk = null, entityRun = null, entityAnimState = '';
gltfLoader.load('assets/models/entity-animated.glb', gltf => {
  const model = dressModel(gltf.scene, 0.20);
  model.scale.setScalar(1.16); // 2.3m -> ~2.95m
  monsterModel.body.children.forEach(c => { c.visible = false; });
  monsterModel.body.add(model);
  monsterModel.readyModel = model;
  // faceless slit head: no pupils (they would not follow the head bone)
  entityMixer = new THREE.AnimationMixer(model);
  const clip = (n) => gltf.animations.find(a => a.name.toLowerCase().includes(n));
  if (clip('walk')) entityWalk = entityMixer.clipAction(clip('walk'));
  if (clip('run')) entityRun = entityMixer.clipAction(clip('run'));
  (entityWalk || entityRun)?.play();
  entityAnimState = entityWalk ? 'walk' : 'run';
  window.__entityAnimated = true;
}, undefined, () => { window.__entityAnimated = false; });

// Ceiling entity: hangs upside-down above the player indoors, descends
// toward the camera, then retreats into the dark when stared at / lit.
const ceilingEntity = new THREE.Group();
ceilingEntity.visible = false;
scene.add(ceilingEntity);
let ceilingState = 'idle', ceilingTimer = 34, ceilingT = 0;
gltfLoader.load('assets/models/entity.glb', gltf => {
  const model = dressModel(gltf.scene.clone(true), 0.30);
  model.scale.setScalar(1.35);
  model.position.y = 1.35;
  const inner = new THREE.Group();
  inner.add(model);
  inner.rotation.z = Math.PI; // upside down, head hanging toward player
  ceilingEntity.add(inner);
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0xff2c14 });
  for (const sx of [-1, 1]) {
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), pupilMat);
    pupil.position.set(sx * 0.09, -1.15, 0.34);
    ceilingEntity.add(pupil);
  }
  const eyeLight = new THREE.PointLight(0xff3418, 0.5, 1.6, 2);
  eyeLight.position.set(0, -1.1, 0.5);
  ceilingEntity.add(eyeLight);
  window.__ceilingLoaded = true;
}, undefined, () => {});
function updateCeilingEntity(dt, t) {
  if (DEMO !== 'ceiling' && (!started || ended || pos.z > 13.2 || monster.state === 'hunt')) {
    if (ceilingState !== 'idle') { ceilingState = 'idle'; ceilingEntity.visible = false; }
    return;
  }
  ceilingTimer -= dt;
  if (ceilingState === 'idle') {
    if (ceilingTimer <= 0 && window.__ceilingLoaded) {
      ceilingState = 'descend'; ceilingT = 0;
      ceilingEntity.visible = true;
      audio.whisper?.(0, true);
    }
    return;
  }
  ceilingT += dt;
  const fwdX = -Math.sin(yaw), fwdZ = -Math.cos(yaw);
  const lookingUp = pitch > 0.35;
  if (ceilingState === 'descend') {
    const k = Math.min(1, ceilingT / 3.2);
    const ease = k * k * (3 - 2 * k);
    ceilingEntity.position.set(
      pos.x + fwdX * (1.5 - ease * 0.55) + Math.sin(t * 1.7) * 0.05,
      4.6 - ease * 1.55, // head sinks from ceiling toward face level
      pos.z + fwdZ * (1.5 - ease * 0.55));
    ceilingEntity.rotation.y = Math.atan2(pos.x - ceilingEntity.position.x, pos.z - ceilingEntity.position.z);
    ceilingEntity.rotation.x = Math.sin(t * 0.9) * 0.06; // slow pendulum sway
    if (k >= 1) {
      ceilingState = 'stare'; ceilingT = 0;
      audio.scream?.(); L.addTrauma(trauma, 0.4);
      player.sanity = L.clamp(player.sanity - 12, 0, 100);
      toast('👁️ فوقك… لا تنظر إليه.', 2600);
    }
  } else if (ceilingState === 'stare') {
    ceilingEntity.position.y = 3.05 + Math.sin(t * 2.3) * 0.05;
    ceilingEntity.rotation.z = Math.sin(t * 1.3) * 0.08;
    if (ceilingT > (lookingUp ? 0.7 : 2.4)) { ceilingState = 'retreat'; ceilingT = 0; }
  } else if (ceilingState === 'retreat') {
    const k = Math.min(1, ceilingT / 0.8);
    ceilingEntity.position.y = 3.05 + k * 2.2;
    if (k >= 1) {
      ceilingState = 'idle'; ceilingEntity.visible = false;
      ceilingTimer = reduce() ? 90 : 42 + Math.random() * 35;
      audio.suddenSilence?.(0.8);
    }
  }
}
gltfLoader.load('assets/models/wheelchair.glb', gltf => {
  const spots = [[-13.2, 10.5, 2.6], [-14.5, -11, -0.7], [-18.6, -0.8, -1.9]];
  for (const [x, z, ry] of spots) {
    const w = dressModel(gltf.scene.clone(true), 0.8);
    w.position.set(x, 0, z); w.rotation.y = ry;
    scene.add(w);
  }
  if (world.eventWheelchair) {
    world.eventWheelchair.children.forEach(c => { c.visible = false; });
    const w = dressModel(gltf.scene.clone(true), 0.8);
    w.rotation.y = Math.PI / 2;
    world.eventWheelchair.add(w);
  }
  window.__wheelchairLoaded = true;
}, undefined, () => {});

let hauntTimer = DEMO ? 99999 : 18, faceInFaceTimer = 75, faceInFaceUntil = 0;

window.__boot?.(62, 'جارٍ إطفاء الأنوار…');
// flashlight (materials-lighting: one shadow-casting spot, fitted shadow camera).
// Physical-ish falloff: decay ~1.8 (near inverse-square) + penumbra edge, a warm
// spill point light for the near field, and per-mode colour temperature below.
const flash = new THREE.SpotLight(0xfff1d6, 110, 42, 0.30, 0.45, 1.85);
flash.castShadow = Q.shadows;
if (Q.shadows) {
  flash.shadow.mapSize.set(Q.shadowMap, Q.shadowMap);
  flash.shadow.camera.near = 0.25; flash.shadow.camera.far = 30;
  flash.shadow.bias = -0.0006;
  flash.shadow.normalBias = 0.02; // kills acne on walls at grazing angles
}
scene.add(flash); scene.add(flash.target);
// Near-field spill: warm bounce around the player while the torch is on,
// faint cool self-visibility when it is off (never pitch black at your feet).
const playerGlow = new THREE.PointLight(0x8fa3b8, 0.55, 5.0, 2);
scene.add(playerGlow);
const GLOW_ON = new THREE.Color(0xffd9a0), GLOW_OFF = new THREE.Color(0x8fa3b8);

const audio = new HorrorAudio();
audio.reduceHorror = (() => { try { return localStorage.getItem('horror-reduce') === '1'; } catch { return false; } })();
$('reduce-horror').checked = audio.reduceHorror;
$('reduce-horror').addEventListener('change', (e) => {
  audio.reduceHorror = e.target.checked;
  try { localStorage.setItem('horror-reduce', e.target.checked ? '1' : '0'); } catch {}
});
$('volume').addEventListener('input', (e) => audio.setVolume(e.target.value / 100));

// ---------- game state ----------
const player = L.createPlayer();
const monster = L.createMonster();
const trauma = L.createTrauma();
const pos = { x: world.spawn.x, z: world.spawn.z };
let yaw = world.spawn.yaw, pitch = 0, eyeH = 1.62, bobPhase = 0, stepAcc = 0;
let started = false, paused = false, ended = false, startTime = 0;
let danger = 0, heartTimer = 0, breathTimer = 0, whisperTimer = 14, ambientTimer = 6, entityVoiceTimer = 8;
let spawnTimer = 20, eventTimer = 16, apparitionTimer = 26, apparitionUntil = 0;
let lightsOutUntil = 0, finalChase = false, deathSeq = 0, winSeq = 0;
let route = [], routeTimer = 0, monsterStepAcc = 0, lastRoom = 'reception';
let scripted = { morgue: false, firstKey: false, bathroom: false, office: false, forest: false };
const reduce = () => audio.reduceHorror;
const elapsed = () => (performance.now() - startTime) / 1000;

// ---------- input (input-systems: actions, not raw keys) ----------
const keys = new Set();
const touchMove = { x: 0, y: 0 };
let touchRun = false, touchCrouch = false;
const ACTIONS = {
  KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'run', ShiftRight: 'run', ControlLeft: 'crouch', KeyC: 'crouch',
};
addEventListener('keydown', (e) => {
  if (ACTIONS[e.code]) { keys.add(ACTIONS[e.code]); e.preventDefault(); }
  if (!started || paused || ended) return;
  if (e.code === 'KeyE' || e.code === 'Enter') doInteract();
  if (e.code === 'KeyF') toggleFlash();
  if (e.code === 'KeyG') cycleFlashMode();
});
addEventListener('keyup', (e) => { if (ACTIONS[e.code]) keys.delete(ACTIONS[e.code]); });
addEventListener('contextmenu', (e) => e.preventDefault());

const canvas = $('game');
function lockPointer() {
  if (isTouch || DEMO) return;
  canvas.requestPointerLock?.()?.catch?.(() => {});
}
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && started && !ended && !isTouch && !DEMO && !paused) {
    paused = true; $('pause').classList.remove('hidden');
  }
});
document.addEventListener('mousemove', (e) => {
  if (!document.pointerLockElement || paused || ended) return;
  yaw -= e.movementX * 0.0021;
  pitch = L.clamp(pitch - e.movementY * 0.0021, -1.35, 1.35);
});

// touch: joystick (radial deadzone) + drag-look + buttons
if (isTouch) {
  const joy = $('joystick'), knob = $('joy-knob');
  let joyId = null, lookId = null, lookLast = null;
  joy.addEventListener('touchstart', (e) => { joyId = e.changedTouches[0].identifier; e.preventDefault(); }, { passive: false });
  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) {
        const r = joy.getBoundingClientRect();
        let dx = (t.clientX - (r.left + r.width / 2)) / (r.width / 2);
        let dy = (t.clientY - (r.top + r.height / 2)) / (r.height / 2);
        const dz = L.applyDeadzone(dx, dy, 0.16);
        touchMove.x = dz.x; touchMove.y = dz.y;
        knob.style.transform = `translate(calc(50% + ${dz.x * 38}px), calc(-50% + ${dz.y * 38}px))`;
      } else if (t.identifier === lookId && lookLast) {
        yaw -= (t.clientX - lookLast.x) * 0.0042;
        pitch = L.clamp(pitch - (t.clientY - lookLast.y) * 0.0042, -1.35, 1.35);
        lookLast = { x: t.clientX, y: t.clientY };
      }
    }
    if (started) e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0];
    if (t.clientX > innerWidth * 0.35) { lookId = t.identifier; lookLast = { x: t.clientX, y: t.clientY }; }
  }, { passive: true });
  const endTouch = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) { joyId = null; touchMove.x = touchMove.y = 0; knob.style.transform = 'translate(50%,-50%)'; }
      if (t.identifier === lookId) { lookId = null; lookLast = null; }
    }
  };
  addEventListener('touchend', endTouch); addEventListener('touchcancel', endTouch);
  const bindBtn = (id, fn) => $(id).addEventListener('touchstart', (e) => { e.preventDefault(); fn(e.currentTarget); }, { passive: false });
  bindBtn('btn-interact', () => doInteract());
  let lastFlashTap = 0;
  bindBtn('btn-flash', () => {
    const nowTap = performance.now();
    if (nowTap - lastFlashTap < 380) cycleFlashMode(); else toggleFlash();
    lastFlashTap = nowTap;
  });
  bindBtn('btn-run', (el) => { touchRun = !touchRun; el.classList.toggle('active', touchRun); });
  bindBtn('btn-crouch', (el) => { touchCrouch = !touchCrouch; el.classList.toggle('active', touchCrouch); });
}

// ---------- HUD (game-ui-ux: update on change / throttle) ----------
const hudCache = {};
let crosshairActive = false, hudDanger = false; // cached: no per-frame DOM churn
function setBar(id, v) {
  const r = Math.round(v);
  if (hudCache[id] === r) return;
  hudCache[id] = r;
  const el = $(id); el.style.width = r + '%';
  el.classList.toggle('low', r <= 25);
}
let toastTimer = null;
function toast(text, ms = 4200) {
  const el = $('toast'); el.textContent = text; el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}
function updateObjective() {
  const obj = L.objectiveFor(player);
  $('objective-text').textContent = obj === 'keys'
    ? `🔑 اجمع المفاتيح الثلاثة (${arNum(player.keys)}/٣) — مكتب المدير • المشرحة • مذبح الغابة`
    : '🌲 اهرب! بوابة الهروب في آخر طريق الغابة — وهو قادم…';
  $('c-keys').textContent = `🗝️ ${arNum(player.keys)}/٣`;
  $('c-files').textContent = `🗂️ ${arNum(player.files)}/٥`;
}
const mapCtx = $('minimap').getContext('2d');
function drawMinimap() {
  const c = $('minimap'), ctx = mapCtx, W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H);
  const sx = (x) => ((x + 46) / 92) * W, sz = (z) => ((z + 13) / 83) * H;
  ctx.fillStyle = 'rgba(28,60,40,0.55)';
  ctx.fillRect(sx(-46), sz(13), sx(46) - sx(-46), sz(68) - sz(13)); // forest
  ctx.fillStyle = 'rgba(120,140,125,0.20)';
  for (const r of Object.values(ROOMS)) ctx.fillRect(sx(r.x[0]), sz(r.z[0]), sx(r.x[1]) - sx(r.x[0]), sz(r.z[1]) - sz(r.z[0]));
  ctx.strokeStyle = 'rgba(190,205,190,0.55)'; ctx.lineWidth = 1;
  for (const r of Object.values(ROOMS)) ctx.strokeRect(sx(r.x[0]), sz(r.z[0]), sx(r.x[1]) - sx(r.x[0]), sz(r.z[1]) - sz(r.z[0]));
  ctx.fillStyle = '#c9a227'; ctx.beginPath(); ctx.arc(sx(-30), sz(54), 2.6, 0, 7); ctx.fill(); // shrine
  ctx.fillStyle = player.keys >= 3 ? '#7fe08a' : '#e05a4a';
  ctx.fillRect(sx(-16) - 3, sz(68) - 2, 6, 4); // escape gate
  if (monster.state === 'hunt') { ctx.fillStyle = '#ff3b2e'; ctx.beginPath(); ctx.arc(sx(monster.x), sz(monster.z), 3.4, 0, 7); ctx.fill(); }
  ctx.save();
  ctx.translate(sx(pos.x), sz(pos.z)); ctx.rotate(-yaw);
  ctx.fillStyle = '#f3e9c0';
  ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(3.4, 4); ctx.lineTo(-3.4, 4); ctx.closePath(); ctx.fill();
  ctx.restore();
}

// ---------- interaction ----------
let currentTarget = null;
function findTarget() {
  let best = null, bestD = 2.35;
  const fwdX = -Math.sin(yaw), fwdZ = -Math.cos(yaw);
  const facing = (x, z, d) => d < 0.95 || ((x - pos.x) * fwdX + (z - pos.z) * fwdZ) / (d || 1) > -0.15;
  for (const p of world.pickups) {
    if (p.taken) continue;
    const d = Math.hypot(p.x - pos.x, p.z - pos.z);
    if (d < bestD && facing(p.x, p.z, d)) { best = { type: 'pickup', pickup: p }; bestD = d; }
  }
  for (const door of world.doors) {
    const cx = door.x + door.w / 2, cz = door.z;
    const d = Math.hypot(cx - pos.x, cz - pos.z);
    if (d < bestD && facing(cx, cz, d)) { best = { type: 'door', door }; bestD = d; }
  }
  return best;
}
function toggleFlash() {
  if (!player.flashlightOn && player.battery <= 0) { toast('🔦 البطارية فارغة! ابحث عن بطارية.'); audio.click(); return; }
  player.flashlightOn = !player.flashlightOn;
  audio.click();
}
// Flashlight modes: wide flood / focused beam / strobe — different drain,
// falloff (decay), edge softness (penumbra) and colour temperature per mode.
const FLASH_MODES = [
  { id: 'wide', label: 'نور واسع كبير', angle: 0.72, intensity: 54, distance: 24, penumbra: 0.9, decay: 1.75, color: new THREE.Color(0xffe2b0), drain: 1.35 },
  { id: 'focused', label: 'نور مركز مستقيم', angle: 0.30, intensity: 110, distance: 42, penumbra: 0.45, decay: 1.85, color: new THREE.Color(0xfff1d6), drain: 0.8 },
  { id: 'strobe', label: 'وميض ستروب', angle: 0.55, intensity: 120, distance: 30, penumbra: 0.55, decay: 1.8, color: new THREE.Color(0xeaf2ff), drain: 1.9 },
];
let flashModeIdx = 0; // wide flood default: reads far better on phone/laptop
// Torch state for realistic flicker: damped on/off level (LED ramp + afterglow),
// smoothed aim target (hand lag) and timed sputter dropouts (not per-frame noise).
let flashLevel = 1, sputterUntil = 0, sputterDepth = 0;
const flashAim = new THREE.Vector3(0, 1.4, -9);
flash.target.position.set(pos.x - Math.sin(yaw) * 9, eyeH - 0.25, pos.z - Math.cos(yaw) * 9);
function cycleFlashMode() {
  flashModeIdx = (flashModeIdx + 1) % FLASH_MODES.length;
  if (!player.flashlightOn && player.battery > 0) player.flashlightOn = true;
  audio.click();
  toast(`🔦 وضع الكشاف: ${FLASH_MODES[flashModeIdx].label}`, 2200);
}
const FILE_LORE = [
  '«يوم ١٢: المريض في غرفة ٣ يهمس باسم لم يسمعه أحد… ثم صمتت كل الأجهزة معًا.»',
  '«لا تفتحوا باب المشرحة بعد منتصف الليل. ما بالداخل يعدّ خطواتكم.»',
  '«تقرير: توقفت العملية حين انطفأت الأنوار وسمعنا تنفسًا لا يخص أيًّا منا.»',
  '«سجل الصيدلية: نُقلت المهدئات كلها إلى القبو. المدير يقول: حتى لا يستيقظ.»',
  '«كُتب على المرآة بإصبع مبلل: هو يراك حين تنظر بعيدًا.»',
];
function doInteract() {
  if (!currentTarget || ended) return;
  const t = currentTarget;
  if (t.type === 'pickup') {
    const p = t.pickup; p.taken = true; p.group.visible = false;
    if (p.kind === 'key') {
      L.collectKey(player); monster.aggression = player.keys;
      audio.keyJingle();
      toast(`🗝️ حصلت على ${p.label} (${arNum(player.keys)}/٣)`);
      if (!scripted.firstKey) { scripted.firstKey = true; scareLightsFlicker(); audio.whisper(-0.7, true); }
      if (player.keys >= 3) startFinalChase();
      updateObjective();
    } else if (p.kind === 'file') {
      L.collectFile(player); audio.paperRustle();
      toast(FILE_LORE[Math.min(player.files - 1, FILE_LORE.length - 1)], 5600);
      if (player.files >= 3 && !evidenceCombined) {
        evidenceCombined = true;
        setTimeout(() => toast('🧩 جمعت الأدلة: الكيان يسمع الجري، التماثيل تتحرك حين لا تنظر، ونظرته تسحب عقلك. اكسر نظرك عنه.', 7000), 5800);
      }
      player.sanity = L.clamp(player.sanity - 6, 0, 100);
      updateObjective();
    } else {
      const gained = L.addBattery(player);
      audio.pickup();
      toast(`🔋 بطارية (+${arNum(Math.round(gained))}٪) — الكشاف ${arNum(Math.round(player.battery))}٪`);
      if (!player.flashlightOn && player.battery > 0) player.flashlightOn = true;
    }
  } else if (t.type === 'door') {
    const door = t.door;
    if (door.name === 'forestGate') {
      if (!L.canOpenExit(player)) {
        audio.lockedRattle(); L.addTrauma(trauma, 0.12);
        toast(`🔒 بوابة الهروب مقفلة بثلاثة أقفال… معك ${arNum(player.keys)}/٣ مفاتيح.`);
        return;
      }
      door.target = 1; audio.doorCreak(true);
      winSeq = 0.0001; ended = true;
      return;
    }
    if (door.name === 'exit' && door.target < 0.5) {
      toast('🌲 باب الغابة… مفتاح المذبح وبوابة الهروب بره. لا تتوه بين الشجر.', 4200);
      audio.moan(0.6, false);
    }
    door.target = door.target > 0.5 ? 0 : 1;
    audio.doorCreak(door.target > 0.5);
  }
}

// ---------- scares & events director ----------
function scareLightsFlicker() {
  for (const f of world.flickerLights) f.panicUntil = elapsed() + 1.6;
  audio.lightBuzzDie();
}
function startFinalChase() {
  finalChase = true;
  audio.suddenSilence(reduce() ? 0.7 : 1.5);
  setTimeout(() => { if (!ended) { audio.scream(); L.addTrauma(trauma, 0.55); spawnMonster(true); } }, reduce() ? 800 : 1650);
  toast('⚠️ سمعك… اهرب عبر الغابة إلى بوابة الهروب!', 5000);
}
const DOOR_X = { patient1: -16, patient2: -8, operating: 0, office: 8, morgue: 16, reception: -16, patient3: -8, bathroom: 0, pharmacy: 8, basement: 16 };
function farSpawnPoint() {
  if (pos.z > 13.2) { // forest: spawn between the trees, out of sight
    for (let i = 0; i < 8; i++) {
      const x = L.clamp(pos.x + (Math.random() - 0.5) * 36, -43, 43);
      const z = L.clamp(pos.z + (Math.random() - 0.5) * 36, 15, 66);
      if (Math.hypot(x - pos.x, z - pos.z) > 14) return { x, z };
    }
    return { x: pos.x > 0 ? -38 : 38, z: 60 };
  }
  const candidates = [];
  for (const id of Object.keys(DOOR_X)) {
    const c = roomCenter(id);
    if (Math.hypot(c.x - pos.x, c.z - pos.z) > 13) candidates.push(c);
  }
  candidates.push({ x: pos.x > 0 ? -18.5 : 18.5, z: 0 });
  return candidates[Math.floor(Math.random() * candidates.length)];
}
function spawnMonster(huntNow = false) {
  const p = farSpawnPoint();
  monster.x = p.x; monster.z = p.z;
  monster.state = huntNow ? 'hunt' : 'stalk';
  monster.stalkTimer = reduce() ? 14 : 22;
  monster.loseTimer = 0;
  monsterModel.group.visible = true;
  monsterModel.group.position.set(monster.x, 0, monster.z);
  if (huntNow) audio.growl(0, 0.22);
}
function vanishMonster() {
  monster.state = 'hidden';
  monsterModel.group.visible = false;
  spawnTimer = L.monsterSpawnDelay(player.keys, reduce()) * (0.75 + Math.random() * 0.6);
}
// peripheral apparition: stands at edge of vision, gone when looked at directly
function spawnApparition() {
  const side = Math.random() < 0.5 ? -1 : 1;
  const ang = yaw + side * (0.85 + Math.random() * 0.3); // closer, ~50-65° off-axis
  const dist = 3.4 + Math.random() * 1.8;
  const ax = pos.x - Math.sin(ang) * dist, az = pos.z - Math.cos(ang) * dist;
  if (ax < -19.4 || ax > 19.4 || az < -12.4 || az > 12.4) return;
  if (L.segmentBlocked(pos.x, pos.z, ax, az, world.colliders)) return;
  apparition.group.position.set(ax, 0, az);
  apparition.group.rotation.y = Math.atan2(pos.x - ax, pos.z - az);
  apparition.group.visible = true;
  apparitionUntil = elapsed() + 2.6;
  if (Math.random() < 0.6) audio.whisper(side * 0.9, true);
}
function randomEvent() {
  const roll = Math.random();
  const pan = Math.random() * 2 - 1;
  if (roll < 0.22) { // door slams somewhere
    const closed = world.doors.filter(d => !d.exit && d.target < 0.5);
    const d = closed[Math.floor(Math.random() * closed.length)];
    if (d && Math.hypot(d.x - pos.x, d.z - pos.z) > 5) { d.target = 1; setTimeout(() => { d.target = 0; }, 900); }
    audio.doorSlam(pan * 0.8);
  } else if (roll < 0.42) { // wheelchair rolls by itself
    const wc = world.eventWheelchair;
    wc.userData.rollUntil = elapsed() + 2.4;
    audio.wheelchairSqueak(pan * 0.6);
  } else if (roll < 0.58) { // lights die briefly
    lightsOutUntil = elapsed() + (reduce() ? 1.2 : 2.6);
    audio.lightBuzzDie(); audio.setHum(false);
    setTimeout(() => audio.setHum(true), reduce() ? 1300 : 2700);
  } else if (roll < 0.74) {
    audio.distantClank(pan);
  } else if (roll < 0.88) {
    audio.whisper(pan, Math.random() < 0.4);
  } else {
    audio.childHum(pan * 0.7);
  }
}

// ---------- monster movement: route via doors/corridor ----------
function buildRoute() {
  const mRoom = roomAt(monster.x, monster.z), pRoom = roomAt(pos.x, pos.z);
  if (mRoom === 'forest' || pRoom === 'forest') {
    // open world: route via hospital exit door when crossing inside/outside
    const pts = [];
    if ((mRoom === 'forest') !== (pRoom === 'forest')) pts.push({ x: -16, z: 13.8 }, { x: -16, z: 11.5 });
    pts.push({ x: monster.state === 'search' ? monster.lastSeenX : pos.x, z: monster.state === 'search' ? monster.lastSeenZ : pos.z });
    route = pts;
    return;
  }
  const pts = [];
  const doorPt = (room, inside) => {
    const north = ROOMS[room].z[1] <= -1.8;
    return { x: DOOR_X[room], z: north ? (inside ? -2.7 : 0) : (inside ? 2.7 : 0) };
  };
  if (mRoom !== 'corridor' && mRoom !== pRoom) { pts.push(doorPt(mRoom, true)); pts.push({ x: DOOR_X[mRoom], z: 0 }); }
  if (pRoom !== 'corridor' && mRoom !== pRoom) { pts.push({ x: DOOR_X[pRoom], z: 0 }); pts.push(doorPt(pRoom, true)); }
  pts.push({ x: monster.state === 'search' ? monster.lastSeenX : pos.x, z: monster.state === 'search' ? monster.lastSeenZ : pos.z });
  route = pts;
}
function moveMonster(dt) {
  if (monster.speed <= 0) return;
  routeTimer -= dt;
  if (routeTimer <= 0) { buildRoute(); routeTimer = monster.state === 'hunt' ? 0.45 : 1.1; }
  while (route.length && Math.hypot(route[0].x - monster.x, route[0].z - monster.z) < 0.55) route.shift();
  const target = route[0] || pos;
  const dx = target.x - monster.x, dz = target.z - monster.z;
  const d = Math.hypot(dx, dz) || 1;
  monster.x += (dx / d) * monster.speed * dt;
  monster.z += (dz / d) * monster.speed * dt;
  const solved = L.collideCircle(monster, 0.34, world.colliders);
  monster.x = solved.x; monster.z = solved.z;
  monsterModel.group.position.set(monster.x, 0, monster.z);
  const targetYaw = Math.atan2(dx, dz);
  let dy = targetYaw - monsterModel.group.rotation.y;
  while (dy > Math.PI) dy -= Math.PI * 2;
  while (dy < -Math.PI) dy += Math.PI * 2;
  monsterModel.group.rotation.y += dy * Math.min(1, dt * 6);
  // it opens doors it passes — hear it coming
  for (const door of world.doors) {
    if (door.exit || door.target > 0.5) continue;
    if (Math.hypot(door.x + door.w / 2 - monster.x, door.z - monster.z) < 1.15) {
      door.target = 1; audio.doorCreak(true);
    }
  }
  monsterStepAcc += monster.speed * dt;
  if (monsterStepAcc > 1.5) {
    monsterStepAcc = 0;
    const dist = Math.hypot(pos.x - monster.x, pos.z - monster.z);
    if (dist < 17) audio.monsterStep(L.clamp((monster.x - pos.x) / 8, -1, 1), L.clamp(0.34 - dist * 0.018, 0.02, 0.3));
  }
}

// ---------- start / end ----------
function startGame() {
  audio.init();
  audio.setVolume($('volume').value / 100);
  $('menu').classList.add('hidden');
  $('hud').classList.remove('hidden');
  if (isTouch) $('touch-ui').classList.remove('hidden');
  started = true; startTime = performance.now();
  updateObjective();
  lockPointer();
  toast('🔦 ابحث عن المفاتيح الثلاثة… ولا تدع الكيان يراك.', 5200);
  setTimeout(() => { if (started && !ended) audio.distantClank(-0.8); }, 6000);
}
$('start-btn').addEventListener('click', startGame);
canvas.addEventListener('click', () => { if (started && !paused && !ended) lockPointer(); });
$('resume-btn').addEventListener('click', () => { paused = false; $('pause').classList.add('hidden'); lockPointer(); });
$('restart-btn').addEventListener('click', () => location.reload());
$('again-btn').addEventListener('click', () => location.reload());

function endScreen(won) {
  const mins = Math.floor(elapsed() / 60), secs = Math.floor(elapsed() % 60);
  $('end-title').textContent = won ? '🌅 نجوت… هذه المرة' : '💀 أمسك بك الكيان';
  $('end-text').textContent = won
    ? 'انفتح الباب على فجرٍ رمادي. خلفك، أُغلق باب المستشفى وحده… وسمِعتَ همسًا يقول اسمك.'
    : 'آخر ما رأيتَه وجهًا لا يجب أن يوجد. صار للمستشفى مريضٌ جديد… أنت.';
  $('end-stats').innerHTML =
    `الوقت: ${arNum(mins)}:${arNum(String(secs).padStart(2, '0'))} • المفاتيح: ${arNum(player.keys)}/٣ • الملفات: ${arNum(player.files)}/٥<br>` +
    `الصحة: ${arNum(Math.round(player.hp))}٪ • العقل: ${arNum(Math.round(player.sanity))}٪ • بطاريات استُخدمت: ${arNum(player.batteriesUsed)}`;
  $('end').classList.remove('hidden');
  $('touch-ui').classList.add('hidden');
  document.exitPointerLock?.();
}

// death jumpscare: face fills the screen, scream, shake, black
function die() {
  if (ended) return;
  ended = true; deathSeq = 0.0001;
  const fx = pos.x - Math.sin(yaw) * 0.78, fz = pos.z - Math.cos(yaw) * 0.78;
  monster.x = fx; monster.z = fz;
  monsterModel.group.visible = true;
  monsterModel.group.position.set(fx, -0.55, fz); // face level with camera, lunges in
  monsterModel.group.rotation.y = Math.atan2(pos.x - fx, pos.z - fz);
  audio.scream(); audio.sting(true);
  L.addTrauma(trauma, 1);
  $('damage-flash').style.opacity = 1;
  if (navigator.vibrate) navigator.vibrate(reduce() ? 120 : [90, 40, 220]);
}

// ---------- post-processing: ONE extra pass, medium/high only ----------
// Scene renders linear-HDR into a HalfFloat target (MSAA via `samples`, since
// the canvas AA no longer applies), then a single fullscreen-triangle shader
// does distortion + chromatic aberration (3 taps) + grade + vignette + grain
// + ACES tonemap + sRGB. That replaces the DOM vignette/grain (hidden via
// body.post-on) and saves their compositing cost. Low quality, a missing
// float-buffer extension path, context loss, or any render error → direct
// rendering with the DOM overlays, exactly as before.
const post = { enabled: false, target: null, scene: null, camera: null, uniforms: null, distress: 0, _size: new THREE.Vector2() };
function setPostEnabled(on) {
  post.enabled = on;
  document.body.classList.toggle('post-on', on);
  // DOM grain only when post is off AND the quality tier allows it (low: never).
  $('grain').style.display = (!on && Q.grain) ? '' : 'none';
}
function resizePost() {
  if (!post.target) return;
  const size = renderer.getDrawingBufferSize(post._size); // honours pixelRatio + dynamic resolution
  const w = Math.max(1, Math.floor(size.x)), h = Math.max(1, Math.floor(size.y));
  if (post.target.width !== w || post.target.height !== h) post.target.setSize(w, h);
  post.uniforms.uResolution.value.set(w, h);
}
if (qualityName !== 'low') {
  try {
    const canHalfFloat = !!renderer.extensions?.has?.('EXT_color_buffer_float');
    post.target = new THREE.WebGLRenderTarget(2, 2, {
      type: canHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: qualityName === 'high' ? 4 : 2,
      depthBuffer: true, stencilBuffer: false,
    });
    post.target.texture.minFilter = THREE.LinearFilter;
    post.target.texture.magFilter = THREE.LinearFilter;
    post.target.texture.generateMipmaps = false;
    post.uniforms = {
      tDiffuse: { value: post.target.texture },
      uTime: { value: 0 }, uResolution: { value: new THREE.Vector2(2, 2) },
      uVignette: { value: 0.62 }, uGrain: { value: 0.03 }, uAberration: { value: 0.001 },
      uDistort: { value: 0 }, uDesat: { value: 0.08 },
      uDanger: { value: 0 }, uExposure: { value: renderer.toneMappingExposure },
    };
    const postMat = new THREE.ShaderMaterial({
      uniforms: post.uniforms, depthTest: false, depthWrite: false,
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse;
        uniform vec2 uResolution;
        uniform float uTime, uVignette, uGrain, uAberration, uDistort, uDesat, uDanger, uExposure;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        void main() {
          float aspect = uResolution.x / max(uResolution.y, 1.0);
          vec2 centered = vUv - 0.5; centered.x *= aspect;
          float r2 = dot(centered, centered);
          // Sanity/danger breathing distortion: edges pull inward as it pulses.
          vec2 uv = clamp(0.5 + (vUv - 0.5) * (1.0 - uDistort * (0.35 + r2)), 0.001, 0.999);
          // Chromatic aberration, only toward the edges.
          vec2 ca = (vUv - 0.5) * (uAberration * (0.25 + r2 * 2.2));
          vec3 col;
          col.r = texture2D(tDiffuse, clamp(uv + ca, 0.001, 0.999)).r;
          col.g = texture2D(tDiffuse, uv).g;
          col.b = texture2D(tDiffuse, clamp(uv - ca, 0.001, 0.999)).b;
          col = max(col, 0.0);
          float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(col, vec3(lum), uDesat);                       // dread drains colour
          col += vec3(0.004, 0.010, 0.012) * (1.0 - smoothstep(0.0, 0.35, lum)); // cold lifted blacks
          float vig = smoothstep(0.16, 0.92, r2 * 1.5);            // cinematic vignette
          col *= 1.0 - uVignette * vig;
          col = mix(col, col * vec3(1.3, 0.5, 0.45) + vec3(0.014, 0.0, 0.0), uDanger * vig * 0.5);
          // Animated film grain, stepped at 24fps, strongest in the shadows.
          float frame = floor(uTime * 24.0);
          float n = hash(gl_FragCoord.xy + vec2(frame * 17.31, frame * 29.17));
          col += (n - 0.5) * uGrain * (0.35 + 0.65 * (1.0 - smoothstep(0.0, 0.6, lum)));
          col = aces(col * uExposure);                             // scene RT is linear, no tonemap yet
          col = mix(12.92 * col, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col)); // linear→sRGB
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const quad = new THREE.Mesh(tri, postMat);
    quad.frustumCulled = false;
    post.scene = new THREE.Scene();
    post.scene.add(quad);
    post.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    resizePost();
    setPostEnabled(true);
  } catch (e) {
    post.target = null;
    setPostEnabled(false); // direct rendering fallback
  }
} else {
  setPostEnabled(false);
}
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (post.enabled) setPostEnabled(false); });
canvas.addEventListener('webglcontextrestored', () => { if (post.target) { resizePost(); setPostEnabled(true); } });

function renderFrame(t, dt) {
  if (!post.enabled) { renderer.render(scene, camera); return; }
  // Distress drives distortion/aberration/desaturation: low sanity, entity
  // proximity (danger), gaze-pull and trauma — smoothed so nothing pops.
  const sanityDistress = L.clamp((55 - player.sanity) / 55, 0, 1);
  const target = deathSeq > 0 ? 1
    : Math.max(sanityDistress, danger * 0.85, gazePull * 0.7, trauma.value * 0.6);
  post.distress = L.damp(post.distress, target, 3, dt);
  const d = post.distress, calm = reduce() ? 0.45 : 1;
  const pulse = d * d * Math.pow(Math.max(0, Math.sin(t * (3.6 + d * 4.5))), 3); // heartbeat-ish
  const u = post.uniforms;
  u.uTime.value = t;
  u.uExposure.value = renderer.toneMappingExposure;
  u.uVignette.value = 0.60 + danger * 0.16 + pulse * 0.14 * calm;
  u.uGrain.value = ((qualityName === 'high' ? 0.032 : 0.027) + d * 0.045) * calm;
  u.uAberration.value = (0.0009 + d * 0.0045 + trauma.value * 0.003) * calm;
  u.uDistort.value = (d * 0.030 + pulse * 0.022) * calm;
  u.uDesat.value = 0.08 + d * 0.42 * calm;
  u.uDanger.value = danger;
  try {
    renderer.setRenderTarget(post.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(post.scene, post.camera);
  } catch (e) {
    renderer.setRenderTarget(null);
    setPostEnabled(false); // never let post take the game down with it
    renderer.render(scene, camera);
  }
}

// ---------- per-frame ----------
const clock = new THREE.Clock();
let fpsEMA = 60, fpsCheckTimer = 2, mapTimer = 0;

function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  // dynamic resolution (performance-optimization: hold frame budget on old laptops)
  if (dt > 0) fpsEMA = fpsEMA * 0.95 + (1 / dt) * 0.05;
  fpsCheckTimer -= dt;
  if (fpsCheckTimer <= 0 && started && !ended) {
    fpsCheckTimer = 2.2;
    const next = L.nextPixelRatio(pixelRatio, fpsEMA, Math.min(devicePixelRatio || 1, Q.pixelRatio));
    if (next !== pixelRatio) { pixelRatio = next; renderer.setPixelRatio(pixelRatio); resizePost(); }
  }

  // flickering ceiling lights + lights-out events
  const now = started ? elapsed() : t;
  const lightsOut = now < lightsOutUntil;
  for (const f of world.flickerLights) {
    let v = 1;
    const panic = f.panicUntil && now < f.panicUntil;
    if (lightsOut) v = 0;
    else if (panic || f.flicker > 0) {
      const n = Math.sin(t * 47 + f.seed) * Math.sin(t * 13.7 + f.seed * 2) * Math.sin(t * 3.1 + f.seed);
      const threshold = panic ? 0.1 : 1 - f.flicker * 0.55;
      v = n > threshold ? (Math.random() < 0.5 ? 0.08 : 0.5) : 1;
      if (!panic && Math.random() < 0.004 * f.flicker) v = 0.05;
    }
    f.light.intensity = f.base * v;
    f.tube.material.emissiveIntensity = 1.7 * v;
    f.on = v > 0.4;
  }
  // pickup idle animation
  for (const p of world.pickups) {
    if (p.taken) continue;
    p.group.position.y = p.baseY + Math.sin(t * 2.2 + p.x) * 0.035;
    p.group.rotation.y += dt * 1.6;
  }
  // doors swing (exp-damped)
  for (const door of world.doors) {
    door.open = L.damp(door.open, door.target, 3.2, dt);
    door.pivot.rotation.y = door.ry - door.open * 1.85;
  }
  // self-rolling wheelchair event
  const wc = world.eventWheelchair;
  if (wc.userData.rollUntil && now < wc.userData.rollUntil) {
    wc.position.x -= dt * 0.85; wc.rotation.y += dt * 0.22;
  }

  if (started && !paused) {
    if (deathSeq > 0) {
      deathSeq += dt;
      animateMonster(monsterModel, t, 3, true);
      // lunge: face rushes from 0.78m to 0.34m while shaking violently
      const lunge = Math.min(1, deathSeq / 0.28);
      const dist = 0.78 - lunge * lunge * 0.44;
      monsterModel.group.position.set(
        pos.x - Math.sin(yaw) * dist + Math.sin(deathSeq * 55) * 0.03,
        -0.55 + lunge * 0.10 + Math.sin(deathSeq * 47) * 0.025,
        pos.z - Math.cos(yaw) * dist + Math.cos(deathSeq * 61) * 0.03,
      );
      monsterModel.group.rotation.y = Math.atan2(pos.x - monsterModel.group.position.x, pos.z - monsterModel.group.position.z);
      if (deathSeq > 1.15) { $('fade-black').style.opacity = 1; }
      if (deathSeq > 1.9 && deathSeq < 99) { deathSeq = 99; endScreen(false); }
    } else if (winSeq > 0) {
      winSeq += dt;
      $('fade-black').style.opacity = Math.min(1, winSeq * 0.8);
      if (winSeq > 1.6 && winSeq < 99) { winSeq = 99; player.escaped = true; endScreen(true); }
    } else if (!ended) {
      updateGame(dt, t);
    }
  }

  // camera: bob, strafe tilt, trauma shake, sanity wobble (camera-systems + game-feel)
  const shake = L.tickTrauma(trauma, dt);
  const shakeX = shake * 0.055 * Math.sin(t * 71.3), shakeY = shake * 0.05 * Math.cos(t * 83.7);
  const sanityWobble = player.sanity < 45 ? (45 - player.sanity) / 45 : 0;
  camera.position.set(
    pos.x + shakeX + Math.sin(t * 0.9) * sanityWobble * 0.03,
    eyeH + Math.abs(Math.sin(bobPhase)) * bobAmp + shakeY,
    pos.z + shake * 0.04 * Math.sin(t * 64.1),
  );
  camera.rotation.order = 'YXZ';
  camera.rotation.y = yaw + shake * 0.03 * Math.sin(t * 59.3);
  camera.rotation.x = pitch + shake * 0.035 * Math.cos(t * 67.9) + Math.sin(t * 1.7) * sanityWobble * 0.012;
  camera.rotation.z = strafeTilt + shake * 0.02 * Math.sin(t * 77.7);
  const targetFov = 74 + (player.running ? 6 : 0) + sanityWobble * Math.sin(t * 2.3) * 2.5;
  if (Math.abs(camera.fov - targetFov) > 0.05) { camera.fov = L.damp(camera.fov, targetFov, 6, dt); camera.updateProjectionMatrix(); }

  // Flashlight: hand-held sway + aim lag, damped mode transitions, LED ramp,
  // and timed sputter dropouts near the entity / on a dying battery.
  const sway = Math.sin(bobPhase) * bobAmp * 0.55 + Math.sin(t * 1.35) * 0.006; // walk + breathing
  const fx = pos.x - Math.sin(yaw) * 0.18 + Math.cos(yaw) * sway;
  const fz = pos.z - Math.cos(yaw) * 0.18 - Math.sin(yaw) * sway;
  flash.position.set(fx, eyeH - 0.14 + Math.abs(Math.sin(bobPhase)) * bobAmp * 0.35, fz);
  const lookDist = 9;
  flashAim.set(
    pos.x - Math.sin(yaw) * Math.cos(pitch) * lookDist,
    eyeH + Math.sin(pitch) * lookDist - 0.25,
    pos.z - Math.cos(yaw) * Math.cos(pitch) * lookDist,
  );
  // Aim trails the view a beat behind (hand, not a headlamp bolted to the skull).
  flash.target.position.x = L.damp(flash.target.position.x, flashAim.x, 14, dt);
  flash.target.position.y = L.damp(flash.target.position.y, flashAim.y, 14, dt);
  flash.target.position.z = L.damp(flash.target.position.z, flashAim.z, 14, dt);
  const fm = FLASH_MODES[flashModeIdx];
  flash.angle = L.damp(flash.angle, fm.angle, 10, dt);
  flash.distance = L.damp(flash.distance, fm.distance, 10, dt);
  flash.penumbra = L.damp(flash.penumbra, fm.penumbra, 10, dt);
  flash.decay = L.damp(flash.decay, fm.decay, 10, dt);
  flash.color.lerp(fm.color, 1 - Math.exp(-10 * dt));
  flashLevel = L.damp(flashLevel, player.flashlightOn ? 1 : 0, player.flashlightOn ? 22 : 12, dt);
  let flashI = fm.intensity * flashLevel;
  if (flashLevel > 0.01) {
    flashI *= 1 + 0.014 * Math.sin(t * 47.3) + 0.010 * Math.sin(t * 31.7); // driver hum, barely-there
    if (fm.id === 'strobe') {
      const rate = reduce() ? 3.2 : 6.5, floor = reduce() ? 0.18 : 0.03;
      const wave = 0.5 + 0.5 * Math.sin(t * rate * Math.PI * 2);
      flashI *= floor + (1 - floor) * L.clamp((wave - 0.42) / 0.16, 0, 1); // soft-edged pulses
    }
    // Sputter: rare short dropouts, likelier near the entity or on low battery.
    const sputterChance = (danger > 0.45 ? (danger - 0.4) * (reduce() ? 0.9 : 2.2) : 0)
      + (player.battery < 18 ? (18 - player.battery) / 18 * 1.6 : 0);
    if (t >= sputterUntil && Math.random() < sputterChance * dt) {
      sputterUntil = t + 0.05 + Math.random() * 0.11;
      sputterDepth = 0.08 + Math.random() * 0.3;
    }
    if (t < sputterUntil) flashI *= sputterDepth;
    if (player.battery < 25) { // dying battery: overall sag + slow breathing
      const k = player.battery / 25;
      flashI *= (0.42 + 0.58 * k) * (0.92 + 0.08 * Math.sin(t * 7.3) * (1 - k));
    }
  }
  flash.intensity = flashI;
  playerGlow.position.set(pos.x, eyeH - 0.1, pos.z);
  playerGlow.color.lerp(flashLevel > 0.5 ? GLOW_ON : GLOW_OFF, 1 - Math.exp(-8 * dt));
  playerGlow.intensity = L.damp(playerGlow.intensity, flashLevel > 0.05 ? 2.1 * flashLevel : 0.55, 8, dt);

  // forest fog is thinner so moon/trees read; hospital fog stays suffocating
  const targetFog = pos.z > 13.2 ? 0.013 : (qualityName === 'low' ? 0.045 : 0.034);
  scene.fog.density = L.damp(scene.fog.density, targetFog, 1.2, dt);
  renderFrame(t, dt); // post pass on medium/high, direct render on low/fallback
}

let bobAmp = 0, strafeTilt = 0;
function updateGame(dt, t) {
  const now = elapsed();
  updateCeilingEntity(dt, t);
  // movement input → world direction
  let ix = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0) + touchMove.x;
  let iy = (keys.has('fwd') ? 1 : 0) - (keys.has('back') ? 1 : 0) - touchMove.y;
  const len = Math.hypot(ix, iy);
  if (len > 1) { ix /= len; iy /= len; }
  const moving = len > 0.12;
  player.crouching = keys.has('crouch') || touchCrouch;
  const wantsRun = keys.has('run') || touchRun;
  L.tickStamina(player, dt, wantsRun, moving);
  const speed = player.crouching ? 1.45 : player.running ? 5.25 : 3.15;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const vx = (-sin * iy + cos * ix) * speed;
  const vz = (-cos * iy - sin * ix) * speed;
  pos.x += vx * dt; pos.z += vz * dt;
  const boxes = world.colliders.concat(world.doors.map(doorCollider).filter(Boolean));
  const solved = L.collideCircle(pos, 0.34, boxes);
  const bounded = L.clampWorldBounds(solved); // doorway-aware: forest is reachable
  pos.x = bounded.x; pos.z = bounded.z;
  eyeH = L.damp(eyeH, player.crouching ? 1.08 : 1.62, 9, dt);
  strafeTilt = L.damp(strafeTilt, -ix * 0.016, 8, dt);
  bobAmp = L.damp(bobAmp, moving ? (player.running ? 0.052 : player.crouching ? 0.014 : 0.034) : 0, 7, dt);
  if (moving) {
    bobPhase += dt * speed * 1.85;
    stepAcc += speed * dt;
    const stride = player.running ? 2.5 : player.crouching ? 1.5 : 1.95;
    if (stepAcc > stride) { stepAcc = 0; audio.footstep(player.running, player.crouching); }
  }

  // resources
  L.tickBattery(player, dt, (100 / 150) * FLASH_MODES[flashModeIdx].drain);
  const mDist = monster.state === 'hidden' ? Infinity : Math.hypot(monster.x - pos.x, monster.z - pos.z);
  const lit = player.flashlightOn || world.flickerLights.some(f => f.on && Math.hypot(f.light.position.x - pos.x, f.light.position.z - pos.z) < 6.5);
  L.tickSanity(player, dt, { lit, monsterDist: mDist, reduceHorror: reduce() });
  if (player.sanity <= 0) { player.hp = Math.max(1, player.hp - dt * 2.2); if (Math.random() < dt * 0.25) audio.whisper(Math.random() * 2 - 1, true); }

  // room name + scripted room scares
  const room = roomAt(pos.x, pos.z);
  if (room !== lastRoom) {
    lastRoom = room;
    $('room-name').textContent = room === 'forest' ? '🌲 الغابة المظلمة' : ROOMS[room].name;
    if (room === 'forest' && !scripted.forest) {
      scripted.forest = true;
      audio.suddenSilence(reduce() ? 0.5 : 1.1);
      setTimeout(() => { if (!ended) { audio.owl?.(-0.7); audio.moan(0.8, false); } }, 1300);
      toast('🌲 الغابة… عيون بين الشجر. المذبح غرب الطريق، والبوابة في آخره.', 5200);
    }
    if (room === 'morgue' && !scripted.morgue) {
      scripted.morgue = true;
      audio.suddenSilence(reduce() ? 0.6 : 1.4);
      setTimeout(() => { if (!ended) { audio.doorSlam(-0.5); scareLightsFlicker(); L.addTrauma(trauma, 0.3); } }, reduce() ? 700 : 1500);
    }
    if (room === 'bathroom' && !scripted.bathroom) {
      scripted.bathroom = true;
      setTimeout(() => { if (!ended) { audio.drip(0.6); audio.whisper(0.85, true); } }, 900);
    }
    if (room === 'office' && !scripted.office) {
      scripted.office = true;
      setTimeout(() => { if (!ended) audio.childHum(-0.6); }, 1200);
    }
  }

  // interaction prompt
  currentTarget = findTarget();
  const prompt = $('interact');
  if (currentTarget) {
    const label = currentTarget.type === 'pickup'
      ? `✋ خذ ${currentTarget.pickup.label}`
      : currentTarget.door.name === 'forestGate'
        ? (L.canOpenExit(player) ? '🌲 افتح بوابة الهروب واهرب!' : `🔒 بوابة الهروب — تحتاج ٣ مفاتيح (${arNum(player.keys)}/٣)`)
        : currentTarget.door.name === 'exit'
          ? (currentTarget.door.target > 0.5 ? '🚪 أغلق باب الغابة' : '🌲 افتح باب الغابة')
        : currentTarget.door.target > 0.5 ? '🚪 أغلق الباب' : '🚪 افتح الباب';
    if (prompt.textContent !== label) prompt.textContent = (isTouch ? '' : '[E] ') + label;
    prompt.classList.remove('hidden');
  } else prompt.classList.add('hidden');
  if (!!currentTarget !== crosshairActive) {
    crosshairActive = !!currentTarget;
    $('crosshair').classList.toggle('active', crosshairActive);
  }

  // ---- monster director ----
  if (monster.state === 'hidden' && !finalChase) {
    spawnTimer -= dt;
    if (spawnTimer <= 0 && now > 12) spawnMonster(false);
  }
  if (monster.state !== 'hidden') {
    const losBoxes = world.colliders.concat(world.doors.map(doorCollider).filter(Boolean));
    const blocked = L.segmentBlocked(monster.x, monster.z, pos.x, pos.z, losBoxes);
    const toPlayer = Math.atan2(pos.x - monster.x, pos.z - monster.z);
    let facing = toPlayer - monsterModel.group.rotation.y;
    while (facing > Math.PI) facing -= Math.PI * 2;
    while (facing < -Math.PI) facing += Math.PI * 2;
    const canSee = !blocked && mDist < 17 && (Math.abs(facing) < 1.85 || mDist < 4.2);
    const heard = mDist < L.noiseRadius(player, moving) && !blocked || mDist < L.noiseRadius(player, moving) * 0.45;
    const wasState = monster.state;
    const res = DEMO ? { changed: false } : L.tickMonster(monster, dt, { dist: mDist, canSee, heardNoise: heard, px: pos.x, pz: pos.z });
    if (res.changed) {
      if (res.to === 'hunt' && wasState !== 'hunt') {
        audio.growl(L.clamp((monster.x - pos.x) / 8, -1, 1), 0.2);
        L.addTrauma(trauma, 0.28);
        if (navigator.vibrate) navigator.vibrate(60);
      }
      if (res.to === 'attack') {
        const dmg = reduce() ? 22 : 34;
        audio.sting(false); L.addTrauma(trauma, 0.85);
        $('damage-flash').style.opacity = 0.95;
        setTimeout(() => { if (deathSeq === 0) $('damage-flash').style.opacity = 0; }, 260);
        if (navigator.vibrate) navigator.vibrate([70, 30, 140]);
        // knockback away from entity
        const kx = pos.x - monster.x, kz = pos.z - monster.z, kd = Math.hypot(kx, kz) || 1;
        pos.x += (kx / kd) * 1.1; pos.z += (kz / kd) * 1.1;
        if (L.damagePlayer(player, dmg) || player.hp <= 0) { die(); return; }
        toast('💔 ضربك الكيان واختفى… صحتك تنزف.', 3000);
      }
      if (res.to === 'hidden') vanishMonster();
    }
    // stalk: if player stares at it with flashlight, it melts away (then returns angrier)
    if (monster.state === 'stalk' && !blocked && mDist < 13) {
      const lookAng = Math.atan2(monster.x - pos.x, monster.z - pos.z);
      let lookDiff = lookAng - (Math.PI - yaw); // camera forward in atan2(x,z) space
      while (lookDiff > Math.PI) lookDiff -= Math.PI * 2;
      while (lookDiff < -Math.PI) lookDiff += Math.PI * 2;
      if (Math.abs(lookDiff) < 0.35 && player.flashlightOn) {
        monster.stalkTimer -= dt * 2.6;
        if (monster.stalkTimer <= 0) { audio.whisper(0, true); }
      }
    }
    moveMonster(dt);
    animateMonster(monsterModel, t, monster.speed, monster.state === 'hunt' || monster.state === 'attack');
    if (entityMixer) {
      const wantRun = monster.state === 'hunt' || monster.state === 'attack' || monster.speed > 2.2;
      const want = wantRun && entityRun ? 'run' : 'walk';
      if (want !== entityAnimState) {
        const from = entityAnimState === 'run' ? entityRun : entityWalk;
        const to = want === 'run' ? entityRun : entityWalk;
        if (to) { to.reset().fadeIn(0.25).play(); from?.fadeOut(0.25); entityAnimState = want; }
      }
      const act = entityAnimState === 'run' ? entityRun : entityWalk;
      if (act) act.timeScale = L.clamp(monster.speed / (entityAnimState === 'run' ? 3.4 : 1.35), 0.35, 1.7);
      entityMixer.update(dt);
    }
  }

  // danger → heartbeat / breath / overlays
  const targetDanger = monster.state === 'hunt' ? L.clamp(1.15 - mDist / 16, 0.35, 1)
    : monster.state !== 'hidden' ? L.clamp(0.75 - mDist / 22, 0.12, 0.7)
    : (100 - player.sanity) / 220;
  danger = L.damp(danger, targetDanger, 2.4, dt);
  heartTimer -= dt;
  if (heartTimer <= 0 && danger > 0.16) {
    audio.heartbeat(danger);
    heartTimer = 60 / L.heartbeatBpm(danger);
    if (danger > 0.72 && navigator.vibrate) navigator.vibrate(28);
  }
  breathTimer -= dt;
  if (breathTimer <= 0) {
    const intensity = L.clamp(danger * 0.85 + (player.running ? 0.45 : 0) + (100 - player.stamina) / 260, 0.08, 1);
    audio.breath(intensity);
    breathTimer = 3.4 - intensity * 1.7;
  }
  $('sanity-pulse').style.opacity = player.sanity < 50
    ? ((50 - player.sanity) / 50) * (0.55 + 0.3 * Math.sin(t * (2 + danger * 3))) : 0;
  if (!post.enabled) $('vignette').style.opacity = 0.82 + danger * 0.18; // shader owns it otherwise
  const dangerNow = danger > 0.62;
  if (dangerNow !== hudDanger) { hudDanger = dangerNow; document.body.classList.toggle('danger', hudDanger); }

  // ambient director: whispers, drips, random events, apparitions
  whisperTimer -= dt;
  if (whisperTimer <= 0) {
    audio.whisper(Math.random() * 2 - 1, player.sanity < 45);
    whisperTimer = (reduce() ? 26 : 15) + Math.random() * 18 - (100 - player.sanity) * 0.07;
  }
  // entity voice proximity: breathing / moaning / whispering grows as it nears
  entityVoiceTimer -= dt;
  if (entityVoiceTimer <= 0) {
    if (monster.state !== 'hidden' && mDist < 15) {
      const pan = L.clamp((monster.x - pos.x) / 7, -1, 1);
      const closeness = L.clamp(1 - mDist / 15, 0.1, 1);
      const roll = Math.random();
      if (mDist < 6 && roll < 0.45) audio.entityBreath(pan, 0.05 + closeness * 0.16);
      else if (roll < 0.72) audio.moan(pan, mDist < 8);
      else audio.whisper(pan, mDist < 7);
      entityVoiceTimer = (reduce() ? 11 : 6.5) - closeness * 3.5 + Math.random() * 3;
    } else {
      if (Math.random() < 0.4) audio.moan(Math.random() * 2 - 1, false); // somewhere in the building
      entityVoiceTimer = 13 + Math.random() * 12;
    }
  }
  ambientTimer -= dt;
  if (ambientTimer <= 0) {
    if (Math.random() < 0.55) audio.drip(Math.random() * 2 - 1);
    else audio.distantClank(Math.random() * 2 - 1);
    ambientTimer = 5 + Math.random() * 9;
  }
  eventTimer -= dt;
  if (eventTimer <= 0) {
    if (monster.state !== 'hunt') randomEvent();
    eventTimer = (reduce() ? 34 : 19) + Math.random() * 16;
  }
  apparitionTimer -= dt;
  if (apparitionTimer <= 0) {
    if (monster.state === 'hidden' && !reduce()) spawnApparition();
    else if (monster.state === 'hidden' && Math.random() < 0.4) spawnApparition();
    apparitionTimer = (reduce() ? 55 : 30) + Math.random() * 26;
  }
  if (apparition.group.visible) {
    animateMonster(apparition, t, 0, false);
    const ax = apparition.group.position.x, az = apparition.group.position.z;
    const lookAng = Math.atan2(ax - pos.x, az - pos.z);
    let lookDiff = lookAng - (Math.PI - yaw);
    while (lookDiff > Math.PI) lookDiff -= Math.PI * 2;
    while (lookDiff < -Math.PI) lookDiff += Math.PI * 2;
    if (Math.abs(lookDiff) < 0.42 || now > apparitionUntil) {
      apparition.group.visible = false;
      if (Math.abs(lookDiff) < 0.42) { L.addTrauma(trauma, 0.16); player.sanity = L.clamp(player.sanity - 3, 0, 100); }
    }
  }

  // ---- weeping statues: move only when unobserved / light dead ----
  for (const st of statues) {
    const dx = pos.x - st.x, dz = pos.z - st.z, dist = Math.hypot(dx, dz);
    st.model.group.position.set(st.x, 0, st.z);
    st.model.group.rotation.y = Math.atan2(dx, dz);
    if (!DEMO && dist < 26 && dist > 1.15) {
      let d = Math.atan2(st.x - pos.x, st.z - pos.z) - (Math.PI - yaw);
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      const observed = Math.abs(d) < 0.62 && player.flashlightOn && player.battery > 0;
      if (!observed) {
        const sp = (reduce() ? 0.55 : 0.95) + player.keys * 0.22;
        st.x += (dx / dist) * sp * dt; st.z += (dz / dist) * sp * dt;
        if (!st.warned && dist < 9) { st.warned = true; audio.branchSnap(0.4); toast('🗿 التمثال اقترب… لا ترفع عينك عنه.', 3600); }
      }
    }
    if (!DEMO && dist <= 1.15 && monster.state !== 'attack') {
      audio.scream(); L.addTrauma(trauma, 0.8);
      if (navigator.vibrate) navigator.vibrate([90, 40, 180]);
      const kd = dist || 1; pos.x += (dx / kd) * 2.2; pos.z += (dz / kd) * 2.2;
      st.x = st.homeX; st.z = st.homeZ; st.warned = false;
      if (L.damagePlayer(player, reduce() ? 14 : 24) || player.hp <= 0) { die(); return; }
      toast('🗿 التمثال لمسك! ابعد ولا تغمض عينك.', 3600);
    }
  }
  // ---- gaze pull (Akron idea): staring at the entity drags your mind ----
  if (monster.state !== 'hidden' && mDist < 12) {
    let d = Math.atan2(monster.x - pos.x, monster.z - pos.z) - (Math.PI - yaw);
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) < 0.28) {
      gazePull = Math.min(1, gazePull + dt * 0.45);
      player.sanity = L.clamp(player.sanity - dt * (reduce() ? 2.2 : 4.5) * gazePull, 0, 100);
      yaw += Math.sin(t * 1.7) * dt * 0.05 * gazePull; // involuntary drift toward it
      if (gazePull > 0.75 && Math.random() < dt * 0.5) audio.whisper(0, true);
    } else gazePull = Math.max(0, gazePull - dt * 0.8);
  } else gazePull = Math.max(0, gazePull - dt * 0.8);

  // ---- hauntings director: eyes in darkness, shadows, hand, momentary face ----
  const lookDiffTo = (x, z) => {
    let d = Math.atan2(x - pos.x, z - pos.z) - (Math.PI - yaw);
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  };
  const hauntEvents = updateHauntings(haunt, { now, t, px: pos.x, pz: pos.z, yaw, flashlightOn: player.flashlightOn, lookDiffTo });
  if (hauntEvents.includes('eyesVanish')) { player.sanity = L.clamp(player.sanity - 2.5, 0, 100); }
  hauntTimer -= dt;
  if (hauntTimer <= 0 && monster.state !== 'hunt') {
    const inForest = pos.z > 13.2;
    const roll = Math.random();
    const losBoxes = world.colliders;
    const blockedFn = (x1, z1, x2, z2) => L.segmentBlocked(x1, z1, x2, z2, losBoxes);
    if (roll < 0.34) { // white eyes
      if (placeEyes(haunt.whiteEyes, pos.x, pos.z, yaw, now, blockedFn)) audio.whisper(Math.random() * 2 - 1, false);
    } else if (roll < 0.58) { // red eyes — closer, worse
      if (placeEyes(haunt.redEyes, pos.x, pos.z, yaw, now, blockedFn)) {
        haunt.redEyes.group.position.y = 1.9 + Math.random() * 0.5;
        audio.moan(Math.random() * 2 - 1, true);
        L.addTrauma(trauma, 0.10);
      }
    } else if (roll < 0.72) { // shadow crosses ahead
      const dir = Math.random() < 0.5 ? 1 : -1;
      const aheadX = pos.x - Math.sin(yaw) * 7, aheadZ = pos.z - Math.cos(yaw) * 7;
      const perpX = Math.cos(yaw), perpZ = -Math.sin(yaw);
      haunt.shadow.position.set(aheadX - perpX * 6 * dir, 0, aheadZ - perpZ * 6 * dir);
      haunt.shadow.visible = true;
      haunt.shadowAnim = { start: now, dur: 1.5, x0: aheadX - perpX * 6 * dir, x1: aheadX + perpX * 6 * dir, z: aheadZ + perpZ * 6 * dir };
      // shadow travels in x only in hauntings.js; rotate group to face travel handled there
      audio.branchSnap(dir * 0.7);
      player.sanity = L.clamp(player.sanity - 3, 0, 100);
    } else if (roll < 0.86) { // pale hand slides on nearest door / tree line
      const door = world.doors.reduce((best, d) => {
        const dist = Math.hypot(d.x - pos.x, d.z - pos.z);
        return dist < (best?.dist ?? 99) ? { d, dist } : best;
      }, null);
      if (door && door.dist < 12) {
        haunt.hand.position.set(door.d.x + door.d.w / 2, 1.75, door.d.z + (pos.z > door.d.z ? 0.14 : -0.14));
        haunt.hand.rotation.y = pos.z > door.d.z ? 0 : Math.PI;
        haunt.hand.visible = true;
        haunt.handAnim = { start: now, dur: 2.3, x: haunt.hand.position.x, y: 1.75, z: haunt.hand.position.z };
        audio.doorCreak(false);
      } else if (inForest) {
        haunt.hand.position.set(pos.x - Math.sin(yaw + 0.7) * 3.2, 1.8, pos.z - Math.cos(yaw + 0.7) * 3.2);
        haunt.hand.rotation.y = Math.atan2(pos.x - haunt.hand.position.x, pos.z - haunt.hand.position.z);
        haunt.hand.visible = true;
        haunt.handAnim = { start: now, dur: 2.3, x: haunt.hand.position.x, y: 1.8, z: haunt.hand.position.z };
        audio.branchSnap(0.6);
      }
    } else { // momentary face at edge of vision
      const side = Math.random() < 0.5 ? -1 : 1;
      const ang = yaw + side * (0.75 + Math.random() * 0.3);
      const fx2 = pos.x - Math.sin(ang) * 2.6, fz2 = pos.z - Math.cos(ang) * 2.6;
      haunt.face.position.set(fx2, 1.78, fz2);
      haunt.face.rotation.set(0.1, Math.atan2(pos.x - fx2, pos.z - fz2), 0.45);
      haunt.face.visible = true;
      haunt.faceUntil = now + (reduce() ? 0.45 : 0.8);
      audio.whisper(side * 0.95, true);
      L.addTrauma(trauma, 0.14);
      player.sanity = L.clamp(player.sanity - 4, 0, 100);
    }
    hauntTimer = (reduce() ? 30 : 15) + Math.random() * 14 - player.keys * 2;
  }
  // rare face-in-face: entity suddenly above/in your face, scream, gone
  faceInFaceTimer -= dt;
  if (faceInFaceTimer <= 0 && monster.state === 'hidden' && now > 45 && !finalChase) {
    const above = Math.random() < 0.5;
    const fx3 = pos.x - Math.sin(yaw) * 0.55, fz3 = pos.z - Math.cos(yaw) * 0.55;
    apparition.group.position.set(fx3, above ? 0.55 : -0.45, fz3);
    apparition.group.rotation.y = Math.atan2(pos.x - fx3, pos.z - fz3);
    apparition.group.visible = true;
    faceInFaceUntil = now + (reduce() ? 0.45 : 0.75);
    audio.scream(); audio.sting(false);
    L.addTrauma(trauma, reduce() ? 0.45 : 0.85);
    player.sanity = L.clamp(player.sanity - (reduce() ? 5 : 10), 0, 100);
    if (navigator.vibrate) navigator.vibrate([80, 30, 160]);
    faceInFaceTimer = (reduce() ? 150 : 85) + Math.random() * 70;
  }
  if (faceInFaceUntil && now > faceInFaceUntil) {
    faceInFaceUntil = 0;
    apparition.group.visible = false;
    audio.suddenSilence(reduce() ? 0.5 : 1.0);
  }
  if (faceInFaceUntil) animateMonster(apparition, t, 3, true);
  // forest ambience
  if (pos.z > 13.2 && Math.random() < dt * 0.05) {
    const r = Math.random(), pan = Math.random() * 2 - 1;
    if (r < 0.35) audio.owl(pan); else if (r < 0.55) audio.windGust(pan);
    else if (r < 0.72) audio.branchSnap(pan); else if (r < 0.86) audio.wolfHowl(pan);
    else audio.moan(pan, false);
  }
  // effigies sway
  if (world.effigies) world.effigies.forEach((eff, i) => {
    eff.rotation.z = Math.sin(t * 0.9 + i * 1.7) * 0.13;
    eff.rotation.x = Math.cos(t * 0.7 + i * 2.3) * 0.09;
  });

  // HUD
  setBar('bar-hp', player.hp); setBar('bar-sanity', player.sanity);
  setBar('bar-stamina', player.stamina); setBar('bar-battery', player.battery);
  mapTimer -= dt;
  if (mapTimer <= 0) { mapTimer = 0.14; drawMinimap(); }
}

function onResize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(pixelRatio); // re-assert: dynamic resolution owns this value
  renderer.setSize(innerWidth, innerHeight);
  resizePost(); // render target + shader resolution follow the drawing buffer
}
addEventListener('resize', onResize);
addEventListener('orientationchange', () => setTimeout(onResize, 60));

// ---------- boot / demo scenes for screenshots ----------
window.__boot?.(88, 'الكيان يستيقظ…');
function applyDemo(sceneName) {
  $('loading').style.display = 'none';
  if (sceneName === 'menu') return;
  startGame();
  if (sceneName === 'corridor') {
    pos.x = -11; pos.z = 0; yaw = -Math.PI / 2; pitch = -0.02; // look down corridor (+x)
    monster.x = 2.5; monster.z = -0.4; monster.state = 'stalk'; monster.stalkTimer = 999;
    monsterModel.group.visible = true;
    monsterModel.group.position.set(monster.x, 0, monster.z);
    monsterModel.group.rotation.y = Math.atan2(pos.x - monster.x, pos.z - monster.z);
    player.keys = 1; updateObjective();
  } else if (sceneName === 'morgue') {
    pos.x = 16; pos.z = -3.4; yaw = 0; pitch = -0.05;
    player.keys = 2; updateObjective();
  } else if (sceneName === 'entity') {
    // close-up portrait: entity hunting, 2.1m ahead, face lit by flashlight
    pos.x = -5.2; pos.z = 0; yaw = -Math.PI / 2; pitch = 0.22;
    monster.x = -1.8; monster.z = -0.15; monster.state = 'hunt'; monster.speed = 3.6; monster.stalkTimer = 999;
    flashModeIdx = 0; // wide flood so the whole figure reads
    monsterModel.group.visible = true;
    monsterModel.group.position.set(monster.x, 0, monster.z);
    monsterModel.group.rotation.y = Math.atan2(pos.x - monster.x, pos.z - monster.z);
    danger = 0.9;
    player.keys = 2; updateObjective();
  } else if (sceneName === 'forest') {
    pos.x = -16; pos.z = 30; yaw = Math.PI; pitch = -0.08; flashModeIdx = 0; // look down path into forest (+z)
    monster.x = -21; monster.z = 44; monster.state = 'stalk'; monster.stalkTimer = 999;
    monsterModel.group.visible = true;
    monsterModel.group.position.set(monster.x, 0, monster.z);
    monsterModel.group.rotation.y = Math.atan2(pos.x - monster.x, pos.z - monster.z);
    placeEyes(haunt.whiteEyes, pos.x, pos.z, yaw, elapsed(), () => false);
    placeEyes(haunt.redEyes, pos.x, pos.z, yaw, elapsed(), () => false);
    player.keys = 2; updateObjective();
  } else if (sceneName === 'ceiling') {
    pos.x = -8; pos.z = 0; yaw = -Math.PI / 2; pitch = 0.55; flashModeIdx = 0;
    ceilingTimer = 0.01;
    player.keys = 1; updateObjective();
  } else if (sceneName === 'reception') {
    pos.x = -16; pos.z = 9.2; yaw = Math.PI; pitch = -0.04; // facing forest exit door
  }
  window.__demoReady = true;
}
requestAnimationFrame(() => {
  window.__boot?.(100, 'جاهز');
  $('loading').style.display = 'none';
  const btn = $('start-btn');
  btn.disabled = false; btn.textContent = '🔦 ادخل المستشفى';
  if (DEMO) applyDemo(DEMO);
});
tick();
window.__game = { player, monster, pos, scene, renderer, qualityName, get yaw() { return yaw; }, get postEnabled() { return post.enabled; } };
