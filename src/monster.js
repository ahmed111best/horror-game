// The Entity v2: ~2.9m of wrong anatomy. Asymmetric, hunched, elongated neck,
// head cocked at an impossible angle, huge hollow uneven eyes, a vertical
// jaw that unhinges, arms of different lengths ending in too many fingers,
// visible ribs and spine knobs, legs that bend the wrong way when it crawls.
// No gore — dread is silhouette, face, contortion and sound.
// Performance: shared geometries/materials, <70 meshes, one dim aura light.
import * as THREE from 'three';

const GEO = {
  sphere: new THREE.SphereGeometry(1, 14, 11),
  cone: new THREE.ConeGeometry(1, 1, 7),
  capsule: new THREE.CapsuleGeometry(1, 1, 3, 8),
  cylinder: new THREE.CylinderGeometry(1, 1, 1, 10, 1),
  torus: new THREE.TorusGeometry(1, 0.09, 6, 18, Math.PI * 1.25),
};
function mesh(geo, mat, sx, sy, sz, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz); m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

export function buildMonster() {
  const g = new THREE.Group();
  const robeMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 1 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x8d816c, roughness: 0.42, metalness: 0.02 });
  const boneMat = new THREE.MeshStandardMaterial({ color: 0xa79a7e, roughness: 0.45 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x010101, roughness: 1 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x7a0f04, emissiveIntensity: 1.4, roughness: 1 });

  const body = new THREE.Group(); g.add(body); // contorts as one wrong spine

  // --- tattered shroud: narrow, too tall, torn strips dragging ---
  const robe = mesh(GEO.cylinder, robeMat, 0.34, 2.15, 0.34, 0, 1.08, 0);
  robe.geometry = new THREE.CylinderGeometry(0.55, 1.45, 1, 13, 3); // flare at hem
  body.add(robe);
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * Math.PI * 2 + (i % 3) * 0.14;
    const len = 0.45 + ((i * 37) % 10) / 22;
    const strip = mesh(GEO.cone, robeMat, 0.055, len, 0.055, Math.cos(a) * 0.47, len / 2 - 0.04, Math.sin(a) * 0.47);
    strip.rotation.set(-Math.sin(a) * 0.42, 0, Math.cos(a) * 0.42 + Math.PI);
    body.add(strip);
  }
  // hunched ribcage pushing through the shroud, tilted off-axis
  const chest = mesh(GEO.sphere, robeMat, 0.34, 0.52, 0.27, 0.05, 2.18, 0.02);
  chest.rotation.z = 0.16; body.add(chest);
  for (let i = 0; i < 5; i++) { // ribs, uneven spacing
    const rib = mesh(GEO.torus, boneMat, 0.23 - i * 0.018, 0.23 - i * 0.018, 0.23 - i * 0.018, 0.04, 2.30 - i * 0.12, 0.05);
    rib.rotation.set(Math.PI / 2 + 0.35, 0, Math.PI * 0.88 + i * 0.05);
    rib.scale.z = (0.23 - i * 0.018) * 0.75;
    body.add(rib);
  }
  // spine knobs down the hunched back
  for (let i = 0; i < 7; i++) {
    const knob = mesh(GEO.cone, boneMat, 0.045, 0.16 - i * 0.008, 0.045, 0.03 + Math.sin(i * 1.7) * 0.03, 2.55 - i * 0.19, -0.30 + i * 0.012);
    knob.rotation.x = -1.15;
    body.add(knob);
  }
  // one shoulder higher than the other — permanent wrongness
  const shoulderPadL = mesh(GEO.sphere, robeMat, 0.17, 0.13, 0.16, -0.34, 2.52, 0);
  const shoulderPadR = mesh(GEO.sphere, robeMat, 0.15, 0.11, 0.15, 0.36, 2.34, 0);
  body.add(shoulderPadL, shoulderPadR);

  // --- long bent neck + head ---
  const neck = new THREE.Group(); neck.position.set(-0.04, 2.52, 0.03); body.add(neck);
  const neckMesh = mesh(GEO.capsule, skinMat, 0.075, 0.30, 0.075, 0.02, 0.14, 0);
  neckMesh.rotation.z = -0.28; neck.add(neckMesh);
  for (let i = 0; i < 3; i++) { // throat rings
    const ring = mesh(GEO.torus, skinMat, 0.085, 0.085, 0.085, 0.045 + i * 0.035, 0.06 + i * 0.11, 0);
    ring.rotation.x = Math.PI / 2 - 0.25;
    neck.add(ring);
  }
  const headPivot = new THREE.Group(); headPivot.position.set(0.13, 0.38, 0.02); neck.add(headPivot);
  const head = mesh(GEO.sphere, skinMat, 0.19, 0.34, 0.21, 0, 0.05, 0.02); // stretched skull
  headPivot.add(head);
  const brow = mesh(GEO.sphere, skinMat, 0.16, 0.045, 0.08, 0, 0.25, 0.10);
  headPivot.add(brow);
  // sunken cheeks: dark hollows
  for (const s of [-1, 1]) {
    const cheek = mesh(GEO.sphere, darkMat, 0.055, 0.10, 0.03, s * 0.115, -0.08, 0.125);
    cheek.rotation.z = s * 0.3; headPivot.add(cheek);
  }
  // huge uneven hollow eyes — left bigger and higher than right
  const eyes = [];
  for (const [s, r, y] of [[-1, 0.062, 0.115], [1, 0.047, 0.075]]) {
    const socket = mesh(GEO.sphere, darkMat, r, r * 1.65, r * 0.6, s * 0.072, y, 0.145);
    socket.rotation.z = s * -0.18;
    headPivot.add(socket);
    const pupil = mesh(GEO.sphere, eyeMat, 0.016, 0.026, 0.012, s * 0.072, y - 0.02, 0.178);
    headPivot.add(pupil); eyes.push(pupil);
    // black tear streak running down from each eye
    const streak = mesh(GEO.capsule, darkMat, 0.007, 0.045, 0.005, s * 0.075, y - 0.20, 0.148);
    streak.rotation.z = s * 0.10; headPivot.add(streak);
  }
  // nostril slits
  for (const s of [-1, 1]) headPivot.add(mesh(GEO.sphere, darkMat, 0.014, 0.030, 0.012, s * 0.030, -0.045, 0.175));
  // --- unhinging vertical jaw with needle teeth ---
  const jawPivot = new THREE.Group(); jawPivot.position.set(0, -0.14, 0.08); headPivot.add(jawPivot);
  const jaw = mesh(GEO.sphere, skinMat, 0.105, 0.15, 0.115, 0, -0.12, 0.02);
  jawPivot.add(jaw);
  const mouth = mesh(GEO.sphere, darkMat, 0.075, 0.13, 0.05, 0, -0.11, 0.115); // black maw
  jawPivot.add(mouth);
  const teeth = new THREE.Group(); jawPivot.add(teeth);
  for (let i = 0; i < 9; i++) { // upper needle teeth hanging into the maw
    const x = -0.055 + i * 0.0138;
    const tooth = mesh(GEO.cone, boneMat, 0.0085, 0.075 + (i % 3) * 0.03, 0.0085, x, -0.045 - (i % 2) * 0.012, 0.145);
    tooth.rotation.x = Math.PI + (i - 4) * 0.05;
    teeth.add(tooth);
  }
  for (let i = 0; i < 7; i++) { // lower teeth, crooked
    const x = -0.045 + i * 0.015;
    const tooth = mesh(GEO.cone, boneMat, 0.008, 0.06 + ((i * 29) % 3) * 0.025, 0.008, x, -0.30, 0.135);
    tooth.rotation.z = (i - 3) * 0.14;
    teeth.add(tooth);
  }
  // stringy hair strands clinging to the skull
  for (let i = 0; i < 11; i++) {
    const a = -2.4 + i * 0.42;
    const len = 0.20 + ((i * 53) % 10) / 40;
    const strand = mesh(GEO.capsule, darkMat, 0.006, len / 3, 0.006, Math.sin(a) * 0.145, 0.16 - len / 2, Math.cos(a) * 0.13 - 0.07);
    strand.rotation.z = Math.sin(a) * 0.22;
    headPivot.add(strand);
  }

  // --- arms: different lengths, extra joints, too many fingers ---
  const arms = [];
  const armSpec = [
    { side: -1, y: 2.50, upper: 0.78, fore: 0.86, fingers: 6 },  // left drags on floor
    { side: 1, y: 2.32, upper: 0.66, fore: 0.70, fingers: 5 },
  ];
  for (const spec of armSpec) {
    const shoulder = new THREE.Group(); shoulder.position.set(spec.side * 0.36, spec.y, 0); body.add(shoulder);
    const upper = mesh(GEO.capsule, robeMat, 0.062, spec.upper / 2, 0.062, 0, -spec.upper / 2, 0);
    shoulder.add(upper);
    const elbow = new THREE.Group(); elbow.position.y = -spec.upper; shoulder.add(elbow);
    elbow.add(mesh(GEO.sphere, skinMat, 0.058, 0.058, 0.058)); // knobby elbow
    const fore = mesh(GEO.capsule, skinMat, 0.042, spec.fore / 2, 0.042, 0, -spec.fore / 2, 0);
    elbow.add(fore);
    const wrist = new THREE.Group(); wrist.position.y = -spec.fore; elbow.add(wrist);
    const palm = mesh(GEO.sphere, skinMat, 0.062, 0.115, 0.038, 0, -0.07, 0);
    wrist.add(palm);
    const fingers = [];
    for (let f = 0; f < spec.fingers; f++) {
      const fx = -0.052 + f * (0.104 / (spec.fingers - 1));
      const flen = 0.20 + ((f * 41 + spec.fingers) % 7) * 0.035; // uneven, too long
      const finger = new THREE.Group(); finger.position.set(fx, -0.16, 0.005); wrist.add(finger);
      const seg = mesh(GEO.capsule, skinMat, 0.0125, flen / 2, 0.0125, 0, -flen / 2, 0);
      finger.add(seg);
      const claw = mesh(GEO.cone, boneMat, 0.011, 0.11, 0.011, 0, -flen - 0.04, 0.012);
      claw.rotation.x = Math.PI - 0.35;
      finger.add(claw);
      finger.rotation.z = (f - (spec.fingers - 1) / 2) * 0.17;
      fingers.push(finger);
    }
    shoulder.rotation.z = spec.side * 0.17;
    arms.push({ shoulder, elbow, wrist, fingers, side: spec.side });
  }

  // --- reverse-bent legs under the shroud, visible when it crawls ---
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(s * 0.16, 1.05, -0.05); body.add(hip);
    hip.add(mesh(GEO.capsule, robeMat, 0.07, 0.26, 0.07, 0, -0.28, 0));
    const knee = new THREE.Group(); knee.position.y = -0.55; hip.add(knee);
    knee.add(mesh(GEO.capsule, skinMat, 0.045, 0.24, 0.045, 0, -0.26, 0));
    const foot = mesh(GEO.sphere, skinMat, 0.055, 0.035, 0.13, 0, -0.52, 0.06);
    knee.add(foot);
    for (let toe = 0; toe < 4; toe++) {
      const t = mesh(GEO.cone, boneMat, 0.010, 0.09, 0.010, -0.036 + toe * 0.024, -0.53, 0.20);
      t.rotation.x = Math.PI / 2 + 0.3;
      knee.add(t);
    }
    hip.rotation.x = 0.12;
    legs.push({ hip, knee, side: s });
  }

  // cold aura + sickly face glow so the face reads in darkness
  const aura = new THREE.PointLight(0x2c3e57, 2.6, 5.2, 2);
  aura.position.y = 2.0; g.add(aura);
  const faceGlow = new THREE.PointLight(0x8a97a8, 0.85, 1.5, 2);
  faceGlow.position.set(0.1, 2.85, 0.45); g.add(faceGlow);

  g.visible = false;
  return { group: g, body, neck, headPivot, jawPivot, mouth, arms, legs, robe, aura, faceGlow, eyeMat, eyes };
}

