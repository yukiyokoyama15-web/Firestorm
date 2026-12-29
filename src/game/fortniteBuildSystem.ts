import * as THREE from 'three';
import { ColliderBox, RampBox, WalkableDeck } from './world';

export type BuildPieceType = 'wall' | 'floor' | 'ramp' | 'roof' | 'rampas_es';
export type BuildMaterial = 'wood' | 'iron' | 'steel';

export const BUILD_GRID_SIZE = 4.0;
export const BUILD_FLOOR_HEIGHT = 3.2;
export const BUILD_COST = 10;

export const BUILD_MATERIAL_META: Record<
  BuildMaterial,
  { label: string; hp: number; color: number; shardColor: number; roughness: number; metalness: number }
> = {
  wood: { label: 'MADEIRA', hp: 150, color: 0xc28a4f, shardColor: 0x9c6631, roughness: 0.86, metalness: 0.05 },
  iron: { label: 'FERRO', hp: 300, color: 0x64748b, shardColor: 0x475569, roughness: 0.48, metalness: 0.72 },
  steel: { label: 'AÇO', hp: 500, color: 0x93c5fd, shardColor: 0x60a5fa, roughness: 0.28, metalness: 0.9 },
};

export interface BuildPieceEntity {
  id: string;
  key: string;
  type: BuildPieceType;
  material: BuildMaterial;
  gx: number;
  gy: number;
  gz: number;
  rotIdx: number; // 0: +Z facing, 1: +X facing, 2: -Z facing, 3: -X facing
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  state: 'building' | 'intact' | 'falling';
  buildAnim: number; // 0..1 pop-in scale
  wobbleTimer: number;
  group: THREE.Group;
  hitMeshes: THREE.Mesh[];
  damageMaterials: THREE.MeshStandardMaterial[];
  baseColors: THREE.Color[];
  colliders: ColliderBox[];
  decks: WalkableDeck[];
  ramps: RampBox[];
  isGrounded: boolean;
  // Falling collapse physics state
  fallDelay: number;
  vx: number;
  vy: number;
  vz: number;
  vrx: number;
  vry: number;
  vrz: number;
  lifeAfterFall: number;
}

export interface BuildC4Hit {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  pieceId: string;
}

interface BuildShard {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  vrx: number;
  vry: number;
  vrz: number;
  life: number;
  maxLife: number;
}

export interface BuildCollapseCallbacks {
  onTremor?: (intensity: number, duration?: number) => void;
  onPartBreak?: (x: number, y: number, z: number, material: BuildMaterial) => void;
  onCollapse?: (x: number, y: number, z: number, count: number) => void;
}

const MAX_SHARDS = 120;
const _tmpVec = new THREE.Vector3();

function makeWoodTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9c6631';
  ctx.fillRect(0, 0, s, s);
  const planks = 6;
  const ph = s / planks;
  for (let i = 0; i < planks; i++) {
    const shade = (i % 2 === 0 ? 1 : -1) * 10 + (Math.random() - 0.5) * 12;
    const r = Math.min(255, Math.max(0, 178 + shade));
    const g = Math.min(255, Math.max(0, 122 + shade * 0.8));
    const b = Math.min(255, Math.max(0, 68 + shade * 0.5));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, i * ph + 2, s, ph - 4);
    ctx.strokeStyle = 'rgba(65,36,12,0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1, i * ph + 2, s - 2, ph - 4);
    // Grain streaks
    ctx.strokeStyle = 'rgba(82,45,16,0.22)';
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      const gy = i * ph + 6 + Math.random() * (ph - 12);
      ctx.moveTo(0, gy);
      ctx.lineTo(s, gy + (Math.random() - 0.5) * 4);
      ctx.stroke();
    }
    // Iron nail dots
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(16, i * ph + ph * 0.5, 3, 0, Math.PI * 2);
    ctx.arc(s - 16, i * ph + ph * 0.5, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function makeIronTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, s, s);
  // Ribbed industrial iron sheet panels
  for (let x = 0; x < s; x += 32) {
    const grad = ctx.createLinearGradient(x, 0, x + 32, 0);
    grad.addColorStop(0, '#334155');
    grad.addColorStop(0.45, '#64748b');
    grad.addColorStop(1, '#1e293b');
    ctx.fillStyle = grad;
    ctx.fillRect(x + 1, 1, 30, s - 2);
  }
  // Welded seam & rivets
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, s - 6, s - 6);
  ctx.beginPath();
  ctx.moveTo(0, s / 2);
  ctx.lineTo(s, s / 2);
  ctx.stroke();
  ctx.fillStyle = '#94a3b8';
  for (let x = 18; x < s; x += 44) {
    for (const y of [16, s / 2 - 14, s / 2 + 14, s - 16]) {
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function makeSteelTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, s, s);
  grad.addColorStop(0, '#94a3b8');
  grad.addColorStop(0.5, '#cbd5e1');
  grad.addColorStop(1, '#64748b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);
  // Subtle diamond-plate cross hatching
  ctx.strokeStyle = 'rgba(15,23,42,0.22)';
  ctx.lineWidth = 2;
  for (let i = -s; i < s * 2; i += 24) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + s, s);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + s, 0);
    ctx.lineTo(i, s);
    ctx.stroke();
  }
  // Heavy reinforced perimeter frame + X-brace
  ctx.strokeStyle = '#1e3a5f';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, s - 14, s - 14);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 16, s - 32, s - 32);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(16, 16);
  ctx.lineTo(s - 16, s - 16);
  ctx.moveTo(s - 16, 16);
  ctx.lineTo(16, s - 16);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

