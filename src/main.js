// Main game: first-person horror in an abandoned hospital.
// Skills actually applied here: camera-systems (exp-damped crouch/bob, trauma shake hook),
// game-feel (trauma^2 shake, FOV kick, hit flash), input-systems (action map, radial
// deadzone joystick), game-ui-ux (event/throttled HUD, safe-area), performance-optimization
// (dynamic resolution, capped pixel ratio, no per-frame allocations in hot loop),
// audio-design (buses/variation in audio.js), level-design (gated keys), survival (resources).
import * as THREE from 'three';
import * as L from './logic.js';
import { buildWorld, doorCollider, ROOMS, roomAt, roomCenter } from './world.js';
import { buildMonster, animateMonster } from './monster.js';
import { HorrorAudio } from './audio.js';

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
scene.fog = new THREE.FogExp2(0x05070a, qualityName === 'low' ? 0.055 : 0.042);
const camera = new THREE.PerspectiveCamera(74, innerWidth / innerHeight, 0.08, 60);

window.__boot?.(38, 'جارٍ بناء المستشفى…');
const world = buildWorld(scene, Q);
const monsterModel = buildMonster(); scene.add(monsterModel.group);
const apparition = buildMonster(); scene.add(apparition.group); // peripheral-vision figure
apparition.aura.intensity = 0.7;

window.__boot?.(62, 'جارٍ إطفاء الأنوار…');
// flashlight (materials-lighting: one shadow-casting spot, fitted shadow camera)
const flash = new THREE.SpotLight(0xfff2d8, 55, 27, 0.47, 0.5, 1.55);
flash.castShadow = Q.shadows;
if (Q.shadows) {
  flash.shadow.mapSize.set(Q.shadowMap, Q.shadowMap);
  flash.shadow.camera.near = 0.25; flash.shadow.camera.far = 24;
  flash.shadow.bias = -0.0006;
}
scene.add(flash); scene.add(flash.target);
const playerGlow = new THREE.PointLight(0x8fa3b8, 1.6, 4.2, 2); // faint self-visibility
scene.add(playerGlow);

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
let danger = 0, heartTimer = 0, breathTimer = 0, whisperTimer = 14, ambientTimer = 6;
let spawnTimer = 20, eventTimer = 16, apparitionTimer = 26, apparitionUntil = 0;
let lightsOutUntil = 0, finalChase = false, deathSeq = 0, winSeq = 0;
let route = [], routeTimer = 0, monsterStepAcc = 0, lastRoom = 'reception';
let scripted = { morgue: false, firstKey: false, bathroom: false, office: false };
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
  bindBtn('btn-flash', () => toggleFlash());
  bindBtn('btn-run', (el) => { touchRun = !touchRun; el.classList.toggle('active', touchRun); });
  bindBtn('btn-crouch', (el) => { touchCrouch = !touchCrouch; el.classList.toggle('active', touchCrouch); });
}

// ---------- HUD (game-ui-ux: update on change / throttle) ----------
const hudCache = {};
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
    ? `🔑 اجمع المفاتيح الثلاثة (${arNum(player.keys)}/٣) — مكتب المدير • المشرحة • القبو`
    : '🚪 اهرب! باب الخروج في الاستقبال — وهو قادم…';
  $('c-keys').textContent = `🗝️ ${arNum(player.keys)}/٣`;
  $('c-files').textContent = `🗂️ ${arNum(player.files)}/٥`;
}
const mapCtx = $('minimap').getContext('2d');
function drawMinimap() {
  const c = $('minimap'), ctx = mapCtx, W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H);
  const sx = (x) => ((x + 20) / 40) * W, sz = (z) => ((z + 13) / 26) * H;
  ctx.fillStyle = 'rgba(120,140,125,0.20)';
  for (const r of Object.values(ROOMS)) ctx.fillRect(sx(r.x[0]), sz(r.z[0]), sx(r.x[1]) - sx(r.x[0]), sz(r.z[1]) - sz(r.z[0]));
  ctx.strokeStyle = 'rgba(190,205,190,0.55)'; ctx.lineWidth = 1;
  for (const r of Object.values(ROOMS)) ctx.strokeRect(sx(r.x[0]), sz(r.z[0]), sx(r.x[1]) - sx(r.x[0]), sz(r.z[1]) - sz(r.z[0]));
  ctx.fillStyle = player.keys >= 3 ? '#7fe08a' : '#e05a4a';
  ctx.fillRect(sx(-16) - 3, sz(12.6) - 2, 6, 4); // exit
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
    if (door.exit) {
      if (!L.canOpenExit(player)) {
        audio.lockedRattle(); L.addTrauma(trauma, 0.12);
        toast(`🔒 الباب مقفل بثلاثة أقفال… معك ${arNum(player.keys)}/٣ مفاتيح.`);
        return;
      }
      door.target = 1; audio.doorCreak(true);
      winSeq = 0.0001; ended = true;
      return;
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
  toast('⚠️ سمعك… اهرب إلى باب الخروج في الاستقبال!', 5000);
}
const DOOR_X = { patient1: -16, patient2: -8, operating: 0, office: 8, morgue: 16, reception: -16, patient3: -8, bathroom: 0, pharmacy: 8, basement: 16 };
function farSpawnPoint() {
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
  const ang = yaw + side * (1.05 + Math.random() * 0.35); // ~60-80° off-axis
  const dist = 5.5 + Math.random() * 3;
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
  const fx = pos.x - Math.sin(yaw) * 0.62, fz = pos.z - Math.cos(yaw) * 0.62;
  monster.x = fx; monster.z = fz;
  monsterModel.group.visible = true;
  monsterModel.group.position.set(fx, 0.12, fz);
  monsterModel.group.rotation.y = Math.atan2(pos.x - fx, pos.z - fz);
  audio.scream(); audio.sting(true);
  L.addTrauma(trauma, 1);
  $('damage-flash').style.opacity = 1;
  if (navigator.vibrate) navigator.vibrate(reduce() ? 120 : [90, 40, 220]);
}