// Deterministic pseudo-random twitch bursts (no allocations, no Math.random).
const twitchAt = (t, seed) => {
  const v = Math.sin(t * 12.9898 + seed * 78.233) * 43758.5453;
  return (v - Math.floor(v)) > 0.965 ? 1 : 0;
};

// t: time, speed: move speed, hunting: bool. Contortion scales with hunting:
// stalking = slow sway + head cocked; hunting = lurching crawl-gallop, jaw
// unhinged, arms reaching and clawing, head snapping side to side.
export function animateMonster(m, t, speed, hunting) {
  const g = m.group;
  const moving = speed > 0.1;
  const hunt = hunting ? 1 : 0;
  const gait = moving ? t * (hunting ? 9.5 : 3.4) : t * 0.9;

  // lurching vertical bob — uneven, like it throws its weight wrong
  g.position.y = moving
    ? Math.abs(Math.sin(gait)) * (hunting ? 0.11 : 0.05) + Math.sin(gait * 0.5) * 0.03
    : Math.sin(t * 0.8) * 0.025;
  // whole-body contortion: spine twists, hunches deeper when hunting
  m.body.rotation.z = Math.sin(t * (hunting ? 4.6 : 0.85)) * (hunting ? 0.10 : 0.045) + 0.05;
  m.body.rotation.x = (hunting ? 0.30 : 0.13) + Math.sin(gait) * (hunting ? 0.09 : 0.03);
  m.body.rotation.y = Math.sin(t * (hunting ? 2.9 : 0.6)) * (hunting ? 0.08 : 0.07);
  const breathe = 1 + Math.sin(t * (hunting ? 5.2 : 1.6)) * (hunting ? 0.035 : 0.02);
  m.body.scale.set(breathe, 1, breathe);

  // neck cranes and snaps; head hangs at a broken angle, twitch bursts
  const snap = twitchAt(Math.floor(t * 7), 3) * 0.85 + twitchAt(Math.floor(t * 5), 9) * -0.6;
  m.neck.rotation.z = -0.18 + Math.sin(t * 0.7) * 0.14 + snap * 0.35;
  m.neck.rotation.x = (hunting ? 0.38 : 0.16) + Math.sin(gait * 0.5) * 0.08;
  m.headPivot.rotation.z = 0.30 + Math.sin(t * 0.55) * 0.20 + snap; // permanently cocked
  m.headPivot.rotation.y = Math.sin(t * (hunting ? 3.1 : 0.45)) * (hunting ? 0.16 : 0.30) + snap * 0.5;
  m.headPivot.rotation.x = (hunting ? 0.18 : -0.06) + Math.sin(t * 1.3) * 0.09;
  // jaw unhinges when hunting, chatters when close/stalking
  const chatter = twitchAt(Math.floor(t * 11), 5) * 0.14;
  m.jawPivot.rotation.x = hunting
    ? -0.38 - Math.sin(t * 7.5) * 0.12
    : -0.10 - Math.sin(t * 1.1) * 0.05 - chatter;
  m.mouth.scale.y = 0.13 * (hunting ? 1.45 + Math.sin(t * 9) * 0.2 : 1);
  m.eyeMat.emissiveIntensity = hunting ? 3.4 + Math.sin(t * 13) * 0.8 : 1.4;
  // pupils jitter independently — they never quite look at the same thing
  m.eyes[0].position.x = -0.072 + Math.sin(t * 7.3) * 0.008;
  m.eyes[1].position.x = 0.072 + Math.cos(t * 6.1) * 0.008;
  m.eyes[0].position.y = 0.095 + Math.sin(t * 5.7) * 0.010;
  m.eyes[1].position.y = 0.055 + Math.cos(t * 8.9) * 0.010;

  // arms: drag and claw; hunting = reaching for you, fingers spasming
  for (const arm of m.arms) {
    const phase = gait + (arm.side > 0 ? Math.PI : 0);
    const swing = moving ? Math.sin(phase) : Math.sin(t * 0.85 + arm.side * 2) * 0.35;
    arm.shoulder.rotation.x = Math.max(-0.85, Math.min(0.35, swing * (hunting ? 0.45 : 0.38) - (hunting ? 0.48 : 0.10)));
    arm.shoulder.rotation.z = arm.side * (0.17 + (hunting ? 0.22 : 0) + Math.sin(t * 2.2 + arm.side) * 0.05);
    arm.elbow.rotation.x = -0.35 - Math.abs(Math.sin(phase + 0.7)) * (hunting ? 0.95 : 0.35) + twitchAt(Math.floor(t * 6), arm.side + 4) * 0.5;
    arm.wrist.rotation.x = Math.sin(t * (hunting ? 8.5 : 2.4) + arm.side) * (hunting ? 0.55 : 0.22);
    arm.wrist.rotation.z = Math.cos(t * 3.7 + arm.side * 3) * 0.3;
    arm.fingers.forEach((finger, i) => {
      finger.rotation.x = -0.25 + Math.sin(t * (hunting ? 10 : 3) + i * 1.35 + arm.side) * (hunting ? 0.6 : 0.25);
    });
  }
  // legs scuttle reverse-bent under the shroud
  for (const leg of m.legs) {
    const phase = gait + (leg.side > 0 ? 0 : Math.PI);
    leg.hip.rotation.x = 0.12 + (moving ? Math.sin(phase) * (hunting ? 0.75 : 0.4) : Math.sin(t * 0.9 + leg.side) * 0.05);
    leg.knee.rotation.x = (moving ? -0.55 - Math.abs(Math.cos(phase)) * (hunting ? 0.9 : 0.5) : -0.18); // bends backward
  }
  m.aura.intensity = hunting ? 4.2 + Math.sin(t * 11) * 0.9 : 2.6;
  m.faceGlow.intensity = hunting ? 1.5 : 0.85;
}
