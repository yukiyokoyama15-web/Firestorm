import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { apiUrl } from './network';

export type PoolActId = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface PoolShortsTelemetry {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isMuted: boolean;
  showSubtitles: boolean;
  actIndex: PoolActId;
  actTitle: string;
  phaseLabel: string;
  recordingState: 'idle' | 'recording' | 'ready' | 'unsupported';
  recordingProgress: number;
  resolutionLabel: string;
  videoBlobUrl: string | null;
  videoMimeType: string;
  pendingDownload: boolean;
}

interface ActSpec {
  id: PoolActId;
  start: number;
  end: number;
  title: string;
  shortLabel: string;
  stepTag: string;
}

export const POOL_SHORTS_DURATION = 62.0;

export const POOL_SHORTS_ACTS: ActSpec[] = [
  { id: 1, start: 0, end: 8.5, title: 'ESCAVAÇÃO · MARCAÇÃO DO BURACO', shortLabel: 'Escavação', stepTag: 'PASSO 1/6' },
  { id: 2, start: 8.5, end: 16.5, title: 'BASE & ARMAÇÃO DE AÇO', shortLabel: 'Aço', stepTag: 'PASSO 2/6' },
  { id: 3, start: 16.5, end: 25.0, title: 'CORTE RAIO-X · CANOS & RALO', shortLabel: 'Canos', stepTag: 'PASSO 3/6' },
  { id: 4, start: 25.0, end: 34.0, title: 'CONCRETO & IMPERMEABILIZAÇÃO', shortLabel: 'Impermeabilizar', stepTag: 'PASSO 4/6' },
  { id: 5, start: 34.0, end: 42.5, title: 'BORDA & DECK ANTIDERRAPANTE', shortLabel: 'Deck', stepTag: 'PASSO 5/6' },
  { id: 6, start: 42.5, end: 52.0, title: 'ENCHENDO · MECÂNICA DO FILTRO', shortLabel: 'Filtro', stepTag: 'PASSO 6/6' },
  { id: 7, start: 52.0, end: POOL_SHORTS_DURATION, title: 'PISCINA PRONTA · MERGULHO FINAL!', shortLabel: 'Final', stepTag: 'PRONTO ✓' },
];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function invLerp(a: number, b: number, v: number): number {
  return clamp01((v - a) / Math.max(0.0001, b - a));
}

function easeOutCubic(t: number): number {
  const k = 1 - clamp01(t);
  return 1 - k * k * k;
}

function easeInOutCubic(t: number): number {
  const k = clamp01(t);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

// Reusable scratch math objects (zero GC in render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _colorC = new THREE.Color();
const _dummy = new THREE.Object3D();

// ---------- Procedural Canvas Textures ----------

function makeGrassTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#4e8a3e';
  ctx.fillRect(0, 0, 512, 512);
  // Mowed lawn stripes
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 8; i += 2) {
    ctx.fillRect(0, i * 64, 512, 64);
  }
  // Organic grass blades & clover specks
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 4200; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const g = Math.floor(110 + rand() * 68);
    const r = Math.floor(55 + rand() * 42);
    const b = Math.floor(38 + rand() * 28);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(x, y, 2, 4 + rand() * 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeSoilStrataTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#4d8a3b');
  grad.addColorStop(0.08, '#4a331e');
  grad.addColorStop(0.26, '#6e4929');
  grad.addColorStop(0.55, '#8c5d33');
  grad.addColorStop(0.78, '#715641');
  grad.addColorStop(1.0, '#4d4843');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  let seed = 4201;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  // Pebbles & layered sediment
  for (let i = 0; i < 650; i++) {
    const x = rand() * 512;
    const y = 36 + rand() * 470;
    const rx = 2 + rand() * (y > 360 ? 11 : 6);
    const ry = 1.5 + rand() * (y > 360 ? 6 : 4);
    ctx.fillStyle =
      y > 360
        ? `rgba(${90 + rand() * 50},${88 + rand() * 45},${85 + rand() * 40},0.65)`
        : `rgba(${45 + rand() * 80},${28 + rand() * 48},${16 + rand() * 28},0.48)`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Thin strata lines
  ctx.strokeStyle = 'rgba(255,220,170,0.12)';
  ctx.lineWidth = 3;
  for (const ly of [135, 235, 345, 420]) {
    ctx.beginPath();
    ctx.moveTo(0, ly);
    for (let x = 0; x <= 512; x += 32) {
      ctx.lineTo(x, ly + Math.sin(x * 0.03 + ly) * 8);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeMosaicTileTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d9eff5';
  ctx.fillRect(0, 0, 512, 512);
  const cols = 16;
  const cell = 512 / cols;
  let seed = 8821;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const palette = ['#0ea5e9', '#0284c7', '#06b6d4', '#38bdf8', '#0891b2', '#22d3ee', '#7dd3fc'];
  for (let y = 0; y < cols; y++) {
    for (let x = 0; x < cols; x++) {
      ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
      ctx.fillRect(x * cell + 2, y * cell + 2, cell - 4, cell - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(x * cell + 3, y * cell + 3, cell - 6, (cell - 6) * 0.28);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.5);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeWaterlineBorderTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0c4a6e';
  ctx.fillRect(0, 0, 512, 128);
  for (let x = 0; x < 512; x += 64) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 8, 18, 48, 92);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(x + 18, 34, 28, 60);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(x + 26, 46, 12, 36);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeWoodDeckTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2d1b10';
  ctx.fillRect(0, 0, 512, 512);
  const planks = 8;
  const h = 512 / planks;
  let seed = 31337;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < planks; i++) {
    const shade = Math.floor(rand() * 28);
    ctx.fillStyle = `rgb(${168 + shade},${112 + Math.floor(shade * 0.7)},${66 + Math.floor(shade * 0.45)})`;
    ctx.fillRect(0, i * h + 3, 512, h - 6);
    // Grain lines
    ctx.strokeStyle = 'rgba(72,38,18,0.22)';
    ctx.lineWidth = 2;
    for (let g = 0; g < 6; g++) {
      const gy = i * h + 8 + g * ((h - 14) / 6);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      for (let x = 0; x <= 512; x += 64) {
        ctx.lineTo(x, gy + Math.sin(x * 0.02 + i * 2 + g) * 2.5);
      }
      ctx.stroke();
    }
    // Subtle anti-slip micro grooves
    ctx.fillStyle = 'rgba(55,28,12,0.18)';
    for (let r = 0; r < 512; r += 16) {
      ctx.fillRect(r, i * h + 6, 3, h - 12);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeConcreteTexture(maxAniso: number, baseHex: string, speckAlpha: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 2400; i++) {
    const v = rand() > 0.5 ? 255 : 20;
    ctx.fillStyle = `rgba(${v},${v},${v},${(rand() * speckAlpha).toFixed(3)})`;
    ctx.fillRect(rand() * 256, rand() * 256, 2 + rand() * 3, 2 + rand() * 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeWaterCausticsTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0e7490';
  ctx.fillRect(0, 0, 512, 512);
  // Cellular caustic web highlights
  ctx.strokeStyle = 'rgba(207, 250, 254, 0.52)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 28; i++) {
    const cx = ((i * 97) % 512);
    const cy = ((i * 151) % 512);
    const r = 36 + (i % 5) * 14;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 512, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy - 512, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(165, 243, 252, 0.16)';
  for (let i = 0; i < 65; i++) {
    const x = (i * 73) % 512;
    const y = (i * 139) % 512;
    ctx.beginPath();
    ctx.ellipse(x, y, 22, 8, (i % 7) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1.5);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeUmbrellaTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const stripes = 8;
  const sw = 512 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f97316' : '#fff7ed';
    ctx.fillRect(i * sw, 0, sw, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeHazardStripeTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#18181b';
  for (let x = -64; x < 320; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 18, 0);
    ctx.lineTo(x + 32, 0);
    ctx.lineTo(x + 14, 64);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeGaugeDialTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(64, 64, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 6;
  ctx.stroke();
  // Safe green zone & red danger zone
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(64, 64, 42, Math.PI * 0.8, Math.PI * 1.65);
  ctx.stroke();
  ctx.strokeStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(64, 64, 42, Math.PI * 1.65, Math.PI * 2.2);
  ctx.stroke();
  // Needle
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 64);
  ctx.lineTo(86, 36);
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(64, 64, 6, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// ---------- Composite 3D Subject Builders ----------

interface ExcavatorRig {
  root: THREE.Group;
  turret: THREE.Group;
  boomPivot: THREE.Group;
  stickPivot: THREE.Group;
  bucketPivot: THREE.Group;
  beacon: THREE.Mesh;
}

function buildExcavator(hazardTex: THREE.CanvasTexture): ExcavatorRig {
  const root = new THREE.Group();
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.34, metalness: 0.25 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.42, metalness: 0.8 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.88, metalness: 0.05 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.14, metalness: 0.94 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    roughness: 0.12,
    metalness: 0.2,
    transparent: true,
    opacity: 0.55,
  });
  const hazardMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.45, metalness: 0.1 });

  // Twin caterpillar tracks
  const trackGeo = new THREE.BoxGeometry(0.5, 0.46, 2.25);
  const wheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.54, 14);
  for (const sx of [-0.72, 0.72]) {
    const track = new THREE.Mesh(trackGeo, rubberMat);
    track.position.set(sx, 0.25, 0);
    track.castShadow = true;
    track.receiveShadow = true;
    root.add(track);
    for (const sz of [-0.95, 0, 0.95]) {
      const wheel = new THREE.Mesh(wheelGeo, darkSteelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(sx, 0.25, sz);
      root.add(wheel);
    }
  }
  // Undercarriage deck
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.28, 1.35), darkSteelMat);
  chassis.position.set(0, 0.42, 0);
  chassis.castShadow = true;
  root.add(chassis);

  // Rotating turret
  const turret = new THREE.Group();
  turret.position.set(0, 0.56, 0);
  root.add(turret);

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.68, 1.85), yellowMat);
  body.position.set(0, 0.36, -0.15);
  body.castShadow = true;
  turret.add(body);

  const counterWeight = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.62, 0.48), hazardMat);
  counterWeight.position.set(0, 0.36, -1.08);
  counterWeight.castShadow = true;
  turret.add(counterWeight);

  // Exhaust pipe
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.6, 10), darkSteelMat);
  exhaust.position.set(0.55, 0.95, -0.7);
  turret.add(exhaust);

  // Operator cab
  const cabFrame = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.96, 1.05), darkSteelMat);
  cabFrame.position.set(-0.36, 1.08, 0.12);
  cabFrame.castShadow = true;
  turret.add(cabFrame);

  const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.68, 0.88), glassMat);
  cabGlass.position.set(-0.36, 1.12, 0.16);
  turret.add(cabGlass);

  const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.1, 1.14), yellowMat);
  cabRoof.position.set(-0.36, 1.6, 0.12);
  turret.add(cabRoof);

  // Warning beacon
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xf97316,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.16, 12), beaconMat);
  beacon.position.set(-0.36, 1.72, 0.02);
  turret.add(beacon);

  // Articulated Boom -> Stick -> Bucket
  const boomPivot = new THREE.Group();
  boomPivot.position.set(0.42, 0.54, 0.62);
  turret.add(boomPivot);

  const boomSeg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 2.35), yellowMat);
  boomSeg.position.set(0, 0.36, 1.0);
  boomSeg.rotation.x = -0.34;
  boomSeg.castShadow = true;
  boomPivot.add(boomSeg);

  const boomPiston = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.35, 10), chromeMat);
  boomPiston.position.set(0, 0.14, 0.85);
  boomPiston.rotation.x = 1.18;
  boomPivot.add(boomPiston);

  const stickPivot = new THREE.Group();
  stickPivot.position.set(0, 0.72, 2.02);
  boomPivot.add(stickPivot);

  const stickSeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.85, 0.26), yellowMat);
  stickSeg.position.set(0, -0.82, 0.22);
  stickSeg.rotation.x = -0.25;
  stickSeg.castShadow = true;
  stickPivot.add(stickSeg);

  const stickPiston = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 10), chromeMat);
  stickPiston.position.set(0, -0.28, -0.02);
  stickPiston.rotation.x = 0.32;
  stickPivot.add(stickPiston);

  const bucketPivot = new THREE.Group();
  bucketPivot.position.set(0, -1.66, 0.44);
  stickPivot.add(bucketPivot);

  const bucketShell = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.52, 0.58), darkSteelMat);
  bucketShell.position.set(0, -0.18, 0.2);
  bucketShell.castShadow = true;
  bucketPivot.add(bucketShell);

  const bucketLip = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.08, 0.28), chromeMat);
  bucketLip.position.set(0, -0.4, 0.52);
  bucketPivot.add(bucketLip);

  return { root, turret, boomPivot, stickPivot, bucketPivot, beacon };
}

interface BuilderRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  headGroup: THREE.Group;
  glasses: THREE.Group;
  floatRing: THREE.Mesh;
}

