import * as THREE from 'three';
import { ISLAND_RADIUS, POIS, WEAPONS } from './constants';
import {
  createBarrelModel,
  createLootModel,
  createMotorcycleModel,
  createRampModel,
  createSupercarModel,
  createSurfboardModel,
  createTempleModel,
  createVehicleModel,
  createVendingMachineModel,
} from './models';
import {
  createConcreteTexture,
  createCrateWoodTexture,
  createGrassTexture,
  createMetalCorrugatedTexture,
  createRoadTexture,
} from './textures';
import { LootCategory, GladiatorArenaId, WeaponId } from './types';
import { createSeededRandom } from './rng';
import { createAnimatedWaterMaterial } from './waterShader';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  minY?: number;
}

export interface TreeObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface LootEntity {
  id: string;
  category: LootCategory;
  weaponId?: WeaponId;
  level: number;
  amount: number;
  label: string;
  x: number;
  y: number;
  z: number;
  mesh: THREE.Group;
  collected: boolean;
}

export interface BarrelEntity {
  id: string;
  x: number;
  y: number;
  z: number;
  hp: number;
  exploded: boolean;
  mesh: THREE.Group;
}

export interface RampBox {
  x: number;
  z: number;
  baseY: number;
  yaw: number;
  width: number;
  length: number;
  height: number;
  slippery?: boolean;
}

export interface WalkableDeck {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
}

export interface VehicleEntity {
  id: string;
  kind?: 'jeep' | 'supercar' | 'surfboard' | 'motorcycle' | 'plane';
  vy?: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  wheeliePitch?: number;
  hp: number;
  maxHp: number;
  driverId: string | null;
  seats: [string | null, string | null, string | null, string | null];
  targetX?: number;
  targetY?: number;
  targetZ?: number;
  targetYaw?: number;
  targetSpeed?: number;
  targetWheeliePitch?: number;
  group: THREE.Group;
  wheels: THREE.Group[];
  wheeliePivot?: THREE.Group;
  exhaustFlames?: THREE.Mesh[];
  propellers?: THREE.Object3D[];
}

export interface VendingMachineEntity {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  mesh: THREE.Group;
}

export function groundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const edgeT = THREE.MathUtils.clamp((dist - (ISLAND_RADIUS - 180)) / 220, 0, 1);

  // Iconic Bermuda central peak mountain
  const peakDist = Math.hypot(x - 120, z - 240);
  const peakHeight = Math.max(0, 24 * Math.exp(-Math.pow(peakDist / 260, 2)));

  // Vast rolling island hills and natural valleys
  let h =
    Math.sin(x * 0.0052) * Math.cos(z * 0.0048) * 8.5 +
    Math.sin(x * 0.012 + 1.1) * Math.sin(z * 0.011) * 3.8 +
    Math.cos(x * 0.022) * Math.sin(z * 0.019) * 2.0 +
    peakHeight +
    2.8;

  // Flatten near POIs so buildings sit cleanly on level pads
  for (const poi of POIS) {
    const dPoi = Math.hypot(x - poi.x, z - poi.z);
    if (dPoi < 68) {
      const flatBlend = THREE.MathUtils.smoothstep(dPoi, 32, 68);
      const padHeight = poi.name.includes('Peak')
        ? 24.5
        : poi.name.includes('Observatório')
        ? 14.0
        : poi.name.includes('Cais')
        ? 1.5
        : poi.name.includes('Fábrica')
        ? 4.2
        : 3.2;
      h = THREE.MathUtils.lerp(padHeight, h, flatBlend);
    }
  }

  // Smooth beach drop into ocean
  return THREE.MathUtils.lerp(h, -3.5, edgeT * edgeT);
}

export interface WorldData {
  group: THREE.Group;
  colliders: ColliderBox[];
  ramps?: RampBox[];
  walkableDecks?: WalkableDeck[];
  waterLevel?: number;
  treeObstacles: TreeObstacle[];
  loots: LootEntity[];
  barrels: BarrelEntity[];
  vehicles: VehicleEntity[];
  vendingMachines: VendingMachineEntity[];
  oceanMesh: THREE.Mesh;
  shootableMeshes: THREE.Object3D[];
  destructibleSystem?: import('./destructibleBuildings').DestructibleBuildingSystem;
  megaTower?: import('./megaTower100').MegaTower100System;
}

export function sampleRampAndDeckHeight(
  x: number,
  z: number,
  currentY: number,
  ramps?: RampBox[],
  decks?: WalkableDeck[]
): {
  height: number | null;
  onRamp: boolean;
  slippery: boolean;
  rampYaw: number;
  rampFrac: number;
  rampHeight: number;
  rampLength: number;
} {
  let bestHeight: number | null = null;
  let onRamp = false;
  let slippery = false;
  let rampYaw = 0;
  let rampFrac = 0;
  let rampHeight = 0;
  let rampLength = 0;

  if (decks) {
    for (let i = 0; i < decks.length; i++) {
      const d = decks[i];
      if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ && d.topY <= currentY + 0.72) {
        if (bestHeight === null || d.topY > bestHeight) {
          bestHeight = d.topY;
          onRamp = false;
          slippery = false;
        }
      }
    }
  }

  if (ramps) {
    for (let i = 0; i < ramps.length; i++) {
      const r = ramps[i];
      const dx = x - r.x;
      const dz = z - r.z;
      const cosY = Math.cos(r.yaw);
      const sinY = Math.sin(r.yaw);
      const lx = dx * cosY - dz * sinY;
      const lz = dx * sinY + dz * cosY;
      const sidePad = r.slippery ? 0.08 : 0.45;
      const lenPad = r.slippery ? 0.15 : 0.45;
      if (Math.abs(lx) <= r.width * 0.5 + sidePad && Math.abs(lz) <= r.length * 0.5 + lenPad) {
        const frac = THREE.MathUtils.clamp((lz + r.length * 0.5) / r.length, 0, 1);
        const ry = r.baseY + frac * r.height + 0.18;
        if (ry <= currentY + 0.72 && (bestHeight === null || ry > bestHeight)) {
          bestHeight = ry;
          onRamp = true;
          slippery = Boolean(r.slippery);
          rampYaw = r.yaw;
          rampFrac = frac;
          rampHeight = r.height;
          rampLength = r.length;
        }
      }
    }
  }

  return { height: bestHeight, onRamp, slippery, rampYaw, rampFrac, rampHeight, rampLength };
}

