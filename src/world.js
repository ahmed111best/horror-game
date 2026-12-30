// Abandoned hospital world: procedural canvas textures, rooms/corridors,
// props, doors, flickering lights. Built for an old laptop: shared geometries,
// shared materials, few real lights, no post-processing.
// Skills: threejs-scene-setup, threejs-materials-lighting (PBR + fitted lights),
// level-design (room graph, gated exit), performance-optimization (shared assets).
import * as THREE from 'three';

export const WALL_H = 3.2;
// Room graph (level-design gating): exit in reception, gated by 3 keys.
export const ROOMS = {
  reception: { name: 'الاستقبال', x: [-20, -12], z: [1.8, 13], links: ['corridor'] },
  patient3:  { name: 'غرفة مرضى ٣', x: [-12, -4], z: [1.8, 13], links: ['corridor'] },
  bathroom:  { name: 'الحمّامات', x: [-4, 4], z: [1.8, 13], links: ['corridor'] },
  pharmacy:  { name: 'الصيدلية', x: [4, 12], z: [1.8, 13], links: ['corridor'] },
  basement:  { name: 'القبو', x: [12, 20], z: [1.8, 13], links: ['corridor'] },
  patient1:  { name: 'غرفة مرضى ١', x: [-20, -12], z: [-13, -1.8], links: ['corridor'] },
  patient2:  { name: 'غرفة مرضى ٢', x: [-12, -4], z: [-13, -1.8], links: ['corridor'] },
  operating: { name: 'غرفة العمليات', x: [-4, 4], z: [-13, -1.8], links: ['corridor'] },
  office:    { name: 'مكتب المدير', x: [4, 12], z: [-13, -1.8], links: ['corridor'] },
  morgue:    { name: 'المشرحة', x: [12, 20], z: [-13, -1.8], links: ['corridor'] },
  corridor:  { name: 'الممر', x: [-20, 20], z: [-1.8, 1.8], links: Object.keys({ reception: 1, patient3: 1, bathroom: 1, pharmacy: 1, basement: 1, patient1: 1, patient2: 1, operating: 1, office: 1, morgue: 1 }) },
};
export function roomAt(x, z) {
  if (z > 13.2) return 'forest';
  for (const [id, r] of Object.entries(ROOMS)) {
    if (x >= r.x[0] && x <= r.x[1] && z >= r.z[0] && z <= r.z[1]) return id;
  }
  return 'corridor';
}
export const roomCenter = (id) => { const r = ROOMS[id]; return { x: (r.x[0] + r.x[1]) / 2, z: (r.z[0] + r.z[1]) / 2 }; };

// ---------- procedural textures ----------
function canvasTex(size, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}
const rnd = (a, b) => a + Math.random() * (b - a);
function grime(ctx, s, n, alpha) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = rnd(8, 70);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dark = Math.random() < 0.75;
    g.addColorStop(0, dark ? `rgba(18,20,16,${alpha * Math.random()})` : `rgba(120,115,95,${alpha * 0.7 * Math.random()})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
}
function streaks(ctx, s, n) {
  for (let i = 0; i < n; i++) {
    const x = Math.random() * s, y = Math.random() * s * 0.5, len = rnd(40, s * 0.7);
    const g = ctx.createLinearGradient(x, y, x, y + len);
    g.addColorStop(0, `rgba(30,32,24,${rnd(0.12, 0.4)})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x, y, rnd(2, 9), len);
  }
}
function cracks(ctx, s, n) {
  ctx.strokeStyle = 'rgba(25,25,22,0.55)'; ctx.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    let x = Math.random() * s, y = Math.random() * s * 0.6;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let j = 0; j < 7; j++) { x += rnd(-16, 16); y += rnd(6, 30); ctx.lineTo(x, y); }
    ctx.stroke();
  }
}
export function makeTextures() {
  const wall = canvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#4c554c'; ctx.fillRect(0, 0, s, s);            // sickly pale green plaster
    for (let i = 0; i < 2600; i++) { ctx.fillStyle = `rgba(${rnd(90, 150)|0},${rnd(95, 150)|0},${rnd(80, 125)|0},0.16)`; ctx.fillRect(Math.random() * s, Math.random() * s, 3, 3); }
    // lower tile band (hospital wainscot)
    const bandY = s * 0.62;
    ctx.fillStyle = '#2e3d36'; ctx.fillRect(0, bandY, s, s - bandY);
    ctx.strokeStyle = 'rgba(20,26,22,0.8)'; ctx.lineWidth = 2;
    for (let x = 0; x <= s; x += 64) { ctx.beginPath(); ctx.moveTo(x, bandY); ctx.lineTo(x, s); ctx.stroke(); }
    for (let y = bandY; y <= s; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke(); }
    ctx.fillStyle = 'rgba(35,42,36,0.9)'; ctx.fillRect(0, bandY - 5, s, 6);
    grime(ctx, s, 70, 0.55); streaks(ctx, s, 46); cracks(ctx, s, 14);
    // peeling paint patches
    for (let i = 0; i < 10; i++) { ctx.fillStyle = 'rgba(105,100,88,0.85)'; ctx.beginPath(); ctx.ellipse(Math.random() * s, Math.random() * s * 0.6, rnd(8, 34), rnd(5, 18), Math.random() * 3, 0, 7); ctx.fill(); }
  });
  const floor = canvasTex(512, (ctx, s) => {
    const tile = s / 4;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#2c302c' : '#454a44';
      ctx.fillRect(i * tile, j * tile, tile, tile);
      for (let k = 0; k < 240; k++) { ctx.fillStyle = `rgba(30,32,28,${Math.random() * 0.25})`; ctx.fillRect(i * tile + Math.random() * tile, j * tile + Math.random() * tile, 2, 2); }
    }
    ctx.strokeStyle = 'rgba(18,20,17,0.9)'; ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(i * tile, 0); ctx.lineTo(i * tile, s); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i * tile); ctx.lineTo(s, i * tile); ctx.stroke(); }
    grime(ctx, s, 80, 0.7); cracks(ctx, s, 10);
  });
  const ceil = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#3a3c38'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 1500; i++) { ctx.fillStyle = `rgba(40,40,36,${Math.random() * 0.3})`; ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2); }
    ctx.strokeStyle = 'rgba(30,30,28,0.9)'; ctx.lineWidth = 4; ctx.strokeRect(0, 0, s, s);
    grime(ctx, s, 14, 0.6); // water stains
    for (let i = 0; i < 5; i++) { ctx.strokeStyle = 'rgba(90,72,40,0.5)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(Math.random() * s, Math.random() * s, rnd(14, 44), 0, 7); ctx.stroke(); }
  });
  const door = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#2c3833'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) { ctx.fillStyle = `rgba(20,26,22,${Math.random() * 0.3})`; ctx.fillRect(Math.random() * s, Math.random() * s, 2, 6); }
    ctx.strokeStyle = 'rgba(16,20,17,0.85)'; ctx.lineWidth = 5;
    ctx.strokeRect(s * 0.14, s * 0.08, s * 0.72, s * 0.36);
    ctx.strokeRect(s * 0.14, s * 0.55, s * 0.72, s * 0.37);
    ctx.fillStyle = 'rgba(140,150,145,0.5)'; ctx.fillRect(s * 0.3, s * 0.14, s * 0.4, s * 0.2); // frosted window
    grime(ctx, s, 18, 0.5); streaks(ctx, s, 6);
  });
  const concrete = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#333431'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 3200; i++) { const v = rnd(55, 115)|0; ctx.fillStyle = `rgba(${v},${v},${v - 4},0.35)`; ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2); }
    grime(ctx, s, 30, 0.65); streaks(ctx, s, 12); cracks(ctx, s, 7);
  });
  const metal = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#5d6360'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 160; i++) { ctx.fillStyle = `rgba(${rnd(90, 140)|0},${rnd(95, 140)|0},${rnd(90, 135)|0},0.25)`; ctx.fillRect(0, Math.random() * s, s, 1); }
    for (let i = 0; i < 26; i++) { ctx.fillStyle = `rgba(96,58,34,${rnd(0.08, 0.28)})`; ctx.beginPath(); ctx.arc(Math.random() * s, Math.random() * s, rnd(1, 7), 0, 7); ctx.fill(); } // rust
    grime(ctx, s, 12, 0.4);
  });
  const wood = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#453322'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 70; i++) { ctx.strokeStyle = `rgba(${rnd(45, 80)|0},${rnd(30, 55)|0},20,0.55)`; ctx.lineWidth = rnd(1, 3); ctx.beginPath(); const y = Math.random() * s; ctx.moveTo(0, y); ctx.bezierCurveTo(s * 0.3, y + rnd(-6, 6), s * 0.7, y + rnd(-6, 6), s, y); ctx.stroke(); }
    grime(ctx, s, 10, 0.35);
  });
  const sheet = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#6d7264'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 50; i++) { ctx.strokeStyle = `rgba(90,95,85,${rnd(0.1, 0.35)})`; ctx.lineWidth = rnd(2, 7); ctx.beginPath(); const y = Math.random() * s; ctx.moveTo(0, y); ctx.lineTo(s, y + rnd(-24, 24)); ctx.stroke(); }
    grime(ctx, s, 22, 0.45);
  });
  const ground = canvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#18241a'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 9000; i++) { const v = rnd(14, 58)|0; ctx.fillStyle = `rgba(${v*0.7|0},${v},${v*0.6|0},0.5)`; ctx.fillRect(Math.random()*s, Math.random()*s, rnd(1,4), rnd(2,9)); }
    for (let i = 0; i < 700; i++) { ctx.fillStyle = `rgba(${rnd(60,105)|0},${rnd(45,70)|0},26,0.35)`; ctx.beginPath(); ctx.ellipse(Math.random()*s, Math.random()*s, rnd(2,7), rnd(1,3), Math.random()*3, 0, 7); ctx.fill(); }
    grime(ctx, s, 50, 0.6);
  });
  return { wall, floor, ceil, door, concrete, metal, wood, sheet, ground };
}