function buildWorkerCharacter(): BuilderRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.62, metalness: 0.0 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.65, metalness: 0.05 });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xd9f99d,
    emissive: 0x84cc16,
    emissiveIntensity: 0.35,
    roughness: 0.35,
  });
  const jeansMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.85, metalness: 0.0 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.72, metalness: 0.1 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.15 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 });

  // Torso (safety vest)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.64, 0.32), vestMat);
  torso.position.set(0, 0.92, 0);
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Reflective strips
  for (const sy of [0.76, 0.92]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 0.34), stripeMat);
    strip.position.set(0, sy, 0);
    bodyGroup.add(strip);
  }

  // Head + hard hat
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.28, 0);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.4), skinMat);
  head.position.set(0, 0.22, 0);
  head.castShadow = true;
  headGroup.add(head);

  const eyeGeo = new THREE.BoxGeometry(0.07, 0.07, 0.04);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 });
  const lEye = new THREE.Mesh(eyeGeo, eyeMat);
  lEye.position.set(-0.09, 0.24, 0.2);
  const rEye = new THREE.Mesh(eyeGeo, eyeMat);
  rEye.position.set(0.09, 0.24, 0.2);
  headGroup.add(lEye, rEye);

  const smile = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.03), new THREE.MeshStandardMaterial({ color: 0x7c2d12 }));
  smile.position.set(0, 0.12, 0.2);
  headGroup.add(smile);

  const hatDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.27, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hatMat
  );
  hatDome.position.set(0, 0.35, 0);
  hatDome.castShadow = true;
  headGroup.add(hatDome);

  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.05, 18), hatMat);
  hatBrim.position.set(0, 0.37, 0.04);
  hatBrim.scale.set(0.95, 1, 1.15);
  headGroup.add(hatBrim);

  // Cool sunglasses (shown in finale)
  const glasses = new THREE.Group();
  glasses.visible = false;
  const gMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.12, metalness: 0.8 });
  const gL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.05), gMat);
  gL.position.set(-0.09, 0.24, 0.21);
  const gR = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.05), gMat);
  gR.position.set(0.09, 0.24, 0.21);
  const gBridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.04), hatMat);
  gBridge.position.set(0, 0.26, 0.21);
  glasses.add(gL, gR, gBridge);
  headGroup.add(glasses);

  // Arms
  const makeArm = (sx: number) => {
    const g = new THREE.Group();
    g.position.set(sx * 0.37, 1.18, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.18), shirtMat);
    sleeve.position.set(0, -0.12, 0);
    sleeve.castShadow = true;
    const fore = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.32, 0.16), skinMat);
    fore.position.set(0, -0.38, 0);
    fore.castShadow = true;
    g.add(sleeve, fore);
    bodyGroup.add(g);
    return g;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Legs
  const makeLeg = (sx: number) => {
    const g = new THREE.Group();
    g.position.set(sx * 0.15, 0.6, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.44, 0.22), jeansMat);
    leg.position.set(0, -0.22, 0);
    leg.castShadow = true;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.3), bootMat);
    boot.position.set(0, -0.52, 0.04);
    boot.castShadow = true;
    g.add(leg, boot);
    bodyGroup.add(g);
    return g;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // Donut float ring (visible during finale pool chill!)
  const floatRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.22, 14, 28),
    new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.25, metalness: 0.05 })
  );
  floatRing.rotation.x = Math.PI / 2;
  floatRing.position.set(0, 0.48, 0);
  floatRing.visible = false;
  floatRing.castShadow = true;
  root.add(floatRing);

  return { root, bodyGroup, leftLeg, rightLeg, leftArm, rightArm, headGroup, glasses, floatRing };
}

function buildPalmTree(seed: number): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5332, roughness: 0.9, metalness: 0.0 });
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x2f7d32,
    roughness: 0.68,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  // Curved segmented trunk
  const segs = 6;
  const leanX = Math.sin(seed * 2.1) * 0.16;
  const leanZ = Math.cos(seed * 1.7) * 0.14;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const h = 0.68;
    const rBot = 0.24 - t * 0.08;
    const rTop = rBot - 0.02;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 8), trunkMat);
    seg.position.set(cx + leanX * 0.25, cy + h * 0.5, cz + leanZ * 0.25);
    seg.rotation.z = -leanX * (0.4 + t * 0.6);
    seg.rotation.x = leanZ * (0.4 + t * 0.6);
    seg.castShadow = true;
    g.add(seg);
    cx += leanX * (0.45 + t * 0.55);
    cy += h * 0.92;
    cz += leanZ * (0.45 + t * 0.55);
  }

  // Fronds
  const crown = new THREE.Group();
  crown.position.set(cx, cy, cz);
  g.add(crown);
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2 + seed;
    const frondPivot = new THREE.Group();
    frondPivot.rotation.y = angle;
    const leafGeo = new THREE.ConeGeometry(0.42, 2.3, 4);
    leafGeo.scale(1, 1, 0.16);
    const frond = new THREE.Mesh(leafGeo, leafMat);
    frond.position.set(0, 0.08, 1.05);
    frond.rotation.x = Math.PI * 0.62;
    frond.castShadow = true;
    frondPivot.add(frond);
    crown.add(frondPivot);
  }
  // Coconuts
  const nutMat = new THREE.MeshStandardMaterial({ color: 0x5c3a1e, roughness: 0.78 });
  for (let i = 0; i < 3; i++) {
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), nutMat);
    const a = (i / 3) * Math.PI * 2;
    nut.position.set(Math.cos(a) * 0.22, -0.18, Math.sin(a) * 0.22);
    crown.add(nut);
  }
  return g;
}

interface PumpStationRig {
  root: THREE.Group;
  statusLed: THREE.Mesh;
  fanBlade: THREE.Group;
  gaugeNeedle: THREE.Mesh;
  pipeErrorMat: THREE.MeshStandardMaterial;
}

function buildPumpStation(gaugeTex: THREE.CanvasTexture): PumpStationRig {
  const root = new THREE.Group();
  const padMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85, metalness: 0.05 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.28, metalness: 0.22 });
  const motorMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.78 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.28, metalness: 0.86 });
  const pipeErrorMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.2 });

  // Concrete equipment pad
  const pad = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 1.8), padMat);
  pad.position.set(0, 0.11, 0);
  pad.receiveShadow = true;
  pad.castShadow = true;
  root.add(pad);

  // Sand Filter fiberglass tank
  const tankBase = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.62, 0.28, 16), motorMat);
  tankBase.position.set(-0.55, 0.34, 0);
  root.add(tankBase);

  const tankBody = new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 16), tankMat);
  tankBody.position.set(-0.55, 0.96, 0);
  tankBody.scale.set(1, 1.12, 1);
  tankBody.castShadow = true;
  root.add(tankBody);

  const valveTop = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.26, 12), motorMat);
  valveTop.position.set(-0.55, 1.72, 0);
  root.add(valveTop);

  const valveHandle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.09), brassMat);
  valveHandle.position.set(-0.55, 1.88, 0);
  root.add(valveHandle);

  // Pressure gauge
  const gaugeCase = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 16), brassMat);
  gaugeCase.rotation.x = Math.PI / 2;
  gaugeCase.position.set(-0.24, 1.74, 0.24);
  root.add(gaugeCase);
  const gaugeFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.14, 16),
    new THREE.MeshBasicMaterial({ map: gaugeTex })
  );
  gaugeFace.position.set(-0.24, 1.74, 0.275);
  root.add(gaugeFace);
  const gaugeNeedle = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.12, 0.01),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  gaugeNeedle.position.set(-0.24, 1.74, 0.28);
  root.add(gaugeNeedle);

  // Pump motor housing
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.85, 14), motorMat);
  motor.rotation.z = Math.PI / 2;
  motor.position.set(0.65, 0.56, 0);
  motor.castShadow = true;
  root.add(motor);

  const strainer = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.42, 12), pipeErrorMat);
  strainer.position.set(0.18, 0.52, 0.28);
  root.add(strainer);

  // Spinning cooling fan
  const fanBlade = new THREE.Group();
  fanBlade.position.set(1.1, 0.56, 0);
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 0.08), brassMat);
    blade.rotation.x = (i * Math.PI) / 2;
    fanBlade.add(blade);
  }
  root.add(fanBlade);

  // Status LED light
  const statusLedMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const statusLed = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), statusLedMat);
  statusLed.position.set(0.65, 0.96, 0.18);
  root.add(statusLed);

  return { root, statusLed, fanBlade, gaugeNeedle, pipeErrorMat };
}

function buildLoungeSet(umbrellaTex: THREE.CanvasTexture): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9a6332, roughness: 0.72, metalness: 0.0 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0xfff7ed, roughness: 0.85, metalness: 0.0 });
  const towelMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.9 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.9 });
  const canopyMat = new THREE.MeshStandardMaterial({ map: umbrellaTex, roughness: 0.7, side: THREE.DoubleSide });

  // Lounger frame
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, 2.05), woodMat);
  base.position.set(0, 0.36, 0);
  base.castShadow = true;
  g.add(base);
  for (const lx of [-0.38, 0.38]) {
    for (const lz of [-0.78, 0.78]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.1), woodMat);
      leg.position.set(lx, 0.17, lz);
      g.add(leg);
    }
  }
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.1, 1.38), cushionMat);
  pad.position.set(0, 0.48, 0.3);
  g.add(pad);
  const backRest = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.1, 0.68), cushionMat);
  backRest.position.set(0, 0.68, -0.66);
  backRest.rotation.x = 0.65;
  g.add(backRest);
  const towel = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.03, 0.95), towelMat);
  towel.position.set(0, 0.54, 0.35);
  g.add(towel);

  // Striped Umbrella
  const umbBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.12, 14), poleMat);
  umbBase.position.set(-1.05, 0.06, -0.15);
  g.add(umbBase);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.7, 10), poleMat);
  pole.position.set(-1.05, 1.35, -0.15);
  pole.castShadow = true;
  g.add(pole);
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.58, 12, 1, true), canopyMat);
  canopy.position.set(-1.05, 2.55, -0.15);
  canopy.castShadow = true;
  g.add(canopy);

  return g;
}

// ---------- Subtitle & Viral Shorts Storyboard ----------

interface CaptionCue {
  id: string;
  start: number;
  end: number;
  text: string;
  narration: string;
  badge?: {
    kind: 'error' | 'fix' | 'info' | 'win';
    label: string;
    detail?: string;
  };
  showDiagram?: boolean;
}

const CAPTION_CUES: CaptionCue[] = [
  { id: 'intro', start: 0.0, end: 2.3, text: 'COMO CONSTRUIR UMA PISCINA EM 3D!', narration: 'Quer construir uma piscina em 3D? Vem comigo!', badge: { kind: 'info', label: '🏗️ PASSO A PASSO 3D' } },
  { id: 'err1', start: 2.3, end: 5.5, text: 'ERRO #1: CAVAR SEM MARCAR!', narration: 'Erro um! Cavar sem marcar deixa o buraco torto e raso!', badge: { kind: 'error', label: '❌ ERRO #1', detail: 'BURACO TORTO & RASO' } },
  { id: 'fix1', start: 5.5, end: 8.5, text: 'CERTO: LASER + ESCAVAÇÃO PROFUNDA!', narration: 'O certo é usar laser e cavar fundo nas medidas exatas!', badge: { kind: 'fix', label: '✅ CORRIGIDO', detail: 'MEDIDA 6m × 3.5m × 1.8m' } },

  { id: 'err2', start: 8.5, end: 12.2, text: 'ERRO #2: CONCRETO SEM FERRO?', narration: 'Erro dois! Concreto sem ferro trinca inteiro!', badge: { kind: 'error', label: '❌ ERRO #2', detail: 'LAJE TRINCOU INTEIRA!' } },
  { id: 'fix2', start: 12.2, end: 16.5, text: 'BRITA + MALHA DE AÇO COMPLETA!', narration: 'Coloca brita e armação de aço completa pra segurar a pressão!', badge: { kind: 'fix', label: '✅ ARMAÇÃO OK', detail: 'AÇO SEGURA A PRESSÃO' } },

  { id: 'err3', start: 16.5, end: 20.1, text: 'ERRO #3: ESQUECEU OS CANOS!', narration: 'Erro três! Esqueceu os canos e o ralo de fundo!', badge: { kind: 'error', label: '❌ ERRO #3', detail: 'SEM RALO NEM SKIMMER' } },
  { id: 'fix3', start: 20.1, end: 25.0, text: 'CORTE RAIO-X: RALO, SKIMMER & BOMBA!', narration: 'No raio-x: ralo, skimmer, bomba e retorno ligados certinho!', badge: { kind: 'fix', label: '✅ HIDRÁULICA OK', detail: 'SUCÇÃO → FILTRO → RETORNO' }, showDiagram: true },

  { id: 'err4', start: 25.0, end: 29.2, text: 'ERRO #4: NÃO IMPERMEABILIZOU!', narration: 'Erro quatro! Sem impermeabilizar, vazou tudo na terra!', badge: { kind: 'error', label: '❌ ERRO #4', detail: 'VAZOU TUDO NA TERRA!' } },
  { id: 'fix4', start: 29.2, end: 34.0, text: 'MANTA AZUL + PASTILHA CERÂMICA!', narration: 'Manta azul e pastilha cerâmica: vedação cem por cento!', badge: { kind: 'fix', label: '✅ VEDADA 100%', detail: 'ZERO INFILTRAÇÃO' } },

  { id: 'err5', start: 34.0, end: 38.2, text: 'ERRO #5: PISO MUITO LISO!', narration: 'Erro cinco! Piso liso demais é escorregão garantido!', badge: { kind: 'error', label: '❌ ERRO #5', detail: 'ESCORREGÃO GARANTIDO!' } },
  { id: 'fix5', start: 38.2, end: 42.5, text: 'DECK ANTIDERRAPANTE + ESCADA INOX!', narration: 'Troca por deck antiderrapante e escada de inox!', badge: { kind: 'fix', label: '✅ SEGURO', detail: 'MADEIRA TEXTURIZADA' } },

  { id: 'err6', start: 42.5, end: 47.0, text: 'ERRO #6: DESLIGOU O FILTRO!', narration: 'Erro seis! Desligou o filtro e a água virou pântano!', badge: { kind: 'error', label: '❌ ERRO #6', detail: 'ÁGUA VIROU PÂNTANO' } },
  { id: 'fix6', start: 47.0, end: 52.0, text: 'LIGOU A BOMBA: CRISTALINA NA HORA!', narration: 'Ligou a bomba: água cristalina na hora!', badge: { kind: 'fix', label: '✅ FILTRANDO', detail: 'CICLO CONTÍNUO' }, showDiagram: true },

  { id: 'reveal', start: 52.0, end: 56.8, text: 'LEDS + PÔR DO SOL + PRANCHA!', narration: 'LEDs acesos, pôr do sol e prancha pronta!', badge: { kind: 'info', label: '✨ REVELAÇÃO FINAL' } },
  { id: 'finale', start: 56.8, end: 62.0, text: 'PISCINA DOS SONHOS 100% PRONTA!', narration: 'Piscina dos sonhos pronta! Curte e bora construir!', badge: { kind: 'win', label: '🏆 OBRA PERFEITA!', detail: 'CURTE & CONSTRÓI!' } },
];

