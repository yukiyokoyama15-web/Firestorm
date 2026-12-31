import * as THREE from 'three';
import { ToonCharId, ToonEmotion, ToonPose } from './toonShortsData';

export interface ToonCharacter3DState {
  pose: ToonPose;
  emotion: ToonEmotion;
  speaking: boolean;
  speechLevel?: number;
  flipX: boolean;
  time: number;
  holding?: 'none' | 'hammer' | 'gear' | 'plank' | 'lantern' | 'magnifying';
}

interface CharPalette {
  skin: string;
  hair: string;
  shirt: string;
  accent: string;
  pants: string;
  shoe: string;
  shoeTrim: string;
  cheek: string;
  glove?: string;
}

const CHAR_PALETTES: Record<ToonCharId, CharPalette> = {
  kael: {
    skin: '#f9d2b0',
    hair: '#322017',
    shirt: '#ef4444',
    accent: '#facc15',
    pants: '#1e293b',
    shoe: '#f8fafc',
    shoeTrim: '#ef4444',
    cheek: 'rgba(244,63,94,0.38)',
  },
  mira: {
    skin: '#f3c19c',
    hair: '#4a205c',
    shirt: '#06b6d4',
    accent: '#f472b6',
    pants: '#334155',
    shoe: '#facc15',
    shoeTrim: '#06b6d4',
    cheek: 'rgba(244,114,182,0.42)',
  },
  elgato: {
    skin: '#f59e0b',
    hair: '#b45309',
    shirt: '#1f2937',
    accent: '#fbbf24',
    pants: '#111827',
    shoe: '#ef4444',
    shoeTrim: '#f8fafc',
    cheek: 'rgba(251,113,133,0.45)',
    glove: '#fef3c7',
  },
  prof: {
    skin: '#f0c4a0',
    hair: '#e2e8f0',
    shirt: '#f8fafc',
    accent: '#0ea5e9',
    pants: '#475569',
    shoe: '#78350f',
    shoeTrim: '#facc15',
    cheek: 'rgba(248,113,113,0.3)',
  },
};

const INK_COLOR = 0x111116;

let sharedToonGradient: THREE.DataTexture | null = null;
let sharedContactShadowTex: THREE.CanvasTexture | null = null;

