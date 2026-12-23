import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  animateCharacterRig,
  CharacterRig,
  createCharacterModel,
  createLootChestModel,
  createPlaneModel,
  createSurfboardModel,
  createWeaponModel,
  LootChestModelData,
} from './models';
import {
  createAnimatedWaterMaterial,
  sampleWaterWaveHeight,
  updateWaterMeshUniforms,
} from './waterShader';

export interface TrailerTelemetry {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isMuted: boolean;
  showSubtitles: boolean;
  actIndex: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  actTitle: string;
  recordingState: 'idle' | 'recording' | 'ready' | 'unsupported';
  recordingProgress: number; // 0..100
  resolutionLabel: string;
  videoBlobUrl: string | null;
  videoMimeType: string;
  pendingDownload: boolean;
}

interface ElGatoSkinRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  mouthInterior: THREE.Mesh;
  smilePlane: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  leftLid: THREE.Mesh;
  rightLid: THREE.Mesh;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  rightThumb: THREE.Mesh;
  leftGlow: THREE.Mesh;
  rightGlow: THREE.Mesh;
}

interface TracerShot {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  end: THREE.Vector3;
  trigger: number;
  dur: number;
}

interface AiOrbShot {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  end: THREE.Vector3;
  trigger: number;
  dur: number;
}

const MEME_CLIP_URL = `${(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}assets/aistudio/videoplayback_f378d3f6.mp4`;

const DURATION = 78.0;

// Act boundaries
const T_LEGAL_END = 11.0;
const T_MEME_END = 18.0;
const T_DIVE_END = 26.5;
const T_BATTLE_END = 41.0;
const T_STUNT_END = 49.5;
const T_ULT_END = 57.0;
const T_CMD_END = 64.5;
const T_SMILE_END = 71.0;

// Reusable math temporaries
const _camPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / Math.max(1e-5, b - a));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * High-detail painted smile texture with natural lips, soft shading, gleaming white teeth,
 * and subtle cheek warmth so 3D smiles look genuinely charismatic instead of a bare white line.
 */
function createSmileTexture(wide = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  // Subtle warm blush on outer mouth corners
  const glowL = ctx.createRadialGradient(42, 54, 4, 42, 54, 38);
  glowL.addColorStop(0, 'rgba(220, 100, 90, 0.35)');
  glowL.addColorStop(1, 'rgba(220, 100, 90, 0)');
  ctx.fillStyle = glowL;
  ctx.fillRect(0, 0, 110, 110);

  const glowR = ctx.createRadialGradient(214, 54, 4, 214, 54, 38);
  glowR.addColorStop(0, 'rgba(220, 100, 90, 0.35)');
  glowR.addColorStop(1, 'rgba(220, 100, 90, 0)');
  ctx.fillStyle = glowR;
  ctx.fillRect(146, 0, 110, 110);

  // Dimple creases
  ctx.strokeStyle = 'rgba(92, 48, 30, 0.55)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(46, 42);
  ctx.quadraticCurveTo(38, 56, 48, 68);
  ctx.moveTo(210, 42);
  ctx.quadraticCurveTo(218, 56, 208, 68);
  ctx.stroke();

  // Inner mouth cavity
  const halfW = wide ? 78 : 62;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(128 - halfW, 44);
  ctx.quadraticCurveTo(128, 56, 128 + halfW, 44);
  ctx.quadraticCurveTo(128, 114, 128 - halfW, 44);
  ctx.closePath();
  ctx.fillStyle = '#4a1414';
  ctx.fill();
  ctx.clip();

  // Gleaming upper teeth row with subtle tooth dividers
  const toothGrad = ctx.createLinearGradient(0, 42, 0, 78);
  toothGrad.addColorStop(0, '#ffffff');
  toothGrad.addColorStop(1, '#e5e7eb');
  ctx.fillStyle = toothGrad;
  ctx.fillRect(128 - halfW, 42, halfW * 2, 30);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 1.5;
  for (let tx = 128 - 54; tx <= 128 + 54; tx += 18) {
    ctx.beginPath();
    ctx.moveTo(tx, 46);
    ctx.lineTo(tx, 72);
    ctx.stroke();
  }

  // Subtle pink tongue depth at bottom
  ctx.fillStyle = '#b94a48';
  ctx.beginPath();
  ctx.ellipse(128, 96, 42, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Natural upper & lower lip contour
  ctx.strokeStyle = '#7c3d2d';
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(128 - halfW, 44);
  ctx.quadraticCurveTo(128, 56, 128 + halfW, 44);
  ctx.stroke();

  ctx.strokeStyle = '#9a4f3b';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(128 - halfW + 4, 46);
  ctx.quadraticCurveTo(128, 114, 128 + halfW - 4, 46);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates glowing projectile textures for El Gato's "Grok" & "Claude" orb shots.
 */
function createOrbTexture(kind: 'grok' | 'claude'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  if (kind === 'grok') {
    const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
    grad.addColorStop(0, '#f8fafc');
    grad.addColorStop(0.55, '#334155');
    grad.addColorStop(1, '#09090b');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(64, 64, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 58px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('G', 64, 66);
  } else {
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    grad.addColorStop(0, '#fff7ed');
    grad.addColorStop(0.5, '#f97316');
    grad.addColorStop(1, '#c2410c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(64, 64, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fed7aa';
    ctx.lineWidth = 6;
    ctx.stroke();
    // Stylized 8-point Claude starburst spark
    ctx.save();
    ctx.translate(64, 64);
    ctx.strokeStyle = '#fff7ed';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.lineTo(0, 32);
      ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a rugged 3D tactical Jeep for the ramp jump over the stationary camera!
 */
function buildTacticalJeep(): { group: THREE.Group; wheels: THREE.Group[] } {
  const group = new THREE.Group();
  const wheels: THREE.Group[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x365314, roughness: 0.55, metalness: 0.25 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.45, metalness: 0.6 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.92, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.8 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    roughness: 0.1,
    metalness: 0.15,
    transparent: true,
    opacity: 0.55,
  });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  // Main chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.55, 3.8), bodyMat);
  chassis.position.set(0, 0.72, 0);
  chassis.castShadow = true;
  group.add(chassis);

  // Raised hood
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.36, 1.45), bodyMat);
  hood.position.set(0, 1.05, 1.05);
  hood.castShadow = true;
  group.add(hood);

  // Front grille + twin headlights + heavy bullbar
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.36, 0.12), trimMat);
  grille.position.set(0, 0.95, 1.9);
  group.add(grille);

  [-0.58, 0.58].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 12), headMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(hx, 0.98, 1.96);
    group.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.08), tailMat);
    tl.position.set(hx, 0.88, -1.92);
    group.add(tl);
  });

  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.2, 0.28), trimMat);
  bumper.position.set(0, 0.56, 2.0);
  group.add(bumper);

  // Windshield frame + angled glass
  const ws = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.62, 0.07), glassMat);
  ws.position.set(0, 1.45, 0.38);
  ws.rotation.x = -0.25;
  group.add(ws);

  // Roll cage bars
  [-0.86, 0.86].forEach((rx) => {
    const frontP = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.82, 8), trimMat);
    frontP.position.set(rx, 1.45, 0.35);
    frontP.rotation.x = -0.25;
    group.add(frontP);

    const rearP = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.82, 8), trimMat);
    rearP.position.set(rx, 1.45, -1.55);
    group.add(rearP);

    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.95), trimMat);
    topRail.position.set(rx, 1.84, -0.6);
    group.add(topRail);
  });

  const crossBar = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.08), trimMat);
  crossBar.position.set(0, 1.84, 0.3);
  group.add(crossBar);

  // Amber roof lightbar
  const lightBar = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.09, 0.14),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
  );
  lightBar.position.set(0, 1.92, 0.32);
  group.add(lightBar);

  // Spare tire on back
  const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 16), tireMat);
  spare.rotation.x = Math.PI / 2;
  spare.position.set(0, 0.96, -2.02);
  group.add(spare);

  // 4 knobby off-road wheels
  const wheelCoords: Array<[number, number, number]> = [
    [-1.06, 0.48, 1.25],
    [1.06, 0.48, 1.25],
    [-1.06, 0.48, -1.25],
    [1.06, 0.48, -1.25],
  ];
  wheelCoords.forEach(([wx, wy, wz]) => {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.36, 18), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    wg.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.38, 10), rimMat);
    rim.rotation.z = Math.PI / 2;
    wg.add(rim);
    group.add(wg);
    wheels.push(wg);
  });

  return { group, wheels };
}

function buildElGatoSkinRig(smileTex: THREE.CanvasTexture, withLegs = true): ElGatoSkinRig {
  const root = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc89572, roughness: 0.62, metalness: 0.04 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.78, metalness: 0.06 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.82, metalness: 0.04 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1b1817, roughness: 0.9, metalness: 0.02 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.18 });
  const cyanMat = new THREE.MeshStandardMaterial({
    color: 0xa5f3fc,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.3,
    roughness: 0.12,
  });

  const hips = new THREE.Group();
  hips.position.y = withLegs ? 0.92 : 0.45;
  root.add(hips);

  if (withLegs) {
    [-0.12, 0.12].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.78, 0.17), pantsMat);
      leg.position.set(lx, -0.4, 0);
      leg.castShadow = true;
      hips.add(leg);

      const shoe = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.14, 0.28),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 })
      );
      shoe.position.set(lx, -0.82, 0.05);
      hips.add(shoe);
    });
  }

  const torso = new THREE.Group();
  hips.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.26), shirtMat);
  chest.position.y = 0.28;
  chest.castShadow = true;
  torso.add(chest);

  const vNeck = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 3), skinMat);
  vNeck.rotation.z = Math.PI;
  vNeck.scale.set(1, 1, 0.25);
  vNeck.position.set(0, 0.46, 0.125);
  torso.add(vNeck);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.035, 0.27), cyanMat);
  trim.position.y = 0.08;
  torso.add(trim);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.08, 0.08, 12), skinMat);
  neck.position.set(0, 0.585, 0);
  torso.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 0.615, 0);
  torso.add(head);

  const cranium = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.31, 0.28), skinMat);
  cranium.position.y = 0.155;
  cranium.castShadow = true;
  head.add(cranium);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.068, 0.05), skinMat);
  nose.position.set(0, 0.145, 0.152);
  head.add(nose);

  const hairCrown = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.3), hairMat);
  hairCrown.position.set(0, 0.33, -0.01);
  head.add(hairCrown);
  [
    [-0.085, 0.38, 0.04, 0.12, 0.075],
    [0.0, 0.39, 0.06, 0.14, 0.085],
    [0.085, 0.375, 0.03, 0.11, 0.068],
  ].forEach(([hx, hy, hz, hw, hh]) => {
    const tuft = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, 0.12), hairMat);
    tuft.position.set(hx, hy, hz);
    tuft.rotation.z = hx * 1.1;
    head.add(tuft);
  });

  const makeEye = (ex: number) => {
    const sclera = new THREE.Mesh(
      new THREE.BoxGeometry(0.054, 0.036, 0.012),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc })
    );
    sclera.position.set(ex, 0.195, 0.142);
    head.add(sclera);

    const pupil = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, 0.026, 0.015),
      new THREE.MeshBasicMaterial({ color: 0x18100c })
    );
    pupil.position.set(ex, 0.195, 0.145);
    head.add(pupil);

    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.042, 0.018), skinMat);
    lid.position.set(ex, 0.214, 0.146);
    lid.scale.y = 0.05;
    head.add(lid);
    return lid;
  };
  const leftLid = makeEye(-0.06);
  const rightLid = makeEye(0.06);

  const leftBrow = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.017, 0.02), hairMat);
  leftBrow.position.set(-0.06, 0.238, 0.145);
  head.add(leftBrow);

  const rightBrow = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.017, 0.02), hairMat);
  rightBrow.position.set(0.06, 0.238, 0.145);
  head.add(rightBrow);

  const mouthInterior = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.014, 0.024),
    new THREE.MeshBasicMaterial({ color: 0x2a0808 })
  );
  mouthInterior.position.set(0, 0.075, 0.138);
  head.add(mouthInterior);

  // Kael's exact default sculpted mini smile on El Gato!
  const smilePlane = new THREE.Mesh(
    new THREE.TorusGeometry(0.032, 0.0065, 6, 14, Math.PI * 0.72),
    new THREE.MeshStandardMaterial({ color: 0x5c2b21, roughness: 0.65, metalness: 0.05 })
  );
  smilePlane.position.set(0.006, 0.098, 0.135);
  smilePlane.rotation.z = Math.PI + Math.PI * 0.14;
  smilePlane.visible = false;
  head.add(smilePlane);

  const jaw = new THREE.Group();
  jaw.position.set(0, 0.064, 0.14);
  const lowerLip = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.024, 0.026), skinMat);
  jaw.add(lowerLip);
  head.add(jaw);

  // Iconic unbranded white headset with cyan glowing strips
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.022, 10, 24, Math.PI), whiteMat);
  band.position.set(0, 0.21, -0.01);
  head.add(band);

  const makeEar = (cx: number) => {
    const cup = new THREE.Group();
    cup.position.set(cx, 0.165, -0.01);
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.17, 0.14), whiteMat);
    cup.add(shell);
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.15, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 })
    );
    pad.position.x = cx > 0 ? -0.04 : 0.04;
    cup.add(pad);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.14, 0.024), cyanMat);
    glow.position.set(cx > 0 ? 0.018 : -0.018, 0, 0.072);
    cup.add(glow);
    head.add(cup);
    return glow;
  };
  const leftGlow = makeEar(-0.17);
  const rightGlow = makeEar(0.17);

  // Left arm
  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(-0.29, 0.49, 0);
  torso.add(leftShoulder);
  const lUpper = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.12), shirtMat);
  lUpper.position.y = -0.12;
  leftShoulder.add(lUpper);
  const leftElbow = new THREE.Group();
  leftElbow.position.set(0, -0.25, 0);
  leftShoulder.add(leftElbow);
  const lFore = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.26, 0.105), shirtMat);
  lFore.position.y = -0.11;
  leftElbow.add(lFore);
  const lHand = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.095, 0.075), skinMat);
  lHand.position.y = -0.26;
  leftElbow.add(lHand);

  // Right arm with articulated thumb
  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(0.29, 0.49, 0);
  torso.add(rightShoulder);
  const rUpper = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.12), shirtMat);
  rUpper.position.y = -0.12;
  rightShoulder.add(rUpper);
  const rightElbow = new THREE.Group();
  rightElbow.position.set(0, -0.25, 0);
  rightShoulder.add(rightElbow);
  const rFore = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.26, 0.105), shirtMat);
  rFore.position.y = -0.11;
  rightElbow.add(rFore);
  const rHand = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.085), skinMat);
  rHand.position.y = -0.26;
  rightElbow.add(rHand);
  const rightThumb = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.095, 0.038), skinMat);
  rightThumb.position.set(0.025, -0.24, 0.07);
  rightThumb.rotation.x = Math.PI * 0.5;
  rightElbow.add(rightThumb);

  return {
    root,
    hips,
    torso,
    head,
    jaw,
    mouthInterior,
    smilePlane,
    leftBrow,
    rightBrow,
    leftLid,
    rightLid,
    leftShoulder,
    leftElbow,
    rightShoulder,
    rightElbow,
    rightThumb,
    leftGlow,
    rightGlow,
  };
}

