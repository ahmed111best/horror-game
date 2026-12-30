// Abandoned hospital world: procedural canvas textures, rooms/corridors,
// props, doors, flickering lights. Built for an old laptop: shared geometries,
// shared materials, few real lights, no post-processing.
// Skills: threejs-scene-setup, threejs-materials-lighting (PBR + fitted lights),
// level-design (room graph, gated exit), performance-optimization (shared assets).
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';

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
  t.anisotropy = 8;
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
    grime(ctx, s, 52, 0.45); streaks(ctx, s, 40); cracks(ctx, s, 14);
    // peeling paint patches — small, low contrast (big pale blobs read as polka dots)
    for (let i = 0; i < 16; i++) { ctx.fillStyle = `rgba(96,92,80,${rnd(0.18, 0.42)})`; ctx.beginPath(); ctx.ellipse(Math.random() * s, Math.random() * s * 0.6, rnd(4, 15), rnd(3, 9), Math.random() * 3, 0, 7); ctx.fill(); }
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
    for (let i = 0; i < 5; i++) { // irregular stain rings, not perfect circles
      ctx.strokeStyle = `rgba(88,70,40,${rnd(0.16, 0.34)})`; ctx.lineWidth = rnd(2, 5);
      const cx = Math.random() * s, cy = Math.random() * s, r = rnd(14, 44);
      ctx.beginPath();
      for (let a = 0; a <= 6.4; a += 0.5) { const rr = r * (1 + Math.sin(a * 3 + cx) * 0.16); const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr * 0.8; a === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py); }
      ctx.stroke();
    }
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
    // forest floor: damp dirt, moss, leaf litter, twigs — not a green carpet
    ctx.fillStyle = '#211b13'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) { // dirt / moss patches
      const x = Math.random() * s, y = Math.random() * s, r = rnd(24, 95);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const moss = Math.random() < 0.45;
      g.addColorStop(0, moss ? `rgba(38,52,32,${rnd(0.25, 0.6)})` : `rgba(52,42,28,${rnd(0.25, 0.6)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
    for (let i = 0; i < 5200; i++) { // soil grain
      const v = rnd(18, 66)|0;
      ctx.fillStyle = `rgba(${v + 14},${v},${v * 0.62|0},${rnd(0.25, 0.7)})`;
      ctx.fillRect(Math.random() * s, Math.random() * s, rnd(1, 3.4), rnd(1, 3.4));
    }
    for (let i = 0; i < 1500; i++) { // fallen leaves
      ctx.fillStyle = `rgba(${rnd(72, 128)|0},${rnd(48, 82)|0},${rnd(20, 38)|0},${rnd(0.3, 0.8)})`;
      ctx.beginPath(); ctx.ellipse(Math.random() * s, Math.random() * s, rnd(2.5, 7), rnd(1.2, 3), Math.random() * 3, 0, 7); ctx.fill();
    }
    ctx.lineCap = 'round';
    for (let i = 0; i < 240; i++) { // twigs / rootlets
      ctx.strokeStyle = `rgba(${rnd(30, 58)|0},${rnd(22, 40)|0},16,${rnd(0.4, 0.85)})`;
      ctx.lineWidth = rnd(1, 2.6);
      const x = Math.random() * s, y = Math.random() * s, a = Math.random() * 6.28, l = rnd(8, 34);
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5 + rnd(-4, 4), x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
    for (let i = 0; i < 260; i++) { // pale stones flecks
      const v = rnd(70, 120)|0; ctx.fillStyle = `rgba(${v},${v},${v - 6},${rnd(0.25, 0.6)})`;
      ctx.beginPath(); ctx.ellipse(Math.random() * s, Math.random() * s, rnd(1, 3.6), rnd(0.8, 2.4), Math.random() * 3, 0, 7); ctx.fill();
    }
    grime(ctx, s, 42, 0.55);
  });
  const bark = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#33291f'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 130; i++) { // vertical bark plates / fissures
      const x = Math.random() * s, w = rnd(3, 13), dark = Math.random() < 0.55;
      ctx.fillStyle = dark ? `rgba(16,12,8,${rnd(0.35, 0.8)})` : `rgba(${rnd(86, 122)|0},${rnd(70, 96)|0},${rnd(50, 70)|0},${rnd(0.25, 0.6)})`;
      ctx.beginPath();
      ctx.moveTo(x, -6);
      ctx.quadraticCurveTo(x + rnd(-7, 7), s * 0.5, x + rnd(-5, 5), s + 6);
      ctx.lineTo(x + w, s + 6); ctx.quadraticCurveTo(x + w + rnd(-7, 7), s * 0.5, x + w, -6);
      ctx.closePath(); ctx.fill();
    }
    for (let i = 0; i < 26; i++) { // deep cracks
      ctx.strokeStyle = `rgba(8,6,4,${rnd(0.5, 0.9)})`; ctx.lineWidth = rnd(1.2, 3);
      let x = Math.random() * s, y = Math.random() * s * 0.4;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let j = 0; j < 6; j++) { x += rnd(-6, 6); y += rnd(14, 42); ctx.lineTo(x, y); }
      ctx.stroke();
    }
    for (let i = 0; i < 7; i++) { // knots
      const x = Math.random() * s, y = Math.random() * s;
      ctx.strokeStyle = 'rgba(20,14,9,0.8)'; ctx.lineWidth = 2;
      for (let r = 3; r < 12; r += 3) { ctx.beginPath(); ctx.ellipse(x, y, r * 0.75, r, 0.2, 0, 7); ctx.stroke(); }
    }
    for (let i = 0; i < 30; i++) { // moss creeping up the base
      const x = Math.random() * s, y = s - Math.random() * s * 0.42, r = rnd(6, 26);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(44,62,36,${rnd(0.2, 0.5)})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
  });
  const pathTex = canvasTex(256, (ctx, s) => {
    // worn dirt track: pale centre, two dark ruts, stones, leaf drift, soft alpha edges
    ctx.fillStyle = '#4b3f2f'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 3800; i++) {
      const v = rnd(34, 96)|0;
      ctx.fillStyle = `rgba(${v + 18},${v},${v * 0.66|0},${rnd(0.3, 0.75)})`;
      ctx.fillRect(Math.random() * s, Math.random() * s, rnd(1, 4), rnd(1, 4));
    }
    let g = ctx.createLinearGradient(0, 0, s, 0);
    g.addColorStop(0, 'rgba(20,16,10,0.75)'); g.addColorStop(0.22, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(146,128,98,0.34)'); g.addColorStop(0.78, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(20,16,10,0.75)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    for (const rx of [0.30, 0.70]) { // wheel / foot ruts
      g = ctx.createLinearGradient(s * (rx - 0.09), 0, s * (rx + 0.09), 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(24,19,12,0.62)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(s * (rx - 0.09), 0, s * 0.18, s);
    }
    for (let i = 0; i < 420; i++) { // leaves drifted onto the track
      ctx.fillStyle = `rgba(${rnd(70, 108)|0},${rnd(46, 68)|0},24,${rnd(0.16, 0.42)})`;
      ctx.beginPath(); ctx.ellipse(Math.random() * s, Math.random() * s, rnd(2, 6), rnd(1, 2.6), Math.random() * 3, 0, 7); ctx.fill();
    }
    for (let i = 0; i < 190; i++) { const v = rnd(78, 132)|0; ctx.fillStyle = `rgba(${v},${v - 4},${v - 14},${rnd(0.35, 0.8)})`; ctx.beginPath(); ctx.ellipse(Math.random() * s, Math.random() * s, rnd(1.2, 4.4), rnd(1, 3), Math.random() * 3, 0, 7); ctx.fill(); }
    ctx.globalCompositeOperation = 'destination-out'; // fade both edges into the forest floor
    g = ctx.createLinearGradient(0, 0, s, 0);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.16, 'rgba(0,0,0,0)');
    g.addColorStop(0.84, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    ctx.globalCompositeOperation = 'source-over';
  });
  const grassTex = canvasTex(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s); ctx.lineCap = 'round';
    for (let i = 0; i < 88; i++) { // dead / straw blades, a few still olive
      const x = s * 0.5 + (Math.random() - 0.5) * s * 0.62;
      const h = s * rnd(0.42, 0.96), bend = (Math.random() - 0.5) * s * 0.55;
      const dead = Math.random() < 0.72;
      ctx.strokeStyle = dead ? `rgba(${rnd(92, 124)|0},${rnd(80, 102)|0},${rnd(54, 74)|0},0.95)`
                             : `rgba(${rnd(52, 80)|0},${rnd(72, 98)|0},${rnd(36, 52)|0},0.95)`;
      ctx.lineWidth = rnd(1.5, 3.1);
      ctx.beginPath(); ctx.moveTo(x, s);
      ctx.quadraticCurveTo(x + bend * 0.25, s - h * 0.62, x + bend, s - h);
      ctx.stroke();
    }
    for (let i = 0; i < 12; i++) { // seed heads
      const x = s * 0.5 + (Math.random() - 0.5) * s * 0.5, y = s * rnd(0.08, 0.4);
      ctx.fillStyle = 'rgba(150,128,86,0.9)';
      ctx.beginPath(); ctx.ellipse(x, y, 3.4, 9, rnd(-0.5, 0.5), 0, 7); ctx.fill();
    }
  }, false);
  const brushTex = canvasTex(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s); ctx.lineCap = 'round';
    const twig = (x, y, ang, len, w, depth) => {
      if (depth === 0 || len < 7) return;
      const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
      ctx.strokeStyle = `rgba(${rnd(26, 48)|0},${rnd(20, 36)|0},16,0.96)`; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
      if (Math.random() < 0.4) { ctx.fillStyle = `rgba(${rnd(84, 120)|0},${rnd(56, 78)|0},28,0.75)`; ctx.beginPath(); ctx.ellipse(x2, y2, rnd(3, 7), rnd(2, 4), ang, 0, 7); ctx.fill(); }
      twig(x2, y2, ang + rnd(-0.55, -0.12), len * rnd(0.62, 0.82), Math.max(1, w * 0.68), depth - 1);
      twig(x2, y2, ang + rnd(0.12, 0.55), len * rnd(0.62, 0.82), Math.max(1, w * 0.68), depth - 1);
    };
    for (let i = 0; i < 6; i++) twig(s * 0.5 + (Math.random() - 0.5) * 36, s, -Math.PI / 2 + rnd(-0.5, 0.5), s * rnd(0.3, 0.42), 5.5, 5);
  }, false);
  const moonTex = canvasTex(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const g = ctx.createRadialGradient(s * 0.42, s * 0.4, 8, s / 2, s / 2, s * 0.48);
    g.addColorStop(0, '#f4f7fb'); g.addColorStop(0.78, '#cfd9e6'); g.addColorStop(1, '#9fb0c4');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.47, 0, 7); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(s / 2, s / 2, s * 0.47, 0, 7); ctx.clip();
    for (let i = 0; i < 34; i++) { // maria + craters
      const x = s / 2 + (Math.random() - 0.5) * s * 0.8, y = s / 2 + (Math.random() - 0.5) * s * 0.8, r = rnd(5, 30);
      const cg = ctx.createRadialGradient(x, y, 0, x, y, r);
      cg.addColorStop(0, `rgba(120,134,152,${rnd(0.16, 0.42)})`); cg.addColorStop(1, 'rgba(120,134,152,0)');
      ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
    const term = ctx.createLinearGradient(s * 0.55, 0, s, 0); // terminator shading
    term.addColorStop(0, 'rgba(70,86,110,0)'); term.addColorStop(1, 'rgba(70,86,110,0.5)');
    ctx.fillStyle = term; ctx.fillRect(0, 0, s, s);
    ctx.restore();
  }, false);
  const skyTex = canvasTex(256, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, '#04070d'); g.addColorStop(0.55, '#0a1220'); g.addColorStop(0.86, '#16222f'); g.addColorStop(1, '#1d2a33');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    const glow = ctx.createRadialGradient(s * 0.46, s * 0.52, 4, s * 0.46, s * 0.52, s * 0.55);
    glow.addColorStop(0, 'rgba(150,175,210,0.20)'); glow.addColorStop(1, 'rgba(150,175,210,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, s, s);
  }, false);
  const stumpTex = canvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#6d573c'; ctx.fillRect(0, 0, s, s);
    for (let r = s * 0.48; r > 3; r -= rnd(4, 8)) {
      ctx.strokeStyle = `rgba(${rnd(52, 84)|0},${rnd(38, 60)|0},24,0.75)`; ctx.lineWidth = rnd(1.4, 3);
      ctx.beginPath(); ctx.arc(s / 2 + rnd(-3, 3), s / 2 + rnd(-3, 3), r, 0, 7); ctx.stroke();
    }
    grime(ctx, s, 8, 0.4);
  }, false);
  return { wall, floor, ceil, door, concrete, metal, wood, sheet, ground, bark, pathTex, grassTex, brushTex, moonTex, skyTex, stumpTex };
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
    wall: new THREE.MeshStandardMaterial({ map: tex.wall, bumpMap: tex.wall, bumpScale: 0.18, roughness: 0.94 }),
    concrete: new THREE.MeshStandardMaterial({ map: tex.concrete, bumpMap: tex.concrete, bumpScale: 0.25, roughness: 0.97 }),
    floor: new THREE.MeshStandardMaterial({ map: tex.floor, bumpMap: tex.floor, bumpScale: 0.12, roughness: 0.42, metalness: 0.08 }),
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
  // Ready-made CC0 PBR textures (ambientCG, assets/textures/LICENSES.md) swap
  // in over the procedural canvas maps once loaded; procedural = instant fallback.
  const texLoader = new THREE.TextureLoader();
  function applyPBR(mat, name, rx = 1, ry = 1, tint = 0xffffff) {
    const load = (suffix, srgb) => {
      const t = texLoader.load(`assets/textures/${name}${suffix}.jpg`, () => { mat.needsUpdate = true; });
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    mat.map = load('', true);
    mat.normalMap = load('-normal', false);
    mat.roughnessMap = load('-rough', false);
    mat.bumpMap = null; mat.color.set(tint); mat.needsUpdate = true;
    return mat;
  }
  applyPBR(M.wall, 'wall', 1, 1, 0xaeb8a6);
  applyPBR(M.concrete, 'wall', 2, 1, 0x6d7268);
  applyPBR(M.floor, 'floor', 16, 11, 0x9aa294);
  applyPBR(M.metal, 'metal', 1, 1, 0x9aa19c);
  applyPBR(M.wood, 'wood', 1, 1, 0x8a7a68);
  applyPBR(M.door, 'wood', 1, 1, 0x5f6d63);

  const colliders = [];   // {minX,maxX,minZ,maxZ} for player/monster/LOS
  // Ready-made CC0 models (Kenney / Poly Haven, see README) replace the
  // procedural furniture/forest pieces once loaded; procedural stays as
  // instant fallback if a model fails to load.
  const modelSwaps = [];  // {kind, hide, x, z, ry, w, d, h}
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
      wallMats.set(bucket, applyPBR(new THREE.MeshStandardMaterial({ map: t, roughness: 0.94 }), 'wall', bucket, 1, 0x8f9a8c));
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
  const exitGlow = new THREE.PointLight(0x3dff7a, 7, 8, 1.8);
  exitGlow.position.set(-16, 2.5, 12.2); group.add(exitGlow);
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0x2fe66a, transparent: true, opacity: 0.75 });
  for (let i = 0; i < 4; i++) {
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.55, 3), arrowMat);
    arrow.rotation.x = Math.PI / 2; arrow.rotation.z = Math.PI;
    arrow.position.set(-16, 0.03, 9.6 + i * 0.95);
    group.add(arrow);
  }
  const outsideLamp = new THREE.PointLight(0xffc98a, 16, 15, 1.8);
  outsideLamp.position.set(-16, 3.2, 15.2); group.add(outsideLamp);

  // ---- lights: few real ones, flickering tubes (materials-lighting skill) ----
  scene.add(new THREE.HemisphereLight(0x2c3848, 0x0b0c0a, 0.34));
  scene.add(new THREE.AmbientLight(0x1a2029, 0.42));
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0xdfe8dd, emissive: 0xcfe4d2, emissiveIntensity: 2.0 });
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
    if (!body) modelSwaps.push({ kind: 'bed', hide: g, x, z, ry, w: 0.98, d: 2.12 });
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
    modelSwaps.push({ kind: mat === M.wood ? 'bookcase' : 'cabinet', hide: g, x, z, ry, w: 1.12, d: 0.48, h: 1.92 });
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
    modelSwaps.push({ kind: 'table', hide: g, x, z, ry, w: w * 0.96, d: 0.84 });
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
    modelSwaps.push({ kind: 'shelf', hide: g, x, z, ry, w: 2.2, d: 0.46, h: 2.0 });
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
    const cg = new THREE.Group(); group.add(cg);
    const seat = box(M.plastic, 0.52, 0.07, 0.5, -19.2, 0.47, 4.2 + i * 1.05, { collide: true });
    const backr = box(M.plastic, 0.52, 0.55, 0.07, -19.45, 0.8, 4.2 + i * 1.05);
    cg.attach(seat); cg.attach(backr);
    modelSwaps.push({ kind: 'chair', hide: cg, x: -19.25, z: 4.2 + i * 1.05, ry: Math.PI / 2, w: 0.52, d: 0.52 });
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
    const tg = new THREE.Group(); group.add(tg);
    tg.attach(cyl(M.ceramic, 0.21, 0.16, 0.42, x, 0.21, 12.35, 12));
    tg.attach(box(M.ceramic, 0.44, 0.55, 0.18, x, 0.72, 12.72));
    const seat = cyl(M.ceramic, 0.24, 0.24, 0.06, x, 0.45, 12.3, 14); seat.scale.z = 1.25;
    tg.attach(seat);
    modelSwaps.push({ kind: 'toilet', hide: tg, x, z: 12.42, ry: Math.PI, w: 0.46, d: 0.68 });
  }
  box(M.plastic, 0.06, 1.9, 1.7, 3.15, 0.95, 11.9, { collide: true });
  for (let i = 0; i < 3; i++) {
    const sg = new THREE.Group(); group.add(sg);
    sg.attach(box(M.ceramic, 0.62, 0.14, 0.5, -2.4 + i * 2.2, 0.86, 3.1, { collide: true }));
    sg.attach(cyl(M.ceramic, 0.09, 0.13, 0.8, -2.4 + i * 2.2, 0.42, 3.1, 10));
    modelSwaps.push({ kind: 'sink', hide: sg, x: -2.4 + i * 2.2, z: 3.1, ry: 0, w: 0.62, d: 0.52 });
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
  // corridor architecture: skirting boards, ceiling pipes, faded notices, puddles
  for (const zs of [-1.63, 1.63]) {
    // skirting + chair rail, segmented so they never cross a doorway
    const edges = [-19.8, -16.7, -15.3, -8.7, -7.3, -0.7, 0.7, 7.3, 8.7, 15.3, 16.7, 19.8];
    for (let i = 0; i < edges.length; i += 2) {
      const len = edges[i + 1] - edges[i], mid = (edges[i] + edges[i + 1]) / 2;
      box(M.darkMetal, len, 0.16, 0.05, mid, 0.08, zs);
      box(M.wood, len, 0.07, 0.045, mid, 1.12, zs);
    }
  }
  for (const [pz, pr, pm] of [[-1.25, 0.075, M.metal], [-1.02, 0.05, M.darkMetal], [1.3, 0.06, M.darkMetal]]) {
    const cp = cyl(pm, pr, pr, 39.4, 0, WALL_H - 0.22, pz, 9); cp.rotation.z = Math.PI / 2; cp.castShadow = false;
  }
  for (let i = 0; i < 7; i++) { // pipe brackets
    box(M.darkMetal, 0.06, 0.24, 0.5, -18 + i * 6, WALL_H - 0.12, -1.14);
  }
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.9 });
  for (const [cx, sag] of [[-9.5, 0.55], [4.5, 0.8], [13.5, 0.45]]) { // sagging cables
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cx - 2.2, WALL_H - 0.1, -1.55),
      new THREE.Vector3(cx, WALL_H - 0.1 - sag, -1.45),
      new THREE.Vector3(cx + 2.2, WALL_H - 0.1, -1.55),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.016, 5), cableMat));
  }
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x141c22, roughness: 0.06, metalness: 0.55, transparent: true, opacity: 0.88 });
  for (const [px, pz, pr] of [[-13.5, 0.5, 0.85], [-2.2, -0.7, 0.65], [9.8, 0.65, 0.95], [17.5, -0.4, 0.6], [-16, 9.2, 0.8], [0.5, 8.8, 0.7]]) {
    const pud = new THREE.Mesh(new THREE.CircleGeometry(pr, 20), puddleMat);
    pud.rotation.set(-Math.PI / 2, 0, Math.random() * 3); pud.scale.set(1.5, 0.75, 1);
    pud.position.set(px, 0.014, pz); pud.receiveShadow = true; group.add(pud);
  }
  for (const [nx, nz, nry, txt] of [[-12.4, -1.63, 0, '⚠ ممنوع الدخول'], [3.9, 1.63, Math.PI, 'اغسل يديك'], [12.4, -1.63, 0, 'الهدوء شفاء'], [-4.4, 1.63, Math.PI, 'زيارة ٤–٦']]) {
    const nt = signTexture(txt, '#565c4e', '#23281f');
    const notice = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.39),
      new THREE.MeshStandardMaterial({ map: nt, roughness: 0.95 }));
    notice.position.set(nx, 1.72, nz); notice.rotation.set(0, nry, rnd(-0.045, 0.045));
    group.add(notice);
  }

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
  // Bare branched trees (instanced trunks/branches/twigs/boughs/roots), a far
  // silhouette layer, dirt track, leaf litter, dead grass, ground fog, moon.
  // No foreground cones: crowns are sparse flattened bough layers up high.
  const forest = new THREE.Group(); group.add(forest);
  const detail = quality.propDetail === 0 ? 0.55 : quality.propDetail === 2 ? 1.25 : 1;
  // seeded rng: the composed view down the path is the same every load
  let seed = 20261230;
  const rng = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const rr = (a, b) => a + rng() * (b - a);

  const groundMat = applyPBR(new THREE.MeshStandardMaterial({ map: tex.ground, roughness: 1 }), 'dirt', 26, 17, 0x5e5c4c);
  tex.ground.repeat.set(24, 16);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(104, 68), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.02, 45);
  ground.receiveShadow = true; forest.add(ground);
  // dirt track with soft alpha edges, worn ruts (texture), slight sheen when wet
  tex.pathTex.repeat.set(1, 15);
  const pathMat = new THREE.MeshStandardMaterial({ map: tex.pathTex, transparent: true, roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -2 });
  const path = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 57), pathMat);
  path.rotation.x = -Math.PI / 2; path.position.set(-16, 0.012, 41.5);
  path.receiveShadow = true; path.renderOrder = 1; forest.add(path);
  const pathTex2 = tex.pathTex.clone(); pathTex2.needsUpdate = true;
  pathTex2.center.set(0.5, 0.5); pathTex2.rotation = Math.PI / 2; pathTex2.repeat.set(9, 1);
  const path2 = new THREE.Mesh(new THREE.PlaneGeometry(31, 3.1),
    new THREE.MeshStandardMaterial({ map: pathTex2, transparent: true, roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -2 }));
  path2.rotation.x = -Math.PI / 2; path2.position.set(-23, 0.014, 54);
  path2.receiveShadow = true; path2.renderOrder = 1; forest.add(path2);
  // puddles on the track catch the flashlight / moon
  const forestPuddleMat = new THREE.MeshStandardMaterial({ color: 0x1b2836, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.9 });
  for (const [px, pz, pr] of [[-16.5, 24, 0.8], [-15.6, 35.5, 0.65], [-16.4, 46, 0.95], [-15.8, 59, 0.7], [-24, 54.4, 0.75], [-16.2, 64.5, 0.6]]) {
    const pud = new THREE.Mesh(new THREE.CircleGeometry(pr, 20), forestPuddleMat);
    pud.rotation.set(-Math.PI / 2, 0, rng() * 3); pud.scale.set(1.55, 0.72, 1);
    pud.position.set(px, 0.02, pz); pud.receiveShadow = true; pud.renderOrder = 2; forest.add(pud);
  }

  // ---- sky: gradient backdrop planes (within camera far plane), moon, stars ----
  const skyMat = new THREE.MeshBasicMaterial({ map: tex.skyTex, fog: false, depthWrite: false });
  const skyS = new THREE.Mesh(new THREE.PlaneGeometry(150, 58), skyMat);
  skyS.position.set(0, 22, 79); skyS.rotation.y = Math.PI; skyS.renderOrder = -2; forest.add(skyS);
  for (const sx of [-58, 58]) {
    const skySide = new THREE.Mesh(new THREE.PlaneGeometry(120, 58), skyMat);
    skySide.position.set(sx, 22, 40); skySide.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
    skySide.renderOrder = -2; forest.add(skySide);
  }
  const moon = new THREE.Mesh(new THREE.CircleGeometry(2.7, 36),
    new THREE.MeshBasicMaterial({ map: tex.moonTex, transparent: true, fog: false, depthWrite: false }));
  moon.position.set(-10.5, 19.5, 76); moon.rotation.y = Math.PI; moon.renderOrder = -1; forest.add(moon);
  const fogTexC = document.createElement('canvas'); fogTexC.width = fogTexC.height = 128;
  const fctx = fogTexC.getContext('2d');
  const fg = fctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  fg.addColorStop(0, 'rgba(198,212,228,0.6)'); fg.addColorStop(0.55, 'rgba(198,212,228,0.28)'); fg.addColorStop(1, 'rgba(198,212,228,0)');
  fctx.fillStyle = fg; fctx.fillRect(0, 0, 128, 128);
  const fogTex = new THREE.CanvasTexture(fogTexC);
  const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: fogTex, color: 0xbdd2ee, transparent: true, opacity: 0.34, fog: false, depthWrite: false }));
  moonHalo.position.copy(moon.position); moonHalo.scale.set(17, 17, 1); forest.add(moonHalo);
  const moonLight = new THREE.DirectionalLight(0xa8c4e8, 3.4);
  moonLight.position.set(-8, 29, 66);
  moonLight.target.position.set(-16, 0, 26);
  forest.add(moonLight, moonLight.target);
  const starCount = Math.round(520 * detail);
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) { // shell around the forest, inside far plane
    const a = rng() * Math.PI * 2, e = 0.32 + rng() * 1.15, rad = rr(38, 47);
    starPos[i * 3] = Math.cos(a) * Math.cos(e) * rad;
    starPos[i * 3 + 1] = Math.sin(e) * rad;
    starPos[i * 3 + 2] = 42 + Math.sin(a) * Math.cos(e) * rad;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  forest.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xd6e2f2, size: 0.17, fog: false, transparent: true, opacity: 0.85, depthWrite: false })));

  // ---- tree placement: hero trees framing the track, mid forest, far silhouettes ----
  const trees = [];   // {x,z,s,rot,lean}
  const clearOf = (x, z) =>
    !(Math.abs(x + 16) < 3.3 && z < 69) &&                 // main track
    !(Math.hypot(x + 30, z - 54) < 5.4) &&                 // shrine clearing
    !(Math.abs(z - 54) < 2.7 && x > -39 && x < -7);        // shrine track
  for (let z = 17.5, i = 0; z < 66; z += rr(4.4, 6.2), i++) { // hero row flanking the path
    const side = i % 2 ? 1 : -1;
    const x = -16 + side * rr(3.8, 6.4);
    if (!clearOf(x, z)) continue;
    trees.push({ x, z, s: rr(1.12, 1.45), rot: rng() * 6.28, lean: rr(-0.045, 0.045) });
  }
  const midTarget = Math.round(118 * detail);
  for (let guard = 0; trees.length < midTarget + 12 && guard++ < 5000;) {
    const x = rr(-46, 46), z = rr(14.6, 67.5);
    if (!clearOf(x, z)) continue;
    if (trees.some(t => Math.hypot(t.x - x, t.z - z) < 2.35)) continue;
    trees.push({ x, z, s: rr(0.78, 1.38), rot: rng() * 6.28, lean: rr(-0.06, 0.06) });
  }
  const farTrees = [];
  for (let x = -50; x <= 50; x += rr(1.9, 3.1)) farTrees.push({ x: x + rr(-0.7, 0.7), z: rr(70.5, 77.5), s: rr(1.25, 1.95) });
  for (const sx of [-1, 1]) for (let z = 15; z < 69; z += rr(3.4, 5.4)) farTrees.push({ x: sx * rr(47.5, 53), z, s: rr(1.15, 1.8) });

  // ---- geometries: bent jittered trunk, unit branch, flattened bough layer, root ----
  function jitter(geo, amt, yAmt = amt * 0.5) {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
      const n = (h - Math.floor(h)) - 0.5;
      pos.setXYZ(i, x + n * amt, y + n * yAmt, z + Math.cos(h) * amt * 0.5);
    }
    geo.computeVertexNormals();
    return geo;
  }
  const trunkGeo = new THREE.CylinderGeometry(0.115, 0.36, 5.4, 7, 5);
  trunkGeo.translate(0, 2.7, 0);
  { // gentle bend + gnarl, baked once, instanced everywhere
    const pos = trunkGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), t = y / 5.4;
      pos.setX(i, pos.getX(i) + t * t * 0.55 + Math.sin(y * 2.1) * 0.035);
    }
    trunkGeo.computeVertexNormals();
  }
  jitter(trunkGeo, 0.035);
  const branchGeo = new THREE.CylinderGeometry(0.010, 0.058, 1, 5, 1);
  branchGeo.translate(0, 0.5, 0); // base at origin, grows along +Y, scaled per instance
  const boughGeo = jitter(new THREE.IcosahedronGeometry(1.22, 1), 0.42, 0.30);
  const rootGeo = new THREE.ConeGeometry(0.18, 1.3, 5);
  rootGeo.rotateZ(-Math.PI / 2); rootGeo.translate(0.38, 0, 0); rootGeo.scale(1, 0.42, 1.55);
  const farTrunkGeo = new THREE.CylinderGeometry(0.10, 0.30, 5.6, 6);
  farTrunkGeo.translate(0, 2.8, 0);
  const farCrownGeo = jitter(new THREE.ConeGeometry(1.85, 6.9, 7, 3), 0.42, 0.45);
  farCrownGeo.translate(0, 6.7, 0);

  const barkMat = applyPBR(new THREE.MeshStandardMaterial({ map: tex.bark, roughness: 1 }), 'bark', 2, 2, 0xb8a88e);
  tex.bark.repeat.set(2, 2);
  const branchMat = new THREE.MeshStandardMaterial({ map: tex.bark, color: 0xc4b096, roughness: 1 });
  const boughMat = new THREE.MeshStandardMaterial({ color: 0x20362a, roughness: 1, flatShading: true });
  const farMat = new THREE.MeshStandardMaterial({ color: 0x18261f, roughness: 1, flatShading: true });

  const dummy = new THREE.Object3D();
  const UP = new THREE.Vector3(0, 1, 0);
  const dirV = new THREE.Vector3();
  const tint = new THREE.Color();
  function instanced(geo, mat, transforms, { shadow = false, colors = null } = {}) {
    const mesh = new THREE.InstancedMesh(geo, mat, transforms.length);
    transforms.forEach((tr, i) => {
      dummy.position.copy(tr.p);
      dummy.quaternion.copy(tr.q);
      dummy.scale.copy(tr.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (colors) mesh.setColorAt(i, colors[i]);
    });
    mesh.castShadow = shadow; mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    forest.add(mesh);
    return mesh;
  }
  const quatYawLean = (rot, lean) => new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, rot, lean * 0.6));
  const branchQuat = (az, el) => {
    dirV.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
    return new THREE.Quaternion().setFromUnitVectors(UP, dirV.clone());
  };

  const trunkT = [], trunkC = [], branchT = [], twigT = [], boughT = [], boughC = [], rootT = [];
  for (const t of trees) {
    trunkT.push({ p: new THREE.Vector3(t.x, -0.05, t.z), q: quatYawLean(t.rot, t.lean), s: new THREE.Vector3(t.s, t.s, t.s) });
    tint.setHSL(0.08, rr(0.10, 0.24), rr(0.42, 0.62)); trunkC.push(tint.clone());
    colliders.push({ minX: t.x - 0.34, maxX: t.x + 0.34, minZ: t.z - 0.34, maxZ: t.z + 0.34 });
    const bendX = Math.cos(t.rot), bendZ = -Math.sin(t.rot); // trunk bend direction after yaw
    const primaries = 6 + (rng() < 0.5 ? 1 : 0);
    for (let b = 0; b < primaries; b++) {
      const hf = b / primaries;                              // 0 low .. 1 high
      const h = (2.0 + hf * 3.1 + rr(-0.25, 0.25)) * t.s;
      const bend = Math.pow(h / (5.4 * t.s), 2) * 0.55 * t.s;
      const base = new THREE.Vector3(t.x + bendX * bend, h, t.z + bendZ * bend);
      const az = rng() * Math.PI * 2, el = rr(0.28, 0.78) - hf * 0.12;
      const len = (2.9 - hf * 1.5) * t.s * rr(0.8, 1.15);
      branchT.push({ p: base, q: branchQuat(az, el), s: new THREE.Vector3(t.s * (1.15 - hf * 0.45), len, t.s * (1.15 - hf * 0.45)) });
      const dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
      for (const f of [0.52, 0.82]) { // twigs fork off each primary
        const tp = base.clone().addScaledVector(dir, len * f);
        twigT.push({
          p: tp, q: branchQuat(az + rr(-0.65, 0.65), el + rr(0.05, 0.5)),
          s: new THREE.Vector3(t.s * 0.42, len * rr(0.34, 0.52), t.s * 0.42),
        });
      }
    }
    // sparse dark foliage clusters in the upper crown — branches stay visible
    const clusters = rng() < 0.85 ? 4 : 3;
    for (let l = 0; l < clusters; l++) {
      const h = rr(3.8, 5.7) * t.s;
      const bend = Math.pow(h / (5.4 * t.s), 2) * 0.55 * t.s;
      const az = rng() * Math.PI * 2, off = rr(0.25, 1.05) * t.s;
      const w = t.s * rr(0.5, 0.86);
      boughT.push({
        p: new THREE.Vector3(t.x + bendX * bend + Math.cos(az) * off, h, t.z + bendZ * bend + Math.sin(az) * off),
        q: quatYawLean(rng() * 6.28, rr(-0.22, 0.22)),
        s: new THREE.Vector3(w * rr(0.9, 1.35), w * rr(0.42, 0.62), w * rr(0.9, 1.35)),
      });
      tint.setHSL(0.36, rr(0.16, 0.32), rr(0.42, 0.72)); boughC.push(tint.clone());
    }
    for (let rI = 0; rI < 5; rI++) { // surface roots gripping the dirt
      const az = (rI / 5) * Math.PI * 2 + rr(-0.3, 0.3);
      rootT.push({
        p: new THREE.Vector3(t.x, 0.10 * t.s, t.z),
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -az, rr(-0.16, -0.05))),
        s: new THREE.Vector3(t.s * rr(0.85, 1.35), t.s, t.s),
      });
    }
  }
  const procTrees = [
    instanced(trunkGeo, barkMat, trunkT, { shadow: true, colors: trunkC }),
    instanced(branchGeo, branchMat, branchT, { shadow: true }),
    instanced(branchGeo, branchMat, twigT),
    instanced(boughGeo, boughMat, boughT, { shadow: true, colors: boughC }),
    instanced(rootGeo, barkMat, rootT),
  ];
  // far silhouette layer: tall dark pines beyond the fence / at the sides
  const farT = farTrees.map(t => ({ p: new THREE.Vector3(t.x, -0.1, t.z), q: quatYawLean(rng() * 6.28, rr(-0.05, 0.05)), s: new THREE.Vector3(t.s * rr(0.85, 1.2), t.s * rr(0.85, 1.3), t.s * rr(0.85, 1.2)) }));
  const procFar = [instanced(farTrunkGeo, farMat, farT), instanced(farCrownGeo, farMat, farT)];

  // ---- forest floor dressing: rocks, fallen logs, stumps, leaf drifts ----
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x565d60, roughness: 0.95, flatShading: true });
  const rockGeo = jitter(new THREE.DodecahedronGeometry(0.7, 0), 0.16);
  const rockT = [], rockC = [];
  for (let i = 0; i < Math.round(95 * detail); i++) {
    const x = rr(-46, 46), z = rr(14.5, 67.5);
    if (Math.abs(x + 16) < 1.9 && z < 68) continue; // keep the track walkable-looking
    const s = rr(0.22, 1.25);
    rockT.push({ p: new THREE.Vector3(x, s * 0.22, z), q: quatYawLean(rng() * 6.28, rr(-0.4, 0.4)), s: new THREE.Vector3(s * rr(0.8, 1.4), s * 0.62, s) });
    tint.setHSL(0.55, rr(0.03, 0.10), rr(0.4, 0.75)); rockC.push(tint.clone());
  }
  const procRocks = instanced(rockGeo, rockMat, rockT, { shadow: true, colors: rockC });
  const logGeo = new THREE.CylinderGeometry(1, 0.8, 1, 9, 1);
  logGeo.rotateZ(Math.PI / 2);
  const logT = [];
  for (let i = 0; i < Math.round(17 * detail); i++) {
    const x = rr(-42, 42), z = rr(16, 66);
    if (!clearOf(x, z)) continue;
    const r = rr(0.15, 0.30);
    logT.push({ p: new THREE.Vector3(x, r * 0.8, z), q: quatYawLean(rng() * 6.28, rr(-0.04, 0.04)), s: new THREE.Vector3(rr(2.4, 4.8), r, r) });
  }
  const procLogs = instanced(logGeo, barkMat, logT, { shadow: true });
  const stumpGeo = new THREE.CylinderGeometry(0.34, 0.44, 0.58, 9);
  stumpGeo.translate(0, 0.29, 0);
  const stumpTopGeo = new THREE.CircleGeometry(0.335, 14);
  stumpTopGeo.rotateX(-Math.PI / 2); stumpTopGeo.translate(0, 0.585, 0);
  const stumpT = [];
  for (let i = 0; i < Math.round(15 * detail); i++) {
    const x = rr(-42, 42), z = rr(15.5, 66);
    if (!clearOf(x, z)) continue;
    const s = rr(0.8, 1.5);
    stumpT.push({ p: new THREE.Vector3(x, 0, z), q: quatYawLean(rng() * 6.28, rr(-0.05, 0.05)), s: new THREE.Vector3(s, s * rr(0.7, 1.2), s) });
  }
  const procStumps = [instanced(stumpGeo, barkMat, stumpT, { shadow: true }),
    instanced(stumpTopGeo, new THREE.MeshStandardMaterial({ map: tex.stumpTex, roughness: 1 }), stumpT)];
  // leaf-drift patches (soft alpha discs)
  const leafC = document.createElement('canvas'); leafC.width = leafC.height = 128;
  const lctx = leafC.getContext('2d');
  for (let i = 0; i < 260; i++) {
    const a = rng() * 6.28, rad = Math.pow(rng(), 0.6) * 56;
    lctx.fillStyle = `rgba(${72 + rng() * 42 | 0},${46 + rng() * 26 | 0},22,${0.3 + rng() * 0.45})`;
    lctx.beginPath(); lctx.ellipse(64 + Math.cos(a) * rad, 64 + Math.sin(a) * rad, 2 + rng() * 5, 1.2 + rng() * 2.6, rng() * 3, 0, 7); lctx.fill();
  }
  const leafTex = new THREE.CanvasTexture(leafC); leafTex.colorSpace = THREE.SRGBColorSpace;
  const leafGeo = new THREE.CircleGeometry(1, 16); leafGeo.rotateX(-Math.PI / 2);
  const leafT = [];
  for (let i = 0; i < Math.round(240 * detail); i++) {
    const s = rr(0.7, 2.1);
    leafT.push({ p: new THREE.Vector3(rr(-46, 46), 0.016 + rng() * 0.008, rr(14.5, 67.5)), q: quatYawLean(rng() * 6.28, 0), s: new THREE.Vector3(s, 1, s * rr(0.6, 1)) });
  }
  const leafMesh = instanced(leafGeo, new THREE.MeshStandardMaterial({ map: leafTex, transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }), leafT);
  leafMesh.renderOrder = 1; leafMesh.receiveShadow = true;

  // ---- dead grass + bare brush: crossed alpha cards, instanced ----
  function crossedCards() {
    const a = new THREE.PlaneGeometry(1, 1); a.translate(0, 0.5, 0);
    const b = a.clone(); b.rotateY(Math.PI / 2);
    const pa = a.attributes.position, pb = b.attributes.position;
    const na = a.attributes.normal, nb = b.attributes.normal;
    const ua = a.attributes.uv, ub = b.attributes.uv;
    const pos = new Float32Array((pa.count + pb.count) * 3);
    const nor = new Float32Array((pa.count + pb.count) * 3);
    const uv = new Float32Array((pa.count + pb.count) * 2);
    pos.set(pa.array, 0); pos.set(pb.array, pa.count * 3);
    nor.set(na.array, 0); nor.set(nb.array, pa.count * 3);
    uv.set(ua.array, 0); uv.set(ub.array, pa.count * 2);
    const idx = [...a.index.array, ...[...b.index.array].map(i => i + pa.count)];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    return geo;
  }
  const cardGeo = crossedCards();
  const grassT = [], grassC = [];
  for (let i = 0; i < Math.round(1050 * detail); i++) {
    const x = rr(-46, 46), z = rr(14.2, 67.8);
    if (Math.abs(x + 16) < 1.55 && z < 68) continue;                 // not on the track
    if (Math.abs(z - 54) < 1.35 && x > -38 && x < -8) continue;
    const h = rr(0.26, 0.58);
    grassT.push({ p: new THREE.Vector3(x, 0, z), q: quatYawLean(rng() * 6.28, rr(-0.09, 0.09)), s: new THREE.Vector3(h * rr(0.8, 1.25), h, h * rr(0.8, 1.25)) });
    tint.setHSL(rr(0.09, 0.2), rr(0.14, 0.3), rr(0.26, 0.44)); grassC.push(tint.clone());
  }
  const procGrass = instanced(cardGeo, new THREE.MeshStandardMaterial({ map: tex.grassTex, color: 0x8f8a7c, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 1 }), grassT, { colors: grassC });
  const brushT = [];
  for (let i = 0; i < Math.round(150 * detail); i++) {
    const x = rr(-45, 45), z = rr(14.6, 67.4);
    if (!clearOf(x, z)) continue;
    const h = rr(0.7, 1.45);
    brushT.push({ p: new THREE.Vector3(x, 0, z), q: quatYawLean(rng() * 6.28, rr(-0.06, 0.06)), s: new THREE.Vector3(h * 1.25, h, h * 1.25) });
  }
  const procBrush = instanced(cardGeo, new THREE.MeshStandardMaterial({ map: tex.brushTex, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 1 }), brushT);

  // ---- ground fog: low billboards + flat mist sheets drifting over the floor ----
  for (let i = 0; i < Math.round(30 * detail); i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: fogTex, color: 0x9fb2c6, transparent: true, opacity: rr(0.10, 0.19), depthWrite: false,
    }));
    sp.position.set(rr(-44, 44), rr(0.35, 1.15), rr(15, 67));
    sp.scale.set(rr(8, 17), rr(1.8, 3.4), 1);
    sp.renderOrder = 4;
    forest.add(sp);
  }
  const mistGeo = new THREE.PlaneGeometry(1, 1); mistGeo.rotateX(-Math.PI / 2);
  const mistT = [];
  for (let i = 0; i < Math.round(24 * detail); i++) {
    const s = rr(7, 16);
    mistT.push({ p: new THREE.Vector3(rr(-42, 42), rr(0.22, 0.55), rr(15, 67)), q: quatYawLean(rng() * 6.28, 0), s: new THREE.Vector3(s, 1, s * rr(0.45, 0.75)) });
  }
  const mist = instanced(mistGeo, new THREE.MeshBasicMaterial({ map: fogTex, color: 0x8ea4bc, transparent: true, opacity: 0.2, depthWrite: false }), mistT);
  mist.renderOrder = 4; mist.receiveShadow = false;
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
      new THREE.MeshStandardMaterial({ color: 0x6e6250, roughness: 0.85 }));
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
  // ---- ready-made CC0 models (Kenney Nature/Furniture Kits + Poly Haven) ----
  // Loaded async; each procedural piece hides only when its model is in.
  // Trees/rocks/grass/bushes are InstancedMesh from the model geometry.
  {
    const loader = new GLTFLoader();
    const modelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
    const loadModel = (file) => new Promise((resolve) => {
      loader.load(`assets/models/${file}`, (g) => resolve(g.scene), undefined, () => resolve(null));
    });
    // geometry of a loaded model, grounded at y=0 and centred on x/z
    const groundedGeo = (scene) => {
      let geo = null;
      scene.traverse((o) => { if (!geo && o.isMesh) geo = o.geometry; });
      if (!geo) return null;
      geo = geo.clone();
      geo.computeBoundingBox();
      const bb = geo.boundingBox, c = new THREE.Vector3(), size = new THREE.Vector3();
      bb.getCenter(c); bb.getSize(size);
      geo.translate(-c.x, -bb.min.y, -c.z);
      return { geo, size };
    };
    const instancedModel = (scene, transforms, { shadow = true } = {}) => {
      const g = groundedGeo(scene);
      if (!g || !transforms.length) return null;
      const mesh = new THREE.InstancedMesh(g.geo, modelMat, transforms.length);
      transforms.forEach((tr, i) => {
        dummy.position.copy(tr.p);
        dummy.quaternion.copy(tr.q);
        dummy.scale.copy(tr.s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (tr.tint) mesh.setColorAt(i, tr.tint);
      });
      mesh.castShadow = shadow; mesh.receiveShadow = true;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      forest.add(mesh);
      return mesh;
    };
    const treeTint = () => new THREE.Color().setRGB(rr(0.55, 0.9), rr(0.65, 1.0), rr(0.55, 0.85));
    const treeTransform = (t, modelH, targetH) => ({
      p: new THREE.Vector3(t.x, -0.04, t.z),
      q: quatYawLean(t.rot ?? rng() * 6.28, t.lean ?? rr(-0.03, 0.03)),
      s: new THREE.Vector3(1, 1, 1).multiplyScalar(targetH / modelH),
      tint: treeTint(),
    });

    // forest trees: three Kenney pine/thin variants share the placement list
    const treeFiles = [
      ['kenney-pine-tall-a.glb', 0.46],
      ['kenney-pine-tall-c.glb', 0.30],
      ['kenney-tree-thin-dark.glb', 0.14],
      ['kenney-tree-detailed-dark.glb', 0.10],
    ];
    let treeModelsIn = 0;
    treeFiles.forEach(([file, share], fi) => {
      loadModel(file).then((scene) => {
        if (!scene) return;
        const g = groundedGeo(scene);
        const mine = trees.filter((t, i) => {
          const h = ((i * 2654435761) % 1000) / 1000;
          let acc = 0;
          for (let k = 0; k <= fi; k++) { acc += treeFiles[k][1]; if (h < acc) return k === fi; }
          return fi === treeFiles.length - 1;
        });
        if (instancedModel(scene, mine.map((t) => treeTransform(t, g.size.y, t.s * rr(6.0, 7.4))))) {
          treeModelsIn++;
          if (treeModelsIn === treeFiles.length) procTrees.forEach((m) => { m.visible = false; });
        }
      });
    });
    loadModel('kenney-pine-default-a.glb').then((scene) => {
      if (!scene) return;
      const g = groundedGeo(scene);
      if (instancedModel(scene, farTrees.map((t) => treeTransform(t, g.size.y, t.s * rr(6.4, 8.2))), { shadow: false })) {
        procFar.forEach((m) => { m.visible = false; });
      }
    });
    // rocks / stumps / logs / bushes / grass from the same kit
    const scatter = (files, transforms, hide, scaleFn) => {
      let done = 0;
      files.forEach((file, fi) => {
        loadModel(file).then((scene) => {
          if (!scene) return;
          const g = groundedGeo(scene);
          const mine = transforms.filter((_, i) => i % files.length === fi);
          const trs = mine.map((tr) => {
            const sc = scaleFn(tr, g.size);
            return { p: new THREE.Vector3(tr.p.x, 0, tr.p.z), q: tr.q, s: sc, tint: tr.tint || treeTint() };
          });
          if (instancedModel(scene, trs)) {
            done++;
            if (done === files.length && hide) (Array.isArray(hide) ? hide : [hide]).forEach((m) => { m.visible = false; });
          }
        });
      });
    };
    scatter(['kenney-rock-large-a.glb', 'kenney-rock-large-c.glb'], rockT, procRocks,
      (tr, size) => new THREE.Vector3(1, 1, 1).multiplyScalar((tr.s.x * 1.5) / Math.max(size.x, size.z)));
    scatter(['kenney-stump-old-tall.glb', 'kenney-stump-round.glb'], stumpT, procStumps,
      (tr, size) => new THREE.Vector3(1, 1, 1).multiplyScalar((0.62 * tr.s.x) / size.y * (size.y > 0.4 ? 1.6 : 1)));
    scatter(['kenney-log-large.glb'], logT, procLogs,
      (tr, size) => new THREE.Vector3(tr.s.x / size.x, (tr.s.y * 2.6) / size.y, (tr.s.y * 2.6) / size.y));
    scatter(['kenney-bush-detailed.glb'], brushT.filter((_, i) => i % 2 === 0), procBrush,
      (tr, size) => new THREE.Vector3(1, 1, 1).multiplyScalar(tr.s.y / size.y));
    scatter(['kenney-grass-large.glb'], grassT.filter((_, i) => i % 6 === 0), procGrass,
      (tr, size) => new THREE.Vector3(1, 1, 1).multiplyScalar((tr.s.y * 1.15) / size.y));
    // Poly Haven fallen dead trunk: two hero logs by the track (19.5k tris
    // each — skipped on low quality, Kenney logs remain there)
    if (quality.propDetail > 0) {
      loadModel('polyhaven-dead-tree-trunk.glb').then((scene) => {
        if (!scene) return;
        for (const [lx, lz, ry] of [[-20.5, 33, 0.7], [-11.8, 49, -0.5]]) {
          const log = scene.clone(true);
          log.position.set(lx, 0.02, lz);
          log.rotation.y = ry;
          log.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
          forest.add(log);
        }
      });
    }
    // furniture clones replace procedural pieces room by room
    const furnitureFiles = {
      bed: 'kenney-bed-single.glb', chair: 'kenney-chair.glb', table: 'kenney-table.glb',
      cabinet: 'kenney-cabinet-drawer.glb', bookcase: 'kenney-bookcase-closed.glb',
      shelf: 'kenney-bookcase-open.glb', sink: 'kenney-sink.glb', toilet: 'kenney-toilet.glb',
    };
    for (const [kind, file] of Object.entries(furnitureFiles)) {
      const swaps = modelSwaps.filter((s) => s.kind === kind);
      if (!swaps.length) continue;
      loadModel(file).then((scene) => {
        if (!scene) return;
        const box3 = new THREE.Box3().setFromObject(scene);
        const size = box3.getSize(new THREE.Vector3());
        const centre = box3.getCenter(new THREE.Vector3());
        for (const swap of swaps) {
          const obj = scene.clone(true);
          const sx = swap.w / size.x, sz = swap.d / size.z;
          const sy = swap.h ? swap.h / size.y : Math.min(sx, sz);
          obj.scale.set(sx, sy, sz);
          obj.position.set(-centre.x * sx, -box3.min.y * sy, -centre.z * sz);
          const holder = new THREE.Group();
          holder.position.set(swap.x, 0, swap.z);
          holder.rotation.y = swap.ry;
          holder.add(obj);
          obj.traverse((o) => {
            if (o.isMesh) {
              o.castShadow = true; o.receiveShadow = true;
              o.material = modelMat;
            }
          });
          group.add(holder);
          if (swap.hide) swap.hide.visible = false;
        }
      });
    }
  }
  // ---- atmosphere: drifting dust/spores, wet puddles, cobwebs, hanging cables ----
  {
    const N = quality.propDetail === 0 ? 350 : 900;
    const posArr = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const forest = i % 3 === 0;
      posArr[i * 3] = forest ? rnd(-44, 44) : rnd(-19.5, 19.5);
      posArr[i * 3 + 1] = rnd(0.15, forest ? 5.5 : 3.0);
      posArr[i * 3 + 2] = forest ? rnd(14, 66) : rnd(-12.5, 12.5);
      seed[i] = Math.random() * 100;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const dustMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `attribute float aSeed; uniform float uTime; varying float vA;
        void main(){ vec3 p = position;
          p.x += sin(uTime*0.11 + aSeed)*0.55; p.y += sin(uTime*0.07 + aSeed*1.7)*0.28;
          p.z += cos(uTime*0.09 + aSeed*0.6)*0.55;
          vec4 mv = modelViewMatrix * vec4(p,1.0);
          vA = smoothstep(16.0, 3.0, -mv.z) * (0.35 + 0.65*fract(aSeed*0.37));
          gl_PointSize = (140.0 / max(1.0,-mv.z)) * 0.028 * (0.7+fract(aSeed*0.13));
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA;
        void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c);
          float a = smoothstep(0.5, 0.0, d) * vA * 0.16;
          gl_FragColor = vec4(vec3(0.82,0.80,0.72), a); }`,
    });
    const dust = new THREE.Points(geo, dustMat);
    dust.frustumCulled = false;
    dust.onBeforeRender = () => { dustMat.uniforms.uTime.value = performance.now() / 1000; };
    group.add(dust);

    const puddleMat = new THREE.MeshStandardMaterial({ color: 0x2a3f52, roughness: 0.05, metalness: 0.7, transparent: true, opacity: 0.72 });
    const puddleGeo = new THREE.CircleGeometry(1, 26);
    for (const [x, z, s] of [[-8, 0.4, 1.5], [5, -0.6, 1.1], [14, 0.8, 1.8], [-16, 5, 1.3], [8, -7, 1.0],
      [-16.2, 24, 2.2], [-15.4, 38, 2.8], [-16.6, 52, 2.4], [-24, 44, 1.9], [-6, 58, 2.1]]) {
      const p = new THREE.Mesh(puddleGeo, puddleMat);
      p.rotation.x = -Math.PI / 2; p.position.set(x, 0.012, z); p.scale.set(s*0.55, s*0.55*rnd(0.55,0.8), 1);
      p.receiveShadow = true; group.add(p);
    }
    const webTex = canvasTex(256, (ctx, s) => {
      ctx.clearRect(0, 0, s, s); ctx.strokeStyle = 'rgba(205,210,205,0.5)'; ctx.lineWidth = 1;
      for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s); ctx.stroke(); }
      for (let r = 22; r < s; r += 20) { ctx.beginPath();
        for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2, sag = r * (1 - 0.09 * Math.sin((i % 2) * Math.PI));
          const x = Math.cos(a) * sag, y = Math.sin(a) * sag; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke(); }
    }, false);
    const webMat = new THREE.MeshBasicMaterial({ map: webTex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
    const webGeo = new THREE.PlaneGeometry(1.5, 1.5);
    for (const [x, y, z, ry] of [[-19.7, 2.6, -1.6, 0.7], [19.7, 2.6, 1.6, -2.4], [-4.2, 2.7, -12.7, 0.5],
      [12.2, 2.7, 12.7, -2.6], [-12.2, 2.65, 1.9, 2.8], [4.2, 2.7, -1.9, -0.6]]) {
      const w = new THREE.Mesh(webGeo, webMat);
      w.position.set(x, y, z); w.rotation.set(0.5, ry, 0.4); group.add(w);
    }
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x111312, roughness: 0.65, metalness: 0.3 });
    for (const [x, z, len] of [[-10, 0, 1.5], [2, 0.6, 1.9], [11, -0.4, 1.3], [-16, 7, 1.6], [16, -7, 1.4]]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, 3.2, z), new THREE.Vector3(x + 0.14, 3.2 - len * 0.6, z + 0.08),
        new THREE.Vector3(x - 0.1, 3.2 - len, z - 0.05), new THREE.Vector3(x + 0.22, 3.2 - len * 0.92, z + 0.12)]);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.018, 5), cableMat);
      cable.castShadow = true; group.add(cable);
    }
  }
  return {
    colliders, doors, exitDoor, gateDoor, pickups, flickerLights, eventWheelchair, effigies,
    forestBounds: { minX: -45, maxX: 45, minZ: 13, maxZ: 67.6 },
    shrine: { x: -30, z: 54 },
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
