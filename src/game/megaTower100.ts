import * as THREE from 'three';
import { ColliderBox, RampBox, WalkableDeck } from './world';

export const MEGA_TOWER_FLOORS = 100;
export const MEGA_TOWER_FLOOR_HEIGHT = 4.0;
export const MEGA_TOWER_WIDTH = 28;
export const MEGA_TOWER_DEPTH = 24;
export const MEGA_TOWER_HEIGHT = MEGA_TOWER_FLOORS * MEGA_TOWER_FLOOR_HEIGHT; // 400m!

export interface TowerDoor {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  baseY: number;
  floor: number;
  axis: 'x' | 'z';
  width: number;
  height: number;
  isOpen: boolean;
  openFrac: number;
  leftLeaf: THREE.Mesh;
  rightLeaf: THREE.Mesh;
  leftBasePos: number;
  rightBasePos: number;
  collider: ColliderBox;
}

export interface ElevatorStateSnapshot {
  currentFloor: number; // 1..100
  targetFloor: number; // 1..100
  moving: boolean;
  altitude: number;
  floors: number;
  cabY: number;
}

export interface TowerCollapseCallbacks {
  onTremor?: (intensity: number, duration?: number) => void;
  onCollapseAudio?: (x: number, y: number, z: number, intensity: number) => void;
  onPartBreakAudio?: (x: number, y: number, z: number) => void;
  onCrushArea?: (x: number, y: number, z: number, radius: number, dmg: number) => void;
  onSpawnMinicubes?: (x: number, y: number, z: number, count: number, colorHex: number, power: number) => void;
  onSpawnDust?: (x: number, y: number, z: number, count: number, scaleMult: number, outward?: boolean) => void;
  onSpawnFire?: (x: number, y: number, z: number, width: number, depth: number) => void;
  onSpawnGroundSurge?: (x: number, y: number, z: number, radius: number, count?: number) => void;
  onBanner?: (text: string) => void;
}

interface StructuralPillar {
  id: string;
  floor: number;
  colIdx: number;
  instanceIdx: number;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  hp: number;
  maxHp: number;
  broken: boolean;
  collider: ColliderBox;
  baseColor: THREE.Color;
}

export interface TowerC4Hit {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  pillarId?: string;
}

export class MegaTower100System {
  public readonly group = new THREE.Group();
  private towerBodyGroup = new THREE.Group();
  public readonly x: number;
  public readonly z: number;
  public readonly baseY: number;
  public readonly floors = MEGA_TOWER_FLOORS;
  public readonly floorHeight = MEGA_TOWER_FLOOR_HEIGHT;
  public readonly width = MEGA_TOWER_WIDTH;
  public readonly depth = MEGA_TOWER_DEPTH;

  public doors: TowerDoor[] = [];

  // Elevator runtime state
  private cabGroup = new THREE.Group();
  private cabDoorLeft!: THREE.Mesh;
  private cabDoorRight!: THREE.Mesh;
  private cabFloorDeck!: WalkableDeck;
  private shaftBarrierCol!: ColliderBox;
  private shaftDoorLeft!: THREE.Mesh;
  private shaftDoorRight!: THREE.Mesh;
  private shaftDoorGroup = new THREE.Group();