function signTexture(text, bg = '#1d2422', fg = '#cfd6c9') {
  return canvasTex(256, (ctx, s) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, s, s / 2);
    ctx.strokeStyle = fg; ctx.lineWidth = 4; ctx.strokeRect(8, 8, s - 16, s / 2 - 16);
    ctx.fillStyle = fg; ctx.font = `bold ${s / 7.5}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, s / 2, s / 4);
    grime(ctx, s, 8, 0.4);
  }, false);
}

// ---------- world building ----------
export function buildWorld(scene, quality) {
  const tex = makeTextures();
  const M = {
    wall: new THREE.MeshStandardMaterial({ map: tex.wall, bumpMap: tex.wall, bumpScale: 0.6, roughness: 0.94 }),
    concrete: new THREE.MeshStandardMaterial({ map: tex.concrete, bumpMap: tex.concrete, bumpScale: 0.8, roughness: 0.97 }),
    floor: new THREE.MeshStandardMaterial({ map: tex.floor, bumpMap: tex.floor, bumpScale: 0.35, roughness: 0.55, metalness: 0.08 }),
    ceil: new THREE.MeshStandardMaterial({ map: tex.ceil, roughness: 0.98 }),
    door: new THREE.MeshStandardMaterial({ map: tex.door, roughness: 0.8, metalness: 0.25 }),
    metal: new THREE.MeshStandardMaterial({ map: tex.metal, roughness: 0.45, metalness: 0.75 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x3a3f3d, roughness: 0.5, metalness: 0.7 }),
    wood: new THREE.MeshStandardMaterial({ map: tex.wood, roughness: 0.85 }),
    sheet: new THREE.MeshStandardMaterial({ map: tex.sheet, roughness: 0.96 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x5b6a72, roughness: 0.7 }),
    ceramic: new THREE.MeshStandardMaterial({ color: 0x9aa39c, roughness: 0.35 }),
    black: new THREE.MeshStandardMaterial({ color: 0x0c0d0c, roughness: 1 }),
    paper: new THREE.MeshStandardMaterial({ color: 0xb8b4a4, roughness: 1 }),
    stain: new THREE.MeshStandardMaterial({ color: 0x2a1712, roughness: 0.35, transparent: true, opacity: 0.55 }), // old dark stains, not gore
  };
  tex.floor.repeat.set(20, 13); tex.ceil.repeat.set(20, 13);

  const colliders = [];   // {minX,maxX,minZ,maxZ} for player/monster/LOS
  const doors = [];
  const pickups = [];
  const flickerLights = [];
  const group = new THREE.Group(); scene.add(group);
  const boxGeoCache = new Map();
  const boxGeo = (w, h, d) => {
    const k = `${w.toFixed(2)}|${h.toFixed(2)}|${d.toFixed(2)}`;
    if (!boxGeoCache.has(k)) boxGeoCache.set(k, new THREE.BoxGeometry(w, h, d));
    return boxGeoCache.get(k);
  };
  function box(mat, w, h, d, x, y, z, { ry = 0, collide = false, shadow = false } = {}) {
    const m = new THREE.Mesh(boxGeo(w, h, d), mat);
    m.position.set(x, y, z); m.rotation.y = ry;
    m.castShadow = shadow; m.receiveShadow = true;
    group.add(m);
    if (collide) {
      const hw = (Math.abs(Math.cos(ry)) * w + Math.abs(Math.sin(ry)) * d) / 2;
      const hd = (Math.abs(Math.sin(ry)) * w + Math.abs(Math.cos(ry)) * d) / 2;
      colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
    }
    return m;
  }
  // wall segment between two points (axis-aligned), with door gaps subtracted by caller
  function wall(x1, z1, x2, z2, mat = M.wall, h = WALL_H) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.05) return;
    const horiz = Math.abs(z2 - z1) < 0.01;
    const m = box(mat, horiz ? len : 0.3, h, horiz ? 0.3 : len, (x1 + x2) / 2, h / 2, (z1 + z2) / 2);
    // scale texture along length via cloned material only when long (cached by bucket)
    const bucket = Math.round(len / 2);
    if (bucket > 1 && mat === M.wall) {
      m.material = wallMatFor(bucket);
    }
    colliders.push({
      minX: Math.min(x1, x2) - (horiz ? 0 : 0.15), maxX: Math.max(x1, x2) + (horiz ? 0 : 0.15),
      minZ: Math.min(z1, z2) - (horiz ? 0.15 : 0), maxZ: Math.max(z1, z2) + (horiz ? 0.15 : 0),
    });
    return m;
  }
  const wallMats = new Map();
  function wallMatFor(bucket) {
    if (!wallMats.has(bucket)) {
      const t = tex.wall.clone(); t.needsUpdate = true; t.repeat.set(bucket, 1);
      wallMats.set(bucket, new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 0.6, roughness: 0.94 }));
    }
    return wallMats.get(bucket);
  }
  // wall with door gaps: gaps = [{at, w}] along the axis
  function wallWithGaps(x1, z1, x2, z2, gaps, mat) {
    const horiz = Math.abs(z2 - z1) < 0.01;
    const a = horiz ? Math.min(x1, x2) : Math.min(z1, z2);
    const b = horiz ? Math.max(x1, x2) : Math.max(z1, z2);
    const sorted = [...gaps].sort((p, q) => p.at - q.at);
    let cur = a;
    for (const g of sorted) {
      const gs = g.at - g.w / 2, ge = g.at + g.w / 2;
      if (gs > cur) horiz ? wall(cur, z1, gs, z1, mat) : wall(x1, cur, x1, gs, mat);
      // lintel above the door
      const lh = WALL_H - 2.25;
      box(mat || M.wall, horiz ? g.w : 0.3, lh, horiz ? 0.3 : g.w,
        horiz ? g.at : x1, 2.25 + lh / 2, horiz ? z1 : g.at);
      cur = Math.max(cur, ge);
    }
    if (cur < b) horiz ? wall(cur, z1, b, z1, mat) : wall(x1, cur, x1, b, mat);
  }

  // floor & ceiling
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40.6, 26.6), M.floor);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; group.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(40.6, 26.6), M.ceil);
  ceil.rotation.x = Math.PI / 2; ceil.position.y = WALL_H; group.add(ceil);

  // outer walls (exit gap in south wall of reception at x=-16)
  wall(-20, -13, 20, -13);                       // north
  wallWithGaps(-20, 13, 20, 13, [{ at: -16, w: 1.5 }]); // south + exit
  wall(-20, -13, -20, 13); wall(20, -13, 20, 13);
  // corridor walls with a door per room
  const northDoors = [-16, -8, 0, 8, 16], southDoors = [-16, -8, 0, 8, 16];
  wallWithGaps(-20, -1.8, 20, -1.8, northDoors.map(at => ({ at, w: 1.25 })));
  wallWithGaps(-20, 1.8, 20, 1.8, southDoors.map(at => ({ at, w: 1.25 })));
  // partitions
  for (const x of [-12, -4, 4, 12]) { wall(x, -13, x, -1.8); wall(x, 1.8, x, 13, x === 12 ? M.concrete : M.wall); }

  // ---- doors (hinged, creak, collider while closed) ----
  function makeDoor(x, z, ry, { exit = false, name = '' } = {}) {
    const pivot = new THREE.Group(); pivot.position.set(x, 0, z); pivot.rotation.y = ry;
    const w = exit ? 1.5 : 1.25;
    const leaf = new THREE.Mesh(boxGeo(w, 2.25, 0.09), exit ? M.darkMetal : M.door);
    leaf.position.set(w / 2, 1.125, 0); leaf.castShadow = true; leaf.receiveShadow = true;
    pivot.add(leaf);
    const handle = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), M.metal);
    handle.position.set(w - 0.14, 1.05, 0.09); pivot.add(handle);
    if (exit) { // push bar + chains look
      const bar = new THREE.Mesh(boxGeo(1.2, 0.07, 0.07), M.metal);
      bar.position.set(w / 2, 1.0, 0.1); pivot.add(bar);
    }
    group.add(pivot);
    const door = { pivot, x, z, ry, open: 0, target: 0, exit, name, w, collider: null, creaked: false };
    doors.push(door);
    return door;
  }
  // corridor doors: hinge at gap edge
  for (const dx of northDoors) makeDoor(dx - 0.625, -1.8, 0);
  for (const dx of southDoors) makeDoor(dx - 0.625, 1.8, 0);
  const exitDoor = makeDoor(-16.75, 13, 0, { exit: true, name: 'exit' });

  // room signs above corridor doors
  const signIds = ['patient1', 'patient2', 'operating', 'office', 'morgue', 'reception', 'patient3', 'bathroom', 'pharmacy', 'basement'];
  signIds.forEach((id, i) => {
    const north = i < 5;
    const dx = (north ? northDoors : southDoors)[i % 5];
    const texS = signTexture(ROOMS[id].name);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.42),
      new THREE.MeshStandardMaterial({ map: texS, roughness: 0.8, emissive: 0x22261f, emissiveMap: texS }));
    sign.position.set(dx, 2.62, north ? -1.62 : 1.62);
    if (north) sign.rotation.y = Math.PI;
    group.add(sign);
  });
  // EXIT sign
  const exitSignTex = signTexture('خروج ✚ EXIT', '#3d0f0c', '#ff6a55');
  const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4),
    new THREE.MeshStandardMaterial({ map: exitSignTex, emissive: 0xff2a18, emissiveMap: exitSignTex, emissiveIntensity: 0.9 }));
  exitSign.position.set(-16, 2.6, 12.8); exitSign.rotation.y = Math.PI; group.add(exitSign);

  // ---- lights: few real ones, flickering tubes (materials-lighting skill) ----
  scene.add(new THREE.HemisphereLight(0x2a3442, 0x0a0b09, 0.32));
  scene.add(new THREE.AmbientLight(0x1c222c, 0.5));
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0xdfe8dd, emissive: 0xcfe4d2, emissiveIntensity: 1.6 });
  const deadTubeMat = new THREE.MeshStandardMaterial({ color: 0x4a4f4a, roughness: 0.9 });
  function ceilingLight(x, z, { color = 0xbfd4c2, intensity = 14, dist = 13, flicker = 0, dead = false } = {}) {
    const fix = box(M.darkMetal, 1.5, 0.09, 0.34, x, WALL_H - 0.06, z);
    const tube = new THREE.Mesh(boxGeo(1.34, 0.05, 0.2), dead ? deadTubeMat : tubeMat.clone());
    tube.position.set(x, WALL_H - 0.12, z); group.add(tube);
    if (dead) return null;
    const light = new THREE.PointLight(color, intensity, dist, 1.9);
    light.position.set(x, WALL_H - 0.35, z);
    group.add(light);
    flickerLights.push({ light, tube, base: intensity, flicker, seed: Math.random() * 100, on: true });
    return light;
  }
  const maxLights = quality.lights;
  // corridor lights (some dead) — priority order
  ceilingLight(-16, 0, { flicker: 0.85, intensity: 13 });
  ceilingLight(0, 0, { flicker: 0.5, intensity: 12 });
  ceilingLight(16, 0, { flicker: 1, intensity: 11 });
  ceilingLight(-8, 0, { dead: true }); ceilingLight(8, 0, { dead: true });
  if (maxLights > 3) ceilingLight(-16, 8, { color: 0xd8c9a3, intensity: 10, flicker: 0.35 });      // reception warm
  if (maxLights > 4) ceilingLight(0, -7.5, { color: 0xcfe0e8, intensity: 16, flicker: 0.7 });     // operating cold
  if (maxLights > 5) ceilingLight(16, -7.5, { color: 0xa8c8ae, intensity: 9, flicker: 0.9 });     // morgue green
  if (maxLights > 6) ceilingLight(-16, -7.5, { intensity: 7, flicker: 0.6 });
  if (maxLights > 7) ceilingLight(8, -7.5, { color: 0xd8c9a3, intensity: 7, flicker: 0.4 });
  if (maxLights > 8) ceilingLight(0, 8, { intensity: 6, flicker: 1 });
  // moonlight windows on outer walls (fake emissive + bars)
  const winMat = new THREE.MeshStandardMaterial({ color: 0x10161f, emissive: 0x2c405a, emissiveIntensity: 0.42, roughness: 0.4 });
  function window_(x, z, ry) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.7), winMat);
    w.position.set(x, 1.95, z); w.rotation.y = ry; group.add(w);
    for (let i = -2; i <= 2; i++) {
      const bar = box(M.darkMetal, 0.045, 1.7, 0.045, x + Math.cos(ry) * i * 0.3, 1.95, z - Math.sin(ry) * i * 0.3);
      bar.rotation.y = ry;
    }
    box(M.concrete, 1.7, 0.09, 0.24, x, 1.06, z).rotation.y = ry;
  }
  window_(-16, -12.83, 0); window_(-8, -12.83, 0); window_(8, -12.83, 0);
  window_(-8, 12.83, Math.PI); window_(8, 12.83, Math.PI);
  window_(-19.83, 7, Math.PI / 2); window_(19.83, -7, -Math.PI / 2);

  // ---- props ----
  const cyl = (mat, r1, r2, h, x, y, z, seg = 12) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; group.add(m); return m;
  };
  function bed(x, z, ry = 0, { body = false } = {}) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; group.add(g);
    const add = (mesh) => { mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); return mesh; };
    const frame = add(new THREE.Mesh(boxGeo(0.95, 0.12, 2.1), M.metal)); frame.position.y = 0.55;
    for (const [lx, lz] of [[-0.42, -0.95], [0.42, -0.95], [-0.42, 0.95], [0.42, 0.95]]) {
      const leg = add(new THREE.Mesh(boxGeo(0.06, 0.55, 0.06), M.darkMetal)); leg.position.set(lx, 0.27, lz);
    }
    const head = add(new THREE.Mesh(boxGeo(0.95, 0.7, 0.06), M.darkMetal)); head.position.set(0, 0.85, -1.05);
    const foot = add(new THREE.Mesh(boxGeo(0.95, 0.5, 0.06), M.darkMetal)); foot.position.set(0, 0.75, 1.05);
    const mattress = add(new THREE.Mesh(boxGeo(0.9, 0.16, 2.0), M.sheet)); mattress.position.y = 0.69;
    const blanket = add(new THREE.Mesh(boxGeo(0.92, 0.07, 1.25),
      new THREE.MeshStandardMaterial({ color: [0x4a5a63, 0x5c4a4a, 0x46543f][Math.floor(Math.random() * 3)], roughness: 1 })));
    blanket.position.set(0, 0.79, 0.36);
    const pillow = add(new THREE.Mesh(boxGeo(0.6, 0.11, 0.36), M.sheet)); pillow.position.set(0, 0.82, -0.78);
    if (body) { // still shape under the sheet — dread, not gore
      const lump = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.15, 4, 10), M.sheet));
      lump.rotation.x = Math.PI / 2; lump.position.set(0, 0.85, 0.05); lump.scale.y = 1; lump.scale.z = 0.62;
      const headLump = add(new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), M.sheet));
      headLump.position.set(0, 0.86, -0.82); headLump.scale.y = 0.8;
    }
    const hw = (Math.abs(Math.cos(ry)) * 1.0 + Math.abs(Math.sin(ry)) * 2.15) / 2;
    const hd = (Math.abs(Math.sin(ry)) * 1.0 + Math.abs(Math.cos(ry)) * 2.15) / 2;
    colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
    return g;
  }
  function wheelchair(x, z, ry) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; group.add(g);
    const add = (m) => { m.castShadow = true; g.add(m); return m; };
    const seat = add(new THREE.Mesh(boxGeo(0.55, 0.07, 0.52), M.black)); seat.position.y = 0.5;
    const back = add(new THREE.Mesh(boxGeo(0.55, 0.55, 0.06), M.black)); back.position.set(0, 0.82, -0.26);
    for (const s of [-1, 1]) {
      const wheel = add(new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.025, 8, 22), M.darkMetal));
      wheel.position.set(s * 0.31, 0.31, -0.08); wheel.rotation.y = Math.PI / 2;
      const hub = add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 8), M.metal));
      hub.position.copy(wheel.position); hub.rotation.z = Math.PI / 2;
      const small = add(new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.02, 8, 14), M.darkMetal));
      small.position.set(s * 0.24, 0.09, 0.34); small.rotation.y = Math.PI / 2;
      const arm = add(new THREE.Mesh(boxGeo(0.05, 0.04, 0.5), M.darkMetal)); arm.position.set(s * 0.3, 0.68, 0);
      const foot = add(new THREE.Mesh(boxGeo(0.16, 0.03, 0.24), M.metal)); foot.position.set(s * 0.16, 0.12, 0.42);
    }
    colliders.push({ minX: x - 0.4, maxX: x + 0.4, minZ: z - 0.4, maxZ: z + 0.4 });
    return g;
  }
  function cabinet(x, z, ry = 0, mat = M.metal) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; group.add(g);
    const body = new THREE.Mesh(boxGeo(1.1, 1.9, 0.45), mat); body.position.y = 0.95;
    body.castShadow = true; body.receiveShadow = true; g.add(body);
    for (let i = 0; i < 4; i++) {
      const drawer = new THREE.Mesh(boxGeo(0.96, 0.38, 0.03), M.darkMetal);
      drawer.position.set(0, 0.32 + i * 0.45, 0.24); g.add(drawer);
      const h = new THREE.Mesh(boxGeo(0.3, 0.035, 0.035), M.metal);
      h.position.set(0, 0.32 + i * 0.45, 0.28); g.add(h);
    }
    const hw = (Math.abs(Math.cos(ry)) * 1.15 + Math.abs(Math.sin(ry)) * 0.5) / 2;
    const hd = (Math.abs(Math.sin(ry)) * 1.15 + Math.abs(Math.cos(ry)) * 0.5) / 2;
    colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
    return g;
  }
  function table(x, z, ry = 0, w = 1.6, mat = M.wood) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; group.add(g);
    const top = new THREE.Mesh(boxGeo(w, 0.07, 0.85), mat); top.position.y = 0.76;
    top.castShadow = true; top.receiveShadow = true; g.add(top);
    for (const [lx, lz] of [[-w / 2 + 0.08, -0.34], [w / 2 - 0.08, -0.34], [-w / 2 + 0.08, 0.34], [w / 2 - 0.08, 0.34]]) {
      const leg = new THREE.Mesh(boxGeo(0.07, 0.76, 0.07), M.darkMetal);
      leg.position.set(lx, 0.38, lz); g.add(leg);
    }
    const hw = (Math.abs(Math.cos(ry)) * w + Math.abs(Math.sin(ry)) * 0.9) / 2;
    const hd = (Math.abs(Math.sin(ry)) * w + Math.abs(Math.cos(ry)) * 0.9) / 2;
    colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
    return g;
  }
  function ivStand(x, z, bag = true) {
    cyl(M.metal, 0.025, 0.025, 1.9, x, 0.95, z, 8);
    cyl(M.darkMetal, 0.26, 0.3, 0.05, x, 0.03, z, 10);
    box(M.metal, 0.5, 0.03, 0.03, x, 1.88, z);
    if (bag) {
      const b = box(new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 0.3, transparent: true, opacity: 0.75 }),
        0.14, 0.24, 0.05, x + 0.22, 1.68, z);
      b.castShadow = false;
    }
  }
  function shelf(x, z, ry) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; group.add(g);
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(boxGeo(2.2, 0.05, 0.42), M.metal);
      s.position.y = 0.35 + i * 0.52; s.castShadow = true; g.add(s);
      for (let j = 0; j < 7; j++) {
        if (Math.random() < 0.3) continue;
        const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, rnd(0.16, 0.3), 8),
          new THREE.MeshStandardMaterial({ color: [0x5a6e52, 0x6e5a42, 0x4a5a6e, 0x746a58][j % 4], roughness: 0.25 }));
        bottle.position.set(-0.95 + j * 0.31 + rnd(-0.05, 0.05), 0.35 + i * 0.52 + 0.13, rnd(-0.08, 0.08));
        g.add(bottle);
      }
    }
    for (const s of [-1, 1]) { const post = new THREE.Mesh(boxGeo(0.06, 2.0, 0.42), M.darkMetal); post.position.set(s * 1.08, 1.0, 0); g.add(post); }
    const hw = (Math.abs(Math.cos(ry)) * 2.25 + Math.abs(Math.sin(ry)) * 0.5) / 2;
    const hd = (Math.abs(Math.sin(ry)) * 2.25 + Math.abs(Math.cos(ry)) * 0.5) / 2;
    colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
  }
  function stain(x, z, r) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 18), M.stain);
    m.rotation.set(-Math.PI / 2, 0, Math.random() * 3); m.scale.set(1.45, 0.8, 1); m.position.set(x, 0.012, z); m.receiveShadow = true; group.add(m);
  }
  function papers(x, z, n = 7) {
    for (let i = 0; i < n; i++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.42), M.paper);
      p.rotation.set(-Math.PI / 2, 0, Math.random() * 6.3);
      p.position.set(x + rnd(-1.1, 1.1), 0.008 + i * 0.0012, z + rnd(-1.1, 1.1));
      p.receiveShadow = true; group.add(p);
    }
  }

  // reception
  box(M.wood, 3.6, 1.1, 0.8, -16, 0.55, 6.2, { collide: true, shadow: true });
  box(M.darkMetal, 3.8, 0.06, 0.95, -16, 1.13, 6.2);
  const monitor = box(M.black, 0.62, 0.42, 0.05, -17.2, 1.45, 6.15, { ry: 0.4 });
  box(new THREE.MeshStandardMaterial({ color: 0x0a1410, emissive: 0x1d3a2a, emissiveIntensity: 0.55 }), 0.56, 0.36, 0.02, -17.18, 1.45, 6.19, { ry: 0.4 });
  for (let i = 0; i < 4; i++) { // waiting chairs
    box(M.plastic, 0.52, 0.07, 0.5, -19.2, 0.47, 4.2 + i * 1.05, { collide: true });
    box(M.plastic, 0.52, 0.55, 0.07, -19.45, 0.8, 4.2 + i * 1.05);
  }
  wheelchair(-13.2, 10.5, 2.6);
  papers(-15.5, 8.5, 9); stain(-14.6, 4.6, 0.55);
  cabinet(-19.3, 11.8, Math.PI / 2);
  // patient rooms
  bed(-18.6, -6, 0); bed(-18.6, -10.5, 0, { body: true }); bed(-13.6, -6, Math.PI); ivStand(-17.6, -10.5);
  cabinet(-19.35, -3.2, Math.PI / 2); wheelchair(-14.5, -11, -0.7); papers(-16, -8, 6);
  bed(-10.6, -6, 0); bed(-5.6, -10.5, Math.PI); ivStand(-9.6, -6); table(-8, -12.3, 0, 1.4);
  stain(-8.4, -7.6, 0.7);
  bed(-10.6, 6, 0); bed(-10.6, 10.5, 0); bed(-5.6, 8, Math.PI); cabinet(-11.35, 12.2, 0);
  // operating
  const opTable = box(M.metal, 0.85, 0.14, 2.15, 0, 0.92, -7.5, { collide: true, shadow: true });
  box(M.darkMetal, 0.5, 0.85, 0.7, 0, 0.43, -7.5);
  box(M.sheet, 0.8, 0.06, 2.0, 0, 1.02, -7.5);
  cyl(M.metal, 0.05, 0.05, 0.9, 0, 2.75, -7.5, 8);
  const opLamp = cyl(new THREE.MeshStandardMaterial({ color: 0xb9c4c2, emissive: 0x9fb4ac, emissiveIntensity: 0.5, roughness: 0.35 }),
    0.52, 0.62, 0.22, 0, 2.28, -7.5, 18);
  table(-3.1, -11.8, 0, 1.7, M.metal); table(3.1, -4.2, Math.PI / 2, 1.5, M.metal);
  cabinet(3.35, -11.9, -Math.PI / 2); ivStand(1.1, -8.6); stain(0.9, -6.2, 0.6); papers(-2.4, -5, 5);
  // office
  table(8, -10.8, 0, 2.1); cabinet(11.35, -12.1, 0, M.wood); cabinet(4.65, -6, Math.PI / 2, M.wood);
  box(M.black, 0.6, 0.4, 0.05, 8.5, 1.12, -10.9, { ry: -0.3 });
  papers(8, -9.4, 10);
  const portrait = box(M.wood, 1.1, 1.4, 0.07, 8, 2.0, -12.8);
  box(new THREE.MeshStandardMaterial({ color: 0x2e2a24, roughness: 0.9 }), 0.92, 1.22, 0.03, 8, 2.0, -12.75);
  // morgue: steel slabs + cold cabinets wall
  for (let i = 0; i < 3; i++) {
    box(M.metal, 0.85, 0.1, 2.2, 14.2 + i * 2.1, 0.88, -8.6, { collide: true, shadow: true });
    box(M.darkMetal, 0.6, 0.82, 1.8, 14.2 + i * 2.1, 0.42, -8.6);
    if (i !== 1) {
      const lump = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 1.2, 4, 10),
        new THREE.MeshStandardMaterial({ color: 0x23282a, roughness: 0.55 }));
      lump.rotation.x = Math.PI / 2; lump.position.set(14.2 + i * 2.1, 1.05, -8.6); lump.scale.z = 0.6;
      lump.castShadow = true; group.add(lump);
    }
  }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) // body fridge doors
    box(M.metal, 1.15, 0.72, 0.1, 13.1 + i * 1.28, 0.55 + j * 0.82, -12.78);
  colliders.push({ minX: 12.4, maxX: 19.9, minZ: -13, maxZ: -12.55 });
  stain(16.4, -6.8, 0.8); ivStand(13, -5);
  // bathroom: stalls, toilets, sinks, mirror
  for (let i = 0; i < 3; i++) {
    const x = -2.6 + i * 2.4;
    box(M.plastic, 0.06, 1.9, 1.7, x - 0.95, 0.95, 11.9, { collide: true });
    cyl(M.ceramic, 0.21, 0.16, 0.42, x, 0.21, 12.35, 12);
    box(M.ceramic, 0.44, 0.55, 0.18, x, 0.72, 12.72);
    const seat = cyl(M.ceramic, 0.24, 0.24, 0.06, x, 0.45, 12.3, 14); seat.scale.z = 1.25;
  }
  box(M.plastic, 0.06, 1.9, 1.7, 3.15, 0.95, 11.9, { collide: true });
  for (let i = 0; i < 3; i++) {
    box(M.ceramic, 0.62, 0.14, 0.5, -2.4 + i * 2.2, 0.86, 3.1, { collide: true });
    cyl(M.ceramic, 0.09, 0.13, 0.8, -2.4 + i * 2.2, 0.42, 3.1, 10);
  }
  const mirror = box(new THREE.MeshStandardMaterial({ color: 0x39444a, roughness: 0.08, metalness: 0.95 }), 5.4, 1.1, 0.04, -0.2, 1.75, 2.2);
  papers(1.8, 7.5, 5); stain(-1.4, 9.6, 0.5);
  // pharmacy shelves
  shelf(5.6, 12.55, 0); shelf(8.6, 12.55, 0); shelf(11.55, 8, -Math.PI / 2); shelf(4.45, 6, Math.PI / 2);
  table(8, 6.4, 0.3, 1.7, M.metal); papers(8, 8.6, 7);
  // basement room: concrete, crates, stairs descending (visual), pipes
  for (let i = 0; i < 6; i++) box(M.concrete, 2.2, 0.18, 0.42, 17.8, 0.09 + i * 0.001, 11.6 - i * 0.44);
  box(M.black, 2.3, 0.05, 2.9, 17.8, 0.03, 10.4); // dark pit mouth at stair base
  for (let i = 0; i < 5; i++) {
    const crate = box(M.wood, 0.85, 0.85, 0.85, 13.2 + (i % 3) * 1.0, 0.43 + Math.floor(i / 3) * 0.86, 11.9 - Math.floor(i / 3) * 0.2,
      { ry: rnd(-0.16, 0.16), collide: i < 3, shadow: true });
  }
  cabinet(19.35, 4.2, -Math.PI / 2, M.darkMetal);
  const pipe = cyl(M.metal, 0.11, 0.11, 11, 16, 2.85, 7.5, 10); pipe.rotation.z = Math.PI / 2;
  const pipe2 = cyl(M.darkMetal, 0.07, 0.07, 11, 16, 2.62, 7.5, 8); pipe2.rotation.z = Math.PI / 2;
  stain(15.2, 6.4, 0.9); papers(14.6, 5.2, 6);
  // corridor dressing: gurney, wheelchair (movable event), fallen ceiling tiles, debris
  const gurney = bed(-6.5, 0.95, Math.PI / 2);
  const eventWheelchair = wheelchair(11.5, -0.85, 1.2);
  wheelchair(-18.6, -0.8, -1.9);
  for (let i = 0; i < 9; i++) {
    const tile = box(M.ceil, 0.62, 0.03, 0.62, rnd(-18, 18), 0.02, rnd(-1.3, 1.3), { ry: Math.random() * 3 });
    tile.castShadow = false;
  }
  papers(3.5, 0, 8); papers(-11, 0.4, 6); stain(6.8, 0.5, 0.65); stain(-3.4, -0.7, 0.5);
  ivStand(18.9, 0.9, false);

  // ---- pickups ----
  function pickup(kind, x, y, z, label) {
    const g = new THREE.Group(); g.position.set(x, y, z); group.add(g);
    if (kind === 'key') {
      const gold = new THREE.MeshStandardMaterial({ color: 0xc9a227, emissive: 0x8a6a10, emissiveIntensity: 0.42, roughness: 0.3, metalness: 0.9 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.02, 8, 18), gold); g.add(ring);
      const stem = new THREE.Mesh(boxGeo(0.035, 0.2, 0.035), gold); stem.position.y = -0.17; g.add(stem);
      const tooth = new THREE.Mesh(boxGeo(0.09, 0.035, 0.035), gold); tooth.position.set(0.045, -0.24, 0); g.add(tooth);
      const tooth2 = new THREE.Mesh(boxGeo(0.07, 0.035, 0.035), gold); tooth2.position.set(0.035, -0.16, 0); g.add(tooth2);
    } else if (kind === 'file') {
      const folder = new THREE.Mesh(boxGeo(0.34, 0.045, 0.46),
        new THREE.MeshStandardMaterial({ color: 0x7a3b2e, emissive: 0x2a0f08, emissiveIntensity: 0.6, roughness: 0.9 }));
      g.add(folder);
      const page = new THREE.Mesh(boxGeo(0.3, 0.02, 0.42), M.paper); page.position.y = 0.035; g.add(page);
    } else { // battery
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.17, 12),
        new THREE.MeshStandardMaterial({ color: 0x2e7d4f, emissive: 0x14532d, emissiveIntensity: 0.9, roughness: 0.4 }));
      g.add(body);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 8), M.metal);
      cap.position.y = 0.1; g.add(cap);
    }
    const p = { kind, group: g, x, y, z, baseY: y, label, taken: false };
    pickups.push(p);
    return p;
  }
  pickup('key', 8.0, 1.05, -10.8, 'مفتاح مكتب المدير');
  pickup('key', 16.3, 1.25, -8.6, 'مفتاح المشرحة');
  pickup('key', -30, 1.25, 54, 'مفتاح الغابة');
  pickup('file', -16.4, 1.32, 6.2, 'ملف الاستقبال');
  pickup('file', -8.0, 1.0, -12.3, 'ملف مريض');
  pickup('file', -3.1, 1.0, -11.8, 'تقرير العمليات');
  pickup('file', 8.0, 1.0, 6.4, 'سجل الصيدلية');
  pickup('file', 1.9, 1.05, 3.1, 'ملف الحمّامات');
  pickup('battery', -18.6, 1.0, -6, 'بطارية');
  pickup('battery', 11.35, 1.15, -11.2, 'بطارية');
  pickup('battery', -0.2, 1.05, 3.1, 'بطارية');
  pickup('battery', 5.6, 1.05, 12.4, 'بطارية');
  pickup('battery', 18.9, 0.55, 4.2, 'بطارية');
  pickup('battery', -13.2, 0.85, 10.5, 'بطارية');
  pickup('battery', -24, 0.8, 34, 'بطارية الغابة');
  pickup('battery', 18, 0.8, 48, 'بطارية الغابة');

  // ================= OPEN WORLD: dark forest south of the hospital =================
  // Gate path from exit door (x=-16,z=13) through forest to escape gate (z=68).
  // Instanced trees/rocks for performance; shrine holds the forest key.
  const forest = new THREE.Group(); group.add(forest);
  const groundMat = new THREE.MeshStandardMaterial({ map: tex.ground, bumpMap: tex.ground, bumpScale: 0.5, color: 0xb8c4b2, roughness: 1 });
  tex.ground.repeat.set(26, 17);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(96, 62), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.02, 44);
  ground.receiveShadow = true; forest.add(ground);
  const pathMat = new THREE.MeshStandardMaterial({ map: tex.concrete, color: 0x6a6455, roughness: 1 });
  const path = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 56), pathMat);
  path.rotation.x = -Math.PI / 2; path.position.set(-16, 0.005, 41);
  path.receiveShadow = true; forest.add(path);
  const path2 = new THREE.Mesh(new THREE.PlaneGeometry(30, 2.6), pathMat);
  path2.rotation.x = -Math.PI / 2; path2.position.set(-23, 0.006, 54);
  forest.add(path2);
  // moon + stars + moonlight
  const moon = new THREE.Mesh(new THREE.SphereGeometry(3.2, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0xdfe8f2, fog: false }));
  moon.position.set(38, 42, 95); forest.add(moon);
  const moonHalo = new THREE.Mesh(new THREE.SphereGeometry(4.6, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0x8fa8c8, transparent: true, opacity: 0.16, fog: false }));
  moonHalo.position.copy(moon.position); forest.add(moonHalo);
  const moonLight = new THREE.DirectionalLight(0x8fb0d8, 2.6);
  moonLight.position.set(30, 40, 70); forest.add(moonLight);
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(420 * 3);
  for (let i = 0; i < 420; i++) {
    starPos[i * 3] = (Math.random() - 0.5) * 220;
    starPos[i * 3 + 1] = 28 + Math.random() * 55;
    starPos[i * 3 + 2] = 30 + Math.random() * 130;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  forest.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcdd9ea, size: 0.35, fog: false, transparent: true, opacity: 0.85 })));
  // instanced dead pines: trunk + 2 canopy cones + bare branches via cone
  const treeCount = 170;
  const trunkMat = new THREE.MeshStandardMaterial({ map: tex.wood, color: 0x5a4a3a, roughness: 1 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x1c3a2a, roughness: 1, flatShading: true });
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.30, 4.6, 7), trunkMat, treeCount);
  const canopies = new THREE.InstancedMesh(new THREE.ConeGeometry(1.7, 5.2, 8), canopyMat, treeCount);
  const canopies2 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.15, 3.6, 8), canopyMat, treeCount);
  const dummy = new THREE.Object3D();
  let placed = 0, guard = 0;
  while (placed < treeCount && guard++ < 4000) {
    const x = (Math.random() - 0.5) * 92, z = 15 + Math.random() * 58;
    if (Math.abs(x + 16) < 3.4 && z < 70) continue;              // keep path clear
    if (Math.hypot(x + 30, z - 54) < 5) continue;                // shrine clearing
    if (Math.abs(z - 54) < 2.6 && x > -38 && x < -8) continue;   // shrine path
    const s = 0.8 + Math.random() * 0.9;
    dummy.position.set(x, 2.3 * s, z);
    dummy.rotation.set((Math.random() - 0.5) * 0.09, Math.random() * 6.28, (Math.random() - 0.5) * 0.09);
    dummy.scale.setScalar(s); dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);
    dummy.position.y = (4.6 + 2.2) * s; dummy.updateMatrix();
    canopies.setMatrixAt(placed, dummy.matrix);
    dummy.position.y = (4.6 + 4.6) * s; dummy.updateMatrix();
    canopies2.setMatrixAt(placed, dummy.matrix);
    if (placed % 2 === 0) colliders.push({ minX: x - 0.32, maxX: x + 0.32, minZ: z - 0.32, maxZ: z + 0.32 });
    placed++;
  }
  trunks.count = canopies.count = canopies2.count = placed;
  trunks.castShadow = canopies.castShadow = true;
  forest.add(trunks, canopies, canopies2);
  // rocks + stumps + hanging effigies (stick figures that sway — pure dread)
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x3c4145, roughness: 0.95 });
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.7, 0), rockMat, 46);
  for (let i = 0; i < 46; i++) {
    dummy.position.set((Math.random() - 0.5) * 90, 0.18, 15 + Math.random() * 57);
    dummy.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    dummy.scale.setScalar(0.4 + Math.random() * 1.3); dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  forest.add(rocks);
  // drifting ground-fog sheets + dead grass tufts + bare branch silhouettes
  const fogTexC = document.createElement('canvas'); fogTexC.width = fogTexC.height = 128;
  const fctx = fogTexC.getContext('2d');
  const fg = fctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  fg.addColorStop(0, 'rgba(190,205,220,0.55)'); fg.addColorStop(1, 'rgba(190,205,220,0)');
  fctx.fillStyle = fg; fctx.fillRect(0, 0, 128, 128);
  const fogTex = new THREE.CanvasTexture(fogTexC);
  const fogMat = new THREE.SpriteMaterial({ map: fogTex, transparent: true, opacity: 0.22, depthWrite: false });
  for (let i = 0; i < 42; i++) {
    const sp = new THREE.Sprite(fogMat);
    sp.position.set((Math.random()-0.5)*88, 0.5 + Math.random()*1.6, 15 + Math.random()*56);
    sp.scale.set(7 + Math.random()*10, 2.2 + Math.random()*2.4, 1);
    forest.add(sp);
  }
  const grass = new THREE.InstancedMesh(new THREE.ConeGeometry(0.30, 0.55, 6),
    new THREE.MeshStandardMaterial({ color: 0x1e3325, roughness: 1, flatShading: true }), 420);
  for (let i = 0; i < 420; i++) {
    dummy.position.set((Math.random()-0.5)*92, 0.32, 14 + Math.random()*58);
    dummy.rotation.set((Math.random()-0.5)*0.5, Math.random()*6.28, (Math.random()-0.5)*0.5);
    dummy.scale.set(0.6 + Math.random(), 0.5 + Math.random()*0.8, 0.6 + Math.random()); dummy.updateMatrix();
    grass.setMatrixAt(i, dummy.matrix);
  }
  forest.add(grass);
  const branches = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.015, 0.05, 2.4, 5), trunkMat, 260);
  for (let i = 0; i < 260; i++) {
    dummy.position.set((Math.random()-0.5)*92, 2.6 + Math.random()*3.4, 15 + Math.random()*57);
    dummy.rotation.set((Math.random()-0.5)*1.6, Math.random()*6.28, 0.7 + Math.random()*0.9);
    dummy.scale.setScalar(0.7 + Math.random()*1.1); dummy.updateMatrix();
    branches.setMatrixAt(i, dummy.matrix);
  }
  forest.add(branches);
  const effigies = [];
  const stickMat = new THREE.MeshStandardMaterial({ color: 0x1c140d, roughness: 1 });
  for (const [ex, ez] of [[-19, 26], [-13, 38], [-20, 47], [-11, 58], [-26, 50], [6, 30], [-34, 60]]) {
    const eff = new THREE.Group(); eff.position.set(ex, 3.1, ez);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.1, 5), stickMat);
    rope.position.y = 0.55; eff.add(rope);
    const vBar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 6), stickMat);
    vBar.position.y = -0.45; eff.add(vBar);
    const hBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 6), stickMat);
    hBar.rotation.z = Math.PI / 2; hBar.position.y = -0.28; eff.add(hBar);
    const eHead = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xa79c86, roughness: 0.7 }));
    eHead.scale.y = 1.35; eHead.position.y = -0.08; eff.add(eHead);
    forest.add(eff); effigies.push(eff);
  }
  // shrine: stone altar + candles where the forest key floats
  const altar = box(rockMat, 2.4, 1.0, 1.2, -30, 0.5, 54.8, { collide: true, shadow: true });
  forest.add(altar);
  for (const cx of [-31.1, -28.9]) {
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.28, 8),
      new THREE.MeshStandardMaterial({ color: 0xd8cfb8, emissive: 0xff9a3c, emissiveIntensity: 0.55 }));
    candle.position.set(cx, 1.14, 54.8); forest.add(candle);
    const cl = new THREE.PointLight(0xff9a3c, 2.4, 6.5, 2);
    cl.position.set(cx, 1.45, 54.8); forest.add(cl);
  }
  for (let i = 0; i < 6; i++) { // standing stones ring
    const a = (i / 6) * Math.PI * 2;
    const stone = box(rockMat, 0.55, 1.7 + (i % 3) * 0.4, 0.4, -30 + Math.cos(a) * 3.6, 0.85, 54 + Math.sin(a) * 3.6, { ry: a, collide: true, shadow: true });
    forest.add(stone);
  }
  // perimeter fence + escape gate at far end of path (win door, needs 3 keys)
  const fenceMat = M.darkMetal;
  for (let x = -46; x <= 46; x += 2.3) {
    if (Math.abs(x + 16) < 2.2) continue;
    const post = new THREE.Mesh(boxGeo(0.09, 2.6, 0.09), fenceMat);
    post.position.set(x, 1.3, 68); forest.add(post);
  }
  const rail = new THREE.Mesh(boxGeo(94, 0.07, 0.07), fenceMat);
  rail.position.set(0, 2.45, 68); forest.add(rail);
  const rail2 = rail.clone(); rail2.position.y = 1.25; forest.add(rail2);
  colliders.push({ minX: -47, maxX: -17.6, minZ: 67.8, maxZ: 68.2 });
  colliders.push({ minX: -14.4, maxX: 47, minZ: 67.8, maxZ: 68.2 });
  const gateDoor = makeDoor(-16.75, 68, 0, { exit: true, name: 'forestGate' });
  const gateSignTex = signTexture('بوابة الهروب ✚', '#0d2a16', '#7fe08a');
  const gateSign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.5),
    new THREE.MeshStandardMaterial({ map: gateSignTex, emissive: 0x2e7d4f, emissiveMap: gateSignTex, emissiveIntensity: 0.9 }));
  gateSign.position.set(-16, 2.95, 67.8); gateSign.rotation.y = Math.PI; forest.add(gateSign);
  return {
    colliders, doors, exitDoor, gateDoor, pickups, flickerLights, eventWheelchair, effigies,
    forestBounds: { minX: -45, maxX: 45, minZ: 13, maxZ: 67.6 },
    shrine: { x: -30, z: 54 },
    colliders, doors, exitDoor, pickups, flickerLights, eventWheelchair,
    spawn: { x: -16, z: 10.6, yaw: 0 }, // facing into reception (-z is yaw 0; spawn faces corridor)
    exitPos: { x: -16, z: 13 },
  };
}

// Door collider from current open angle (closed = blocks, open = free).
export function doorCollider(door) {
  if (door.open > 0.55) return null;
  const w = door.w;
  // leaf runs along +x from hinge when closed (all corridor/exit doors)
  return { minX: door.x - 0.08, maxX: door.x + w + 0.08, minZ: door.z - 0.16, maxZ: door.z + 0.16 };
}