// ---------- Procedural Construction Audio + Kael Narration Engine ----------

// Module-level guard so two PoolAudioEngine instances can never speak at the same time
let activeGlobalStopNarration: (() => void) | null = null;

class PoolAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private destNode: MediaStreamAudioDestinationNode | null = null;
  private muted = false;
  private disposed = false;
  private lastBeatIdx = -1;
  private triggeredMarks = new Set<string>();

  // Kael narration state (strictly single-voice, zero overlap)
  private voiceBuffers = new Map<string, AudioBuffer>();
  private voiceFetchState = new Map<string, 'loading' | 'failed'>();
  private voiceCooldownUntil = 0;
  private prefetchRunning = false;
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private activeCueId: string | null = null;
  private lastSpokenIdx = -1;
  private pendingCueIdx: number | null = null;
  private pendingTimer: number | null = null;
  private narrationGen = 0;
  private isSpeaking = false;
  private speechFallbackActive = false;
  private readonly boundStopSelf = () => this.stopNarration();

  public ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1.0;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.38;
      this.musicGain.connect(this.masterGain);

      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = 1.05;
      this.voiceGain.connect(this.masterGain);

      this.destNode = this.ctx.createMediaStreamDestination();
      this.masterGain.connect(this.destNode);
      return this.ctx;
    } catch {
      return null;
    }
  }

  public getStream(): MediaStream | null {
    return this.destNode ? this.destNode.stream : null;
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 1.0, this.ctx.currentTime, 0.04);
    }
    if (m) {
      this.stopNarration();
    }
  }

  public resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public stopNarration() {
    this.narrationGen += 1;
    this.pendingCueIdx = null;
    if (this.pendingTimer !== null) {
      window.clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.onended = null;
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch {
        // ignore already stopped source
      }
      this.activeVoiceSource = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore cancel error
      }
    }
    this.speechFallbackActive = false;
    this.isSpeaking = false;
    if (activeGlobalStopNarration === this.boundStopSelf) {
      activeGlobalStopNarration = null;
    }
    this.updateDucking();
  }

  private updateDucking() {
    if (!this.musicGain || !this.ctx) return;
    const target = this.isSpeaking ? 0.14 : 0.38;
    this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  public resetTimeline() {
    this.lastBeatIdx = -1;
    this.triggeredMarks.clear();
    this.activeCueId = null;
    this.lastSpokenIdx = -1;
    this.stopNarration();
  }

  private onUtteranceFinished(gen: number) {
    if (gen !== this.narrationGen) return;
    this.activeVoiceSource = null;
    this.speechFallbackActive = false;
    this.isSpeaking = false;
    this.updateDucking();

    const nextIdx = this.pendingCueIdx;
    this.pendingCueIdx = null;
    if (nextIdx !== null && !this.disposed && !this.muted) {
      if (this.pendingTimer !== null) window.clearTimeout(this.pendingTimer);
      const scheduledGen = this.narrationGen;
      this.pendingTimer = window.setTimeout(() => {
        this.pendingTimer = null;
        if (this.disposed || this.muted || scheduledGen !== this.narrationGen || this.isSpeaking) return;
        this.startCueNarration(nextIdx);
      }, 90);
    }
  }

  private async fetchVoiceClip(cueId: string): Promise<AudioBuffer | null> {
    const existing = this.voiceBuffers.get(cueId);
    if (existing) return existing;
    if (this.disposed) return null;
    if (Date.now() < this.voiceCooldownUntil) return null;
    if (this.voiceFetchState.get(cueId) === 'loading') return null;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    this.voiceFetchState.set(cueId, 'loading');
    try {
      const url = apiUrl(`/api/audio/pool-shorts-narration?cue=${encodeURIComponent(cueId)}`);
      const resp = await fetch(url);
      if (resp.status === 429) {
        const retrySec = Number(resp.headers.get('Retry-After') || '30');
        this.voiceCooldownUntil = Date.now() + Math.max(10, retrySec) * 1000;
        this.voiceFetchState.delete(cueId);
        return null;
      }
      if (!resp.ok) {
        this.voiceFetchState.set(cueId, 'failed');
        return null;
      }
      const arr = await resp.arrayBuffer();
      if (this.disposed || arr.byteLength <= 44) {
        this.voiceFetchState.set(cueId, 'failed');
        return null;
      }
      const decoded = await ctx.decodeAudioData(arr.slice(0));
      if (this.disposed) return null;
      this.voiceBuffers.set(cueId, decoded);
      this.voiceFetchState.delete(cueId);
      return decoded;
    } catch {
      this.voiceFetchState.set(cueId, 'failed');
      return null;
    }
  }

  private prefetchAhead(cueIdx: number) {
    if (this.prefetchRunning || this.disposed) return;
    const nextCue = CAPTION_CUES[cueIdx + 1];
    if (!nextCue || this.voiceBuffers.has(nextCue.id) || this.voiceFetchState.has(nextCue.id)) return;
    if (Date.now() < this.voiceCooldownUntil) return;

    this.prefetchRunning = true;
    void this.fetchVoiceClip(nextCue.id).finally(() => {
      this.prefetchRunning = false;
    });
  }

  private playVoiceBuffer(cue: CaptionCue, buf: AudioBuffer, expectedGen: number) {
    if (this.disposed || this.muted || !this.ctx || !this.voiceGain) return;
    if (expectedGen !== this.narrationGen || this.activeCueId !== cue.id) return;

    // Ensure no other instance or speechSynthesis utterance is active
    if (activeGlobalStopNarration && activeGlobalStopNarration !== this.boundStopSelf) {
      activeGlobalStopNarration();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore cancel error
      }
    }
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.onended = null;
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch {
        // ignore stop error
      }
      this.activeVoiceSource = null;
    }

    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      // Gently auto-fit clip speed so Kael finishes cleanly inside the scene slot without overlapping
      const slotDur = Math.max(1.4, cue.end - cue.start - 0.16);
      const fitRate = buf.duration > slotDur ? Math.min(1.26, buf.duration / slotDur) : 1.0;
      src.playbackRate.value = fitRate;
      src.connect(this.voiceGain);
      this.activeVoiceSource = src;
      activeGlobalStopNarration = this.boundStopSelf;
      this.isSpeaking = true;
      this.speechFallbackActive = false;
      this.updateDucking();
      const myGen = this.narrationGen;
      src.onended = () => this.onUtteranceFinished(myGen);
      src.start(this.ctx.currentTime + 0.015);
    } catch {
      this.onUtteranceFinished(expectedGen);
    }
  }

  private speakFallback(cue: CaptionCue, expectedGen: number) {
    if (this.disposed || this.muted) return;
    if (expectedGen !== this.narrationGen || this.activeCueId !== cue.id) return;
    if (this.activeVoiceSource) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (activeGlobalStopNarration && activeGlobalStopNarration !== this.boundStopSelf) {
      activeGlobalStopNarration();
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(cue.narration);
      utter.lang = 'pt-BR';
      utter.rate = 1.15;
      utter.pitch = 1.08;
      const voices = window.speechSynthesis.getVoices();
      const ptVoice =
        voices.find((v) => /pt[-_]BR/i.test(v.lang) && /male|daniel|felipe|lucas|antonio|ricardo|google português/i.test(v.name)) ||
        voices.find((v) => /pt[-_]BR/i.test(v.lang)) ||
        voices.find((v) => /^pt/i.test(v.lang));
      if (ptVoice) utter.voice = ptVoice;

      activeGlobalStopNarration = this.boundStopSelf;
      this.speechFallbackActive = true;
      this.isSpeaking = true;
      this.updateDucking();
      const myGen = this.narrationGen;
      utter.onend = () => this.onUtteranceFinished(myGen);
      utter.onerror = () => this.onUtteranceFinished(myGen);
      window.speechSynthesis.speak(utter);
    } catch {
      this.onUtteranceFinished(expectedGen);
    }
  }

  private startCueNarration(cueIdx: number) {
    const cue = CAPTION_CUES[cueIdx];
    if (!cue) return;
    this.activeCueId = cue.id;
    this.lastSpokenIdx = cueIdx;

    if (this.muted) {
      this.prefetchAhead(cueIdx);
      return;
    }

    // Reserve this generation token cleanly before async fetch
    this.stopNarration();
    const myGen = this.narrationGen;

    const cached = this.voiceBuffers.get(cue.id);
    if (cached) {
      this.playVoiceBuffer(cue, cached, myGen);
      this.prefetchAhead(cueIdx);
      return;
    }

    // Try Gemini TTS (Kael's Puck voice); if unavailable or rate-limited, fall back to browser pt-BR speech
    if (Date.now() < this.voiceCooldownUntil || this.voiceFetchState.get(cue.id) === 'failed') {
      this.speakFallback(cue, myGen);
      return;
    }

    void this.fetchVoiceClip(cue.id).then((buf) => {
      if (this.disposed || this.muted || myGen !== this.narrationGen || this.activeCueId !== cue.id) return;
      if (buf) {
        this.playVoiceBuffer(cue, buf, myGen);
      } else {
        this.speakFallback(cue, myGen);
      }
      this.prefetchAhead(cueIdx);
    });
  }

  private triggerNarration(cueIdx: number) {
    const cue = CAPTION_CUES[cueIdx];
    if (!cue || cue.id === this.activeCueId) return;

    // Never talk over the previous sentence! Queue the immediate next cue cleanly until it ends;
    // only interrupt immediately if jumping across non-adjacent cues (e.g., seek).
    if (this.isSpeaking && this.lastSpokenIdx >= 0 && cueIdx === this.lastSpokenIdx + 1) {
      this.pendingCueIdx = cueIdx;
      this.prefetchAhead(cueIdx);
      return;
    }

    this.startCueNarration(cueIdx);
  }

  private tone(freq: number, endFreq: number, dur: number, type: OscillatorType, vol = 0.25, delay = 0) {
    const ctx = this.ctx;
    const out = this.musicGain;
    if (!ctx || !out || this.muted) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), now + dur);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  private noiseBurst(dur: number, cutoff: number, vol = 0.2, delay = 0) {
    const ctx = this.ctx;
    const out = this.musicGain;
    if (!ctx || !out || this.muted) return;
    const len = Math.max(64, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.45));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(ctx.currentTime + delay);
  }

  private playOnce(id: string, fn: () => void) {
    if (this.triggeredMarks.has(id)) return;
    this.triggeredMarks.add(id);
    fn();
  }

  public update(t: number, isPlaying: boolean) {
    if (!isPlaying || !this.ctx || this.ctx.state !== 'running') return;

    // Trigger Kael's voice narration for the active storyboard cue
    const cueIdx = CAPTION_CUES.findIndex((c) => t >= c.start && t < c.end);
    if (cueIdx >= 0) {
      this.triggerNarration(cueIdx);
    }

    // Upbeat DIY Shorts background groove (118 BPM)
    const beatDur = 60 / 118;
    const beatIdx = Math.floor(t / beatDur);
    if (beatIdx !== this.lastBeatIdx) {
      this.lastBeatIdx = beatIdx;
      const step = beatIdx % 8;
      // Soft kick on 0, 3, 4, 6
      if (step === 0 || step === 4) {
        this.tone(135, 42, 0.14, 'sine', 0.22);
      } else if (step === 3 || step === 6) {
        this.tone(120, 48, 0.09, 'sine', 0.13);
      }
      // Crisp hi-hat tick
      this.noiseBurst(0.035, 6500, step % 2 === 0 ? 0.05 : 0.08);
      // Bouncy marimba chord progression
      const roots = [261.63, 329.63, 392.0, 293.66];
      const bar = Math.floor(beatIdx / 8) % roots.length;
      const r = roots[bar];
      const arp = [1, 1.25, 1.5, 2, 1.5, 1.25, 1.5, 1.25][step];
      this.tone(r * arp, r * arp, 0.16, 'triangle', 0.09);
    }

    // Scripted construction & error gags SFX
    if (t > 2.35) this.playOnce('err1', () => { this.tone(190, 95, 0.32, 'sawtooth', 0.22); this.tone(150, 75, 0.32, 'square', 0.12, 0.16); });
    if (t > 5.5) this.playOnce('fix1', () => { this.tone(523, 784, 0.18, 'triangle', 0.24); this.tone(784, 1046, 0.22, 'triangle', 0.2, 0.12); });

    if (t > 8.6) this.playOnce('crack', () => { this.noiseBurst(0.32, 1600, 0.42); this.tone(120, 45, 0.25, 'sawtooth', 0.24); });
    if (t > 12.25) {
      this.playOnce('rebar', () => {
        for (let i = 0; i < 6; i++) {
          this.tone(720 + i * 95, 640 + i * 80, 0.09, 'square', 0.08, i * 0.11);
        }
      });
    }

    if (t > 16.6) this.playOnce('err3', () => { this.tone(240, 120, 0.26, 'sawtooth', 0.22); this.noiseBurst(0.18, 900, 0.22, 0.12); });
    if (t > 20.15) this.playOnce('xray', () => { this.tone(320, 920, 0.34, 'sine', 0.2); });

    if (t > 25.15) this.playOnce('leak', () => { this.noiseBurst(0.45, 700, 0.25); this.tone(420, 140, 0.38, 'triangle', 0.18); });
    if (t > 29.25) this.playOnce('tile', () => { this.tone(660, 990, 0.2, 'triangle', 0.2); this.tone(880, 1320, 0.2, 'triangle', 0.16, 0.14); });

    if (t > 34.4) this.playOnce('slip', () => { this.tone(360, 1280, 0.28, 'sine', 0.25); this.tone(1280, 260, 0.32, 'sine', 0.24, 0.28); });
    if (t > 38.3) this.playOnce('deck', () => { this.tone(440, 660, 0.16, 'triangle', 0.2); this.tone(660, 880, 0.2, 'triangle', 0.18, 0.1); });

    if (t > 42.65) this.playOnce('algae', () => { this.tone(233, 210, 0.28, 'sawtooth', 0.16); this.tone(196, 155, 0.45, 'sawtooth', 0.16, 0.28); });
    if (t > 47.05) this.playOnce('pumpOn', () => { this.tone(180, 560, 0.45, 'sine', 0.2); this.tone(587, 1174, 0.24, 'triangle', 0.2, 0.25); });

    if (t > 56.95) this.playOnce('boing', () => { this.tone(210, 520, 0.24, 'sine', 0.24); this.tone(520, 280, 0.22, 'sine', 0.2, 0.2); });
    if (t > 58.05) this.playOnce('splash', () => { this.noiseBurst(0.65, 2200, 0.48); this.tone(280, 90, 0.22, 'sine', 0.22); });
    if (t > 58.65) this.playOnce('win', () => {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => this.tone(n, n, 0.38, 'triangle', 0.22, i * 0.1));
    });
  }

  public dispose() {
    this.disposed = true;
    this.stopNarration();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.musicGain = null;
    this.voiceGain = null;
    this.destNode = null;
    this.voiceBuffers.clear();
  }
}

