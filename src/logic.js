// Pure game logic — no DOM, no three.js. Unit-tested in tests/logic.test.mjs.
// Skills applied: input-systems (radial deadzone), level-design (gating graph),
// survival-crafting (resource management), game-feel (trauma shake decay).

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
// Frame-rate independent exponential smoothing (camera-systems skill).
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));

// ---------- Input (input-systems: radial deadzone, capped diagonal) ----------
export function applyDeadzone(x, y, dz = 0.18) {
  const len = Math.hypot(x, y);
  if (len < dz) return { x: 0, y: 0, mag: 0 };
  const scaled = Math.min(1, (len - dz) / (1 - dz));
  return { x: (x / len) * scaled, y: (y / len) * scaled, mag: scaled };
}

// ---------- Player resources (survival-crafting: scarce resources) ----------
export function createPlayer() {
  return {
    hp: 100, sanity: 100, stamina: 100, battery: 100,
    flashlightOn: true, crouching: false, running: false, exhausted: false,
    keys: 0, files: 0, batteriesUsed: 0, dead: false, escaped: false,
  };
}

export function tickBattery(p, dt, drainPerSec = 100 / 150) { // ~2.5 min per charge
  if (p.flashlightOn && p.battery > 0) {
    p.battery = Math.max(0, p.battery - drainPerSec * dt);
    if (p.battery === 0) p.flashlightOn = false;
  }
  return p.battery;
}
export function addBattery(p, amount = 55) {
  const before = p.battery;
  p.battery = clamp(p.battery + amount, 0, 100);
  p.batteriesUsed++;
  return p.battery - before;
}

// sanity: drains in darkness & near the entity, recovers in light / safety.
export function tickSanity(p, dt, { lit = false, monsterDist = Infinity, reduceHorror = false } = {}) {
  let rate = 0;
  if (!lit) rate -= 1.15;                       // darkness
  if (monsterDist < 14) rate -= (14 - monsterDist) * 0.55; // proximity dread
  if (lit && monsterDist > 16) rate += 2.4;     // recovery
  if (reduceHorror) rate = rate < 0 ? rate * 0.45 : rate * 1.6;
  p.sanity = clamp(p.sanity + rate * dt, 0, 100);
  return p.sanity;
}

// stamina: sprint drains, exhaustion locks sprint until recovered.
export function tickStamina(p, dt, wantsRun, moving) {
  p.running = !!(wantsRun && moving && !p.crouching && !p.exhausted && p.stamina > 0);
  if (p.running) {
    p.stamina = Math.max(0, p.stamina - 17 * dt);
    if (p.stamina === 0) p.exhausted = true;
  } else {
    p.stamina = Math.min(100, p.stamina + (moving ? 8 : 13) * dt);
    if (p.exhausted && p.stamina > 32) p.exhausted = false;
  }
  return p.running;
}

export function damagePlayer(p, amount) {
  p.hp = clamp(p.hp - amount, 0, 100);
  p.sanity = clamp(p.sanity - amount * 0.7, 0, 100);
  if (p.hp <= 0) p.dead = true;
  return p.dead;
}

// ---------- Quests / gating (level-design: keys gate the exit) ----------
export const KEYS_NEEDED = 3;
export function objectiveFor(p) {
  if (p.escaped) return 'escaped';
  if (p.keys < KEYS_NEEDED) return 'keys';
  return 'exit';
}
export function canOpenExit(p) { return p.keys >= KEYS_NEEDED; }
export function collectKey(p) { p.keys = Math.min(KEYS_NEEDED, p.keys + 1); return p.keys; }
export function collectFile(p) { p.files++; return p.files; }

// Reachability check over the room graph (level-design gating validation).
export function exitReachable(rooms, start, goal, heldKeys) {
  const seen = new Set([start]); const q = [start];
  while (q.length) {
    const r = q.shift();
    if (r === goal) return heldKeys >= KEYS_NEEDED;
    for (const n of rooms[r]?.links ?? []) {
      if (!seen.has(n)) { seen.add(n); q.push(n); }
    }
  }
  return false;
}