export function buildIslandWorld(maxAnisotropy: number, seed = 12345): WorldData {
  const rng = createSeededRandom(seed);
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const ramps: RampBox[] = [];
  const walkableDecks: WalkableDeck[] = [];
  const treeObstacles: TreeObstacle[] = [];
  const loots: LootEntity[] = [];
  const barrels: BarrelEntity[] = [];
  const vehicles: VehicleEntity[] = [];
  const vendingMachines: VendingMachineEntity[] = [];
  const shootableMeshes: THREE.Object3D[] = [];

  const grassTex = createGrassTexture(maxAnisotropy);
  const concreteTex = createConcreteTexture(maxAnisotropy, '#9ca3af');
  const darkConcreteTex = createConcreteTexture(maxAnisotropy, '#64748b');
  const metalTex = createMetalCorrugatedTexture(maxAnisotropy, '#475569');
  const redMetalTex = createMetalCorrugatedTexture(maxAnisotropy, '#991b1b');
  const woodTex = createCrateWoodTexture(maxAnisotropy);
  const roadTex = createRoadTexture(maxAnisotropy);

  // 1. Island Terrain Mesh (100x scale: 3800x3800 units, 1550m radius)
  const terrainSize = 3800;
  const segments = 160;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segments, segments);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const colSand = new THREE.Color(0xd6c08d);
  const colGrass = new THREE.Color(0x6c8c4c);
  const colHill = new THREE.Color(0x55723c);
  const colMountain = new THREE.Color(0x475569);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = groundHeightAt(vx, vz);
    posAttr.setY(i, vy);

    if (vy < 0.75) {
      tmpCol.copy(colSand);
    } else if (vy > 14.0) {
      tmpCol.copy(colMountain);
    } else if (vy > 4.5) {
      tmpCol.copy(colHill);
    } else {
      const t = THREE.MathUtils.clamp((vy - 0.75) / 3.75, 0, 1);
      tmpCol.copy(colSand).lerp(colGrass, t);
    }
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  shootableMeshes.push(terrainMesh);

  // 2. Surrounding Animated Ocean (9200x9200)
  const oceanGeo = new THREE.PlaneGeometry(9200, 9200, 72, 72);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = createAnimatedWaterMaterial({
    color: 0x0284c7,
    deepColor: 0x0c4a6e,
    foamColor: 0xe0f2fe,
    opacity: 0.9,
    roughness: 0.18,
    metalness: 0.38,
    waveScale: 0.085,
    waveSpeed: 1.0,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = -0.35;
  oceanMesh.receiveShadow = true;
  group.add(oceanMesh);

  // 3. Cross-Island High-Speed Roads connecting all Bermuda POIs
  const addRoadSegment = (x1: number, z1: number, x2: number, z2: number, width = 11.0) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const steps = Math.max(6, Math.floor(len / 35));
    const stepLen = len / steps;

    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      const mx = THREE.MathUtils.lerp(x1, x2, (t0 + t1) / 2);
      const mz = THREE.MathUtils.lerp(z1, z2, (t0 + t1) / 2);
      const h0 = groundHeightAt(
        THREE.MathUtils.lerp(x1, x2, t0),
        THREE.MathUtils.lerp(z1, z2, t0)
      );
      const h1 = groundHeightAt(
        THREE.MathUtils.lerp(x1, x2, t1),
        THREE.MathUtils.lerp(z1, z2, t1)
      );
      const pitch = Math.atan2(h1 - h0, stepLen);

      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.22, stepLen + 0.6),
        new THREE.MeshStandardMaterial({
          map: roadTex,
          roughness: 0.85,
          metalness: 0.05,
        })
      );
      seg.position.set(mx, (h0 + h1) / 2 + 0.08, mz);
      seg.rotation.y = angle;
      seg.rotation.x = -pitch;
      seg.receiveShadow = true;
      group.add(seg);
    }
  };

  // Strategic Island Highway System
  addRoadSegment(0, -80, 120, 240); // Clock Tower -> Peak
  addRoadSegment(120, 240, 580, 380); // Peak -> Fábrica
  addRoadSegment(580, 380, 720, 160); // Fábrica -> Mars Electric
  addRoadSegment(580, 380, 820, 680); // Fábrica -> Cape Town
  addRoadSegment(120, 240, -580, 460); // Peak -> Pochinok
  addRoadSegment(-580, 460, -780, 140); // Pochinok -> Katulistiwa
  addRoadSegment(0, -80, -360, -140); // Clock Tower -> Hangar
  addRoadSegment(-360, -140, -680, -580); // Hangar -> Observatório
  addRoadSegment(-680, -580, -880, -420); // Observatório -> Rim Nam
  addRoadSegment(0, -80, 620, -580); // Clock Tower -> Base Militar
  addRoadSegment(620, -580, 380, -840); // Base Militar -> Estaleiro
  addRoadSegment(620, -580, -280, -680); // Base Militar -> Cemitério
  addRoadSegment(120, 240, 40, 980); // Peak -> Cais Sul
  addRoadSegment(40, 980, 560, 1040); // Cais Sul -> Sentosa
  addRoadSegment(0, -80, -120, 180); // Clock Tower -> Bimasakti Strip

  // Materials for structures
  const wallMat = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.82, metalness: 0.06 });
  const darkWallMat = new THREE.MeshStandardMaterial({ map: darkConcreteTex, roughness: 0.78, metalness: 0.12 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.65, metalness: 0.15 });
  const metalMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.45, metalness: 0.65 });
  const redContainerMat = new THREE.MeshStandardMaterial({ map: redMetalTex, roughness: 0.48, metalness: 0.58 });
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.78, metalness: 0.05 });

  const registerBox = (mesh: THREE.Mesh, cx: number, cy: number, cz: number, w: number, h: number, d: number) => {
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    shootableMeshes.push(mesh);
    colliders.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      maxY: cy + h / 2,
    });
  };

  // Helper: Walkable Tactical House with 4 walls, 2 doorways, pitched roof
  const buildHouse = (cx: number, cz: number, w = 10, d = 9, wallH = 3.8, accentHex = 0x9a3412) => {
    const gy = groundHeightAt(cx, cz);
    const doorW = 2.6;
    const sideWallW = (w - doorW) / 2;

    // Floor slab
    const floor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.25, d + 0.4), darkWallMat);
    floor.position.set(cx, gy + 0.12, cz);
    floor.receiveShadow = true;
    group.add(floor);

    // Front walls (with doorway)
    registerBox(
      new THREE.Mesh(new THREE.BoxGeometry(sideWallW, wallH, 0.35), wallMat),
      cx - w / 2 + sideWallW / 2,
      gy + wallH / 2,
      cz + d / 2,
      sideWallW,
      wallH,
      0.35
    );
    registerBox(
      new THREE.Mesh(new THREE.BoxGeometry(sideWallW, wallH, 0.35), wallMat),
      cx + w / 2 - sideWallW / 2,
      gy + wallH / 2,
      cz + d / 2,
      sideWallW,
      wallH,
      0.35
    );

    // Back walls (with doorway)
    registerBox(
      new THREE.Mesh(new THREE.BoxGeometry(sideWallW, wallH, 0.35), wallMat),
      cx - w / 2 + sideWallW / 2,
      gy + wallH / 2,
      cz - d / 2,
      sideWallW,
      wallH,
      0.35
    );
    registerBox(
      new THREE.Mesh(new THREE.BoxGeometry(sideWallW, wallH, 0.35), wallMat),
      cx + w / 2 - sideWallW / 2,
      gy + wallH / 2,
      cz - d / 2,
      sideWallW,
      wallH,
      0.35
    );

    // Side walls
    registerBox(
      new THREE.Mesh(new THREE.BoxGeometry(0.35, wallH, d), wallMat),
      cx - w / 2,
      gy + wallH / 2,
      cz,
      0.35,
      wallH,
      d
    );
    registerBox(
      new THREE.Mesh(new THREE.BoxGeometry(0.35, wallH, d), wallMat),
      cx + w / 2,
      gy + wallH / 2,
      cz,
      0.35,
      wallH,
      d
    );

    // Roof
    const hRoofMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.65, metalness: 0.15 });
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.4, 4), hRoofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(cx, gy + wallH + 1.2, cz);
    roof.castShadow = true;
    group.add(roof);
    shootableMeshes.push(roof);
  };

  // Helper: Shipping Container
  const buildContainer = (cx: number, cz: number, rotY = 0, isRed = true) => {
    const gy = groundHeightAt(cx, cz);
    const w = rotY === 0 ? 3.2 : 7.4;
    const d = rotY === 0 ? 7.4 : 3.2;
    const h = 3.1;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), isRed ? redContainerMat : metalMat);
    registerBox(mesh, cx, gy + h / 2, cz, w, h, d);
  };

  // Helper: Wooden Cover Crate
  const buildCrate = (cx: number, cz: number, size = 1.6) => {
    const gy = groundHeightAt(cx, cz);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), woodMat);
    registerBox(mesh, cx, gy + size / 2, cz, size, size, size);
  };

  // --- POI 1: TORRE DO RELÓGIO (Center Clock Tower: 0, -80) ---
  {
    const cx = 0;
    const cz = -80;
    const gy = groundHeightAt(cx, cz);

    // Base plaza
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(28, 0.4, 28), darkWallMat);
    plaza.position.set(cx, gy + 0.15, cz);
    plaza.receiveShadow = true;
    group.add(plaza);

    // 4 Corner Pillars
    [
      [-5.5, -5.5],
      [5.5, -5.5],
      [-5.5, 5.5],
      [5.5, 5.5],
    ].forEach(([px, pz]) => {
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(2.4, 8.5, 2.4), wallMat),
        cx + px,
        gy + 4.25,
        cz + pz,
        2.4,
        8.5,
        2.4
      );
    });

    // Upper Clock Tower Shaft
    registerBox(
      new THREE.Mesh(new THREE.BoxGeometry(12.5, 18, 12.5), wallMat),
      cx,
      gy + 17.5,
      cz,
      12.5,
      18,
      12.5
    );

    // Glowing Clock Faces on 4 sides
    const clockMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    [
      [0, 20.5, 6.35, 0],
      [0, 20.5, -6.35, Math.PI],
      [6.35, 20.5, 0, Math.PI / 2],
      [-6.35, 20.5, 0, -Math.PI / 2],
    ].forEach(([ox, oy, oz, ry]) => {
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.2, 20), clockMat);
      dial.rotation.x = Math.PI / 2;
      dial.rotation.z = ry;
      dial.position.set(cx + ox, gy + oy, cz + oz);
      group.add(dial);
    });

    // Spire Roof
    const spire = new THREE.Mesh(new THREE.ConeGeometry(9.8, 8.5, 4), roofMat);
    spire.rotation.y = Math.PI / 4;
    spire.position.set(cx, gy + 30.7, cz);
    spire.castShadow = true;
    group.add(spire);

    // Surrounding houses & crates
    buildHouse(cx + 24, cz - 20, 14, 11, 4.4, 0x9a3412);
    buildHouse(cx - 24, cz - 12, 14, 11, 4.4, 0x7c2d12);
    buildHouse(cx + 18, cz + 24, 13, 10, 4.2, 0xb45309);
    buildContainer(cx - 22, cz + 20, 0, true);
    buildCrate(cx + 10, cz + 6, 2.0);
    buildCrate(cx - 10, cz - 22, 2.0);
  }

  // --- POI 2: PEAK (Pico da Ilha: 120, 240) ---
  {
    const cx = 120;
    const cz = 240;
    buildHouse(cx, cz, 18, 14, 5.4, 0x991b1b);
    buildHouse(cx + 22, cz + 12, 14, 10, 4.2, 0xd97706);
    buildHouse(cx - 20, cz - 14, 13, 10, 4.2, 0x475569);
    buildContainer(cx + 14, cz - 18, 1, false);
    buildContainer(cx - 18, cz + 16, 0, true);
    buildCrate(cx + 8, cz + 16, 2.0);
  }

  // --- POI 3: FÁBRICA (Warehouse & Storage: 580, 380) ---
  {
    const cx = 580;
    const cz = 380;
    buildHouse(cx, cz, 26, 18, 6.8, 0x334155);
    buildHouse(cx + 26, cz - 18, 16, 12, 4.6, 0x1e293b);
    buildContainer(cx - 24, cz + 12, 0, true);
    buildContainer(cx + 22, cz - 14, 1, false);
    buildContainer(cx - 18, cz - 22, 1, true);
    buildContainer(cx + 32, cz + 16, 0, false);
    buildCrate(cx + 6, cz + 18, 2.2);
    buildCrate(cx - 8, cz - 6, 2.0);
  }

  // --- POI 4: POCHINOK (Southwest Village: -580, 460) ---
  {
    const cx = -580;
    const cz = 460;
    buildHouse(cx - 16, cz - 14, 13, 11, 4.0, 0xb45309);
    buildHouse(cx + 18, cz + 12, 14, 11, 4.2, 0x9a3412);
    buildHouse(cx - 14, cz + 20, 12, 10, 3.8, 0x7f1d1d);
    buildHouse(cx + 16, cz - 20, 13, 10, 4.0, 0xd97706);
    buildCrate(cx + 4, cz - 6, 1.8);
    buildCrate(cx - 22, cz + 6, 1.8);
  }

  // --- POI 5: OBSERVATÓRIO (Northwest High-Tech Dome: -680, -580) ---
  {
    const cx = -680;
    const cz = -580;
    const gy = groundHeightAt(cx, cz);
    registerBox(
      new THREE.Mesh(new THREE.CylinderGeometry(11, 12, 6.5, 20), darkWallMat),
      cx,
      gy + 3.25,
      cz,
      22,
      6.5,
      22
    );
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(10.8, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
      metalMat
    );
    dome.position.set(cx, gy + 6.4, cz);
    dome.castShadow = true;
    group.add(dome);
    buildHouse(cx + 24, cz + 8, 14, 11, 4.2, 0x334155);
    buildHouse(cx - 22, cz - 14, 13, 10, 4.0, 0x1e3a8a);
    buildContainer(cx - 20, cz + 18, 0, false);
  }

  // --- POI 6: BASE MILITAR (Northeast Fortress: 620, -580) ---
  {
    const cx = 620;
    const cz = -580;
    buildHouse(cx, cz - 14, 22, 14, 5.6, 0x3f6212);
    buildHouse(cx - 26, cz + 12, 14, 10, 4.2, 0x27272a);
    buildContainer(cx - 20, cz + 18, 0, false);
    buildContainer(cx + 20, cz + 18, 0, true);
    buildContainer(cx + 22, cz - 16, 1, false);
    buildCrate(cx, cz + 20, 2.2);
    buildCrate(cx - 10, cz + 24, 2.0);
  }

  // --- POI 7: CAIS SUL (South Waterfront & Port: 40, 980) ---
  {
    const cx = 40;
    const cz = 980;
    const gy = groundHeightAt(cx, cz);
    const pier = new THREE.Mesh(new THREE.BoxGeometry(22, 0.8, 48), woodMat);
    pier.position.set(cx, gy + 0.4, cz + 24);
    pier.receiveShadow = true;
    pier.castShadow = true;
    group.add(pier);
    buildHouse(cx - 24, cz - 12, 14, 10, 4.2, 0x0284c7);
    buildContainer(cx - 12, cz - 12, 0, true);
    buildContainer(cx + 14, cz - 10, 0, false);
    buildContainer(cx + 12, cz + 18, 1, true);
    buildCrate(cx, cz + 14, 2.0);
  }

  // --- POI 8: HANGAR (-360, -140) ---
  {
    const cx = -360;
    const cz = -140;
    buildHouse(cx, cz, 24, 18, 6.2, 0x475569);
    buildContainer(cx - 20, cz + 14, 0, true);
    buildContainer(cx + 20, cz - 12, 1, false);
    buildCrate(cx + 8, cz + 16, 2.0);
  }

  // --- POI 9: MARS ELECTRIC (720, 160) ---
  {
    const cx = 720;
    const cz = 160;
    buildHouse(cx, cz, 22, 16, 5.8, 0x0284c7);
    buildHouse(cx - 22, cz + 14, 14, 10, 4.0, 0x0f172a);
    buildContainer(cx + 18, cz - 16, 0, false);
    buildCrate(cx - 10, cz - 12, 2.0);
  }

  // --- POI 10: ESTALEIRO / SHIPYARD (380, -840) ---
  {
    const cx = 380;
    const cz = -840;
    buildHouse(cx, cz, 20, 14, 5.2, 0x1e3a8a);
    buildContainer(cx - 18, cz + 12, 0, true);
    buildContainer(cx + 18, cz - 14, 1, false);
    buildContainer(cx + 14, cz + 16, 0, true);
  }

  // --- POI 11: KATULISTIWA (-780, 140) ---
  {
    const cx = -780;
    const cz = 140;
    buildHouse(cx, cz, 16, 12, 4.2, 0xb45309);
    buildHouse(cx + 20, cz + 12, 14, 10, 4.0, 0x9a3412);
    buildCrate(cx - 12, cz - 8, 1.8);
  }

  // --- POI 12: CAPE TOWN (820, 680) ---
  {
    const cx = 820;
    const cz = 680;
    buildHouse(cx, cz, 18, 14, 4.6, 0xd97706);
    buildHouse(cx - 20, cz + 16, 14, 10, 4.0, 0x7c2d12);
    buildContainer(cx + 16, cz - 14, 1, false);
  }

  // --- POI 13: SENTOSA (560, 1040) ---
  {
    const cx = 560;
    const cz = 1040;
    buildHouse(cx, cz, 18, 13, 4.4, 0x0284c7);
    buildHouse(cx + 20, cz + 14, 14, 10, 4.0, 0x0ea5e9);
    buildContainer(cx - 16, cz - 12, 0, true);
  }

  // 4. Instanced Trees (~380 trees with scale & tint variation)
  const treeCount = 380;
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.45, 4.2, 7);
  trunkGeo.translate(0, 2.1, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9, metalness: 0.02 });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;

  const crownGeo = new THREE.ConeGeometry(2.6, 5.8, 8);
  crownGeo.translate(0, 5.6, 0);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.85, metalness: 0.02 });
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  crownInst.castShadow = true;
  crownInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const leafPalette = [
    new THREE.Color(0x365314),
    new THREE.Color(0x4d7c0f),
    new THREE.Color(0x3f6212),
    new THREE.Color(0x166534),
  ];

  let placedTrees = 0;
  let attempts = 0;
  while (placedTrees < treeCount && attempts < 2500) {
    attempts++;
    const angle = rng() * Math.PI * 2;
    const rad = 45 + rng() * (ISLAND_RADIUS - 140);
    const tx = Math.cos(angle) * rad;
    const tz = Math.sin(angle) * rad;
    const ty = groundHeightAt(tx, tz);
    if (ty < 0.8) continue;

    // Avoid spawning directly on POIs
    let nearPoi = false;
    for (const poi of POIS) {
      if (Math.hypot(tx - poi.x, tz - poi.z) < 42) {
        nearPoi = true;
        break;
      }
    }
    if (nearPoi) continue;

    const sc = 0.9 + rng() * 0.55;
    dummy.position.set(tx, ty - 0.1, tz);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();

    trunkInst.setMatrixAt(placedTrees, dummy.matrix);
    crownInst.setMatrixAt(placedTrees, dummy.matrix);
    crownInst.setColorAt(placedTrees, leafPalette[placedTrees % leafPalette.length]);

    treeObstacles.push({ x: tx, z: tz, radius: 0.65 * sc });
    placedTrees++;
  }
  trunkInst.count = placedTrees;
  crownInst.count = placedTrees;
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  group.add(trunkInst, crownInst);

  // 5. Instanced Boulders (~180 rocks for tactical cover)
  const rockCount = 180;
  const rockGeo = new THREE.DodecahedronGeometry(1.8, 0);
  rockGeo.translate(0, 0.85, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.88, metalness: 0.08 });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;

  let placedRocks = 0;
  for (let i = 0; i < 900 && placedRocks < rockCount; i++) {
    const angle = rng() * Math.PI * 2;
    const rad = 35 + rng() * (ISLAND_RADIUS - 110);
    const rx = Math.cos(angle) * rad;
    const rz = Math.sin(angle) * rad;
    const ry = groundHeightAt(rx, rz);
    if (ry < 0.4) continue;
    const nearPoi = POIS.some((p) => Math.hypot(rx - p.x, rz - p.z) < 36);
    if (nearPoi) continue;

    const sc = 0.85 + rng() * 1.1;
    dummy.position.set(rx, ry - 0.2, rz);
    dummy.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
    dummy.scale.set(sc, sc * 0.82, sc);
    dummy.updateMatrix();
    rockInst.setMatrixAt(placedRocks, dummy.matrix);
    treeObstacles.push({ x: rx, z: rz, radius: 1.6 * sc });
    placedRocks++;
  }
  rockInst.count = placedRocks;
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  // 6. Explosive Red Barrels around all 16 POIs
  POIS.forEach((poi, idx) => {
    const offsets = [
      [9.5, 11.5],
      [-11.5, 9.0],
      [12.0, -8.5],
      [-10.0, -11.0],
    ];
    offsets.forEach(([ox, oz], j) => {
      const bx = poi.x + ox;
      const bz = poi.z + oz;
      const by = groundHeightAt(bx, bz);
      const mesh = createBarrelModel();
      mesh.position.set(bx, by, bz);
      group.add(mesh);
      barrels.push({
        id: `barrel_${idx}_${j}`,
        x: bx,
        y: by,
        z: bz,
        hp: 60,
        exploded: false,
        mesh,
      });
    });
  });

  // 7. Drivable Tactical Vehicles (14 Jeeps across Bermuda)
  const vehicleSpawns = [
    { x: 30, z: -60, yaw: 0.6 }, // Clock Tower
    { x: 140, z: 260, yaw: 1.2 }, // Peak
    { x: 550, z: 360, yaw: 2.1 }, // Factory
    { x: -550, z: 440, yaw: -1.2 }, // Pochinok
    { x: -650, z: -550, yaw: 0.8 }, // Observatory
    { x: 600, z: -560, yaw: -0.9 }, // Military Base
    { x: 60, z: 950, yaw: 3.1 }, // Cais Sul
    { x: -340, z: -120, yaw: 1.8 }, // Hangar
    { x: 700, z: 180, yaw: -1.5 }, // Mars Electric
    { x: 360, z: -820, yaw: 0.2 }, // Shipyard
    { x: -760, z: 160, yaw: 2.4 }, // Katulistiwa
    { x: 800, z: 660, yaw: -2.0 }, // Cape Town
    { x: 540, z: 1020, yaw: 1.0 }, // Sentosa
    { x: -100, z: 200, yaw: 0.0 }, // Bimasakti
  ];
  vehicleSpawns.forEach((vs, idx) => {
    const vy = groundHeightAt(vs.x, vs.z);
    const { group: vGroup, wheels } = createVehicleModel();
    vGroup.position.set(vs.x, vy, vs.z);
    vGroup.rotation.y = vs.yaw;
    group.add(vGroup);
    vehicles.push({
      id: `jeep_${idx}`,
      kind: 'jeep',
      vy: 0,
      x: vs.x,
      y: vy,
      z: vs.z,
      yaw: vs.yaw,
      speed: 0,
      hp: 450,
      maxHp: 450,
      driverId: null,
      seats: [null, null, null, null],
      group: vGroup,
      wheels,
    });
  });

  // 7b. Supercars across Bermuda roads & POIs
  const supercarSpawns: Array<{ x: number; z: number; yaw: number; color: number }> = [
    { x: -16, z: -48, yaw: 0.25, color: 0xef4444 }, // Clock Tower Ferrari Red
    { x: 108, z: 215, yaw: 1.5, color: 0xfacc15 }, // Peak Lambo Yellow
    { x: 545, z: 395, yaw: -0.6, color: 0x06b6d4 }, // Fabrica McLaren Cyan
    { x: -325, z: -155, yaw: 2.1, color: 0x2563eb }, // Hangar Bugatti Blue
    { x: 585, z: -535, yaw: -1.3, color: 0x10b981 }, // Military Base Emerald
    { x: 65, z: 925, yaw: 0.0, color: 0x9333ea }, // Cais Sul Hyper Violet
  ];
  supercarSpawns.forEach((sc, idx) => {
    const sy = groundHeightAt(sc.x, sc.z);
    const { group: vGroup, wheels } = createSupercarModel(sc.color);
    vGroup.position.set(sc.x, sy, sc.z);
    vGroup.rotation.y = sc.yaw;
    group.add(vGroup);
    vehicles.push({
      id: `supercar_bermuda_${idx}`,
      kind: 'supercar',
      vy: 0,
      x: sc.x,
      y: sy,
      z: sc.z,
      yaw: sc.yaw,
      speed: 0,
      hp: 380,
      maxHp: 380,
      driverId: null,
      seats: [null, null, null, null],
      group: vGroup,
      wheels,
    });
  });

  // 7b2. Super-Detailed Sport Motorcycles (Grau!) across Bermuda roads & POIs
  const motoSpawns: Array<{ x: number; z: number; yaw: number; body: number; accent: number }> = [
    { x: -6, z: -38, yaw: 0.35, body: 0xef4444, accent: 0xfacc15 }, // Clock Tower Ducati Red/Gold
    { x: 96, z: 205, yaw: 1.4, body: 0x22c55e, accent: 0x06b6d4 }, // Peak Kawasaki Green/Cyan
    { x: 525, z: 382, yaw: -0.5, body: 0x2563eb, accent: 0xf8fafc }, // Fabrica Yamaha Blue/White
    { x: -308, z: -148, yaw: 2.0, body: 0x18181b, accent: 0xf97316 }, // Hangar Matte Black/Orange
    { x: 568, z: -522, yaw: -1.1, body: 0xfacc15, accent: 0xef4444 }, // Military Base Hornet Yellow
    { x: 78, z: 915, yaw: 0.1, body: 0x9333ea, accent: 0x22d3ee }, // Cais Sul Neon Violet
  ];
  motoSpawns.forEach((m, idx) => {
    const sy = groundHeightAt(m.x, m.z);
    const { group: vGroup, wheels, wheeliePivot, exhaustFlames } = createMotorcycleModel(m.body, m.accent);
    vGroup.position.set(m.x, sy, m.z);
    vGroup.rotation.y = m.yaw;
    group.add(vGroup);
    vehicles.push({
      id: `moto_bermuda_${idx}`,
      kind: 'motorcycle',
      vy: 0,
      x: m.x,
      y: sy,
      z: m.z,
      yaw: m.yaw,
      speed: 0,
      hp: 260,
      maxHp: 260,
      driverId: null,
      seats: [null, null, null, null],
      wheeliePitch: 0,
      targetWheeliePitch: 0,
      wheeliePivot,
      exhaustFlames,
      group: vGroup,
      wheels,
    });
  });

  // 7c. Coastal Surfboards along Bermuda beaches & piers
  const surfboardSpawns: Array<{ x: number; z: number; yaw: number; color: number }> = [
    { x: 55, z: 1020, yaw: 0.2, color: 0x06b6d4 }, // Cais Sul coast
    { x: 545, z: 1075, yaw: -0.4, color: 0xf97316 }, // Sentosa beach
    { x: -910, z: -420, yaw: 1.4, color: 0xfacc15 }, // Rim Nam Village shore
    { x: 395, z: -885, yaw: 2.9, color: 0x10b981 }, // Estaleiro coast
  ];
  surfboardSpawns.forEach((sb, idx) => {
    const sy = Math.max(-0.2, groundHeightAt(sb.x, sb.z));
    const { group: vGroup, wheels } = createSurfboardModel(sb.color);
    vGroup.position.set(sb.x, sy, sb.z);
    vGroup.rotation.y = sb.yaw;
    group.add(vGroup);
    vehicles.push({
      id: `surfboard_bermuda_${idx}`,
      kind: 'surfboard',
      vy: 0,
      x: sb.x,
      y: sy,
      z: sb.z,
      yaw: sb.yaw,
      speed: 0,
      hp: 260,
      maxHp: 260,
      driverId: null,
      seats: [null, null, null, null],
      group: vGroup,
      wheels,
    });
  });

  // 7d. Stunt Ramps for Supercars & Players
  const addRamp = (rx: number, rz: number, yaw: number, width = 8.0, length = 15, height = 4.5) => {
    const baseY = groundHeightAt(rx, rz);
    const rampMesh = createRampModel(width, length, height);
    rampMesh.position.set(rx, baseY, rz);
    rampMesh.rotation.y = yaw;
    group.add(rampMesh);
    shootableMeshes.push(rampMesh);
    ramps.push({ x: rx, z: rz, baseY, yaw, width, length, height });
  };
  [
    { x: 24, z: -28, yaw: 0.3 },
    { x: 165, z: 225, yaw: 1.2 },
    { x: 520, z: 340, yaw: -0.7 },
    { x: -395, z: -175, yaw: 2.1 },
    { x: 40, z: 950, yaw: 0.05 },
    { x: -535, z: 425, yaw: -1.1 },
  ].forEach((r) => addRamp(r.x, r.z, r.yaw));

  // 7e. Ancient & Oriental Temples with Walkable Stairs & Sacred Loot
  const addTemple = (cx: number, cz: number, theme: 'ancient' | 'oriental') => {
    const gy = groundHeightAt(cx, cz);
    const temple = createTempleModel(theme);
    temple.position.set(cx, gy, cz);
    group.add(temple);
    shootableMeshes.push(temple);

    // Walkable stepped platforms & stairs
    walkableDecks.push({ minX: cx - 9, maxX: cx + 9, minZ: cz - 9, maxZ: cz + 9, topY: gy + 1.2 });
    walkableDecks.push({ minX: cx - 7.25, maxX: cx + 7.25, minZ: cz - 7.25, maxZ: cz + 7.25, topY: gy + 2.3 });
    for (let s = 0; s < 5; s++) {
      const sz = cz + 9.6 - s * 0.72;
      walkableDecks.push({ minX: cx - 2.9, maxX: cx + 2.9, minZ: sz - 0.6, maxZ: sz + 0.6, topY: gy + 0.45 + s * 0.44 });
    }
    // Pillar + central altar colliders (entrance left open)
    [
      [-5.6, 5.6],
      [5.6, 5.6],
      [-5.6, 0],
      [5.6, 0],
      [-5.6, -5.6],
      [0, -5.6],
      [5.6, -5.6],
    ].forEach(([px, pz]) => {
      colliders.push({
        minX: cx + px - 0.55,
        maxX: cx + px + 0.55,
        minZ: cz + pz - 0.55,
        maxZ: cz + pz + 0.55,
        maxY: gy + 8.0,
      });
    });
    colliders.push({ minX: cx - 1.2, maxX: cx + 1.2, minZ: cz - 1.2, maxZ: cz + 1.2, maxY: gy + 4.0 });
  };
  addTemple(-220, -280, 'ancient');
  addTemple(320, 460, 'oriental');

  // 8. Loot Items across all 16 POIs & Wilds
  const spawnLoot = (category: LootCategory, x: number, z: number, weaponId?: WeaponId, level = 1, lift = 0) => {
    const y = groundHeightAt(x, z) + lift;
    const mesh = createLootModel(category, weaponId, level);
    mesh.position.set(x, y, z);
    group.add(mesh);

    let label = '';
    let amount = 1;
    if (category === 'weapon' && weaponId) {
      label = WEAPONS[weaponId].name;
      amount = WEAPONS[weaponId].magSize * 2;
    } else if (category === 'jetpack') {
      label = 'Jetpack Tático';
    } else if (category === 'medkit') {
      label = 'Kit Médico';
    } else if (category === 'gloo') {
      label = 'Parede de Gel';
      amount = 2;
    } else if (category === 'grenade') {
      label = 'Granada Frag';
    } else if (category === 'vest') {
      label = `Colete Nv.${level}`;
    } else if (category === 'helmet') {
      label = `Capacete Nv.${level}`;
    } else if (category === 'backpack') {
      label = `Mochila Nv.${level}`;
    } else if (category === 'mushroom') {
      label = `Cogumelo Nv.${level}`;
      amount = level * 45;
    } else {
      label = 'Munição Tática';
      amount = 45;
    }

    loots.push({
      id: `loot_${loots.length}`,
      category,
      weaponId,
      level,
      amount,
      label,
      x,
      y,
      z,
      mesh,
      collected: false,
    });
  };

  // Sacred Temple Loot & Jetpacks around Bermuda
  [
    { x: -220, z: -276, lift: 2.35 },
    { x: 320, z: 464, lift: 2.35 },
  ].forEach((t) => {
    spawnLoot('jetpack', t.x - 2.6, t.z, undefined, 1, t.lift);
    spawnLoot('weapon', t.x + 2.6, t.z, 'awm', 1, t.lift);
    spawnLoot('weapon', t.x, t.z - 3.2, 'groza', 1, t.lift);
    spawnLoot('vest', t.x + 2.2, t.z - 2.6, undefined, 3, t.lift);
    spawnLoot('medkit', t.x - 2.2, t.z - 2.6, undefined, 1, t.lift);
  });
  [
    [14, -72],
    [132, 248],
    [592, 372],
    [608, -568],
    [-668, -572],
    [48, 972],
  ].forEach(([jx, jz]) => spawnLoot('jetpack', jx, jz));

  const weaponPool: WeaponId[] = ['m4a1', 'scar', 'ak47', 'groza', 'ump', 'mp40', 'm1887', 'awm', 'desert', 'g18'];
  POIS.forEach((poi) => {
    // Rich tactical loot cluster per POI
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + rng() * 0.35;
      const dist = 4.0 + rng() * 26;
      const lx = poi.x + Math.cos(ang) * dist;
      const lz = poi.z + Math.sin(ang) * dist;

      if (i < 4) {
        const wid = weaponPool[Math.floor(rng() * weaponPool.length)];
        spawnLoot('weapon', lx, lz, wid);
      } else if (i === 4 || i === 5) {
        spawnLoot('medkit', lx, lz);
      } else if (i === 6) {
        spawnLoot('gloo', lx, lz);
      } else if (i === 7) {
        spawnLoot('vest', lx, lz, undefined, rng() > 0.65 ? 3 : rng() > 0.3 ? 2 : 1);
      } else if (i === 8) {
        spawnLoot('helmet', lx, lz, undefined, rng() > 0.65 ? 3 : rng() > 0.3 ? 2 : 1);
      } else if (i === 9) {
        spawnLoot('grenade', lx, lz);
      } else {
        spawnLoot('backpack', lx, lz, undefined, rng() > 0.5 ? 2 : 1);
      }
    }
  });

  // Scatter EP Mushrooms & extra ammo/gloo across island trails
  for (let i = 0; i < 90; i++) {
    const ang = rng() * Math.PI * 2;
    const r = 35 + rng() * (ISLAND_RADIUS - 120);
    const mx = Math.cos(ang) * r;
    const mz = Math.sin(ang) * r;
    if (groundHeightAt(mx, mz) < 0.9) continue;

    if (i % 2 === 0) {
      spawnLoot('mushroom', mx, mz, undefined, (i % 3) + 1);
    } else if (i % 3 === 0) {
      spawnLoot('gloo', mx, mz);
    } else {
      spawnLoot('ammo', mx, mz);
    }
  }

  // 9. Lojinhas (Máquinas de Vendas "Novo Futuro") near major Bermuda POIs
  const vendingSpots = [
    { name: 'Lojinha Torre do Relógio', x: 18, z: -64, yaw: -0.4 },
    { name: 'Lojinha Peak', x: 102, z: 224, yaw: 0.5 },
    { name: 'Lojinha Fábrica', x: 562, z: 364, yaw: -1.1 },
    { name: 'Lojinha Pochinok', x: -562, z: 444, yaw: 0.9 },
    { name: 'Lojinha Observatório', x: -662, z: -564, yaw: 0.2 },
    { name: 'Lojinha Base Militar', x: 602, z: -564, yaw: -0.8 },
    { name: 'Lojinha Bimasakti', x: -102, z: 164, yaw: 0.0 },
    { name: 'Lojinha Cais Sul', x: 24, z: 964, yaw: 3.14 },
  ];
  vendingSpots.forEach((vs, idx) => {
    const vy = groundHeightAt(vs.x, vs.z);
    const vm = createVendingMachineModel();
    vm.position.set(vs.x, vy, vs.z);
    vm.rotation.y = vs.yaw;
    group.add(vm);
    colliders.push({
      minX: vs.x - 0.85,
      maxX: vs.x + 0.85,
      minZ: vs.z - 0.65,
      maxZ: vs.z + 0.65,
      maxY: vy + 2.8,
    });
    vendingMachines.push({
      id: `vending_bermuda_${idx}`,
      name: vs.name,
      x: vs.x,
      y: vy,
      z: vs.z,
      yaw: vs.yaw,
      mesh: vm,
    });
  });

  return {
    group,
    colliders,
    ramps,
    walkableDecks,
    waterLevel: -0.35,
    treeObstacles,
    loots,
    barrels,
    vehicles,
    vendingMachines,
    oceanMesh,
    shootableMeshes,
  };
}