// ---------- Main 3D Vertical Shorts Theater ----------

export class PoolShortsTheater {
  private container: HTMLElement;
  private onTelemetry: (t: PoolShortsTelemetry) => void;
  private isSoftwareGl: boolean;

  private compositeCanvas: HTMLCanvasElement;
  private compositeCtx: CanvasRenderingContext2D;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremEnv: THREE.WebGLRenderTarget;

  private outWidth: number;
  private outHeight: number;
  private resolutionLabel: string;

  // Lights
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fillLight: THREE.DirectionalLight;
  private poolLights: THREE.PointLight[] = [];
  private poolLightBulbs: THREE.Mesh[] = [];

  // Textures needing animation / disposal
  private waterTex: THREE.CanvasTexture;
  private ownedTextures: THREE.Texture[] = [];

  // Dynamic Scene Groups
  private cutawayFrontPanel: THREE.Group;
  private frontGroundApron: THREE.Mesh;
  private concreteFrontWall: THREE.Mesh;
  private chalkOutline: THREE.Group;
  private errorWireframeX: THREE.Group;
  private excavatedBasin: THREE.Group;
  private badShallowPit: THREE.Mesh;
  private gravelLayer: THREE.Mesh;
  private crackedSlabGroup: THREE.Group;
  private crackLeft: THREE.Mesh;
  private crackRight: THREE.Mesh;
  private rebarGroup: THREE.Group;
  private rebarBars: THREE.Mesh[] = [];
  private pipeGroup: THREE.Group;
  private errorGhostPipes: THREE.Group;
  private flowBeads: Array<{ mesh: THREE.Mesh; curve: THREE.CatmullRomCurve3; offset: number }> = [];
  private concreteShell: THREE.Group;
  private waterproofLayer: THREE.Group;
  private mosaicShell: THREE.Group;
  private leakStreams: THREE.Mesh[] = [];
  private badMarbleDeck: THREE.Mesh;
  private woodDeckPlanks: THREE.Mesh[] = [];
  private ladderGroup: THREE.Group;
  private waterSurface: THREE.Mesh;
  private waterMat: THREE.MeshPhysicalMaterial;
  private waterVolume: THREE.Mesh;
  private waterVolumeMat: THREE.MeshStandardMaterial;
  private gardenHose: THREE.Group;
  private hoseStream: THREE.Mesh;
  private divingBoard: THREE.Group;
  private loungeSet: THREE.Group;
  private grassLawnPatch: THREE.Mesh;
  private particles: Array<{ mesh: THREE.Mesh; vx: number; vy: number; vz: number; phase: number; kind: 'dirt' | 'splash' | 'algae' }> = [];

  private excavator: ExcavatorRig;
  private worker: BuilderRig;
  private pumpStation: PumpStationRig;

  // Audio & Playback
  private audio = new PoolAudioEngine();
  private currentTime = 0;
  private lastTickPerf = 0;
  private isPlaying = false;
  private isMuted = false;
  private showSubtitles = true;
  private frameId = 0;
  private disposed = false;
  private lastTelemetryAt = 0;

  // Video Recorder
  private recorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private recordingState: PoolShortsTelemetry['recordingState'] = 'idle';
  private recordingProgress = 0;
  private videoBlobUrl: string | null = null;
  private videoMimeType = 'video/webm';
  private pendingDownload = false;

  constructor(container: HTMLElement, onTelemetry: (t: PoolShortsTelemetry) => void) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.isSoftwareGl = detectSoftwareGl();

    // Vertical 9:16 Shorts resolution
    this.outWidth = this.isSoftwareGl ? 540 : 720;
    this.outHeight = this.isSoftwareGl ? 960 : 1280;
    this.resolutionLabel = this.isSoftwareGl ? '540×960 Vertical' : '720×1280 Shorts HD';

    this.compositeCanvas = document.createElement('canvas');
    this.compositeCanvas.width = this.outWidth;
    this.compositeCanvas.height = this.outHeight;
    this.compositeCanvas.className = 'w-full h-full object-contain block';
    this.compositeCtx = this.compositeCanvas.getContext('2d')!;
    this.container.innerHTML = '';
    this.container.appendChild(this.compositeCanvas);