function getSharedToonGradient(): THREE.DataTexture {
  if (sharedToonGradient) return sharedToonGradient;
  // Crisp 4-band anime/chibi cel shading ramp (shadow -> mid -> bright -> crisp highlight)
  const data = new Uint8Array([
    112, 112, 128, 255,
    176, 176, 186, 255,
    236, 236, 236, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedToonGradient = tex;
  return tex;
}

function getContactShadowTexture(): THREE.CanvasTexture {
  if (sharedContactShadowTex) return sharedContactShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(9,9,11,0.58)');
  grad.addColorStop(0.52, 'rgba(9,9,11,0.28)');
  grad.addColorStop(1, 'rgba(9,9,11,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  sharedContactShadowTex = tex;
  return tex;
}

/**
 * Inflates a cloned geometry along smoothed vertex normals (averaged by spatial position)
 * so inverted-hull BackSide outlines look like uniform, gap-free 2D ink lines in 3D!
 */
function createSmoothOutlineGeometry(src: THREE.BufferGeometry, thickness: number): THREE.BufferGeometry {
  const geo = src.clone();
  const pos = geo.getAttribute('position');
  if (!pos) return geo;

  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  const nrm = geo.getAttribute('normal');

  // Average normals sharing the exact same vertex position to eliminate hard-edge seam cracks
  const accum = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
    const prev = accum.get(key);
    const nx = nrm.getX(i);
    const ny = nrm.getY(i);
    const nz = nrm.getZ(i);
    if (prev) {
      prev[0] += nx;
      prev[1] += ny;
      prev[2] += nz;
    } else {
      accum.set(key, [nx, ny, nz]);
    }
  }

  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
    const avg = accum.get(key)!;
    const len = Math.hypot(avg[0], avg[1], avg[2]) || 1;
    pos.setXYZ(
      i,
      pos.getX(i) + (avg[0] / len) * thickness,
      pos.getY(i) + (avg[1] / len) * thickness,
      pos.getZ(i) + (avg[2] / len) * thickness
    );
  }
  pos.needsUpdate = true;
  geo.computeBoundingSphere();
  return geo;
}

function makeEmotionSpriteTexture(emotion: ToonEmotion): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.translate(128, 128);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#111116';
  ctx.lineWidth = 14;

  if (emotion === 'alert') {
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, 0, 86, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.font = '900 130px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, 6);
  } else if (emotion === 'question') {
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, 0, 86, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 120px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 6);
  } else if (emotion === 'idea') {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(0, -10, 74, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.fillRect(-30, 52, 60, 32);
    ctx.strokeRect(-30, 52, 60, 32);
    ctx.fillStyle = '#111116';
    ctx.font = '900 84px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', 0, -8);
  } else if (emotion === 'sparkle') {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(0, -96);
    ctx.lineTo(28, -28);
    ctx.lineTo(96, 0);
    ctx.lineTo(28, 28);
    ctx.lineTo(0, 96);
    ctx.lineTo(-28, 28);
    ctx.lineTo(-96, 0);
    ctx.lineTo(-28, -28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (emotion === 'angry') {
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.roundRect(-78, -78, 156, 156, 30);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(-36, -36);
    ctx.lineTo(36, 36);
    ctx.moveTo(36, -36);
    ctx.lineTo(-36, 36);
    ctx.stroke();
  } else if (emotion === 'heart') {
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(-38, -22, 46, 0, Math.PI * 2);
    ctx.arc(38, -22, 46, 0, Math.PI * 2);
    ctx.moveTo(-80, -4);
    ctx.lineTo(0, 84);
    ctx.lineTo(80, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (emotion === 'sweat') {
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(0, -86);
    ctx.quadraticCurveTo(78, 22, 0, 84);
    ctx.quadraticCurveTo(-78, 22, 0, -86);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.beginPath();
    ctx.ellipse(-20, 12, 14, 24, -0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * A chunky, round chibi 3D toon character built from rounded MeshToonMaterial shapes
 * wrapped in uniform inverted-hull BackSide black ink outlines ("3D outline like 2D").
 * Features animated curved CanvasTexture face decals (blinking, expressions, lip-sync),
 * articulated limbs, 3D outlined held props, floating emotion badges, and squash-and-stretch.
 */
export class ToonCharacter3D {
  public readonly charId: ToonCharId;
  public readonly root: THREE.Group;

  private readonly rig: THREE.Group;
  private readonly torsoGroup: THREE.Group;
  private readonly headGroup: THREE.Group;
  private readonly armL: THREE.Group;
  private readonly armR: THREE.Group;
  private readonly legL: THREE.Group;
  private readonly legR: THREE.Group;
  private readonly tailGroup: THREE.Group | null = null;
  private readonly handRPropAnchor: THREE.Group;
  private readonly shadowMesh: THREE.Mesh;

  private readonly props: Record<string, THREE.Object3D> = {};
  private readonly emotionSprite: THREE.Sprite;
  private readonly emotionTextures = new Map<ToonEmotion, THREE.CanvasTexture>();
  private currentEmotion: ToonEmotion = 'none';

  private readonly faceCanvas: HTMLCanvasElement;
  private readonly faceCtx: CanvasRenderingContext2D;
  private readonly faceTex: THREE.CanvasTexture;
  private lastFaceKey = '';

  private readonly outlineMat: THREE.MeshBasicMaterial;
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];
  private readonly ownedTexs: THREE.Texture[] = [];

  private popStrength = 0;
  private targetYaw = 0;
  private currentYaw = 0;
  private lastTime = 0;
  private heightUnits: number;

  // Smoothly damped pose targets
  private curArmLX = 0;
  private curArmLZ = 0.25;
  private curArmRX = 0;
  private curArmRZ = -0.25;
  private curHeadZ = 0;
  private curHeadX = 0;
  private curTorsoX = 0;
  private curLegLX = 0;
  private curLegRX = 0;

  constructor(charId: ToonCharId, heightUnits = 2.45) {
    this.charId = charId;
    this.heightUnits = heightUnits;
    const p = CHAR_PALETTES[charId];

    this.root = new THREE.Group();
    this.rig = new THREE.Group();
    // Base rig authored roughly 2.25 units tall; scale proportionally to requested heightUnits
    const s = heightUnits / 2.25;
    this.rig.scale.setScalar(s);
    this.root.add(this.rig);

    this.outlineMat = new THREE.MeshBasicMaterial({
      color: INK_COLOR,
      side: THREE.BackSide,
    });
    this.ownedMats.push(this.outlineMat);

    // Contact shadow disc grounded at y = 0.02
    const shadowGeo = new THREE.PlaneGeometry(1.45 * s, 1.05 * s);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    });
    this.ownedGeos.push(shadowGeo);
    this.ownedMats.push(shadowMat);
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.position.y = 0.022;
    this.root.add(this.shadowMesh);

    // Shared character toon materials
    const skinMat = this.makeToonMat(p.skin);
    const hairMat = this.makeToonMat(p.hair);
    const shirtMat = this.makeToonMat(p.shirt);
    const accentMat = this.makeToonMat(p.accent);
    const pantsMat = this.makeToonMat(p.pants);
    const shoeMat = this.makeToonMat(p.shoe);
    const shoeTrimMat = this.makeToonMat(p.shoeTrim);
    const gloveMat = this.makeToonMat(p.glove || p.skin);

    // ---- Legs & Chunky Oversized Rounded Sneakers ----
    this.legL = this.buildLeg(-0.22, pantsMat, shoeMat, shoeTrimMat);
    this.legR = this.buildLeg(0.22, pantsMat, shoeMat, shoeTrimMat);
    this.rig.add(this.legL, this.legR);

    // ---- Chubby Pear-Shaped Rounded Torso ----
    this.torsoGroup = new THREE.Group();
    this.torsoGroup.position.y = 0.82;
    this.rig.add(this.torsoGroup);

    const torsoGeo = new THREE.SphereGeometry(0.42, 22, 18);
    torsoGeo.scale(1.06, 1.12, 0.94);
    this.addOutlined(this.torsoGroup, torsoGeo, shirtMat, 0.042, true);

    // Soft belly patch for El Gato or cute outfit details
    if (charId === 'kael') {
      const stripeGeo = new THREE.TorusGeometry(0.39, 0.075, 10, 22);
      stripeGeo.rotateX(Math.PI / 2);
      stripeGeo.scale(1.06, 1.0, 0.93);
      const stripe = this.addOutlined(this.torsoGroup, stripeGeo, accentMat, 0.022);
      stripe.position.y = -0.06;

      // Cozy golden scarf collar + fluttering scarf tail
      const scarfGeo = new THREE.TorusGeometry(0.31, 0.095, 10, 20);
      scarfGeo.rotateX(Math.PI / 2);
      const scarf = this.addOutlined(this.torsoGroup, scarfGeo, accentMat, 0.032);
      scarf.position.y = 0.38;

      const tailGeo = new THREE.CapsuleGeometry(0.068, 0.22, 6, 10);
      const scarfTail = this.addOutlined(this.torsoGroup, tailGeo, accentMat, 0.028);
      scarfTail.position.set(0.24, 0.26, 0.34);
      scarfTail.rotation.set(0.2, 0, 0.28);
    } else if (charId === 'mira') {
      // Pink rounded collar + golden/pink star emblem on chest
      const badgeGeo = new THREE.CylinderGeometry(0.145, 0.145, 0.055, 16);
      badgeGeo.rotateX(Math.PI / 2);
      const badge = this.addOutlined(this.torsoGroup, badgeGeo, accentMat, 0.024);
      badge.position.set(0, 0.08, 0.37);

      const starGeo = new THREE.OctahedronGeometry(0.085, 0);
      starGeo.scale(1, 1, 0.4);
      const star = this.addOutlined(this.torsoGroup, starGeo, this.makeToonMat('#fef08a'), 0.015);
      star.position.set(0, 0.08, 0.41);

      const collarGeo = new THREE.TorusGeometry(0.28, 0.075, 10, 20);
      collarGeo.rotateX(Math.PI / 2);
      const collar = this.addOutlined(this.torsoGroup, collarGeo, this.makeToonMat('#ffffff'), 0.025);
      collar.position.y = 0.37;
    } else if (charId === 'elgato') {
      // Cream chest patch + gleaming gold chain collar
      const bellyGeo = new THREE.SphereGeometry(0.32, 16, 14);
      bellyGeo.scale(0.95, 1.05, 0.65);
      const belly = this.addOutlined(this.torsoGroup, bellyGeo, this.makeToonMat('#fef3c7'), 0.02);
      belly.position.set(0, -0.02, 0.22);

      const chainGeo = new THREE.TorusGeometry(0.29, 0.06, 10, 20);
      chainGeo.rotateX(Math.PI / 2);
      chainGeo.rotateZ(0.05);
      const chain = this.addOutlined(this.torsoGroup, chainGeo, accentMat, 0.026);
      chain.position.set(0, 0.31, 0.08);

      // Bouncy curled 3D cat tail!
      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, -0.18, -0.34);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0.06, -0.28),
        new THREE.Vector3(0.08, 0.32, -0.44),
        new THREE.Vector3(0.02, 0.62, -0.36),
      ]);
      const tailGeo = new THREE.TubeGeometry(curve, 16, 0.075, 10, false);
      this.addOutlined(tailPivot, tailGeo, skinMat, 0.028);
      const tipGeo = new THREE.SphereGeometry(0.085, 10, 10);
      const tip = this.addOutlined(tailPivot, tipGeo, hairMat, 0.024);
      tip.position.set(0.02, 0.62, -0.36);
      this.torsoGroup.add(tailPivot);
      this.tailGroup = tailPivot;
    } else if (charId === 'prof') {
      // Lab coat rounded hem flare + sky-blue bowtie
      const coatHemGeo = new THREE.CylinderGeometry(0.36, 0.45, 0.28, 18);
      const coatHem = this.addOutlined(this.torsoGroup, coatHemGeo, shirtMat, 0.032);
      coatHem.position.y = -0.34;

      const bowL = this.addOutlined(this.torsoGroup, new THREE.SphereGeometry(0.09, 10, 10), accentMat, 0.02);
      bowL.scale.set(1.25, 0.78, 0.65);
      bowL.position.set(-0.09, 0.28, 0.38);
      const bowR = this.addOutlined(this.torsoGroup, new THREE.SphereGeometry(0.09, 10, 10), accentMat, 0.02);
      bowR.scale.set(1.25, 0.78, 0.65);
      bowR.position.set(0.09, 0.28, 0.38);
      const knot = this.addOutlined(this.torsoGroup, new THREE.SphereGeometry(0.055, 10, 10), this.makeToonMat('#facc15'), 0.018);
      knot.position.set(0, 0.28, 0.41);
    }

    // ---- Stubby Rounded Shoulder-Pivoted Arms ----
    this.armL = this.buildArm(-0.44, shirtMat, gloveMat);
    this.armR = this.buildArm(0.44, shirtMat, gloveMat);
    this.torsoGroup.add(this.armL, this.armR);

    this.handRPropAnchor = new THREE.Group();
    this.handRPropAnchor.position.set(0, -0.46, 0.06);
    this.armR.add(this.handRPropAnchor);
    this.buildHeldProps();

    // ---- Big Chubby Round Head ----
    this.headGroup = new THREE.Group();
    this.headGroup.position.y = 0.78;
    this.torsoGroup.add(this.headGroup);

    const headGeo = new THREE.SphereGeometry(0.54, 28, 22);
    headGeo.scale(1.06, 0.96, 1.0);
    this.addOutlined(this.headGroup, headGeo, skinMat, 0.045, true);

    // Rounded cute ears (except El Gato gets pointy-round cat ears on top!)
    if (charId !== 'elgato') {
      const earGeo = new THREE.SphereGeometry(0.11, 12, 10);
      const earL = this.addOutlined(this.headGroup, earGeo, skinMat, 0.025);
      earL.position.set(-0.55, -0.02, -0.02);
      const earR = this.addOutlined(this.headGroup, earGeo, skinMat, 0.025);
      earR.position.set(0.55, -0.02, -0.02);
    }

    // Curved Dynamic CanvasTexture Face Decal (zero z-fighting!)
    this.faceCanvas = document.createElement('canvas');
    this.faceCanvas.width = 512;
    this.faceCanvas.height = 384;
    this.faceCtx = this.faceCanvas.getContext('2d')!;
    this.faceTex = new THREE.CanvasTexture(this.faceCanvas);
    this.faceTex.colorSpace = THREE.SRGBColorSpace;
    this.faceTex.minFilter = THREE.LinearFilter;
    this.faceTex.magFilter = THREE.LinearFilter;
    this.ownedTexs.push(this.faceTex);

    const faceGeo = new THREE.SphereGeometry(
      0.55,
      24,
      16,
      Math.PI / 2 - 0.82,
      1.64,
      Math.PI * 0.24,
      Math.PI * 0.56
    );
    faceGeo.scale(1.06, 0.96, 1.0);
    const faceMat = new THREE.MeshBasicMaterial({
      map: this.faceTex,
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.ownedGeos.push(faceGeo);
    this.ownedMats.push(faceMat);
    const faceMesh = new THREE.Mesh(faceGeo, faceMat);
    faceMesh.renderOrder = 3;
    this.headGroup.add(faceMesh);

    // Character-specific rounded 3D hair & accessories with crisp outlines!
    this.buildHeadAccessories(charId, skinMat, hairMat, accentMat);

    // Floating 3D Emotion Icon above the head
    const emMat = new THREE.SpriteMaterial({ transparent: true, depthTest: false });
    this.ownedMats.push(emMat);
    this.emotionSprite = new THREE.Sprite(emMat);
    this.emotionSprite.position.set(0.58, 0.72, 0.28);
    this.emotionSprite.scale.set(0.58, 0.58, 1);
    this.emotionSprite.renderOrder = 10;
    this.emotionSprite.visible = false;
    this.headGroup.add(this.emotionSprite);

    this.drawFace({ pose: 'idle', emotion: 'none', speaking: false, flipX: false, time: 0 });
  }

  private makeToonMat(hex: string): THREE.MeshToonMaterial {
    const mat = new THREE.MeshToonMaterial({
      color: hex,
      gradientMap: getSharedToonGradient(),
    });
    this.ownedMats.push(mat);
    return mat;
  }

  private addOutlined(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    outlineThickness = 0.036,
    castShadow = false
  ): THREE.Mesh {
    this.ownedGeos.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;

    const outGeo = createSmoothOutlineGeometry(geo, outlineThickness);
    this.ownedGeos.push(outGeo);
    const outMesh = new THREE.Mesh(outGeo, this.outlineMat);
    mesh.add(outMesh);

    parent.add(mesh);
    return mesh;
  }

  private buildLeg(
    x: number,
    pantsMat: THREE.Material,
    shoeMat: THREE.Material,
    shoeTrimMat: THREE.Material
  ): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.44, 0);

    const legGeo = new THREE.CapsuleGeometry(0.145, 0.16, 8, 12);
    const leg = this.addOutlined(pivot, legGeo, pantsMat, 0.032, true);
    leg.position.y = -0.15;

    const shoeGeo = new THREE.SphereGeometry(0.175, 14, 12);
    shoeGeo.scale(0.95, 0.68, 1.38);
    const shoe = this.addOutlined(pivot, shoeGeo, shoeMat, 0.032, true);
    shoe.position.set(0, -0.34, 0.09);

    const soleGeo = new THREE.CylinderGeometry(0.155, 0.16, 0.06, 14);
    soleGeo.scale(0.95, 1, 1.35);
    const sole = this.addOutlined(pivot, soleGeo, shoeTrimMat, 0.014);
    sole.position.set(0, -0.42, 0.09);

    return pivot;
  }

  private buildArm(x: number, shirtMat: THREE.Material, gloveMat: THREE.Material): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.24, 0);

    const sleeveGeo = new THREE.CapsuleGeometry(0.125, 0.22, 8, 12);
    const sleeve = this.addOutlined(pivot, sleeveGeo, shirtMat, 0.03, true);
    sleeve.position.y = -0.17;

    const handGeo = new THREE.SphereGeometry(0.135, 12, 10);
    const hand = this.addOutlined(pivot, handGeo, gloveMat, 0.028, true);
    hand.position.y = -0.39;

    return pivot;
  }

  private buildHeadAccessories(
    charId: ToonCharId,
    skinMat: THREE.Material,
    hairMat: THREE.Material,
    accentMat: THREE.Material
  ) {
    if (charId === 'kael') {
      // Rounded dome hair cap + chunky playful spikes
      const capGeo = new THREE.SphereGeometry(0.555, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56);
      capGeo.scale(1.07, 0.99, 1.03);
      const cap = this.addOutlined(this.headGroup, capGeo, hairMat, 0.038);
      cap.position.y = 0.05;

      const spikes: Array<[number, number, number, number, number, number]> = [
        [0, 0.56, 0.22, 0.22, 0.45, 0],
        [-0.24, 0.52, 0.14, 0.19, 0.4, 0.35],
        [0.24, 0.51, 0.16, 0.19, 0.38, -0.35],
        [-0.08, 0.55, -0.16, 0.22, 0.38, 0.15],
        [0.14, 0.49, -0.26, 0.2, 0.34, -0.2],
      ];
      spikes.forEach(([x, y, z, r, h, rz]) => {
        const sg = new THREE.ConeGeometry(r, h, 10);
        const m = this.addOutlined(this.headGroup, sg, hairMat, 0.028);
        m.position.set(x, y, z);
        m.rotation.set(0.32, 0, rz);
      });

      // Bright red rounded headband torus wrapping head
      const bandGeo = new THREE.TorusGeometry(0.535, 0.056, 10, 26);
      bandGeo.rotateX(Math.PI / 2);
      bandGeo.scale(1.07, 1, 1.03);
      const band = this.addOutlined(this.headGroup, bandGeo, this.makeToonMat('#ef4444'), 0.022);
      band.position.y = 0.22;
    } else if (charId === 'mira') {
      // Glossy rounded bob hair + chunky side bangs + cyan clip + bouncy back ponytail
      const capGeo = new THREE.SphereGeometry(0.57, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62);
      capGeo.scale(1.07, 1.0, 1.04);
      const cap = this.addOutlined(this.headGroup, capGeo, hairMat, 0.038);
      cap.position.y = 0.04;

      const backHair = this.addOutlined(this.headGroup, new THREE.SphereGeometry(0.46, 16, 14), hairMat, 0.032);
      backHair.scale.set(1.12, 0.85, 0.65);
      backHair.position.set(0, -0.06, -0.29);

      const pony = this.addOutlined(this.headGroup, new THREE.SphereGeometry(0.24, 14, 12), hairMat, 0.03);
      pony.scale.set(0.95, 1.25, 0.95);
      pony.position.set(0, 0.12, -0.62);

      // Cute bangs puffs
      for (const [bx, by, bz] of [
        [-0.28, 0.36, 0.42],
        [0.02, 0.4, 0.46],
        [0.28, 0.34, 0.42],
      ] as const) {
        const puff = this.addOutlined(this.headGroup, new THREE.SphereGeometry(0.16, 12, 10), hairMat, 0.022);
        puff.scale.set(1.15, 0.72, 0.68);
        puff.position.set(bx, by, bz);
      }

      // Glowing cyan rounded hairclip
      const clipGeo = new THREE.CapsuleGeometry(0.045, 0.14, 6, 8);
      clipGeo.rotateZ(Math.PI / 2 - 0.25);
      const clip = this.addOutlined(this.headGroup, clipGeo, this.makeToonMat('#22d3ee'), 0.018);
      clip.position.set(-0.34, 0.28, 0.47);
    } else if (charId === 'elgato') {
      // Rounded chubby cat ears with pink inner cone!
      const pinkMat = this.makeToonMat('#fb7185');
      for (const side of [-1, 1]) {
        const earGeo = new THREE.ConeGeometry(0.2, 0.38, 12);
        const ear = this.addOutlined(this.headGroup, earGeo, skinMat, 0.032);
        ear.position.set(side * 0.34, 0.5, 0.02);
        ear.rotation.z = -side * 0.34;
        const innerGeo = new THREE.ConeGeometry(0.11, 0.24, 10);
        const inner = new THREE.Mesh(innerGeo, pinkMat);
        this.ownedGeos.push(innerGeo);
        inner.position.set(side * 0.34, 0.48, 0.1);
        inner.rotation.z = -side * 0.34;
        this.headGroup.add(inner);
      }

      // Forehead tabby stripes
      for (const [sx, sy] of [[-0.14, 0.44], [0, 0.47], [0.14, 0.44]] as const) {
        const stGeo = new THREE.CapsuleGeometry(0.032, 0.12, 4, 8);
        const st = new THREE.Mesh(stGeo, hairMat);
        this.ownedGeos.push(stGeo);
        st.position.set(sx, sy, 0.35);
        st.rotation.x = 0.65;
        this.headGroup.add(st);
      }

      // Cool dark sunglasses with gold rim outline!
      const glassMat = this.makeToonMat('#111827');
      const rimMat = this.makeToonMat('#fbbf24');
      for (const side of [-1, 1]) {
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.06), glassMat);
        this.ownedGeos.push(lens.geometry);
        lens.position.set(side * 0.2, 0.04, 0.565);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.045), rimMat);
        this.ownedGeos.push(frame.geometry);
        frame.position.set(side * 0.2, 0.04, 0.552);
        this.headGroup.add(frame, lens);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.05), rimMat);
      this.ownedGeos.push(bridge.geometry);
      bridge.position.set(0, 0.06, 0.57);
      this.headGroup.add(bridge);

      // Cute 3D whiskers sticking off chubby cheeks!
      const whiskMat = new THREE.MeshBasicMaterial({ color: INK_COLOR });
      this.ownedMats.push(whiskMat);
      for (const side of [-1, 1]) {
        for (const angle of [-0.12, 0.16]) {
          const wGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.36, 6);
          wGeo.rotateZ(Math.PI / 2);
          const w = new THREE.Mesh(wGeo, whiskMat);
          this.ownedGeos.push(wGeo);
          w.position.set(side * 0.58, -0.06 + angle * 0.35, 0.28);
          w.rotation.y = -side * 0.35;
          w.rotation.z = side * angle;
          this.headGroup.add(w);
        }
      }
    } else if (charId === 'prof') {
      // Fluffy white Einstein cloud puffs ringing the head
      const puffs: Array<[number, number, number, number]> = [
        [-0.5, 0.14, -0.06, 0.22],
        [-0.44, 0.38, -0.02, 0.2],
        [-0.22, 0.5, -0.04, 0.22],
        [0.06, 0.54, -0.08, 0.23],
        [0.32, 0.44, -0.04, 0.21],
        [0.48, 0.2, -0.04, 0.22],
        [0.44, -0.04, -0.18, 0.19],
        [-0.44, -0.04, -0.18, 0.19],
        [0, 0.22, -0.45, 0.32],
      ];
      puffs.forEach(([x, y, z, r]) => {
        const puff = this.addOutlined(this.headGroup, new THREE.SphereGeometry(r, 12, 10), hairMat, 0.026);
        puff.position.set(x, y, z);
      });

      // Round shiny professor spectacles
      const specMat = this.makeToonMat('#0f172a');
      const specGlass = new THREE.MeshBasicMaterial({
        color: '#bae6fd',
        transparent: true,
        opacity: 0.26,
      });
      this.ownedMats.push(specGlass);
      for (const side of [-1, 1]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.024, 8, 20), specMat);
        this.ownedGeos.push(rim.geometry);
        rim.position.set(side * 0.21, 0.03, 0.575);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.125, 16), specGlass);
        this.ownedGeos.push(lens.geometry);
        lens.position.set(side * 0.21, 0.03, 0.572);
        this.headGroup.add(rim, lens);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.03), specMat);
      this.ownedGeos.push(bridge.geometry);
      bridge.position.set(0, 0.04, 0.575);
      this.headGroup.add(bridge);
    }
  }

  private buildHeldProps() {
    // 1. Outlined 3D Hammer
    const hammer = new THREE.Group();
    const hHandle = this.addOutlined(
      hammer,
      new THREE.CapsuleGeometry(0.048, 0.44, 6, 8),
      this.makeToonMat('#a16207'),
      0.02
    );
    hHandle.position.y = 0.22;
    const hHead = this.addOutlined(
      hammer,
      new THREE.BoxGeometry(0.36, 0.2, 0.18),
      this.makeToonMat('#94a3b8'),
      0.024
    );
    hHead.position.y = 0.48;
    hammer.rotation.x = 0.6;
    hammer.visible = false;
    this.handRPropAnchor.add(hammer);
    this.props.hammer = hammer;

    // 2. Outlined 3D Golden Gear
    const gear = new THREE.Group();
    const gRing = this.addOutlined(
      gear,
      new THREE.TorusGeometry(0.19, 0.068, 8, 16),
      this.makeToonMat('#facc15'),
      0.022
    );
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const tooth = this.addOutlined(
        gear,
        new THREE.BoxGeometry(0.09, 0.11, 0.09),
        this.makeToonMat('#f59e0b'),
        0.015
      );
      tooth.position.set(Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0);
      tooth.rotation.z = a;
    }
    gear.add(gRing);
    gear.position.set(0.12, 0.16, 0.14);
    gear.visible = false;
    this.handRPropAnchor.add(gear);
    this.props.gear = gear;

    // 3. Outlined 3D Magnifying Glass
    const mag = new THREE.Group();
    const mHandle = this.addOutlined(
      mag,
      new THREE.CapsuleGeometry(0.036, 0.26, 6, 8),
      this.makeToonMat('#78350f'),
      0.018
    );
    mHandle.position.y = 0.14;
    const mRim = this.addOutlined(
      mag,
      new THREE.TorusGeometry(0.17, 0.036, 8, 18),
      this.makeToonMat('#f59e0b'),
      0.018
    );
    mRim.position.y = 0.42;
    const mLensMat = new THREE.MeshBasicMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
    });
    this.ownedMats.push(mLensMat);
    const mLensGeo = new THREE.CircleGeometry(0.155, 16);
    this.ownedGeos.push(mLensGeo);
    const mLens = new THREE.Mesh(mLensGeo, mLensMat);
    mLens.position.y = 0.42;
    mag.add(mLens);
    mag.rotation.x = 0.5;
    mag.visible = false;
    this.handRPropAnchor.add(mag);
    this.props.magnifying = mag;

    // 4. Outlined 3D Glowing Lantern
    const lantern = new THREE.Group();
    const lCap = this.addOutlined(
      lantern,
      new THREE.CylinderGeometry(0.12, 0.15, 0.08, 10),
      this.makeToonMat('#334155'),
      0.016
    );
    lCap.position.y = -0.05;
    const lBulbMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });
    this.ownedMats.push(lBulbMat);
    const lBulbGeo = new THREE.SphereGeometry(0.14, 12, 10);
    this.ownedGeos.push(lBulbGeo);
    const lBulb = new THREE.Mesh(lBulbGeo, lBulbMat);
    lBulb.position.y = -0.2;
    lantern.add(lBulb);
    const lOut = new THREE.Mesh(createSmoothOutlineGeometry(lBulbGeo, 0.022), this.outlineMat);
    this.ownedGeos.push(lOut.geometry);
    lBulb.add(lOut);
    lantern.position.set(0.05, 0.04, 0.18);
    lantern.visible = false;
    this.handRPropAnchor.add(lantern);
    this.props.lantern = lantern;
  }

  public triggerPop(strength = 0.18) {
    this.popStrength = Math.max(this.popStrength, strength);
  }

  public faceCamera(cam: THREE.Camera) {
    const dx = cam.position.x - this.root.position.x;
    const dz = cam.position.z - this.root.position.z;
    this.targetYaw = Math.atan2(dx, dz);
  }

  public update(state: ToonCharacter3DState) {
    const dt = Math.min(0.1, Math.max(0.001, Math.abs(state.time - this.lastTime) || 0.016));
    this.lastTime = state.time;
    const t = state.time;

    // Smooth camera facing with subtle heroic 3/4 turn based on flipX so 3D roundness & outlines shine!
    const bias = state.flipX ? -0.22 : 0.22;
    const desiredYaw = this.targetYaw + bias;
    const yawDiff = desiredYaw - this.currentYaw;
    this.currentYaw += yawDiff * Math.min(1, dt * 8);
    this.rig.rotation.y = this.currentYaw;

    // Decay pop bounce
    this.popStrength = Math.max(0, this.popStrength - dt * 1.45);

    const walkCycle = state.pose === 'walk' ? Math.sin(t * 11) : 0;
    const talkBounce = state.speaking ? Math.abs(Math.sin(t * 15)) * 0.045 : 0;
    const bounceY =
      state.pose === 'celebrate'
        ? Math.abs(Math.sin(t * 9.5)) * 0.28
        : state.pose === 'panic'
        ? Math.abs(Math.sin(t * 16)) * 0.14
        : state.pose === 'walk'
        ? Math.abs(Math.sin(t * 11)) * 0.1
        : Math.sin(t * 3.8) * 0.025 + talkBounce;

    const stretchBase =
      state.pose === 'celebrate'
        ? 1 + Math.sin(t * 9.5) * 0.08
        : state.pose === 'panic'
        ? 1 + Math.sin(t * 16) * 0.065
        : state.speaking
        ? 1 + Math.sin(t * 15) * 0.03
        : 1 + Math.sin(t * 3.8) * 0.015;
    const popY = 1 + Math.sin(this.popStrength * Math.PI * 3.2) * this.popStrength * 0.65;
    const sy = stretchBase * popY;
    const sx = 1 / Math.sqrt(sy);
    const s = this.heightUnits / 2.25;
    this.rig.scale.set(s * sx, s * sy, s * sx);
    this.rig.position.y = bounceY * s;

    // Contact shadow shrinks softly as character jumps
    const shScale = Math.max(0.55, 1 - bounceY * 0.85);
    this.shadowMesh.scale.setScalar(shScale);

    // Pose target rotations
    let armLX = 0.08;
    let armLZ = 0.34;
    let armRX = 0.08;
    let armRZ = -0.34;
    let headZ = Math.sin(t * 2.5) * 0.04;
    let headX = state.speaking ? Math.sin(t * 12) * 0.08 : Math.sin(t * 3.0) * 0.03;
    let torsoX = 0;
    let legLX = 0;
    let legRX = 0;

    if (state.pose === 'wave') {
      armRX = -0.15;
      armRZ = -2.45 + Math.sin(t * 12) * 0.35;
      headZ = -0.08;
    } else if (state.pose === 'point') {
      armRX = -1.25;
      armRZ = -0.42 + Math.sin(t * 5) * 0.08;
      armLX = 0.15;
      armLZ = 0.45;
      headZ = -0.05;
    } else if (state.pose === 'panic') {
      armLX = -0.1;
      armLZ = 2.55 + Math.sin(t * 18) * 0.35;
      armRX = -0.1;
      armRZ = -2.55 - Math.sin(t * 18) * 0.35;
      torsoX = Math.sin(t * 16) * 0.08;
      headZ = Math.sin(t * 20) * 0.12;
      legLX = Math.sin(t * 18) * 0.35;
      legRX = -Math.sin(t * 18) * 0.35;
    } else if (state.pose === 'celebrate') {
      armLX = -0.1;
      armLZ = 2.65 + Math.sin(t * 10) * 0.22;
      armRX = -0.1;
      armRZ = -2.65 - Math.sin(t * 10) * 0.22;
      legLX = Math.sin(t * 9.5) * 0.28;
      legRX = -Math.sin(t * 9.5) * 0.28;
    } else if (state.pose === 'hammer') {
      const swing = Math.sin(t * 13);
      armRX = -1.35 + swing * 0.95;
      armRZ = -0.35;
      torsoX = 0.08 + swing * 0.06;
    } else if (state.pose === 'think') {
      armRX = -1.15;
      armRZ = 0.52;
      armLX = -0.25;
      armLZ = 0.45;
      headZ = -0.16;
      headX = 0.08;
    } else if (state.pose === 'walk') {
      legLX = walkCycle * 0.65;
      legRX = -walkCycle * 0.65;
      armLX = -walkCycle * 0.6;
      armRX = walkCycle * 0.6;
      torsoX = 0.08;
    } else if (state.pose === 'dive') {
      torsoX = 0.38;
      headX = -0.28;
      legLX = Math.sin(t * 9) * 0.48;
      legRX = -Math.sin(t * 9) * 0.48;
      armLX = -0.4 + Math.sin(t * 6) * 0.25;
      armRX = -0.4 - Math.sin(t * 6) * 0.25;
      armLZ = 1.1;
      armRZ = -1.1;
    } else if (state.pose === 'look') {
      armRX = -1.75;
      armRZ = 0.35;
      headX = -0.22;
      headZ = 0.08;
    }

    const lerpK = Math.min(1, dt * 11);
    this.curArmLX += (armLX - this.curArmLX) * lerpK;
    this.curArmLZ += (armLZ - this.curArmLZ) * lerpK;
    this.curArmRX += (armRX - this.curArmRX) * lerpK;
    this.curArmRZ += (armRZ - this.curArmRZ) * lerpK;
    this.curHeadZ += (headZ - this.curHeadZ) * lerpK;
    this.curHeadX += (headX - this.curHeadX) * lerpK;
    this.curTorsoX += (torsoX - this.curTorsoX) * lerpK;
    this.curLegLX += (legLX - this.curLegLX) * lerpK;
    this.curLegRX += (legRX - this.curLegRX) * lerpK;

    this.armL.rotation.set(this.curArmLX, 0, this.curArmLZ);
    this.armR.rotation.set(this.curArmRX, 0, this.curArmRZ);
    this.headGroup.rotation.set(this.curHeadX, 0, this.curHeadZ);
    this.torsoGroup.rotation.x = this.curTorsoX;
    this.legL.rotation.x = this.curLegLX;
    this.legR.rotation.x = this.curLegRX;

    if (this.tailGroup) {
      this.tailGroup.rotation.z = Math.sin(t * 4.8) * 0.35;
      this.tailGroup.rotation.x = Math.sin(t * 2.4) * 0.14;
    }

    // Held props visibility & spin
    const held = state.holding || 'none';
    Object.entries(this.props).forEach(([k, obj]) => {
      obj.visible = k === held;
    });
    if (held === 'gear' && this.props.gear) {
      this.props.gear.rotation.z = t * 2.6;
    }

    // Floating outlined emotion icon
    if (state.emotion !== this.currentEmotion) {
      this.currentEmotion = state.emotion;
      if (state.emotion === 'none') {
        this.emotionSprite.visible = false;
      } else {
        let tex = this.emotionTextures.get(state.emotion);
        if (!tex) {
          tex = makeEmotionSpriteTexture(state.emotion);
          this.emotionTextures.set(state.emotion, tex);
          this.ownedTexs.push(tex);
        }
        (this.emotionSprite.material as THREE.SpriteMaterial).map = tex;
        (this.emotionSprite.material as THREE.SpriteMaterial).needsUpdate = true;
        this.emotionSprite.visible = true;
        this.popStrength = Math.max(this.popStrength, 0.14);
      }
    }
    if (this.emotionSprite.visible) {
      this.emotionSprite.position.y = 0.72 + Math.sin(t * 8.5) * 0.08;
      const es = 0.56 + Math.sin(t * 7.5) * 0.05;
      this.emotionSprite.scale.set(es, es, 1);
    }

    // Quantize dynamic face redraw (~20fps cartoon crispness & zero overhead)
    const frameQ = Math.floor(t * 20);
    const speakBin = state.speaking ? Math.round((state.speechLevel ?? (0.5 + 0.5 * Math.abs(Math.sin(t * 17)))) * 5) : 0;
    const faceKey = `${frameQ}|${state.pose}|${state.emotion}|${speakBin}`;
    if (faceKey !== this.lastFaceKey) {
      this.lastFaceKey = faceKey;
      this.drawFace(state);
    }
  }

  private drawFace(state: ToonCharacter3DState) {
    const ctx = this.faceCtx;
    const W = this.faceCanvas.width;
    const H = this.faceCanvas.height;
    const p = CHAR_PALETTES[this.charId];
    const t = state.time;

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Cute rosy cheeks
    ctx.fillStyle = p.cheek;
    ctx.beginPath();
    ctx.ellipse(-118, 42, 36, 20, 0, 0, Math.PI * 2);
    ctx.ellipse(118, 42, 36, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Blinking expressive eyes
    const isBlink = Math.sin(t * 1.15 + (this.charId === 'mira' ? 1.5 : 0)) > 0.965 && state.emotion !== 'alert' && state.pose !== 'panic';
    const drawEye = (ex: number) => {
      if (this.charId === 'elgato') {
        // Cool shades cover eyes externally; draw tiny subtle cheek/nose under
        return;
      }
      if (isBlink) {
        ctx.strokeStyle = '#111116';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(ex - 26, -12);
        ctx.quadraticCurveTo(ex, 6, ex + 26, -12);
        ctx.stroke();
      } else if (state.pose === 'panic' || state.emotion === 'alert') {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#111116';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.ellipse(ex, -14, 34, 42, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#111116';
        ctx.beginPath();
        ctx.arc(ex, -10, 12, 0, Math.PI * 2);
        ctx.fill();
      } else if (state.pose === 'celebrate' || state.emotion === 'heart') {
        ctx.strokeStyle = '#111116';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.arc(ex, -2, 26, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#111116';
        ctx.beginPath();
        ctx.ellipse(ex, -14, 24, 34, 0, 0, Math.PI * 2);
        ctx.fill();
        // Big lively cartoon shine highlights
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex - 8, -26, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex + 6, -4, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    drawEye(-76);
    drawEye(76);

    // Expressive Eyebrows
    if (this.charId !== 'elgato') {
      ctx.strokeStyle = this.charId === 'prof' ? '#cbd5e1' : '#111116';
      ctx.lineWidth = 13;
      if (state.pose === 'panic' || state.emotion === 'alert') {
        ctx.beginPath();
        ctx.moveTo(-110, -76);
        ctx.lineTo(-42, -96);
        ctx.moveTo(110, -76);
        ctx.lineTo(42, -96);
        ctx.stroke();
      } else if (state.emotion === 'angry') {
        ctx.beginPath();
        ctx.moveTo(-112, -88);
        ctx.lineTo(-42, -60);
        ctx.moveTo(112, -88);
        ctx.lineTo(42, -60);
        ctx.stroke();
      } else if (state.emotion === 'question') {
        ctx.beginPath();
        ctx.moveTo(-104, -70);
        ctx.lineTo(-46, -78);
        ctx.moveTo(46, -86);
        ctx.quadraticCurveTo(76, -104, 108, -76);
        ctx.stroke();
      } else if (state.speaking) {
        ctx.beginPath();
        ctx.moveTo(-100, -74);
        ctx.quadraticCurveTo(-74, -90, -48, -74);
        ctx.moveTo(48, -74);
        ctx.quadraticCurveTo(74, -90, 100, -74);
        ctx.stroke();
      }
    }

    // Cat triangle pink nose for El Gato / Professor fluffy white mustache
    if (this.charId === 'elgato') {
      ctx.fillStyle = '#fb7185';
      ctx.strokeStyle = '#111116';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(-18, 12);
      ctx.lineTo(18, 12);
      ctx.lineTo(0, 34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (this.charId === 'prof') {
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#111116';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(-28, 36, 36, 18, -0.18, 0, Math.PI * 2);
      ctx.ellipse(28, 36, 36, 18, 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Expressive Lip-Sync Mouth!
    const mouthOpen = state.speaking
      ? Math.max(0.28, state.speechLevel ?? 0.35 + Math.abs(Math.sin(t * 17)) * 0.65)
      : 0;
    const my = this.charId === 'prof' ? 76 : 66;
    ctx.strokeStyle = '#111116';
    ctx.lineWidth = 10;

    if (state.pose === 'panic' || state.emotion === 'alert') {
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.ellipse(0, my + 6, 36, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.ellipse(0, my + 24, 22, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (mouthOpen > 0.25) {
      ctx.fillStyle = '#7f1d1d';
      const mh = 16 + mouthOpen * 32;
      ctx.beginPath();
      ctx.ellipse(0, my, 38, mh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Cute white teeth bar & pink tongue
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-20, my - mh * 0.72, 40, Math.min(14, mh * 0.55));
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.ellipse(0, my + mh * 0.48, 22, Math.max(6, mh * 0.32), 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (state.pose === 'celebrate' || state.emotion === 'sparkle' || state.emotion === 'idea') {
      ctx.fillStyle = '#9f1239';
      ctx.beginPath();
      ctx.arc(0, my - 10, 40, 0.08, Math.PI - 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-24, my - 6, 48, 12);
    } else if (this.charId === 'elgato') {
      // Cute cat "w" smile
      ctx.beginPath();
      ctx.moveTo(-30, my - 4);
      ctx.quadraticCurveTo(-15, my + 16, 0, my - 4);
      ctx.quadraticCurveTo(15, my + 16, 30, my - 4);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, my - 18, 30, 0.22, Math.PI - 0.22);
      ctx.stroke();
    }

    ctx.restore();
    this.faceTex.needsUpdate = true;
  }

  public getHeightUnits(): number {
    return this.heightUnits;
  }

  public dispose() {
    this.ownedGeos.forEach((g) => g.dispose());
    this.ownedMats.forEach((m) => m.dispose());
    this.ownedTexs.forEach((t) => t.dispose());
    this.emotionTextures.clear();
  }
}