export function gladiadoresGroundHeightAt(
  x: number,
  z: number,
  arenaId: GladiatorArenaId = 'coliseu'
): number {
  if (arenaId === 'templo') {
    const inWestPool = x >= -21 && x <= -11 && z >= -10 && z <= 10;
    const inEastPool = x >= 11 && x <= 21 && z >= -10 && z <= 10;
    if (inWestPool || inEastPool) return -1.6;
  }
  return 0;
}

export function treinamentoGroundHeightAt(x: number, z: number): number {
  // Tactical water combat test pool on the West flank
  if (x >= -35.5 && x <= -16.5 && z >= -10.5 && z <= 12.5) {
    return -1.65;
  }
  return 0;
}

export function buildGladiadoresWorld(
  maxAnisotropy: number,
  arenaId: GladiatorArenaId = 'coliseu'
): WorldData {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const ramps: RampBox[] = [];
  const walkableDecks: WalkableDeck[] = [];
  const treeObstacles: TreeObstacle[] = [];
  const loots: LootEntity[] = [];
  const barrels: BarrelEntity[] = [];
  const vehicles: VehicleEntity[] = [];
  const vendingMachines: VendingMachineEntity[] = [];
  const shootableMeshes: THREE.Object3D[] = [];

  const concreteTex = createConcreteTexture(
    maxAnisotropy,
    arenaId === 'deserto' ? '#c29b61' : arenaId === 'templo' ? '#1e293b' : '#52525b'
  );
  const darkConcreteTex = createConcreteTexture(
    maxAnisotropy,
    arenaId === 'deserto' ? '#78350f' : arenaId === 'templo' ? '#0f172a' : '#27272a'
  );
  const metalTex = createMetalCorrugatedTexture(
    maxAnisotropy,
    arenaId === 'fabrica' ? '#0369a1' : arenaId === 'templo' ? '#0f766e' : '#1d4ed8'
  );
  const redMetalTex = createMetalCorrugatedTexture(
    maxAnisotropy,
    arenaId === 'deserto' ? '#b45309' : arenaId === 'templo' ? '#be123c' : '#b91c1c'
  );
  const woodTex = createCrateWoodTexture(maxAnisotropy);

  const floorMat = new THREE.MeshStandardMaterial({
    map: concreteTex,
    roughness: arenaId === 'templo' ? 0.45 : 0.85,
    metalness: arenaId === 'templo' ? 0.25 : 0.08,
  });

  const addFloorTile = (cx: number, cy: number, cz: number, w: number, h: number, d: number, mat = floorMat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    m.receiveShadow = true;
    group.add(m);
    shootableMeshes.push(m);
    return m;
  };

  let waterLevel = -999;

  if (arenaId === 'templo') {
    // Templo da Água: carved floor strips leaving 2 deep swimmable sanctuary water channels
    addFloorTile(0, -0.25, 0, 22, 0.5, 58); // Central courtyard (-11..11)
    addFloorTile(-25, -0.25, 0, 8, 0.5, 58); // West walkway (-29..-21)
    addFloorTile(25, -0.25, 0, 8, 0.5, 58); // East walkway (21..29)
    addFloorTile(-16, -0.25, -19.5, 10, 0.5, 19); // North-west bridge deck
    addFloorTile(-16, -0.25, 19.5, 10, 0.5, 19); // South-west bridge deck
    addFloorTile(16, -0.25, -19.5, 10, 0.5, 19); // North-east bridge deck
    addFloorTile(16, -0.25, 19.5, 10, 0.5, 19); // South-east bridge deck

    // Basin tile bottoms at y = -1.6
    const poolFloorMat = new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.7 });
    addFloorTile(-16, -1.85, 0, 10.5, 0.5, 20.5, poolFloorMat);
    addFloorTile(16, -1.85, 0, 10.5, 0.5, 20.5, poolFloorMat);
    waterLevel = -0.15;
  } else {
    addFloorTile(0, -0.25, 0, 58, 0.5, 58);
  }

  // Tactical Center Ring Marking
  const ringColor =
    arenaId === 'fabrica'
      ? 0x38bdf8
      : arenaId === 'deserto'
      ? 0xfb923c
      : arenaId === 'templo'
      ? 0x22d3ee
      : 0xf59e0b;
  const ringMesh = new THREE.Mesh(
    new THREE.RingGeometry(7.5, 8.2, 48),
    new THREE.MeshBasicMaterial({ color: ringColor, side: THREE.DoubleSide })
  );
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.025;
  group.add(ringMesh);

  // Surrounding Animated Water / Horizon Plane
  const oceanMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(800, 800, 48, 48),
    arenaId === 'templo'
      ? createAnimatedWaterMaterial({
          color: 0x06b6d4,
          deepColor: 0x083344,
          foamColor: 0xa5f3fc,
          opacity: 0.84,
          roughness: 0.14,
          metalness: 0.42,
          waveScale: 0.06,
          waveSpeed: 1.15,
        })
      : createAnimatedWaterMaterial({
          color: arenaId === 'deserto' ? 0x9a3412 : 0x0f172a,
          deepColor: arenaId === 'deserto' ? 0x431407 : 0x020617,
          foamColor: arenaId === 'deserto' ? 0xfdba74 : 0x38bdf8,
          opacity: 0.94,
          roughness: 0.35,
          metalness: 0.3,
          waveScale: 0.05,
        })
  );
  oceanMesh.rotation.x = -Math.PI / 2;
  oceanMesh.position.y = arenaId === 'templo' ? -0.15 : -2.0;
  group.add(oceanMesh);

  const wallMat = new THREE.MeshStandardMaterial({ map: darkConcreteTex, roughness: 0.72, metalness: 0.25 });
  const blueMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.45, metalness: 0.55 });
  const redMat = new THREE.MeshStandardMaterial({ map: redMetalTex, roughness: 0.45, metalness: 0.55 });
  const crateMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.75, metalness: 0.05 });

  const registerBox = (mat: THREE.Material, cx: number, cy: number, cz: number, w: number, h: number, d: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    shootableMeshes.push(mesh);
    colliders.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      maxY: cy + h / 2,
    });
  };

  const registerWalkablePlatform = (
    cx: number,
    topY: number,
    cz: number,
    w: number,
    d: number,
    mat: THREE.Material
  ) => {
    const thickness = 0.36;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, thickness, d), mat);
    deck.position.set(cx, topY - thickness / 2, cz);
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);
    shootableMeshes.push(deck);
    walkableDecks.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      topY,
    });
  };

  const registerRamp = (
    cx: number,
    cz: number,
    baseY: number,
    yaw: number,
    width: number,
    length: number,
    height: number
  ) => {
    const rampVisual = createRampModel(width, length, height);
    rampVisual.position.set(cx, baseY, cz);
    rampVisual.rotation.y = yaw;
    group.add(rampVisual);
    ramps.push({ x: cx, z: cz, baseY, yaw, width, length, height });
  };

  // Perimeter Walls (52x52 playable)
  registerBox(wallMat, 0, 2.5, -26.5, 54, 5, 1.2);
  registerBox(wallMat, 0, 2.5, 26.5, 54, 5, 1.2);
  registerBox(wallMat, -26.5, 2.5, 0, 1.2, 5, 54);
  registerBox(wallMat, 26.5, 2.5, 0, 1.2, 5, 54);

  if (arenaId === 'fabrica') {
    // Fábrica & Galpão: Two elevated side steel catwalks + industrial pipes & crates
    registerWalkablePlatform(-16, 2.6, 0, 5.5, 18, blueMat);
    registerRamp(-16, 12.2, 0, Math.PI, 4.2, 6.4, 2.6);
    registerRamp(-16, -12.2, 0, 0, 4.2, 6.4, 2.6);

    registerWalkablePlatform(16, 2.6, 0, 5.5, 18, redMat);
    registerRamp(16, 12.2, 0, Math.PI, 4.2, 6.4, 2.6);
    registerRamp(16, -12.2, 0, 0, 4.2, 6.4, 2.6);

    // Central factory machinery + peek barriers
    registerBox(wallMat, 0, 1.35, 0, 4.4, 2.7, 2.4);
    registerBox(crateMat, -7.5, 0.9, -6.5, 2.8, 1.8, 2.4);
    registerBox(crateMat, 7.5, 0.9, -6.5, 2.8, 1.8, 2.4);
    registerBox(crateMat, -7.5, 0.9, 6.5, 2.8, 1.8, 2.4);
    registerBox(crateMat, 7.5, 0.9, 6.5, 2.8, 1.8, 2.4);
    registerBox(blueMat, 0, 1.2, -13.5, 6.5, 2.4, 1.2);
    registerBox(redMat, 0, 1.2, 13.5, 6.5, 2.4, 1.2);
  } else if (arenaId === 'deserto') {
    // Deserto da Ponte: Central elevated overpass bridge + sandstone ruins & flanking pillars
    registerWalkablePlatform(0, 2.4, 0, 6.4, 14, crateMat);
    registerRamp(0, 10.5, 0, Math.PI, 4.8, 7.0, 2.4);
    registerRamp(0, -10.5, 0, 0, 4.8, 7.0, 2.4);

    registerBox(wallMat, -10, 1.6, -4, 2.6, 3.2, 2.6);
    registerBox(wallMat, 10, 1.6, -4, 2.6, 3.2, 2.6);
    registerBox(wallMat, -10, 1.6, 4, 2.6, 3.2, 2.6);
    registerBox(wallMat, 10, 1.6, 4, 2.6, 3.2, 2.6);
    registerBox(redMat, -17, 1.15, -12, 4.2, 2.3, 2.2);
    registerBox(redMat, 17, 1.15, -12, 4.2, 2.3, 2.2);
    registerBox(crateMat, -17, 1.15, 12, 4.2, 2.3, 2.2);
    registerBox(crateMat, 17, 1.15, 12, 4.2, 2.3, 2.2);
  } else if (arenaId === 'templo') {
    // Templo da Água: Jade/gold pillars, central temple altar & neon shrine covers around pools
    const jadeMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.35, metalness: 0.45 });
    const neonMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    registerBox(jadeMat, 0, 1.2, 0, 3.0, 2.4, 3.0);
    registerBox(jadeMat, -5.8, 1.1, -6.5, 2.6, 2.2, 1.2);
    registerBox(jadeMat, 5.8, 1.1, -6.5, 2.6, 2.2, 1.2);
    registerBox(jadeMat, -5.8, 1.1, 6.5, 2.6, 2.2, 1.2);
    registerBox(jadeMat, 5.8, 1.1, 6.5, 2.6, 2.2, 1.2);
    registerBox(wallMat, 0, 1.2, -13.5, 5.2, 2.4, 1.0);
    registerBox(wallMat, 0, 1.2, 13.5, 5.2, 2.4, 1.0);
    // Glowing neon shrine pillars
    [
      [-7.5, -12],
      [7.5, -12],
      [-7.5, 12],
      [7.5, 12],
    ].forEach(([lx, lz]) => {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.2, 0.35), neonMat);
      strip.position.set(lx, 1.6, lz);
      group.add(strip);
    });
  } else {
    // Coliseu de Ferro (Classic)
    registerBox(redMat, -10.5, 1.35, -10, 5.4, 2.7, 2.4);
    registerBox(redMat, 10.5, 1.35, -10, 5.4, 2.7, 2.4);
    registerBox(blueMat, -10.5, 1.35, 10, 5.4, 2.7, 2.4);
    registerBox(blueMat, 10.5, 1.35, 10, 5.4, 2.7, 2.4);

    registerBox(crateMat, 0, 1.0, 0, 3.2, 2.0, 3.2);
    registerBox(crateMat, -6.5, 0.9, 0, 2.2, 1.8, 2.8);
    registerBox(crateMat, 6.5, 0.9, 0, 2.2, 1.8, 2.8);
    registerBox(wallMat, 0, 1.15, -7.5, 4.2, 2.3, 0.8);
    registerBox(wallMat, 0, 1.15, 7.5, 4.2, 2.3, 0.8);
    registerBox(crateMat, -17.5, 1.1, 0, 2.6, 2.2, 4.6);
    registerBox(crateMat, 17.5, 1.1, 0, 2.6, 2.2, 4.6);
  }

  return {
    group,
    colliders,
    ramps,
    walkableDecks,
    waterLevel,
    treeObstacles,
    loots,
    barrels,
    vehicles,
    vendingMachines,
    oceanMesh,
    shootableMeshes,
  };
}