export class FortniteBuildSystem {
  public readonly group = new THREE.Group();
  public pieces: BuildPieceEntity[] = [];
  private pieceById = new Map<string, BuildPieceEntity>();
  private pieceByKey = new Map<string, BuildPieceEntity>();
  private shards: BuildShard[] = [];
  private shardGeo = new THREE.BoxGeometry(1, 1, 1);

  private worldColliders: ColliderBox[] = [];
  private worldRamps: RampBox[] = [];
  private worldDecks: WalkableDeck[] = [];
  private shootableMeshes: THREE.Object3D[] = [];

  private textures: Record<BuildMaterial, THREE.CanvasTexture>;
  private previewGroup = new THREE.Group();
  private previewMatValid: THREE.MeshBasicMaterial;
  private previewMatInvalid: THREE.MeshBasicMaterial;
  private previewCurrentPiece: BuildPieceType | null = null;
  private previewMeshes: THREE.Mesh[] = [];

  // Shared build geometries
  private wallPanelGeo = new THREE.BoxGeometry(BUILD_GRID_SIZE, BUILD_FLOOR_HEIGHT, 0.28);
  private wallBeamTopGeo = new THREE.BoxGeometry(BUILD_GRID_SIZE + 0.12, 0.22, 0.4);
  private wallPostGeo = new THREE.BoxGeometry(0.24, BUILD_FLOOR_HEIGHT + 0.08, 0.38);
  private floorSlabGeo = new THREE.BoxGeometry(BUILD_GRID_SIZE, 0.26, BUILD_GRID_SIZE);
  private floorTrimGeo = new THREE.BoxGeometry(BUILD_GRID_SIZE + 0.1, 0.32, 0.22);
  private rampLen = Math.hypot(BUILD_GRID_SIZE, BUILD_FLOOR_HEIGHT);
  private rampSlopeAngle = Math.atan2(BUILD_FLOOR_HEIGHT, BUILD_GRID_SIZE);
  private rampDeckGeo: THREE.BoxGeometry;
  private rampRailGeo: THREE.BoxGeometry;
  private roofConeGeo = new THREE.ConeGeometry(BUILD_GRID_SIZE * 0.72, 2.05, 4);
  private roofBaseGeo = new THREE.BoxGeometry(BUILD_GRID_SIZE + 0.06, 0.2, BUILD_GRID_SIZE + 0.06);

  private nextId = 1;

  constructor(maxAnisotropy: number) {
    this.textures = {
      wood: makeWoodTexture(maxAnisotropy),
      iron: makeIronTexture(maxAnisotropy),
      steel: makeSteelTexture(maxAnisotropy),
    };
    this.rampDeckGeo = new THREE.BoxGeometry(BUILD_GRID_SIZE, 0.26, this.rampLen);
    this.rampRailGeo = new THREE.BoxGeometry(0.32, 0.82, this.rampLen + 0.14);
    this.roofConeGeo.rotateY(Math.PI / 4);

    this.previewMatValid = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.previewMatInvalid = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.previewGroup.visible = false;
    this.group.add(this.previewGroup);
  }

  public bindWorldArrays(
    colliders: ColliderBox[],
    ramps: RampBox[],
    walkableDecks: WalkableDeck[],
    shootableMeshes: THREE.Object3D[]
  ) {
    this.worldColliders = colliders;
    this.worldRamps = ramps;
    this.worldDecks = walkableDecks;
    this.shootableMeshes = shootableMeshes;
  }

  private slotKey(type: BuildPieceType, gx: number, gy: number, gz: number, rotIdx: number): string {
    if (type === 'wall') return `w_${gx}_${gy}_${gz}_${rotIdx % 4}`;
    if (type === 'floor') return `f_${gx}_${gy}_${gz}`;
    if (type === 'roof') return `c_${gx}_${gy}_${gz}`;
    if (type === 'rampas_es') return `re_${gx}_${gy}_${gz}_${rotIdx % 4}`;
    return `r_${gx}_${gy}_${gz}_${rotIdx % 4}`;
  }

