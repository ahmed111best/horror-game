// Hauntings: things in the dark that are not the entity — glowing white/red
// eye pairs that blink and vanish when lit or stared at, a shadow that crosses
// the corridor, a pale hand sliding on a door, a momentary face at the edge
// of vision. All procedural, pooled, near-zero per-frame cost.
import * as THREE from 'three';

const sphere = new THREE.SphereGeometry(1, 10, 8);
const capsule = new THREE.CapsuleGeometry(1, 1, 3, 7);
const cone = new THREE.ConeGeometry(1, 1, 7);

// Realistic eye drawn once per colour (landscape almond, not a square):
// faint socket, veined sclera, radial iris, dark pupil, wet highlight,
// heavy upper lid, short black tear streak. Small on the face — the dread
// is two points of light in a barely-there head, not two posters.
function eyeTexture(irisInner, irisOuter, sclera) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const ctx = c.getContext('2d');
  const cx = 128, cy = 76;
  // socket shadow, soft and wide
  let g = ctx.createRadialGradient(cx, cy, 6, cx, cy, 118);
  g.addColorStop(0, 'rgba(0,0,0,0.88)'); g.addColorStop(0.62, 'rgba(0,0,0,0.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, 122, 76, 0, 0, 7); ctx.fill();
  // almond sclera
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(18, cy); ctx.quadraticCurveTo(cx, cy - 62, 238, cy);
  ctx.quadraticCurveTo(cx, cy + 50, 18, cy); ctx.closePath(); ctx.clip();
  g = ctx.createRadialGradient(cx, cy, 6, cx, cy, 112);
  g.addColorStop(0, sclera); g.addColorStop(0.75, '#7b7768'); g.addColorStop(1, '#2b2820');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 160);
  // veins creeping in from the corners
  ctx.strokeStyle = 'rgba(148,34,24,0.55)';
  for (let i = 0; i < 30; i++) {
    ctx.lineWidth = 0.8 + Math.random() * 1.5;
    const side = Math.random() < 0.5 ? -1 : 1;
    const y0 = cy + (Math.random() - 0.5) * 56;
    ctx.beginPath();
    ctx.moveTo(cx + side * 112, y0);
    ctx.quadraticCurveTo(cx + side * 74, y0 + (Math.random() - 0.5) * 22, cx + side * (38 + Math.random() * 16), cy + (Math.random() - 0.5) * 30);
    ctx.stroke();
  }
  // iris with radial fibres + dark limbal ring
  g = ctx.createRadialGradient(cx, cy, 3, cx, cy, 40);
  g.addColorStop(0, irisInner); g.addColorStop(0.7, irisOuter); g.addColorStop(0.93, '#0a0908'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, 40, 0, 7); ctx.fill();
  for (let i = 0; i < 80; i++) {
    const a = (i / 80) * 6.28;
    ctx.strokeStyle = `rgba(0,0,0,${0.12 + Math.random() * 0.3})`; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 15, cy + Math.sin(a) * 15);
    ctx.lineTo(cx + Math.cos(a) * 38, cy + Math.sin(a) * 38); ctx.stroke();
  }
  // pupil (slightly vertical, not human-round) + wet highlights
  ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(cx, cy, 13.5, 19, 0, 0, 7); ctx.fill();
  g = ctx.createRadialGradient(cx - 13, cy - 16, 1, cx - 13, cy - 16, 12);
  g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx - 13, cy - 16, 12, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.arc(cx + 15, cy + 15, 3.6, 0, 7); ctx.fill();
  // heavy upper-lid shadow pressing down on the eye
  g = ctx.createLinearGradient(0, cy - 62, 0, cy + 6);
  g.addColorStop(0, 'rgba(0,0,0,0.92)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, cy + 8);
  ctx.restore();
  // short black tear streak below the inner corner
  g = ctx.createLinearGradient(0, cy + 26, 0, 160);
  g.addColorStop(0, 'rgba(4,3,3,0.8)'); g.addColorStop(1, 'rgba(4,3,3,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(cx - 12, cy + 24); ctx.lineTo(cx + 12, cy + 24); ctx.lineTo(cx + 5, 160); ctx.lineTo(cx - 5, 160); ctx.closePath(); ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// An eye pair with a barely-there body behind it: dark head, shoulders, torso
// and arms at low opacity, so in darkness you read eyes first and only sense
// the shape; a flashlight beam reveals the silhouette as it dissolves.
function eyePair(name, color, tex, emissiveTint) {
  const g = new THREE.Group();
  g.name = name;
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x12161d, roughness: 0.92, transparent: true, opacity: 0,
    emissive: emissiveTint, emissiveIntensity: 1, depthWrite: false,
  });
  const bodyParts = [];
  const addBody = (mesh, baseOpacity) => {
    mesh.material = bodyMat.clone();
    mesh.renderOrder = 2;
    g.add(mesh);
    bodyParts.push({ mesh, base: baseOpacity });
    return mesh;
  };
  const head = addBody(new THREE.Mesh(sphere), 0.44);
  head.scale.set(0.175, 0.235, 0.185); head.position.set(0, 0.02, -0.015); head.rotation.z = 0.06;
  const jaw = addBody(new THREE.Mesh(sphere), 0.37);
  jaw.scale.set(0.105, 0.16, 0.12); jaw.position.set(0.012, -0.17, 0.01);
  const shoulders = addBody(new THREE.Mesh(sphere), 0.33);
  shoulders.scale.set(0.345, 0.155, 0.175); shoulders.position.set(0, -0.30, -0.03);
  const torso = addBody(new THREE.Mesh(capsule), 0.29);
  torso.scale.set(0.265, 0.42, 0.165); torso.position.set(0, -0.76, -0.04);
  const robe = addBody(new THREE.Mesh(cone), 0.19); // lower body melts into the dark
  robe.scale.set(0.36, 0.85, 0.23); robe.position.set(0, -1.32, -0.05); robe.rotation.x = Math.PI;
  for (const s of [-1, 1]) {
    const arm = addBody(new THREE.Mesh(capsule), 0.25);
    arm.scale.set(0.048, 0.36, 0.048);
    arm.position.set(s * 0.365, -0.82, -0.02);
    arm.rotation.z = s * 0.13;
  }
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.PlaneGeometry(0.135, 0.084), mat);
    e.position.set(s * 0.098, 0.04, 0.155);
    e.rotation.y = s * 0.16; // wrap slightly around the head
    if (s < 0) e.scale.x = -1;
    e.renderOrder = 3;
    g.add(e); eyes.push(e);
  }
  const halo = new THREE.PointLight(color, 0, 2.3, 2);
  halo.position.set(0, 0.03, 0.22);
  g.add(halo);
  g.visible = false;
  const pair = {
    group: g, mat, eyes, halo, bodyParts,
    fade: 0, state: 'in', until: 0, blinkAt: 0, blinkEnd: 0, lastNow: 0, bob: 0,
    seed: Math.random() * 20,
  };
  g.userData.pair = pair;
  return pair;
}