export function buildTreinamentoWorld(maxAnisotropy: number): WorldData {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const ramps: RampBox[] = [];
  const walkableDecks: WalkableDeck[] = [];
  const treeObstacles: TreeObstacle[] = [];
  const loots: LootEntity[] = [];
  const barrels: BarrelEntity[] = [];
  const vehicles: VehicleEntity[] = [];
  const vendingMachines: VendingMachineEntity[] = [];
  const shootableMeshes: THREE.Object3D[] = [];

  const grassTex = createGrassTexture(maxAnisotropy);
  const concreteTex = createConcreteTexture(maxAnisotropy, '#64748b');
  const darkConcreteTex = createConcreteTexture(maxAnisotropy, '#334155');
  const metalTex = createMetalCorrugatedTexture(maxAnisotropy, '#0284c7');
  const redMetalTex = createMetalCorrugatedTexture(maxAnisotropy, '#dc2626');
  const woodTex = createCrateWoodTexture(maxAnisotropy);

  const floorMat = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.88, metalness: 0.05 });
  const addFloorTile = (cx: number, cy: number, cz: number, w: number, h: number, d: number, mat = floorMat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, cy, cz);
    m.receiveShadow = true;
    group.add(m);
    shootableMeshes.push(m);
  };

  // Floor tiles surrounding the West Tactical Water Pool (x in [-35.5, -16.5], z in [-10.5, 12.5])
  addFloorTile(13.25, -0.25, 0, 59.5, 0.5, 86); // East & center main ground (x = -16.5 .. +43)
  addFloorTile(-29.75, -0.25, -26.75, 26.5, 0.5, 32.5); // North-west ground (z = -43 .. -10.5)
  addFloorTile(-29.75, -0.25, 27.75, 26.5, 0.5, 30.5); // South-west ground (z = +12.5 .. +43)
  addFloorTile(-39.25, -0.25, 1.0, 7.5, 0.5, 23.0); // Far-west rim (x = -43 .. -35.5)

  // Pool tiled floor at y = -1.65 so player can dive, swim, shoot upright in water, drown & execute!
  const poolMat = new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.55, metalness: 0.12 });
  addFloorTile(-26, -1.9, 1, 20, 0.5, 24, poolMat);

  // Shooting Range Turf Pad (North side z = -37 to -14)
  const rangePad = new THREE.Mesh(
    new THREE.PlaneGeometry(54, 24),
    new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.92 })
  );
  rangePad.rotation.x = -Math.PI / 2;
  rangePad.position.set(4, 0.02, -26);
  rangePad.receiveShadow = true;
  group.add(rangePad);

  // Distance line markers in Shooting Range (15m, 30m, 50m, 75m markers)
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide });
  [-21, -26, -31, -36].forEach((lz) => {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(44, 0.18), lineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(4, 0.035, lz);
    group.add(line);
  });

  // Animated Water Plane covering both surrounding sea & the West Tactical Combat Pool
  const waterLevel = -0.15;
  const oceanMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900, 64, 64),
    createAnimatedWaterMaterial({
      color: 0x06b6d4,
      deepColor: 0x0369a1,
      foamColor: 0xe0f2fe,
      opacity: 0.84,
      roughness: 0.14,
      metalness: 0.38,
      waveScale: 0.055,
      waveSpeed: 1.05,
    })
  );
  oceanMesh.rotation.x = -Math.PI / 2;
  oceanMesh.position.y = waterLevel;
  group.add(oceanMesh);

  const wallMat = new THREE.MeshStandardMaterial({ map: darkConcreteTex, roughness: 0.78 });
  const blueMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.45, metalness: 0.5 });
  const redMat = new THREE.MeshStandardMaterial({ map: redMetalTex, roughness: 0.45, metalness: 0.5 });
  const crateMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.78 });

  const registerBox = (mat: THREE.Material, cx: number, cy: number, cz: number, w: number, h: number, d: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    shootableMeshes.push(mesh);
    colliders.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      maxY: cy + h / 2,
    });
  };

  // Perimeter Walls (78x78 playable)
  registerBox(wallMat, 0, 2.2, -39.5, 80, 4.4, 1.2);
  registerBox(wallMat, 0, 2.2, 39.5, 80, 4.4, 1.2);
  registerBox(wallMat, -39.5, 2.2, 0, 1.2, 4.4, 80);
  registerBox(wallMat, 39.5, 2.2, 0, 1.2, 4.4, 80);

  // Shooting Range Low Counters (z = -16)
  registerBox(crateMat, -8, 0.55, -16, 8, 1.1, 1.0);
  registerBox(crateMat, 4, 0.55, -16, 8, 1.1, 1.0);
  registerBox(crateMat, 16, 0.55, -16, 8, 1.1, 1.0);

  // Elevated Sniper Observation Deck (Right of shooting range)
  const towerDeck = new THREE.Mesh(new THREE.BoxGeometry(6, 0.35, 6), blueMat);
  towerDeck.position.set(30, 3.0 - 0.175, -16);
  towerDeck.castShadow = true;
  towerDeck.receiveShadow = true;
  group.add(towerDeck);
  shootableMeshes.push(towerDeck);
  walkableDecks.push({ minX: 27, maxX: 33, minZ: -19, maxZ: -13, topY: 3.0 });
  const towerRamp = createRampModel(3.4, 7.2, 3.0);
  towerRamp.position.set(30, 0, -9.4);
  towerRamp.rotation.y = Math.PI;
  group.add(towerRamp);
  ramps.push({ x: 30, z: -9.4, baseY: 0, yaw: Math.PI, width: 3.4, length: 7.2, height: 3.0 });

  // Water Pool Entry Ramp + Safety Rim markers
  const poolRamp = createRampModel(4.4, 4.2, 1.65);
  poolRamp.position.set(-18.8, -1.65, 1.0);
  poolRamp.rotation.y = Math.PI / 2;
  group.add(poolRamp);
  ramps.push({ x: -18.8, z: 1.0, baseY: -1.65, yaw: Math.PI / 2, width: 4.4, length: 4.2, height: 1.65 });

  // Combat Training Zone Cover (Center z = 0 to +32)
  registerBox(blueMat, -8, 1.35, 8, 5.2, 2.7, 2.2);
  registerBox(redMat, 8, 1.35, 8, 5.2, 2.7, 2.2);
  registerBox(crateMat, 0, 1.0, 15, 3.4, 2.0, 3.4);
  registerBox(redMat, -8, 1.35, 25, 5.0, 2.7, 2.2);
  registerBox(blueMat, 8, 1.35, 25, 5.0, 2.7, 2.2);

  // Motorcycle Stunt & Grau Park (South-East x = +20..+35, z = +2..+35)
  const stuntRamp1 = createRampModel(5.2, 7.5, 2.2);
  stuntRamp1.position.set(24, 0, 12);
  stuntRamp1.rotation.y = 0;
  group.add(stuntRamp1);
  ramps.push({ x: 24, z: 12, baseY: 0, yaw: 0, width: 5.2, length: 7.5, height: 2.2 });

  const stuntRamp2 = createRampModel(5.2, 7.5, 2.6);
  stuntRamp2.position.set(32, 0, 26);
  stuntRamp2.rotation.y = Math.PI;
  group.add(stuntRamp2);
  ramps.push({ x: 32, z: 26, baseY: 0, yaw: Math.PI, width: 5.2, length: 7.5, height: 2.6 });

  // Spawn 2 Stunt Motorcycles + 1 Supercar + 1 Surfboard in Training Park
  const spawnTrainingVehicle = (
    id: string,
    kind: 'motorcycle' | 'supercar' | 'surfboard',
    vx: number,
    vz: number,
    yaw: number,
    col = 0xf97316
  ) => {
    const vy = Math.max(treinamentoGroundHeightAt(vx, vz), kind === 'surfboard' ? waterLevel : 0);
    let groupObj: THREE.Group;
    let wheels: THREE.Group[];
    let wheeliePivot: THREE.Group | undefined;
    let exhaustFlames: THREE.Mesh[] | undefined;
    if (kind === 'motorcycle') {
      const m = createMotorcycleModel(col, 0xfacc15);
      groupObj = m.group;
      wheels = m.wheels;
      wheeliePivot = m.wheeliePivot;
      exhaustFlames = m.exhaustFlames;
    } else if (kind === 'supercar') {
      const c = createSupercarModel(0xef4444);
      groupObj = c.group;
      wheels = c.wheels;
    } else {
      const s = createSurfboardModel(0x06b6d4);
      groupObj = s.group;
      wheels = s.wheels;
    }
    groupObj.position.set(vx, vy, vz);
    groupObj.rotation.order = 'YXZ';
    groupObj.rotation.y = yaw;
    group.add(groupObj);
    vehicles.push({
      id,
      kind,
      x: vx,
      y: vy,
      z: vz,
      yaw,
      speed: 0,
      wheeliePitch: 0,
      hp: kind === 'motorcycle' ? 450 : 750,
      maxHp: kind === 'motorcycle' ? 450 : 750,
      driverId: null,
      seats: [null, null, null, null],
      group: groupObj,
      wheels,
      wheeliePivot,
      exhaustFlames,
    });
  };
  spawnTrainingVehicle('train_moto_1', 'motorcycle', 20, 2, 0.25, 0xf97316);
  spawnTrainingVehicle('train_moto_2', 'motorcycle', 25, 2, 0.0, 0x22c55e);
  spawnTrainingVehicle('train_car_1', 'supercar', 32, 4, -0.35);
  spawnTrainingVehicle('train_surf_1', 'surfboard', -24, 2, 0.8);

  // Lojinha inside Training Arena
  const vm = createVendingMachineModel();
  vm.position.set(-22, 0, -14);
  vm.rotation.y = 0.2;
  group.add(vm);
  colliders.push({ minX: -22.85, maxX: -21.15, minZ: -14.65, maxZ: -13.35, maxY: 2.8 });
  vendingMachines.push({
    id: 'vending_treino_0',
    name: 'Lojinha do Treinamento',
    x: -22,
    y: 0,
    z: -14,
    yaw: 0.2,
    mesh: vm,
  });

  // Explosive Barrels for Testing
  const barrelSpots: Array<[number, number]> = [
    [-12, 18],
    [12, 18],
    [0, 28],
  ];
  barrelSpots.forEach(([bx, bz], i) => {
    const bMesh = createBarrelModel();
    bMesh.position.set(bx, 0, bz);
    group.add(bMesh);
    shootableMeshes.push(bMesh);
    barrels.push({ id: `train_barrel_${i}`, x: bx, y: 0, z: bz, hp: 90, exploded: false, mesh: bMesh });
  });

  return {
    group,
    colliders,
    ramps,
    walkableDecks,
    waterLevel,
    treeObstacles,
    loots,
    barrels,
    vehicles,
    vendingMachines,
    oceanMesh,
    shootableMeshes,
  };
}
