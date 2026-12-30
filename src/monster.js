// The Entity: tall, wrong proportions, procedural animation (sway, twitch,
// dragging arms). No gore — dread comes from silhouette, face and motion.
import * as THREE from 'three';

export function buildMonster() {
  const g = new THREE.Group();
  const robeMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.98 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xb9b3a4, roughness: 0.62 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 });

  // tattered robe: stacked cones, wider at base, fades into darkness
  const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.52, 1.95, 14, 3), robeMat);
  robe.position.y = 0.98; robe.castShadow = true; g.add(robe);
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 12), robeMat);
  chest.position.y = 1.92; chest.scale.set(1.05, 1.25, 0.78); chest.castShadow = true; g.add(chest);
  // torn strips at hem
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const strip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.42, 5), robeMat);
    strip.position.set(Math.cos(a) * 0.46, 0.16, Math.sin(a) * 0.46);
    strip.rotation.z = Math.cos(a) * 0.35; strip.rotation.x = -Math.sin(a) * 0.35;
    g.add(strip);
  }
  // head: elongated, pale, tilted wrong
  const headPivot = new THREE.Group(); headPivot.position.y = 2.32; g.add(headPivot);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 18, 16), skinMat);
  head.scale.set(0.86, 1.38, 0.94); head.castShadow = true; headPivot.add(head);
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), skinMat);
  jaw.position.set(0, -0.24, 0.045); jaw.scale.set(0.8, 1.25, 0.85); headPivot.add(jaw);
  // hollow black eyes + faint ember pupils
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x5a0d05, emissiveIntensity: 0.9, roughness: 1 });
  for (const s of [-1, 1]) {
    const socket = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), darkMat);
    socket.position.set(s * 0.068, 0.045, 0.145); socket.scale.set(1, 1.45, 0.55); headPivot.add(socket);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), eyeMat);
    pupil.position.set(s * 0.068, 0.04, 0.172); headPivot.add(pupil);
  }
  // mouth: dark vertical slit, opens when hunting
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), darkMat);
  mouth.position.set(0, -0.185, 0.125); mouth.scale.set(0.55, 1.5, 0.4); headPivot.add(mouth);
  // long arms with claws — reach almost to the floor
  const arms = [];
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Group(); shoulder.position.set(s * 0.3, 2.08, 0); g.add(shoulder);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.62, 4, 8), robeMat);
    upper.position.y = -0.36; upper.castShadow = true; shoulder.add(upper);
    const elbow = new THREE.Group(); elbow.position.y = -0.72; shoulder.add(elbow);
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.58, 4, 8), skinMat);
    fore.position.y = -0.33; fore.castShadow = true; elbow.add(fore);
    const hand = new THREE.Group(); hand.position.y = -0.68; elbow.add(hand);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), skinMat);
    palm.scale.set(0.8, 1.3, 0.5); hand.add(palm);
    for (let f = 0; f < 4; f++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.3, 6), skinMat);
      claw.position.set(-0.045 + f * 0.03, -0.2, 0.01);
      claw.rotation.x = Math.PI; claw.rotation.z = (f - 1.5) * 0.16;
      hand.add(claw);
    }
    shoulder.rotation.z = s * 0.14;
    arms.push({ shoulder, elbow, side: s });
  }
  // faint cold aura light so it reads in darkness (very dim, short range)
  const aura = new THREE.PointLight(0x33455e, 2.2, 4.5, 2);
  aura.position.y = 1.8; g.add(aura);

  g.visible = false;
  return { group: g, headPivot, mouth, arms, robe, aura, eyeMat };
}

// t: time, speed: current move speed, hunting: bool, aggression 0..3
export function animateMonster(m, t, speed, hunting) {
  const g = m.group;
  const moving = speed > 0.1;
  g.position.y = moving ? Math.abs(Math.sin(t * (hunting ? 7.5 : 3.2))) * 0.055 : Math.sin(t * 0.9) * 0.02;
  g.rotation.z = Math.sin(t * (hunting ? 3.7 : 0.8)) * (hunting ? 0.055 : 0.03);
  // head: slow tilt + sudden twitches
  const twitch = (Math.sin(t * 23.7) > 0.985 || Math.sin(t * 17.3 + 2) > 0.99) ? 0.5 : 0;
  m.headPivot.rotation.z = Math.sin(t * 0.55) * 0.24 + twitch;
  m.headPivot.rotation.x = hunting ? 0.32 + Math.sin(t * 5) * 0.06 : 0.14 + Math.sin(t * 0.8) * 0.07;
  m.mouth.scale.y = hunting ? 2.6 + Math.sin(t * 9) * 0.5 : 1.5;
  m.eyeMat.emissiveIntensity = hunting ? 2.4 : 0.9;
  for (const arm of m.arms) {
    const swing = moving ? Math.sin(t * (hunting ? 7.5 : 3.2) + (arm.side > 0 ? Math.PI : 0)) : Math.sin(t * 0.9 + arm.side) * 0.3;
    arm.shoulder.rotation.x = swing * (hunting ? 0.85 : 0.34) - (hunting ? 0.55 : 0.08); // reaches forward when hunting
    arm.elbow.rotation.x = -0.25 - Math.abs(swing) * (hunting ? 0.7 : 0.3);
  }
  m.aura.intensity = hunting ? 3.4 : 2.0;
}