export function buildHauntings(scene) {
  const whiteEyes = eyePair('white-eyes', 0xdfe8ff, eyeTexture('#eef3f6', '#8fa3b0', '#d3d8cf'), 0x0a1018);
  const redEyes = eyePair('red-eyes', 0xff2a18, eyeTexture('#ff6a44', '#8f1206', '#b8a89a'), 0x180605);
  scene.add(whiteEyes.group, redEyes.group);

  // crossing shadow: tall dark silhouette that glides across the corridor
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.88, depthWrite: false });
  const shadow = new THREE.Group();
  const sBody = new THREE.Mesh(capsule, shadowMat); sBody.scale.set(0.30, 0.95, 0.16); sBody.position.y = 1.25;
  const sHead = new THREE.Mesh(sphere, shadowMat); sHead.scale.set(0.17, 0.26, 0.15); sHead.position.y = 2.42; sHead.rotation.z = 0.35;
  shadow.add(sBody, sHead);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(capsule, shadowMat);
    arm.scale.set(0.055, 0.62, 0.055); arm.position.set(s * 0.36, 1.35, 0); arm.rotation.z = s * 0.18;
    shadow.add(arm);
  }
  shadow.visible = false;
  scene.add(shadow);

  // pale hand with long fingers that slides on a door/window then retracts
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xa79c86, roughness: 0.55, transparent: true });
  const hand = new THREE.Group();
  const palm = new THREE.Mesh(sphere, skinMat); palm.scale.set(0.075, 0.115, 0.035); hand.add(palm);
  const fingers = [];
  for (let f = 0; f < 5; f++) {
    const len = 0.16 + (f % 3) * 0.045;
    const finger = new THREE.Group();
    finger.position.set(-0.058 + f * 0.029, 0.10, 0);
    const seg = new THREE.Mesh(capsule, skinMat); seg.scale.set(0.013, len / 2, 0.013); seg.position.y = len / 2;
    const claw = new THREE.Mesh(cone, skinMat); claw.scale.set(0.010, 0.08, 0.010); claw.position.y = len + 0.03;
    finger.add(seg, claw);
    finger.rotation.z = (f - 2) * 0.16;
    hand.add(finger); fingers.push(finger);
  }
  hand.visible = false;
  scene.add(hand);

  // momentary face: pale stretched face, hollow eyes, appears for <1s
  const face = new THREE.Group();
  const fSkin = new THREE.MeshStandardMaterial({ color: 0xb3a88f, roughness: 0.5, transparent: true });
  const fDark = new THREE.MeshStandardMaterial({ color: 0x010101, roughness: 1, transparent: true });
  const skull = new THREE.Mesh(sphere, fSkin); skull.scale.set(0.165, 0.30, 0.19); face.add(skull);
  const faceEyeTex = eyeTexture('#ff5a3c', '#8f1206', '#b8a89a');
  for (const [s, w, y] of [[-1, 0.088, 0.095], [1, 0.076, 0.062]]) {
    const socket = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.625),
      new THREE.MeshBasicMaterial({ map: faceEyeTex, transparent: true, depthWrite: false }));
    socket.position.set(s * 0.064, y, 0.175);
    if (s < 0) socket.scale.x = -1;
    face.add(socket);
  }
  const maw = new THREE.Mesh(sphere, fDark); maw.scale.set(0.070, 0.19, 0.05); maw.position.set(0, -0.20, 0.115); face.add(maw);
  const faceGlow = new THREE.PointLight(0x93a3b5, 0.9, 1.6, 2); faceGlow.position.set(0, 0, 0.5); face.add(faceGlow);
  face.visible = false;
  scene.add(face);

  return {
    whiteEyes, redEyes, shadow, hand, fingers, face,
    mats: [skinMat, fSkin, fDark],
    shadowAnim: null, handAnim: null, faceUntil: 0,
  };
}