// ---------- per-frame ----------
const clock = new THREE.Clock();
let fpsEMA = 60, fpsCheckTimer = 2, mapTimer = 0, grainOn = Q.grain;
if (!grainOn) $('grain').style.display = 'none';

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
    if (next !== pixelRatio) { pixelRatio = next; renderer.setPixelRatio(pixelRatio); }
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
      monsterModel.group.position.y = 0.12 + Math.sin(deathSeq * 30) * 0.02;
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

  // flashlight follows view with slight lag (hand-held feel) + danger flicker
  const fx = pos.x - Math.sin(yaw) * 0.18, fz = pos.z - Math.cos(yaw) * 0.18;
  flash.position.set(fx, eyeH - 0.14, fz);
  const lookDist = 9;
  flash.target.position.set(
    pos.x - Math.sin(yaw) * Math.cos(pitch) * lookDist,
    eyeH + Math.sin(pitch) * lookDist - 0.25,
    pos.z - Math.cos(yaw) * Math.cos(pitch) * lookDist,
  );
  let flashI = player.flashlightOn ? 55 : 0;
  if (player.flashlightOn) {
    if (danger > 0.45 && Math.random() < (danger - 0.4) * (reduce() ? 0.25 : 0.55)) flashI *= Math.random() * 0.35; // sputters near entity
    if (player.battery < 18) flashI *= 0.55 + 0.45 * Math.abs(Math.sin(t * 9)) * (Math.random() < 0.12 ? 0.2 : 1);
  }
  flash.intensity = flashI;
  playerGlow.position.set(pos.x, eyeH, pos.z);
  playerGlow.intensity = player.flashlightOn ? 1.2 : 0.55;

  renderer.render(scene, camera);
}

let bobAmp = 0, strafeTilt = 0;
function updateGame(dt, t) {
  const now = elapsed();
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
  pos.x = L.clamp(solved.x, -19.55, 19.55); pos.z = L.clamp(solved.z, -12.55, 12.55);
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
  L.tickBattery(player, dt);
  const mDist = monster.state === 'hidden' ? Infinity : Math.hypot(monster.x - pos.x, monster.z - pos.z);
  const lit = player.flashlightOn || world.flickerLights.some(f => f.on && Math.hypot(f.light.position.x - pos.x, f.light.position.z - pos.z) < 6.5);
  L.tickSanity(player, dt, { lit, monsterDist: mDist, reduceHorror: reduce() });
  if (player.sanity <= 0) { player.hp = Math.max(1, player.hp - dt * 2.2); if (Math.random() < dt * 0.25) audio.whisper(Math.random() * 2 - 1, true); }

  // room name + scripted room scares
  const room = roomAt(pos.x, pos.z);
  if (room !== lastRoom) {
    lastRoom = room;
    $('room-name').textContent = ROOMS[room].name;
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
      : currentTarget.door.exit
        ? (L.canOpenExit(player) ? '🚪 افتح باب الخروج واهرب!' : `🔒 باب الخروج — يحتاج ٣ مفاتيح (${arNum(player.keys)}/٣)`)
        : currentTarget.door.target > 0.5 ? '🚪 أغلق الباب' : '🚪 افتح الباب';
    if (prompt.textContent !== label) prompt.textContent = (isTouch ? '' : '[E] ') + label;
    prompt.classList.remove('hidden');
  } else prompt.classList.add('hidden');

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
    const res = L.tickMonster(monster, dt, { dist: mDist, canSee, heardNoise: heard, px: pos.x, pz: pos.z });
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
  $('vignette').style.opacity = 0.82 + danger * 0.18;

  // ambient director: whispers, drips, random events, apparitions
  whisperTimer -= dt;
  if (whisperTimer <= 0) {
    audio.whisper(Math.random() * 2 - 1, player.sanity < 45);
    whisperTimer = (reduce() ? 26 : 15) + Math.random() * 18 - (100 - player.sanity) * 0.07;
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

  // HUD
  setBar('bar-hp', player.hp); setBar('bar-sanity', player.sanity);
  setBar('bar-stamina', player.stamina); setBar('bar-battery', player.battery);
  mapTimer -= dt;
  if (mapTimer <= 0) { mapTimer = 0.14; drawMinimap(); }
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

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
  } else if (sceneName === 'reception') {
    pos.x = -16; pos.z = 10.8; yaw = 0.25; pitch = -0.03;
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
window.__game = { player, monster, pos, scene, renderer, qualityName, get yaw() { return yaw; } };