// ---------- Noise model: crouch = quiet, run = loud ----------
export function noiseRadius(p, moving) {
  if (!moving) return 1.5;
  if (p.crouching) return 3.2;
  if (p.running) return 17;
  return 8;
}

// ---------- Monster AI state machine ----------
export const MonsterState = Object.freeze({
  HIDDEN: 'hidden', STALK: 'stalk', HUNT: 'hunt', SEARCH: 'search', ATTACK: 'attack', VANISH: 'vanish',
});

export function createMonster() {
  return {
    state: MonsterState.HIDDEN, x: 0, z: 0, speed: 0,
    lastSeenX: 0, lastSeenZ: 0, loseTimer: 0, attackCooldown: 0,
    stalkTimer: 0, aggression: 0, // rises with each key collected
  };
}

// senses: {dist, canSee, heardNoise, flashlightOnPlayer}
export function tickMonster(m, dt, senses) {
  const { dist, canSee, heardNoise } = senses;
  m.attackCooldown = Math.max(0, m.attackCooldown - dt);
  const prev = m.state;
  switch (m.state) {
    case MonsterState.HIDDEN:
      m.speed = 0;
      break;
    case MonsterState.STALK:
      m.speed = 1.1;
      m.stalkTimer -= dt;
      if (canSee && dist < 11) m.state = MonsterState.HUNT;
      else if (heardNoise && dist < 9) m.state = MonsterState.HUNT;
      else if (m.stalkTimer <= 0) m.state = MonsterState.VANISH;
      break;
    case MonsterState.HUNT:
      m.speed = 3.55 + m.aggression * 0.45; // fast chase; player sprint ~5.2, walk 3.1
      if (canSee || heardNoise) { m.loseTimer = 0; m.lastSeenX = senses.px; m.lastSeenZ = senses.pz; }
      else { m.loseTimer += dt; if (m.loseTimer > 4.5) m.state = MonsterState.SEARCH; }
      if (dist < 1.45 && m.attackCooldown <= 0) m.state = MonsterState.ATTACK;
      break;
    case MonsterState.SEARCH:
      m.speed = 2.1;
      if (canSee || heardNoise) m.state = MonsterState.HUNT;
      else { m.loseTimer += dt; if (m.loseTimer > 9) m.state = MonsterState.VANISH; }
      break;
    case MonsterState.ATTACK:
      m.speed = 0;
      m.attackCooldown = 2.6;
      m.state = MonsterState.VANISH; // strikes, then melts away — dread, not a brawl
      break;
    case MonsterState.VANISH:
      m.speed = 0;
      m.state = MonsterState.HIDDEN;
      break;
  }
  // speed always reflects the state we ended the tick in
  m.speed = { hidden: 0, stalk: 1.1, hunt: 3.55 + m.aggression * 0.45, search: 2.1, attack: 0, vanish: 0 }[m.state];
  return { from: prev, to: m.state, changed: prev !== m.state };
}

export function monsterSpawnDelay(keys, reduceHorror) {
  const base = 26 - keys * 5;               // angrier after each key
  return Math.max(7, reduceHorror ? base * 1.9 : base);
}

// ---------- Collision: circle vs AABB list, axis-separated resolve ----------
export function collideCircle(pos, radius, boxes) {
  const out = { x: pos.x, z: pos.z };
  for (const b of boxes) {
    const nx = clamp(out.x, b.minX, b.maxX);
    const nz = clamp(out.z, b.minZ, b.maxZ);
    const dx = out.x - nx, dz = out.z - nz;
    const d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        out.x = nx + (dx / d) * radius;
        out.z = nz + (dz / d) * radius;
      } else {
        // centre inside box: push out along smallest penetration
        const pl = out.x - b.minX, pr = b.maxX - out.x, pt = out.z - b.minZ, pb = b.maxZ - out.z;
        const m = Math.min(pl, pr, pt, pb);
        if (m === pl) out.x = b.minX - radius;
        else if (m === pr) out.x = b.maxX + radius;
        else if (m === pt) out.z = b.minZ - radius;
        else out.z = b.maxZ + radius;
      }
    }
  }
  return out;
}