// Place an eye pair in darkness ahead/side of player (hospital or forest);
// returns false if blocked/out of bounds.
export function placeEyes(pair, px, pz, yaw, now, blockedFn) {
  const inForest = pz > 13.2;
  for (let tries = 0; tries < 8; tries++) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const ang = yaw + side * (0.32 + Math.random() * 0.85);
    const dist = inForest ? 5 + Math.random() * 6.5 : 4.5 + Math.random() * 5.5;
    const x = px - Math.sin(ang) * dist, z = pz - Math.cos(ang) * dist;
    if (inForest) { if (x < -44 || x > 44 || z < 14.2 || z > 67) continue; }
    else if (x < -19.3 || x > 19.3 || z < -12.3 || z > 12.3) continue;
    if (blockedFn(px, pz, x, z)) continue;
    pair.group.position.set(x, 1.52 + Math.random() * 0.42, z);
    pair.group.rotation.set(0, Math.atan2(px - x, pz - z), 0);
    pair.group.visible = true;
    pair.fade = 0;
    pair.state = 'in';
    pair.bob = 0;
    pair.lastNow = now;
    pair.until = now + 5 + Math.random() * 3;
    pair.blinkAt = now + 0.8 + Math.random() * 1.6;
    pair.blinkEnd = 0;
    return true;
  }
  return false;
}

