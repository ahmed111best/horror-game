// Hauntings: things in the dark that are not the entity — glowing white/red
// eye pairs that blink and vanish when lit or stared at, a shadow that crosses
// the corridor, a pale hand sliding on a door, a momentary face at the edge
// of vision. All procedural, pooled, near-zero per-frame cost.
import * as THREE from 'three';

const sphere = new THREE.SphereGeometry(1, 10, 8);
const capsule = new THREE.CapsuleGeometry(1, 1, 3, 7);
const cone = new THREE.ConeGeometry(1, 1, 7);

// Realistic eye drawn once per colour: dark socket, veined sclera, radial
// iris, black pupil, wet specular highlight, black tear streak below.
function eyeTexture(irisInner, irisOuter, sclera) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 384;
  const ctx = c.getContext('2d');
  // socket shadow
  let g = ctx.createRadialGradient(128, 150, 10, 128, 150, 130);
  g.addColorStop(0, 'rgba(0,0,0,0.92)'); g.addColorStop(0.75, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(128, 150, 118, 140, 0, 0, 7); ctx.fill();
  // almond sclera
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(28, 150); ctx.quadraticCurveTo(128, 52, 228, 150);
  ctx.quadraticCurveTo(128, 238, 28, 150); ctx.closePath(); ctx.clip();
  g = ctx.createRadialGradient(128, 145, 8, 128, 150, 120);
  g.addColorStop(0, sclera); g.addColorStop(0.8, '#6d6a5e'); g.addColorStop(1, '#26241e');
  ctx.fillStyle = g; ctx.fillRect(0, 40, 256, 220);
  // veins
  ctx.strokeStyle = 'rgba(140,30,22,0.55)';
  for (let i = 0; i < 26; i++) {
    ctx.lineWidth = 1 + Math.random() * 1.6;
    const a = Math.random() * 6.28, r0 = 52 + Math.random() * 18;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * r0, 150 + Math.sin(a) * r0 * 0.8);
    ctx.quadraticCurveTo(128 + Math.cos(a) * (r0 + 26), 150 + Math.sin(a) * (r0 + 30) * 0.8 + (Math.random()-0.5)*14,
      128 + Math.cos(a) * 112, 150 + Math.sin(a) * 82);
    ctx.stroke();
  }
  // iris with radial fibres
  g = ctx.createRadialGradient(128, 150, 4, 128, 150, 54);
  g.addColorStop(0, irisInner); g.addColorStop(0.72, irisOuter); g.addColorStop(0.94, '#0a0908'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(128, 150, 54, 0, 7); ctx.fill();
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * 6.28;
    ctx.strokeStyle = `rgba(0,0,0,${0.12 + Math.random() * 0.3})`; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(128 + Math.cos(a) * 20, 150 + Math.sin(a) * 20);
    ctx.lineTo(128 + Math.cos(a) * 52, 150 + Math.sin(a) * 52); ctx.stroke();
  }
  // pupil + wet highlight
  ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(128, 150, 19, 26, 0, 0, 7); ctx.fill();
  g = ctx.createRadialGradient(112, 128, 1, 112, 128, 15);
  g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(112, 128, 15, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.arc(146, 172, 5, 0, 7); ctx.fill();
  ctx.restore();
  // eyelid shadow top + black tear streak
  g = ctx.createLinearGradient(0, 52, 0, 150);
  g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(20, 44, 216, 110);
  g = ctx.createLinearGradient(0, 205, 0, 384);
  g.addColorStop(0, 'rgba(5,4,4,0.88)'); g.addColorStop(1, 'rgba(5,4,4,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(112, 205); ctx.lineTo(144, 205); ctx.lineTo(136, 384); ctx.lineTo(120, 384); ctx.closePath(); ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function eyePair(color, emissive, tex) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.255), mat);
    e.position.x = s * 0.105;
    if (s < 0) e.scale.x = -1;
    g.add(e); eyes.push(e);
  }
  const halo = new THREE.PointLight(color, 0.7, 2.0, 2);
  g.add(halo);
  g.visible = false;
  return { group: g, mat, eyes, halo, until: 0, blinkAt: 0 };
}

export function buildHauntings(scene) {
  const whiteEyes = eyePair(0xdfe8ff, 0xcfe0ff, eyeTexture('#e8eef2', '#7d8b96', '#cfd4cc'));
  const redEyes = eyePair(0xff2a18, 0xff1a08, eyeTexture('#ff5a3c', '#8f1206', '#b8a89a'));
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
  for (const [s, w, y] of [[-1, 0.15, 0.10], [1, 0.12, 0.06]]) {
    const socket = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 1.5),
      new THREE.MeshBasicMaterial({ map: faceEyeTex, transparent: true, depthWrite: false }));
    socket.position.set(s * 0.072, y, 0.175);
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

// Place an eye pair in darkness ahead/side of player; returns false if blocked/out of bounds.
export function placeEyes(pair, px, pz, yaw, now, blockedFn) {
  for (let tries = 0; tries < 6; tries++) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const ang = yaw + side * (0.35 + Math.random() * 0.85);
    const dist = 4.5 + Math.random() * 5.5;
    const x = px - Math.sin(ang) * dist, z = pz - Math.cos(ang) * dist;
    if (x < -19.3 || x > 19.3 || z < -12.3 || z > 12.3) continue;
    if (blockedFn(px, pz, x, z)) continue;
    pair.group.position.set(x, 1.35 + Math.random() * 0.85, z);
    pair.group.rotation.y = Math.atan2(px - x, pz - z);
    pair.group.visible = true;
    pair.mat.opacity = 1;
    pair.until = now + 2.2 + Math.random() * 2.4;
    pair.blinkAt = now + 0.7 + Math.random() * 1.2;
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
    const dist = Math.hypot(p.x - ctx.px, p.z - ctx.pz);
    const stared = Math.abs(ctx.lookDiffTo(p.x, p.z)) < 0.30;
    // blink: eyelids scale shut briefly, reopen — or never reopen
    const blinking = ctx.now > pair.blinkAt && ctx.now < pair.blinkAt + 0.16;
    const lid = blinking ? 0.08 : 1;
    for (const e of pair.eyes) e.scale.y = lid;
    pair.halo.intensity = 0.7 * lid * (0.8 + Math.sin(ctx.t * 9 + p.x) * 0.2);
    // pupils track the player slightly
    pair.group.rotation.y = Math.atan2(ctx.px - p.x, ctx.pz - p.z);
    if (ctx.now > pair.until || (stared && ctx.flashlightOn && dist < 11) || dist < 2.2) {
      pair.mat.opacity -= 0.14; // dissolve
      if (pair.mat.opacity <= 0) { pair.group.visible = false; events.push('eyesVanish'); }
    }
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