  private cabY = 0; // local height above baseY
  private targetFloorIdx = 0; // 0..99
  private currentFloorDisplay = 1; // 1..100
  private elevatorSpeed = 0;
  private elevatorMoving = false;
  private doorOpenFrac = 1;
  private activeShaftDoorFloorIdx = 0;

  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];

  // Full 100-story structural pillar demolition state (8 load-bearing pillars per floor x 100 floors = 800!)
  public pillars: StructuralPillar[] = [];
  private pillarInstanced: THREE.InstancedMesh | null = null;
  private pillarBandInstanced: THREE.InstancedMesh | null = null;
  private rebarGroup = new THREE.Group();
  private rebarGeo: THREE.BufferGeometry | null = null;
  private rebarMat: THREE.Material | null = null;
  public collapseState: 'standing' | 'toppling' | 'imploding' | 'fallen' = 'standing';
  public fireActive = false;
  private fireFloor = 0;
  private fireTimer = 0;
  private fireEmitTimer = 0;
  private fireSfxTimer = 0;
  private toppleDirX = 1;
  private toppleDirZ = 0;
  private lastPlayerX = 0;
  private lastPlayerY = 0;
  private lastPlayerZ = 0;
  private riderChunkIdx = -1;
  private riderLocalOffset = new THREE.Vector3();
  private worldColliders: ColliderBox[] = [];
  private worldDecks: WalkableDeck[] = [];
  private worldRamps: RampBox[] = [];
  private ownedColliders: ColliderBox[] = [];
  private ownedDecks: WalkableDeck[] = [];
  private ownedRamps: RampBox[] = [];
  private shatterChunks: Array<{
    mesh: THREE.Group;
    vx: number;
    vy: number;
    vz: number;
    vrx: number;
    vry: number;
    vrz: number;
    delay: number;
    impacted: boolean;
    settled?: boolean;
    halfH: number;
  }> = [];

  constructor(x: number, baseY: number, z: number, maxAnisotropy: number) {
    this.x = x;
    this.baseY = baseY;
    this.z = z;
    this.buildVisualsAndGeometry(maxAnisotropy);
    // Move all upper building visuals into towerBodyGroup so the ENTIRE 100-story tower can topple or implode!
    while (this.group.children.length > 0) {
      this.towerBodyGroup.add(this.group.children[0]);
    }
    this.group.add(this.towerBodyGroup);
    this.buildDestructiblePillars();
    this.towerBodyGroup.add(this.rebarGroup);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private makeHelipadTexture(maxAnisotropy: number): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(88, 66, 20, 124);
    ctx.fillRect(148, 66, 20, 124);
    ctx.fillRect(88, 118, 80, 20);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    this.textures.push(tex);
    return tex;
  }

  private makeSignTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 504, 120);
    ctx.fillStyle = fg;
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 66);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(tex);
    return tex;
  }

  private buildVisualsAndGeometry(maxAnisotropy: number) {
    const W = this.width;
    const D = this.depth;
    const H = MEGA_TOWER_HEIGHT;
    const FH = this.floorHeight;

    const concreteMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.78, metalness: 0.14 })
    );
    const darkSteelMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.82 })
    );
    const glassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.14,
        metalness: 0.65,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      })
    );
    const solidGlassFrameMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.3, metalness: 0.72 })
    );
    const goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.32, metalness: 0.75 })
    );
    const doorMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.38, metalness: 0.68 })
    );
    const glassDoorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        roughness: 0.12,
        metalness: 0.5,
        transparent: true,
        opacity: 0.58,
      })
    );
    const stairStepMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85, metalness: 0.08 })
    );
    const railingMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.72 })
    );
    const elevGlowMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );

    // 1. Massive Reinforced Plinth / Lobby Foundation
    const plinth = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(W + 4.5, 0.5, D + 4.5)),
      concreteMat
    );
    plinth.position.set(this.x, this.baseY - 0.18, this.z);
    plinth.receiveShadow = true;
    this.group.add(plinth);

    // 2. Tower Title Sign above Main Entrance!
    const signTex = this.makeSignTexture('TORRE FIRESTORM • 100 ANDARES', '#0f172a', '#f8fafc');
    const signMesh = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(14, 2.8)),
      this.trackMat(new THREE.MeshBasicMaterial({ map: signTex }))
    );
    signMesh.position.set(this.x, this.baseY + 5.6, this.z + D / 2 + 0.35);
    this.group.add(signMesh);

    // 3. Structural Steel Mega-Columns are now built as 800 REAL destructible pillars (8 x 100 floors) in buildDestructiblePillars()!

    // 4. Exterior Panoramic Curtain Glass Walls (400m tall, depthWrite false so interiors stay crystal clear!)
    const sideGlassGeo = this.trackGeo(new THREE.PlaneGeometry(D - 1.4, H - FH));
    const northGlassGeo = this.trackGeo(new THREE.PlaneGeometry(W - 1.4, H - FH));
    const westGlass = new THREE.Mesh(sideGlassGeo, glassMat);
    westGlass.rotation.y = -Math.PI / 2;
    westGlass.position.set(this.x - W / 2 + 0.08, this.baseY + FH + (H - FH) / 2, this.z);
    const eastGlass = new THREE.Mesh(sideGlassGeo, glassMat);
    eastGlass.rotation.y = Math.PI / 2;
    eastGlass.position.set(this.x + W / 2 - 0.08, this.baseY + FH + (H - FH) / 2, this.z);
    const northGlass = new THREE.Mesh(northGlassGeo, glassMat);
    northGlass.rotation.y = Math.PI;
    northGlass.position.set(this.x, this.baseY + FH + (H - FH) / 2, this.z - D / 2 + 0.08);
    const southGlass = new THREE.Mesh(northGlassGeo, glassMat);
    southGlass.position.set(this.x, this.baseY + FH + (H - FH) / 2, this.z + D / 2 - 0.08);
    this.group.add(westGlass, eastGlass, northGlass, southGlass);

    // 5. InstancedMesh for ALL 100 Floor Slabs + Horizontal Steel Fascia Bands (just 2 draw calls!)
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    // Main floor slab segments around the stairwell & elevator openings (instanced for all 100 floors!)
    const hallSlabGeo = this.trackGeo(new THREE.BoxGeometry(19.0, 0.32, 13.0));
    const northSlabGeo = this.trackGeo(new THREE.BoxGeometry(11.0, 0.32, 10.0));
    const eastStripGeo = this.trackGeo(new THREE.BoxGeometry(2.0, 0.32, 10.0));
    const neStripGeo = this.trackGeo(new THREE.BoxGeometry(8.0, 0.32, 4.0));
    const westStripGeo = this.trackGeo(new THREE.BoxGeometry(1.0, 0.32, 23.0));
    const swLandGeo = this.trackGeo(new THREE.BoxGeometry(7.0, 0.32, 5.0));
    const nwLandGeo = this.trackGeo(new THREE.BoxGeometry(7.0, 0.32, 5.0));
    const midLandGeo = this.trackGeo(new THREE.BoxGeometry(7.0, 0.28, 4.0));

    const instHall = new THREE.InstancedMesh(hallSlabGeo, concreteMat, this.floors);
    const instNorth = new THREE.InstancedMesh(northSlabGeo, concreteMat, this.floors);
    const instEast = new THREE.InstancedMesh(eastStripGeo, concreteMat, this.floors);
    const instNE = new THREE.InstancedMesh(neStripGeo, concreteMat, this.floors);
    const instWest = new THREE.InstancedMesh(westStripGeo, concreteMat, this.floors);
    const instSW = new THREE.InstancedMesh(swLandGeo, concreteMat, this.floors);
    const instNW = new THREE.InstancedMesh(nwLandGeo, concreteMat, this.floors);
    const instMid = new THREE.InstancedMesh(midLandGeo, stairStepMat, this.floors - 1);

    // Exterior architectural fascia bands (highlight every 10th floor + floor 50 + floor 100!)
    const bandGeo = this.trackGeo(new THREE.BoxGeometry(W + 0.5, 0.48, D + 0.5));
    const instBands = new THREE.InstancedMesh(bandGeo, solidGlassFrameMat, this.floors);

    for (let f = 0; f < this.floors; f++) {
      const fy = this.baseY + f * FH - 0.16;

      dummy.position.set(this.x + 4.0, fy, this.z + 5.0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      instHall.setMatrixAt(f, dummy.matrix);

      dummy.position.set(this.x, fy, this.z - 6.5);
      dummy.updateMatrix();
      instNorth.setMatrixAt(f, dummy.matrix);

      dummy.position.set(this.x + 12.5, fy, this.z - 6.5);
      dummy.updateMatrix();
      instEast.setMatrixAt(f, dummy.matrix);

      dummy.position.set(this.x + 9.5, fy, this.z - 9.5);
      dummy.updateMatrix();
      instNE.setMatrixAt(f, dummy.matrix);

      dummy.position.set(this.x - 13.0, fy, this.z);
      dummy.updateMatrix();
      instWest.setMatrixAt(f, dummy.matrix);

      dummy.position.set(this.x - 9.0, fy, this.z + 9.0);
      dummy.updateMatrix();
      instSW.setMatrixAt(f, dummy.matrix);

      dummy.position.set(this.x - 9.0, fy, this.z - 9.0);
      dummy.updateMatrix();
      instNW.setMatrixAt(f, dummy.matrix);

      // Exterior fascia highlight band
      dummy.position.set(this.x, this.baseY + f * FH, this.z);
      dummy.scale.set(f === 49 || f === 99 ? 1.12 : 1, f % 10 === 0 ? 1.4 : 1, f === 49 || f === 99 ? 1.12 : 1);
      dummy.updateMatrix();
      instBands.setMatrixAt(f, dummy.matrix);
      if (f === 49 || f === 99) {
        color.setHex(0xf59e0b);
      } else if (f % 10 === 0) {
        color.setHex(0x38bdf8);
      } else {
        color.setHex(0x334155);
      }
      instBands.setColorAt(f, color);

      if (f < this.floors - 1) {
        dummy.position.set(this.x - 9.0, this.baseY + f * FH + 2.0 - 0.14, this.z - 4.2);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        instMid.setMatrixAt(f, dummy.matrix);
      }
    }
    for (const im of [instHall, instNorth, instEast, instNE, instWest, instSW, instNW, instMid, instBands]) {
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false;
      im.receiveShadow = true;
      this.group.add(im);
    }
    if (instBands.instanceColor) instBands.instanceColor.needsUpdate = true;

    // 6. Instanced visual Stair Treads connecting ALL 100 floors (double-flight dogleg!)
    const stepsPerFlight = 8;
    const totalSteps = (this.floors - 1) * stepsPerFlight * 2;
    const stepGeo = this.trackGeo(new THREE.BoxGeometry(2.6, 0.25, 1.05));
    const instSteps = new THREE.InstancedMesh(stepGeo, stairStepMat, totalSteps);
    let sIdx = 0;
    for (let f = 0; f < this.floors - 1; f++) {
      const fBaseY = this.baseY + f * FH;
      // Flight A: West lane (x = -10.5), climbs going North (z = +5.8 -> -2.2) from 0 to 2.0m
      for (let s = 0; s < stepsPerFlight; s++) {
        const t = (s + 0.5) / stepsPerFlight;
        dummy.position.set(this.x - 10.5, fBaseY + t * 2.0 - 0.12, this.z + 5.8 - t * 8.0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        instSteps.setMatrixAt(sIdx++, dummy.matrix);
      }
      // Flight B: East lane (x = -7.5), climbs going South (z = -2.2 -> +5.8) from 2.0 to 4.0m
      for (let s = 0; s < stepsPerFlight; s++) {
        const t = (s + 0.5) / stepsPerFlight;
        dummy.position.set(this.x - 7.5, fBaseY + 2.0 + t * 2.0 - 0.12, this.z - 2.2 + t * 8.0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        instSteps.setMatrixAt(sIdx++, dummy.matrix);
      }
    }
    instSteps.instanceMatrix.needsUpdate = true;
    instSteps.frustumCulled = false;
    this.group.add(instSteps);

    // 7. Continuous Elevator Shaft Vertical Steel Guide Rails & Glowing Frame
    const railGeo = this.trackGeo(new THREE.BoxGeometry(0.28, H, 0.28));
    for (const [rx, rz] of [
      [5.55, -1.55],
      [11.45, -1.55],
      [5.55, -7.45],
      [11.45, -7.45],
    ]) {
      const rail = new THREE.Mesh(railGeo, darkSteelMat);
      rail.position.set(this.x + rx, this.baseY + H / 2, this.z + rz);
      this.group.add(rail);
    }
    const shaftLightStrip = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.18, H, 0.18)),
      elevGlowMat
    );
    shaftLightStrip.position.set(this.x + 8.5, this.baseY + H / 2, this.z - 7.35);
    this.group.add(shaftLightStrip);

    // 8. Ground Floor Solid Brick/Steel Lobby Framing Walls (leaving crisp door gap at z=+12, x=[-2.8, +2.8])
    const wallMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.28 })
    );
    const makeWall = (cx: number, cy: number, cz: number, w: number, h: number, d: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
      m.position.set(cx, cy, cz);
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
    };
    // Front lobby left & right solid walls around entrance door
    makeWall(this.x - 8.4, this.baseY + 2.0, this.z + D / 2 - 0.3, 11.2, 4.0, 0.6, wallMat);
    makeWall(this.x + 8.4, this.baseY + 2.0, this.z + D / 2 - 0.3, 11.2, 4.0, 0.6, wallMat);
    // Above lobby door transom
    makeWall(this.x, this.baseY + 3.6, this.z + D / 2 - 0.3, 5.6, 0.8, 0.6, goldMat);

    // Main Entrance Functional Sliding Double Glass Doors!
    this.createFunctionalDoor(
      'mt_door_lobby',
      'PORTA PRINCIPAL',
      this.x,
      this.baseY,
      this.z + D / 2 - 0.3,
      0,
      'x',
      5.6,
      3.2,
      glassDoorMat
    );

    // Stairwell Entrance Functional Fire Door on Floor 1 (Ground) + Floor 50 + Floor 100
    this.createFunctionalDoor(
      'mt_door_stair_1',
      'PORTA DA ESCADA (1º)',
      this.x - 9.0,
      this.baseY,
      this.z + 6.5,
      0,
      'x',
      3.2,
      2.9,
      doorMat
    );
    this.createFunctionalDoor(
      'mt_door_stair_50',
      'PORTA DA ESCADA (50º)',
      this.x - 9.0,
      this.baseY + 49 * FH,
      this.z + 6.5,
      49,
      'x',
      3.2,
      2.9,
      doorMat
    );
    this.createFunctionalDoor(
      'mt_door_stair_100',
      'PORTA COBERTURA (100º)',
      this.x - 9.0,
      this.baseY + 99 * FH,
      this.z + 6.5,
      99,
      'x',
      3.2,
      2.9,
      doorMat
    );

    // Elevator Lobby Call Sign on Ground Floor
    const elevSignTex = this.makeSignTexture('ELEVADOR [F] • 1–100', '#0284c7', '#f8fafc');
    const elevSign = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(5.6, 1.0)),
      this.trackMat(new THREE.MeshBasicMaterial({ map: elevSignTex }))
    );
    elevSign.position.set(this.x + 8.5, this.baseY + 3.45, this.z - 1.38);
    this.group.add(elevSign);

    // Stairwell Sign on Ground Floor
    const stairSignTex = this.makeSignTexture('ESCADAS 1–100 ↑', '#d97706', '#0f172a');
    const stairSign = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(4.4, 0.85)),
      this.trackMat(new THREE.MeshBasicMaterial({ map: stairSignTex }))
    );
    stairSign.position.set(this.x - 9.0, this.baseY + 3.45, this.z + 6.72);
    this.group.add(stairSign);

    // 9. Panoramic Glass Observation Deck Railings at Floor 50 & Floor 100 Rooftop!
    for (const skyFloor of [49, 99]) {
      const sy = this.baseY + skyFloor * FH;
      const railH = 1.25;
      const extW = W + 2.6;
      const extD = D + 2.6;
      const deckFloor = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(extW, 0.35, extD)),
        skyFloor === 99
          ? this.trackMat(new THREE.MeshStandardMaterial({ map: this.makeHelipadTexture(maxAnisotropy), roughness: 0.72 }))
          : goldMat
      );
      deckFloor.position.set(this.x, sy - 0.14, this.z);
      this.group.add(deckFloor);

      // 4 perimeter safety railings (solid visuals so you see the sky edge clearly!)
      const rNS = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(extW, railH, 0.2)), railingMat);
      rNS.position.set(this.x, sy + railH / 2, this.z - extD / 2 + 0.1);
      const rS = rNS.clone();
      rS.position.set(this.x, sy + railH / 2, this.z + extD / 2 - 0.1);
      const rW = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.2, railH, extD)), railingMat);
      rW.position.set(this.x - extW / 2 + 0.1, sy + railH / 2, this.z);
      const rE = rW.clone();
      rE.position.set(this.x + extW / 2 - 0.1, sy + railH / 2, this.z);
      this.group.add(rNS, rS, rW, rE);
    }

    // 10. Towering 45m Rooftop Communication Spire & Red Aviation Beacon (Total 445m!)
    const topY = this.baseY + H;
    const crownBase = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(8, 3.5, 8)), darkSteelMat);
    crownBase.position.set(this.x, topY + 1.75, this.z - 2);
    const spirePole = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.18, 0.75, 45, 10)), goldMat);
    spirePole.position.set(this.x, topY + 3.5 + 22.5, this.z - 2);
    const beacon = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(1.1, 10, 10)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 }))
    );
    beacon.position.set(this.x, topY + 49, this.z - 2);
    this.group.add(crownBase, spirePole, beacon);

    // 11. Functional Panoramic Glass Elevator Cab (moves dynamically 0m..396m!)
    this.cabGroup.position.set(this.x + 8.5, this.baseY, this.z - 4.5);
    const cabFloor = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5.4, 0.28, 5.4)), darkSteelMat);
    cabFloor.position.y = 0.08;
    const cabRoof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5.4, 0.26, 5.4)), darkSteelMat);
    cabRoof.position.y = 3.25;
    const cabLight = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.2, 0.08, 3.2)), elevGlowMat);
    cabLight.position.y = 3.1;
    const cabWallW = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 3.0, 5.4)), glassDoorMat);
    cabWallW.position.set(-2.65, 1.65, 0);
    const cabWallE = cabWallW.clone();
    cabWallE.position.set(2.65, 1.65, 0);
    const cabWallN = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5.4, 3.0, 0.16)), glassDoorMat);
    cabWallN.position.set(0, 1.65, -2.65);

    this.cabDoorLeft = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.55, 2.95, 0.14)), doorMat);
    this.cabDoorLeft.position.set(-1.3, 1.62, 2.65);
    this.cabDoorRight = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.55, 2.95, 0.14)), doorMat);
    this.cabDoorRight.position.set(1.3, 1.62, 2.65);
    this.cabGroup.add(cabFloor, cabRoof, cabLight, cabWallW, cabWallE, cabWallN, this.cabDoorLeft, this.cabDoorRight);
    this.group.add(this.cabGroup);

    // Moving Landing Shaft Doors (follow player's current floor so you never walk into an empty 400m shaft!)
    this.shaftDoorGroup.position.set(this.x + 8.5, this.baseY, this.z - 1.55);
    this.shaftDoorLeft = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.7, 3.0, 0.18)), goldMat);
    this.shaftDoorLeft.position.set(-1.35, 1.5, 0);
    this.shaftDoorRight = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.7, 3.0, 0.18)), goldMat);
    this.shaftDoorRight.position.set(1.35, 1.5, 0);
    this.shaftDoorGroup.add(this.shaftDoorLeft, this.shaftDoorRight);
    this.group.add(this.shaftDoorGroup);
  }

  private buildDestructiblePillars() {
    const W = this.width;
    const D = this.depth;
    const FH = this.floorHeight;
    const colCoords: Array<[number, number]> = [
      [-W / 2 + 0.9, -D / 2 + 0.9],
      [W / 2 - 0.9, -D / 2 + 0.9],
      [-W / 2 + 0.9, D / 2 - 0.9],
      [W / 2 - 0.9, D / 2 - 0.9],
      [-5.5, -D / 2 + 0.9],
      [5.5, -D / 2 + 0.9],
      [-5.5, D / 2 - 0.9],
      [5.5, D / 2 - 0.9],
    ];

    const pW = 1.75;
    const pD = 1.75;
    const pH = FH - 0.08;
    const totalCount = this.floors * colCoords.length;

    const pillarGeo = this.trackGeo(new THREE.BoxGeometry(pW, pH, pD));
    const pillarMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, metalness: 0.28 })
    );
    const bandGeo = this.trackGeo(new THREE.BoxGeometry(pW + 0.16, 0.36, pD + 0.16));
    const bandMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.52 })
    );

    const instPillars = new THREE.InstancedMesh(pillarGeo, pillarMat, totalCount);
    const instBands = new THREE.InstancedMesh(bandGeo, bandMat, totalCount);
    instPillars.frustumCulled = false;
    instBands.frustumCulled = false;
    instPillars.receiveShadow = true;
    instPillars.castShadow = false;

    this.rebarGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 0.95, 6));
    this.rebarMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48, metalness: 0.85 })
    );

    const dummy = new THREE.Object3D();
    const concreteColor = new THREE.Color(0x475569);
    const lobbyConcreteColor = new THREE.Color(0x64748b);
    let idx = 0;

    for (let f = 0; f < this.floors; f++) {
      const cy = this.baseY + f * FH + FH * 0.5;
      const baseColor = f === 0 ? lobbyConcreteColor : concreteColor;
      for (let c = 0; c < colCoords.length; c++) {
        const [ox, oz] = colCoords[c];
        const px = this.x + ox;
        const pz = this.z + oz;

        dummy.position.set(px, cy, pz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        instPillars.setMatrixAt(idx, dummy.matrix);
        instPillars.setColorAt(idx, baseColor);

        // Distinct structural steel/amber collar band near base of each pillar so targets read immediately!
        dummy.position.set(px, this.baseY + f * FH + 0.55, pz);
        dummy.updateMatrix();
        instBands.setMatrixAt(idx, dummy.matrix);

        const col: ColliderBox = {
          minX: px - pW / 2,
          maxX: px + pW / 2,
          minZ: pz - pD / 2,
          maxZ: pz + pD / 2,
          minY: this.baseY + f * FH,
          maxY: this.baseY + (f + 1) * FH,
        };

        this.pillars.push({
          id: `mt_p_${f}_${c}`,
          floor: f,
          colIdx: c,
          instanceIdx: idx,
          x: px,
          y: cy,
          z: pz,
          w: pW,
          h: pH,
          d: pD,
          hp: 155,
          maxHp: 155,
          broken: false,
          collider: col,
          baseColor: baseColor.clone(),
        });
        idx++;
      }
    }

    instPillars.instanceMatrix.needsUpdate = true;
    if (instPillars.instanceColor) instPillars.instanceColor.needsUpdate = true;
    instBands.instanceMatrix.needsUpdate = true;

    this.pillarInstanced = instPillars;
    this.pillarBandInstanced = instBands;
    this.towerBodyGroup.add(instPillars, instBands);
  }

  private hidePillarVisual(p: StructuralPillar) {
    if (this.pillarInstanced) {
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      this.pillarInstanced.setMatrixAt(p.instanceIdx, zero);
      this.pillarInstanced.instanceMatrix.needsUpdate = true;
    }
    if (this.pillarBandInstanced) {
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      this.pillarBandInstanced.setMatrixAt(p.instanceIdx, zero);
      this.pillarBandInstanced.instanceMatrix.needsUpdate = true;
    }
    // Remove solid collider for this broken pillar!
    const ci = this.worldColliders.indexOf(p.collider);
    if (ci !== -1) this.worldColliders.splice(ci, 1);
    const oi = this.ownedColliders.indexOf(p.collider);
    if (oi !== -1) this.ownedColliders.splice(oi, 1);

    // Spawn bent exposed steel rebar stubs where the pillar snapped!
    if (this.rebarGeo && this.rebarMat) {
      const floorY = this.baseY + p.floor * this.floorHeight;
      for (const [rx, rz] of [
        [-0.45, -0.45],
        [0.45, -0.45],
        [-0.45, 0.45],
        [0.45, 0.45],
      ]) {
        const stub = new THREE.Mesh(this.rebarGeo, this.rebarMat);
        stub.position.set(p.x + rx, floorY + 0.38, p.z + rz);
        stub.rotation.set((Math.random() - 0.5) * 0.65, 0, (Math.random() - 0.5) * 0.65);
        this.rebarGroup.add(stub);
        const topStub = new THREE.Mesh(this.rebarGeo, this.rebarMat);
        topStub.position.set(p.x + rx, floorY + this.floorHeight - 0.38, p.z + rz);
        topStub.rotation.set((Math.random() - 0.5) * 0.65, 0, (Math.random() - 0.5) * 0.65);
        this.rebarGroup.add(topStub);
      }
    }
  }

  private createFunctionalDoor(
    id: string,
    label: string,
    cx: number,
    floorY: number,
    cz: number,
    floor: number,
    axis: 'x' | 'z',
    width: number,
    height: number,
    mat: THREE.Material
  ) {
    const leafGeo =
      axis === 'x'
        ? this.trackGeo(new THREE.BoxGeometry(width / 2 - 0.04, height, 0.22))
        : this.trackGeo(new THREE.BoxGeometry(0.22, height, width / 2 - 0.04));

    const leftLeaf = new THREE.Mesh(leafGeo, mat);
    const rightLeaf = new THREE.Mesh(leafGeo, mat);
    const offset = width / 4;
    if (axis === 'x') {
      leftLeaf.position.set(cx - offset, floorY + height / 2, cz);
      rightLeaf.position.set(cx + offset, floorY + height / 2, cz);
    } else {
      leftLeaf.position.set(cx, floorY + height / 2, cz - offset);
      rightLeaf.position.set(cx, floorY + height / 2, cz + offset);
    }
    this.group.add(leftLeaf, rightLeaf);

    const collider: ColliderBox = {
      minX: axis === 'x' ? cx - width / 2 : cx - 0.25,
      maxX: axis === 'x' ? cx + width / 2 : cx + 0.25,
      minZ: axis === 'z' ? cz - width / 2 : cz - 0.25,
      maxZ: axis === 'z' ? cz + width / 2 : cz + 0.25,
      minY: floorY,
      maxY: floorY + height,
    };

    this.doors.push({
      id,
      label,
      x: cx,
      y: floorY,
      z: cz,
      baseY: floorY,
      floor,
      axis,
      width,
      height,
      isOpen: false,
      openFrac: 0,
      leftLeaf,
      rightLeaf,
      leftBasePos: axis === 'x' ? cx - offset : cz - offset,
      rightBasePos: axis === 'x' ? cx + offset : cz + offset,
      collider,
    });
  }

  public bindWorldArrays(
    colliders: ColliderBox[],
    ramps: RampBox[],
    walkableDecks: WalkableDeck[]
  ) {
    this.worldColliders = colliders;
    this.worldDecks = walkableDecks;
    this.worldRamps = ramps;
    const cStart = colliders.length;
    const dStart = walkableDecks.length;
    const rStart = ramps.length;
    const W = this.width;
    const D = this.depth;
    const FH = this.floorHeight;
    const H = MEGA_TOWER_HEIGHT;

    // 1. Solid outer tower walls (Full 400m height, leaving Main Lobby Door gap on Ground Floor!)
    // West wall
    colliders.push({
      minX: this.x - W / 2 - 0.2,
      maxX: this.x - W / 2 + 0.35,
      minZ: this.z - D / 2,
      maxZ: this.z + D / 2,
      minY: this.baseY,
      maxY: this.baseY + H,
    });
    // East wall
    colliders.push({
      minX: this.x + W / 2 - 0.35,
      maxX: this.x + W / 2 + 0.2,
      minZ: this.z - D / 2,
      maxZ: this.z + D / 2,
      minY: this.baseY,
      maxY: this.baseY + H,
    });
    // North wall
    colliders.push({
      minX: this.x - W / 2,
      maxX: this.x + W / 2,
      minZ: this.z - D / 2 - 0.2,
      maxZ: this.z - D / 2 + 0.35,
      minY: this.baseY,
      maxY: this.baseY + H,
    });
    // South wall (split on ground floor for the functional double entrance door!)
    colliders.push({
      minX: this.x - W / 2,
      maxX: this.x - 2.8,
      minZ: this.z + D / 2 - 0.45,
      maxZ: this.z + D / 2 + 0.2,
      minY: this.baseY,
      maxY: this.baseY + H,
    });
    colliders.push({
      minX: this.x + 2.8,
      maxX: this.x + W / 2,
      minZ: this.z + D / 2 - 0.45,
      maxZ: this.z + D / 2 + 0.2,
      minY: this.baseY,
      maxY: this.baseY + H,
    });
    // Upper South wall above entrance door (y >= baseY + 3.4)
    colliders.push({
      minX: this.x - 2.8,
      maxX: this.x + 2.8,
      minZ: this.z + D / 2 - 0.45,
      maxZ: this.z + D / 2 + 0.2,
      minY: this.baseY + 3.4,
      maxY: this.baseY + H,
    });

    // Elevator shaft solid back/side walls so you can never clip out the back/sides!
    colliders.push(
      { minX: this.x + 5.2, maxX: this.x + 5.55, minZ: this.z - 7.6, maxZ: this.z - 1.5, minY: this.baseY, maxY: this.baseY + H },
      { minX: this.x + 11.45, maxX: this.x + 11.8, minZ: this.z - 7.6, maxZ: this.z - 1.5, minY: this.baseY, maxY: this.baseY + H },
      { minX: this.x + 5.2, maxX: this.x + 11.8, minZ: this.z - 7.8, maxZ: this.z - 7.4, minY: this.baseY, maxY: this.baseY + H }
    );

    // Live Shaft Safety Barrier Door Collider (opens when elevator cab arrives at player's floor!)
    this.shaftBarrierCol = {
      minX: this.x + 5.5,
      maxX: this.x + 11.5,
      minZ: this.z - 1.75,
      maxZ: this.z - 1.35,
      minY: this.baseY,
      maxY: this.baseY + 3.2,
    };
    colliders.push(this.shaftBarrierCol);

    // Register all functional doors' colliders
    for (const d of this.doors) {
      colliders.push(d.collider);
    }

    // Register solid colliders for ALL 800 destructible structural pillars (so player cannot walk through intact pillars!)
    for (const p of this.pillars) {
      colliders.push(p.collider);
    }

    // Elevator cab live moving walkable deck
    this.cabFloorDeck = {
      minX: this.x + 5.55,
      maxX: this.x + 11.45,
      minZ: this.z - 7.45,
      maxZ: this.z - 1.5,
      topY: this.baseY + 0.22,
    };
    walkableDecks.push(this.cabFloorDeck);

    // 2. Register WalkableDecks & Double-Flight Staircase RampBoxes for ALL 100 FLOORS!
    for (let f = 0; f < this.floors; f++) {
      const topY = this.baseY + f * FH;
      if (f === 49 || f === 99) {
        // Sky Observation Deck & Helipad covers extended balcony too!
        walkableDecks.push(
          { minX: this.x - W / 2 - 1.2, maxX: this.x + W / 2 + 1.2, minZ: this.z - 1.5, maxZ: this.z + D / 2 + 1.2, topY },
          { minX: this.x - 5.5, maxX: this.x + 5.5, minZ: this.z - D / 2 - 1.2, maxZ: this.z - 1.5, topY },
          { minX: this.x + 11.5, maxX: this.x + W / 2 + 1.2, minZ: this.z - D / 2 - 1.2, maxZ: this.z - 1.5, topY },
          { minX: this.x + 5.5, maxX: this.x + 11.5, minZ: this.z - D / 2 - 1.2, maxZ: this.z - 7.5, topY }
        );
      } else {
        walkableDecks.push(
          // Main hall & elevator lobby
          { minX: this.x - 5.5, maxX: this.x + 13.5, minZ: this.z - 1.5, maxZ: this.z + 11.5, topY },
          // North hall
          { minX: this.x - 5.5, maxX: this.x + 5.5, minZ: this.z - 11.5, maxZ: this.z - 1.5, topY },
          // East & NE walkways
          { minX: this.x + 11.5, maxX: this.x + 13.5, minZ: this.z - 11.5, maxZ: this.z - 1.5, topY },
          { minX: this.x + 5.5, maxX: this.x + 13.5, minZ: this.z - 11.5, maxZ: this.z - 7.5, topY },
          // West stairwell strip & landings
          { minX: this.x - 13.5, maxX: this.x - 12.5, minZ: this.z - 11.5, maxZ: this.z + 11.5, topY },
          { minX: this.x - 12.5, maxX: this.x - 5.5, minZ: this.z + 6.5, maxZ: this.z + 11.5, topY },
          { minX: this.x - 12.5, maxX: this.x - 5.5, minZ: this.z - 11.5, maxZ: this.z - 6.5, topY }
        );
      }

      if (f < this.floors - 1) {
        // Mid landing deck between Flight A and Flight B
        walkableDecks.push({
          minX: this.x - 12.5,
          maxX: this.x - 5.5,
          minZ: this.z - 6.6,
          maxZ: this.z - 2.0,
          topY: topY + 2.0,
        });
        // Flight A ramp: climbs North (-Z) from z = +5.8 to z = -2.2 (yaw = Math.PI)
        ramps.push({
          x: this.x - 10.5,
          z: this.z + 1.8,
          baseY: topY,
          yaw: Math.PI,
          width: 2.8,
          length: 8.2,
          height: 2.0,
        });
        // Flight B ramp: climbs South (+Z) from z = -2.2 to z = +5.8 (yaw = 0)
        ramps.push({
          x: this.x - 7.5,
          z: this.z + 1.8,
          baseY: topY + 2.0,
          yaw: 0,
          width: 2.8,
          length: 8.2,
          height: 2.0,
        });
      }
    }
    this.ownedColliders = colliders.slice(cStart);
    this.ownedDecks = walkableDecks.slice(dStart);
    this.ownedRamps = ramps.slice(rStart);
  }

  private clearStandingPhysics() {
    for (const c of this.ownedColliders) {
      const idx = this.worldColliders.indexOf(c);
      if (idx !== -1) this.worldColliders.splice(idx, 1);
    }
    for (const d of this.ownedDecks) {
      const idx = this.worldDecks.indexOf(d);
      if (idx !== -1) this.worldDecks.splice(idx, 1);
    }
    for (const r of this.ownedRamps) {
      const idx = this.worldRamps.indexOf(r);
      if (idx !== -1) this.worldRamps.splice(idx, 1);
    }
    this.ownedColliders = [];
    this.ownedDecks = [];
    this.ownedRamps = [];
  }

  public isPlayerInsideCab(px: number, py: number, pz: number): boolean {
    const insideXZ =
      px >= this.x + 5.4 &&
      px <= this.x + 11.6 &&
      pz >= this.z - 7.6 &&
      pz <= this.z - 1.3;
    const cabWorldY = this.baseY + this.cabY;
    return insideXZ && Math.abs(py - (cabWorldY + 0.22)) < 2.2;
  }

  public isPlayerNearElevatorCall(px: number, py: number, pz: number): boolean {
    const nearXZ =
      px >= this.x + 3.8 &&
      px <= this.x + 13.0 &&
      pz >= this.z - 2.0 &&
      pz <= this.z + 3.0;
    const insideTowerY = py >= this.baseY - 1.0 && py <= this.baseY + MEGA_TOWER_HEIGHT + 4;
    return nearXZ && insideTowerY;
  }

  public findNearbyDoor(px: number, py: number, pz: number): TowerDoor | null {
    let best: TowerDoor | null = null;
    let bestDist = 3.8;
    for (const d of this.doors) {
      if (Math.abs(py - d.baseY) > 3.2) continue;
      const dist = Math.hypot(px - d.x, pz - d.z);
      if (dist < bestDist) {
        bestDist = dist;
        best = d;
      }
    }
    return best;
  }

  public toggleDoor(door: TowerDoor): boolean {
    door.isOpen = !door.isOpen;
    return door.isOpen;
  }

  public goToFloor(floorNumber: number) {
    const clamped = Math.max(1, Math.min(this.floors, Math.round(floorNumber)));
    this.targetFloorIdx = clamped - 1;
    this.elevatorMoving = Math.abs(this.cabY - this.targetFloorIdx * this.floorHeight) > 0.08;
  }

  public getElevatorState(): ElevatorStateSnapshot {
    return {
      currentFloor: this.currentFloorDisplay,
      targetFloor: this.targetFloorIdx + 1,
      moving: this.elevatorMoving,
      altitude: Math.round(this.cabY),
      floors: this.floors,
      cabY: this.baseY + this.cabY + 0.22,
    };
  }

  /**
   * Swept C4 attachment test against ALL 800 structural pillars, outer/lobby/shaft walls,
   * closed doors, glass curtain walls, elevator cab floor, and ALL 100 floor slabs!
   */
  public findC4SurfaceHit(
    prevX: number,
    prevY: number,
    prevZ: number,
    x: number,
    y: number,
    z: number,
    margin = 0.24
  ): TowerC4Hit | null {
    if (this.collapseState !== 'standing') return null;

    // Fast XZ/Y bounding reject before swept stepping
    const minX = Math.min(prevX, x) - 2;
    const maxX = Math.max(prevX, x) + 2;
    const minZ = Math.min(prevZ, z) - 2;
    const maxZ = Math.max(prevZ, z) + 2;
    const minY = Math.min(prevY, y) - 2;
    const maxY = Math.max(prevY, y) + 2;
    if (
      maxX < this.x - this.width / 2 - 2.5 ||
      minX > this.x + this.width / 2 + 2.5 ||
      maxZ < this.z - this.depth / 2 - 2.5 ||
      minZ > this.z + this.depth / 2 + 2.5 ||
      maxY < this.baseY - 1 ||
      minY > this.baseY + MEGA_TOWER_HEIGHT + 2
    ) {
      return null;
    }

    const dx = x - prevX;
    const dy = y - prevY;
    const dz = z - prevZ;
    const dist = Math.hypot(dx, dy, dz);
    const steps = Math.max(1, Math.min(12, Math.ceil(dist / 0.14)));

    const testBox = (
      sx: number,
      sy: number,
      sz: number,
      bx0: number,
      bx1: number,
      by0: number,
      by1: number,
      bz0: number,
      bz1: number,
      pillarId?: string
    ): TowerC4Hit | null => {
      if (
        sx < bx0 - margin || sx > bx1 + margin ||
        sy < by0 - margin || sy > by1 + margin ||
        sz < bz0 - margin || sz > bz1 + margin
      ) {
        return null;
      }
      // Compute nearest face outward normal from previous point / penetration depth
      const dlX = Math.abs(sx - bx0);
      const drX = Math.abs(bx1 - sx);
      const dbY = Math.abs(sy - by0);
      const dtY = Math.abs(by1 - sy);
      const dnZ = Math.abs(sz - bz0);
      const dsZ = Math.abs(bz1 - sz);
      const minD = Math.min(dlX, drX, dbY, dtY, dnZ, dsZ);
      let nx = 0;
      let ny = 0;
      let nz = 0;
      let hx = sx;
      let hy = sy;
      let hz = sz;
      if (minD === dlX) { nx = -1; hx = bx0 - 0.06; }
      else if (minD === drX) { nx = 1; hx = bx1 + 0.06; }
      else if (minD === dbY) { ny = -1; hy = by0 - 0.06; }
      else if (minD === dtY) { ny = 1; hy = by1 + 0.06; }
      else if (minD === dnZ) { nz = -1; hz = bz0 - 0.06; }
      else { nz = 1; hz = bz1 + 0.06; }
      return { x: hx, y: hy, z: hz, nx, ny, nz, pillarId };
    };

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const sx = prevX + dx * t;
      const sy = prevY + dy * t;
      const sz = prevZ + dz * t;

      // 1. Check ALL intact structural pillars near current floor
      const approxFloor = Math.floor((sy - this.baseY) / this.floorHeight);
      for (let i = 0; i < this.pillars.length; i++) {
        const p = this.pillars[i];
        if (p.broken) continue;
        if (Math.abs(p.floor - approxFloor) > 1) continue;
        const hit = testBox(
          sx, sy, sz,
          p.x - p.w / 2, p.x + p.w / 2,
          p.y - p.h / 2, p.y + p.h / 2,
          p.z - p.d / 2, p.z + p.d / 2,
          p.id
        );
        if (hit) return hit;
      }

      // 2. Check solid walls, lobby framing, shaft walls, and closed doors
      for (let i = 0; i < this.ownedColliders.length; i++) {
        const c = this.ownedColliders[i];
        if (c.maxY <= -900) continue; // open door or open shaft barrier
        const cMinY = c.minY ?? -999;
        if (sy < cMinY - margin || sy > c.maxY + margin) continue;
        const hit = testBox(
          sx, sy, sz,
          c.minX, c.maxX, cMinY, c.maxY, c.minZ, c.maxZ
        );
        if (hit) return hit;
      }

      // 3. Check ALL 100 floor slabs, landings, helipad, and elevator cab deck (thickness ~0.34m!)
      for (let i = 0; i < this.ownedDecks.length; i++) {
        const d = this.ownedDecks[i];
        if (Math.abs(sy - (d.topY - 0.16)) > 0.42 + margin) continue;
        if (
          sx < d.minX - margin || sx > d.maxX + margin ||
          sz < d.minZ - margin || sz > d.maxZ + margin
        ) {
          continue;
        }
        const hitTop = prevY >= d.topY - 0.22;
        return {
          x: sx,
          y: hitTop ? d.topY + 0.08 : d.topY - 0.38,
          z: sz,
          nx: 0,
          ny: hitTop ? 1 : -1,
          nz: 0,
        };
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
    cb: TowerCollapseCallbacks
  ): { hit: number; broken: number } {
    if (this.collapseState !== 'standing') return { hit: 0, broken: 0 };
    let hit = 0;
    let broken = 0;
    const effRadius = isC4 ? radius * 1.15 : radius;
    const touchedFloors = new Set<number>();
    const dmgColor = new THREE.Color();
    let colorDirty = false;

    // ONLY structural PILLARS take demolition damage — NEVER floors or slabs!
    for (const p of this.pillars) {
      if (p.broken) continue;
      const nx = THREE.MathUtils.clamp(x, p.x - p.w / 2, p.x + p.w / 2);
      const ny = THREE.MathUtils.clamp(y, p.y - p.h / 2, p.y + p.h / 2);
      const nz = THREE.MathUtils.clamp(z, p.z - p.d / 2, p.z + p.d / 2);
      const dist = Math.hypot(nx - x, ny - y, nz - z);
      if (dist > effRadius) continue;

      const dmg = maxDmg * (1 - dist / effRadius) * (isC4 ? 1.55 : 0.95);
      p.hp -= dmg;
      hit++;
      if (this.pillarInstanced) {
        dmgColor.copy(p.baseColor).multiplyScalar(0.32 + 0.68 * Math.max(0, p.hp / p.maxHp));
        this.pillarInstanced.setColorAt(p.instanceIdx, dmgColor);
        colorDirty = true;
      }
      if (p.hp <= 0) {
        p.broken = true;
        this.hidePillarVisual(p);
        broken++;
        touchedFloors.add(p.floor);
        cb.onSpawnMinicubes?.(p.x, p.y, p.z, 10, p.baseColor.getHex(), 10.5);
        cb.onSpawnDust?.(p.x, p.y, p.z, 3, 1.15, true);
        cb.onPartBreakAudio?.(p.x, p.y, p.z);
      }
    }
    if (colorDirty && this.pillarInstanced?.instanceColor) {
      this.pillarInstanced.instanceColor.needsUpdate = true;
    }
    if (broken > 0) {
      for (const f of touchedFloors) {
        this.checkTowerCollapse(f, x, z, cb);
        if (this.collapseState !== 'standing') break;
      }
    }
    if (this.collapseState === 'standing' && (broken > 0 || isC4 || maxDmg >= 70)) {
      const hitFloor = Math.max(0, Math.min(this.floors - 1, Math.floor((y - this.baseY) / this.floorHeight)));
      this.ignite(hitFloor, cb);
    }
    return { hit, broken };
  }

  public ignite(floorIdx: number, cb?: TowerCollapseCallbacks, delaySeconds?: number): boolean {
    if (this.collapseState !== 'standing') return false;
    const clampedFloor = Math.max(0, Math.min(this.floors - 1, floorIdx));
    const fy = this.baseY + clampedFloor * this.floorHeight + this.floorHeight * 0.5;
    if (!this.fireActive) {
      this.fireActive = true;
      this.fireFloor = clampedFloor;
      // 100-story skyscraper stays standing and burning dramatically instead of collapsing on first hit!
      this.fireTimer = delaySeconds ?? 22.0 + Math.random() * 12.0;
      this.fireEmitTimer = 0.02;
      this.fireSfxTimer = 0.25;
      cb?.onSpawnFire?.(this.x, fy, this.z, this.width, this.depth);
      cb?.onSpawnDust?.(this.x, fy, this.z, 26, 2.9, true);
      cb?.onTremor?.(0.55, 1.1);
      cb?.onBanner?.(`ARRANHA-CÉU EM CHAMAS NO ${clampedFloor + 1}º ANDAR! (RESISTINDO AO FOGO)`);
    } else {
      // Extra hits intensify the inferno and accelerate eventual collapse
      this.fireTimer = Math.max(1.5, this.fireTimer - 4.2);
      cb?.onSpawnFire?.(this.x, fy, this.z, this.width * 1.15, this.depth * 1.15);
      cb?.onSpawnDust?.(this.x, fy, this.z, 18, 2.5, true);
      if (clampedFloor < this.fireFloor) this.fireFloor = clampedFloor;
    }
    return true;
  }

  public applyHammerStrike(
    x: number,
    y: number,
    z: number,
    radius: number,
    dmg: number,
    cb: TowerCollapseCallbacks
  ): { hit: number; broken: number } {
    if (this.collapseState !== 'standing') return { hit: 0, broken: 0 };
    let hit = 0;
    let broken = 0;
    const touchedFloors = new Set<number>();
    const dmgColor = new THREE.Color();
    let colorDirty = false;

    for (const p of this.pillars) {
      if (p.broken) continue;
      const nx = THREE.MathUtils.clamp(x, p.x - p.w / 2, p.x + p.w / 2);
      const ny = THREE.MathUtils.clamp(y, p.y - p.h / 2, p.y + p.h / 2);
      const nz = THREE.MathUtils.clamp(z, p.z - p.d / 2, p.z + p.d / 2);
      const dist = Math.hypot(nx - x, ny - y, nz - z);
      if (dist > radius) continue;

      p.hp -= dmg;
      hit++;
      if (this.pillarInstanced) {
        dmgColor.copy(p.baseColor).multiplyScalar(0.32 + 0.68 * Math.max(0, p.hp / p.maxHp));
        this.pillarInstanced.setColorAt(p.instanceIdx, dmgColor);
        colorDirty = true;
      }
      cb.onSpawnMinicubes?.(nx, ny, nz, 5, p.baseColor.getHex(), 7.8);
      cb.onSpawnDust?.(nx, ny, nz, 1, 0.78, false);
      cb.onPartBreakAudio?.(nx, ny, nz);
      if (p.hp <= 0) {
        p.broken = true;
        this.hidePillarVisual(p);
        broken++;
        touchedFloors.add(p.floor);
        cb.onSpawnMinicubes?.(p.x, p.y, p.z, 12, p.baseColor.getHex(), 10.6);
      }
    }
    if (colorDirty && this.pillarInstanced?.instanceColor) {
      this.pillarInstanced.instanceColor.needsUpdate = true;
    }
    if (broken > 0) {
      for (const f of touchedFloors) {
        this.checkTowerCollapse(f, x, z, cb);
        if (this.collapseState !== 'standing') break;
      }
    }
    return { hit, broken };
  }

  private checkTowerCollapse(floorIdx: number, blastX: number, blastZ: number, cb: TowerCollapseCallbacks) {
    if (this.collapseState !== 'standing') return;
    let total = 0;
    let broken = 0;
    let bxSum = 0;
    let bzSum = 0;
    for (const p of this.pillars) {
      if (p.floor !== floorIdx) continue;
      total++;
      if (p.broken) {
        broken++;
        bxSum += p.x - this.x;
        bzSum += p.z - this.z;
      }
    }
    // Need at least 3 broken load-bearing pillars on the same floor to breach structure
    if (total === 0 || broken < 3) return;

    // Skyscraper doesn't drop immediately on the first structural breach: let it burn fiercely first!
    if (!this.fireActive && broken < total - 1) {
      this.ignite(floorIdx, cb);
      return;
    }
    this.fireActive = false;

    const avgX = bxSum / broken;
    const avgZ = bzSum / broken;
    const mag = Math.hypot(avgX, avgZ);

    // ONLY fall straight down in place when almost ALL pillars on that floor are blown (>= 7 of 8)!
    const dropInPlace = broken >= total - 1;

    // Determine lean direction cleanly toward the broken-pillars side!
    const dirX = mag >= 0.8 ? avgX : blastX - this.x;
    const dirZ = mag >= 0.8 ? avgZ : blastZ - this.z;
    if (Math.abs(dirX) >= Math.abs(dirZ)) {
      this.toppleDirX = dirX >= 0 ? 1 : -1;
      this.toppleDirZ = 0;
    } else {
      this.toppleDirX = 0;
      this.toppleDirZ = dirZ >= 0 ? 1 : -1;
    }

    this.clearStandingPhysics();
    this.towerBodyGroup.visible = false;
    this.spawnShatterChunks(dropInPlace);

    // If the player is inside or on top of the 100-story tower when it collapses, attach them physically inside the corresponding falling chunk!
    const px = this.lastPlayerX;
    const py = this.lastPlayerY;
    const pz = this.lastPlayerZ;
    if (
      Math.abs(px - this.x) <= this.width / 2 + 2.5 &&
      Math.abs(pz - this.z) <= this.depth / 2 + 2.5 &&
      py >= this.baseY - 1 &&
      py <= this.baseY + MEGA_TOWER_HEIGHT + 12
    ) {
      const segCount = this.shatterChunks.length;
      const idx = Math.max(0, Math.min(segCount - 1, Math.floor(((py - this.baseY) / MEGA_TOWER_HEIGHT) * segCount)));
      const ch = this.shatterChunks[idx];
      this.riderChunkIdx = idx;
      // Preserve player's horizontal spot inside the chunk & clamp to floor slab level so they stay inside/on top cleanly!
      this.riderLocalOffset.set(
        THREE.MathUtils.clamp(px - ch.mesh.position.x, -this.width * 0.42, this.width * 0.42),
        Math.max(-ch.halfH + 0.55, Math.min(ch.halfH + 0.55, py - ch.mesh.position.y)),
        THREE.MathUtils.clamp(pz - ch.mesh.position.z, -this.depth * 0.42, this.depth * 0.42)
      );
      // Ensure the player's chunk starts falling immediately (zero awkward delay gap!)
      ch.delay = 0;
    } else {
      this.riderChunkIdx = -1;
    }

    const floorY = this.baseY + floorIdx * this.floorHeight;
    if (dropInPlace) {
      this.collapseState = 'imploding';
      cb.onCollapseAudio?.(this.x, floorY + 2, this.z, 2.6);
      cb.onTremor?.(2.3, 5.5);
      cb.onSpawnDust?.(this.x, floorY + 2.5, this.z, 44, 3.6, true);
      cb.onSpawnGroundSurge?.(this.x, this.baseY, this.z, 72, 76);
      cb.onSpawnMinicubes?.(this.x, floorY + 4, this.z, 36, 0x94a3b8, 17);
      cb.onBanner?.(`PILARES DO ${floorIdx + 1}º ANDAR DESTRUÍDOS! 100 ANDARES DESABANDO!`);
      return;
    }

    this.collapseState = 'toppling';
    cb.onCollapseAudio?.(this.x, floorY + 4, this.z, 2.5);
    cb.onTremor?.(1.9, 5.2);
    cb.onSpawnDust?.(this.x + this.toppleDirX * 14, floorY + 3, this.z + this.toppleDirZ * 14, 38, 3.2, true);
    cb.onSpawnGroundSurge?.(this.x, this.baseY, this.z, 68, 70);
    cb.onSpawnMinicubes?.(this.x + this.toppleDirX * 14, floorY + 3, this.z + this.toppleDirZ * 14, 30, 0x94a3b8, 15);
    cb.onBanner?.(`PILARES ROMPIDOS NO ${floorIdx + 1}º ANDAR! TORRE TOMBANDO E SE DESPEDAÇANDO!`);
  }

  private spawnShatterChunks(dropInPlace: boolean) {
    const segCount = 14;
    const segH = MEGA_TOWER_HEIGHT / segCount;
    const concMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.78, metalness: 0.16 }));
    const steelMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.8 }));
    const glassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.16,
        metalness: 0.65,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );

    const slabGeo = this.trackGeo(new THREE.BoxGeometry(this.width * 0.98, 1.1, this.depth * 0.98));
    const bandGeo = this.trackGeo(new THREE.BoxGeometry(this.width * 1.03, 1.35, this.depth * 1.03));
    const colGeo = this.trackGeo(new THREE.BoxGeometry(1.6, segH * 0.9, 1.6));
    const glassGeo = this.trackGeo(new THREE.BoxGeometry(this.width * 0.96, segH * 0.82, this.depth * 0.96));

    for (let i = 0; i < segCount; i++) {
      const segGroup = new THREE.Group();
      const bodyH = segH * 0.88;
      // Open-interior multi-story concrete floor/ceiling frame + corner steel columns + transparent glass shell
      // so a player riding INSIDE can see the entire city rushing past!
      const floorSlab = new THREE.Mesh(slabGeo, concMat);
      floorSlab.position.y = -bodyH * 0.45;
      const ceilSlab = new THREE.Mesh(slabGeo, concMat);
      ceilSlab.position.y = bodyH * 0.45;
      const band = new THREE.Mesh(bandGeo, steelMat);
      const glass = new THREE.Mesh(glassGeo, glassMat);
      segGroup.add(floorSlab, ceilSlab, band, glass);

      for (const [cx, cz] of [
        [-this.width * 0.44, -this.depth * 0.44],
        [this.width * 0.44, -this.depth * 0.44],
        [-this.width * 0.44, this.depth * 0.44],
        [this.width * 0.44, this.depth * 0.44],
      ]) {
        const col = new THREE.Mesh(colGeo, steelMat);
        col.position.set(cx, 0, cz);
        segGroup.add(col);
      }

      const startY = this.baseY + (i + 0.5) * segH;
      segGroup.position.set(this.x, startY, this.z);
      this.group.add(segGroup);

      const frac = i / Math.max(1, segCount - 1);
      if (dropInPlace) {
        // Real straight-down implosion: chunks pancake tightly into footprint — NO exploding outward!
        const spreadAng = Math.random() * Math.PI * 2;
        const spreadSpd = 0.25 + Math.random() * 0.55;
        this.shatterChunks.push({
          mesh: segGroup,
          vx: Math.cos(spreadAng) * spreadSpd,
          vy: -2.4 - i * 0.14,
          vz: Math.sin(spreadAng) * spreadSpd,
          vrx: (Math.random() - 0.5) * 0.14,
          vry: 0,
          vrz: (Math.random() - 0.5) * 0.14,
          delay: i * 0.085,
          impacted: false,
          halfH: bodyH * 0.48,
        });
      } else {
        // Weighted topple + progressive mid-air breakup: higher stories whip faster outward & shatter apart!
        const outSpd = 8 + frac * 34 + (Math.random() - 0.5) * 8;
        const sideSpd = (Math.random() - 0.5) * 10;
        this.shatterChunks.push({
          mesh: segGroup,
          vx: this.toppleDirX * outSpd + this.toppleDirZ * sideSpd,
          vy: 1.5 - frac * 2.5,
          vz: this.toppleDirZ * outSpd + this.toppleDirX * sideSpd,
          vrx: this.toppleDirZ * (0.42 + frac * 0.65) + (Math.random() - 0.5) * 0.28,
          vry: (Math.random() - 0.5) * 0.32,
          vrz: -this.toppleDirX * (0.42 + frac * 0.65) + (Math.random() - 0.5) * 0.28,
          delay: i * 0.055,
          impacted: false,
          halfH: bodyH * 0.48,
        });
      }
    }
  }

  public update(
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    cb?: TowerCollapseCallbacks
  ): {
    playerRideDeltaX: number;
    playerRideDeltaY: number;
    playerRideDeltaZ: number;
    arrivedFloor: number | null;
    ridingCollapse: boolean;
    landedFromCollapse: boolean;
  } {
    this.lastPlayerX = playerX;
    this.lastPlayerY = playerY;
    this.lastPlayerZ = playerZ;
    let arrivedFloor: number | null = null;
    let playerRideDeltaX = 0;
    let playerRideDeltaY = 0;
    let playerRideDeltaZ = 0;
    let ridingCollapse = false;
    let landedFromCollapse = false;

    // 0. Physically animate ALL 14 giant shattered multi-story tower chunks falling, twisting & smashing!
    if (this.collapseState === 'toppling' || this.collapseState === 'imploding') {
      let activeCount = 0;
      const prevRiderPos = new THREE.Vector3();
      const nextRiderPos = new THREE.Vector3();

      for (let idx = 0; idx < this.shatterChunks.length; idx++) {
        const ch = this.shatterChunks[idx];
        const isRiderChunk = idx === this.riderChunkIdx;
        if (ch.delay > 0) {
          ch.delay -= dt;
          activeCount++;
          if (isRiderChunk) ridingCollapse = true;
          continue;
        }
        if (!ch.impacted) {
          activeCount++;
          if (isRiderChunk) {
            ch.mesh.updateMatrixWorld(true);
            prevRiderPos.copy(this.riderLocalOffset).applyMatrix4(ch.mesh.matrixWorld);
          }

          ch.vy -= 21 * dt;
          ch.mesh.position.x += ch.vx * dt;
          ch.mesh.position.y += ch.vy * dt;
          ch.mesh.position.z += ch.vz * dt;
          // Keep the rider's chunk tilting dramatically WITHOUT flipping totally upside down so they stay standing inside it!
          const maxTilt = isRiderChunk ? 0.58 : 99;
          ch.mesh.rotation.x = isRiderChunk
            ? THREE.MathUtils.clamp(ch.mesh.rotation.x + ch.vrx * dt, -maxTilt, maxTilt)
            : ch.mesh.rotation.x + ch.vrx * dt;
          ch.mesh.rotation.y += ch.vry * dt;
          ch.mesh.rotation.z = isRiderChunk
            ? THREE.MathUtils.clamp(ch.mesh.rotation.z + ch.vrz * dt, -maxTilt, maxTilt)
            : ch.mesh.rotation.z + ch.vrz * dt;

          // Shed dramatic shattered concrete/steel/glass shards while tumbling through the air!
          if (Math.random() < dt * 3.8) {
            cb?.onSpawnMinicubes?.(ch.mesh.position.x, ch.mesh.position.y, ch.mesh.position.z, 3, 0x94a3b8, 12);
            cb?.onSpawnDust?.(ch.mesh.position.x, ch.mesh.position.y, ch.mesh.position.z, 1, 1.8, true);
          }

          const groundStopY = this.baseY + Math.min(ch.halfH * 0.45, 5.5);
          if (ch.mesh.position.y <= groundStopY) {
            const impactSpeed = Math.abs(ch.vy);
            ch.mesh.position.y = groundStopY;
            ch.impacted = true;
            ch.settled = false;

            // Convert vertical slam into real smooth outward ground-slide velocity!
            const rdx = ch.mesh.position.x - this.x;
            const rdz = ch.mesh.position.z - this.z;
            const rAng =
              Math.hypot(rdx, rdz) > 0.4
                ? Math.atan2(rdz, rdx)
                : (idx / Math.max(1, this.shatterChunks.length)) * Math.PI * 2;
            const slideSpd = 9.5 + Math.min(22, impactSpeed * 0.42) + Math.random() * 5.0;
            ch.vx = Math.cos(rAng) * slideSpd;
            ch.vz = Math.sin(rAng) * slideSpd;
            ch.vy = 0;
            ch.vrx *= 0.25;
            ch.vry = (Math.random() - 0.5) * 0.4;
            ch.vrz *= 0.25;

            const ix = ch.mesh.position.x;
            const iz = ch.mesh.position.z;
            cb?.onSpawnMinicubes?.(ix, this.baseY + 3.5, iz, 20, 0x94a3b8, Math.min(24, 12.5 + impactSpeed * 0.25));
            cb?.onSpawnDust?.(ix, this.baseY + 2.5, iz, 24, 3.6, true);
            if (idx % 2 === 0) {
              cb?.onSpawnGroundSurge?.(ix, this.baseY, iz, 64, 58);
            }
            cb?.onTremor?.(2.4, 1.9);
            cb?.onCollapseAudio?.(ix, this.baseY + 2.0, iz, 2.5);
            cb?.onCrushArea?.(ix, this.baseY + 2.0, iz, 32, 165);
          } else if (isRiderChunk) {
            ch.mesh.updateMatrixWorld(true);
            nextRiderPos.copy(this.riderLocalOffset).applyMatrix4(ch.mesh.matrixWorld);
            playerRideDeltaX = nextRiderPos.x - prevRiderPos.x;
            playerRideDeltaY = nextRiderPos.y - prevRiderPos.y;
            playerRideDeltaZ = nextRiderPos.z - prevRiderPos.z;
            // Subtle physical slide inside the tilting floor slab as it falls!
            const slideX = -Math.sin(ch.mesh.rotation.z) * 4.2 * dt;
            const slideZ = Math.sin(ch.mesh.rotation.x) * 4.2 * dt;
            this.riderLocalOffset.x = THREE.MathUtils.clamp(this.riderLocalOffset.x + slideX, -this.width * 0.42, this.width * 0.42);
            this.riderLocalOffset.z = THREE.MathUtils.clamp(this.riderLocalOffset.z + slideZ, -this.depth * 0.42, this.depth * 0.42);
            ridingCollapse = true;
          }
        } else if (!ch.settled) {
          // Physically slide along the ground with friction and trailing dust until coming to rest!
          activeCount++;
          const prevX = ch.mesh.position.x;
          const prevZ = ch.mesh.position.z;
          ch.mesh.position.x += ch.vx * dt;
          ch.mesh.position.z += ch.vz * dt;
          ch.mesh.rotation.y += ch.vry * dt;
          const damp = Math.max(0.2, 1 - dt * 2.25);
          ch.vx *= damp;
          ch.vz *= damp;
          ch.vry *= damp;

          if (Math.random() < dt * 8.0) {
            cb?.onSpawnDust?.(ch.mesh.position.x, this.baseY + 1.2, ch.mesh.position.z, 2, 2.2, false);
          }
          if (isRiderChunk) {
            playerRideDeltaX = ch.mesh.position.x - prevX;
            playerRideDeltaZ = ch.mesh.position.z - prevZ;
            ridingCollapse = true;
          }

          if (Math.hypot(ch.vx, ch.vz) < 0.9) {
            ch.settled = true;
            ch.vx = 0;
            ch.vz = 0;
            const ix = ch.mesh.position.x;
            const iz = ch.mesh.position.z;
            const rTop = this.baseY + 4.2 + Math.random() * 4.5;
            const rHalf = 11.5;
            this.worldColliders.push({ minX: ix - rHalf, maxX: ix + rHalf, minZ: iz - rHalf, maxZ: iz + rHalf, minY: this.baseY, maxY: rTop });
            this.worldDecks.push({ minX: ix - rHalf - 0.5, maxX: ix + rHalf + 0.5, minZ: iz - rHalf - 0.5, maxZ: iz + rHalf + 0.5, topY: rTop });
            if (isRiderChunk) {
              playerRideDeltaX = ix + this.riderLocalOffset.x * 0.5 - playerX;
              playerRideDeltaY = rTop + 0.12 - playerY;
              playerRideDeltaZ = iz + this.riderLocalOffset.z * 0.5 - playerZ;
              this.riderChunkIdx = -1;
              landedFromCollapse = true;
            }
          }
        }
      }

      if (activeCount === 0) {
        this.collapseState = 'fallen';
        this.riderChunkIdx = -1;
        cb?.onBanner?.('A TORRE DE 100 ANDARES SE DESPEDAÇOU COMPLETAMENTE!');
      }
      return {
        playerRideDeltaX,
        playerRideDeltaY,
        playerRideDeltaZ,
        arrivedFloor: null,
        ridingCollapse,
        landedFromCollapse,
      };
    }

    if (this.collapseState === 'fallen') {
      return {
        playerRideDeltaX: 0,
        playerRideDeltaY: 0,
        playerRideDeltaZ: 0,
        arrivedFloor: null,
        ridingCollapse: false,
        landedFromCollapse: false,
      };
    }

    // 0b. Active roaring fire on the 100-story skyscraper (burns dramatically before finally imploding!)
    if (this.fireActive && this.collapseState === 'standing') {
      const fy = this.baseY + this.fireFloor * this.floorHeight + this.floorHeight * 0.5;
      this.fireEmitTimer -= dt;
      if (this.fireEmitTimer <= 0) {
        this.fireEmitTimer = 0.16;
        cb?.onSpawnFire?.(this.x, fy, this.z, this.width, this.depth);
        cb?.onSpawnDust?.(this.x, fy + 2.0, this.z, 4, 2.2, false);
      }
      this.fireSfxTimer -= dt;
      if (this.fireSfxTimer <= 0) {
        this.fireSfxTimer = 0.85;
        cb?.onPartBreakAudio?.(this.x, fy, this.z);
        cb?.onTremor?.(0.28, 0.45);
      }
      this.fireTimer -= dt;
      if (this.fireTimer <= 0) {
        this.fireActive = false;
        this.clearStandingPhysics();
        this.towerBodyGroup.visible = false;
        this.spawnShatterChunks(true);
        this.collapseState = 'imploding';
        cb?.onCollapseAudio?.(this.x, fy, this.z, 2.8);
        cb?.onTremor?.(2.5, 6.0);
        cb?.onSpawnFire?.(this.x, fy, this.z, this.width * 1.4, this.depth * 1.4);
        cb?.onSpawnDust?.(this.x, fy, this.z, 52, 4.0, true);
        cb?.onSpawnGroundSurge?.(this.x, this.baseY, this.z, 84, 88);
        cb?.onBanner?.(`IMPLOSÃO NO ${this.fireFloor + 1}º ANDAR! A TORRE DE 100 ANDARES CEDEU AO FOGO!`);
      }
    }

    const wasPlayerInside = this.isPlayerInsideCab(playerX, playerY, playerZ);
    const prevCabY = this.cabY;

    // 1. Elevator motion & smooth express acceleration (1 -> 100 takes ~5.5 seconds!)
    const targetY = this.targetFloorIdx * this.floorHeight;
    const diff = targetY - this.cabY;

    if (Math.abs(diff) > 0.06) {
      // Wait for doors to finish closing before accelerating!
      this.doorOpenFrac = Math.max(0, this.doorOpenFrac - dt * 3.8);
      if (this.doorOpenFrac < 0.25) {
        this.elevatorMoving = true;
        const distAbs = Math.abs(diff);
        const maxSpeed = distAbs > 36 ? 78 : distAbs > 12 ? 36 : 14;
        const desiredSpeed = Math.min(maxSpeed, Math.sqrt(2 * 38 * distAbs) + 1.5);
        const dir = diff > 0 ? 1 : -1;
        this.elevatorSpeed = THREE.MathUtils.lerp(this.elevatorSpeed, dir * desiredSpeed, Math.min(1, dt * 5.0));
        const step = this.elevatorSpeed * dt;
        if (Math.abs(step) >= distAbs) {
          this.cabY = targetY;
          this.elevatorSpeed = 0;
          this.elevatorMoving = false;
          arrivedFloor = this.targetFloorIdx + 1;
        } else {
          this.cabY += step;
        }
      }
    } else {
      this.cabY = targetY;
      this.elevatorSpeed = 0;
      this.elevatorMoving = false;
      this.doorOpenFrac = Math.min(1, this.doorOpenFrac + dt * 3.2);
    }

    this.currentFloorDisplay = Math.max(1, Math.min(this.floors, Math.round(this.cabY / this.floorHeight) + 1));

    const cabWorldY = this.baseY + this.cabY;
    this.cabGroup.position.y = cabWorldY;
    this.cabFloorDeck.topY = cabWorldY + 0.22;

    if (wasPlayerInside) {
      playerRideDeltaY = this.cabY - prevCabY;
    }

    // Animate sliding elevator cab doors
    const cabSlide = this.doorOpenFrac * 2.25;
    this.cabDoorLeft.position.x = -1.3 - cabSlide;
    this.cabDoorRight.position.x = 1.3 + cabSlide;

    // Position shaft safety door at player's current floor!
    const playerFloorIdx = Math.max(
      0,
      Math.min(this.floors - 1, Math.round((playerY - this.baseY) / this.floorHeight))
    );
    this.activeShaftDoorFloorIdx = playerFloorIdx;
    const shaftY = this.baseY + this.activeShaftDoorFloorIdx * this.floorHeight;
    this.shaftDoorGroup.position.y = shaftY;

    const cabAtPlayerFloor = Math.abs(this.cabY - playerFloorIdx * this.floorHeight) < 0.85;
    const shaftOpenFrac = cabAtPlayerFloor ? this.doorOpenFrac : 0;
    const shaftSlide = shaftOpenFrac * 2.35;
    this.shaftDoorLeft.position.x = -1.35 - shaftSlide;
    this.shaftDoorRight.position.x = 1.35 + shaftSlide;

    // Update shaft barrier collider: open when cab is parked at player's floor & doors open!
    if (cabAtPlayerFloor && shaftOpenFrac > 0.65) {
      this.shaftBarrierCol.minY = -999;
      this.shaftBarrierCol.maxY = -998;
    } else {
      this.shaftBarrierCol.minY = shaftY;
      this.shaftBarrierCol.maxY = shaftY + 3.2;
    }

    // 2. Update all functional sliding doors & their solid colliders!
    for (const d of this.doors) {
      const target = d.isOpen ? 1 : 0;
      d.openFrac = THREE.MathUtils.lerp(d.openFrac, target, Math.min(1, dt * 6.5));
      const slide = d.openFrac * (d.width * 0.48);
      if (d.axis === 'x') {
        d.leftLeaf.position.x = d.leftBasePos - slide;
        d.rightLeaf.position.x = d.rightBasePos + slide;
      } else {
        d.leftLeaf.position.z = d.leftBasePos - slide;
        d.rightLeaf.position.z = d.rightBasePos + slide;
      }

      if (d.openFrac > 0.65) {
        // Physically open: disable collider so player walks cleanly through!
        d.collider.minY = -999;
        d.collider.maxY = -998;
      } else {
        d.collider.minY = d.baseY;
        d.collider.maxY = d.baseY + d.height;
      }
    }

    return {
      playerRideDeltaX: 0,
      playerRideDeltaY,
      playerRideDeltaZ: 0,
      arrivedFloor,
      ridingCollapse: false,
      landedFromCollapse: false,
    };
  }

  public dispose() {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.geometries = [];
    this.materials = [];
    this.textures = [];
    this.doors = [];
  }
}