export class Trailer3DTheater {
  private container: HTMLElement;
  private onTelemetry: (t: TrailerTelemetry) => void;

  private videoW: number;
  private videoH: number;
  private resolutionLabel: string;

  private compositorCanvas: HTMLCanvasElement;
  private ctx2d: CanvasRenderingContext2D;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private envTexture: THREE.Texture | null = null;

  // Scene groups
  private legalGroup = new THREE.Group();
  private memeGroup = new THREE.Group();
  private diveGroup = new THREE.Group();
  private battleGroup = new THREE.Group();
  private stuntGroup = new THREE.Group();
  private ultGroup = new THREE.Group();
  private cmdGroup = new THREE.Group();
  private smileGroup = new THREE.Group();
  private finaleGroup = new THREE.Group();

  // Shared textures
  private smileTex!: THREE.CanvasTexture;
  private grokOrbTex!: THREE.CanvasTexture;
  private claudeOrbTex!: THREE.CanvasTexture;

  // Animated refs
  private legalElGato!: ElGatoSkinRig;
  private memeElGato!: ElGatoSkinRig;
  private memeMonCanvas: HTMLCanvasElement;
  private memeMonCtx: CanvasRenderingContext2D;
  private memeMonTex!: THREE.CanvasTexture;
  private memeLight!: THREE.PointLight;

  private diveKael!: CharacterRig;
  private diveBusPlane!: THREE.Group;
  private diveBusProps: THREE.Object3D[] = [];
  private diveLines: THREE.Mesh[] = [];

  private battleKael!: CharacterRig;
  private battleBgElGato!: ElGatoSkinRig;
  private battleEnemy1!: CharacterRig;
  private battleEnemy2!: CharacterRig;
  private battleChest!: LootChestModelData;
  private battleExplosion!: THREE.Mesh;
  private battleFinisherRing!: THREE.Mesh;
  private battleTracers: TracerShot[] = [];
  private battleOrbs: AiOrbShot[] = [];
  private battleSparks: Array<{
    mesh: THREE.Mesh;
    origin: THREE.Vector3;
    vel: THREE.Vector3;
    trigger: number;
    dur: number;
  }> = [];
  private battleMuzzleKael!: THREE.Mesh;
  private battleMuzzleE1!: THREE.Mesh;
  private battleMuzzleE2!: THREE.Mesh;

  private stuntGroundFloor!: THREE.Mesh;
  private stuntTrack!: THREE.Mesh;
  private stuntRamp!: THREE.Mesh;
  private stuntLip!: THREE.Mesh;
  private stuntWater!: THREE.Mesh;
  private stuntIslandLeft!: THREE.Mesh;
  private stuntIslandRight!: THREE.Mesh;
  private stuntJeep!: { group: THREE.Group; wheels: THREE.Group[] };
  private stuntJetpackRig!: CharacterRig;
  private stuntSurferRig!: CharacterRig;
  private stuntSurfboard!: THREE.Group;
  private stuntSurferRig2!: CharacterRig;
  private stuntSurfboard2!: THREE.Group;
  private stuntWake1!: THREE.Mesh;
  private stuntWake2!: THREE.Mesh;
  private stuntSplashes: Array<{
    mesh: THREE.Mesh;
    board: 1 | 2;
    phase: number;
    spread: number;
    lift: number;
  }> = [];
  private stuntDust: THREE.Mesh[] = [];

  private ultElGato!: ElGatoSkinRig;
  private ultAuraInner!: THREE.Mesh;
  private ultAuraOuter!: THREE.Mesh;
  private ultShockRing!: THREE.Mesh;
  private ultSparks!: THREE.Points;
  private ultSparkPos!: Float32Array;

  private cmdKael!: CharacterRig;
  private smileKael!: CharacterRig;
  private smileEmbers!: THREE.Points;
  private smileEmberPos!: Float32Array;

  private finaleSquad: Array<{ rig: CharacterRig; baseX: number }> = [];
  private finaleElGato!: ElGatoSkinRig;
  private finaleEmbers!: THREE.Points;
  private finaleEmberPos!: Float32Array;

  // Real meme clip audio element (routed through Web Audio echo & master bus!)
  private clipEl: HTMLVideoElement | null = null;
  private clipSourceNode: MediaElementAudioSourceNode | null = null;
  private clipMode: 'meme' | 'ult' | 'none' = 'none';
  private clipReady = false;

  // Web Audio
  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private echoBus: GainNode | null = null;
  private clipEchoGain: GainNode | null = null;
  private clipDryGain: GainNode | null = null;
  private mediaAudioDest: MediaStreamAudioDestinationNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastBeatIdx = -1;
  private triggeredSfx = new Set<string>();

  // Recording
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private videoBlobUrl: string | null = null;
  private videoMimeType = 'video/webm';
  private recordingState: TrailerTelemetry['recordingState'] = 'idle';
  private recordingProgress = 0;
  private pendingDownload = false;

  // Playback
  private currentTime = 0;
  private isPlaying = false;
  private isMuted = false;
  private showSubtitles = true;
  private disposed = false;
  private frameId = 0;
  private lastTickMs = 0;
  private lastTelemetryEmit = 0;

  private disposables: Array<{ dispose: () => void }> = [];

  constructor(container: HTMLElement, onTelemetry: (t: TrailerTelemetry) => void) {
    this.container = container;
    this.onTelemetry = onTelemetry;

    const isMobile =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches ||
        window.innerWidth <= 900 ||
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

    this.videoW = isMobile ? 1280 : 1920;
    this.videoH = isMobile ? 720 : 1080;
    this.resolutionLabel = isMobile ? '720p HD' : '1080p Full HD';

    this.compositorCanvas = document.createElement('canvas');
    this.compositorCanvas.width = this.videoW;
    this.compositorCanvas.height = this.videoH;
    this.compositorCanvas.className = 'w-full h-full object-contain bg-black';
    this.container.innerHTML = '';
    this.container.appendChild(this.compositorCanvas);

    const ctx2d = this.compositorCanvas.getContext('2d');
    if (!ctx2d) throw new Error('Canvas 2D indisponível neste navegador.');
    this.ctx2d = ctx2d;

    this.memeMonCanvas = document.createElement('canvas');
    this.memeMonCanvas.width = 512;
    this.memeMonCanvas.height = 320;
    this.memeMonCtx = this.memeMonCanvas.getContext('2d')!;

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: isMobile ? 'default' : 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(this.videoW, this.videoH, false);
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && !isMobile;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090b10);
    this.scene.fog = new THREE.FogExp2(0x090b10, 0.02);

    if (!isMobile) {
      try {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        this.scene.environment = this.envTexture;
        pmrem.dispose();
      } catch {
        this.envTexture = null;
      }
    }

    this.camera = new THREE.PerspectiveCamera(45, this.videoW / this.videoH, 0.05, 220);

    // Create reusable expressive textures
    this.smileTex = createSmileTexture(true);
    this.grokOrbTex = createOrbTexture('grok');
    this.claudeOrbTex = createOrbTexture('claude');
    this.disposables.push(this.smileTex, this.grokOrbTex, this.claudeOrbTex);

    this.scene.add(
      this.legalGroup,
      this.memeGroup,
      this.diveGroup,
      this.battleGroup,
      this.stuntGroup,
      this.ultGroup,
      this.cmdGroup,
      this.smileGroup,
      this.finaleGroup
    );

