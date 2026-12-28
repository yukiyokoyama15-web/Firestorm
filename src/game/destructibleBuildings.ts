import * as THREE from 'three';
import { ColliderBox, WalkableDeck } from './world';

export type BuildingStyle = 'tower' | 'apartment' | 'warehouse' | 'bunker' | 'watchtower';

export interface DestructibleBuildingSpec {
  id: string;
  name: string;
  x: number;
  z: number;
  baseY: number;
  width: number;
  depth: number;
  floors: number;
  floorHeight: number;
  style: BuildingStyle;
  wallColor?: number;
  accentColor?: number;
  snowy?: boolean;
}

export interface DestructiblePart {
  id: string;
  buildingId: string;
  floor: number;
  role: 'pillar' | 'wall' | 'slab' | 'roof';
  hp: number;
  maxHp: number;
  state: 'intact' | 'toppling' | 'falling' | 'settled' | 'destroyed';
  mesh: THREE.Mesh;
  baseColor: THREE.Color;
  collider?: ColliderBox;
  deck?: WalkableDeck;
  cx: number;
  cy: number;
  cz: number;
  w: number;
  h: number;
  d: number;
  origY: number;
  vx: number;
  vy: number;
  vz: number;
  vrx: number;
  vry: number;
  vrz: number;
  collapseDelay: number;
  wobbleTimer: number;
  settleTimer: number;
  impactFired: boolean;
  ejectOnImpact?: boolean;
}

export interface DestructibleBuilding {
  id: string;
  name: string;
  x: number;
  z: number;
  baseY: number;
  width: number;
  depth: number;
  floors: number;
  floorHeight: number;
  mass: number;
  style: BuildingStyle;
  collapsed: boolean;
  compromisedFloor: number;
  rubbleHeight: number;
  crushWaveFloor: number;
  crushWaveTimer: number;
  collapseMode: 'standing' | 'toppling' | 'pancaking' | 'imploding' | 'fallen';
  toppleState: 'standing' | 'toppling' | 'fallen' | 'pancaking';
  topplePivot: THREE.Group | null;
  toppleAxis: THREE.Vector3;
  toppleDirX: number;
  toppleDirZ: number;
  toppleAngle: number;
  toppleAngularVel: number;
  toppleTargetAngle: number;
  toppleSpallTimer: number;
  toppleImpactY: number;
  topplePartList: DestructiblePart[];
  implosionPreTimer?: number;
  implosionPrePops?: number;
  fireActive?: boolean;
  fireFloor?: number;
  fireTimer?: number;
  fireEmitTimer?: number;
  fireSfxTimer?: number;
  downCrushFloor?: number;
  upCrushFloor?: number;
  parts: DestructiblePart[];
  pillarsByFloor: Map<number, DestructiblePart[]>;
}

interface DebrisChunk {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  vrx: number;
  vry: number;
  vrz: number;
  life: number;
  maxLife: number;
  size: number;
}

interface DustPlume {
  sprite: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  rotSpeed: number;
  radius: number;
  isGroundSurge?: boolean;
  isFire?: boolean;
  sourceBuildingId?: string;
}

export interface DustInteractor {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
}

interface DustGrit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export interface DestructionCallbacks {
  onTremor?: (intensity: number, duration?: number) => void;
  onCollapseAudio?: (x: number, y: number, z: number, intensity: number) => void;
  onPartBreakAudio?: (x: number, y: number, z: number) => void;
  onCrushArea?: (x: number, y: number, z: number, radius: number, dmg: number) => void;
  onBanner?: (text: string) => void;
  onShockwave?: (x: number, y: number, z: number, radius: number) => void;
  onChargeFlash?: (x: number, y: number, z: number, radius: number) => void;
}

const MAX_DEBRIS = 420;
const MAX_DUST = 900;
const MAX_GRIT = 1200;
const GRAVITY = 15.8;

function makeSoftDustTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Thick overlapping soft radial puffs create a dense billowing concrete dust cloud with zero hard edges
  const lobes = [
    { x: 128, y: 128, r: 108, a: 0.68 },
    { x: 92, y: 112, r: 84, a: 0.54 },
    { x: 164, y: 116, r: 86, a: 0.54 },
    { x: 114, y: 158, r: 80, a: 0.48 },
    { x: 154, y: 152, r: 78, a: 0.46 },
    { x: 128, y: 86, r: 74, a: 0.46 },
    { x: 76, y: 144, r: 62, a: 0.36 },
    { x: 180, y: 144, r: 64, a: 0.36 },
  ];
  for (const lb of lobes) {
    const grad = ctx.createRadialGradient(lb.x, lb.y, 4, lb.x, lb.y, lb.r);
    grad.addColorStop(0, `rgba(255, 252, 248, ${lb.a})`);
    grad.addColorStop(0.5, `rgba(222, 217, 210, ${lb.a * 0.72})`);
    grad.addColorStop(1, 'rgba(196, 190, 182, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(lb.x, lb.y, lb.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle internal grain specks for dusty concrete texture
  for (let i = 0; i < 160; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.random() * 88;
    const px = 128 + Math.cos(ang) * rad;
    const py = 128 + Math.sin(ang) * rad;
    const pr = 1.5 + Math.random() * 3.5;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(90,82,76,0.08)';
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeConcreteTexture(
  baseHex: string,
  gridRows: number,
  gridCols: number,
  withWindows: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 600; i++) {
    const gx = Math.random() * size;
    const gy = Math.random() * size;
    const alpha = Math.random() * 0.08;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(15,23,42,${alpha})`;
    ctx.fillRect(gx, gy, 2 + Math.random() * 5, 2 + Math.random() * 5);
  }
  for (let s = 0; s < 14; s++) {
    const sx = Math.random() * size;
    ctx.fillStyle = 'rgba(15,23,42,0.06)';
    ctx.fillRect(sx, 0, 2 + Math.random() * 4, size);
  }

  ctx.strokeStyle = 'rgba(15,23,42,0.22)';
  ctx.lineWidth = 2;
  for (let r = 1; r < gridRows; r++) {
    const y = (r / gridRows) * size;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  for (let c = 1; c < gridCols; c++) {
    const x = (c / gridCols) * size;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }

  if (withWindows) {
    const padX = 22;
    const padY = 42;
    const cols = Math.max(2, gridCols);
    const cellW = size / cols;
    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + padX * 0.65;
      const ww = cellW - padX * 1.3;
      const wy = padY;
      const wh = size - padY * 1.85;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
      const grad = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
      grad.addColorStop(0, '#38bdf8');
      grad.addColorStop(0.45, '#1e3a5f');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, ww, wh);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(wx + ww * 0.48, wy, 3, wh);
      ctx.fillRect(wx, wy + wh * 0.55, ww, 3);
      if (c % 2 === 0) {
        ctx.fillStyle = 'rgba(251,191,36,0.22)';
        ctx.fillRect(wx + 3, wy + wh * 0.6, ww * 0.42, wh * 0.34);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(wx - 6, wy + wh + 3, ww + 12, 5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function makeBrickTexture(baseHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const bh = size / rows;
  const bw = size / cols;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : bw * 0.5;
    for (let c = -1; c <= cols; c++) {
      ctx.fillStyle = baseHex;
      ctx.globalAlpha = 0.85 + Math.random() * 0.15;
      ctx.fillRect(c * bw + offset + 3, r * bh + 3, bw - 6, bh - 6);
    }
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, size - 22, size, 12);
  ctx.fillStyle = '#0f172a';
  for (let x = -20; x < size + 20; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, size - 22);
    ctx.lineTo(x + 12, size - 22);
    ctx.lineTo(x + 2, size - 10);
    ctx.lineTo(x - 10, size - 10);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

const _worldPos = new THREE.Vector3();

export class DestructibleBuildingSystem {
  public readonly group = new THREE.Group();
  public buildings: DestructibleBuilding[] = [];
  public parts: DestructiblePart[] = [];

  private worldColliders: ColliderBox[] = [];
  private walkableDecks: WalkableDeck[] = [];
  private shootableMeshes: THREE.Object3D[] = [];
  private rubbleColliders: ColliderBox[] = [];
  private rubbleDecks: WalkableDeck[] = [];
  private riderBuildingId: string | null = null;
  private riderLocalOffset = new THREE.Vector3();
  private riderPrevWorld = new THREE.Vector3();
  private riderNextWorld = new THREE.Vector3();

  private debris: DebrisChunk[] = [];
  private dustClouds: DustPlume[] = [];
  private dustGrit: DustGrit[] = [];
  private gritGeo: THREE.BufferGeometry;
  private gritPositions: Float32Array;
  private gritPoints: THREE.Points;
  private gritMat: THREE.PointsMaterial;

  private debrisGeo = new THREE.BoxGeometry(1, 1, 1);
  private softDustTex: THREE.CanvasTexture;
  private textures: THREE.Texture[] = [];
  private materials: THREE.Material[] = [];
  private pillarMat: THREE.MeshStandardMaterial;
  private slabMat: THREE.MeshStandardMaterial;
  private steelMat: THREE.MeshStandardMaterial;
  private snowCapMat: THREE.MeshStandardMaterial;
  private windowWallTex: THREE.CanvasTexture;
  private brickWallTex: THREE.CanvasTexture;
  private rubbleMat: THREE.MeshStandardMaterial;
  private dustPalette = [0xe7e5e4, 0xd6d3d1, 0xbcb8b1, 0xa8a29e, 0x8d8882, 0x6b655f];
  private maxAnisotropy: number;

  constructor(maxAnisotropy: number) {
    this.maxAnisotropy = maxAnisotropy;
    const concreteTex = makeConcreteTexture('#94a3b8', 2, 2, false, maxAnisotropy);
    this.windowWallTex = makeConcreteTexture('#cbd5e1', 1, 2, true, maxAnisotropy);
    this.brickWallTex = makeBrickTexture('#9a3412', maxAnisotropy);
    this.textures.push(concreteTex, this.windowWallTex, this.brickWallTex);

    this.pillarMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      map: concreteTex,
      roughness: 0.78,
      metalness: 0.14,
    });
    this.slabMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      map: concreteTex,
      roughness: 0.85,
      metalness: 0.12,
    });
    this.steelMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.38,
      metalness: 0.78,
    });
    this.snowCapMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.rubbleMat = new THREE.MeshStandardMaterial({
      color: 0x78716c,
      roughness: 0.95,
      metalness: 0.04,
    });
    this.softDustTex = makeSoftDustTexture();
    this.textures.push(this.softDustTex);

    this.gritPositions = new Float32Array(MAX_GRIT * 3);
    this.gritGeo = new THREE.BufferGeometry();
    this.gritGeo.setAttribute('position', new THREE.BufferAttribute(this.gritPositions, 3));
    this.gritGeo.setDrawRange(0, 0);
    this.gritMat = new THREE.PointsMaterial({
      color: 0xd6d3d1,
      size: 0.42,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.gritPoints = new THREE.Points(this.gritGeo, this.gritMat);
    this.gritPoints.frustumCulled = false;
    this.group.add(this.gritPoints);

    this.materials.push(
      this.pillarMat,
      this.slabMat,
      this.steelMat,
      this.snowCapMat,
      this.rubbleMat,
      this.gritMat
    );
  }

  public bindWorldArrays(
    colliders: ColliderBox[],
    walkableDecks: WalkableDeck[],
    shootableMeshes: THREE.Object3D[]
  ) {
    this.worldColliders = colliders;
    this.walkableDecks = walkableDecks;
    this.shootableMeshes = shootableMeshes;
  }

  private addSolidRubbleVolume(
    cx: number,
    minY: number,
    maxY: number,
    cz: number,
    halfW: number,
    halfD: number,
    addDeck = true
  ) {
    const col: ColliderBox = {
      minX: cx - halfW,
      maxX: cx + halfW,
      minZ: cz - halfD,
      maxZ: cz + halfD,
      minY,
      maxY,
    };
    this.worldColliders.push(col);
    this.rubbleColliders.push(col);

    if (addDeck) {
      const deck: WalkableDeck = {
        minX: cx - halfW - 0.15,
        maxX: cx + halfW + 0.15,
        minZ: cz - halfD - 0.15,
        maxZ: cz + halfD + 0.15,
        topY: maxY,
      };
      this.walkableDecks.push(deck);
      this.rubbleDecks.push(deck);
    }
  }

  public addBuilding(spec: DestructibleBuildingSpec): DestructibleBuilding {
    const mass = spec.width * spec.depth * spec.floors * spec.floorHeight;
    const bldg: DestructibleBuilding = {
      id: spec.id,
      name: spec.name,
      x: spec.x,
      z: spec.z,
      baseY: spec.baseY,
      width: spec.width,
      depth: spec.depth,
      floors: spec.floors,
      floorHeight: spec.floorHeight,
      mass,
      style: spec.style,
      collapsed: false,
      compromisedFloor: -1,
      rubbleHeight: 0,
      crushWaveFloor: -1,
      crushWaveTimer: 0,
      collapseMode: 'standing',
      toppleState: 'standing',
      topplePivot: null,
      toppleAxis: new THREE.Vector3(1, 0, 0),
      toppleDirX: 1,
      toppleDirZ: 0,
      toppleAngle: 0,
      toppleAngularVel: 0,
      toppleTargetAngle: Math.PI * 0.455,
      toppleSpallTimer: 0,
      toppleImpactY: spec.baseY,
      topplePartList: [],
      parts: [],
      pillarsByFloor: new Map(),
    };

    const wallHex =
      spec.wallColor ??
      (spec.style === 'warehouse' ? 0xc2410c : spec.style === 'bunker' ? 0x64748b : 0xcbd5e1);
    const accentHex =
      spec.accentColor ??
      (spec.style === 'tower' ? 0x38bdf8 : spec.style === 'warehouse' ? 0xf59e0b : 0x94a3b8);

    const wallBaseMat = new THREE.MeshStandardMaterial({
      color: wallHex,
      map:
        spec.style === 'warehouse' || spec.style === 'bunker'
          ? this.brickWallTex
          : this.windowWallTex,
      roughness: spec.style === 'tower' ? 0.5 : 0.8,
      metalness: spec.style === 'tower' ? 0.34 : 0.1,
    });
    const accentBandMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      roughness: 0.42,
      metalness: 0.55,
    });
    this.materials.push(wallBaseMat, accentBandMat);

    const halfW = spec.width / 2;
    const halfD = spec.depth / 2;
    const pillarSize = spec.style === 'tower' ? 1.25 : spec.style === 'watchtower' ? 0.78 : 1.0;
    const wallThick = 0.54;
    const slabThick = 0.52;

    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width + 0.9, 0.38, spec.depth + 0.9),
      this.slabMat
    );
    plinth.position.set(spec.x, spec.baseY + 0.14, spec.z);
    plinth.receiveShadow = true;
    this.group.add(plinth);

    const addPart = (
      floor: number,
      role: DestructiblePart['role'],
      cx: number,
      cy: number,
      cz: number,
      w: number,
      h: number,
      d: number,
      hp: number,
      mat: THREE.Material,
      addCollider: boolean,
      addDeck: boolean
    ): DestructiblePart => {
      const geo = new THREE.BoxGeometry(w, h, d);
      const meshMat = (mat as THREE.MeshStandardMaterial).clone();
      this.materials.push(meshMat);
      const mesh = new THREE.Mesh(geo, meshMat);
      mesh.position.set(cx, cy, cz);
      mesh.castShadow = floor < 6;
      mesh.receiveShadow = true;
      this.group.add(mesh);

      let collider: ColliderBox | undefined;
      if (addCollider) {
        const cBox: ColliderBox = {
          minX: cx - w / 2,
          maxX: cx + w / 2,
          minZ: cz - d / 2,
          maxZ: cz + d / 2,
          minY: cy - h / 2,
          maxY: cy + h / 2,
        };
        collider = cBox;
        this.worldColliders.push(cBox);
      }

      let deck: WalkableDeck | undefined;
      if (addDeck) {
        deck = {
          minX: cx - w / 2,
          maxX: cx + w / 2,
          minZ: cz - d / 2,
          maxZ: cz + d / 2,
          topY: cy + h / 2,
        };
        this.walkableDecks.push(deck);
      }

      const partId = `${spec.id}_p${bldg.parts.length}`;
      mesh.userData.destructiblePartId = partId;
      this.shootableMeshes.push(mesh);

      const part: DestructiblePart = {
        id: partId,
        buildingId: spec.id,
        floor,
        role,
        hp,
        maxHp: hp,
        state: 'intact',
        mesh,
        baseColor: meshMat.color.clone(),
        collider,
        deck,
        cx,
        cy,
        cz,
        w,
        h,
        d,
        origY: cy,
        vx: 0,
        vy: 0,
        vz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        collapseDelay: 0,
        wobbleTimer: 0,
        settleTimer: 0,
        impactFired: false,
      };
      bldg.parts.push(part);
      this.parts.push(part);
      return part;
    };

    const pillarOffsets: Array<[number, number]> = [
      [-halfW + pillarSize / 2, -halfD + pillarSize / 2],
      [halfW - pillarSize / 2, -halfD + pillarSize / 2],
      [-halfW + pillarSize / 2, halfD - pillarSize / 2],
      [halfW - pillarSize / 2, halfD - pillarSize / 2],
    ];
    if (spec.width >= 14) {
      pillarOffsets.push([0, -halfD + pillarSize / 2], [0, halfD - pillarSize / 2]);
    }

    const heightHpBonus = Math.min(200, Math.max(0, spec.floors - 3) * 16);

    for (let f = 0; f < spec.floors; f++) {
      const fBaseY = spec.baseY + f * spec.floorHeight;
      const pHeight = spec.floorHeight - slabThick;
      const pCy = fBaseY + pHeight / 2;
      const floorPillars: DestructiblePart[] = [];

      const pillarHp =
        (spec.style === 'bunker' ? 235 : spec.style === 'tower' ? 195 : 165) + heightHpBonus * 0.55;
      const colMat = spec.style === 'watchtower' ? this.steelMat : this.pillarMat;
      for (const [ox, oz] of pillarOffsets) {
        const p = addPart(
          f,
          'pillar',
          spec.x + ox,
          pCy,
          spec.z + oz,
          pillarSize,
          pHeight,
          pillarSize,
          pillarHp,
          colMat,
          true,
          false
        );
        floorPillars.push(p);
      }
      bldg.pillarsByFloor.set(f, floorPillars);

      const simplifiedUpper = f >= 6 && spec.floors >= 9;

      if (spec.style !== 'watchtower') {
        const wallHp = (spec.style === 'bunker' ? 185 : 120) + heightHpBonus * 0.2;
        const innerSpanW = Math.max(2.0, spec.width - pillarSize * 2 - 0.1);
        const innerSpanD = Math.max(2.0, spec.depth - pillarSize * 2 - 0.1);
        const halfPanelW = (innerSpanW - 3.0) / 2;

        if (simplifiedUpper) {
          addPart(f, 'wall', spec.x, pCy, spec.z + halfD - wallThick / 2, innerSpanW, pHeight, wallThick, wallHp, wallBaseMat, true, false);
          addPart(f, 'wall', spec.x, pCy, spec.z - halfD + wallThick / 2, innerSpanW, pHeight, wallThick, wallHp, wallBaseMat, true, false);
          addPart(f, 'wall', spec.x - halfW + wallThick / 2, pCy, spec.z, wallThick, pHeight, innerSpanD, wallHp, wallBaseMat, true, false);
          addPart(f, 'wall', spec.x + halfW - wallThick / 2, pCy, spec.z, wallThick, pHeight, innerSpanD, wallHp, wallBaseMat, true, false);
        } else {
          if (f === 0 && innerSpanW > 5.4 && halfPanelW > 1.0) {
            addPart(f, 'wall', spec.x - (1.5 + halfPanelW / 2), pCy, spec.z + halfD - wallThick / 2, halfPanelW, pHeight, wallThick, wallHp, wallBaseMat, true, false);
            addPart(f, 'wall', spec.x + (1.5 + halfPanelW / 2), pCy, spec.z + halfD - wallThick / 2, halfPanelW, pHeight, wallThick, wallHp, wallBaseMat, true, false);
            addPart(f, 'wall', spec.x - (1.5 + halfPanelW / 2), pCy, spec.z - halfD + wallThick / 2, halfPanelW, pHeight, wallThick, wallHp, wallBaseMat, true, false);
            addPart(f, 'wall', spec.x + (1.5 + halfPanelW / 2), pCy, spec.z - halfD + wallThick / 2, halfPanelW, pHeight, wallThick, wallHp, wallBaseMat, true, false);
          } else {
            const segW = innerSpanW / 2;
            addPart(f, 'wall', spec.x - segW / 2, pCy, spec.z + halfD - wallThick / 2, segW - 0.08, pHeight, wallThick, wallHp, wallBaseMat, true, false);
            addPart(f, 'wall', spec.x + segW / 2, pCy, spec.z + halfD - wallThick / 2, segW - 0.08, pHeight, wallThick, wallHp, wallBaseMat, true, false);
            addPart(f, 'wall', spec.x - segW / 2, pCy, spec.z - halfD + wallThick / 2, segW - 0.08, pHeight, wallThick, wallHp, wallBaseMat, true, false);
            addPart(f, 'wall', spec.x + segW / 2, pCy, spec.z - halfD + wallThick / 2, segW - 0.08, pHeight, wallThick, wallHp, wallBaseMat, true, false);
          }

          const segD = innerSpanD / 2;
          addPart(f, 'wall', spec.x - halfW + wallThick / 2, pCy, spec.z - segD / 2, wallThick, pHeight, segD - 0.08, wallHp, wallBaseMat, true, false);
          addPart(f, 'wall', spec.x - halfW + wallThick / 2, pCy, spec.z + segD / 2, wallThick, pHeight, segD - 0.08, wallHp, wallBaseMat, true, false);
          addPart(f, 'wall', spec.x + halfW - wallThick / 2, pCy, spec.z - segD / 2, wallThick, pHeight, segD - 0.08, wallHp, wallBaseMat, true, false);
          addPart(f, 'wall', spec.x + halfW - wallThick / 2, pCy, spec.z + segD / 2, wallThick, pHeight, segD - 0.08, wallHp, wallBaseMat, true, false);
        }
      }

      const isRoof = f === spec.floors - 1;
      const slabCy = fBaseY + pHeight + slabThick / 2;
      const slab = addPart(
        f,
        isRoof ? 'roof' : 'slab',
        spec.x,
        slabCy,
        spec.z,
        spec.width + 0.35,
        slabThick,
        spec.depth + 0.35,
        240 + heightHpBonus * 0.4,
        isRoof && spec.snowy ? this.snowCapMat : isRoof ? accentBandMat : this.slabMat,
        false,
        true
      );

      if (isRoof) {
        const rim = new THREE.Mesh(
          new THREE.BoxGeometry(spec.width + 0.55, 0.36, spec.depth + 0.55),
          accentBandMat
        );
        rim.position.y = slabThick / 2 + 0.16;
        slab.mesh.add(rim);

        if (spec.style === 'tower') {
          const spireH = Math.min(14, 4.5 + spec.floors * 0.45);
          const spireBase = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 2.6), this.steelMat);
          spireBase.position.y = slabThick / 2 + 0.65;
          const spirePole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.1, 0.22, spireH, 8),
            this.steelMat
          );
          spirePole.position.y = slabThick / 2 + 1.0 + spireH / 2;
          const beacon = new THREE.Mesh(
            new THREE.SphereGeometry(0.32, 8, 8),
            new THREE.MeshBasicMaterial({ color: 0xef4444 })
          );
          beacon.position.y = slabThick / 2 + 1.1 + spireH;
          slab.mesh.add(spireBase, spirePole, beacon);
        }
      }
    }

    this.buildings.push(bldg);
    return bldg;
  }

  public findSurfaceHit(
    x: number,
    y: number,
    z: number,
    margin = 0.32
  ): DestructiblePart | null {
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      if (p.state !== 'intact') continue;
      if (
        Math.abs(x - p.mesh.position.x) <= p.w / 2 + margin &&
        Math.abs(y - p.mesh.position.y) <= p.h / 2 + margin &&
        Math.abs(z - p.mesh.position.z) <= p.d / 2 + margin
      ) {
        return p;
      }
    }
    return null;
  }

  private removePartFromWorld(part: DestructiblePart) {
    if (part.collider) {
      const idx = this.worldColliders.indexOf(part.collider);
      if (idx !== -1) this.worldColliders.splice(idx, 1);
      part.collider = undefined;
    }
    if (part.deck) {
      const idx = this.walkableDecks.indexOf(part.deck);
      if (idx !== -1) this.walkableDecks.splice(idx, 1);
      part.deck = undefined;
    }
    const sIdx = this.shootableMeshes.indexOf(part.mesh);
    if (sIdx !== -1) this.shootableMeshes.splice(sIdx, 1);
  }

  private launchPartFalling(
    part: DestructiblePart,
    blastX: number,
    blastY: number,
    blastZ: number,
    power: number,
    delay: number,
    straightImplosion = false
  ) {
    if (part.state !== 'intact' && part.state !== 'toppling') return;
    if (part.state === 'toppling') {
      part.mesh.getWorldPosition(_worldPos);
      this.group.add(part.mesh);
      part.mesh.position.copy(_worldPos);
    }
    part.state = 'falling';
    part.collapseDelay = delay;
    part.impactFired = false;
    part.settleTimer = 0;
    part.ejectOnImpact = straightImplosion && (part.role === 'slab' || part.role === 'roof');
    this.removePartFromWorld(part);

    const dx = part.mesh.position.x - blastX;
    const dy = part.mesh.position.y - blastY;
    const dz = part.mesh.position.z - blastZ;
    const d = Math.hypot(dx, dy, dz) || 1;
    const nx = dx / d;
    const nz = dz / d;
    const lateralSpread = (Math.random() - 0.5) * 1.8;

    if (part.role === 'slab' || part.role === 'roof') {
      if (straightImplosion) {
        // Real structural implosion: slabs drop purely straight down inside footprint with tiny inward pull!
        const distOut = Math.hypot(dx, dz) || 1;
        const ix = -dx / distOut;
        const iz = -dz / distOut;
        part.vx = ix * (0.25 + Math.random() * 0.45);
        part.vy = -2.4 - Math.random() * 0.9;
        part.vz = iz * (0.25 + Math.random() * 0.45);
        part.vrx = (Math.random() - 0.5) * 0.08;
        part.vry = 0;
        part.vrz = (Math.random() - 0.5) * 0.08;
      } else {
        part.vx = nx * power * 0.42 + lateralSpread * 0.4;
        part.vy = 0.5 + Math.random() * 0.9;
        part.vz = nz * power * 0.42 + lateralSpread * 0.4;
        part.vrx = (Math.random() - 0.5) * 0.45;
        part.vry = (Math.random() - 0.5) * 0.18;
        part.vrz = (Math.random() - 0.5) * 0.45;
      }
    } else if (straightImplosion) {
      // Real implosion: columns & walls buckle INWARD toward the center and drop with gravity — NO exploding outward!
      const distOut = Math.hypot(dx, dz) || 1;
      const ix = -dx / distOut;
      const iz = -dz / distOut;
      const inwardPull = 1.6 + Math.random() * 2.2;
      part.vx = ix * inwardPull + (Math.random() - 0.5) * 0.4;
      part.vy = -1.6 - Math.random() * 1.4;
      part.vz = iz * inwardPull + (Math.random() - 0.5) * 0.4;
      part.vrx = (Math.random() - 0.5) * 1.5;
      part.vry = (Math.random() - 0.5) * 0.6;
      part.vrz = (Math.random() - 0.5) * 1.5;
    } else {
      const outMult = 0.85 + Math.random() * 0.85;
      const distOut = Math.hypot(dx, dz) || 1;
      const ox = dx / distOut;
      const oz = dz / distOut;
      part.vx = ox * power * outMult + lateralSpread;
      part.vy = 1.6 + Math.random() * 3.4 + power * 0.28;
      part.vz = oz * power * outMult + lateralSpread;
      part.vrx = (Math.random() - 0.5) * 3.8;
      part.vry = (Math.random() - 0.5) * 2.8;
      part.vrz = (Math.random() - 0.5) * 3.8;
    }
  }

  public spawnDebrisBurst(x: number, y: number, z: number, count: number, colorHex: number, power = 8) {
    for (let i = 0; i < count; i++) {
      if (this.debris.length >= MAX_DEBRIS) {
        const old = this.debris.shift();
        if (old) {
          this.group.remove(old.mesh);
          (old.mesh.material as THREE.Material).dispose();
        }
      }
      // Varied jagged architectural shards: concrete slabs, twisted steel beams, glass splinters & stone chunks!
      const kind = i % 4;
      let sx: number;
      let sy: number;
      let sz: number;
      let chunkColor: number;
      let roughness = 0.88;
      let metalness = 0.1;
      if (kind === 0) {
        // Long fractured concrete/masonry slab
        sx = 0.8 + Math.random() * 1.15;
        sy = 0.18 + Math.random() * 0.22;
        sz = 0.55 + Math.random() * 0.85;
        chunkColor = colorHex;
      } else if (kind === 1) {
        // Slender twisted steel I-beam girder
        sx = 0.16 + Math.random() * 0.14;
        sy = 0.16 + Math.random() * 0.14;
        sz = 1.2 + Math.random() * 1.4;
        chunkColor = 0x334155;
        roughness = 0.36;
        metalness = 0.78;
      } else if (kind === 2) {
        // Shattered flat blue curtain-glass shard
        sx = 0.55 + Math.random() * 0.7;
        sy = 0.06 + Math.random() * 0.06;
        sz = 0.45 + Math.random() * 0.65;
        chunkColor = 0x7dd3fc;
        roughness = 0.14;
        metalness = 0.62;
      } else {
        // Irregular jagged dark rubble wedge
        sx = 0.35 + Math.random() * 0.65;
        sy = 0.28 + Math.random() * 0.48;
        sz = 0.42 + Math.random() * 0.72;
        chunkColor = 0x57534e;
      }
      const mat = new THREE.MeshStandardMaterial({
        color: chunkColor,
        roughness,
        metalness,
      });
      const mesh = new THREE.Mesh(this.debrisGeo, mat);
      mesh.scale.set(sx, sy, sz);
      mesh.position.set(
        x + (Math.random() - 0.5) * 2.4,
        y + (Math.random() - 0.3) * 1.6,
        z + (Math.random() - 0.5) * 2.4
      );
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.group.add(mesh);

      const ang = Math.random() * Math.PI * 2;
      const spd = (0.42 + Math.random() * 1.15) * power;
      this.debris.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 2.2 + Math.random() * power * 0.78,
        vz: Math.sin(ang) * spd,
        vrx: (Math.random() - 0.5) * 7.8,
        vry: (Math.random() - 0.5) * 7.8,
        vrz: (Math.random() - 0.5) * 7.8,
        life: 0,
        maxLife: 5.5 + Math.random() * 3.5,
        size: Math.max(sx, sy, sz) * 0.45,
      });
    }
  }

  public getSoftDustTexture(): THREE.CanvasTexture {
    return this.softDustTex;
  }

  public spawnDustGrit(x: number, y: number, z: number, count: number, spread = 8) {
    for (let i = 0; i < count; i++) {
      if (this.dustGrit.length >= MAX_GRIT) {
        this.dustGrit.shift();
      }
      this.dustGrit.push({
        x: x + (Math.random() - 0.5) * spread,
        y: y + Math.random() * 5,
        z: z + (Math.random() - 0.5) * spread,
        vx: (Math.random() - 0.5) * 4.2,
        vy: -0.6 - Math.random() * 2.2,
        vz: (Math.random() - 0.5) * 4.2,
        life: 0,
        maxLife: 4.5 + Math.random() * 5.0,
      });
    }
  }

  public spawnDustPlume(x: number, y: number, z: number, count: number, scaleMult = 1, outwardBurst = false) {
    const actualCount = Math.min(Math.round(count * (outwardBurst ? 2.6 : 1.55)), 92);
    for (let i = 0; i < actualCount; i++) {
      if (this.dustClouds.length >= MAX_DUST) {
        const old = this.dustClouds.shift();
        if (old) {
          this.group.remove(old.sprite);
          (old.sprite.material as THREE.Material).dispose();
        }
      }
      const colorHex = this.dustPalette[Math.floor(Math.random() * this.dustPalette.length)];
      const mat = new THREE.SpriteMaterial({
        map: this.softDustTex,
        color: colorHex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        rotation: Math.random() * Math.PI * 2,
      });
      const sprite = new THREE.Sprite(mat);
      const spread = 5.4 * scaleMult;
      sprite.position.set(
        x + (Math.random() - 0.5) * spread,
        y + Math.random() * (outwardBurst ? 3.6 : 2.6),
        z + (Math.random() - 0.5) * spread
      );
      const startScale = (2.3 + Math.random() * 2.2) * scaleMult;
      sprite.scale.setScalar(startScale);
      this.group.add(sprite);

      const ang = Math.random() * Math.PI * 2;
      const hSpeed = outwardBurst
        ? (8.0 + Math.random() * 11.5) * scaleMult
        : (Math.random() - 0.5) * 6.2 * scaleMult;
      const endScale = startScale * (4.4 + Math.random() * 2.6);
      this.dustClouds.push({
        sprite,
        vx: outwardBurst ? Math.cos(ang) * hSpeed : hSpeed,
        vy: outwardBurst ? 0.6 + Math.random() * 3.8 : 1.8 + Math.random() * 4.2 * scaleMult,
        vz: outwardBurst ? Math.sin(ang) * hSpeed : (Math.random() - 0.5) * 6.2 * scaleMult,
        life: 0,
        maxLife: 8.5 + Math.random() * 6.5 + (outwardBurst ? 4.2 : 0),
        startScale,
        endScale,
        baseOpacity: 0.64 + Math.random() * 0.28,
        rotSpeed: (Math.random() - 0.5) * 0.36,
        radius: endScale * 0.48,
      });
    }
    if (outwardBurst) {
      this.spawnDustGrit(x, y + 2.0, z, Math.min(60, Math.round(18 * scaleMult)), 12 * scaleMult);
    }
  }

  /**
   * Spawns a roaring upper-floor fire puff (orange/yellow flame + towering dense dark smoke column).
   */
  public spawnFireBurst(x: number, y: number, z: number, width: number, depth: number, sourceBuildingId?: string) {
    // 1. Hot flickering orange/amber flame puffs
    const flameColors = [0xfef08a, 0xfbbf24, 0xf97316, 0xef4444];
    for (let i = 0; i < 6; i++) {
      if (this.dustClouds.length >= MAX_DUST) {
        const old = this.dustClouds.shift();
        if (old) {
          this.group.remove(old.sprite);
          (old.sprite.material as THREE.Material).dispose();
        }
      }
      const mat = new THREE.SpriteMaterial({
        map: this.softDustTex,
        color: flameColors[Math.floor(Math.random() * flameColors.length)],
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        rotation: Math.random() * Math.PI * 2,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(
        x + (Math.random() - 0.5) * width * 0.9,
        y + Math.random() * 3.0,
        z + (Math.random() - 0.5) * depth * 0.9
      );
      const startScale = 3.2 + Math.random() * 3.0;
      sprite.scale.setScalar(startScale);
      this.group.add(sprite);
      this.dustClouds.push({
        sprite,
        vx: (Math.random() - 0.5) * 2.8,
        vy: 3.8 + Math.random() * 4.8,
        vz: (Math.random() - 0.5) * 2.8,
        life: 0,
        maxLife: 1.0 + Math.random() * 0.85,
        startScale,
        endScale: startScale * 2.35,
        baseOpacity: 0.92,
        rotSpeed: (Math.random() - 0.5) * 1.1,
        radius: startScale * 0.65,
        isFire: true,
        sourceBuildingId,
      });
    }

    // 2. Massive dark rising smoke & ash plume above the fire
    const smokeColors = [0x1c1917, 0x292524, 0x44403c, 0x57534e, 0x6b655f];
    for (let i = 0; i < 7; i++) {
      if (this.dustClouds.length >= MAX_DUST) {
        const old = this.dustClouds.shift();
        if (old) {
          this.group.remove(old.sprite);
          (old.sprite.material as THREE.Material).dispose();
        }
      }
      const mat = new THREE.SpriteMaterial({
        map: this.softDustTex,
        color: smokeColors[Math.floor(Math.random() * smokeColors.length)],
        transparent: true,
        opacity: 0,
        depthWrite: false,
        rotation: Math.random() * Math.PI * 2,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(
        x + (Math.random() - 0.5) * width * 0.85,
        y + 2.4 + Math.random() * 3.2,
        z + (Math.random() - 0.5) * depth * 0.85
      );
      const startScale = 4.2 + Math.random() * 3.4;
      sprite.scale.setScalar(startScale);
      this.group.add(sprite);
      const endScale = startScale * (4.4 + Math.random() * 1.8);
      this.dustClouds.push({
        sprite,
        vx: (Math.random() - 0.5) * 5.8 + 2.4,
        vy: 5.8 + Math.random() * 5.2,
        vz: (Math.random() - 0.5) * 5.8,
        life: 0,
        maxLife: 10.0 + Math.random() * 6.5,
        startScale,
        endScale,
        baseOpacity: 0.88,
        rotSpeed: (Math.random() - 0.5) * 0.34,
        radius: endScale * 0.44,
        sourceBuildingId,
      });
    }
  }

  /**
   * Massive 3-tier 360° rolling concrete dust wall that slides and funnels down street corridors!
   */
  public spawnGroundSurge(
    x: number,
    groundY: number,
    z: number,
    radius: number,
    count = 54,
    sourceBuildingId?: string
  ) {
    const scaleMult = Math.max(2.4, Math.min(5.6, radius / 10));
    // Three stacked rings: crushing low front + thick mid wall + towering upper curtain!
    const layers = [
      { yOff: 1.6, hScale: 1.25, spdMult: 1.28, opacity: 0.94, count: Math.max(26, Math.round(count * 0.68)) },
      { yOff: 7.0, hScale: 1.55, spdMult: 0.98, opacity: 0.86, count: Math.max(22, Math.round(count * 0.55)) },
      { yOff: 14.0, hScale: 1.85, spdMult: 0.72, opacity: 0.74, count: Math.max(16, Math.round(count * 0.4)) },
    ];
    for (const layer of layers) {
      for (let i = 0; i < layer.count; i++) {
        if (this.dustClouds.length >= MAX_DUST) {
          const old = this.dustClouds.shift();
          if (old) {
            this.group.remove(old.sprite);
            (old.sprite.material as THREE.Material).dispose();
          }
        }
        const ang = (i / layer.count) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
        const colorHex = this.dustPalette[i % this.dustPalette.length];
        const mat = new THREE.SpriteMaterial({
          map: this.softDustTex,
          color: colorHex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          rotation: Math.random() * Math.PI * 2,
        });
        const sprite = new THREE.Sprite(mat);
        const startR = 2.0 + Math.random() * (radius * 0.28);
        const startScale = (4.6 + Math.random() * 2.8) * scaleMult * 0.82 * layer.hScale;
        sprite.position.set(
          x + Math.cos(ang) * startR,
          groundY + layer.yOff + Math.random() * 2.8,
          z + Math.sin(ang) * startR
        );
        sprite.scale.setScalar(startScale);
        this.group.add(sprite);

        const surgeSpeed = (18.5 + Math.random() * 12.5) * layer.spdMult * (0.9 + scaleMult * 0.25);
        const endScale = startScale * (4.8 + Math.random() * 2.6);
        this.dustClouds.push({
          sprite,
          vx: Math.cos(ang) * surgeSpeed,
          vy: 0.4 + Math.random() * 2.0,
          vz: Math.sin(ang) * surgeSpeed,
          life: 0,
          maxLife: 15.0 + Math.random() * 10.0,
          startScale,
          endScale,
          baseOpacity: Math.min(0.96, layer.opacity + (Math.random() - 0.5) * 0.08),
          rotSpeed: (Math.random() - 0.5) * 0.26,
          radius: endScale * 0.52,
          isGroundSurge: true,
          sourceBuildingId,
        });
      }
    }
    this.spawnDustGrit(x, groundY + 4.5, z, 140, radius * 1.65);
  }

  /**
   * Ignites a standing building at the struck floor.
   * Skyscrapers (floors >= 5) stay burning for a long time without collapsing on the first hit!
   */
  public igniteBuilding(
    bldg: DestructibleBuilding,
    floor: number,
    callbacks?: DestructionCallbacks,
    delaySeconds?: number
  ): boolean {
    if (bldg.collapsed) return false;
    const isSkyscraper = bldg.floors >= 5;
    const initialDelay = delaySeconds ?? (isSkyscraper ? 18.0 + Math.random() * 10.0 : 5.5 + Math.random() * 3.0);
    const clampedFloor = Math.max(0, Math.min(bldg.floors - 1, floor));
    if (!bldg.fireActive) {
      bldg.fireActive = true;
      bldg.fireFloor = clampedFloor;
      bldg.fireTimer = initialDelay;
      bldg.fireEmitTimer = 0.02;
      bldg.fireSfxTimer = 0.2;
      callbacks?.onBanner?.(
        isSkyscraper
          ? `ARRANHA-CÉU EM CHAMAS (${clampedFloor + 1}º ANDAR): ${bldg.name.toUpperCase()}!`
          : `INCÊNDIO NO ${clampedFloor + 1}º ANDAR: ${bldg.name.toUpperCase()}!`
      );
      callbacks?.onTremor?.(0.38, 0.85);
      const fy = bldg.baseY + clampedFloor * bldg.floorHeight + bldg.floorHeight * 0.5;
      this.spawnFireBurst(bldg.x, fy, bldg.z, bldg.width, bldg.depth, bldg.id);
      this.spawnDustPlume(bldg.x, fy, bldg.z, 18, 2.2, true);
    } else {
      // Subsequent explosions intensify the blaze and gradually bring collapse closer
      const fy = bldg.baseY + clampedFloor * bldg.floorHeight + bldg.floorHeight * 0.5;
      this.spawnFireBurst(bldg.x, fy, bldg.z, bldg.width * 1.15, bldg.depth * 1.15, bldg.id);
      this.spawnDustPlume(bldg.x, fy, bldg.z, 14, 2.1, true);
      bldg.fireTimer = Math.max(1.2, (bldg.fireTimer ?? initialDelay) - (isSkyscraper ? 3.8 : 2.2));
      if (clampedFloor < (bldg.fireFloor ?? clampedFloor)) {
        bldg.fireFloor = clampedFloor;
      }
    }
    return true;
  }

  /**
   * Returns 0..1 dust density around a world point (used to thicken atmospheric haze inside huge clouds).
   */
  public sampleDustDensityAt(x: number, y: number, z: number): number {
    let density = 0;
    for (let i = 0; i < this.dustClouds.length; i++) {
      const c = this.dustClouds[i];
      if (c.isFire) continue;
      const t = THREE.MathUtils.clamp(c.life / c.maxLife, 0, 1);
      const envelope = t < 0.1 ? t / 0.1 : Math.pow(1 - t, 1.15);
      if (envelope <= 0.06) continue;
      const curR = THREE.MathUtils.lerp(c.startScale, c.endScale, 1 - Math.pow(1 - t, 2)) * 0.52;
      const dx = x - c.sprite.position.x;
      const dy = y - c.sprite.position.y;
      const dz = z - c.sprite.position.z;
      const d = Math.hypot(dx, dy * 1.08, dz);
      if (d < curR) {
        const contrib = (1 - d / curR) * envelope * (c.isGroundSurge ? 0.78 : 0.48);
        density += contrib;
        if (density >= 1.35) return 1;
      }
    }
    return THREE.MathUtils.clamp(density, 0, 1);
  }

  private checkBuildingIntegrity(
    bldg: DestructibleBuilding,
    blastX: number,
    blastY: number,
    blastZ: number,
    callbacks: DestructionCallbacks
  ) {
    if (bldg.collapsed) return;

    let triggerFloor = -1;
    let weakVecX = 0;
    let weakVecZ = 0;
    let brokenRatioAtFloor = 0;
    for (let f = 0; f < bldg.floors; f++) {
      const floorPillars = bldg.pillarsByFloor.get(f) ?? [];
      if (floorPillars.length === 0) continue;
      let intactCount = 0;
      let brokenCount = 0;
      let bxSum = 0;
      let bzSum = 0;
      for (const p of floorPillars) {
        if (p.state === 'intact') {
          intactCount++;
        } else {
          brokenCount++;
          bxSum += p.cx - bldg.x;
          bzSum += p.cz - bldg.z;
        }
      }
      const ratio = intactCount / floorPillars.length;
      if (ratio <= 0.6) {
        triggerFloor = f;
        brokenRatioAtFloor = 1 - ratio;
        if (brokenCount > 0) {
          weakVecX = bxSum / brokenCount;
          weakVecZ = bzSum / brokenCount;
        }
        break;
      }
    }

    if (triggerFloor === -1) return;

    // Skyscrapers (5+ floors) don't always collapse immediately on the first structural breach:
    // if not yet burning and not totally severed, let them stay standing on fire first!
    if (bldg.floors >= 5 && !bldg.fireActive && brokenRatioAtFloor < 0.78) {
      this.igniteBuilding(bldg, triggerFloor, callbacks);
      return;
    }

    bldg.collapsed = true;
    bldg.compromisedFloor = triggerFloor;

    const floorsAffected = bldg.floors - triggerFloor;
    const shearY = bldg.baseY + triggerFloor * bldg.floorHeight;
    const massFactor = Math.min(2.8, Math.pow(bldg.mass / 3600, 0.42));

    // Decide realistically between WEIGHTED STRAIGHT-DOWN IMPLOSION (pancaking, blowing everything outward!)
    // vs. WEIGHTED ASYMMETRIC TOPPLING!
    let dirX = weakVecX;
    let dirZ = weakVecZ;
    let mag = Math.hypot(dirX, dirZ);
    if (mag < 0.8) {
      dirX = blastX - bldg.x;
      dirZ = blastZ - bldg.z;
      mag = Math.hypot(dirX, dirZ);
    }

    // Symmetrical failure, heavy multi-story core collapse, OR very high destruction ratio -> STRAIGHT-DOWN CRUSH!
    const forceStraightImplosion =
      brokenRatioAtFloor >= 0.78 ||
      mag < 2.2 ||
      (floorsAffected >= 6 && Math.random() < 0.48);

    if (!forceStraightImplosion && floorsAffected >= 2 && mag >= 2.2) {
      if (Math.abs(dirX) >= Math.abs(dirZ)) {
        bldg.toppleDirX = dirX >= 0 ? 1 : -1;
        bldg.toppleDirZ = 0;
      } else {
        bldg.toppleDirX = 0;
        bldg.toppleDirZ = dirZ >= 0 ? 1 : -1;
      }

      const pivotX = bldg.x + bldg.toppleDirX * (bldg.width * 0.46);
      const pivotZ = bldg.z + bldg.toppleDirZ * (bldg.depth * 0.46);
      const pivot = new THREE.Group();
      pivot.position.set(pivotX, shearY, pivotZ);
      this.group.add(pivot);

      bldg.toppleAxis.set(bldg.toppleDirZ, 0, -bldg.toppleDirX).normalize();
      bldg.topplePivot = pivot;
      bldg.toppleState = 'toppling';
      bldg.collapseMode = 'toppling';
      bldg.toppleAngle = 0.015;
      bldg.toppleAngularVel = Math.max(0.05, 0.22 / Math.max(0.75, Math.sqrt(floorsAffected * 0.45)));
      bldg.toppleTargetAngle = Math.PI * 0.455;
      bldg.toppleSpallTimer = 0.1;
      bldg.toppleImpactY = bldg.baseY + 0.5;
      bldg.topplePartList = [];

      for (const part of bldg.parts) {
        if (part.state !== 'intact') continue;
        if (part.floor >= triggerFloor) {
          part.state = 'toppling';
          this.removePartFromWorld(part);
          part.mesh.position.set(part.cx - pivotX, part.cy - shearY, part.cz - pivotZ);
          pivot.add(part.mesh);
          bldg.topplePartList.push(part);
        }
      }

      this.spawnDustPlume(pivotX, shearY + 1.2, pivotZ, 10 + floorsAffected, 1.4, true);
      this.spawnDebrisBurst(pivotX, shearY + 1.0, pivotZ, 14, 0x94a3b8, 9.2);
      callbacks.onCollapseAudio?.(bldg.x, shearY + 1.0, bldg.z, 0.72 * massFactor);
      callbacks.onTremor?.(Math.min(0.68, 0.36 * massFactor), 1.4);
      callbacks.onBanner?.(`TOMBANDO COM PESO: ${bldg.name.toUpperCase()} (${bldg.floors} ANDARES)!`);
      return;
    }

    // STRAIGHT-DOWN PROGRESSIVE CRUSH / IMPLOSION — heavy upper floors crush downward AND upward through the ENTIRE building!
    bldg.toppleState = 'pancaking';
    bldg.collapseMode = 'pancaking';
    bldg.fireActive = false;
    bldg.crushWaveFloor = triggerFloor;
    bldg.downCrushFloor = triggerFloor;
    bldg.upCrushFloor = triggerFloor + 1;
    bldg.crushWaveTimer = 0.02;
    bldg.rubbleHeight = bldg.baseY + 0.5;

    const collapseIntensity = Math.min(2.2, 0.8 + massFactor * 0.58);
    this.spawnDustPlume(bldg.x, shearY + 1.0, bldg.z, 34 + floorsAffected * 2, 2.75, true);
    this.spawnGroundSurge(bldg.x, bldg.baseY, bldg.z, Math.max(bldg.width, bldg.depth) * 2.1, 64, bldg.id);
    this.spawnDebrisBurst(bldg.x, shearY + 1.2, bldg.z, 26 + floorsAffected, 0x94a3b8, 11.8);
    callbacks.onShockwave?.(bldg.x, bldg.baseY + 0.4, bldg.z, Math.max(bldg.width, bldg.depth) * 1.45);
    callbacks.onChargeFlash?.(bldg.x, shearY + 0.8, bldg.z, Math.max(bldg.width, bldg.depth) * 0.55);
    callbacks.onCollapseAudio?.(bldg.x, shearY + 1.0, bldg.z, collapseIntensity);
    callbacks.onTremor?.(collapseIntensity, 2.4 + floorsAffected * 0.28);
    callbacks.onCrushArea?.(
      bldg.x,
      shearY + 1.0,
      bldg.z,
      Math.max(bldg.width, bldg.depth) * 0.92,
      90 + floorsAffected * 18
    );
    callbacks.onBanner?.(`IMPLOSÃO! ${bldg.name.toUpperCase()} DESMORONANDO!`);
  }

  /**
   * Controlled multi-stage demolition implosion:
   * Phase 1: Rapid sequential demolition charges pop floor-by-floor with suction dust puffs & core flashes.
   * Phase 2: Expanding radial shockwave blows walls outward as heavy slabs pancake straight down.
   */
  public triggerControlledImplosion(bldg: DestructibleBuilding, callbacks: DestructionCallbacks): boolean {
    if (bldg.collapsed) return false;
    bldg.collapsed = true;
    bldg.fireActive = false;
    bldg.compromisedFloor = 0;
    bldg.collapseMode = 'imploding';
    bldg.toppleState = 'pancaking';
    bldg.implosionPreTimer = 0.05;
    bldg.implosionPrePops = 0;
    bldg.crushWaveFloor = 0;
    bldg.downCrushFloor = 0;
    bldg.upCrushFloor = 1;
    bldg.crushWaveTimer = 0.05;
    bldg.rubbleHeight = bldg.baseY + 0.3;
    callbacks.onBanner?.(`IMPLOSÃO CONTROLADA: ${bldg.name.toUpperCase()}!`);
    callbacks.onTremor?.(0.55, 1.0);
    return true;
  }

  public findStandingBuildingNear(
    x: number,
    z: number,
    dirX: number,
    dirZ: number,
    maxDist = 180
  ): DestructibleBuilding | null {
    let best: DestructibleBuilding | null = null;
    let bestScore = Infinity;
    const mag = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / mag;
    const nz = dirZ / mag;

    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (b.collapsed) continue;
      const dx = b.x - x;
      const dz = b.z - z;
      const d = Math.hypot(dx, dz);
      if (d > maxDist) continue;
      const dot = (dx * nx + dz * nz) / (d || 1);
      // Strongly prefer buildings directly in front of the player's crosshair
      if (dot > 0.55) {
        const score = d * (1.35 - dot);
        if (score < bestScore) {
          bestScore = score;
          best = b;
        }
      } else if (!best && d < 65) {
        bestScore = d + 120;
        best = b;
      }
    }
    return best;
  }

  public findBuildingAtPoint(
    x: number,
    y: number,
    z: number,
    margin = 3.2
  ): DestructibleBuilding | null {
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (b.collapsed) continue;
      const topY = b.baseY + b.floors * b.floorHeight;
      if (
        Math.abs(x - b.x) <= b.width * 0.5 + margin &&
        Math.abs(z - b.z) <= b.depth * 0.5 + margin &&
        y >= b.baseY - 1.0 &&
        y <= topY + margin
      ) {
        return b;
      }
    }
    return null;
  }

  public applyExplosion(
    x: number,
    y: number,
    z: number,
    radius: number,
    maxDmg: number,
    isC4: boolean,
    callbacks: DestructionCallbacks
  ): { hitParts: number; brokenParts: number; collapsedBuildings: number } {
    if (this.parts.length === 0) {
      return { hitParts: 0, brokenParts: 0, collapsedBuildings: 0 };
    }

    const effRadius = isC4 ? radius * 1.02 : radius;
    const structMult = isC4 ? 1.15 : 0.95;
    let hitParts = 0;
    let brokenParts = 0;
    const touchedBuildings = new Set<DestructibleBuilding>();
    const bldgMap = new Map<string, DestructibleBuilding>();
    for (const b of this.buildings) bldgMap.set(b.id, b);

    for (let i = 0; i < this.parts.length; i++) {
      const part = this.parts[i];
      if (part.state !== 'intact') continue;
      // Floors/slabs and roofs are NEVER directly destructible — players must demolish the load-bearing PILLARS!
      if (part.role === 'slab' || part.role === 'roof') continue;

      const nx = THREE.MathUtils.clamp(x, part.cx - part.w / 2, part.cx + part.w / 2);
      const ny = THREE.MathUtils.clamp(y, part.cy - part.h / 2, part.cy + part.h / 2);
      const nz = THREE.MathUtils.clamp(z, part.cz - part.d / 2, part.cz + part.d / 2);
      const dist = Math.hypot(nx - x, ny - y, nz - z);
      if (dist > effRadius) continue;

      const falloff = 1 - dist / effRadius;
      const roleMult = part.role === 'pillar' ? 1.35 : 0.35;
      const dmg = maxDmg * falloff * structMult * roleMult;
      part.hp -= dmg;
      part.wobbleTimer = 0.25;
      hitParts++;

      const hpRatio = THREE.MathUtils.clamp(part.hp / part.maxHp, 0, 1);
      const mat = part.mesh.material as THREE.MeshStandardMaterial;
      mat.color.copy(part.baseColor).multiplyScalar(0.36 + 0.64 * hpRatio);

      const bldg = bldgMap.get(part.buildingId);
      if (bldg) touchedBuildings.add(bldg);

      if (part.hp <= 0) {
        brokenParts++;
        const pColor = part.baseColor.getHex();
        this.launchPartFalling(part, x, y, z, isC4 ? 8.8 : 6.4, 0, false);
        this.spawnDebrisBurst(
          part.cx,
          part.cy,
          part.cz,
          part.role === 'pillar' ? 10 : 7,
          pColor,
          isC4 ? 9.4 : 7.2
        );
        this.spawnDustPlume(part.cx, part.cy, part.cz, 2, 0.95);
        callbacks.onPartBreakAudio?.(part.cx, part.cy, part.cz);
      }
    }

    let collapsedBuildings = 0;
    for (const bldg of touchedBuildings) {
      const wasCollapsed = bldg.collapsed;
      this.checkBuildingIntegrity(bldg, x, y, z, callbacks);
      if (!wasCollapsed && bldg.collapsed) {
        collapsedBuildings++;
      } else if (!bldg.collapsed && (brokenParts > 0 || isC4 || maxDmg >= 70)) {
        // Any heavy explosion hitting a building (especially high up!) ignites it; skyscrapers burn longer before collapsing!
        const hitFloor = Math.max(0, Math.min(bldg.floors - 1, Math.floor((y - bldg.baseY) / bldg.floorHeight)));
        this.igniteBuilding(bldg, hitFloor, callbacks);
      }
    }

    if (brokenParts > 0 && collapsedBuildings === 0) {
      callbacks.onTremor?.(Math.min(0.42, 0.14 + brokenParts * 0.055), 0.55);
    }

    return { hitParts, brokenParts, collapsedBuildings };
  }

  public applyHammerStrike(
    x: number,
    y: number,
    z: number,
    radius: number,
    dmg: number,
    callbacks: DestructionCallbacks
  ): { hitParts: number; brokenParts: number } {
    let hitParts = 0;
    let brokenParts = 0;
    const touchedBuildings = new Set<DestructibleBuilding>();
    const bldgMap = new Map<string, DestructibleBuilding>();
    for (const b of this.buildings) bldgMap.set(b.id, b);

    for (let i = 0; i < this.parts.length; i++) {
      const part = this.parts[i];
      if (part.state !== 'intact') continue;
      // Floors/slabs and roofs cannot be hammered away — smash the structural PILLARS!
      if (part.role === 'slab' || part.role === 'roof') continue;

      const nx = THREE.MathUtils.clamp(x, part.cx - part.w / 2, part.cx + part.w / 2);
      const ny = THREE.MathUtils.clamp(y, part.cy - part.h / 2, part.cy + part.h / 2);
      const nz = THREE.MathUtils.clamp(z, part.cz - part.d / 2, part.cz + part.d / 2);
      const dist = Math.hypot(nx - x, ny - y, nz - z);
      if (dist > radius) continue;

      const roleMult = part.role === 'pillar' ? 1.25 : 0.45;
      part.hp -= dmg * roleMult;
      part.wobbleTimer = 0.22;
      hitParts++;

      const hpRatio = THREE.MathUtils.clamp(part.hp / part.maxHp, 0, 1);
      const mat = part.mesh.material as THREE.MeshStandardMaterial;
      mat.color.copy(part.baseColor).multiplyScalar(0.36 + 0.64 * hpRatio);

      // Chip real minicubes off every hammer strike!
      this.spawnDebrisBurst(nx, ny, nz, 5, part.baseColor.getHex(), 6.8);
      this.spawnDustPlume(nx, ny, nz, 1, 0.72);
      callbacks.onPartBreakAudio?.(nx, ny, nz);

      const bldg = bldgMap.get(part.buildingId);
      if (bldg) touchedBuildings.add(bldg);

      if (part.hp <= 0) {
        brokenParts++;
        this.launchPartFalling(part, x, y, z, 7.6, 0, false);
        this.spawnDebrisBurst(part.cx, part.cy, part.cz, 12, part.baseColor.getHex(), 9.0);
      }
    }

    for (const bldg of touchedBuildings) {
      this.checkBuildingIntegrity(bldg, x, y, z, callbacks);
    }

    if (hitParts > 0) {
      callbacks.onTremor?.(brokenParts > 0 ? 0.34 : 0.16, 0.28);
    }
    return { hitParts, brokenParts };
  }

  public update(
    dt: number,
    getGroundY: (x: number, z: number) => number,
    callbacks?: DestructionCallbacks,
    playerPos?: { x: number; y: number; z: number },
    interactors?: DustInteractor[]
  ): {
    rideDeltaX: number;
    rideDeltaY: number;
    rideDeltaZ: number;
    ridingCollapse: boolean;
    landedFromCollapse: boolean;
  } {
    let rideDeltaX = 0;
    let rideDeltaY = 0;
    let rideDeltaZ = 0;
    let ridingCollapse = false;
    let landedFromCollapse = false;
    const bldgMap = new Map<string, DestructibleBuilding>();
    for (let i = 0; i < this.buildings.length; i++) {
      bldgMap.set(this.buildings[i].id, this.buildings[i]);
    }

    // 000. Active building fires (upper-floor fires roar, char pillars, then trigger FULL downward implosion!)
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (!b.fireActive || b.collapsed) continue;
      const fireFloor = b.fireFloor ?? Math.max(0, b.floors - 2);
      const fy = b.baseY + fireFloor * b.floorHeight + b.floorHeight * 0.5;

      b.fireEmitTimer = (b.fireEmitTimer ?? 0) - dt;
      if (b.fireEmitTimer <= 0) {
        b.fireEmitTimer = 0.14;
        this.spawnFireBurst(b.x, fy, b.z, b.width, b.depth, b.id);
        this.spawnDustPlume(b.x, fy + 1.2, b.z, 3, 1.85, false);
        this.spawnDustGrit(b.x, fy + 2.5, b.z, 8, b.width * 1.3);
      }

      b.fireSfxTimer = (b.fireSfxTimer ?? 0) - dt;
      if (b.fireSfxTimer <= 0) {
        b.fireSfxTimer = 0.72;
        callbacks?.onPartBreakAudio?.(b.x, fy, b.z);
        callbacks?.onTremor?.(0.24, 0.35);
      }

      // Char pillars on the burning floor so players visibly see heat weakening
      const fPillars = b.pillarsByFloor.get(fireFloor) ?? [];
      for (const p of fPillars) {
        if (p.state === 'intact') {
          const mat = p.mesh.material as THREE.MeshStandardMaterial;
          mat.color.lerp(new THREE.Color(0x7c2d12), Math.min(1, dt * 0.45));
        }
      }

      b.fireTimer = (b.fireTimer ?? 18.0) - dt;
      if (b.fireTimer <= 0) {
        // Trigger FULL bidirectional implosion right where the fire raged (collapses UP and ALL THE WAY DOWN to ground!)
        b.fireActive = false;
        b.collapsed = true;
        b.compromisedFloor = fireFloor;
        b.collapseMode = 'pancaking';
        b.toppleState = 'pancaking';
        b.downCrushFloor = fireFloor;
        b.upCrushFloor = fireFloor + 1;
        b.crushWaveFloor = fireFloor;
        b.crushWaveTimer = 0.03;
        b.rubbleHeight = b.baseY + 0.5;
        callbacks?.onChargeFlash?.(b.x, fy, b.z, Math.max(b.width, b.depth) * 0.95);
        callbacks?.onShockwave?.(b.x, fy, b.z, Math.max(b.width, b.depth) * 1.6);
        callbacks?.onCollapseAudio?.(b.x, fy, b.z, 1.9);
        callbacks?.onTremor?.(1.45, 2.6);
        callbacks?.onBanner?.(`IMPLOSÃO NO ${fireFloor + 1}º ANDAR: ${b.name.toUpperCase()} DESABANDO!`);
        this.spawnDustPlume(b.x, fy, b.z, 36, 2.95, true);
        this.spawnFireBurst(b.x, fy, b.z, b.width * 1.25, b.depth * 1.25, b.id);
        this.spawnGroundSurge(b.x, b.baseY, b.z, Math.max(b.width, b.depth) * 2.0, 56, b.id);
      }
    }

    // 00. Controlled Demolition Pre-Detonation Sequence (rapid popping charges floor by floor before full drop!)
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (b.collapseMode !== 'imploding') continue;
      b.implosionPreTimer = (b.implosionPreTimer ?? 0) - dt;
      if (b.implosionPreTimer <= 0) {
        const popIdx = b.implosionPrePops ?? 0;
        const maxPops = Math.min(6, Math.max(3, Math.ceil(b.floors * 0.45)));
        b.implosionPrePops = popIdx + 1;
        b.implosionPreTimer = 0.16;

        const targetFloor = Math.min(b.floors - 1, popIdx);
        const py = b.baseY + targetFloor * b.floorHeight + b.floorHeight * 0.5;
        const floorPillars = b.pillarsByFloor.get(targetFloor) ?? [];
        const px = b.x + (popIdx % 2 === 0 ? -1 : 1) * (b.width * 0.36);
        const pz = b.z + (popIdx % 3 === 0 ? -1 : 1) * (b.depth * 0.36);

        // Detonate pillar charge with bright flash + dust ring!
        callbacks?.onChargeFlash?.(px, py, pz, Math.max(3.8, b.width * 0.32));
        callbacks?.onPartBreakAudio?.(px, py, pz);
        callbacks?.onTremor?.(0.45 + popIdx * 0.08, 0.32);
        this.spawnDustPlume(px, py, pz, 5, 1.5, true);
        this.spawnDebrisBurst(px, py, pz, 7, 0x78716c, 8.8);

        for (const p of floorPillars) {
          if (p.state === 'intact') {
            this.launchPartFalling(p, b.x, py, b.z, 7.2, 0, true);
          }
        }

        if (b.implosionPrePops >= maxPops) {
          // Kick off massive accelerated straight-down implosion wave + ground shockwave!
          b.collapseMode = 'pancaking';
          b.crushWaveFloor = 0;
          b.downCrushFloor = 0;
          b.upCrushFloor = 1;
          b.crushWaveTimer = 0.03;
          callbacks?.onShockwave?.(b.x, b.baseY + 0.5, b.z, Math.max(b.width, b.depth) * 1.9);
          callbacks?.onChargeFlash?.(b.x, b.baseY + 2.5, b.z, Math.max(b.width, b.depth) * 0.8);
          callbacks?.onCollapseAudio?.(b.x, b.baseY + 1.0, b.z, 1.95);
          callbacks?.onTremor?.(1.65, 2.8);
          this.spawnDustPlume(b.x, b.baseY + 1.2, b.z, 24, 2.6, true);
          this.spawnGroundSurge(b.x, b.baseY, b.z, Math.max(b.width, b.depth) * 1.95, 42, b.id);
        }
      }
    }

    // 0A. Bidirectional progressive pancake implosion wave (crushes UPWARD and ALL THE WAY DOWN to ground!)
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (b.collapseMode !== 'pancaking') continue;
      const downF = b.downCrushFloor ?? b.crushWaveFloor;
      const upF = b.upCrushFloor ?? b.crushWaveFloor + 1;
      if (downF < 0 && upF >= b.floors) continue;

      b.crushWaveTimer -= dt;
      if (b.crushWaveTimer <= 0) {
        const floorsDone = Math.max(0, (b.compromisedFloor - downF) + (upF - b.compromisedFloor));
        b.crushWaveTimer = Math.max(0.055, 0.18 - floorsDone * 0.012);

        const targetFloors: number[] = [];
        if (downF >= 0 && downF < b.floors) {
          targetFloors.push(downF);
          b.downCrushFloor = downF - 1;
        }
        if (upF >= 0 && upF < b.floors && upF !== downF) {
          targetFloors.push(upF);
          b.upCrushFloor = upF + 1;
        }
        b.crushWaveFloor = b.upCrushFloor ?? b.floors;

        for (const f of targetFloors) {
          const fy = b.baseY + f * b.floorHeight + b.floorHeight * 0.45;
          let launchedAny = false;
          for (const p of b.parts) {
            if (p.state === 'intact' && p.floor === f) {
              launchedAny = true;
              // Real structural implosion: low tight velocity so walls buckle IN and slabs slam straight down
              const power = p.role === 'slab' || p.role === 'roof' ? 1.0 : 1.8;
              this.launchPartFalling(p, b.x, fy, b.z, power, 0, true);
            }
          }
          if (launchedAny) {
            this.spawnDustPlume(b.x, fy, b.z, 16, 2.55, false);
            if (f % 2 === 0) {
              this.spawnGroundSurge(b.x, b.baseY, b.z, Math.max(b.width, b.depth) * 1.75, 28, b.id);
            }
            this.spawnDebrisBurst(b.x, fy, b.z, 7, 0x94a3b8, 4.2);
            if (f % 3 === 0) {
              callbacks?.onChargeFlash?.(b.x, fy, b.z, b.width * 0.42);
            }
            callbacks?.onPartBreakAudio?.(b.x, fy, b.z);
            callbacks?.onTremor?.(Math.min(2.35, 0.72 + floorsDone * 0.12), 0.7);
          }
        }

        const nextDown = b.downCrushFloor ?? -1;
        const nextUp = b.upCrushFloor ?? b.floors;
        if (nextDown < 0 && nextUp >= b.floors) {
          b.collapseMode = 'fallen';
          b.toppleState = 'fallen';
          const rubbleTop = b.baseY + Math.min(5.4, 1.4 + b.floors * 0.24);
          this.addSolidRubbleVolume(b.x, b.baseY, rubbleTop, b.z, b.width * 0.56, b.depth * 0.56, true);
          if (this.riderBuildingId === b.id && playerPos) {
            rideDeltaY = rubbleTop + 0.1 - playerPos.y;
            this.riderBuildingId = null;
            landedFromCollapse = true;
          }
          this.spawnDustPlume(b.x, b.baseY + 2.0, b.z, 44, 3.85, true);
          this.spawnGroundSurge(b.x, b.baseY, b.z, Math.max(b.width, b.depth) * 3.1, 72, b.id);
          callbacks?.onShockwave?.(b.x, b.baseY + 0.6, b.z, Math.max(b.width, b.depth) * 2.45);
          callbacks?.onTremor?.(Math.min(2.6, 1.75 + b.floors * 0.08), 4.2);
          callbacks?.onCollapseAudio?.(b.x, b.baseY + 1.0, b.z, 2.55);
        }
      }

      // Physically carry player downward inside a pancaking building!
      if (playerPos && b.collapseMode === 'pancaking') {
        const insideFootprint =
          Math.abs(playerPos.x - b.x) <= b.width * 0.54 &&
          Math.abs(playerPos.z - b.z) <= b.depth * 0.54 &&
          playerPos.y >= b.baseY - 0.5 &&
          playerPos.y <= b.baseY + b.floors * b.floorHeight + 3.5;
        if (!this.riderBuildingId && insideFootprint) {
          this.riderBuildingId = b.id;
        }
        if (this.riderBuildingId === b.id) {
          const rubbleFloor = b.baseY + Math.min(5.2, 1.3 + b.floors * 0.24);
          if (playerPos.y > rubbleFloor + 0.2) {
            rideDeltaY = Math.max(rubbleFloor - playerPos.y, -13.5 * dt);
            ridingCollapse = true;
          }
        }
      }
    }

    // 0B. Weighted toppling buildings (rotational gravity torque, spalling, shattering & solid fallen wreck!)
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (b.toppleState !== 'toppling' || !b.topplePivot) continue;

      const floorsAffected = Math.max(1, b.floors - Math.max(0, b.compromisedFloor));
      const totalH = floorsAffected * b.floorHeight;
      const effectiveLen = Math.max(8, totalH * 1.15);

      // Attach player if they are standing inside or on top of this toppling building!
      if (playerPos && !this.riderBuildingId && b.toppleAngle < 0.35) {
        const inside =
          Math.abs(playerPos.x - b.x) <= b.width * 0.58 &&
          Math.abs(playerPos.z - b.z) <= b.depth * 0.58 &&
          playerPos.y >= b.baseY + Math.max(0, b.compromisedFloor) * b.floorHeight - 1 &&
          playerPos.y <= b.baseY + b.floors * b.floorHeight + 4;
        if (inside) {
          this.riderBuildingId = b.id;
          b.topplePivot.updateMatrixWorld(true);
          this.riderLocalOffset.set(playerPos.x, playerPos.y, playerPos.z);
          b.topplePivot.worldToLocal(this.riderLocalOffset);
        }
      }
      const isRidingThis = this.riderBuildingId === b.id;
      if (isRidingThis) {
        b.topplePivot.updateMatrixWorld(true);
        this.riderPrevWorld.copy(this.riderLocalOffset).applyMatrix4(b.topplePivot.matrixWorld);
      }

      const angularAccel = ((1.48 * 9.81) / effectiveLen) * Math.sin(Math.max(0.08, b.toppleAngle));
      b.toppleAngularVel += angularAccel * dt;
      b.toppleAngle += b.toppleAngularVel * dt;

      b.topplePivot.setRotationFromAxisAngle(b.toppleAxis, b.toppleAngle);

      if (isRidingThis) {
        b.topplePivot.updateMatrixWorld(true);
        this.riderNextWorld.copy(this.riderLocalOffset).applyMatrix4(b.topplePivot.matrixWorld);
        rideDeltaX = this.riderNextWorld.x - this.riderPrevWorld.x;
        rideDeltaY = this.riderNextWorld.y - this.riderPrevWorld.y;
        rideDeltaZ = this.riderNextWorld.z - this.riderPrevWorld.z;
        ridingCollapse = true;
      }

      // Continuous mid-fall shedding of chunks & billowing dust under sheer structural stress
      b.toppleSpallTimer -= dt;
      if (b.toppleSpallTimer <= 0 && b.toppleAngle > 0.1) {
        b.toppleSpallTimer = Math.max(0.06, 0.22 - b.toppleAngle * 0.14);
        const midDist = totalH * (0.25 + Math.random() * 0.58);
        const sx = b.x + b.toppleDirX * Math.sin(b.toppleAngle) * midDist;
        const sy = b.baseY + Math.cos(b.toppleAngle) * midDist;
        const sz = b.z + b.toppleDirZ * Math.sin(b.toppleAngle) * midDist;
        this.spawnDustPlume(sx, sy, sz, 2, 1.25);
        this.spawnDebrisBurst(sx, sy, sz, 3, 0x94a3b8, 5.8);

        // Shear off BOTH walls AND slabs mid-air as gravity tears the falling skyscraper apart into minicubes!
        if (b.toppleAngle > 0.34 && b.topplePartList.length > 0) {
          const bursts = b.toppleAngle > 0.7 ? 3 : 1;
          for (let q = 0; q < bursts; q++) {
            const pick = b.topplePartList[Math.floor(Math.random() * b.topplePartList.length)];
            if (pick && pick.state === 'toppling') {
              this.launchPartFalling(pick, b.x, sy, b.z, 8.8, 0, true);
              this.spawnDebrisBurst(sx, sy, sz, 5, pick.baseColor.getHex(), 8.6);
            }
          }
        }
      }

      // Ground slam impact! SHATTER the entire fallen skyscraper into tumbling minicubes + solid rubble!
      if (b.toppleAngle >= b.toppleTargetAngle) {
        b.toppleAngle = b.toppleTargetAngle;
        b.topplePivot.setRotationFromAxisAngle(b.toppleAxis, b.toppleAngle);
        b.toppleState = 'fallen';
        b.collapseMode = 'fallen';

        const impactScale = Math.min(2.6, Math.pow(b.mass / 3000, 0.48));
        const impactMidX = b.x + b.toppleDirX * (totalH * 0.52);
        const impactMidZ = b.z + b.toppleDirZ * (totalH * 0.52);
        const impactGy = getGroundY(impactMidX, impactMidZ);

        // Register solid non-passable, climbable wreckage along the ENTIRE fallen tower footprint!
        const lenX = b.toppleDirX !== 0 ? totalH * 0.48 : b.width * 0.52;
        const lenZ = b.toppleDirZ !== 0 ? totalH * 0.48 : b.depth * 0.52;
        const rubbleTopY = impactGy + Math.min(6.5, (b.toppleDirX !== 0 ? b.width : b.depth) * 0.42);
        this.addSolidRubbleVolume(
          impactMidX,
          impactGy,
          rubbleTopY,
          impactMidZ,
          lenX,
          lenZ,
          true
        );

        if (isRidingThis && playerPos) {
          rideDeltaY = rubbleTopY + 0.12 - playerPos.y;
          this.riderBuildingId = null;
          landedFromCollapse = true;
        }

        callbacks?.onTremor?.(Math.min(2.1, 1.05 * impactScale), Math.min(3.5, 1.8 + floorsAffected * 0.16));
        callbacks?.onCollapseAudio?.(impactMidX, impactGy + 1.0, impactMidZ, Math.min(2.1, 1.05 * impactScale));
        callbacks?.onCrushArea?.(
          impactMidX,
          impactGy + 1.0,
          impactMidZ,
          Math.max(b.width, b.depth) * 0.8 + totalH * 0.4,
          100 + floorsAffected * 20
        );

        for (let k = 0; k < 6; k++) {
          const frac = 0.15 + k * 0.16;
          const dx = b.x + b.toppleDirX * totalH * frac;
          const dz = b.z + b.toppleDirZ * totalH * frac;
          const gy = getGroundY(dx, dz);
          this.spawnDustPlume(dx, gy + 1.5, dz, 14, 2.75 + impactScale * 0.5, true);
          this.spawnDebrisBurst(dx, gy + 1.6, dz, 10, 0x78716c, 10.8 + impactScale * 2.5);
        }
        this.spawnGroundSurge(impactMidX, impactGy, impactMidZ, Math.max(b.width, b.depth) * 2.15 + totalH * 0.48, 68);

        // Shatter EVERY remaining structural part into minicubes & rubble on impact!
        for (let s = 0; s < b.topplePartList.length; s++) {
          const part = b.topplePartList[s];
          if (part && part.state === 'toppling') {
            this.launchPartFalling(part, impactMidX, impactGy, impactMidZ, 9.6 + impactScale * 2.8, 0, true);
          }
        }
      }
    }

    // 1. Update intact wobbling parts & falling structural blocks
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];

      if (p.state === 'intact') {
        if (p.wobbleTimer > 0) {
          p.wobbleTimer = Math.max(0, p.wobbleTimer - dt);
          const amp = p.wobbleTimer * 0.22;
          p.mesh.position.set(
            p.cx + Math.sin(p.wobbleTimer * 68) * amp,
            p.origY + Math.cos(p.wobbleTimer * 54) * amp * 0.3,
            p.cz + Math.cos(p.wobbleTimer * 61) * amp
          );
          if (p.wobbleTimer === 0) {
            p.mesh.position.set(p.cx, p.origY, p.cz);
          }
        }
        continue;
      }

      if (p.state === 'falling') {
        if (p.collapseDelay > 0) {
          p.collapseDelay -= dt;
          p.mesh.position.x = p.cx + Math.sin(p.collapseDelay * 80) * 0.14;
          p.mesh.position.z = p.cz + Math.cos(p.collapseDelay * 73) * 0.14;
          continue;
        }

        const owner = bldgMap.get(p.buildingId);
        const rubbleFloor = owner && owner.collapseMode !== 'standing' && (p.role === 'slab' || p.role === 'roof')
          ? Math.min(owner.rubbleHeight, owner.baseY + 4.8)
          : 0;

        p.vy -= GRAVITY * (p.ejectOnImpact ? 1.28 : 1.0) * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        // Keep imploding building parts tightly inside their own structural footprint while FALLING!
        // Once they slam into the ground (impactFired), they physically spread & slide outward radially.
        if (p.ejectOnImpact && owner && !p.impactFired) {
          const dxOwn = p.mesh.position.x - owner.x;
          const dzOwn = p.mesh.position.z - owner.z;
          const maxDriftX = owner.width * 0.42;
          const maxDriftZ = owner.depth * 0.42;
          if (Math.abs(dxOwn) > maxDriftX) {
            p.vx *= -0.18;
            p.mesh.position.x = owner.x + Math.sign(dxOwn) * maxDriftX;
          }
          if (Math.abs(dzOwn) > maxDriftZ) {
            p.vz *= -0.18;
            p.mesh.position.z = owner.z + Math.sign(dzOwn) * maxDriftZ;
          }
        }
        p.mesh.rotation.x += p.vrx * dt;
        p.mesh.rotation.y += p.vry * dt;
        p.mesh.rotation.z += p.vrz * dt;

        const baseGy = getGroundY(p.mesh.position.x, p.mesh.position.z);
        const gy = Math.max(baseGy, rubbleFloor) + Math.min(p.h, 0.85) * 0.48;
        if (p.mesh.position.y <= gy) {
          const impactSpeed = Math.abs(p.vy);
          p.mesh.position.y = gy;
          if (!p.impactFired) {
            p.impactFired = true;
            // Convert vertical slam kinetic energy into realistic radial ground-spread!
            if (owner) {
              const rx = p.mesh.position.x - owner.x;
              const rz = p.mesh.position.z - owner.z;
              const rDist = Math.hypot(rx, rz);
              const ang = rDist > 0.35 ? Math.atan2(rz, rx) : Math.random() * Math.PI * 2;
              const nx = Math.cos(ang);
              const nz = Math.sin(ang);
              const isSlab = p.role === 'slab' || p.role === 'roof';
              const spreadSpd = isSlab
                ? 2.8 + impactSpeed * 0.24 + Math.random() * 2.2
                : 5.5 + impactSpeed * 0.46 + Math.random() * 4.5;
              p.vx = nx * spreadSpd + (Math.random() - 0.5) * 1.4;
              p.vz = nz * spreadSpd + (Math.random() - 0.5) * 1.4;
              p.vy = isSlab ? 0.9 + Math.random() * 1.5 : 1.6 + Math.random() * 2.8;
              p.vrx = (Math.random() - 0.5) * (isSlab ? 0.55 : 2.8);
              p.vrz = (Math.random() - 0.5) * (isSlab ? 0.55 : 2.8);
            }
            if (p.role === 'slab' || p.role === 'roof') {
              if (owner) {
                owner.rubbleHeight = Math.min(owner.baseY + 4.6, owner.rubbleHeight + 0.36);
              }
              this.spawnDustPlume(p.mesh.position.x, gy + 0.5, p.mesh.position.z, 9, 2.1, true);
              this.spawnDebrisBurst(
                p.mesh.position.x,
                gy + 0.7,
                p.mesh.position.z,
                p.ejectOnImpact ? 10 : 6,
                0x78716c,
                Math.min(16, 7.5 + impactSpeed * 0.32)
              );
              callbacks?.onTremor?.(p.ejectOnImpact ? 1.05 : 0.65, 1.0);
            } else {
              this.spawnDustPlume(p.mesh.position.x, gy + 0.4, p.mesh.position.z, 4, 1.25, true);
              this.spawnDebrisBurst(
                p.mesh.position.x,
                gy + 0.5,
                p.mesh.position.z,
                4,
                0x78716c,
                Math.min(14, 6.2 + impactSpeed * 0.25)
              );
            }
          } else {
            p.vy = Math.abs(p.vy) > 2.2 ? -p.vy * 0.18 : 0;
            const slideDamp = Math.max(0.25, 1 - dt * 2.6);
            p.vx *= slideDamp;
            p.vz *= slideDamp;
            p.vrx *= Math.max(0.3, 1 - dt * 3.8);
            p.vry *= Math.max(0.3, 1 - dt * 3.8);
            p.vrz *= Math.max(0.3, 1 - dt * 3.8);
          }
          p.settleTimer += dt;
          if (p.settleTimer > 2.25) {
            p.state = 'settled';
            // Make heavy fallen slabs/walls SOLID so players NEVER walk straight through wreckage!
            if (p.role === 'slab' || p.role === 'roof') {
              this.addSolidRubbleVolume(
                p.mesh.position.x,
                Math.max(baseGy, p.mesh.position.y - p.h * 0.55),
                p.mesh.position.y + p.h * 0.55,
                p.mesh.position.z,
                Math.min(p.w, 12) * 0.48,
                Math.min(p.d, 12) * 0.48,
                true
              );
            } else if (p.w > 1.0 || p.d > 1.0) {
              const effR = Math.min(2.2, Math.max(p.w, p.d) * 0.28);
              this.addSolidRubbleVolume(
                p.mesh.position.x,
                baseGy,
                baseGy + Math.min(1.5, Math.max(0.65, p.h * 0.32)),
                p.mesh.position.z,
                effR,
                effR,
                false
              );
            }
          }
        }
      }
    }

    // 2. Update flying debris chunks
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life += dt;
      d.vy -= GRAVITY * 1.1 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      d.mesh.rotation.x += d.vrx * dt;
      d.mesh.rotation.y += d.vry * dt;
      d.mesh.rotation.z += d.vrz * dt;
      const gy = getGroundY(d.mesh.position.x, d.mesh.position.z) + d.size;
      if (d.mesh.position.y < gy) {
        d.mesh.position.y = gy;
        d.vy = -d.vy * 0.3;
        d.vx *= 0.66;
        d.vz *= 0.66;
        d.vrx *= 0.55;
        d.vrz *= 0.55;
      }
      if (d.life > d.maxLife - 0.9) {
        const s = Math.max(0.01, (d.maxLife - d.life) / 0.9);
        d.mesh.scale.multiplyScalar(0.95 + 0.05 * s);
      }
      if (d.life >= d.maxLife) {
        this.group.remove(d.mesh);
        (d.mesh.material as THREE.Material).dispose();
        this.debris.splice(i, 1);
      }
    }

    // 3. Update billowing soft volumetric dust plumes & ground surges (corridor-channeling + interactive swirls!)
    for (let i = this.dustClouds.length - 1; i >= 0; i--) {
      const c = this.dustClouds[i];
      c.life += dt;
      const t = THREE.MathUtils.clamp(c.life / c.maxLife, 0, 1);
      // Heavy drag makes surges blast out fast then roll & curl upward into towering walls of dust!
      const drag = c.isFire
        ? 0.92
        : c.isGroundSurge
        ? Math.max(0.14, Math.pow(1 - t, 1.85))
        : Math.max(0.22, 1 - t * 0.68);
      let nx = c.sprite.position.x + c.vx * dt * drag;
      let ny = c.sprite.position.y + (c.vy + (c.isGroundSurge ? t * 2.15 : 0)) * dt;
      let nz = c.sprite.position.z + c.vz * dt * drag;

      // Corridor channeling: ground-surge dust walls bounce off standing buildings & FUNNEL down the street/corridor!
      if (!c.isFire && c.isGroundSurge) {
        const pad = 2.2;
        for (let bi = 0; bi < this.buildings.length; bi++) {
          const b = this.buildings[bi];
          if (b.collapsed || b.id === c.sourceBuildingId) continue;
          const topY = b.baseY + b.floors * b.floorHeight;
          if (ny > topY + 2 || ny < b.baseY - 1) continue;
          const hw = b.width * 0.5 + pad;
          const hd = b.depth * 0.5 + pad;
          const dx = nx - b.x;
          const dz = nz - b.z;
          if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
            const penX = hw - Math.abs(dx);
            const penZ = hd - Math.abs(dz);
            if (penX < penZ) {
              nx = b.x + (dx >= 0 ? hw : -hw);
              c.vx = -c.vx * 0.28;
              c.vz *= 1.24; // funnel faster down the corridor!
            } else {
              nz = b.z + (dz >= 0 ? hd : -hd);
              c.vz = -c.vz * 0.28;
              c.vx *= 1.24;
            }
          }
        }
      }

      // Interactive player / vehicle wake: passing through dust physically parts, swirls & lifts the clouds!
      if (!c.isFire && interactors && interactors.length > 0) {
        const curR = THREE.MathUtils.lerp(c.startScale, c.endScale, 1 - Math.pow(1 - t, 2.0)) * 0.48;
        for (let ii = 0; ii < interactors.length; ii++) {
          const it = interactors[ii];
          const spd = Math.hypot(it.vx, it.vy, it.vz);
          if (spd < 0.8) continue;
          const dx = nx - it.x;
          const dy = ny - it.y;
          const dz = nz - it.z;
          const hitR = curR + it.radius;
          const d = Math.hypot(dx, dy * 1.2, dz);
          if (d < hitR) {
            const strength = (1 - d / hitR) * Math.min(28, 6 + spd * 1.6);
            const invD = d > 0.05 ? 1 / d : 1;
            // Push puff outward & swirl slightly along the mover's wake!
            c.vx += (dx * invD * strength + it.vx * 0.28) * dt * 2.8;
            c.vz += (dz * invD * strength + it.vz * 0.28) * dt * 2.8;
            c.vy += (0.8 + strength * 0.14) * dt * 2.0;
            c.rotSpeed += (dx * it.vz - dz * it.vx >= 0 ? 1 : -1) * strength * 0.025 * dt;
          }
        }
      }

      c.sprite.position.set(nx, ny, nz);
      const scale = THREE.MathUtils.lerp(c.startScale, c.endScale, 1 - Math.pow(1 - t, 2.15));
      c.sprite.scale.set(
        c.isGroundSurge ? scale * 1.38 : scale,
        c.isGroundSurge ? scale * 0.94 : scale,
        1
      );
      const mat = c.sprite.material as THREE.SpriteMaterial;
      mat.rotation += c.rotSpeed * dt;
      const fadeIn = c.isFire ? Math.min(1, t / 0.08) : Math.min(1, t / 0.08);
      const fadeOut = c.isFire
        ? Math.pow(1 - t, 1.25)
        : Math.pow(1 - Math.max(0, (t - 0.42) / 0.58), 1.2);
      mat.opacity = c.baseOpacity * fadeIn * fadeOut;
      if (c.life >= c.maxLife) {
        this.group.remove(c.sprite);
        mat.dispose();
        this.dustClouds.splice(i, 1);
      }
    }

    // 4. Update drifting airborne concrete grit motes
    let gCount = 0;
    for (let i = this.dustGrit.length - 1; i >= 0; i--) {
      const g = this.dustGrit[i];
      g.life += dt;
      if (g.life >= g.maxLife) {
        this.dustGrit.splice(i, 1);
        continue;
      }
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z += g.vz * dt;
      g.vx *= Math.max(0, 1 - dt * 0.35);
      g.vz *= Math.max(0, 1 - dt * 0.35);
      const gy = getGroundY(g.x, g.z) + 0.18;
      if (g.y < gy) {
        g.y = gy;
        g.vy = 0;
      }
      if (gCount < MAX_GRIT) {
        this.gritPositions[gCount * 3] = g.x;
        this.gritPositions[gCount * 3 + 1] = g.y;
        this.gritPositions[gCount * 3 + 2] = g.z;
        gCount++;
      }
    }
    this.gritGeo.setDrawRange(0, gCount);
    this.gritGeo.attributes.position.needsUpdate = true;

    return {
      rideDeltaX,
      rideDeltaY,
      rideDeltaZ,
      ridingCollapse,
      landedFromCollapse,
    };
  }

  public dispose() {
    this.debrisGeo.dispose();
    this.gritGeo.dispose();
    for (const tex of this.textures) tex.dispose();
    for (const mat of this.materials) mat.dispose();
    for (const d of this.debris) (d.mesh.material as THREE.Material).dispose();
    for (const c of this.dustClouds) (c.sprite.material as THREE.Material).dispose();
    this.debris = [];
    this.dustClouds = [];
    this.dustGrit = [];
    this.rubbleColliders = [];
    this.rubbleDecks = [];
    this.parts = [];
    this.buildings = [];
  }
}