    // Offscreen WebGLRenderer feeding the 2D compositor canvas (so Shorts captions & stamps bake into downloads!)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(this.outWidth, this.outHeight, false);
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Scene + Sky/Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, 26, 78);

    // Studio Environment Reflection (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmremEnv = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.pmremEnv.texture;
    pmrem.dispose();

    // Vertical camera (narrow horizontal FOV tailored to 9:16 framing)
    this.camera = new THREE.PerspectiveCamera(42, this.outWidth / this.outHeight, 0.2, 160);
    this.camera.position.set(8.5, 8.2, 11.5);
    this.camera.lookAt(0, 0.2, 0);

    // 3-Point Warm/Cool Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(0xcbe9ff, 0x5c4a32, 0.95);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1d6, 2.35);
    this.keyLight.position.set(11, 16, 9);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 42;
    this.keyLight.shadow.camera.left = -12;
    this.keyLight.shadow.camera.right = 12;
    this.keyLight.shadow.camera.top = 12;
    this.keyLight.shadow.camera.bottom = -12;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
    this.fillLight.position.set(-10, 8, -8);
    this.scene.add(this.fillLight);

    // Procedural Textures
    const grassTex = makeGrassTexture(maxAniso);
    const soilTex = makeSoilStrataTexture(maxAniso);
    const mosaicTex = makeMosaicTileTexture(maxAniso);
    const waterlineTex = makeWaterlineBorderTexture(maxAniso);
    const woodTex = makeWoodDeckTexture(maxAniso);
    const concreteTex = makeConcreteTexture(maxAniso, '#9ca3af', 0.14);
    const gravelTex = makeConcreteTexture(maxAniso, '#78716c', 0.35);
    const hazardTex = makeHazardStripeTexture(maxAniso);
    const gaugeTex = makeGaugeDialTexture(maxAniso);
    const umbrellaTex = makeUmbrellaTexture(maxAniso);
    this.waterTex = makeWaterCausticsTexture(maxAniso);

    this.ownedTextures.push(
      grassTex,
      soilTex,
      mosaicTex,
      waterlineTex,
      woodTex,
      concreteTex,
      gravelTex,
      hazardTex,
      gaugeTex,
      umbrellaTex,
      this.waterTex
    );

    // --- Extended Outdoor Backyard World with REAL pool cutout hole (never covers the pool!) ---
    const groundMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.92, metalness: 0.0 });
    const halfGround = 70;
    const groundShape = new THREE.Shape();
    groundShape.moveTo(-halfGround, -halfGround);
    groundShape.lineTo(halfGround, -halfGround);
    groundShape.lineTo(halfGround, halfGround);
    groundShape.lineTo(-halfGround, halfGround);
    groundShape.closePath();

    // Hole spans the pool basin (x: -3.14..3.14) AND the front X-ray cutaway trench (z: -1.94..4.4 -> shape Y: -4.4..1.94 after rotateX(-PI/2))
    const hole = new THREE.Path();
    hole.moveTo(-3.16, -4.6);
    hole.lineTo(3.16, -4.6);
    hole.lineTo(3.16, 1.94);
    hole.lineTo(-3.16, 1.94);
    hole.closePath();
    groundShape.holes.push(hole);

    const outerGroundGeo = new THREE.ShapeGeometry(groundShape);
    const uvAttr = outerGroundGeo.attributes.uv;
    const posAttr = outerGroundGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      uvAttr.setXY(i, (posAttr.getX(i) + halfGround) / (halfGround * 2), (posAttr.getY(i) + halfGround) / (halfGround * 2));
    }
    uvAttr.needsUpdate = true;

    const outerGround = new THREE.Mesh(outerGroundGeo, groundMat);
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.set(0, -0.02, 0);
    outerGround.receiveShadow = true;
    this.scene.add(outerGround);

    // Removable front lawn apron that covers the X-ray trench in Acts I, II & VII and slides away in Acts III-VI
    const apronGeo = new THREE.PlaneGeometry(6.32, 2.74);
    const apronUv = apronGeo.attributes.uv;
    const apronPos = apronGeo.attributes.position;
    for (let i = 0; i < apronPos.count; i++) {
      const wx = apronPos.getX(i);
      const wz = 3.27 - apronPos.getY(i);
      apronUv.setXY(i, (wx + halfGround) / (halfGround * 2), (-wz + halfGround) / (halfGround * 2));
    }
    apronUv.needsUpdate = true;
    this.frontGroundApron = new THREE.Mesh(apronGeo, groundMat);
    this.frontGroundApron.rotation.x = -Math.PI / 2;
    this.frontGroundApron.position.set(0, -0.02, 3.27);
    this.frontGroundApron.receiveShadow = true;
    this.scene.add(this.frontGroundApron);

    // Solid soil floor beneath the X-ray trench so the cutaway diorama sits on real earth
    const trenchFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 3.2),
      new THREE.MeshStandardMaterial({ color: 0x4b3b2e, roughness: 0.96, metalness: 0.0 })
    );
    trenchFloor.rotation.x = -Math.PI / 2;
    trenchFloor.position.set(0, -2.18, 3.2);
    trenchFloor.receiveShadow = true;
    this.scene.add(trenchFloor);

    // Rear wooden backyard fence
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.86 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x5c3a1e, roughness: 0.9 });
    const fenceGroup = new THREE.Group();
    fenceGroup.position.set(0, 0, -9.2);
    for (let x = -12; x <= 12; x += 2.0) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 0.18), postMat);
      post.position.set(x, 1.1, 0);
      post.castShadow = true;
      fenceGroup.add(post);
      if (x < 12) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(1.88, 1.85, 0.08), fenceMat);
        panel.position.set(x + 1.0, 1.02, 0);
        panel.castShadow = true;
        panel.receiveShadow = true;
        fenceGroup.add(panel);
      }
    }
    this.scene.add(fenceGroup);

    // Decorative palm trees & low garden hedges framing the vertical shot
    const palmPositions: Array<[number, number, number]> = [
      [-6.8, -6.2, 0.8],
      [6.9, -5.8, 2.1],
      [-8.5, -1.5, 4.0],
      [8.2, -1.2, 5.2],
    ];
    palmPositions.forEach(([px, pz, s]) => {
      const palm = buildPalmTree(s);
      palm.position.set(px, 0, pz);
      this.scene.add(palm);
    });

    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x356e2d, roughness: 0.9 });
    for (let i = -3; i <= 3; i++) {
      if (Math.abs(i) === 0) continue;
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.8 + (Math.abs(i) % 2) * 0.25, 0), hedgeMat);
      bush.position.set(i * 2.1, 0.45, -7.8);
      bush.scale.set(1.3, 0.85, 0.9);
      bush.castShadow = true;
      this.scene.add(bush);
    }

    // --- Pool Plot Dimensions (6.0m x 3.6m, 2.0m deep diorama cut) ---
    const soilMat = new THREE.MeshStandardMaterial({ map: soilTex, roughness: 0.96, metalness: 0.0 });
    const concreteMat = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.78, metalness: 0.05 });
    const gravelMat = new THREE.MeshStandardMaterial({ map: gravelTex, roughness: 0.96, metalness: 0.0 });
    const mosaicMat = new THREE.MeshStandardMaterial({ map: mosaicTex, roughness: 0.16, metalness: 0.12 });
    const waterlineMat = new THREE.MeshStandardMaterial({ map: waterlineTex, roughness: 0.14, metalness: 0.15 });
    const copingMat = new THREE.MeshStandardMaterial({ color: 0xf1ece3, roughness: 0.65, metalness: 0.04 });

    // Intact lawn patch covering the hole at t=0
    this.grassLawnPatch = new THREE.Mesh(
      new THREE.BoxGeometry(6.05, 0.08, 3.65),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.92 })
    );
    this.grassLawnPatch.position.set(0, 0.0, 0);
    this.grassLawnPatch.receiveShadow = true;
    this.scene.add(this.grassLawnPatch);

    // Excavated dark soil cavity walls
    this.excavatedBasin = new THREE.Group();
    const backWallSoil = new THREE.Mesh(new THREE.BoxGeometry(6.0, 2.0, 0.24), soilMat);
    backWallSoil.position.set(0, -1.0, -1.92);
    const leftWallSoil = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.0, 3.6), soilMat);
    leftWallSoil.position.set(-3.12, -1.0, 0);
    const rightWallSoil = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.0, 3.6), soilMat);
    rightWallSoil.position.set(3.12, -1.0, 0);
    const floorSoil = new THREE.Mesh(new THREE.BoxGeometry(6.48, 0.22, 4.08), soilMat);
    floorSoil.position.set(0, -2.08, 0);
    this.excavatedBasin.add(backWallSoil, leftWallSoil, rightWallSoil, floorSoil);
    this.scene.add(this.excavatedBasin);

    // Sliding front cross-section cutaway soil wall (slides away in Acts III-VI!)
    this.cutawayFrontPanel = new THREE.Group();
    const frontSoil = new THREE.Mesh(new THREE.BoxGeometry(6.24, 2.02, 0.26), soilMat);
    frontSoil.position.set(0, -1.0, 1.92);
    frontSoil.castShadow = true;
    frontSoil.receiveShadow = true;
    this.cutawayFrontPanel.add(frontSoil);
    const frontGrassCap = new THREE.Mesh(
      new THREE.BoxGeometry(6.26, 0.08, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x4d8a3b, roughness: 0.9 })
    );
    frontGrassCap.position.set(0, 0.0, 1.92);
    this.cutawayFrontPanel.add(frontGrassCap);
    this.scene.add(this.cutawayFrontPanel);

    // Error #1: Tiny crooked shallow hole
    this.badShallowPit = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.32, 1.6),
      new THREE.MeshStandardMaterial({ color: 0x5c3a1e, roughness: 0.96 })
    );
    this.badShallowPit.position.set(-0.6, 0.04, 0.2);
    this.badShallowPit.rotation.y = 0.28;
    this.badShallowPit.visible = false;
    this.scene.add(this.badShallowPit);

    // Laser-chalk measurement outline
    this.chalkOutline = new THREE.Group();
    const chalkMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const cTop = new THREE.Mesh(new THREE.BoxGeometry(6.16, 0.04, 0.09), chalkMat);
    cTop.position.set(0, 0.05, -1.84);
    const cBot = cTop.clone();
    cBot.position.z = 1.84;
    const cL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 3.74), chalkMat);
    cL.position.set(-3.04, 0.05, 0);
    const cR = cL.clone();
    cR.position.x = 3.04;
    this.chalkOutline.add(cTop, cBot, cL, cR);
    this.chalkOutline.visible = false;
    this.scene.add(this.chalkOutline);

    // Giant pulsing red 3D "X" marker for error gags
    this.errorWireframeX = new THREE.Group();
    const errRedMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.8,
      roughness: 0.25,
    });
    const xBar1 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.28, 0.24), errRedMat);
    xBar1.rotation.z = Math.PI / 4;
    const xBar2 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.28, 0.24), errRedMat);
    xBar2.rotation.z = -Math.PI / 4;
    this.errorWireframeX.add(xBar1, xBar2);
    this.errorWireframeX.position.set(0, 1.5, 0.3);
    this.errorWireframeX.visible = false;
    this.scene.add(this.errorWireframeX);

    // Gravel sub-base layer
    this.gravelLayer = new THREE.Mesh(new THREE.BoxGeometry(5.92, 0.28, 3.52), gravelMat);
    this.gravelLayer.position.set(0, -1.84, 0);
    this.gravelLayer.receiveShadow = true;
    this.scene.add(this.gravelLayer);

    // Error #2: Cracked unreinforced thin concrete slab
    this.crackedSlabGroup = new THREE.Group();
    const thinMat = new THREE.MeshStandardMaterial({ color: 0xb0b7bf, roughness: 0.85 });
    this.crackLeft = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.16, 3.35), thinMat);
    this.crackLeft.position.set(-1.44, -1.62, 0);
    this.crackRight = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.16, 3.35), thinMat);
    this.crackRight.position.set(1.44, -1.62, 0);
    this.crackedSlabGroup.add(this.crackLeft, this.crackRight);
    this.crackedSlabGroup.visible = false;
    this.scene.add(this.crackedSlabGroup);

    // Steel Rebar Cage
    this.rebarGroup = new THREE.Group();
    const rebarMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.48, metalness: 0.82 });
    // Floor grid bars
    for (let z = -1.5; z <= 1.5; z += 0.5) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 5.75, 6), rebarMat);
      b.rotation.z = Math.PI / 2;
      b.position.set(0, -1.56, z);
      this.rebarGroup.add(b);
      this.rebarBars.push(b);
    }
    for (let x = -2.6; x <= 2.6; x += 0.65) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.35, 6), rebarMat);
      b.rotation.x = Math.PI / 2;
      b.position.set(x, -1.54, 0);
      this.rebarGroup.add(b);
      this.rebarBars.push(b);
    }
    // Vertical wall rebar spikes
    for (let x = -2.6; x <= 2.6; x += 0.65) {
      for (const z of [-1.62, 1.62]) {
        const v = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.58, 6), rebarMat);
        v.position.set(x, -0.78, z);
        this.rebarGroup.add(v);
        this.rebarBars.push(v);
      }
    }
    for (let z = -1.3; z <= 1.3; z += 0.65) {
      for (const x of [-2.82, 2.82]) {
        const v = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.58, 6), rebarMat);
        v.position.set(x, -0.78, z);
        this.rebarGroup.add(v);
        this.rebarBars.push(v);
      }
    }
    this.rebarGroup.visible = false;
    this.scene.add(this.rebarGroup);

    // Concrete Pool Shell (back, left, right, floor, shallow steps, low cutaway front rim)
    this.concreteShell = new THREE.Group();
    const csFloor = new THREE.Mesh(new THREE.BoxGeometry(5.96, 0.24, 3.56), concreteMat);
    csFloor.position.set(0, -1.56, 0);
    const csBack = new THREE.Mesh(new THREE.BoxGeometry(5.96, 1.58, 0.24), concreteMat);
    csBack.position.set(0, -0.78, -1.66);
    const csLeft = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.58, 3.56), concreteMat);
    csLeft.position.set(-2.86, -0.78, 0);
    const csRight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.58, 3.56), concreteMat);
    csRight.position.set(2.86, -0.78, 0);
    const csStep1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.36, 1.6), concreteMat);
    csStep1.position.set(-2.18, -1.26, -0.75);
    const csStep2 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 1.6), concreteMat);
    csStep2.position.set(-2.42, -1.08, -0.75);
    const csFront = new THREE.Mesh(new THREE.BoxGeometry(5.96, 1.58, 0.22), concreteMat);
    csFront.position.set(0, -0.78, 1.67);
    this.concreteFrontWall = csFront;
    this.concreteShell.add(csFloor, csBack, csLeft, csRight, csStep1, csStep2, csFront);
    this.concreteShell.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.concreteShell.visible = false;
    this.scene.add(this.concreteShell);

    // Error #3: Ghost red trapped pipes outside concrete
    this.errorGhostPipes = new THREE.Group();
    const ghostPipeMat = new THREE.MeshBasicMaterial({ color: 0xef4444, wireframe: true });
    const gPipe1 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.8, 10), ghostPipeMat);
    gPipe1.rotation.z = Math.PI / 2;
    gPipe1.position.set(0.4, -0.5, 2.25);
    const gPipe2 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.2, 10), ghostPipeMat);
    gPipe2.position.set(2.3, -1.1, 2.25);
    this.errorGhostPipes.add(gPipe1, gPipe2);
    this.errorGhostPipes.visible = false;
    this.scene.add(this.errorGhostPipes);

    // Real Hydraulics: PVC Pipes (Bottom Drain -> Pump -> Filter -> Return Jets) + Skimmer
    this.pipeGroup = new THREE.Group();
    const pvcSuctionMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3, metalness: 0.15 });
    const pvcReturnMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, roughness: 0.25, metalness: 0.15 });
    const drainMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.4 });

    const drainPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 16), drainMat);
    drainPlate.position.set(1.2, -1.42, 0.1);
    this.pipeGroup.add(drainPlate);

    const skimmerBox = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.34, 0.36), drainMat);
    skimmerBox.position.set(2.98, -0.26, -0.8);
    this.pipeGroup.add(skimmerBox);

    const suctionCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.2, -1.44, 0.1),
      new THREE.Vector3(1.2, -1.9, 1.3),
      new THREE.Vector3(3.45, -1.9, 1.3),
      new THREE.Vector3(3.9, -1.1, 0.5),
      new THREE.Vector3(4.2, 0.48, 0.28),
    ]);
    const suctionPipe = new THREE.Mesh(new THREE.TubeGeometry(suctionCurve, 32, 0.095, 10, false), pvcSuctionMat);
    this.pipeGroup.add(suctionPipe);

    const skimmerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(3.1, -0.28, -0.8),
      new THREE.Vector3(3.85, -0.28, -0.8),
      new THREE.Vector3(4.2, 0.42, 0.0),
    ]);
    const skimmerPipe = new THREE.Mesh(new THREE.TubeGeometry(skimmerCurve, 22, 0.085, 10, false), pvcSuctionMat);
    this.pipeGroup.add(skimmerPipe);

    const returnCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(3.55, 1.66, 0.0),
      new THREE.Vector3(3.55, 0.65, -1.2),
      new THREE.Vector3(3.0, -0.45, -1.2),
      new THREE.Vector3(1.8, -0.45, -1.62),
    ]);
    const returnPipe = new THREE.Mesh(new THREE.TubeGeometry(returnCurve, 28, 0.085, 10, false), pvcReturnMat);
    this.pipeGroup.add(returnPipe);

    // Animated water-cycle beads traveling along PVC pipes
    const beadGeo = new THREE.SphereGeometry(0.115, 10, 10);
    const beadMatS = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    const beadMatR = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(beadGeo, beadMatS);
      this.pipeGroup.add(m);
      this.flowBeads.push({ mesh: m, curve: suctionCurve, offset: i / 6 });
    }
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(beadGeo, beadMatR);
      this.pipeGroup.add(m);
      this.flowBeads.push({ mesh: m, curve: returnCurve, offset: i / 4 });
    }
    this.pipeGroup.visible = false;
    this.scene.add(this.pipeGroup);

    // Waterproof Membrane Coating (Act IV fix)
    this.waterproofLayer = new THREE.Group();
    const wpMat = new THREE.MeshStandardMaterial({
      color: 0x0369a1,
      emissive: 0x0284c7,
      emissiveIntensity: 0.25,
      roughness: 0.3,
    });
    const wpFloor = new THREE.Mesh(new THREE.BoxGeometry(5.52, 0.04, 3.12), wpMat);
    wpFloor.position.set(0, -1.43, 0);
    const wpBack = new THREE.Mesh(new THREE.BoxGeometry(5.52, 1.44, 0.04), wpMat);
    wpBack.position.set(0, -0.71, -1.53);
    const wpFront = new THREE.Mesh(new THREE.BoxGeometry(5.52, 1.44, 0.04), wpMat);
    wpFront.position.set(0, -0.71, 1.53);
    const wpLeft = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.44, 3.12), wpMat);
    wpLeft.position.set(-2.73, -0.71, 0);
    const wpRight = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.44, 3.12), wpMat);
    wpRight.position.set(2.73, -0.71, 0);
    this.waterproofLayer.add(wpFloor, wpBack, wpFront, wpLeft, wpRight);
    this.waterproofLayer.visible = false;
    this.scene.add(this.waterproofLayer);

    // Glossy Ceramic Mosaic Tile Shell + Waterline Border + Coping Stones
    this.mosaicShell = new THREE.Group();
    const mFloor = new THREE.Mesh(new THREE.BoxGeometry(5.48, 0.06, 3.08), mosaicMat);
    mFloor.position.set(0, -1.41, 0);
    const mBack = new THREE.Mesh(new THREE.BoxGeometry(5.48, 1.42, 0.06), mosaicMat);
    mBack.position.set(0, -0.7, -1.51);
    const mFront = new THREE.Mesh(new THREE.BoxGeometry(5.48, 1.42, 0.06), mosaicMat);
    mFront.position.set(0, -0.7, 1.51);
    const mLeft = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.42, 3.08), mosaicMat);
    mLeft.position.set(-2.71, -0.7, 0);
    const mRight = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.42, 3.08), mosaicMat);
    mRight.position.set(2.71, -0.7, 0);
    const mStep1 = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.36, 1.56), mosaicMat);
    mStep1.position.set(-2.18, -1.24, -0.75);
    const mStep2 = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.72, 1.56), mosaicMat);
    mStep2.position.set(-2.42, -1.06, -0.75);
    const wlBack = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.2, 0.07), waterlineMat);
    wlBack.position.set(0, -0.1, -1.5);
    const wlFront = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.2, 0.07), waterlineMat);
    wlFront.position.set(0, -0.1, 1.5);
    const wlLeft = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 3.08), waterlineMat);
    wlLeft.position.set(-2.7, -0.1, 0);
    const wlRight = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 3.08), waterlineMat);
    wlRight.position.set(2.7, -0.1, 0);

    // Coping stone rim
    const copeBack = new THREE.Mesh(new THREE.BoxGeometry(6.48, 0.14, 0.56), copingMat);
    copeBack.position.set(0, 0.06, -1.78);
    const copeFront = new THREE.Mesh(new THREE.BoxGeometry(6.48, 0.14, 0.56), copingMat);
    copeFront.position.set(0, 0.06, 1.78);
    const copeLeft = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 3.08), copingMat);
    copeLeft.position.set(-2.98, 0.06, 0);
    const copeRight = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 3.08), copingMat);
    copeRight.position.set(2.98, 0.06, 0);

    // Underwater LED Light niches
    const bulbGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.08, 14);
    for (const lx of [-1.5, 0, 1.5]) {
      const bMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.0,
        roughness: 0.15,
      });
      const bulb = new THREE.Mesh(bulbGeo, bMat);
      bulb.rotation.x = Math.PI / 2;
      bulb.position.set(lx, -0.58, -1.46);
      this.mosaicShell.add(bulb);
      this.poolLightBulbs.push(bulb);

      const pt = new THREE.PointLight(0x22d3ee, 0, 7.5, 1.4);
      pt.position.set(lx, -0.42, -1.0);
      this.scene.add(pt);
      this.poolLights.push(pt);
    }

    this.mosaicShell.add(
      mFloor,
      mBack,
      mFront,
      mLeft,
      mRight,
      mStep1,
      mStep2,
      wlBack,
      wlFront,
      wlLeft,
      wlRight,
      copeBack,
      copeFront,
      copeLeft,
      copeRight
    );
    this.mosaicShell.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.receiveShadow = true;
      }
    });
    this.mosaicShell.visible = false;
    this.scene.add(this.mosaicShell);

    // Leak streams (Error #4!)
    const leakMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.78,
      roughness: 0.1,
    });
    for (const lx of [-1.8, -0.5, 0.7, 1.9]) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 1.4, 8), leakMat);
      s.position.set(lx, -1.25, 1.85);
      s.visible = false;
      this.scene.add(s);
      this.leakStreams.push(s);
    }

    // Error #5: Mirror-glossy slippery marble deck
    this.badMarbleDeck = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 0.12, 1.85),
      new THREE.MeshPhysicalMaterial({
        color: 0xf8fafc,
        roughness: 0.04,
        metalness: 0.12,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
      })
    );
    this.badMarbleDeck.position.set(0, 0.07, -2.96);
    this.badMarbleDeck.visible = false;
    this.scene.add(this.badMarbleDeck);

    // Anti-slip wood deck planks (snapping in sequentially!)
    const woodDeckMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.78, metalness: 0.02 });
    for (let i = 0; i < 8; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.12, 2.05), woodDeckMat);
      plank.position.set(-3.85 + i * 1.1, 0.07, -3.02);
      plank.castShadow = true;
      plank.receiveShadow = true;
      plank.visible = false;
      this.scene.add(plank);
      this.woodDeckPlanks.push(plank);
    }
    for (let i = 0; i < 4; i++) {
      const plankL = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.12, 1.02), woodDeckMat);
      plankL.position.set(-3.82, 0.07, -1.5 + i * 1.05);
      plankL.castShadow = true;
      plankL.receiveShadow = true;
      plankL.visible = false;
      this.scene.add(plankL);
      this.woodDeckPlanks.push(plankL);
    }

    // Stainless steel curved pool ladder (TubeGeometry)
    this.ladderGroup = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.14, metalness: 0.94 });
    for (const sx of [-0.32, 0.32]) {
      const railCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx, -1.18, -1.25),
        new THREE.Vector3(sx, 0.42, -1.25),
        new THREE.Vector3(sx, 0.76, -1.56),
        new THREE.Vector3(sx, 0.12, -1.96),
      ]);
      const rail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 20, 0.045, 10, false), steelMat);
      rail.castShadow = true;
      this.ladderGroup.add(rail);
    }
    for (const ry of [-0.95, -0.58, -0.22]) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.12), steelMat);
      rung.position.set(0, ry, -1.25);
      this.ladderGroup.add(rung);
    }
    this.ladderGroup.position.set(1.85, 0, 0);
    this.ladderGroup.visible = false;
    this.scene.add(this.ladderGroup);

    // Animated Translucent Pool Water Volume & Surface
    this.waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x06b6d4,
      map: this.waterTex,
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.78,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      depthWrite: false,
    });
    this.waterSurface = new THREE.Mesh(new THREE.PlaneGeometry(5.34, 2.94, 18, 12), this.waterMat);
    this.waterSurface.rotation.x = -Math.PI / 2;
    this.waterSurface.position.set(0, -1.35, 0);
    this.waterSurface.renderOrder = 3;
    this.waterSurface.visible = false;
    this.scene.add(this.waterSurface);

    this.waterVolumeMat = new THREE.MeshStandardMaterial({
      color: 0x0891b2,
      roughness: 0.15,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.waterVolume = new THREE.Mesh(new THREE.BoxGeometry(5.3, 1.28, 2.9), this.waterVolumeMat);
    this.waterVolume.position.set(0, -0.78, 0);
    this.waterVolume.renderOrder = 2;
    this.waterVolume.visible = false;
    this.scene.add(this.waterVolume);

    // Garden hose / filling spillway
    this.gardenHose = new THREE.Group();
    const hoseMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.55 });
    const hCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.2, 0.18, -1.4),
      new THREE.Vector3(-3.3, 0.28, -1.1),
      new THREE.Vector3(-2.65, 0.22, -0.8),
    ]);
    this.gardenHose.add(new THREE.Mesh(new THREE.TubeGeometry(hCurve, 18, 0.06, 8, false), hoseMat));
    this.hoseStream = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.09, 1.35, 10),
      new THREE.MeshStandardMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.85, roughness: 0.1 })
    );
    this.hoseStream.position.set(-2.3, -0.35, -0.8);
    this.hoseStream.rotation.z = 0.48;
    this.gardenHose.add(this.hoseStream);
    this.gardenHose.visible = false;
    this.scene.add(this.gardenHose);

    // Diving board (Finale)
    this.divingBoard = new THREE.Group();
    const boardPed = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.65, 0.45), steelMat);
    boardPed.position.set(-3.35, 0.32, 0.5);
    const boardPlank = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.1, 0.52), copingMat);
    boardPlank.position.set(-2.75, 0.68, 0.5);
    boardPlank.castShadow = true;
    const gripStrip = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.02, 0.44),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.9 })
    );
    gripStrip.position.set(-2.75, 0.74, 0.5);
    this.divingBoard.add(boardPed, boardPlank, gripStrip);
    this.divingBoard.visible = false;
    this.scene.add(this.divingBoard);

    // Lounge chair & striped umbrella
    this.loungeSet = buildLoungeSet(umbrellaTex);
    this.loungeSet.position.set(1.3, 0.12, -3.1);
    this.loungeSet.rotation.y = -0.32;
    this.loungeSet.visible = false;
    this.scene.add(this.loungeSet);

    // Composite Hero Subjects
    this.excavator = buildExcavator(hazardTex);
    this.excavator.root.position.set(-4.8, 0, 0.6);
    this.excavator.root.rotation.y = Math.PI / 2;
    this.scene.add(this.excavator.root);

    this.worker = buildWorkerCharacter();
    this.worker.root.position.set(-2.8, 0.12, -2.9);
    this.worker.root.visible = false;
    this.scene.add(this.worker.root);

    this.pumpStation = buildPumpStation(gaugeTex);
    this.pumpStation.root.position.set(4.15, 0, 0.0);
    this.pumpStation.root.visible = false;
    this.scene.add(this.pumpStation.root);

    // Reusable Particle Pool (dirt clods, water splash droplets, green algae bubbles)
    const dirtGeo = new THREE.DodecahedronGeometry(0.14, 0);
    const dirtMat = new THREE.MeshStandardMaterial({ color: 0x6e4929, roughness: 0.95 });
    const splashGeo = new THREE.SphereGeometry(0.12, 8, 8);
    const splashMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    const algaeGeo = new THREE.SphereGeometry(0.11, 8, 8);
    const algaeMat = new THREE.MeshBasicMaterial({ color: 0x65a30d });

    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(dirtGeo, dirtMat);
      m.visible = false;
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(i * 1.9) * (1.2 + (i % 5) * 0.4),
        vy: 2.6 + (i % 4) * 0.8,
        vz: Math.sin(i * 2.3) * (1.2 + (i % 5) * 0.4),
        phase: (i * 0.17) % 1,
        kind: 'dirt',
      });
    }
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(splashGeo, splashMat);
      m.visible = false;
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(i * 2.4) * (1.6 + (i % 5) * 0.55),
        vy: 3.4 + (i % 6) * 0.72,
        vz: Math.sin(i * 2.1) * (1.6 + (i % 5) * 0.55),
        phase: (i * 0.09) % 1,
        kind: 'splash',
      });
    }
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(algaeGeo, algaeMat);
      m.visible = false;
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: ((i % 7) - 3) * 0.72,
        vy: 0.6 + (i % 3) * 0.3,
        vz: ((i % 5) - 2) * 0.52,
        phase: (i * 0.14) % 1,
        kind: 'algae',
      });
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.applyTimelineState(0);
    this.renderFrame();
    this.emitTelemetry(true);
  }

  public async play(restartIfEnded = false): Promise<void> {
    if (this.disposed) return;
    if (restartIfEnded && this.currentTime >= POOL_SHORTS_DURATION - 0.1) {
      this.currentTime = 0;
      this.audio.resetTimeline();
    }
    this.audio.ensureContext();
    this.audio.resume();
    this.audio.setMuted(this.isMuted);
    this.isPlaying = true;
    this.lastTickPerf = performance.now();
    this.scheduleNextTick();
    this.emitTelemetry(true);
  }

  public pause() {
    this.isPlaying = false;
    this.audio.stopNarration();
    this.emitTelemetry(true);
  }

  public togglePlayPause() {
    if (this.isPlaying) {
      this.pause();
    } else {
      void this.play(true);
    }
  }

  public restart() {
    this.currentTime = 0;
    this.audio.resetTimeline();
    this.applyTimelineState(0);
    this.renderFrame();
    void this.play(false);
  }

  public seek(sec: number) {
    this.currentTime = Math.max(0, Math.min(POOL_SHORTS_DURATION, sec));
    this.audio.resetTimeline();
    this.applyTimelineState(this.currentTime);
    this.renderFrame();
    this.emitTelemetry(true);
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    this.audio.setMuted(muted);
    this.emitTelemetry(true);
  }

  public setShowSubtitles(show: boolean) {
    this.showSubtitles = show;
    this.renderFrame();
    this.emitTelemetry(true);
  }

  public downloadHighResSnapshot() {
    this.renderFrame();
    try {
      const url = this.compositeCanvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `piscina-3d-shorts-${Math.round(this.currentTime)}s.png`;
      a.click();
    } catch {
      // ignore download errors in restricted sandboxes
    }
  }

  public requestHighResDownload() {
    if (this.recordingState === 'recording') return;
    if (typeof MediaRecorder === 'undefined' || !this.compositeCanvas.captureStream) {
      this.recordingState = 'unsupported';
      this.emitTelemetry(true);
      return;
    }
    this.pendingDownload = true;
    this.recordedChunks = [];
    if (this.videoBlobUrl) {
      URL.revokeObjectURL(this.videoBlobUrl);
      this.videoBlobUrl = null;
    }

    this.audio.ensureContext();
    this.audio.resume();
    this.audio.resetTimeline();

    const canvasStream = this.compositeCanvas.captureStream(this.isSoftwareGl ? 15 : 30);
    const audioStream = this.audio.getStream();
    const combinedTracks = [
      ...canvasStream.getVideoTracks(),
      ...(audioStream ? audioStream.getAudioTracks() : []),
    ];
    const combined = new MediaStream(combinedTracks);

    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4',
    ];
    const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
    this.videoMimeType = chosenMime.split(';')[0];

    try {
      this.recorder = new MediaRecorder(combined, {
        mimeType: chosenMime,
        videoBitsPerSecond: this.isSoftwareGl ? 2_200_000 : 4_800_000,
      });
    } catch {
      this.recordingState = 'unsupported';
      this.pendingDownload = false;
      this.emitTelemetry(true);
      return;
    }

    this.recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) this.recordedChunks.push(ev.data);
    };
    this.recorder.onstop = () => {
      const blob = new Blob(this.recordedChunks, { type: this.videoMimeType });
      this.videoBlobUrl = URL.createObjectURL(blob);
      this.recordingState = 'ready';
      this.recordingProgress = 100;
      if (this.pendingDownload) {
        this.pendingDownload = false;
        this.triggerFileDownload();
      }
      this.emitTelemetry(true);
    };

    this.currentTime = 0;
    this.recordingState = 'recording';
    this.recordingProgress = 0;
    this.recorder.start(250);
    void this.play(false);
  }

  public triggerFileDownload(): boolean {
    if (!this.videoBlobUrl) return false;
    const ext = this.videoMimeType.includes('mp4') ? 'mp4' : 'webm';
    const a = document.createElement('a');
    a.href = this.videoBlobUrl;
    a.download = `como-construir-piscina-3d-shorts.${ext}`;
    a.click();
    return true;
  }

  private getCurrentAct(t: number): ActSpec {
    return POOL_SHORTS_ACTS.find((a) => t >= a.start && t < a.end) || POOL_SHORTS_ACTS[POOL_SHORTS_ACTS.length - 1];
  }

  private emitTelemetry(force = false) {
    const now = performance.now();
    if (!force && now - this.lastTelemetryAt < 90) return;
    this.lastTelemetryAt = now;
    const act = this.getCurrentAct(this.currentTime);
    this.onTelemetry({
      currentTime: this.currentTime,
      duration: POOL_SHORTS_DURATION,
      isPlaying: this.isPlaying,
      isMuted: this.isMuted,
      showSubtitles: this.showSubtitles,
      actIndex: act.id,
      actTitle: act.title,
      phaseLabel: act.stepTag,
      recordingState: this.recordingState,
      recordingProgress: this.recordingProgress,
      resolutionLabel: this.resolutionLabel,
      videoBlobUrl: this.videoBlobUrl,
      videoMimeType: this.videoMimeType,
      pendingDownload: this.pendingDownload,
    });
  }

  private scheduleNextTick() {
    if (this.disposed) return;
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
      this.frameId = 0;
    }
    const step = () => {
      if (this.disposed || !this.isPlaying) return;
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0, (now - this.lastTickPerf) / 1000));
      this.lastTickPerf = now;
      this.currentTime += dt;

      if (this.recordingState === 'recording') {
        this.recordingProgress = Math.min(99, Math.round((this.currentTime / POOL_SHORTS_DURATION) * 100));
      }

      if (this.currentTime >= POOL_SHORTS_DURATION) {
        this.currentTime = POOL_SHORTS_DURATION;
        this.applyTimelineState(this.currentTime);
        this.renderFrame();
        this.isPlaying = false;
        this.audio.stopNarration();
        if (this.recorder && this.recorder.state === 'recording') {
          this.recorder.stop();
        }
        this.emitTelemetry(true);
        return;
      }

      this.audio.update(this.currentTime, this.isPlaying);
      this.applyTimelineState(this.currentTime);
      this.renderFrame();
      this.emitTelemetry(false);

      if (this.isSoftwareGl) {
        this.afterDraw(step);
      } else {
        this.frameId = requestAnimationFrame(step);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(step, 16);
    } else {
      this.frameId = requestAnimationFrame(step);
    }
  }

  private afterDraw(cb: () => void) {
    try {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        this.frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (this.disposed || !this.isPlaying) {
          gl.deleteSync(sync);
          return;
        }
        const st = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } catch {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private applyTimelineState(t: number) {
    // 1) Reset baseline visibility
    this.errorWireframeX.visible = false;
    this.badShallowPit.visible = false;
    this.chalkOutline.visible = false;
    this.crackedSlabGroup.visible = false;
    this.errorGhostPipes.visible = false;
    this.badMarbleDeck.visible = false;
    this.gardenHose.visible = false;
    this.leakStreams.forEach((s) => (s.visible = false));
    this.particles.forEach((p) => (p.mesh.visible = false));

    // Sky / lighting mood shifts smoothly to Golden Hour / Dusk in Act VII!
    const duskT = easeInOutCubic(invLerp(52.0, 56.5, t));
    _colorA.setHex(0x87ceeb);
    _colorB.setHex(0x2d3561);
    _colorC.copy(_colorA).lerp(_colorB, duskT);
    this.scene.background = _colorC;
    (this.scene.fog as THREE.Fog).color.copy(_colorC);

    this.keyLight.intensity = THREE.MathUtils.lerp(2.35, 1.35, duskT);
    _colorA.setHex(0xfff1d6);
    _colorB.setHex(0xff8e53);
    this.keyLight.color.copy(_colorA).lerp(_colorB, duskT);
    this.keyLight.position.set(11 - duskT * 6, 16 - duskT * 7, 9 - duskT * 4);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.95, 0.55, duskT);

    // Subtle animated beacon blink on excavator
    (this.excavator.beacon.material as THREE.MeshStandardMaterial).emissiveIntensity =
      0.5 + 0.8 * (Math.sin(t * 9) * 0.5 + 0.5);

    // Pool LED lights glow brilliantly in Act VII (color cycling!)
    const ledOn = t >= 52.0 ? easeOutCubic(invLerp(52.0, 53.5, t)) : 0;
    const ledHue = (t * 0.18) % 1;
    this.poolLights.forEach((pt, idx) => {
      _colorA.setHSL((ledHue + idx * 0.22) % 1, 0.9, 0.55);
      pt.color.copy(_colorA);
      pt.intensity = ledOn * 5.2;
      const bulbMat = this.poolLightBulbs[idx].material as THREE.MeshStandardMaterial;
      bulbMat.emissive.copy(_colorA);
      bulbMat.emissiveIntensity = ledOn * 2.2;
    });

    // Front cutaway soil panel opens ONLY for the underground X-ray plumbing & leak test (Act III & Error #4),
    // then closes solidly before mosaic tiling, Act V (ERRO #5), Act VI (filter), and Act VII (finale).
    let cutOpen = 0;
    if (t >= 16.5 && t < 30.8) {
      cutOpen =
        t < 18.8
          ? easeInOutCubic(invLerp(16.5, 18.8, t))
          : t > 29.2
          ? 1 - easeInOutCubic(invLerp(29.2, 30.8, t))
          : 1;
    }
    this.cutawayFrontPanel.position.set(0, -cutOpen * 2.35, cutOpen * 1.45);
    this.cutawayFrontPanel.visible = cutOpen < 0.99;
    this.frontGroundApron.position.set(0, -0.02 - cutOpen * 2.16, 3.27 + cutOpen * 0.5);
    this.frontGroundApron.visible = cutOpen < 0.99;
    this.concreteFrontWall.visible = cutOpen < 0.55;
    this.concreteFrontWall.position.y = -0.78 - cutOpen * 0.95;

    // --- Structural Stage Progression ---
    const isHoleDug = t >= 5.5;
    this.grassLawnPatch.visible = !isHoleDug;
    this.excavatedBasin.visible = t >= 2.2;

    // Excavator enters in Act I, backs off in Act II
    if (t < 10.5) {
      this.excavator.root.visible = true;
      const enterT = easeOutCubic(invLerp(0, 2.2, t));
      const exitT = easeInOutCubic(invLerp(8.5, 10.5, t));
      this.excavator.root.position.set(-6.8 + enterT * 2.6 - exitT * 6.5, 0, 0.6);
      this.excavator.turret.rotation.y = Math.sin(t * 2.2) * 0.3;
      const digCycle = Math.sin(t * 4.5);
      this.excavator.boomPivot.rotation.x = -0.15 + digCycle * 0.25;
      this.excavator.stickPivot.rotation.x = 0.2 - digCycle * 0.4;
      this.excavator.bucketPivot.rotation.x = -0.3 + digCycle * 0.5;
    } else {
      this.excavator.root.visible = false;
    }

    // Error #1 (2.3s - 5.5s): crooked tiny shallow hole + red X
    if (t >= 2.3 && t < 5.5) {
      this.badShallowPit.visible = true;
      this.errorWireframeX.visible = true;
      const pulse = 1 + Math.sin(t * 14) * 0.12;
      this.errorWireframeX.scale.setScalar(pulse);
      this.errorWireframeX.position.set(-0.3, 1.45, 0.3);
      this.spawnParticles('dirt', -0.6, 0.25, 0.2, t);
    }

    // Fix #1 (5.5s - 8.5s): laser chalk + full excavation with flying dirt
    if (t >= 5.5 && t < 8.5) {
      this.chalkOutline.visible = t < 9.5;
      const k = easeOutCubic(invLerp(5.5, 8.1, t));
      this.excavatedBasin.scale.set(1, Math.max(0.15, k), 1);
      this.spawnParticles('dirt', 0, -0.3, 0, t);
    } else {
      this.excavatedBasin.scale.set(1, 1, 1);
    }

    // Act II: Gravel + Error #2 (cracked unreinforced slab) -> Fix #2 (rebar cage)
    this.gravelLayer.visible = t >= 8.5;
    if (t >= 8.5 && t < 12.2) {
      this.crackedSlabGroup.visible = true;
      const crackT = easeOutCubic(invLerp(8.8, 10.6, t));
      this.crackLeft.rotation.z = -crackT * 0.18;
      this.crackLeft.position.set(-1.44 - crackT * 0.18, -1.62 - crackT * 0.08, 0);
      this.crackRight.rotation.z = crackT * 0.22;
      this.crackRight.position.set(1.44 + crackT * 0.2, -1.62 - crackT * 0.1, 0);
      this.errorWireframeX.visible = t > 9.0;
      this.errorWireframeX.position.set(0, 0.8, 0.2);
      this.errorWireframeX.scale.setScalar(0.85 + Math.sin(t * 16) * 0.1);
      if (t < 10.8) this.spawnParticles('dirt', 0, -1.3, 0, t);
    }

    this.rebarGroup.visible = t >= 12.2 && t < 26.8;
    if (this.rebarGroup.visible) {
      this.rebarBars.forEach((bar, idx) => {
        const delay = (idx / this.rebarBars.length) * 2.2;
        const p = easeOutBack(invLerp(12.2 + delay, 12.8 + delay, t));
        bar.visible = p > 0.02;
        bar.scale.setScalar(Math.max(0.01, p));
      });
    }

    // Act III: Plumbing + Pump station cutaway
    this.concreteShell.visible = t >= 16.5;
    if (t >= 16.5 && t < 20.1) {
      // Concrete pops up prematurely without plumbing!
      const rise = easeOutCubic(invLerp(16.5, 17.6, t));
      this.concreteShell.scale.set(1, rise, 1);
      this.errorGhostPipes.visible = true;
      this.errorGhostPipes.position.y = Math.sin(t * 12) * 0.08;
      this.errorWireframeX.visible = true;
      this.errorWireframeX.position.set(0.3, 0.65, 2.0);
      this.errorWireframeX.scale.setScalar(0.75 + Math.sin(t * 15) * 0.08);
    } else {
      this.concreteShell.scale.set(1, 1, 1);
    }

    const showPipes = t >= 20.1;
    this.pipeGroup.visible = showPipes;
    this.pumpStation.root.visible = showPipes;
    const pumpRunning = t >= 47.0 || (t >= 21.2 && t < 25.0);
    const ledMat = this.pumpStation.statusLed.material as THREE.MeshStandardMaterial;
    ledMat.color.setHex(pumpRunning ? 0x22c55e : 0xef4444);
    ledMat.emissive.setHex(pumpRunning ? 0x22c55e : 0xef4444);
    if (pumpRunning) {
      this.pumpStation.fanBlade.rotation.x += 0.25;
    }
    this.pumpStation.gaugeNeedle.rotation.z = pumpRunning ? -0.35 + Math.sin(t * 14) * 0.08 : 1.1;

    // Animated water-cycle beads along PVC pipes
    this.flowBeads.forEach((b) => {
      b.mesh.visible = showPipes && pumpRunning;
      if (b.mesh.visible) {
        const u = (b.offset + t * 0.48) % 1;
        b.curve.getPointAt(u, _vecA);
        b.mesh.position.copy(_vecA);
      }
    });

    // Act IV: Concrete Leak Error #4 -> Waterproof Membrane -> Ceramic Mosaic Tiles
    if (t >= 25.0 && t < 29.2) {
      // Water leaks straight out of unsealed concrete wall!
      this.leakStreams.forEach((s, i) => {
        s.visible = true;
        s.scale.y = 0.7 + Math.sin(t * 12 + i) * 0.25;
      });
      this.errorWireframeX.visible = true;
      this.errorWireframeX.position.set(0, 0.35, 1.9);
      this.errorWireframeX.scale.setScalar(0.8 + Math.sin(t * 15) * 0.08);
    }

    this.waterproofLayer.visible = t >= 29.2 && t < 31.8;
    if (this.waterproofLayer.visible) {
      const wpT = easeOutCubic(invLerp(29.2, 30.8, t));
      this.waterproofLayer.scale.set(wpT, 1, wpT);
    }

    this.mosaicShell.visible = t >= 30.4;
    if (this.mosaicShell.visible) {
      const mT = easeOutCubic(invLerp(30.4, 32.8, t));
      this.mosaicShell.scale.set(1, Math.max(0.05, mT), 1);
    }

    // Act V: Error #5 Slippery Marble -> Anti-slip Wood Deck + Ladder + Worker Choreography
    if (t >= 34.0 && t < 38.2) {
      this.badMarbleDeck.visible = true;
      this.errorWireframeX.visible = t >= 34.8;
      this.errorWireframeX.position.set(0, 2.35, -2.6);
      this.errorWireframeX.scale.setScalar(0.62 + Math.sin(t * 14) * 0.06);
    }

    this.woodDeckPlanks.forEach((plank, idx) => {
      if (t >= 38.2) {
        const delay = idx * 0.14;
        const p = easeOutBack(invLerp(38.2 + delay, 38.8 + delay, t));
        plank.visible = p > 0.01;
        plank.position.y = 0.07 + (1 - Math.min(1, p)) * 1.4;
      } else {
        plank.visible = false;
      }
    });

    this.ladderGroup.visible = t >= 39.2;
    if (this.ladderGroup.visible) {
      const lp = easeOutBack(invLerp(39.2, 40.3, t));
      this.ladderGroup.position.y = (1 - Math.min(1, lp)) * 2.2;
    }

    // Act VI: Water filling, Error #6 green algae swamp, then Pump ON crystal clear!
    this.waterTex.offset.set(t * 0.09, t * 0.06);
    const hasWater = t >= 25.2 && t < 29.0 ? true : t >= 42.5;
    this.waterSurface.visible = hasWater;
    this.waterVolume.visible = hasWater;

    if (t >= 25.2 && t < 29.0) {
      // Draining leaky water during Error #4
      const drainT = invLerp(25.2, 28.8, t);
      const wy = THREE.MathUtils.lerp(-0.45, -1.32, drainT);
      this.waterSurface.position.y = wy;
      this.waterVolume.scale.y = Math.max(0.08, (wy + 1.4) / 1.28);
      this.waterVolume.position.y = -1.4 + (wy + 1.4) * 0.5;
      this.waterMat.color.setHex(0x0ea5e9);
      this.waterVolumeMat.color.setHex(0x0284c7);
    } else if (t >= 42.5) {
      const fillT = easeOutCubic(invLerp(42.5, 44.6, t));
      const wy = THREE.MathUtils.lerp(-1.35, -0.14, fillT);
      this.waterSurface.position.y = wy;
      this.waterVolume.scale.y = Math.max(0.08, (wy + 1.4) / 1.28);
      this.waterVolume.position.y = -1.4 + (wy + 1.4) * 0.5;

      // Hose pours during initial filling
      this.gardenHose.visible = t < 45.2;
      if (this.gardenHose.visible) {
        this.hoseStream.scale.set(1, 0.9 + Math.sin(t * 18) * 0.1, 1);
      }

      // Algae transition during Error #6 (42.8 -> 47.0), swept crystal clear after Pump ON (47.0 -> 49.0)
      const swampIn = easeInOutCubic(invLerp(43.2, 44.6, t));
      const cleanOut = easeInOutCubic(invLerp(47.0, 49.2, t));
      const murk = swampIn * (1 - cleanOut);

      _colorA.setHex(0x06b6d4);
      _colorB.setHex(0x4d7c0f);
      this.waterMat.color.copy(_colorA).lerp(_colorB, murk);
      _colorA.setHex(0x0891b2);
      _colorB.setHex(0x3f6212);
      this.waterVolumeMat.color.copy(_colorA).lerp(_colorB, murk);
      this.waterMat.opacity = THREE.MathUtils.lerp(0.76, 0.92, murk);

      if (t >= 43.2 && t < 47.2) {
        this.errorWireframeX.visible = true;
        this.errorWireframeX.position.set(0, 1.05, 0);
        this.errorWireframeX.scale.setScalar(0.72 + Math.sin(t * 12) * 0.08);
        this.spawnParticles('algae', 0, -0.1, 0, t);
      }
    }

    // Gentle wave shimmer on water vertices (subtle, fast)
    if (this.waterSurface.visible) {
      const pos = this.waterSurface.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        pos.setZ(i, Math.sin(vx * 1.4 + t * 3.1) * 0.032 + Math.cos(vy * 1.8 + t * 2.4) * 0.025);
      }
      pos.needsUpdate = true;
    }

    // Act VII: Lounge, Diving Board & Finale Celebration!
    this.divingBoard.visible = t >= 52.0;
    this.loungeSet.visible = t >= 52.4;
    if (this.divingBoard.visible) {
      const dp = easeOutBack(invLerp(52.0, 52.8, t));
      this.divingBoard.scale.setScalar(Math.max(0.01, dp));
    }
    if (this.loungeSet.visible) {
      const lp = easeOutBack(invLerp(52.4, 53.3, t));
      this.loungeSet.scale.setScalar(Math.max(0.01, lp));
    }

    // --- Builder Character Choreography ---
    this.animateWorker(t);

    // --- Dynamic Shorts Camera Choreography ---
    this.animateCamera(t);
  }

  private spawnParticles(kind: 'dirt' | 'splash' | 'algae', ox: number, oy: number, oz: number, t: number) {
    for (const p of this.particles) {
      if (p.kind !== kind) continue;
      p.mesh.visible = true;
      const cycle = (t * (kind === 'algae' ? 0.9 : 1.4) + p.phase) % 1;
      if (kind === 'algae') {
        p.mesh.position.set(
          ox + p.vx * 1.8,
          oy + cycle * 0.65,
          oz + p.vz * 1.2
        );
        p.mesh.scale.setScalar(0.5 + Math.sin(cycle * Math.PI) * 0.8);
      } else {
        const g = 9.2;
        p.mesh.position.set(
          ox + p.vx * cycle,
          oy + p.vy * cycle - 0.5 * g * cycle * cycle * 0.65,
          oz + p.vz * cycle
        );
        p.mesh.scale.setScalar(Math.max(0.1, 1 - cycle * 0.65));
      }
    }
  }

  private animateWorker(t: number) {
    const w = this.worker;
    w.root.visible = t >= 34.0 && (t < 42.5 || t >= 52.5);
    w.glasses.visible = t >= 58.2;
    w.floatRing.visible = t >= 58.3;
    w.bodyGroup.rotation.set(0, 0, 0);
    w.leftArm.rotation.set(0, 0, 0);
    w.rightArm.rotation.set(0, 0, 0);
    w.leftLeg.rotation.set(0, 0, 0);
    w.rightLeg.rotation.set(0, 0, 0);

    if (t >= 34.0 && t < 38.2) {
      // Walks on glossy marble -> SLIPS & FLIPS in the air!
      if (t < 35.2) {
        const wt = invLerp(34.0, 35.2, t);
        w.root.position.set(-3.2 + wt * 2.5, 0.14, -2.95);
        w.root.rotation.y = Math.PI / 2;
        w.leftLeg.rotation.x = Math.sin(t * 12) * 0.6;
        w.rightLeg.rotation.x = -Math.sin(t * 12) * 0.6;
        w.leftArm.rotation.x = -Math.sin(t * 12) * 0.5;
        w.rightArm.rotation.x = Math.sin(t * 12) * 0.5;
      } else {
        const ft = invLerp(35.2, 37.8, t);
        const arc = Math.sin(Math.min(1, ft) * Math.PI);
        w.root.position.set(-0.7 + ft * 1.4, 0.14 + arc * 3.1, -2.95);
        w.bodyGroup.rotation.x = ft * Math.PI * 3.5;
        w.leftArm.rotation.z = -1.9;
        w.rightArm.rotation.z = 1.9;
      }
    } else if (t >= 38.2 && t < 42.5) {
      // Safely standing on anti-slip wood deck cheering!
      w.root.position.set(0.0, 0.14 + Math.abs(Math.sin(t * 8)) * 0.22, -2.95);
      w.root.rotation.y = 0;
      w.leftArm.rotation.z = -2.4 + Math.sin(t * 10) * 0.25;
      w.rightArm.rotation.z = 2.4 - Math.sin(t * 10) * 0.25;
    } else if (t >= 52.5 && t < 56.6) {
      // Walks up to the diving board!
      const walk = easeOutCubic(invLerp(52.5, 55.6, t));
      w.root.position.set(-4.3 + walk * 1.85, 0.14 + (walk > 0.3 ? 0.6 : 0), 0.5);
      w.root.rotation.y = Math.PI / 2;
      w.leftLeg.rotation.x = Math.sin(t * 10) * 0.5;
      w.rightLeg.rotation.x = -Math.sin(t * 10) * 0.5;
    } else if (t >= 56.6 && t < 58.1) {
      // Diving board bounce + cannonball flip into crystal pool!
      const dt = invLerp(56.6, 58.1, t);
      const yArc = Math.sin(dt * Math.PI) * 3.4;
      w.root.position.set(-2.45 + dt * 2.55, 0.74 + yArc - dt * 0.9, 0.5 * (1 - dt));
      w.root.rotation.y = Math.PI / 2;
      w.bodyGroup.rotation.z = -dt * Math.PI * 2.2;
      w.leftArm.rotation.x = -1.2;
      w.rightArm.rotation.x = -1.2;
    } else if (t >= 58.1) {
      // Splash burst + pops up wearing sunglasses chilling in float ring!
      if (t < 59.8) {
        this.spawnParticles('splash', 0.1, -0.05, 0.0, t - 58.1);
      }
      w.root.position.set(0.1, -0.58 + Math.sin(t * 3.2) * 0.07, 0.0);
      w.root.rotation.y = Math.sin(t * 1.4) * 0.3;
      w.leftArm.rotation.z = -2.2 + Math.sin(t * 6) * 0.2;
      w.rightArm.rotation.z = 2.2 - Math.sin(t * 6) * 0.2;
    }
  }

  private animateCamera(t: number) {
    // Frame nicely for 9:16 vertical Shorts storytelling!
    if (t < 8.5) {
      const k = easeInOutCubic(invLerp(0, 8.5, t));
      _vecB.set(THREE.MathUtils.lerp(7.5, -5.8, k), THREE.MathUtils.lerp(8.8, 7.6, k), THREE.MathUtils.lerp(13.2, 12.2, k));
      _vecC.set(0, 0.1, 0);
    } else if (t < 16.5) {
      const k = easeInOutCubic(invLerp(8.5, 16.5, t));
      _vecB.set(THREE.MathUtils.lerp(-5.8, 5.2, k), 8.2, 11.4);
      _vecC.set(0, -0.7, 0);
    } else if (t < 25.0) {
      // Underground cutaway close-up showing PVC plumbing + pump station!
      const k = easeInOutCubic(invLerp(16.5, 25.0, t));
      _vecB.set(THREE.MathUtils.lerp(3.2, 6.2, k), 2.8, 12.6);
      _vecC.set(1.3, -0.55, 0);
    } else if (t < 34.0) {
      const k = easeInOutCubic(invLerp(25.0, 34.0, t));
      _vecB.set(THREE.MathUtils.lerp(5.2, -4.4, k), 4.6, 12.4);
      _vecC.set(0, -0.4, 0.3);
    } else if (t < 42.5) {
      // Deck angle focusing on builder slip-flip + ladder!
      const k = easeInOutCubic(invLerp(34.0, 42.5, t));
      _vecB.set(THREE.MathUtils.lerp(4.2, -3.5, k), 5.6, 10.6);
      _vecC.set(0, 0.4, -1.6);
    } else if (t < 52.0) {
      // Elevated 3/4 view showing both the water surface & the right-side pump/filter station running!
      const k = easeInOutCubic(invLerp(42.5, 52.0, t));
      _vecB.set(THREE.MathUtils.lerp(4.6, 5.8, k), THREE.MathUtils.lerp(6.4, 5.0, k), 12.6);
      _vecC.set(0.85, -0.25, -0.1);
    } else {
      // Golden hour hero orbit reveal + cannonball splash!
      const k = easeInOutCubic(invLerp(52.0, POOL_SHORTS_DURATION, t));
      const ang = THREE.MathUtils.lerp(0.65, -0.45, k);
      _vecB.set(Math.sin(ang) * 12.6, THREE.MathUtils.lerp(6.8, 5.2, k), Math.cos(ang) * 12.2);
      _vecC.set(0, 0.25, -0.5);
    }

    this.camera.position.lerp(_vecB, this.isSoftwareGl ? 0.5 : 0.14);
    this.camera.lookAt(_vecC);
  }

  private renderFrame() {
    this.renderer.render(this.scene, this.camera);

    const ctx = this.compositeCtx;
    const W = this.outWidth;
    const H = this.outHeight;

    ctx.drawImage(this.renderer.domElement, 0, 0, W, H);

    // Subtle top/bottom vertical vignette for ultra-readable Shorts captions
    const topGrad = ctx.createLinearGradient(0, 0, 0, H * 0.22);
    topGrad.addColorStop(0, 'rgba(9,9,11,0.58)');
    topGrad.addColorStop(1, 'rgba(9,9,11,0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, H * 0.22);

    const botGrad = ctx.createLinearGradient(0, H * 0.72, 0, H);
    botGrad.addColorStop(0, 'rgba(9,9,11,0)');
    botGrad.addColorStop(1, 'rgba(9,9,11,0.72)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, H * 0.72, W, H * 0.28);

    // Top viral Shorts progress bar
    const prog = clamp01(this.currentTime / POOL_SHORTS_DURATION);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(20, 18, W - 40, 7);
    const barGrad = ctx.createLinearGradient(20, 0, W - 20, 0);
    barGrad.addColorStop(0, '#38bdf8');
    barGrad.addColorStop(1, '#facc15');
    ctx.fillStyle = barGrad;
    ctx.fillRect(20, 18, (W - 40) * prog, 7);

    const act = this.getCurrentAct(this.currentTime);
    // Step header badge
    ctx.save();
    makeRoundedRectPath(ctx, 22, 38, Math.min(240, W * 0.38), 38, 12);
    ctx.fillStyle = 'rgba(15,23,42,0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56,189,248,0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.font = `900 ${Math.round(W * 0.03)}px system-ui, -apple-system, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(`CÓDIGO #1 · ${act.stepTag}`, 36, 57);
    ctx.restore();

    if (!this.showSubtitles) return;

    const cue = CAPTION_CUES.find((c) => this.currentTime >= c.start && this.currentTime < c.end) || CAPTION_CUES[CAPTION_CUES.length - 1];
    const cueLocalT = invLerp(cue.start, cue.start + 0.24, this.currentTime);
    const popScale = easeOutBack(cueLocalT);

    // Animated Error / Fix Stamp near upper-center
    if (cue.badge) {
      ctx.save();
      const bx = W / 2;
      const by = H * 0.165;
      ctx.translate(bx, by);
      ctx.scale(popScale, popScale);
      const isErr = cue.badge.kind === 'error';
      const isFix = cue.badge.kind === 'fix';
      const isWin = cue.badge.kind === 'win';
      const bg = isErr ? '#dc2626' : isFix ? '#16a34a' : isWin ? '#eab308' : '#0284c7';
      const fg = isWin ? '#09090b' : '#ffffff';
      const bw = W * 0.78;
      const bh = cue.badge.detail ? Math.round(W * 0.17) : Math.round(W * 0.11);
      makeRoundedRectPath(ctx, -bw / 2, -bh / 2, bw, bh, 18);
      ctx.fillStyle = bg;
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 18;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(W * 0.056)}px system-ui, -apple-system, sans-serif`;
      ctx.fillText(cue.badge.label, 0, cue.badge.detail ? -bh * 0.18 : 0);
      if (cue.badge.detail) {
        ctx.font = `800 ${Math.round(W * 0.032)}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = isWin ? '#1e293b' : 'rgba(255,255,255,0.92)';
        ctx.fillText(cue.badge.detail, 0, bh * 0.22);
      }
      ctx.restore();
    }

    // Mini Hydraulic Water-Cycle Diagram in Acts III & VI
    if (cue.showDiagram) {
      ctx.save();
      const dw = W * 0.84;
      const dh = Math.round(W * 0.13);
      const dx = (W - dw) / 2;
      const dy = H * 0.72;
      makeRoundedRectPath(ctx, dx, dy, dw, dh, 14);
      ctx.fillStyle = 'rgba(15,23,42,0.86)';
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      const steps = ['RALO', 'BOMBA', 'FILTRO', 'RETORNO'];
      const pulseIdx = Math.floor(this.currentTime * 3) % steps.length;
      const slotW = dw / steps.length;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      steps.forEach((lbl, i) => {
        const cx = dx + slotW * i + slotW * 0.5;
        const active = i === pulseIdx;
        ctx.fillStyle = active ? '#22d3ee' : '#cbd5e1';
        ctx.font = `900 ${Math.round(W * 0.031)}px system-ui, -apple-system, sans-serif`;
        ctx.fillText(lbl, cx, dy + dh * 0.5);
        if (i < steps.length - 1) {
          ctx.fillStyle = active ? '#facc15' : '#64748b';
          ctx.fillText('→', dx + slotW * (i + 1), dy + dh * 0.5);
        }
      });
      ctx.restore();
    }

    // Punchy Viral Shorts Bottom Subtitle (Bold White with thick Black Outline + Highlight)
    ctx.save();
    ctx.font = `900 ${Math.round(W * 0.064)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = wrapTextLines(ctx, cue.text, W * 0.86);
    const lineH = W * 0.078;
    const baseY = H * 0.86 - ((lines.length - 1) * lineH) / 2;
    lines.forEach((ln, idx) => {
      const ly = baseY + idx * lineH;
      ctx.lineWidth = Math.max(6, Math.round(W * 0.015));
      ctx.strokeStyle = '#09090b';
      ctx.lineJoin = 'round';
      ctx.strokeText(ln, W / 2, ly);
      ctx.fillStyle = cue.badge?.kind === 'error' ? '#fde047' : '#ffffff';
      ctx.fillText(ln, W / 2, ly);
    });
    ctx.restore();
  }

  public dispose() {
    this.disposed = true;
    this.isPlaying = false;
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
      this.frameId = 0;
    }
    if (this.recorder && this.recorder.state === 'recording') {
      try {
        this.recorder.stop();
      } catch {
        // ignore stop errors
      }
    }
    if (this.videoBlobUrl) {
      URL.revokeObjectURL(this.videoBlobUrl);
      this.videoBlobUrl = null;
    }
    this.audio.dispose();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => m?.dispose());
      }
    });
    this.ownedTextures.forEach((t) => t.dispose());
    this.pmremEnv.dispose();
    this.renderer.dispose();
  }
}