    this.buildGlobalLighting();
    this.buildLegalScene();
    this.buildMemeScene();
    this.buildDiveScene();
    this.buildBattleScene();
    this.buildStuntScene();
    this.buildUltScene();
    this.buildCmdScene();
    this.buildSmileScene();
    this.buildFinaleScene();
    this.initClipAudio();

    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // ignore shader prewarm warnings
      }
    }

    this.renderAtTime(0);
    this.emitTelemetry(true);
    this.startLoop();
  }

  private initClipAudio() {
    try {
      const el = document.createElement('video');
      el.src = MEME_CLIP_URL;
      el.preload = 'auto';
      el.playsInline = true;
      el.crossOrigin = 'anonymous';
      el.muted = false;
      el.volume = 1.0;
      el.addEventListener('canplay', () => {
        this.clipReady = true;
      });
      this.clipEl = el;
    } catch {
      this.clipEl = null;
    }
  }

  private buildGlobalLighting() {
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e1b2e, 0.88);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff5e4, 1.55);
    key.position.set(4, 8, 6);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.bias = -0.0005;
    }
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.68);
    rim.position.set(-5, 4, -4);
    this.scene.add(rim);
  }

  private buildLegalScene() {
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.15, 0.16, 28),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.65 })
    );
    pedestal.position.set(1.15, 0.08, 0);
    this.legalGroup.add(pedestal);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.98, 0.025, 10, 36),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.8 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(1.15, 0.17, 0);
    this.legalGroup.add(ring);

    this.legalElGato = buildElGatoSkinRig(this.smileTex, true);
    this.legalElGato.root.position.set(1.15, 0.16, 0);
    this.legalElGato.root.rotation.y = -0.58;
    this.legalElGato.smilePlane.visible = true;
    this.legalElGato.mouthInterior.visible = false;
    this.legalGroup.add(this.legalElGato.root);

    const spot = new THREE.PointLight(0x7dd3fc, 2.2, 6, 1.5);
    spot.position.set(2.2, 2.1, 1.8);
    this.legalGroup.add(spot);
  }

  private buildMemeScene() {
    this.memeGroup.visible = false;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x262a31, roughness: 0.9 });
    const curtainMat = new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.95 });

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(8, 4.4, 0.16), wallMat);
    backWall.position.set(0, 2.2, -1.8);
    this.memeGroup.add(backWall);

    for (let i = 0; i < 6; i++) {
      const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 3.6, 8), curtainMat);
      fold.position.set(-0.75 + i * 0.28, 1.85, -1.68);
      this.memeGroup.add(fold);
    }

    const winFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 1.35, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xdce6f2, roughness: 0.35 })
    );
    winFrame.position.set(1.85, 1.78, -1.68);
    this.memeGroup.add(winFrame);

    const winGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(1.56, 1.16),
      new THREE.MeshBasicMaterial({ color: 0x05080f })
    );
    winGlass.position.set(1.85, 1.78, -1.63);
    this.memeGroup.add(winGlass);

    this.memeMonTex = new THREE.CanvasTexture(this.memeMonCanvas);
    this.memeMonTex.colorSpace = THREE.SRGBColorSpace;
    this.disposables.push(this.memeMonTex);

    const sideMon = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 0.6),
      new THREE.MeshBasicMaterial({ map: this.memeMonTex })
    );
    sideMon.position.set(-1.3, 1.25, 0.5);
    sideMon.rotation.y = Math.PI * 0.42;
    this.memeGroup.add(sideMon);

    const chairBack = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.92, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x111216, roughness: 0.6 })
    );
    chairBack.position.set(0, 1.0, -0.24);
    this.memeGroup.add(chairBack);

    [-0.26, 0.26].forEach((bx) => {
      const accent = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.72, 0.14),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 })
      );
      accent.position.set(bx, 1.02, -0.2);
      this.memeGroup.add(accent);
    });

    this.memeElGato = buildElGatoSkinRig(this.smileTex, false);
    this.memeElGato.root.position.set(0, 0.1, 0.04);
    this.memeGroup.add(this.memeElGato.root);

    this.memeLight = new THREE.PointLight(0x7dd3fc, 1.7, 5, 1.6);
    this.memeLight.position.set(-1.2, 1.45, 0.9);
    this.memeGroup.add(this.memeLight);
  }

  private buildDiveScene() {
    this.diveGroup.visible = false;

    const island = new THREE.Mesh(
      new THREE.CircleGeometry(62, 40),
      new THREE.MeshStandardMaterial({ color: 0x3b7a38, roughness: 0.9 })
    );
    island.rotation.x = -Math.PI / 2;
    island.position.set(0, -18, -18);
    this.diveGroup.add(island);

    const ocean = new THREE.Mesh(
      new THREE.RingGeometry(60, 150, 48),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.22, metalness: 0.35 })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(0, -18.2, -18);
    this.diveGroup.add(ocean);

    const builtPlane = createPlaneModel();
    this.diveBusPlane = builtPlane.group;
    this.diveBusProps = builtPlane.propellers;
    this.diveBusPlane.position.set(0, 6.2, -4);
    this.diveBusPlane.scale.setScalar(0.65);
    this.diveGroup.add(this.diveBusPlane);

    this.diveKael = createCharacterModel('kael');
    this.diveKael.bodyPivot.rotation.x = Math.PI * 0.48;
    this.diveGroup.add(this.diveKael.root);

    const streakMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.55 });
    for (let i = 0; i < 32; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.9, 0.035), streakMat);
      m.position.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 8 - 1);
      this.diveGroup.add(m);
      this.diveLines.push(m);
    }
  }

  // Fast Physics Shootout (NO gloo walls!) + Background El Gato firing Grok & Claude orbs + Dramatic Finisher!
  private buildBattleScene() {
    this.battleGroup.visible = false;

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(85, 48),
      new THREE.MeshStandardMaterial({ color: 0x4d7c3f, roughness: 0.88 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.battleGroup.add(floor);

    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(9.5, 76),
      new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.9 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.02;
    this.battleGroup.add(road);

    // Subtle dashed road markings for speed perception
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.72 });
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 2.2), stripeMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set(0, 0.03, 6 - i * 4.5);
      this.battleGroup.add(s);
    }

    // Outer tactical crates only — wide open lane, NO gloo walls!
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.72 });
    [
      [-5.2, 0.65, -3.5, 1.3],
      [5.4, 0.75, -6.2, 1.5],
      [-5.8, 0.65, -10.5, 1.3],
      [5.6, 0.65, -12.0, 1.3],
    ].forEach(([x, y, z, s]) => {
      const c = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMat);
      c.position.set(x, y, z);
      c.castShadow = true;
      this.battleGroup.add(c);
    });

    this.battleChest = createLootChestModel(true);
    this.battleChest.group.position.set(-1.1, 0, -10.8);
    this.battleChest.group.visible = false;
    this.battleGroup.add(this.battleChest.group);

    // Kael protagonist
    this.battleKael = createCharacterModel('kael');
    this.battleKael.weaponMount.add(createWeaponModel('m4a1', 'crimson'));
    this.battleKael.root.rotation.y = Math.PI;
    this.battleGroup.add(this.battleKael.root);

    // Background El Gato actively fighting by rapidly firing Grok & Claude orbs!
    this.battleBgElGato = buildElGatoSkinRig(this.smileTex, true);
    this.battleBgElGato.root.position.set(3.8, 0, -4.4);
    this.battleBgElGato.root.rotation.y = Math.PI * 0.92;
    this.battleGroup.add(this.battleBgElGato.root);

    this.battleEnemy1 = createCharacterModel('krono');
    this.battleEnemy1.weaponMount.add(createWeaponModel('ak47', 'default'));
    this.battleEnemy1.root.position.set(-1.1, 0, -10.8);
    this.battleGroup.add(this.battleEnemy1.root);

    this.battleEnemy2 = createCharacterModel('hayato');
    this.battleEnemy2.weaponMount.add(createWeaponModel('scar', 'default'));
    this.battleEnemy2.root.position.set(2.4, 0, -13.6);
    this.battleGroup.add(this.battleEnemy2.root);

    // Muzzle flash bursts
    const muzzleGeo = new THREE.OctahedronGeometry(0.24, 0);
    const muzzleMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
    });
    this.battleMuzzleKael = new THREE.Mesh(muzzleGeo, muzzleMat);
    this.battleMuzzleKael.visible = false;
    this.battleGroup.add(this.battleMuzzleKael);
    this.battleMuzzleE1 = new THREE.Mesh(muzzleGeo, muzzleMat.clone());
    this.battleMuzzleE1.visible = false;
    this.battleGroup.add(this.battleMuzzleE1);
    this.battleMuzzleE2 = new THREE.Mesh(muzzleGeo, muzzleMat.clone());
    this.battleMuzzleE2.visible = false;
    this.battleGroup.add(this.battleMuzzleE2);

    this.battleFinisherRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 1.75, 32),
      new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.battleFinisherRing.rotation.x = -Math.PI / 2;
    this.battleFinisherRing.position.set(-1.1, 0.06, -10.8);
    this.battleFinisherRing.visible = false;
    this.battleGroup.add(this.battleFinisherRing);

    this.battleExplosion = new THREE.Mesh(
      new THREE.SphereGeometry(1, 16, 16),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
      })
    );
    this.battleExplosion.position.set(-1.1, 0.95, -10.8);
    this.battleExplosion.visible = false;
    this.battleGroup.add(this.battleExplosion);

    // High-density rapid-fire tracers (42 shots across the fast firefight!)
    const tracerGeo = new THREE.BoxGeometry(0.055, 0.055, 2.3);
    const goldMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const redMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    const cyanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    this.battleTracers = [];
    for (let i = 0; i < 42; i++) {
      const hero = i % 5 !== 2 && i % 5 !== 4;
      const trig = 26.72 + i * 0.17;
      const sx = hero ? -0.9 + (Math.random() - 0.5) * 2.2 : -1.4 + Math.random() * 4.4;
      const sz = hero ? -0.3 - (i / 42) * 6.8 : -10.2 - Math.random() * 3.0;
      const ex = hero ? -1.1 + (Math.random() - 0.5) * 4.6 : -0.8 + (Math.random() - 0.5) * 2.6;
      const ez = hero ? -10.4 - Math.random() * 3.8 : -1.4 - Math.random() * 3.5;
      const mat = hero ? (i % 7 === 0 ? cyanMat : goldMat) : redMat;
      const m = new THREE.Mesh(tracerGeo, mat);
      m.visible = false;
      this.battleGroup.add(m);
      this.battleTracers.push({
        mesh: m,
        start: new THREE.Vector3(sx, 1.28 + Math.random() * 0.25, sz),
        end: new THREE.Vector3(ex, 1.15 + Math.random() * 0.5, ez),
        trigger: trig,
        dur: 0.14,
      });
    }

    // Physics debris & hit-spark cubes obeying gravity + velocity impulses
    const sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const sparkMatHot = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const sparkMatRed = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    const sparkMatWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.battleSparks = [];
    for (let i = 0; i < 36; i++) {
      const isFinBlast = i >= 18;
      const trig = isFinBlast ? 36.6 : 27.2 + i * 0.34;
      const ox = isFinBlast ? -1.1 : (i % 2 === 0 ? -1.1 : 2.3) + (Math.random() - 0.5) * 1.4;
      const oz = isFinBlast ? -10.8 : (i % 2 === 0 ? -10.4 : -13.2) + (Math.random() - 0.5) * 1.0;
      const mat = isFinBlast ? sparkMatRed : i % 3 === 0 ? sparkMatWhite : sparkMatHot;
      const m = new THREE.Mesh(sparkGeo, mat);
      m.visible = false;
      this.battleGroup.add(m);
      const ang = (i * 2.399) % (Math.PI * 2);
      const spd = isFinBlast ? 4.5 + Math.random() * 6.5 : 2.8 + Math.random() * 3.8;
      this.battleSparks.push({
        mesh: m,
        origin: new THREE.Vector3(ox, isFinBlast ? 1.0 : 1.25, oz),
        vel: new THREE.Vector3(
          Math.cos(ang) * spd,
          (isFinBlast ? 4.2 : 2.6) + Math.random() * 3.8,
          Math.sin(ang) * spd
        ),
        trigger: trig,
        dur: isFinBlast ? 1.15 : 0.65,
      });
    }

    // Glowing Grok & Claude orbs rapidly fired by El Gato in background!
    const orbGeo = new THREE.SphereGeometry(0.3, 16, 16);
    const grokMat = new THREE.MeshBasicMaterial({ map: this.grokOrbTex });
    const claudeMat = new THREE.MeshBasicMaterial({ map: this.claudeOrbTex });
    this.battleOrbs = [];
    for (let i = 0; i < 16; i++) {
      const isClaude = i % 2 === 1;
      const m = new THREE.Mesh(orbGeo, isClaude ? claudeMat : grokMat);
      m.visible = false;
      this.battleGroup.add(m);
      this.battleOrbs.push({
        mesh: m,
        start: new THREE.Vector3(3.55, 1.48, -4.5),
        end: new THREE.Vector3(isClaude ? 2.4 : -1.1, 1.2, isClaude ? -13.4 : -10.8),
        trigger: 26.85 + i * 0.48,
        dur: 0.46,
      });
    }
  }

  // Part 1: Stationary camera Jeep Ramp Jump | Part 2: Surfboards carving ON ANIMATED WATER + Jetpack!
  private buildStuntScene() {
    this.stuntGroup.visible = false;

    // Land ramp zone (Part 1)
    this.stuntGroundFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: 0x3f6a34, roughness: 0.92 })
    );
    this.stuntGroundFloor.rotation.x = -Math.PI / 2;
    this.stuntGroup.add(this.stuntGroundFloor);

    this.stuntTrack = new THREE.Mesh(
      new THREE.PlaneGeometry(9.5, 90),
      new THREE.MeshStandardMaterial({ color: 0x715b42, roughness: 0.94 })
    );
    this.stuntTrack.rotation.x = -Math.PI / 2;
    this.stuntTrack.position.y = 0.02;
    this.stuntGroup.add(this.stuntTrack);

    // Big Wooden/Steel Stunt Ramp facing the stationary camera!
    this.stuntRamp = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 0.28, 7.6),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.75 })
    );
    this.stuntRamp.position.set(0, 1.25, -10.5);
    this.stuntRamp.rotation.x = -0.34;
    this.stuntRamp.castShadow = true;
    this.stuntGroup.add(this.stuntRamp);

    // Caution stripes along ramp lip
    this.stuntLip = new THREE.Mesh(
      new THREE.BoxGeometry(4.85, 0.24, 0.35),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    this.stuntLip.position.set(0, 2.48, -6.9);
    this.stuntGroup.add(this.stuntLip);

    this.stuntJeep = buildTacticalJeep();
    this.stuntGroup.add(this.stuntJeep.group);

    // Dust puffs behind ramp takeoff
    const dustMat = new THREE.MeshBasicMaterial({ color: 0xd6c7b2, transparent: true, opacity: 0.55 });
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 10), dustMat);
      p.visible = false;
      this.stuntGroup.add(p);
      this.stuntDust.push(p);
    }

    // Animated tropical ocean / lagoon water (Part 2 — surfboards ON real waves!)
    const waterGeo = new THREE.PlaneGeometry(180, 180, 72, 72);
    const waterMat = createAnimatedWaterMaterial({
      color: 0x0ea5e9,
      deepColor: 0x0369a1,
      foamColor: 0xf0f9ff,
      opacity: 0.94,
      roughness: 0.14,
      metalness: 0.42,
      waveScale: 0.22,
      waveSpeed: 1.45,
    });
    this.stuntWater = new THREE.Mesh(waterGeo, waterMat);
    this.stuntWater.rotation.x = -Math.PI / 2;
    this.stuntWater.position.y = 0;
    this.stuntWater.visible = false;
    this.stuntGroup.add(this.stuntWater);

    // Distant coastal sand islands framing the bay
    const islandMat = new THREE.MeshStandardMaterial({ color: 0x2f6f3e, roughness: 0.9 });
    this.stuntIslandLeft = new THREE.Mesh(new THREE.ConeGeometry(16, 7.5, 9), islandMat);
    this.stuntIslandLeft.position.set(-28, 1.2, -46);
    this.stuntIslandLeft.visible = false;
    this.stuntGroup.add(this.stuntIslandLeft);

    this.stuntIslandRight = new THREE.Mesh(new THREE.ConeGeometry(19, 9.2, 9), islandMat);
    this.stuntIslandRight.position.set(32, 1.6, -54);
    this.stuntIslandRight.visible = false;
    this.stuntGroup.add(this.stuntIslandRight);

    // Jetpack flyer zooming above the waves!
    this.stuntJetpackRig = createCharacterModel('valk');
    this.stuntGroup.add(this.stuntJetpackRig.root);

    // Surfboard 1 (Cyan) carving ON the water waves!
    const builtBoard = createSurfboardModel(0x06b6d4);
    this.stuntSurfboard = builtBoard.group;
    this.stuntSurfboard.scale.setScalar(1.38);
    this.stuntGroup.add(this.stuntSurfboard);
    this.stuntSurferRig = createCharacterModel('kelly');
    this.stuntSurfboard.add(this.stuntSurferRig.root);
    this.stuntSurferRig.root.position.set(0, 0.16, 0);

    // Surfboard 2 (Amber/Gold) carving in parallel across the lagoon!
    const builtBoard2 = createSurfboardModel(0xf59e0b);
    this.stuntSurfboard2 = builtBoard2.group;
    this.stuntSurfboard2.scale.setScalar(1.3);
    this.stuntGroup.add(this.stuntSurfboard2);
    this.stuntSurferRig2 = createCharacterModel('kael');
    this.stuntSurfboard2.add(this.stuntSurferRig2.root);
    this.stuntSurferRig2.root.position.set(0, 0.16, 0);

    // Foam wake ribbons trailing on the water surface behind both surfboards
    const wakeMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const wakeGeo = new THREE.PlaneGeometry(1.15, 5.2);
    this.stuntWake1 = new THREE.Mesh(wakeGeo, wakeMat);
    this.stuntWake1.rotation.x = -Math.PI / 2;
    this.stuntWake1.visible = false;
    this.stuntGroup.add(this.stuntWake1);

    this.stuntWake2 = new THREE.Mesh(wakeGeo, wakeMat.clone());
    this.stuntWake2.rotation.x = -Math.PI / 2;
    this.stuntWake2.visible = false;
    this.stuntGroup.add(this.stuntWake2);

    // Dynamic water spray splash droplets kicking up behind the carving surfboards!
    const splashGeo = new THREE.SphereGeometry(0.14, 8, 8);
    const splashMat = new THREE.MeshBasicMaterial({ color: 0xf0f9ff, transparent: true, opacity: 0.85 });
    this.stuntSplashes = [];
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(splashGeo, splashMat);
      m.visible = false;
      this.stuntGroup.add(m);
      this.stuntSplashes.push({
        mesh: m,
        board: i < 12 ? 1 : 2,
        phase: (i % 12) / 12,
        spread: ((i % 5) - 2) * 0.34,
        lift: 0.7 + (i % 4) * 0.28,
      });
    }
  }

  // El Gato FURY ULT ("CRAUDEEEEEE!" aura power-up like a super-saiyan awakening!)
  private buildUltScene() {
    this.ultGroup.visible = false;

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(8, 9, 0.2, 32),
      new THREE.MeshStandardMaterial({ color: 0x0f1219, roughness: 0.4, metalness: 0.65 })
    );
    floor.position.y = -0.1;
    this.ultGroup.add(floor);

    this.ultElGato = buildElGatoSkinRig(this.smileTex, true);
    this.ultGroup.add(this.ultElGato.root);

    // Blazing multi-layer energy aura pillars
    this.ultAuraInner = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 1.15, 5.2, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.ultAuraInner.position.y = 2.4;
    this.ultGroup.add(this.ultAuraInner);

    this.ultAuraOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.9, 6.2, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.ultAuraOuter.position.y = 2.6;
    this.ultGroup.add(this.ultAuraOuter);

    this.ultShockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1.4, 36),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      })
    );
    this.ultShockRing.rotation.x = -Math.PI / 2;
    this.ultShockRing.position.y = 0.08;
    this.ultGroup.add(this.ultShockRing);

    const count = 160;
    const geo = new THREE.BufferGeometry();
    this.ultSparkPos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 0.6 + Math.random() * 2.2;
      this.ultSparkPos[i * 3] = Math.cos(ang) * rad;
      this.ultSparkPos[i * 3 + 1] = Math.random() * 4.5;
      this.ultSparkPos[i * 3 + 2] = Math.sin(ang) * rad;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.ultSparkPos, 3));
    this.disposables.push(geo);
    const mat = new THREE.PointsMaterial({
      color: 0xfacc15,
      size: 0.14,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(mat);
    this.ultSparks = new THREE.Points(geo, mat);
    this.ultGroup.add(this.ultSparks);

    const auraLight = new THREE.PointLight(0xfacc15, 3.2, 8, 1.4);
    auraLight.position.set(0, 1.8, 0.8);
    this.ultGroup.add(auraLight);
  }

  // Kael coding/hacking behind transparent CMD -> 100% joyful "YAY!" jump!
  private buildCmdScene() {
    this.cmdGroup.visible = false;
    this.cmdKael = createCharacterModel('kael');
    this.cmdGroup.add(this.cmdKael.root);

    const greenKey = new THREE.PointLight(0x4ade80, 2.2, 7, 1.4);
    greenKey.position.set(0, 2.0, 2.2);
    this.cmdGroup.add(greenKey);
  }

  // Kael Cinematic Smile Close-Up (upgraded natural sculpted smile texture + dual KAEL cards!)
  private buildSmileScene() {
    this.smileGroup.visible = false;
    this.smileKael = createCharacterModel('kael');
    this.smileGroup.add(this.smileKael.root);

    const smileDecal = new THREE.Mesh(
      new THREE.PlaneGeometry(0.21, 0.105),
      new THREE.MeshBasicMaterial({ map: this.smileTex, transparent: true })
    );
    smileDecal.position.set(0, 0.068, 0.168);
    this.smileKael.head.add(smileDecal);

    const warmKey = new THREE.PointLight(0xfbbf24, 2.4, 6, 1.5);
    warmKey.position.set(1.6, 2.0, 1.8);
    this.smileGroup.add(warmKey);

    const redRim = new THREE.PointLight(0xef4444, 2.1, 6, 1.6);
    redRim.position.set(-1.8, 1.8, -1.2);
    this.smileGroup.add(redRim);

    const count = 100;
    const geo = new THREE.BufferGeometry();
    this.smileEmberPos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.smileEmberPos[i * 3] = (Math.random() - 0.5) * 6;
      this.smileEmberPos[i * 3 + 1] = Math.random() * 4;
      this.smileEmberPos[i * 3 + 2] = (Math.random() - 0.5) * 5 - 1;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.smileEmberPos, 3));
    this.disposables.push(geo);
    const mat = new THREE.PointsMaterial({
      color: 0xfbbf24,
      size: 0.08,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(mat);
    this.smileEmbers = new THREE.Points(geo, mat);
    this.smileGroup.add(this.smileEmbers);
  }

  private buildFinaleScene() {
    this.finaleGroup.visible = false;

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(8, 9, 0.2, 32),
      new THREE.MeshStandardMaterial({ color: 0x11131a, roughness: 0.35, metalness: 0.65 })
    );
    floor.position.y = -0.1;
    this.finaleGroup.add(floor);

    [
      { id: 'kael' as const, x: -0.7, z: 0.2 },
      { id: 'valk' as const, x: -2.0, z: -0.6 },
      { id: 'krono' as const, x: 2.0, z: -0.6 },
    ].forEach(({ id, x, z }) => {
      const rig = createCharacterModel(id);
      rig.root.position.set(x, 0, z);
      this.finaleGroup.add(rig.root);
      this.finaleSquad.push({ rig, baseX: x });
    });

    this.finaleElGato = buildElGatoSkinRig(this.smileTex, true);
    this.finaleElGato.root.position.set(0.75, 0, 0.2);
    this.finaleElGato.smilePlane.visible = true;
    this.finaleElGato.mouthInterior.visible = false;
    this.finaleGroup.add(this.finaleElGato.root);

    const count = 130;
    const geo = new THREE.BufferGeometry();
    this.finaleEmberPos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.finaleEmberPos[i * 3] = (Math.random() - 0.5) * 14;
      this.finaleEmberPos[i * 3 + 1] = Math.random() * 8;
      this.finaleEmberPos[i * 3 + 2] = (Math.random() - 0.5) * 10 - 2;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.finaleEmberPos, 3));
    this.disposables.push(geo);
    const mat = new THREE.PointsMaterial({
      color: 0xfbbf24,
      size: 0.14,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(mat);
    this.finaleEmbers = new THREE.Points(geo, mat);
    this.finaleGroup.add(this.finaleEmbers);
  }

  private paintMemeMonitor(t: number) {
    const ctx = this.memeMonCtx;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 320);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 512, 36);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('Monitor de Memória · Alerta', 16, 23);

    const spike = clamp01(0.88 + Math.sin(t * 9) * 0.08);
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('ShareX.exe · 28.0 GB RAM', 24, 96);
    ctx.fillStyle = '#09090b';
    drawRoundedRect(ctx, 24, 118, 464, 34, 8);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    drawRoundedRect(ctx, 28, 122, 456 * spike, 26, 6);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('BUILD TRAVADA · MEMÓRIA CHEIA', 24, 210);
    this.memeMonTex.needsUpdate = true;
  }

  private animateElGatoThumbsUp(rig: ElGatoSkinRig, t: number, sway = 0.07) {
    rig.torso.rotation.set(0.03, Math.sin(t * 1.4) * sway, 0);
    rig.head.rotation.set(Math.sin(t * 1.8) * 0.04, 0.14, -0.05);
    rig.leftBrow.position.y = 0.24;
    rig.rightBrow.position.y = 0.24;
    rig.leftBrow.rotation.z = 0;
    rig.rightBrow.rotation.z = 0;
    const blink = t % 3.8 > 3.65 ? 1.0 : 0.05;
    rig.leftLid.scale.y = blink;
    rig.rightLid.scale.y = blink;
    rig.leftShoulder.rotation.set(-0.1, 0, -0.16);
    rig.leftElbow.rotation.set(-0.22, 0, 0.1);
    const bob = Math.sin(t * 3.0) * 0.05;
    rig.rightShoulder.rotation.set(-1.12 + bob, -0.22, 0.34);
    rig.rightElbow.rotation.set(-1.18, 0.1, -0.12);
    rig.rightThumb.rotation.x = Math.PI * 0.42;
  }

  private renderAtTime(t: number) {
    this.currentTime = Math.max(0, Math.min(DURATION, t));

    const inLegal = t < T_LEGAL_END;
    const inMeme = t >= T_LEGAL_END && t < T_MEME_END;
    const inDive = t >= T_MEME_END && t < T_DIVE_END;
    const inBattle = t >= T_DIVE_END && t < T_BATTLE_END;
    const inStunt = t >= T_BATTLE_END && t < T_STUNT_END;
    const inUlt = t >= T_STUNT_END && t < T_ULT_END;
    const inCmd = t >= T_ULT_END && t < T_CMD_END;
    const inSmile = t >= T_CMD_END && t < T_SMILE_END;
    const inFinale = t >= T_SMILE_END;

    this.legalGroup.visible = inLegal;
    this.memeGroup.visible = inMeme;
    this.diveGroup.visible = inDive;
    this.battleGroup.visible = inBattle;
    this.stuntGroup.visible = inStunt;
    this.ultGroup.visible = inUlt;
    this.cmdGroup.visible = inCmd;
    this.smileGroup.visible = inSmile;
    this.finaleGroup.visible = inFinale;

    if (inLegal) {
      this.scene.background = new THREE.Color(0x090d16);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x090d16);
      (this.scene.fog as THREE.FogExp2).density = 0.035;
      this.animateElGatoThumbsUp(this.legalElGato, t, 0.06);
      this.legalElGato.root.rotation.y = -0.62 + Math.sin(t * 0.65) * 0.12;
      _camPos.set(0.0, 1.38, 3.65);
      _camLook.set(0.05, 1.15, 0.0);
    }

    if (inMeme) {
      const mt = t - T_LEGAL_END;
      this.scene.background = new THREE.Color(0x13161d);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x13161d);
      (this.scene.fog as THREE.FogExp2).density = 0.03;
      this.paintMemeMonitor(mt);
      const shock = smoothstep(2.0, 3.6, mt);
      this.memeElGato.head.rotation.set(0.02, THREE.MathUtils.lerp(0.08, -0.58, shock), -0.04);
      this.memeElGato.leftBrow.position.y = 0.238 + shock * 0.016;
      this.memeElGato.rightBrow.position.y = 0.238 + shock * 0.016;
      this.memeElGato.jaw.position.y = mt > 3.1 && mt < 5.0 ? 0.042 : 0.064;
      this.memeElGato.mouthInterior.scale.y = mt > 3.1 && mt < 5.0 ? 2.6 : 0.5;
      this.memeLight.intensity = Math.max(0.08, 1.65 * (1 - smoothstep(4.2, 6.8, mt)));
      _camPos.set(0.04, 1.0, 1.85 - smoothstep(2.4, 6.6, mt) * 0.28);
      _camLook.set(0.04, 0.94, 0);
    }

    if (inDive) {
      const dt = t - T_MEME_END;
      const colorBack = smoothstep(1.6, 6.8, dt);
      const bg = new THREE.Color(0x000000).lerp(new THREE.Color(0x38bdf8), colorBack);
      this.scene.background = bg;
      (this.scene.fog as THREE.FogExp2).color.copy(bg);
      (this.scene.fog as THREE.FogExp2).density = THREE.MathUtils.lerp(0.06, 0.011, colorBack);

      const p = dt / (T_DIVE_END - T_MEME_END);
      this.diveBusPlane.position.set(
        THREE.MathUtils.lerp(-1.2, 8.5, p),
        THREE.MathUtils.lerp(4.2, 12.5, p),
        THREE.MathUtils.lerp(-6, -68, p)
      );
      this.diveBusPlane.rotation.y = -0.35;
      this.diveBusPlane.visible = dt > 1.0;
      this.diveBusProps.forEach((pr) => {
        pr.rotation.z += 0.48;
      });

      this.diveKael.root.position.y = Math.sin(dt * 4.2) * 0.14;
      this.diveKael.bodyPivot.rotation.set(Math.PI * 0.46 + Math.sin(dt * 3.1) * 0.06, 0, Math.sin(dt * 2.4) * 0.1);
      animateCharacterRig(this.diveKael, dt * 2.2, 0, { aimPitch: 0 });
      this.diveKael.leftArm.rotation.set(-0.35, 0, -0.55);
      this.diveKael.rightArm.rotation.set(-0.35, 0, 0.55);

      this.diveLines.forEach((line, idx) => {
        line.position.y = ((line.position.y + 0.55 + (idx % 3) * 0.12 + 7) % 14) - 7;
      });

      _camPos.set(Math.sin(dt * 0.7) * 2.2, THREE.MathUtils.lerp(2.6, 1.85, colorBack), THREE.MathUtils.lerp(3.2, 4.35, colorBack));
      _camLook.set(0, -0.3, -1.5);
    }

    if (inBattle) {
      const bt = t - T_DIVE_END; // 0..14.5s
      this.scene.background = new THREE.Color(0x38bdf8);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x7dd3fc);
      (this.scene.fog as THREE.FogExp2).density = 0.011;

      const isFinisher = t >= 34.0;
      const finT = clamp01((t - 34.0) / 4.2);

      // Kael performs high-speed strafes, jump-shots & slide-dash physics -> Finisher execution!
      if (!isFinisher) {
        const adv = easeOutCubic(bt / 5.4);
        const strafe = Math.sin(bt * 5.2) * 1.35 + Math.cos(bt * 9.1) * 0.25;
        const jumpWindow = (bt > 2.2 && bt < 2.9) || (bt > 5.1 && bt < 5.75);
        const jumpArc = jumpWindow
          ? Math.sin(clamp01(bt > 4.0 ? (bt - 5.1) / 0.65 : (bt - 2.2) / 0.7) * Math.PI) * 1.35
          : 0;
        const slideWindow = bt > 3.6 && bt < 4.5;
        const kaelZ = 1.6 - adv * 7.8;
        this.battleKael.root.position.set(-0.6 + strafe, jumpArc, kaelZ);
        this.battleKael.root.rotation.set(
          slideWindow ? 0.34 : jumpWindow ? 0.14 : 0.06,
          Math.PI + Math.cos(bt * 5.2) * 0.24,
          Math.cos(bt * 5.2) * -0.14
        );
        const firing = Math.sin(t * 44) > 0.25;
        animateCharacterRig(this.battleKael, t, 8.2, {
          hasWeapon: true,
          aiming: true,
          crouching: slideWindow,
          recoil: firing ? 0.56 : 0,
        });
        this.battleMuzzleKael.visible = firing;
        this.battleMuzzleKael.position.set(this.battleKael.root.position.x + 0.16, this.battleKael.root.position.y + 1.32, kaelZ - 0.95);
        this.battleMuzzleKael.scale.setScalar(0.8 + Math.random() * 0.95);
        this.battleMuzzleKael.rotation.z = t * 28;
      } else {
        // Sprint-slide directly into Enemy 1 for brutal Finisher!
        const dashP = easeOutCubic(clamp01(finT / 0.32));
        const kx = THREE.MathUtils.lerp(this.battleKael.root.position.x * 0.1 + (-1.1 * 0.9), -1.1, dashP);
        const kz = THREE.MathUtils.lerp(-6.2, -9.55, dashP);
        this.battleKael.root.position.set(kx, finT < 0.25 ? Math.sin(finT * Math.PI * 4) * 0.35 : 0, kz);
        this.battleKael.root.rotation.set(finT < 0.4 ? 0.15 : 0, Math.PI, 0);
        const finFire = finT > 0.55 && finT < 0.72;
        animateCharacterRig(this.battleKael, t, finT < 0.3 ? 6.5 : 0, {
          hasWeapon: true,
          aiming: true,
          crouching: finT >= 0.3 && finT < 0.78,
          recoil: finFire ? 0.72 : 0,
        });
        this.battleMuzzleKael.visible = finFire;
        this.battleMuzzleKael.position.set(-1.1, 1.05, kz - 0.85);
        this.battleMuzzleKael.scale.setScalar(1.35 + Math.random() * 0.8);
      }

      // Background El Gato strafing fast & launching Grok / Claude orbs!
      this.battleBgElGato.root.position.set(3.8 + Math.sin(t * 3.8) * 0.85, Math.abs(Math.sin(t * 7.6)) * 0.14, -4.4 + Math.cos(t * 2.4) * 0.5);
      const orbKick = Math.sin(t * 13.1) > 0.7 ? 0.24 : 0;
      this.battleBgElGato.rightShoulder.rotation.set(-1.48 - orbKick, -0.18, 0.14);
      this.battleBgElGato.rightElbow.rotation.set(-0.22 + orbKick * 0.5, 0, 0);
      this.battleBgElGato.leftShoulder.rotation.set(-0.78, 0.28, -0.22);

      // Enemy 1: fast evasion -> ballistic knockback + bounce physics knockdown at t=32.4s -> executed at t=36.6s!
      const e1HitWindow = t >= 29.2 && t < 32.4;
      const e1Down = t >= 32.4 && t < 36.8;
      const e1Dead = t >= 36.8;
      this.battleEnemy1.root.visible = !e1Dead;
      this.battleChest.group.visible = e1Dead;
      this.battleFinisherRing.visible = e1Down;
      if (!e1Down && !e1Dead) {
        const hitImpulse = e1HitWindow ? Math.max(0, Math.sin(t * 22)) * 0.28 : 0;
        const ex = -1.1 + Math.sin(t * 5.6) * 1.45;
        const ez = -9.6 - hitImpulse * 2.2;
        this.battleEnemy1.root.position.set(ex, 0, ez);
        this.battleEnemy1.root.rotation.set(-hitImpulse * 0.55, Math.sin(t * 3.2) * 0.35, hitImpulse * 0.32);
        const e1Fire = Math.sin(t * 38 + 1.2) > 0.45;
        animateCharacterRig(this.battleEnemy1, t, 6.2, { hasWeapon: true, aiming: true, recoil: e1Fire ? 0.45 : 0 });
        this.battleMuzzleE1.visible = e1Fire;
        this.battleMuzzleE1.position.set(ex, 1.32, ez + 0.85);
        this.battleMuzzleE1.scale.setScalar(0.75 + Math.random() * 0.65);
      } else if (e1Down) {
        // Real ballistic knockback arc with gravity bounce!
        const kd = t - 32.4;
        const slideP = easeOutCubic(clamp01(kd / 0.85));
        const bounceH =
          kd < 0.45
            ? Math.sin((kd / 0.45) * Math.PI) * 1.15
            : kd < 0.72
            ? Math.sin(((kd - 0.45) / 0.27) * Math.PI) * 0.32
            : 0;
        this.battleEnemy1.root.position.set(-1.1, bounceH, THREE.MathUtils.lerp(-9.6, -10.8, slideP));
        this.battleEnemy1.root.rotation.set(
          kd < 0.45 ? -kd * 2.6 : 0,
          kd < 0.45 ? kd * 1.8 : 0,
          0
        );
        animateCharacterRig(this.battleEnemy1, t, 0, { downed: true });
        this.battleFinisherRing.scale.setScalar(1.0 + Math.sin(t * 16) * 0.2);
        this.battleMuzzleE1.visible = false;
      } else {
        this.battleChest.floatingRings.rotation.y = t * 3.2;
        this.battleChest.glowCore.rotation.y = t * 3.6;
        this.battleMuzzleE1.visible = false;
      }

      // Enemy 2 sprints & dodges fast with hit recoil!
      const e2x = 2.4 + Math.cos(t * 4.9) * 1.9;
      const e2y = Math.abs(Math.sin(t * 4.9)) > 0.85 ? 0.65 : 0;
      const e2Fire = Math.sin(t * 33 + 2.5) > 0.52;
      this.battleEnemy2.root.position.set(e2x, e2y, -13.2 + Math.sin(t * 3.4) * 1.1);
      this.battleEnemy2.root.rotation.set(0.08, Math.sin(t * 4.9) * -0.45, Math.sin(t * 4.9) * 0.16);
      animateCharacterRig(this.battleEnemy2, t, 6.8, { hasWeapon: true, aiming: true, recoil: e2Fire ? 0.42 : 0 });
      this.battleMuzzleE2.visible = e2Fire;
      this.battleMuzzleE2.position.set(e2x, e2y + 1.32, this.battleEnemy2.root.position.z + 0.85);
      this.battleMuzzleE2.scale.setScalar(0.7 + Math.random() * 0.7);

      // Rapid tracers
      this.battleTracers.forEach((tr) => {
        const td = t - tr.trigger;
        if (td >= 0 && td <= tr.dur) {
          tr.mesh.visible = true;
          tr.mesh.position.lerpVectors(tr.start, tr.end, td / tr.dur);
          tr.mesh.lookAt(tr.end);
        } else {
          tr.mesh.visible = false;
        }
      });

      // Physics spark/debris trajectories (gravity g = 14 m/s²)
      this.battleSparks.forEach((sp) => {
        const sd = t - sp.trigger;
        if (sd >= 0 && sd <= sp.dur) {
          sp.mesh.visible = true;
          const x = sp.origin.x + sp.vel.x * sd;
          const y = Math.max(0.06, sp.origin.y + sp.vel.y * sd - 7.0 * sd * sd);
          const z = sp.origin.z + sp.vel.z * sd;
          sp.mesh.position.set(x, y, z);
          sp.mesh.rotation.set(sd * 14, sd * 11, sd * 9);
          sp.mesh.scale.setScalar(Math.max(0.1, 1 - sd / sp.dur));
        } else {
          sp.mesh.visible = false;
        }
      });

      // Fast Grok & Claude orbs fired by El Gato in background
      this.battleOrbs.forEach((orb) => {
        const od = t - orb.trigger;
        if (od >= 0 && od <= orb.dur) {
          const p = od / orb.dur;
          orb.mesh.visible = true;
          orb.mesh.position.lerpVectors(orb.start, orb.end, p);
          orb.mesh.position.y += Math.sin(p * Math.PI) * 1.15;
          orb.mesh.rotation.y = od * 14;
        } else {
          orb.mesh.visible = false;
        }
      });

      // Explosive finish blast (tighter timing!)
      if (t >= 36.6 && t <= 38.0) {
        const ep = (t - 36.6) / 1.4;
        this.battleExplosion.visible = true;
        this.battleExplosion.scale.setScalar(0.8 + ep * 5.2);
        (this.battleExplosion.material as THREE.MeshBasicMaterial).opacity = (1 - ep) * 0.94;
      } else {
        this.battleExplosion.visible = false;
      }

      // Fast handheld action camera with punchy shake & Finisher whip-orbit!
      const shkX = Math.sin(t * 62) * (isFinisher ? 0.11 : 0.065);
      const shkY = Math.cos(t * 53) * (isFinisher ? 0.08 : 0.045);
      if (isFinisher) {
        const orbAng = finT * 2.15;
        _camPos.set(-1.1 + Math.sin(orbAng) * 3.0 + shkX, 1.38 + shkY, -10.2 + Math.cos(orbAng) * 3.0);
        _camLook.set(-1.1, 0.92, -10.55);
      } else {
        const sway = Math.sin(bt * 1.9) * 1.8;
        _camPos.set(0.4 + sway + shkX, 2.0 + shkY, 3.2 - bt * 0.58);
        _camLook.set(0.55, 1.25, -10.4);
      }
    }

    if (inStunt) {
      const st = t - T_BATTLE_END; // 0..8.5s
      this.scene.background = new THREE.Color(0x0ea5e9);
      (this.scene.fog as THREE.FogExp2).color.setHex(0xbae6fd);
      (this.scene.fog as THREE.FogExp2).density = 0.011;

      const onWater = st >= 4.2;

      // Toggle land ramp vs. tropical animated water bay
      this.stuntGroundFloor.visible = !onWater;
      this.stuntTrack.visible = !onWater;
      this.stuntRamp.visible = !onWater;
      this.stuntLip.visible = !onWater;
      this.stuntWater.visible = onWater;
      this.stuntIslandLeft.visible = onWater;
      this.stuntIslandRight.visible = onWater;

      if (!onWater) {
        // STATIONARY low-angle camera looking up at ramp while JEEP flies straight OVER IT!
        const p = clamp01(st / 3.9);
        const z = THREE.MathUtils.lerp(-28, 12, p);
        let y = 0;
        let pitch = 0;
        if (z < -14) {
          y = 0;
          pitch = 0;
        } else if (z < -6.9) {
          const rp = (z + 14) / 7.1;
          y = rp * 2.55;
          pitch = -0.34;
        } else {
          // Huge cinematic airborne arc soaring RIGHT over the stationary camera (at z = 2.8, y = 0.92)!
          const ap = clamp01((z + 6.9) / 17.5);
          y = 2.55 + Math.sin(ap * Math.PI) * 5.2 - ap * 1.6;
          pitch = THREE.MathUtils.lerp(-0.34, 0.25, ap);
        }
        this.stuntJeep.group.visible = true;
        this.stuntJeep.group.position.set(0, y, z);
        this.stuntJeep.group.rotation.set(pitch, 0, 0);
        this.stuntJeep.wheels.forEach((w) => {
          w.rotation.x += 0.44;
        });

        this.stuntDust.forEach((d, idx) => {
          d.visible = z > -15 && z < 4;
          d.position.set((idx % 2 === 0 ? -1.1 : 1.1) + Math.sin(idx) * 0.4, 0.4 + idx * 0.14, -7.2 - idx * 0.5);
          d.scale.setScalar(0.8 + (idx % 3) * 0.4);
        });

        this.stuntJetpackRig.root.visible = false;
        this.stuntSurfboard.visible = false;
        this.stuntSurfboard2.visible = false;
        this.stuntWake1.visible = false;
        this.stuntWake2.visible = false;
        this.stuntSplashes.forEach((s) => (s.mesh.visible = false));

        // Completely stationary low-angle camera under the airborne Jeep!
        _camPos.set(0.15, 0.92, 2.8);
        _camLook.set(0, 2.25 + (z > -6 ? Math.max(0, y - 2.0) * 0.45 : 0), z < 2 ? -6 : -1.0);
      } else {
        // Part 2: Surfboards carving ON REAL ANIMATED WATER + Spray Splashes + Jetpack skim!
        const wt = st - 4.2; // 0..4.3s
        this.stuntJeep.group.visible = false;
        this.stuntDust.forEach((d) => (d.visible = false));

        // Animate ocean GLSL shader in Ultra quality
        updateWaterMeshUniforms(this.stuntWater, t * 1.45, true);

        // Surfboard 1 (Cyan) carving fast S-curve across the water toward camera
        const b1x = -1.6 + Math.sin(wt * 3.1) * 2.2;
        const b1z = THREE.MathUtils.lerp(-14.0, 2.4, wt / 4.3);
        const b1y = sampleWaterWaveHeight(b1x, b1z, t * 1.45, 0.22) + 0.08;
        const b1vx = Math.cos(wt * 3.1) * 2.2;
        this.stuntSurfboard.visible = true;
        this.stuntSurfboard.position.set(b1x, b1y, b1z);
        this.stuntSurfboard.rotation.set(
          -0.08 + Math.sin(t * 5.2) * 0.05,
          Math.atan2(b1vx * 0.32, 1),
          -b1vx * 0.14
        );
        animateCharacterRig(this.stuntSurferRig, t, 0, { crouching: true });

        // Surfboard 2 (Amber) slicing across the waves on the opposite side
        const b2x = 2.1 - Math.sin(wt * 2.7 + 0.8) * 1.9;
        const b2z = THREE.MathUtils.lerp(-17.5, -0.4, wt / 4.3);
        const b2y = sampleWaterWaveHeight(b2x, b2z, t * 1.45, 0.22) + 0.08;
        const b2vx = -Math.cos(wt * 2.7 + 0.8) * 1.9;
        this.stuntSurfboard2.visible = true;
        this.stuntSurfboard2.position.set(b2x, b2y, b2z);
        this.stuntSurfboard2.rotation.set(
          -0.07 + Math.cos(t * 4.8) * 0.05,
          Math.atan2(b2vx * 0.3, 1),
          -b2vx * 0.14
        );
        animateCharacterRig(this.stuntSurferRig2, t, 0, { crouching: true });

        // Trailing white foam wakes flush on wave surface
        this.stuntWake1.visible = true;
        this.stuntWake1.position.set(b1x - b1vx * 0.2, b1y - 0.03, b1z - 2.6);
        this.stuntWake1.rotation.z = -b1vx * 0.08;
        this.stuntWake1.scale.set(1.0 + Math.sin(t * 14) * 0.15, 1, 1);

        this.stuntWake2.visible = true;
        this.stuntWake2.position.set(b2x - b2vx * 0.2, b2y - 0.03, b2z - 2.6);
        this.stuntWake2.rotation.z = -b2vx * 0.08;
        this.stuntWake2.scale.set(0.95 + Math.cos(t * 13) * 0.15, 1, 1);

        // Physics water spray droplets splashing up behind both boards!
        this.stuntSplashes.forEach((sp) => {
          const cyc = (wt * 2.4 + sp.phase) % 1;
          const bx = sp.board === 1 ? b1x : b2x;
          const by = sp.board === 1 ? b1y : b2y;
          const bz = sp.board === 1 ? b1z : b2z;
          sp.mesh.visible = true;
          sp.mesh.position.set(
            bx + sp.spread * (0.6 + cyc * 2.2),
            by + Math.sin(cyc * Math.PI) * sp.lift,
            bz - 0.9 - cyc * 2.4
          );
          sp.mesh.scale.setScalar(Math.max(0.2, (1 - cyc) * 1.4));
        });

        // Jetpack flyer skimming rapidly above the waves!
        this.stuntJetpackRig.root.visible = true;
        this.stuntJetpackRig.root.position.set(
          THREE.MathUtils.lerp(-5.8, 5.2, wt / 4.3),
          3.1 + Math.sin(wt * 3.8) * 0.55,
          -4.5 + Math.cos(wt * 2.2) * 1.4
        );
        this.stuntJetpackRig.root.rotation.set(0.35, Math.PI * 0.45, -0.18);
        animateCharacterRig(this.stuntJetpackRig, t, 0, { hasJetpack: true, jetpackThrusting: true });

        // Dynamic low water-skimming tracking camera!
        _camPos.set(Math.sin(wt * 1.4) * 1.2, 1.55 + Math.sin(wt * 2.6) * 0.12, 6.2 - wt * 0.65);
        _camLook.set(0, 0.95, b1z - 2.2);
      }
    }

    if (inUlt) {
      const ut = t - T_STUNT_END; // 0..7.5s
      this.scene.background = new THREE.Color(0x0c0f1d);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x0c0f1d);
      (this.scene.fog as THREE.FogExp2).density = 0.032;

      // Fury Power-Up Emote (inspired by classic anime awakening!)
      const shake = Math.sin(ut * 52) * 0.04;
      this.ultElGato.root.position.set(shake, 0, 0);
      this.ultElGato.torso.rotation.set(-0.22 + Math.sin(ut * 18) * 0.05, 0, 0);
      this.ultElGato.head.rotation.set(-0.34, 0, 0);
      this.ultElGato.leftBrow.rotation.z = -0.52;
      this.ultElGato.rightBrow.rotation.z = 0.52;
      this.ultElGato.leftBrow.position.y = 0.226;
      this.ultElGato.rightBrow.position.y = 0.226;
      this.ultElGato.jaw.position.y = 0.025;
      this.ultElGato.mouthInterior.scale.y = 3.8;
      this.ultElGato.smilePlane.visible = false;
      this.ultElGato.mouthInterior.visible = true;
      // Clenched fists flexed outward screaming!
      this.ultElGato.leftShoulder.rotation.set(-0.35, 0.15, -0.78);
      this.ultElGato.leftElbow.rotation.set(-1.15, 0, 0.2);
      this.ultElGato.rightShoulder.rotation.set(-0.35, -0.15, 0.78);
      this.ultElGato.rightElbow.rotation.set(-1.15, 0, -0.2);

      // Blazing Aura surge & shockwave rings
      const surge = 0.9 + Math.sin(ut * 24) * 0.18;
      this.ultAuraInner.scale.set(surge, 1.0 + ut * 0.08, surge);
      this.ultAuraOuter.scale.set(surge * 1.05, 1.05, surge * 1.05);
      this.ultAuraInner.rotation.y = ut * 5.0;
      this.ultAuraOuter.rotation.y = -ut * 3.8;
      this.ultShockRing.scale.setScalar(1 + ((ut * 1.4) % 4.5));
      (this.ultShockRing.material as THREE.MeshBasicMaterial).opacity = 1 - ((ut * 1.4) % 4.5) / 4.5;

      const count = this.ultSparkPos.length / 3;
      for (let i = 0; i < count; i++) {
        this.ultSparkPos[i * 3 + 1] = (this.ultSparkPos[i * 3 + 1] + 0.16) % 4.5;
      }
      this.ultSparks.geometry.attributes.position.needsUpdate = true;

      _camPos.set(Math.sin(ut * 2.1) * 0.65 + shake, 1.45, 3.6 - smoothstep(0, 3, ut) * 0.7);
      _camLook.set(0, 1.28, 0);
    }

    if (inCmd) {
      const ct = t - T_ULT_END; // 0..7.5s
      this.scene.background = new THREE.Color(0x040b08);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x040b08);
      (this.scene.fog as THREE.FogExp2).density = 0.04;

      const done = ct >= 4.2;
      if (!done) {
        // Kael typing/programming intently inside transparent CMD
        this.cmdKael.root.position.set(0, 0, 0);
        animateCharacterRig(this.cmdKael, ct, 0, { aimPitch: 0.1 });
        this.cmdKael.leftArm.rotation.set(-0.95 + Math.sin(ct * 16) * 0.08, 0, -0.2);
        this.cmdKael.rightArm.rotation.set(-0.95 + Math.cos(ct * 16) * 0.08, 0, 0.2);
      } else {
        // Joyful "YAY! 100%" jump throwing both arms straight up!
        const jt = ct - 4.2;
        const jumpArc = Math.abs(Math.sin(jt * 3.8)) * 1.15;
        this.cmdKael.root.position.set(0, jumpArc, 0);
        animateCharacterRig(this.cmdKael, ct, 0, { aimPitch: -0.15 });
        this.cmdKael.leftArm.rotation.set(-2.75, 0, -0.35);
        this.cmdKael.rightArm.rotation.set(-2.75, 0, 0.35);
      }

      _camPos.set(0, 1.55, 3.8);
      _camLook.set(0, 1.32, 0);
    }

    if (inSmile) {
      const st = t - T_CMD_END;
      this.scene.background = new THREE.Color(0x160a0c);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x160a0c);
      (this.scene.fog as THREE.FogExp2).density = 0.045;
      animateCharacterRig(this.smileKael, st, 0, { aimPitch: 0, headLookYaw: 0 });
      this.smileKael.bodyPivot.rotation.set(0, 0, 0);
      this.smileKael.head.rotation.set(-0.04, Math.sin(st * 0.9) * 0.06, -0.02);
      const count = this.smileEmberPos.length / 3;
      for (let i = 0; i < count; i++) {
        this.smileEmberPos[i * 3 + 1] = (this.smileEmberPos[i * 3 + 1] + 0.015) % 4;
      }
      this.smileEmbers.geometry.attributes.position.needsUpdate = true;
      _camPos.set(0, 1.56, THREE.MathUtils.lerp(1.68, 1.14, smoothstep(0, 6.5, st)));
      _camLook.set(0, 1.5, 0);
    }

    if (inFinale) {
      const ft = t - T_SMILE_END;
      this.scene.background = new THREE.Color(0x09060d);
      (this.scene.fog as THREE.FogExp2).color.setHex(0x09060d);
      (this.scene.fog as THREE.FogExp2).density = 0.038;
      this.finaleSquad.forEach((s, i) => animateCharacterRig(s.rig, t + i, 0, { aimPitch: 0 }));
      this.animateElGatoThumbsUp(this.finaleElGato, ft, 0.05);
      const count = this.finaleEmberPos.length / 3;
      for (let i = 0; i < count; i++) {
        this.finaleEmberPos[i * 3 + 1] = (this.finaleEmberPos[i * 3 + 1] + 0.025) % 8;
      }
      this.finaleEmbers.geometry.attributes.position.needsUpdate = true;
      _camPos.set(Math.sin(ft * 0.25) * 0.6, 1.25, 5.8 - smoothstep(0, 7, ft) * 0.7);
      _camLook.set(0, 1.18, 0);
    }

    this.camera.position.copy(_camPos);
    this.camera.lookAt(_camLook);
    this.renderer.render(this.scene, this.camera);
    this.compositeOverlay(this.currentTime);
  }

  private compositeOverlay(t: number) {
    const ctx = this.ctx2d;
    const W = this.videoW;
    const H = this.videoH;

    ctx.clearRect(0, 0, W, H);
    if (t >= T_MEME_END && t < T_DIVE_END) {
      const sat = smoothstep(1.8, 6.8, t - T_MEME_END);
      const bright = 0.26 + 0.74 * smoothstep(0.2, 3.6, t - T_MEME_END);
      ctx.save();
      ctx.filter = `saturate(${Math.round(sat * 100)}%) brightness(${Math.round(bright * 100)}%)`;
      ctx.drawImage(this.renderer.domElement, 0, 0, W, H);
      ctx.restore();
    } else {
      ctx.drawImage(this.renderer.domElement, 0, 0, W, H);
    }

    ctx.save();
    ctx.scale(W / 1920, H / 1080);

    // Subtle cinema vignette
    const vig = ctx.createRadialGradient(960, 540, 320, 960, 540, 1280);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.46)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, 1920, 1080);

    // ACT I: Legal Warning
    if (t < T_LEGAL_END) {
      const remain = Math.max(0, Math.ceil(T_LEGAL_END - t));
      const scrim = ctx.createLinearGradient(0, 0, 1280, 0);
      scrim.addColorStop(0, 'rgba(5,8,15,0.96)');
      scrim.addColorStop(0.75, 'rgba(5,8,15,0.88)');
      scrim.addColorStop(1, 'rgba(5,8,15,0)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, 1340, 1080);

      ctx.fillStyle = 'rgba(245,158,11,0.18)';
      drawRoundedRect(ctx, 84, 86, 470, 52, 12);
      ctx.fill();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.font = '900 22px sans-serif';
      ctx.fillText(`AVISO LEGAL · TEMPO DE LEITURA: ${remain}s`, 110, 120);

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 54px sans-serif';
      ctx.fillText('ADVERTÊNCIA & HOMENAGEM', 84, 212);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(84, 232, 340, 5);

      const paragraphs = [
        'Este trailer apresenta uma nova skin 3D em caráter de PARÓDIA E HOMENAGEM ao criador El Gato, feita com muito carinho pela GR Games.',
        'Por favor, NÃO aplique strike ou processo judicial. Conteúdo de fã, sem fins lucrativos e aberto para remoção imediata se solicitado.',
        'Trilha de batalha, efeitos sonoros e animações 3D originais produzidos pela GR Games.',
      ];
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 29px sans-serif';
      let cy = 304;
      paragraphs.forEach((p) => {
        wrapLines(ctx, p, 930).forEach((ln) => {
          ctx.fillText(ln, 84, cy);
          cy += 42;
        });
        cy += 28;
      });

      ctx.textAlign = 'center';
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '900 24px sans-serif';
      ctx.fillText('NOVA SKIN · EL GATO', 1435, 920);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 18px sans-serif';
      ctx.fillText('Fone Branco Ciano · Feita pela GR Games', 1435, 952);
      ctx.textAlign = 'left';

      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(0, 1068, 1920, 12);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, 1068, 1920 * clamp01(t / T_LEGAL_END), 12);
    }

    // ACT II: ShareX 28 GB Echo + Fade Black
    if (t >= T_LEGAL_END && t < T_MEME_END) {
      const mt = t - T_LEGAL_END;
      if (this.showSubtitles && mt < 3.9) {
        ctx.fillStyle = 'rgba(9,10,16,0.88)';
        drawRoundedRect(ctx, 290, 910, 1340, 88, 16);
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText('"Só que a build travou... o ShareX tá comendo 28 GIGAS..."', 960, 966);
      }
      if (mt >= 3.0) {
        const et = mt - 3.0;
        ctx.textAlign = 'center';
        for (let e = 0; e < 4; e++) {
          const delay = e * 0.4;
          if (et > delay) {
            const p = clamp01((et - delay) / 1.8);
            ctx.globalAlpha = (1 - p) * (e === 0 ? 0.95 : 0.6);
            ctx.font = `italic 900 ${Math.round(145 - e * 24 + p * 36)}px sans-serif`;
            ctx.fillStyle = e === 0 ? '#ef4444' : '#fbbf24';
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 8;
            ctx.strokeText('GIGAS...', 960, 490 + e * 68);
            ctx.fillText('GIGAS...', 960, 490 + e * 68);
          }
        }
        ctx.globalAlpha = 1;
      }
      const fadeBlack = smoothstep(4.2, 6.85, mt);
      if (fadeBlack > 0) {
        ctx.fillStyle = `rgba(0,0,0,${fadeBlack})`;
        ctx.fillRect(0, 0, 1920, 1080);
      }
    }

    // ACT IV: Shootout & Finisher banners
    if (t >= T_DIVE_END && t < T_BATTLE_END) {
      if (t >= 32.4 && t < 34.0) {
        ctx.textAlign = 'center';
        ctx.font = 'italic 900 68px sans-serif';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 9;
        ctx.fillStyle = '#facc15';
        ctx.strokeText('DERRUBADO!', 960, 220);
        ctx.fillText('DERRUBADO!', 960, 220);
      }
      if (t >= 34.0 && t < 38.6) {
        ctx.textAlign = 'center';
        ctx.font = 'italic 900 78px sans-serif';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 10;
        ctx.fillStyle = '#ef4444';
        ctx.strokeText('FINALIZAÇÃO!', 960, 225);
        ctx.fillText('FINALIZAÇÃO!', 960, 225);
      }
      if (this.showSubtitles) {
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(9,10,16,0.78)';
        drawRoundedRect(ctx, 50, 62, 470, 50, 10);
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.font = '900 21px sans-serif';
        ctx.fillText('EL GATO: BOLINHAS GROK & CLAUDE', 70, 95);
      }
    }

    // ACT V: Jeep / Jetpacks / Surfboards title
    if (t >= T_BATTLE_END && t < T_STUNT_END && this.showSubtitles) {
      const st = t - T_BATTLE_END;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#facc15';
      ctx.font = 'italic 900 54px sans-serif';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 7;
      const lbl = st < 4.2 ? 'SALTO DO JEEP 3D!' : 'PRANCHAS NA ÁGUA & JETPACK!';
      ctx.strokeText(lbl, 960, 130);
      ctx.fillText(lbl, 960, 130);
      ctx.textAlign = 'left';
    }

    // ACT VI: El Gato ULT "CLAUDEEEEEE!"
    if (t >= T_STUNT_END && t < T_ULT_END) {
      const ut = t - T_STUNT_END;
      const pulse = 1 + Math.sin(ut * 28) * 0.08;
      ctx.save();
      ctx.translate(960, 185);
      ctx.scale(pulse, pulse);
      ctx.textAlign = 'center';
      ctx.font = 'italic 900 108px sans-serif';
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 12;
      ctx.fillStyle = '#facc15';
      ctx.strokeText('CRAUDEEEEEE!!', 0, 0);
      ctx.fillText('CRAUDEEEEEE!!', 0, 0);
      ctx.font = '800 28px sans-serif';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('ULTIMATE · EMOTE DE FÚRIA', 0, 48);
      ctx.restore();
    }

    // ACT VII: Translucent Hacker CMD overlay over Kael -> "YAY! 100%" jump!
    if (t >= T_ULT_END && t < T_CMD_END) {
      const ct = t - T_ULT_END;
      const pct = Math.min(100, Math.round(clamp01(ct / 4.2) * 100));
      const done = ct >= 4.2;

      ctx.save();
      ctx.fillStyle = 'rgba(2, 16, 10, 0.56)';
      drawRoundedRect(ctx, 180, 110, 1560, 860, 18);
      ctx.fill();
      ctx.strokeStyle = done ? '#facc15' : '#4ade80';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = done ? 'rgba(250,204,21,0.2)' : 'rgba(74,222,128,0.18)';
      ctx.fillRect(180, 110, 1560, 52);
      ctx.fillStyle = done ? '#facc15' : '#4ade80';
      ctx.font = 'bold 22px monospace';
      ctx.fillText('C:\\GR_GAMES\\FIRESTORM> build_kael_skin.exe', 210, 144);

      const logs = [
        '[OK] Inicializando motor 3D GR Games...',
        '[OK] Carregando malha Kael_LaminaCarmesim.glb...',
        '[OK] Aplicando shader de sorriso cinematográfico...',
        '[OK] Compilando áudio e física das armas...',
        `[..] Progresso de compilação: ${pct}%`,
        done ? '[SUCESSO] BUILD 100% CONCLUÍDA!' : '[..] Otimizando texturas 1080p...',
      ];
      ctx.font = 'bold 24px monospace';
      ctx.fillStyle = '#86efac';
      logs.forEach((ln, idx) => {
        if (ct > idx * 0.62) {
          ctx.fillText(ln, 218, 222 + idx * 46);
        }
      });

      // Big Progress Bar
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      drawRoundedRect(ctx, 218, 860, 1484, 58, 12);
      ctx.fill();
      ctx.fillStyle = done ? '#facc15' : '#22c55e';
      drawRoundedRect(ctx, 224, 866, 1472 * (pct / 100), 46, 10);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#05080f';
      ctx.font = '900 32px monospace';
      ctx.fillText(done ? '100% · YAY!!' : `${pct}%`, 960, 900);

      if (done) {
        ctx.fillStyle = '#facc15';
        ctx.font = 'italic 900 96px sans-serif';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 10;
        ctx.strokeText('YAY!! 100%', 960, 290);
        ctx.fillText('YAY!! 100%', 960, 290);
      }
      ctx.restore();
    }

    // ACT VIII: Kael Smile + BOTH top-left & top-right KAEL cards
    if (t >= T_CMD_END && t < T_SMILE_END) {
      const st = t - T_CMD_END;
      const enter = easeOutBack(clamp01(st / 0.65));
      const exit = 1 - smoothstep(5.7, 6.5, st);
      ctx.globalAlpha = exit;

      ctx.save();
      ctx.translate(-360 + 440 * enter, 88);
      ctx.fillStyle = 'rgba(15,10,12,0.88)';
      drawRoundedRect(ctx, 0, 0, 430, 185, 16);
      ctx.fill();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#fca5a5';
      ctx.font = '700 18px sans-serif';
      ctx.fillText('PROTAGONISTA · LÂMINA CARMESIM', 26, 58);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'italic 900 84px sans-serif';
      ctx.fillText('KAEL', 22, 142);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 17px monospace';
      ctx.fillText('PRECISÃO · VELOCIDADE · CAPA', 26, 170);
      ctx.restore();

      ctx.save();
      ctx.translate(1920 + 360 - 870 * enter, 88);
      ctx.fillStyle = 'rgba(15,10,12,0.88)';
      drawRoundedRect(ctx, 0, 0, 430, 185, 16);
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fde68a';
      ctx.font = '700 18px sans-serif';
      ctx.fillText('FIRESTORM ROYALE · GR GAMES', 404, 58);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'italic 900 84px sans-serif';
      ctx.fillText('KAEL', 408, 142);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 17px monospace';
      ctx.fillText('FÚRIA BUSHIDO · RECARGA +25%', 404, 170);
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // ACT IX: Finale
    if (t >= T_SMILE_END) {
      const enter = easeOutBack(clamp01((t - T_SMILE_END) / 0.6));
      ctx.save();
      ctx.translate(960, 235);
      ctx.scale(enter, enter);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fbbf24';
      ctx.font = '800 26px sans-serif';
      ctx.fillText('GR GAMES · HOMENAGEM & PARÓDIA 3D', 0, -56);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'italic 900 112px sans-serif';
      ctx.shadowColor = 'rgba(245,158,11,0.7)';
      ctx.shadowBlur = 32;
      ctx.fillText('FIRESTORM ROYALE', 0, 42);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('NOVA SKIN EL GATO · JOGUE AGORA GRÁTIS', 0, 102);
      ctx.restore();
    }

    ctx.fillStyle = '#050508';
    ctx.fillRect(0, 0, 1920, 26);
    ctx.fillRect(0, 1054, 1920, 26);
    ctx.restore();
  }

  // --- AUDIO ENGINE: Real Clip Snippets + Original Battle Music ---
  private ensureAudio() {
    if (this.audioCtx) {
      if (this.audioCtx.state === 'suspended') void this.audioCtx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;

    const ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = this.isMuted ? 0 : 0.9;
    const dest = ctx.createMediaStreamDestination();
    master.connect(ctx.destination);
    master.connect(dest);

    // Feedback Echo Delay Bus for "GIGAS... gigas..." AND "CRAUDEEEEEE!"
    const echoIn = ctx.createGain();
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.34;
    const fb = ctx.createGain();
    fb.gain.value = 0.56;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2100;
    echoIn.connect(master);
    echoIn.connect(delay);
    delay.connect(lp);
    lp.connect(fb);
    fb.connect(delay);
    lp.connect(master);

    // Route real meme clip audio through Dry + Echo buses so it records cleanly!
    if (this.clipEl && !this.clipSourceNode) {
      try {
        const src = ctx.createMediaElementSource(this.clipEl);
        const dry = ctx.createGain();
        const wet = ctx.createGain();
        dry.gain.value = 1.0;
        wet.gain.value = 0.0;
        src.connect(dry);
        dry.connect(master);
        src.connect(wet);
        wet.connect(echoIn);
        this.clipSourceNode = src;
        this.clipDryGain = dry;
        this.clipEchoGain = wet;
      } catch {
        // ignore if unsupported
      }
    }

    const len = Math.floor(ctx.sampleRate * 1.2);
    const nbuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = nbuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this.audioCtx = ctx;
    this.masterGain = master;
    this.echoBus = echoIn;
    this.mediaAudioDest = dest;
    this.noiseBuffer = nbuf;
  }

  private playOnce(id: string, fn: () => void) {
    if (this.triggeredSfx.has(id)) return;
    this.triggeredSfx.add(id);
    fn();
  }

  private syncClipSnippet(t: number) {
    if (!this.clipEl || !this.clipReady || !this.audioCtx) return;

    // Snippet 1: ShareX 28 GB line (0.0s -> 3.85s of uploaded clip) during Act II
    if (t >= T_LEGAL_END + 0.15 && t < T_MEME_END - 0.35) {
      const mt = t - (T_LEGAL_END + 0.15);
      if (mt <= 4.1) {
        if (this.clipMode !== 'meme') {
          this.clipMode = 'meme';
          this.clipEl.currentTime = Math.max(0, mt);
          void this.clipEl.play().catch(() => {});
        }
        // Enable dramatic delay echo on "GIGAS..."!
        if (this.clipEchoGain && this.clipDryGain) {
          this.clipEchoGain.gain.setTargetAtTime(mt >= 2.7 ? 0.95 : 0.05, this.audioCtx.currentTime, 0.04);
          this.clipDryGain.gain.setTargetAtTime(mt >= 3.9 ? 0.0 : 1.0, this.audioCtx.currentTime, 0.08);
        }
      } else if (this.clipMode === 'meme') {
        this.clipEl.pause();
        this.clipMode = 'none';
      }
      return;
    }

    // Snippet 2: ONLY "CLAUDEEEEEEE!!" (69.68s -> ~70.85s of uploaded clip) during Act VI ULT!
    if (t >= T_STUNT_END + 0.2 && t < T_STUNT_END + 1.4) {
      if (this.clipMode !== 'ult') {
        this.clipMode = 'ult';
        this.clipEl.currentTime = 69.68;
        if (this.clipDryGain && this.clipEchoGain) {
          this.clipDryGain.gain.setTargetAtTime(1.18, this.audioCtx.currentTime, 0.02);
          this.clipEchoGain.gain.setTargetAtTime(0.85, this.audioCtx.currentTime, 0.05);
        }
        void this.clipEl.play().catch(() => {});
      }
      return;
    }

    if (this.clipMode !== 'none') {
      this.clipEl.pause();
      this.clipMode = 'none';
      if (this.clipEchoGain) this.clipEchoGain.gain.setTargetAtTime(0, this.audioCtx.currentTime, 0.05);
    }
  }

  private triggerAudio(t: number) {
    if (!this.audioCtx || !this.masterGain) return;
    this.syncClipSnippet(t);

    if (t >= T_MEME_END + 0.8 && t < T_DIVE_END) {
      this.playOnce('bus_synth', () => this.playRecedingBusSynth());
    }

    // Intense faster driving battle soundtrack during shootout + stunt!
    if (t >= T_DIVE_END && t < T_STUNT_END) {
      const beat = Math.floor((t - T_DIVE_END) * 5.8);
      if (beat !== this.lastBeatIdx) {
        this.lastBeatIdx = beat;
        this.playBattleMusicStep(beat);
      }
      this.battleTracers.forEach((tr, i) => {
        if (t >= tr.trigger && t < tr.trigger + 0.14) this.playOnce(`bt_${i}`, () => this.playGunshot(i % 4 === 0));
      });
      this.battleOrbs.forEach((orb, i) => {
        if (t >= orb.trigger && t < orb.trigger + 0.14) this.playOnce(`orb_${i}`, () => this.playOrbZap(i % 2 === 1));
      });
      if (t >= 32.4) this.playOnce('kd_hit', () => this.playBoomHit(78));
      if (t >= 34.0) this.playOnce('fin_hit', () => this.playBoomHit(60));
      if (t >= 36.6) this.playOnce('fin_boom', () => this.playExplosion());
      if (t >= T_BATTLE_END + 0.9) this.playOnce('jeep_rev', () => this.playJeepJumpWhoosh());
    }

    if (t >= T_STUNT_END + 0.05) {
      this.playOnce('ult_power', () => this.playBoomHit(52));
    }

    if (t >= T_ULT_END + 4.2) {
      this.playOnce('cmd_yay', () => this.playVictoryChime());
    }

    if (t >= T_SMILE_END + 0.05) {
      this.playOnce('fin_logo', () => this.playBoomHit(48));
    }
  }

  private playBattleMusicStep(step: number) {
    if (!this.audioCtx || !this.masterGain) return;
    const now = this.audioCtx.currentTime;
    // Driving Kick on 0, 4, 6, 8...
    if (step % 4 === 0 || step % 8 === 6) {
      const k = this.audioCtx.createOscillator();
      const kg = this.audioCtx.createGain();
      k.type = 'sine';
      k.frequency.setValueAtTime(145, now);
      k.frequency.exponentialRampToValueAtTime(38, now + 0.14);
      kg.gain.setValueAtTime(0.32, now);
      kg.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      k.connect(kg);
      kg.connect(this.masterGain);
      k.start(now);
      k.stop(now + 0.18);
    }
    // Snare burst on backbeats
    if (step % 4 === 2 && this.noiseBuffer) {
      const s = this.audioCtx.createBufferSource();
      s.buffer = this.noiseBuffer;
      const hp = this.audioCtx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1400;
      const sg = this.audioCtx.createGain();
      sg.gain.setValueAtTime(0.18, now);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
      s.connect(hp);
      hp.connect(sg);
      sg.connect(this.masterGain);
      s.start(now);
      s.stop(now + 0.11);
    }
    // Aggressive synth bassline
    const bassNotes = [82.41, 82.41, 98, 110, 82.41, 123.47, 110, 98];
    const b = this.audioCtx.createOscillator();
    const lp = this.audioCtx.createBiquadFilter();
    const bg = this.audioCtx.createGain();
    b.type = 'sawtooth';
    b.frequency.setValueAtTime(bassNotes[step % bassNotes.length], now);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    bg.gain.setValueAtTime(0.13, now);
    bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    b.connect(lp);
    lp.connect(bg);
    bg.connect(this.masterGain);
    b.start(now);
    b.stop(now + 0.2);
  }

  private playOrbZap(isClaude: boolean) {
    if (!this.audioCtx || !this.masterGain) return;
    const now = this.audioCtx.currentTime;
    const o = this.audioCtx.createOscillator();
    const g = this.audioCtx.createGain();
    o.type = isClaude ? 'triangle' : 'square';
    o.frequency.setValueAtTime(isClaude ? 620 : 420, now);
    o.frequency.exponentialRampToValueAtTime(isClaude ? 1180 : 180, now + 0.14);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.16);
  }

  private playJeepJumpWhoosh() {
    if (!this.audioCtx || !this.masterGain) return;
    const now = this.audioCtx.currentTime;
    const o = this.audioCtx.createOscillator();
    const g = this.audioCtx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(75, now);
    o.frequency.exponentialRampToValueAtTime(210, now + 1.2);
    o.frequency.exponentialRampToValueAtTime(60, now + 2.4);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 1.1);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.5);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 2.6);
  }

  private playVictoryChime() {
    if (!this.audioCtx || !this.masterGain) return;
    const now = this.audioCtx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      if (!this.audioCtx || !this.masterGain) return;
      const o = this.audioCtx.createOscillator();
      const g = this.audioCtx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, now + i * 0.08);
      g.gain.setValueAtTime(0.18, now + i * 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.08 + 0.35);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now + i * 0.08);
      o.stop(now + i * 0.08 + 0.38);
    });
  }

  private playRecedingBusSynth() {
    if (!this.audioCtx || !this.masterGain) return;
    const now = this.audioCtx.currentTime;
    const lp = this.audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2200, now);
    lp.frequency.exponentialRampToValueAtTime(260, now + 6.8);
    const bg = this.audioCtx.createGain();
    bg.gain.setValueAtTime(0.24, now);
    bg.gain.exponentialRampToValueAtTime(0.0001, now + 7.0);
    lp.connect(bg);
    bg.connect(this.masterGain);
    [293.66, 349.23, 440, 392, 349.23, 293.66].forEach((n, i) => {
      if (!this.audioCtx) return;
      const o = this.audioCtx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(n, now + i * 0.42);
      o.connect(lp);
      o.start(now + i * 0.42);
      o.stop(now + i * 0.42 + 0.55);
    });
  }

  private playBoomHit(freq: number) {
    if (!this.audioCtx || !this.masterGain) return;
    const now = this.audioCtx.currentTime;
    const o = this.audioCtx.createOscillator();
    const g = this.audioCtx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq * 1.8, now);
    o.frequency.exponentialRampToValueAtTime(freq * 0.5, now + 0.7);
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.85);
  }

  private playGunshot(heavy: boolean) {
    if (!this.audioCtx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.audioCtx.currentTime;
    const src = this.audioCtx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.audioCtx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(heavy ? 620 : 1200, now);
    const g = this.audioCtx.createGain();
    g.gain.setValueAtTime(heavy ? 0.34 : 0.22, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (heavy ? 0.22 : 0.1));
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  private playExplosion() {
    if (!this.audioCtx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.audioCtx.currentTime;
    const src = this.audioCtx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    lp.frequency.exponentialRampToValueAtTime(75, now + 0.9);
    const g = this.audioCtx.createGain();
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 1.0);
  }

  private startRecordingCapture() {
    if (this.recordingState === 'recording') return;
    if (typeof MediaRecorder === 'undefined' || !this.compositorCanvas.captureStream) {
      this.recordingState = 'unsupported';
      this.emitTelemetry(true);
      return;
    }
    this.ensureAudio();
    try {
      const videoStream = this.compositorCanvas.captureStream(30);
      const tracks = [...videoStream.getVideoTracks()];
      if (this.mediaAudioDest) tracks.push(...this.mediaAudioDest.stream.getAudioTracks());
      const combined = new MediaStream(tracks);
      const candidates = [
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
      const mime = candidates.find((c) => MediaRecorder.isTypeSupported(c)) || '';
      this.videoMimeType = mime || 'video/webm';
      let rec: MediaRecorder;
      try {
        rec = new MediaRecorder(combined, mime ? { mimeType: mime, videoBitsPerSecond: this.videoW >= 1920 ? 12_000_000 : 4_500_000 } : undefined);
      } catch {
        this.videoMimeType = 'video/webm';
        rec = new MediaRecorder(videoStream);
      }
      this.recordedChunks = [];
      this.mediaRecorder = rec;
      this.recordingState = 'recording';
      this.recordingProgress = 0;
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) this.recordedChunks.push(ev.data);
      };
      rec.onstop = () => {
        if (this.disposed) return;
        const blob = new Blob(this.recordedChunks, { type: this.videoMimeType });
        if (this.videoBlobUrl) URL.revokeObjectURL(this.videoBlobUrl);
        this.videoBlobUrl = URL.createObjectURL(blob);
        this.recordingState = 'ready';
        this.recordingProgress = 100;
        const autoDl = this.pendingDownload;
        this.pendingDownload = false;
        this.emitTelemetry(true);
        if (autoDl) this.triggerFileDownload();
      };
      rec.start(200);
      this.emitTelemetry(true);
    } catch {
      this.recordingState = 'unsupported';
      this.emitTelemetry(true);
    }
  }

  private finishRecording() {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore stop errors
      }
    }
  }

  public triggerFileDownload(): boolean {
    if (!this.videoBlobUrl) return false;
    const ext = this.videoMimeType.includes('mp4') ? 'mp4' : 'webm';
    const a = document.createElement('a');
    a.href = this.videoBlobUrl;
    a.download = `gr-games-trailer-elgato-${this.videoH}p.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  }

  public requestHighResDownload() {
    if (this.videoBlobUrl && this.recordingState === 'ready') {
      this.triggerFileDownload();
      return;
    }
    this.pendingDownload = true;
    if (this.recordingState !== 'recording') this.restartAndRecord();
    else if (!this.isPlaying) void this.play(false);
  }

  public downloadHighResSnapshot(): void {
    this.compositorCanvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `gr-games-trailer-frame-${this.videoW}x${this.videoH}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      },
      'image/png',
      1.0
    );
  }

  public restartAndRecord() {
    this.currentTime = 0;
    this.lastBeatIdx = -1;
    this.clipMode = 'none';
    this.clipEl?.pause();
    this.triggeredSfx.clear();
    this.renderAtTime(0);
    this.startRecordingCapture();
    void this.play(false);
  }

  public async play(autoRecord = true) {
    this.ensureAudio();
    if (this.currentTime >= DURATION - 0.1) {
      this.currentTime = 0;
      this.lastBeatIdx = -1;
      this.clipMode = 'none';
      this.triggeredSfx.clear();
    }
    if (autoRecord && this.recordingState === 'idle' && this.currentTime < 0.25) {
      this.startRecordingCapture();
    }
    this.isPlaying = true;
    this.lastTickMs = performance.now();
    this.emitTelemetry(true);
  }

  public pause() {
    this.isPlaying = false;
    this.clipEl?.pause();
    this.clipMode = 'none';
    this.emitTelemetry(true);
  }

  public togglePlayPause() {
    if (this.isPlaying) this.pause();
    else void this.play(true);
  }

  public restart() {
    this.currentTime = 0;
    this.lastBeatIdx = -1;
    this.clipMode = 'none';
    this.clipEl?.pause();
    this.triggeredSfx.clear();
    this.renderAtTime(0);
    void this.play(this.recordingState === 'idle');
  }

  public seek(sec: number) {
    this.currentTime = Math.max(0, Math.min(DURATION, sec));
    this.lastBeatIdx = -1;
    this.clipMode = 'none';
    this.clipEl?.pause();
    this.triggeredSfx.clear();
    this.renderAtTime(this.currentTime);
    this.emitTelemetry(true);
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.9, this.audioCtx.currentTime, 0.02);
    }
    this.emitTelemetry(true);
  }

  public setShowSubtitles(show: boolean) {
    this.showSubtitles = show;
    this.renderAtTime(this.currentTime);
    this.emitTelemetry(true);
  }

  private scheduleNext(cb: () => void) {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) this.frameId = window.setTimeout(poll, 8);
        else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 32);
        }
      };
      this.frameId = window.setTimeout(poll, 8);
    } else {
      this.frameId = requestAnimationFrame(cb);
    }
  }

  private startLoop() {
    this.lastTickMs = performance.now();
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.06, Math.max(0.001, (now - this.lastTickMs) / 1000));
      this.lastTickMs = now;
      if (this.isPlaying) {
        this.currentTime += dt;
        if (this.currentTime >= DURATION) {
          this.currentTime = DURATION;
          this.renderAtTime(DURATION);
          this.isPlaying = false;
          this.clipEl?.pause();
          this.clipMode = 'none';
          this.finishRecording();
          this.emitTelemetry(true);
        } else {
          this.triggerAudio(this.currentTime);
          this.renderAtTime(this.currentTime);
          if (this.recordingState === 'recording') {
            this.recordingProgress = Math.min(99, Math.round((this.currentTime / DURATION) * 100));
          }
          if (now - this.lastTelemetryEmit > 90) this.emitTelemetry(false);
        }
      }
      this.scheduleNext(tick);
    };
    this.scheduleNext(tick);
  }

  private emitTelemetry(force: boolean) {
    const now = performance.now();
    if (!force && now - this.lastTelemetryEmit < 80) return;
    this.lastTelemetryEmit = now;

    const t = this.currentTime;
    let actIndex: TrailerTelemetry['actIndex'] = 1;
    let actTitle = 'ATO I · ADVERTÊNCIA LEGAL GR GAMES';
    if (t >= T_LEGAL_END && t < T_MEME_END) {
      actIndex = 2;
      actTitle = 'ATO II · 28 GIGAS... (ÁUDIO DO CLIPE + ECO)';
    } else if (t >= T_MEME_END && t < T_DIVE_END) {
      actIndex = 3;
      actTitle = 'ATO III · QUEDA DE BICO DO KAEL';
    } else if (t >= T_DIVE_END && t < T_BATTLE_END) {
      actIndex = 4;
      actTitle = 'ATO IV · TROCAÇÃO RÁPIDA COM FÍSICA (SEM GEL)';
    } else if (t >= T_BATTLE_END && t < T_STUNT_END) {
      actIndex = 5;
      actTitle = 'ATO V · JEEP NA RAMPA + PRANCHAS NA ÁGUA';
    } else if (t >= T_STUNT_END && t < T_ULT_END) {
      actIndex = 6;
      actTitle = 'ATO VI · EL GATO ULT: CRAUDEEEEEE!!';
    } else if (t >= T_ULT_END && t < T_CMD_END) {
      actIndex = 7;
      actTitle = 'ATO VII · CMD HACKER · YAY 100%';
    } else if (t >= T_CMD_END && t < T_SMILE_END) {
      actIndex = 8;
      actTitle = 'ATO VIII · SORRISO CINEMATOGRÁFICO DO KAEL';
    } else if (t >= T_SMILE_END) {
      actIndex = 9;
      actTitle = 'ATO IX · FIRESTORM ROYALE · GR GAMES';
    }

    this.onTelemetry({
      currentTime: t,
      duration: DURATION,
      isPlaying: this.isPlaying,
      isMuted: this.isMuted,
      showSubtitles: this.showSubtitles,
      actIndex,
      actTitle,
      recordingState: this.recordingState,
      recordingProgress: this.recordingProgress,
      resolutionLabel: this.resolutionLabel,
      videoBlobUrl: this.videoBlobUrl,
      videoMimeType: this.videoMimeType,
      pendingDownload: this.pendingDownload,
    });
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.finishRecording();
    if (this.clipEl) {
      this.clipEl.pause();
      this.clipEl.src = '';
      this.clipEl = null;
    }
    if (this.videoBlobUrl) {
      URL.revokeObjectURL(this.videoBlobUrl);
      this.videoBlobUrl = null;
    }
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material?.dispose();
      }
    });
    this.disposables.forEach((d) => d.dispose());
    this.envTexture?.dispose();
    this.renderer.dispose();
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }
}
