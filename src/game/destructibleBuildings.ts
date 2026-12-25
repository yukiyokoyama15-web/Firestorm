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
  collapseMode: 'standing' | 'toppling' | 'pancaking' | 'fallen';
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
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

export interface DestructionCallbacks {
  onTremor?: (intensity: number, duration?: number) => void;
  onCollapseAudio?: (x: number, y: number, z: number, intensity: number) => void;
  onPartBreakAudio?: (x: number, y: number, z: number) => void;
  onCrushArea?: (x: number, y: number, z: number, radius: number, dmg: number) => void;
  onBanner?: (text: string) => void;
}

const MAX_DEBRIS = 220;
const MAX_DUST = 90;
const GRAVITY = 15.8;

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

  private debrisGeo = new THREE.BoxGeometry(1, 1, 1);
  private dustGeo = new THREE.DodecahedronGeometry(1, 0);
  private textures: THREE.Texture[] = [];
  private materials: THREE.Material[] = [];
  private pillarMat: THREE.MeshStandardMaterial;
  private slabMat: THREE.MeshStandardMaterial;
  private steelMat: THREE.MeshStandardMaterial;
  private snowCapMat: THREE.MeshStandardMaterial;
  private windowWallTex: THREE.CanvasTexture;
  private brickWallTex: THREE.CanvasTexture;
  private rubbleMat: THREE.MeshStandardMaterial;
  private dustMatTemplate: THREE.MeshBasicMaterial;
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
    this.dustMatTemplate = new THREE.MeshBasicMaterial({
      color: 0xd6d3d1,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    this.materials.push(
      this.pillarMat,
      this.slabMat,
      this.steelMat,
      this.snowCapMat,
      this.rubbleMat,
      this.dustMatTemplate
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
        // Heavy vertical slam! Minimal sideways drift so slabs crush straight downward like real demolitions
        part.vx = (Math.random() - 0.5) * 0.9;
        part.vy = -1.2;
        part.vz = (Math.random() - 0.5) * 0.9;
        part.vrx = (Math.random() - 0.5) * 0.14;
        part.vry = (Math.random() - 0.5) * 0.06;
        part.vrz = (Math.random() - 0.5) * 0.14;
      } else {
        part.vx = nx * power * 0.42 + lateralSpread * 0.4;
        part.vy = 0.5 + Math.random() * 0.9;
        part.vz = nz * power * 0.42 + lateralSpread * 0.4;
        part.vrx = (Math.random() - 0.5) * 0.45;
        part.vry = (Math.random() - 0.5) * 0.18;
        part.vrz = (Math.random() - 0.5) * 0.45;
      }
    } else {
      // Walls and pillars blow violently OUTWARD under crushing vertical slab compression!
      const outMult = straightImplosion ? 1.45 + Math.random() * 1.15 : 0.85 + Math.random() * 0.85;
      const distOut = Math.hypot(dx, dz) || 1;
      const ox = dx / distOut;
      const oz = dz / distOut;
      part.vx = ox * power * outMult + lateralSpread;
      part.vy = straightImplosion
        ? 0.4 + Math.random() * 2.8
        : 1.6 + Math.random() * 3.4 + power * 0.28;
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

  public spawnDustPlume(x: number, y: number, z: number, count: number, scaleMult = 1, outwardBurst = false) {
    for (let i = 0; i < count; i++) {
      if (this.dustClouds.length >= MAX_DUST) {
        const old = this.dustClouds.shift();
        if (old) {
          this.group.remove(old.mesh);
          (old.mesh.material as THREE.Material).dispose();
        }
      }
      const mat = this.dustMatTemplate.clone();
      mat.opacity = 0.48 + Math.random() * 0.18;
      const mesh = new THREE.Mesh(this.dustGeo, mat);
      const spread = 3.2 * scaleMult;
      mesh.position.set(
        x + (Math.random() - 0.5) * spread,
        y + Math.random() * 1.4,
        z + (Math.random() - 0.5) * spread
      );
      const startScale = (0.95 + Math.random() * 0.85) * scaleMult;
      mesh.scale.setScalar(startScale);
      this.group.add(mesh);

      const ang = Math.random() * Math.PI * 2;
      const hSpeed = outwardBurst ? (5.5 + Math.random() * 6.5) * scaleMult : (Math.random() - 0.5) * 4.5 * scaleMult;
      this.dustClouds.push({
        mesh,
        vx: outwardBurst ? Math.cos(ang) * hSpeed : hSpeed,
        vy: outwardBurst ? 0.6 + Math.random() * 2.0 : 1.5 + Math.random() * 3.1 * scaleMult,
        vz: outwardBurst ? Math.sin(ang) * hSpeed : (Math.random() - 0.5) * 4.5 * scaleMult,
        life: 0,
        maxLife: 2.5 + Math.random() * 1.8,
        startScale,
        endScale: startScale * (3.1 + Math.random() * 1.4),
      });
    }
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

    // STRAIGHT-DOWN PROGRESSIVE CRUSH / IMPLOSION — heavy slabs fall straight down and blast walls/debris outward!
    bldg.toppleState = 'pancaking';
    bldg.collapseMode = 'pancaking';
    bldg.crushWaveFloor = triggerFloor;
    bldg.crushWaveTimer = 0.02;
    bldg.rubbleHeight = bldg.baseY + Math.max(0, triggerFloor) * bldg.floorHeight * 0.15;

    const collapseIntensity = Math.min(2.2, 0.8 + massFactor * 0.58);
    this.spawnDustPlume(bldg.x, shearY + 1.0, bldg.z, 16 + floorsAffected, 1.65, true);
    this.spawnDebrisBurst(bldg.x, shearY + 1.2, bldg.z, 18 + floorsAffected, 0x94a3b8, 10.5);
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
      if (!wasCollapsed && bldg.collapsed) collapsedBuildings++;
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
    playerPos?: { x: number; y: number; z: number }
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

    // 0A. Progressive floor-by-floor heavy implosion wave (pancaking straight down, blowing everything outward!)
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (b.collapseMode !== 'pancaking' || b.crushWaveFloor < 0 || b.crushWaveFloor >= b.floors) continue;

      b.crushWaveTimer -= dt;
      if (b.crushWaveTimer <= 0) {
        const f = b.crushWaveFloor;
        // Heavy weight accelerates progressive pancake crush speed slightly as upper mass builds momentum!
        const floorsDone = Math.max(0, f - b.compromisedFloor);
        b.crushWaveTimer = Math.max(0.085, 0.24 - floorsDone * 0.015);
        b.crushWaveFloor++;

        const fy = b.baseY + f * b.floorHeight + b.floorHeight * 0.45;
        let launchedAny = false;
        for (const p of b.parts) {
          if (p.state === 'intact' && p.floor === f) {
            launchedAny = true;
            // Walls/pillars explode forcefully outward, slabs slam straight down!
            const power = p.role === 'slab' || p.role === 'roof' ? 1.5 : 8.5 + Math.min(8, floorsDone * 0.7);
            this.launchPartFalling(p, b.x, fy, b.z, power, 0, true);
          }
        }
        if (launchedAny) {
          this.spawnDustPlume(b.x, fy, b.z, 5, 1.45, true);
          this.spawnDebrisBurst(b.x, fy, b.z, 6, 0x94a3b8, 9.8);
          callbacks?.onPartBreakAudio?.(b.x, fy, b.z);
          callbacks?.onTremor?.(Math.min(1.5, 0.35 + floorsDone * 0.08), 0.45);
        }

        if (b.crushWaveFloor >= b.floors) {
          b.collapseMode = 'fallen';
          b.toppleState = 'fallen';
          // Guarantee solid, non-passable, climbable rubble mound at the base of the imploded building!
          const rubbleTop = b.baseY + Math.min(5.2, 1.3 + b.floors * 0.24);
          this.addSolidRubbleVolume(b.x, b.baseY, rubbleTop, b.z, b.width * 0.56, b.depth * 0.56, true);
          if (this.riderBuildingId === b.id && playerPos) {
            rideDeltaY = rubbleTop + 0.1 - playerPos.y;
            this.riderBuildingId = null;
            landedFromCollapse = true;
          }
          this.spawnDustPlume(b.x, b.baseY + 1.5, b.z, 14, 2.2, true);
          callbacks?.onTremor?.(Math.min(2.1, 1.1 + b.floors * 0.05), 2.8);
          callbacks?.onCollapseAudio?.(b.x, b.baseY + 1.0, b.z, 1.9);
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
          this.spawnDustPlume(dx, gy + 1.3, dz, 4, 1.65 + impactScale * 0.35, true);
          this.spawnDebrisBurst(dx, gy + 1.6, dz, 9, 0x78716c, 10.5 + impactScale * 2.5);
        }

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

        p.vy -= GRAVITY * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += p.vrx * dt;
        p.mesh.rotation.y += p.vry * dt;
        p.mesh.rotation.z += p.vrz * dt;

        const baseGy = getGroundY(p.mesh.position.x, p.mesh.position.z);
        const gy = Math.max(baseGy, rubbleFloor) + Math.min(p.h, 0.85) * 0.48;
        if (p.mesh.position.y <= gy) {
          p.mesh.position.y = gy;
          if (!p.impactFired) {
            p.impactFired = true;
            if (p.role === 'slab' || p.role === 'roof') {
              if (owner) {
                owner.rubbleHeight = Math.min(owner.baseY + 4.6, owner.rubbleHeight + 0.36);
              }
              this.spawnDustPlume(p.mesh.position.x, gy + 0.5, p.mesh.position.z, 5, 1.5, !!p.ejectOnImpact);
              this.spawnDebrisBurst(p.mesh.position.x, gy + 0.7, p.mesh.position.z, p.ejectOnImpact ? 6 : 4, 0x78716c, p.ejectOnImpact ? 9.8 : 6.2);
              callbacks?.onTremor?.(p.ejectOnImpact ? 0.65 : 0.45, 0.75);
            } else {
              this.spawnDustPlume(p.mesh.position.x, gy + 0.4, p.mesh.position.z, 2, 0.82);
            }
          }
          p.vy = Math.abs(p.vy) > 2.4 ? -p.vy * 0.16 : 0;
          p.vx *= 0.6;
          p.vz *= 0.6;
          p.vrx *= 0.5;
          p.vry *= 0.5;
          p.vrz *= 0.5;
          p.settleTimer += dt;
          if (p.settleTimer > 1.35) {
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

    // 3. Update billowing collapse dust plumes
    for (let i = this.dustClouds.length - 1; i >= 0; i--) {
      const c = this.dustClouds[i];
      c.life += dt;
      const t = THREE.MathUtils.clamp(c.life / c.maxLife, 0, 1);
      c.mesh.position.x += c.vx * dt * (1 - t * 0.55);
      c.mesh.position.y += c.vy * dt;
      c.mesh.position.z += c.vz * dt * (1 - t * 0.55);
      const scale = THREE.MathUtils.lerp(c.startScale, c.endScale, 1 - Math.pow(1 - t, 2));
      c.mesh.scale.setScalar(scale);
      const mat = c.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.52 * (1 - t);
      if (c.life >= c.maxLife) {
        this.group.remove(c.mesh);
        mat.dispose();
        this.dustClouds.splice(i, 1);
      }
    }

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
    this.dustGeo.dispose();
    for (const tex of this.textures) tex.dispose();
    for (const mat of this.materials) mat.dispose();
    for (const d of this.debris) (d.mesh.material as THREE.Material).dispose();
    for (const c of this.dustClouds) (c.mesh.material as THREE.Material).dispose();
    this.debris = [];
    this.dustClouds = [];
    this.rubbleColliders = [];
    this.rubbleDecks = [];
    this.parts = [];
    this.buildings = [];
  }
}