// Line of sight: segment vs AABB (slab test).
export function segmentBlocked(x1, z1, x2, z2, boxes) {
  for (const b of boxes) {
    if (segmentHitsBox(x1, z1, x2, z2, b)) return true;
  }
  return false;
}
function segmentHitsBox(x1, z1, x2, z2, b) {
  const dx = x2 - x1, dz = z2 - z1;
  let tmin = 0.02, tmax = 0.98; // ignore endpoints (standing against a wall)
  if (Math.abs(dx) < 1e-9) { if (x1 < b.minX || x1 > b.maxX) return false; }
  else {
    let t1 = (b.minX - x1) / dx, t2 = (b.maxX - x1) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  if (Math.abs(dz) < 1e-9) { if (z1 < b.minZ || z1 > b.maxZ) return false; }
  else {
    let t1 = (b.minZ - z1) / dz, t2 = (b.maxZ - z1) / dz;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  return true;
}

// ---------- Game feel: trauma shake (decays, shake = trauma^2) ----------
export function createTrauma() { return { value: 0 }; }
export function addTrauma(t, amount) { t.value = clamp(t.value + amount, 0, 1); return t.value; }
export function tickTrauma(t, dt) {
  t.value = Math.max(0, t.value - dt * 1.15);
  return t.value * t.value;
}

// ---------- Quality selection (performance-optimization: budget first) ----------
export function pickQuality({ isMobile = false, cores = 8, memoryGB = 8, dpr = 1 } = {}) {
  if (isMobile || cores <= 4 || memoryGB <= 4) return 'low';
  return 'medium'; // never default to high — old laptops must not hang
}
export const QUALITY = {
  low:    { pixelRatio: 1,    shadows: false, shadowMap: 0,    fogFar: 26, lights: 3, grain: false, propDetail: 0 },
  medium: { pixelRatio: 1.25, shadows: true,  shadowMap: 1024, fogFar: 34, lights: 6, grain: true,  propDetail: 1 },
  high:   { pixelRatio: 1.75, shadows: true,  shadowMap: 2048, fogFar: 42, lights: 9, grain: true,  propDetail: 2 },
};

// Dynamic resolution: step pixel ratio down when FPS sags, up when headroom.
export function nextPixelRatio(current, fps, cap) {
  if (fps < 26 && current > 0.7) return Math.max(0.7, +(current - 0.15).toFixed(2));
  if (fps > 57 && current < cap) return Math.min(cap, +(current + 0.1).toFixed(2));
  return current;
}

// Heartbeat rate from danger 0..1 → bpm.
export function heartbeatBpm(danger) { return Math.round(58 + clamp(danger, 0, 1) * 92); }

// World bounds with a real doorway: hospital z<=13, forest z>=13, and the
// reception exit gap (x -16.75..-15.25) is the only crossing. The old inline
// clamp required jumping z 12.55 -> 13.2 in one frame, so the forest was
// unreachable; this allows walking through the gap frame by frame.
export function clampWorldBounds(pos) {
  const inGap = pos.x > -17.15 && pos.x < -14.85;
  if (pos.z > 13.2) return { x: clamp(pos.x, -45, 45), z: clamp(pos.z, 13.2, 67.6) };
  if (pos.z > 12.55 && inGap) return { x: clamp(pos.x, -16.55, -15.45), z: Math.min(pos.z, 67.6) };
  return { x: clamp(pos.x, -19.55, 19.55), z: clamp(pos.z, -12.55, 12.55) };
}