  /**
   * Computes crisp Fortnite-style grid placement right in front of the player
   * based on camera yaw & pitch so you can ramp upward, bridge floors, or box up smoothly!
   */
  public computePlacement(
    playerX: number,
    playerY: number,
    playerZ: number,
    camYaw: number,
    camPitch: number,
    piece: BuildPieceType
  ): { gx: number; gy: number; gz: number; rotIdx: number; x: number; y: number; z: number; yaw: number; key: string } {
    // Snap facing to 4 cardinal directions (0: +Z, 1: +X, 2: -Z, 3: -X)
    const normYaw = ((camYaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const rotIdx = Math.round(normYaw / (Math.PI / 2)) % 4;
    const snapYaw = rotIdx * (Math.PI / 2);
    const dirX = Math.sin(snapYaw);
    const dirZ = Math.cos(snapYaw);

    const dist = piece === 'wall' ? 2.8 : 3.2;
    const rawX = playerX + dirX * dist;
    const rawZ = playerZ + dirZ * dist;
    const pitchLevelBias = camPitch < -0.35 ? 1 : camPitch > 0.45 ? -1 : 0;

    const gx = Math.round(rawX / BUILD_GRID_SIZE);
    const gz = Math.round(rawZ / BUILD_GRID_SIZE);
    const baseLevel = Math.round(playerY / BUILD_FLOOR_HEIGHT);
    const gy = Math.max(0, baseLevel + (piece === 'floor' && camPitch < -0.22 ? 1 : piece === 'roof' ? 1 : pitchLevelBias > 0 ? 1 : 0));

    let x = gx * BUILD_GRID_SIZE;
    let z = gz * BUILD_GRID_SIZE;
    const y = gy * BUILD_FLOOR_HEIGHT;

    if (piece === 'wall') {
      // Snap wall to the front edge of the player's current cell
      const pGx = Math.round(playerX / BUILD_GRID_SIZE);
      const pGz = Math.round(playerZ / BUILD_GRID_SIZE);
      x = pGx * BUILD_GRID_SIZE + dirX * (BUILD_GRID_SIZE * 0.5);
      z = pGz * BUILD_GRID_SIZE + dirZ * (BUILD_GRID_SIZE * 0.5);
      const wallKey = this.slotKey('wall', pGx, Math.max(0, baseLevel + (pitchLevelBias > 0 ? 1 : 0)), pGz, rotIdx);
      return {
        gx: pGx,
        gy: Math.max(0, baseLevel + (pitchLevelBias > 0 ? 1 : 0)),
        gz: pGz,
        rotIdx,
        x,
        y: Math.max(0, baseLevel + (pitchLevelBias > 0 ? 1 : 0)) * BUILD_FLOOR_HEIGHT,
        z,
        yaw: snapYaw,
        key: wallKey,
      };
    }

    const key = this.slotKey(piece, gx, gy, gz, rotIdx);
    return { gx, gy, gz, rotIdx, x, y, z, yaw: snapYaw, key };
  }

  public canPlaceAt(key: string): boolean {
    return !this.pieceByKey.has(key);
  }

  public updatePreview(
    visible: boolean,
    piece: BuildPieceType,
    x: number,
    y: number,
    z: number,
    yaw: number,
    valid: boolean
  ) {
    if (!visible) {
      this.previewGroup.visible = false;
      return;
    }
    this.previewGroup.visible = true;
    if (this.previewCurrentPiece !== piece) {
      for (const m of this.previewMeshes) this.previewGroup.remove(m);
      this.previewMeshes = [];
      this.previewCurrentPiece = piece;

      const mat = valid ? this.previewMatValid : this.previewMatInvalid;
      if (piece === 'wall') {
        const m = new THREE.Mesh(this.wallPanelGeo, mat);
        m.position.y = BUILD_FLOOR_HEIGHT / 2;
        this.previewGroup.add(m);
        this.previewMeshes.push(m);
      } else if (piece === 'floor') {
        const m = new THREE.Mesh(this.floorSlabGeo, mat);
        m.position.y = 0.08;
        this.previewGroup.add(m);
        this.previewMeshes.push(m);
      } else if (piece === 'ramp' || piece === 'rampas_es') {
        const m = new THREE.Mesh(this.rampDeckGeo, mat);
        m.position.y = BUILD_FLOOR_HEIGHT / 2;
        m.rotation.x = -this.rampSlopeAngle;
        this.previewGroup.add(m);
        this.previewMeshes.push(m);
      } else {
        const m = new THREE.Mesh(this.roofConeGeo, mat);
        m.position.y = 1.08;
        this.previewGroup.add(m);
        this.previewMeshes.push(m);
      }
    }
    const targetMat = valid ? this.previewMatValid : this.previewMatInvalid;
    for (const m of this.previewMeshes) m.material = targetMat;
    this.previewGroup.position.set(x, y, z);
    this.previewGroup.rotation.set(0, yaw, 0);
  }

  private createPieceVisuals(
    type: BuildPieceType,
    material: BuildMaterial,
    pieceId: string
  ): {
    group: THREE.Group;
    hitMeshes: THREE.Mesh[];
    damageMaterials: THREE.MeshStandardMaterial[];
    baseColors: THREE.Color[];
  } {
    const meta = BUILD_MATERIAL_META[material];
    const mainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures[material],
      roughness: meta.roughness,
      metalness: meta.metalness,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: material === 'wood' ? 0x5c3615 : material === 'iron' ? 0x1e293b : 0x334155,
      roughness: Math.max(0.25, meta.roughness - 0.12),
      metalness: Math.min(0.95, meta.metalness + 0.12),
    });

    const grp = new THREE.Group();
    const hitMeshes: THREE.Mesh[] = [];
    const registerMesh = (m: THREE.Mesh) => {
      m.castShadow = false;
      m.receiveShadow = true;
      m.userData.buildPieceId = pieceId;
      hitMeshes.push(m);
      grp.add(m);
    };

    if (type === 'wall') {
      const panel = new THREE.Mesh(this.wallPanelGeo, mainMat);
      panel.position.y = BUILD_FLOOR_HEIGHT / 2;
      registerMesh(panel);
      const topBeam = new THREE.Mesh(this.wallBeamTopGeo, trimMat);
      topBeam.position.y = BUILD_FLOOR_HEIGHT - 0.08;
      registerMesh(topBeam);
      const botBeam = new THREE.Mesh(this.wallBeamTopGeo, trimMat);
      botBeam.position.y = 0.08;
      registerMesh(botBeam);
      const postL = new THREE.Mesh(this.wallPostGeo, trimMat);
      postL.position.set(-BUILD_GRID_SIZE / 2 + 0.1, BUILD_FLOOR_HEIGHT / 2, 0);
      registerMesh(postL);
      const postR = new THREE.Mesh(this.wallPostGeo, trimMat);
      postR.position.set(BUILD_GRID_SIZE / 2 - 0.1, BUILD_FLOOR_HEIGHT / 2, 0);
      registerMesh(postR);
    } else if (type === 'floor') {
      const slab = new THREE.Mesh(this.floorSlabGeo, mainMat);
      slab.position.y = 0.08;
      registerMesh(slab);
      const trimN = new THREE.Mesh(this.floorTrimGeo, trimMat);
      trimN.position.set(0, 0.08, -BUILD_GRID_SIZE / 2 + 0.1);
      registerMesh(trimN);
      const trimS = new THREE.Mesh(this.floorTrimGeo, trimMat);
      trimS.position.set(0, 0.08, BUILD_GRID_SIZE / 2 - 0.1);
      registerMesh(trimS);
    } else if (type === 'ramp' || type === 'rampas_es') {
      const isEs = type === 'rampas_es';
      const deck = new THREE.Mesh(this.rampDeckGeo, mainMat);
      deck.position.y = BUILD_FLOOR_HEIGHT / 2;
      deck.rotation.x = -this.rampSlopeAngle;
      registerMesh(deck);
      const railH = isEs ? 0.95 : 0.82;
      const rGeo = new THREE.BoxGeometry(0.32, railH, this.rampLen + 0.14);
      const railL = new THREE.Mesh(rGeo, trimMat);
      railL.position.set(-BUILD_GRID_SIZE / 2 + 0.16, BUILD_FLOOR_HEIGHT / 2 + (isEs ? 0.42 : 0.35), 0);
      railL.rotation.x = -this.rampSlopeAngle;
      registerMesh(railL);
      const railR = new THREE.Mesh(rGeo, trimMat);
      railR.position.set(BUILD_GRID_SIZE / 2 - 0.16, BUILD_FLOOR_HEIGHT / 2 + (isEs ? 0.42 : 0.35), 0);
      railR.rotation.x = -this.rampSlopeAngle;
      registerMesh(railR);
      if (isEs) {
        // Extra glowing icy slide strip down the middle
        const slipMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.6, roughness: 0.15, metalness: 0.8 });
        const slipStrip = new THREE.Mesh(new THREE.BoxGeometry(BUILD_GRID_SIZE * 0.55, 0.04, this.rampLen - 0.2), slipMat);
        slipStrip.position.set(0, BUILD_FLOOR_HEIGHT / 2 + 0.14, 0);
        slipStrip.rotation.x = -this.rampSlopeAngle;
        registerMesh(slipStrip);
      }
    } else {
      const base = new THREE.Mesh(this.roofBaseGeo, trimMat);
      base.position.y = 0.08;
      registerMesh(base);
      const cone = new THREE.Mesh(this.roofConeGeo, mainMat);
      cone.position.y = 1.1;
      registerMesh(cone);
    }

    return {
      group: grp,
      hitMeshes,
      damageMaterials: [mainMat, trimMat],
      baseColors: [mainMat.color.clone(), trimMat.color.clone()],
    };
  }

  public placePiece(
    type: BuildPieceType,
    material: BuildMaterial,
    placement: { gx: number; gy: number; gz: number; rotIdx: number; x: number; y: number; z: number; yaw: number; key: string },
    getGroundY: (x: number, z: number, refY?: number) => number,
    callbacks?: BuildCollapseCallbacks,
    overrideId?: string
  ): BuildPieceEntity | null {
    if (this.pieceByKey.has(placement.key) || (overrideId && this.pieceById.has(overrideId))) return null;

    const meta = BUILD_MATERIAL_META[material];
    const id = overrideId || `bld_${this.nextId++}`;
    const vis = this.createPieceVisuals(type, material, id);
    vis.group.position.set(placement.x, placement.y, placement.z);
    vis.group.rotation.set(0, placement.yaw, 0);
    vis.group.scale.setScalar(0.18);
    this.group.add(vis.group);

    const colliders: ColliderBox[] = [];
    const decks: WalkableDeck[] = [];
    const ramps: RampBox[] = [];

    if (type === 'wall') {
      const isAlongX = placement.rotIdx % 2 === 0;
      const halfW = isAlongX ? BUILD_GRID_SIZE / 2 : 0.22;
      const halfD = isAlongX ? 0.22 : BUILD_GRID_SIZE / 2;
      const col: ColliderBox = {
        minX: placement.x - halfW,
        maxX: placement.x + halfW,
        minZ: placement.z - halfD,
        maxZ: placement.z + halfD,
        minY: placement.y,
        maxY: placement.y + BUILD_FLOOR_HEIGHT,
      };
      colliders.push(col);
      this.worldColliders.push(col);
    } else if (type === 'floor') {
      const deck: WalkableDeck = {
        minX: placement.x - BUILD_GRID_SIZE / 2,
        maxX: placement.x + BUILD_GRID_SIZE / 2,
        minZ: placement.z - BUILD_GRID_SIZE / 2,
        maxZ: placement.z + BUILD_GRID_SIZE / 2,
        topY: placement.y + 0.22,
      };
      decks.push(deck);
      this.worldDecks.push(deck);
    } else if (type === 'ramp' || type === 'rampas_es') {
      const ramp: RampBox = {
        x: placement.x,
        z: placement.z,
        baseY: placement.y,
        yaw: placement.yaw,
        width: BUILD_GRID_SIZE,
        length: BUILD_GRID_SIZE + 0.2,
        height: BUILD_FLOOR_HEIGHT,
        slippery: type === 'rampas_es',
      };
      ramps.push(ramp);
      this.worldRamps.push(ramp);
    } else {
      const deck: WalkableDeck = {
        minX: placement.x - BUILD_GRID_SIZE / 2,
        maxX: placement.x + BUILD_GRID_SIZE / 2,
        minZ: placement.z - BUILD_GRID_SIZE / 2,
        maxZ: placement.z + BUILD_GRID_SIZE / 2,
        topY: placement.y + 1.85,
      };
      decks.push(deck);
      this.worldDecks.push(deck);
      const col: ColliderBox = {
        minX: placement.x - 1.25,
        maxX: placement.x + 1.25,
        minZ: placement.z - 1.25,
        maxZ: placement.z + 1.25,
        minY: placement.y,
        maxY: placement.y + 1.55,
      };
      colliders.push(col);
      this.worldColliders.push(col);
    }

    for (const m of vis.hitMeshes) this.shootableMeshes.push(m);

    const gyBelow = getGroundY(placement.x, placement.z, placement.y + 0.5);
    const isGrounded = Math.abs(placement.y - gyBelow) <= 1.65 || placement.y <= gyBelow + 1.1;

    const entity: BuildPieceEntity = {
      id,
      key: placement.key,
      type,
      material,
      gx: placement.gx,
      gy: placement.gy,
      gz: placement.gz,
      rotIdx: placement.rotIdx,
      x: placement.x,
      y: placement.y,
      z: placement.z,
      yaw: placement.yaw,
      hp: meta.hp,
      maxHp: meta.hp,
      state: 'building',
      buildAnim: 0.15,
      wobbleTimer: 0,
      group: vis.group,
      hitMeshes: vis.hitMeshes,
      damageMaterials: vis.damageMaterials,
      baseColors: vis.baseColors,
      colliders,
      decks,
      ramps,
      isGrounded,
      fallDelay: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      lifeAfterFall: 0,
    };

    this.pieces.push(entity);
    this.pieceById.set(id, entity);
    this.pieceByKey.set(placement.key, entity);

    this.spawnShards(placement.x, placement.y + 0.8, placement.z, material, 4, 4.2);
    callbacks?.onPartBreak?.(placement.x, placement.y + 0.5, placement.z, material);
    return entity;
  }

  private removePiecePhysics(p: BuildPieceEntity) {
    for (const c of p.colliders) {
      const i = this.worldColliders.indexOf(c);
      if (i !== -1) this.worldColliders.splice(i, 1);
    }
    for (const d of p.decks) {
      const i = this.worldDecks.indexOf(d);
      if (i !== -1) this.worldDecks.splice(i, 1);
    }
    for (const r of p.ramps) {
      const i = this.worldRamps.indexOf(r);
      if (i !== -1) this.worldRamps.splice(i, 1);
    }
    for (const m of p.hitMeshes) {
      const i = this.shootableMeshes.indexOf(m);
      if (i !== -1) this.shootableMeshes.splice(i, 1);
    }
    p.colliders = [];
    p.decks = [];
    p.ramps = [];
  }

  private launchPieceFalling(p: BuildPieceEntity, delay = 0, blastX?: number, blastZ?: number, power = 4.2) {
    if (p.state === 'falling') return;
    p.state = 'falling';
    p.fallDelay = delay;
    p.lifeAfterFall = 0;
    this.pieceByKey.delete(p.key);
    this.removePiecePhysics(p);

    let outX = (Math.random() - 0.5) * 2;
    let outZ = (Math.random() - 0.5) * 2;
    if (blastX !== undefined && blastZ !== undefined) {
      outX = p.x - blastX;
      outZ = p.z - blastZ;
      const d = Math.hypot(outX, outZ);
      if (d > 0.1) {
        outX /= d;
        outZ /= d;
      }
    }
    p.vx = outX * power;
    p.vy = 1.6 + Math.random() * 2.4;
    p.vz = outZ * power;
    p.vrx = (Math.random() - 0.5) * 3.8;
    p.vry = (Math.random() - 0.5) * 2.2;
    p.vrz = (Math.random() - 0.5) * 3.8;
  }

  private areAdjacent(a: BuildPieceEntity, b: BuildPieceEntity): boolean {
    const dx = Math.abs(a.x - b.x);
    const dy = Math.abs(a.y - b.y);
    const dz = Math.abs(a.z - b.z);
    // Generous adjacency check so ramps (stairs), floors, and walls linked vertically or horizontally cascade collapse!
    return dx <= BUILD_GRID_SIZE * 1.45 && dz <= BUILD_GRID_SIZE * 1.45 && dy <= BUILD_FLOOR_HEIGHT * 1.65;
  }

  /**
   * Fortnite-style BFS structural collapse:
   * Any player build piece no longer connected to a grounded piece immediately detaches,
   * tumbles down with gravity/spin, and shatters into material shards!
   */
  private checkStructuralIntegrity(cb?: BuildCollapseCallbacks) {
    const active: BuildPieceEntity[] = [];
    for (const p of this.pieces) {
      if (p.state !== 'falling') active.push(p);
    }
    if (active.length === 0) return;

    const visited = new Set<string>();
    const queue: Array<{ p: BuildPieceEntity; depth: number }> = [];
    for (const p of active) {
      if (p.isGrounded) {
        visited.add(p.id);
        queue.push({ p, depth: 0 });
      }
    }

    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      for (const other of active) {
        if (visited.has(other.id)) continue;
        if (this.areAdjacent(cur.p, other)) {
          visited.add(other.id);
          queue.push({ p: other, depth: cur.depth + 1 });
        }
      }
    }

    let collapsedCount = 0;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const p of active) {
      if (!visited.has(p.id)) {
        collapsedCount++;
        cx += p.x;
        cy += p.y;
        cz += p.z;
        this.launchPieceFalling(p, Math.min(0.45, collapsedCount * 0.055), undefined, undefined, 2.2);
      }
    }
    if (collapsedCount > 0) {
      cx /= collapsedCount;
      cy /= collapsedCount;
      cz /= collapsedCount;
      cb?.onTremor?.(Math.min(0.95, 0.25 + collapsedCount * 0.08), 0.9);
      cb?.onCollapse?.(cx, cy, cz, collapsedCount);
    }
  }

  public getPieceKeyById(pieceId: string): string | undefined {
    return this.pieceById.get(pieceId)?.key;
  }

  public applyDamage(
    pieceId: string,
    dmg: number,
    hitX?: number,
    hitY?: number,
    hitZ?: number,
    cb?: BuildCollapseCallbacks
  ): boolean {
    const p = this.pieceById.get(pieceId) || this.pieceByKey.get(pieceId);
    if (!p || p.state === 'falling') return false;
    p.hp -= dmg;
    p.wobbleTimer = 0.22;
    const ratio = THREE.MathUtils.clamp(p.hp / p.maxHp, 0, 1);
    for (let i = 0; i < p.damageMaterials.length; i++) {
      p.damageMaterials[i].color.copy(p.baseColors[i]).multiplyScalar(0.32 + 0.68 * ratio);
    }
    const sx = hitX ?? p.x;
    const sy = hitY ?? p.y + 1.2;
    const sz = hitZ ?? p.z;
    this.spawnShards(sx, sy, sz, p.material, p.hp <= 0 ? 12 : 4, p.hp <= 0 ? 8.8 : 5.2);
    cb?.onPartBreak?.(sx, sy, sz, p.material);

    if (p.hp <= 0) {
      this.launchPieceFalling(p, 0, sx, sz, 6.2);
      this.checkStructuralIntegrity(cb);
      return true;
    }
    return false;
  }

  public applyExplosion(
    x: number,
    y: number,
    z: number,
    radius: number,
    maxDmg: number,
    isC4: boolean,
    cb?: BuildCollapseCallbacks
  ): number {
    let broken = 0;
    const effRadius = isC4 ? radius * 1.15 : radius;
    for (const p of this.pieces) {
      if (p.state === 'falling') continue;
      const dist = Math.hypot(p.x - x, p.y + 1.1 - y, p.z - z);
      if (dist > effRadius + 2.2) continue;
      const falloff = Math.max(0.15, 1 - dist / (effRadius + 2.2));
      const dmg = maxDmg * falloff * (isC4 ? 2.2 : 1.35);
      p.hp -= dmg;
      p.wobbleTimer = 0.28;
      const ratio = THREE.MathUtils.clamp(p.hp / p.maxHp, 0, 1);
      for (let i = 0; i < p.damageMaterials.length; i++) {
        p.damageMaterials[i].color.copy(p.baseColors[i]).multiplyScalar(0.3 + 0.7 * ratio);
      }
      if (p.hp <= 0) {
        broken++;
        this.spawnShards(p.x, p.y + 1.0, p.z, p.material, 12, 9.8);
        cb?.onPartBreak?.(p.x, p.y + 1.0, p.z, p.material);
        this.launchPieceFalling(p, 0, x, z, 8.6);
      }
    }
    if (broken > 0) this.checkStructuralIntegrity(cb);
    return broken;
  }

  public applyHammerStrike(
    x: number,
    y: number,
    z: number,
    radius: number,
    dmg: number,
    cb?: BuildCollapseCallbacks
  ): number {
    let broken = 0;
    for (const p of this.pieces) {
      if (p.state === 'falling') continue;
      const dist = Math.hypot(p.x - x, p.y + 1.2 - y, p.z - z);
      if (dist > radius + 2.0) continue;
      if (this.applyDamage(p.id, dmg, x, y, z, cb)) broken++;
    }
    return broken;
  }

  public findC4SurfaceHit(
    prevX: number,
    prevY: number,
    prevZ: number,
    x: number,
    y: number,
    z: number,
    margin = 0.24
  ): BuildC4Hit | null {
    if (this.pieces.length === 0) return null;
    const steps = 4;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const sx = prevX + (x - prevX) * t;
      const sy = prevY + (y - prevY) * t;
      const sz = prevZ + (z - prevZ) * t;
      for (const p of this.pieces) {
        if (p.state === 'falling') continue;
        for (const c of p.colliders) {
          const minY = c.minY ?? -999;
          if (
            sx >= c.minX - margin && sx <= c.maxX + margin &&
            sy >= minY - margin && sy <= c.maxY + margin &&
            sz >= c.minZ - margin && sz <= c.maxZ + margin
          ) {
            const dl = Math.abs(sx - c.minX);
            const dr = Math.abs(c.maxX - sx);
            const dn = Math.abs(sz - c.minZ);
            const ds = Math.abs(c.maxZ - sz);
            const minD = Math.min(dl, dr, dn, ds);
            return {
              x: sx,
              y: sy,
              z: sz,
              nx: minD === dl ? -1 : minD === dr ? 1 : 0,
              ny: 0,
              nz: minD === dn ? -1 : minD === ds ? 1 : 0,
              pieceId: p.id,
            };
          }
        }
        for (const d of p.decks) {
          if (
            sx >= d.minX - margin && sx <= d.maxX + margin &&
            sz >= d.minZ - margin && sz <= d.maxZ + margin &&
            Math.abs(sy - d.topY) <= 0.42 + margin
          ) {
            return { x: sx, y: d.topY + 0.08, z: sz, nx: 0, ny: 1, nz: 0, pieceId: p.id };
          }
        }
      }
    }
    return null;
  }

  private spawnShards(x: number, y: number, z: number, material: BuildMaterial, count: number, power: number) {
    const meta = BUILD_MATERIAL_META[material];
    for (let i = 0; i < count; i++) {
      if (this.shards.length >= MAX_SHARDS) {
        const old = this.shards.shift();
        if (old) {
          this.group.remove(old.mesh);
          (old.mesh.material as THREE.Material).dispose();
        }
      }
      const mat = new THREE.MeshStandardMaterial({
        color: meta.shardColor,
        roughness: meta.roughness,
        metalness: meta.metalness,
      });
      const mesh = new THREE.Mesh(this.shardGeo, mat);
      if (material === 'wood') {
        mesh.scale.set(0.18 + Math.random() * 0.22, 0.08 + Math.random() * 0.06, 0.8 + Math.random() * 0.9);
      } else if (material === 'iron') {
        mesh.scale.set(0.5 + Math.random() * 0.55, 0.09, 0.45 + Math.random() * 0.55);
      } else {
        mesh.scale.set(0.16, 0.16, 0.9 + Math.random() * 0.9);
      }
      mesh.position.set(x + (Math.random() - 0.5) * 1.6, y + (Math.random() - 0.5) * 1.0, z + (Math.random() - 0.5) * 1.6);
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.group.add(mesh);

      const ang = Math.random() * Math.PI * 2;
      const spd = (0.4 + Math.random() * 1.0) * power;
      this.shards.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 1.8 + Math.random() * power * 0.65,
        vz: Math.sin(ang) * spd,
        vrx: (Math.random() - 0.5) * 8,
        vry: (Math.random() - 0.5) * 8,
        vrz: (Math.random() - 0.5) * 8,
        life: 0,
        maxLife: 2.2 + Math.random() * 1.4,
      });
    }
  }

  public update(dt: number, getGroundY: (x: number, z: number) => number) {
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i];
      if (p.state === 'building') {
        p.buildAnim = Math.min(1, p.buildAnim + dt * 7.8);
        const s = 1 - Math.pow(1 - p.buildAnim, 3);
        p.group.scale.setScalar(s);
        if (p.buildAnim >= 1) p.state = 'intact';
      } else if (p.state === 'intact') {
        if (p.wobbleTimer > 0) {
          p.wobbleTimer = Math.max(0, p.wobbleTimer - dt);
          const amp = p.wobbleTimer * 0.25;
          p.group.position.set(
            p.x + Math.sin(p.wobbleTimer * 70) * amp,
            p.y + Math.cos(p.wobbleTimer * 56) * amp * 0.35,
            p.z + Math.cos(p.wobbleTimer * 63) * amp
          );
          if (p.wobbleTimer === 0) p.group.position.set(p.x, p.y, p.z);
        }
      } else if (p.state === 'falling') {
        if (p.fallDelay > 0) {
          p.fallDelay -= dt;
          p.group.position.x = p.x + Math.sin(p.fallDelay * 80) * 0.12;
          continue;
        }
        p.vy -= 18 * dt;
        p.group.position.x += p.vx * dt;
        p.group.position.y += p.vy * dt;
        p.group.position.z += p.vz * dt;
        p.group.rotation.x += p.vrx * dt;
        p.group.rotation.y += p.vry * dt;
        p.group.rotation.z += p.vrz * dt;
        p.lifeAfterFall += dt;

        const gy = getGroundY(p.group.position.x, p.group.position.z);
        if (p.group.position.y <= gy + 0.15 || p.lifeAfterFall > 2.4) {
          p.group.getWorldPosition(_tmpVec);
          this.spawnShards(_tmpVec.x, Math.max(gy + 0.5, _tmpVec.y), _tmpVec.z, p.material, 8, 7.6);
          this.disposePiece(p);
          this.pieces.splice(i, 1);
        }
      }
    }

    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i];
      s.life += dt;
      s.vy -= 16.5 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.rotation.x += s.vrx * dt;
      s.mesh.rotation.y += s.vry * dt;
      s.mesh.rotation.z += s.vrz * dt;
      const gy = getGroundY(s.mesh.position.x, s.mesh.position.z) + 0.08;
      if (s.mesh.position.y < gy) {
        s.mesh.position.y = gy;
        s.vy *= -0.25;
        s.vx *= 0.6;
        s.vz *= 0.6;
      }
      if (s.life >= s.maxLife) {
        this.group.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.shards.splice(i, 1);
      }
    }
  }

  private disposePiece(p: BuildPieceEntity) {
    this.removePiecePhysics(p);
    this.pieceById.delete(p.id);
    this.pieceByKey.delete(p.key);
    this.group.remove(p.group);
    for (const m of p.damageMaterials) m.dispose();
  }

  public clearAll() {
    for (const p of this.pieces) this.disposePiece(p);
    this.pieces = [];
    for (const s of this.shards) {
      this.group.remove(s.mesh);
      (s.mesh.material as THREE.Material).dispose();
    }
    this.shards = [];
  }

  public dispose() {
    this.clearAll();
    this.wallPanelGeo.dispose();
    this.wallBeamTopGeo.dispose();
    this.wallPostGeo.dispose();
    this.floorSlabGeo.dispose();
    this.floorTrimGeo.dispose();
    this.rampDeckGeo.dispose();
    this.rampRailGeo.dispose();
    this.roofConeGeo.dispose();
    this.roofBaseGeo.dispose();
    this.shardGeo.dispose();
    this.textures.wood.dispose();
    this.textures.iron.dispose();
    this.textures.steel.dispose();
    this.previewMatValid.dispose();
    this.previewMatInvalid.dispose();
  }
}
