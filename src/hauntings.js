// Hauntings: things in the dark that are not the entity — glowing white/red
// eye pairs that blink and vanish when lit or stared at, a shadow that crosses
// the corridor, a pale hand sliding on a door, a momentary face at the edge
// of vision. All procedural, pooled, near-zero per-frame cost.
import * as THREE from 'three';

const sphere = new THREE.SphereGeometry(1, 10, 8);
const capsule = new THREE.CapsuleGeometry(1, 1, 3, 7);
const cone = new THREE.ConeGeometry(1, 1, 7);

function eyePair(color, emissive) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive, emissiveIntensity: 3.2, roughness: 1, transparent: true });
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(sphere, mat);
    e.scale.set(0.030, 0.042, 0.020);
    e.position.x = s * 0.085;
    g.add(e); eyes.push(e);
  }
  // faint glow halo
  const halo = new THREE.PointLight(color, 0.55, 1.6, 2);
  g.add(halo);
  g.visible = false;
  return { group: g, mat, eyes, halo, until: 0, blinkAt: 0 };
}

export function buildHauntings(scene) {
  const whiteEyes = eyePair(0xdfe8ff, 0xcfe0ff);
  const redEyes = eyePair(0xff2a18, 0xff1a08);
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
  for (const [s, r, y] of [[-1, 0.060, 0.10], [1, 0.046, 0.06]]) {
    const socket = new THREE.Mesh(sphere, fDark);
    socket.scale.set(r, r * 1.7, r * 0.6); socket.position.set(s * 0.072, y, 0.145);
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
    for (const e of pair.eyes) e.scale.y = 0.042 * lid;
    pair.halo.intensity = 0.55 * lid * (0.8 + Math.sin(ctx.t * 9 + p.x) * 0.2);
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