// Per-frame update. ctx: {now, t, px, pz, yaw, flashlightOn, lookDiffTo(x,z)}
// Returns array of event names that fired this frame ('eyesVanish','faceGone').
export function updateHauntings(h, ctx) {
  const events = [];
  for (const pair of [h.whiteEyes, h.redEyes]) {
    if (!pair.group.visible) continue;
    const p = pair.group.position;
    const dt = Math.min(0.25, Math.max(0, ctx.now - (pair.lastNow || ctx.now)));
    pair.lastNow = ctx.now;
    const dist = Math.hypot(p.x - ctx.px, p.z - ctx.pz);
    const lookDiff = ctx.lookDiffTo(p.x, p.z);
    const stared = Math.abs(lookDiff) < 0.30;
    // fade in slowly; dissolve (time-based, ~0.95s) when the flashlight
    // catches it, when you get too close, or when its time runs out
    if (pair.state === 'in') {
      pair.fade = Math.min(1, pair.fade + dt / 0.4);
      if (ctx.now > pair.until || (stared && ctx.flashlightOn && dist < 12) || dist < 2.4) pair.state = 'out';
    } else {
      pair.fade -= dt / 0.95;
      if (pair.fade <= 0) {
        pair.fade = 0;
        pair.group.visible = false;
        events.push('eyesVanish');
        continue;
      }
    }
    // blink: lids close smoothly, reopen, reschedule (sometimes a double blink)
    let lid = 1;
    if (ctx.now > pair.blinkAt && !pair.blinkEnd) pair.blinkEnd = ctx.now + 0.17;
    if (pair.blinkEnd) {
      const k = 1 - (pair.blinkEnd - ctx.now) / 0.17;
      lid = 1 - Math.sin(Math.min(1, Math.max(0, k)) * Math.PI) * 0.93;
      if (ctx.now >= pair.blinkEnd) {
        pair.blinkEnd = 0;
        pair.blinkAt = ctx.now + (Math.random() < 0.22 ? 0.34 : 1.7 + Math.random() * 2.8);
      }
    }
    for (const e of pair.eyes) {
      e.scale.y = lid;
      e.position.x = (e === pair.eyes[0] ? -0.098 : 0.098) + Math.max(-0.5, Math.min(0.5, lookDiff)) * 0.014;
    }
    // apply fade to eyes, body silhouette and halo together
    pair.mat.opacity = pair.fade;
    for (const part of pair.bodyParts) part.mesh.material.opacity = part.base * pair.fade;
    pair.halo.intensity = 0.55 * pair.fade * lid * (0.82 + Math.sin(ctx.t * 9 + pair.seed) * 0.18);
    // face the player, with a slow head tilt and breathing bob
    pair.group.rotation.y = Math.atan2(ctx.px - p.x, ctx.pz - p.z);
    pair.group.rotation.z = Math.sin(ctx.t * 0.65 + pair.seed) * 0.05;
    const bob = Math.sin(ctx.t * 1.15 + pair.seed) * 0.028;
    p.y += bob - pair.bob;
    pair.bob = bob;
  }
  if (h.shadowAnim) {
    const a = h.shadowAnim;
    const k = (ctx.now - a.start) / a.dur;
    if (k >= 1) { h.shadow.visible = false; h.shadowAnim = null; }
    else {
      h.shadow.position.set(a.x0 + (a.x1 - a.x0) * k, Math.sin(k * Math.PI * 6) * 0.03, a.z);
      h.shadow.rotation.y = a.x1 > a.x0 ? Math.PI / 2 : -Math.PI / 2;
      h.shadow.rotation.z = Math.sin(ctx.t * 2.2) * 0.05;
    }
  }
  if (h.handAnim) {
    const a = h.handAnim;
    const k = (ctx.now - a.start) / a.dur;
    if (k >= 1) { h.hand.visible = false; h.handAnim = null; }
    else {
      const slide = Math.sin(Math.min(1, k * 1.15) * Math.PI); // in, drag, retract
      h.hand.position.set(a.x + Math.sin(k * 9) * 0.05, a.y - k * 0.55, a.z);
      h.hand.rotation.z = Math.sin(k * 7) * 0.35;
      h.mats[0].opacity = Math.min(1, slide * 1.6);
      h.fingers.forEach((f, i) => { f.rotation.x = -0.3 + Math.sin(ctx.t * 6 + i * 1.4) * 0.45; });
    }
  }
  if (h.face.visible && ctx.now > h.faceUntil) {
    h.face.visible = false;
    events.push('faceGone');
  }
  return events;
}
