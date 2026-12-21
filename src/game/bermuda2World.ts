import * as THREE from 'three';
import { createAnimatedWaterMaterial } from './waterShader';
import { USDLoader } from 'three/addons/loaders/USDLoader.js';
import bermuda2UsdzUrl from '../assets/Free_Fire_Old_Bermuda_Three_3D_Places.usdz?url';
import { BERMUDA2_ISLAND_RADIUS, BERMUDA2_POIS, WEAPONS } from './constants';
import {
  createBarrelModel,
  createLootModel,
  createMotorcycleModel,
  createRampModel,
  createSupercarModel,
  createTempleModel,
  createVehicleModel,
  createVendingMachineModel,
} from './models';
import { createSeededRandom } from './rng';
import { LootCategory, WeaponId } from './types';
import {
  BarrelEntity,
  ColliderBox,
  LootEntity,
  RampBox,
  TreeObstacle,
  VehicleEntity,
  VendingMachineEntity,
  WalkableDeck,
  WorldData,
} from './world';

const USDZ_SCALE = 450;
const USDZ_OFFSET_X = 1.53 * USDZ_SCALE;
const USDZ_OFFSET_Y = -0.055 * USDZ_SCALE;
const USDZ_OFFSET_Z = 0.85 * USDZ_SCALE;

const GRID_MIN = -1280;
const GRID_MAX = 1280;
const GRID_RES = 128;
const GRID_CELL = (GRID_MAX - GRID_MIN) / (GRID_RES - 1);
const OCEAN_LEVEL = -32;

interface SolidMeshEntry {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  mesh: THREE.Mesh;
}

interface CachedBermuda2Data {
  usdzRoot: THREE.Group;
  heightGrid: Float32Array;
  floorEntries: SolidMeshEntry[];
  wallEntries: SolidMeshEntry[];
  shootableMeshes: THREE.Object3D[];
}

let cachedData: CachedBermuda2Data | null = null;
let loadPromise: Promise<CachedBermuda2Data> | null = null;
let loadFailed = false;

const _downRay = new THREE.Raycaster();
const _downOrigin = new THREE.Vector3();
const _downDir = new THREE.Vector3(0, -1, 0);

const _wallRay = new THREE.Raycaster();
const _wallOrigin = new THREE.Vector3();
const _wallDir = new THREE.Vector3();

const _floorCandidates: THREE.Object3D[] = [];
const _wallCandidates: THREE.Object3D[] = [];

const DIRS_8: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.7071, 0.7071],
  [-0.7071, 0.7071],
  [0.7071, -0.7071],
  [-0.7071, -0.7071],
];

export function isBermuda2Loaded(): boolean {
  return cachedData !== null;
}

export function isBermuda2LoadFailed(): boolean {
  return loadFailed;
}

export async function preloadBermuda2World(
  maxAnisotropy: number,
  onProgress?: (pct: number) => void
): Promise<void> {
  if (cachedData) {
    onProgress?.(100);
    return;
  }
  if (!loadPromise) {
    loadFailed = false;
    loadPromise = (async () => {
      const loader = new USDLoader();
      const usdzRoot = await new Promise<THREE.Group>((resolve, reject) => {
        let settled = false;
        const timer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            reject(new Error('Bermuda #2 USDZ load timeout'));
          }
        }, 25000);
        loader.load(
          bermuda2UsdzUrl,
          (group) => {
            if (!settled) {
              settled = true;
              window.clearTimeout(timer);
              resolve(group);
            }
          },
          (evt) => {
            if (evt.total > 0 && onProgress) {
              onProgress(Math.min(82, Math.round((evt.loaded / evt.total) * 82)));
            }
          },
          (err) => {
            if (!settled) {
              settled = true;
              window.clearTimeout(timer);
              reject(err);
            }
          }
        );
      });

      usdzRoot.scale.multiplyScalar(USDZ_SCALE);
      usdzRoot.position.set(USDZ_OFFSET_X, USDZ_OFFSET_Y, USDZ_OFFSET_Z);
      usdzRoot.updateMatrixWorld(true);

      const terrainMeshes: THREE.Mesh[] = [];
      const floorEntries: SolidMeshEntry[] = [];
      const wallEntries: SolidMeshEntry[] = [];
      const shootableMeshes: THREE.Object3D[] = [];
      const tmpBox = new THREE.Box3();

      usdzRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;

        // Remove Sketchfab author floating watermark mesh
        if (obj.name.includes('Text_Material')) {
          obj.visible = false;
          return;
        }

        if (obj.geometry) {
          obj.geometry.computeBoundingBox();
          obj.geometry.computeBoundingSphere();
        }

        const isFoliageLeaf = /leave|branch|flower|plant/i.test(obj.name);
        const isTerrainOrRoad = /Terrain|Highway|Road|airport_road|ground/i.test(obj.name);
        const isThinSurface = isFoliageLeaf || /fence|cloth|net|wire/i.test(obj.name);

        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m) continue;
          try {
            if ('map' in m && m.map) {
              m.map.colorSpace = THREE.SRGBColorSpace;
              m.map.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
              m.map.needsUpdate = true;
            }
            if (isThinSurface) {
              m.side = THREE.DoubleSide;
            }
            if (isFoliageLeaf) {
              m.alphaTest = 0.25;
            }
          } catch {
            // Skip unsupported material overrides on mobile GPUs
          }
        }

        obj.receiveShadow = true;
        obj.castShadow = !isTerrainOrRoad && !isFoliageLeaf;

        tmpBox.setFromObject(obj);
        if (!Number.isFinite(tmpBox.min.x) || !Number.isFinite(tmpBox.max.x)) return;

        const entry: SolidMeshEntry = {
          minX: tmpBox.min.x,
          maxX: tmpBox.max.x,
          minZ: tmpBox.min.z,
          maxZ: tmpBox.max.z,
          minY: tmpBox.min.y,
          maxY: tmpBox.max.y,
          mesh: obj,
        };

        if (isTerrainOrRoad) {
          terrainMeshes.push(obj);
          shootableMeshes.push(obj);
        } else if (!isFoliageLeaf) {
          wallEntries.push(entry);
          floorEntries.push(entry);
          shootableMeshes.push(obj);
        }
      });

      // Bake fast 128x128 spatial heightmap asynchronously so mobile UI never freezes
      const heightGrid = new Float32Array(GRID_RES * GRID_RES);
      heightGrid.fill(OCEAN_LEVEL);

      _downRay.near = 0;
      _downRay.far = 360;

      for (let gz = 0; gz < GRID_RES; gz++) {
        const wz = GRID_MIN + gz * GRID_CELL;
        for (let gx = 0; gx < GRID_RES; gx++) {
          const wx = GRID_MIN + gx * GRID_CELL;
          _downOrigin.set(wx, 220, wz);
          _downRay.set(_downOrigin, _downDir);
          const hits = _downRay.intersectObjects(terrainMeshes, false);
          if (hits.length > 0) {
            heightGrid[gz * GRID_RES + gx] = Math.max(OCEAN_LEVEL, hits[0].point.y);
          }
        }
        if ((gz & 15) === 15) {
          onProgress?.(82 + Math.round(((gz + 1) / GRID_RES) * 16));
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        }
      }

      if (terrainMeshes.length === 0 && wallEntries.length === 0) {
        throw new Error('Bermuda #2 USDZ contained no visible meshes');
      }

      cachedData = {
        usdzRoot,
        heightGrid,
        floorEntries,
        wallEntries,
        shootableMeshes,
      };
      onProgress?.(100);
      return cachedData;
    })().catch((err) => {
      console.warn('[Bermuda #2] Failed to load USDZ, falling back to procedural Bermuda:', err);
      loadFailed = true;
      loadPromise = null;
      throw err;
    });
  }
  await loadPromise;
}

function sampleHeightGrid(x: number, z: number): number {
  if (!cachedData) return 0;
  const fx = (x - GRID_MIN) / GRID_CELL;
  const fz = (z - GRID_MIN) / GRID_CELL;
  if (fx < 0 || fz < 0 || fx >= GRID_RES - 1 || fz >= GRID_RES - 1) {
    return OCEAN_LEVEL;
  }
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const g = cachedData.heightGrid;
  const h00 = g[iz * GRID_RES + ix];
  const h10 = g[iz * GRID_RES + ix + 1];
  const h01 = g[(iz + 1) * GRID_RES + ix];
  const h11 = g[(iz + 1) * GRID_RES + ix + 1];
  const h0 = h00 + (h10 - h00) * tx;
  const h1 = h01 + (h11 - h01) * tx;
  return h0 + (h1 - h0) * tz;
}

export function bermuda2GridHeightAt(x: number, z: number): number {
  return sampleHeightGrid(x, z);
}

export function bermuda2GroundHeightAt(x: number, z: number, currentY?: number): number {
  let h = sampleHeightGrid(x, z);
  if (!cachedData || currentY === undefined) return h;

  // Check walkable building floors / porches / ramps right beneath currentY + stepUp
  _floorCandidates.length = 0;
  const stepTop = currentY + 1.15;
  for (const e of cachedData.floorEntries) {
    if (
      x >= e.minX &&
      x <= e.maxX &&
      z >= e.minZ &&
      z <= e.maxZ &&
      e.minY <= stepTop &&
      e.maxY >= currentY - 3.5
    ) {
      _floorCandidates.push(e.mesh);
    }
  }

  if (_floorCandidates.length > 0) {
    _downOrigin.set(x, stepTop, z);
    _downRay.near = 0;
    _downRay.far = 6.0;
    _downRay.set(_downOrigin, _downDir);
    const hits = _downRay.intersectObjects(_floorCandidates, false);
    for (const hit of hits) {
      if (hit.point.y > h && hit.point.y <= stepTop) {
        h = hit.point.y;
        break;
      }
    }
    _floorCandidates.length = 0;
  }

  return h;
}

export function resolveBermuda2WallCollisions(
  nx: number,
  ny: number,
  nz: number,
  radius: number
): { x: number; z: number } {
  let x = THREE.MathUtils.clamp(nx, -BERMUDA2_ISLAND_RADIUS, BERMUDA2_ISLAND_RADIUS);
  let z = THREE.MathUtils.clamp(nz, -BERMUDA2_ISLAND_RADIUS, BERMUDA2_ISLAND_RADIUS);

  if (!cachedData) return { x, z };

  const pad = radius + 0.35;
  const yLow = ny + 0.55;
  const yHigh = ny + 1.65;
  _wallCandidates.length = 0;

  for (const e of cachedData.wallEntries) {
    if (
      x >= e.minX - pad &&
      x <= e.maxX + pad &&
      z >= e.minZ - pad &&
      z <= e.maxZ + pad &&
      e.maxY >= yLow &&
      e.minY <= yHigh
    ) {
      _wallCandidates.push(e.mesh);
    }
  }

  if (_wallCandidates.length === 0) return { x, z };

  const rayLen = radius + 0.12;
  _wallRay.near = 0.02;
  _wallRay.far = rayLen;

  for (let pass = 0; pass < 2; pass++) {
    for (const [dx, dz] of DIRS_8) {
      _wallOrigin.set(x, ny + 0.95, z);
      _wallDir.set(dx, 0, dz);
      _wallRay.set(_wallOrigin, _wallDir);
      const hits = _wallRay.intersectObjects(_wallCandidates, false);
      if (hits.length > 0 && hits[0].distance < radius) {
        const push = radius - hits[0].distance;
        x -= dx * push;
        z -= dz * push;
      }
    }
  }

  _wallCandidates.length = 0;
  return { x, z };
}

export function buildBermuda2World(maxAnisotropy: number, seed = 12345): WorldData {
  const rng = createSeededRandom(seed);
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const ramps: RampBox[] = [];
  const walkableDecks: WalkableDeck[] = [];
  const treeObstacles: TreeObstacle[] = [];
  const loots: LootEntity[] = [];
  const barrels: BarrelEntity[] = [];
  const vehicles: VehicleEntity[] = [];
  const shootableMeshes: THREE.Object3D[] = [];

  // Animated Ocean surrounding Bermuda #2
  const oceanGeo = new THREE.PlaneGeometry(9200, 9200, 72, 72);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = createAnimatedWaterMaterial({
    color: 0x0284c7,
    deepColor: 0x0c4a6e,
    foamColor: 0xe0f2fe,
    opacity: 0.9,
    roughness: 0.16,
    metalness: 0.38,
    waveScale: 0.085,
    waveSpeed: 1.0,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = OCEAN_LEVEL;
  oceanMesh.receiveShadow = true;
  group.add(oceanMesh);

  // Subtle sandy seabed skirt below island coastline
  const seabedGeo = new THREE.CircleGeometry(1420, 48);
  seabedGeo.rotateX(-Math.PI / 2);
  const seabedMat = new THREE.MeshStandardMaterial({ color: 0xc2b280, roughness: 0.95 });
  const seabed = new THREE.Mesh(seabedGeo, seabedMat);
  seabed.position.y = OCEAN_LEVEL - 1.2;
  seabed.receiveShadow = true;
  group.add(seabed);

  if (cachedData) {
    group.add(cachedData.usdzRoot);
    shootableMeshes.push(...cachedData.shootableMeshes);
  } else {
    // Fallback kick-off in case called synchronously before preload completes
    void preloadBermuda2World(maxAnisotropy);
  }

  // Explosive Red Barrels around Bermuda #2 POIs
  BERMUDA2_POIS.forEach((poi, idx) => {
    const offsets = [
      [10, 8],
      [-11, -7],
    ];
    offsets.forEach(([ox, oz], j) => {
      const bx = poi.x + ox;
      const bz = poi.z + oz;
      const by = bermuda2GroundHeightAt(bx, bz);
      if (by <= OCEAN_LEVEL + 0.5) return;
      const mesh = createBarrelModel();
      mesh.position.set(bx, by, bz);
      group.add(mesh);
      barrels.push({
        id: `b2_barrel_${idx}_${j}`,
        x: bx,
        y: by,
        z: bz,
        hp: 60,
        exploded: false,
        mesh,
      });
    });
  });

  // Drivable Tactical Jeeps along Bermuda #2 roads & landmarks
  const vehicleSpawns = [
    { x: -22, z: 95, yaw: 0.5 }, // Vila Central
    { x: -12, z: -180, yaw: 1.4 }, // Power Plant
    { x: 330, z: 88, yaw: -1.5 }, // Aeroporto
    { x: -200, z: 45, yaw: 0.2 }, // Hangar Oeste
    { x: 145, z: -20, yaw: 2.1 }, // Posto Leste
    { x: 145, z: 70, yaw: -0.7 }, // Fábrica
    { x: -175, z: 210, yaw: 0.9 }, // Peak Armazém
    { x: -310, z: 240, yaw: -2.2 }, // Ruínas
    { x: 105, z: -200, yaw: 1.1 }, // Garagem Norte
    { x: -120, z: 450, yaw: 0.0 }, // Estrada Sul
  ];
  vehicleSpawns.forEach((vs, idx) => {
    const vy = bermuda2GroundHeightAt(vs.x, vs.z);
    if (vy <= OCEAN_LEVEL + 0.5) return;
    const { group: vGroup, wheels } = createVehicleModel();
    vGroup.position.set(vs.x, vy, vs.z);
    vGroup.rotation.y = vs.yaw;
    group.add(vGroup);
    vehicles.push({
      id: `jeep_b2_${idx}`,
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

  // Supercars across Bermuda #2
  [
    { x: 18, z: 85, yaw: 0.4, color: 0xef4444 },
    { x: 315, z: 75, yaw: -1.5, color: 0xfacc15 },
    { x: -185, z: 65, yaw: 0.9, color: 0x06b6d4 },
    { x: 132, z: -15, yaw: 2.2, color: 0x2563eb },
  ].forEach((sc, idx) => {
    const sy = bermuda2GroundHeightAt(sc.x, sc.z);
    if (sy <= OCEAN_LEVEL + 0.5) return;
    const { group: vGroup, wheels } = createSupercarModel(sc.color);
    vGroup.position.set(sc.x, sy, sc.z);
    vGroup.rotation.y = sc.yaw;
    group.add(vGroup);
    vehicles.push({
      id: `supercar_b2_${idx}`,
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

  // Super-Detailed Sport Motorcycles (Grau!) across Bermuda #2
  [
    { x: 28, z: 92, yaw: 0.35, body: 0xef4444, accent: 0xfacc15 },
    { x: 302, z: 82, yaw: -1.4, body: 0x22c55e, accent: 0x06b6d4 },
    { x: -172, z: 72, yaw: 0.85, body: 0x2563eb, accent: 0xf8fafc },
    { x: 142, z: -26, yaw: 2.1, body: 0x18181b, accent: 0xf97316 },
  ].forEach((m, idx) => {
    const sy = bermuda2GroundHeightAt(m.x, m.z);
    if (sy <= OCEAN_LEVEL + 0.5) return;
    const { group: vGroup, wheels, wheeliePivot, exhaustFlames } = createMotorcycleModel(m.body, m.accent);
    vGroup.position.set(m.x, sy, m.z);
    vGroup.rotation.y = m.yaw;
    group.add(vGroup);
    vehicles.push({
      id: `moto_b2_${idx}`,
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

  // Stunt Ramps
  [
    { x: -8, z: 115, yaw: 0.3 },
    { x: 295, z: 85, yaw: -1.5 },
    { x: -165, z: 175, yaw: 0.8 },
    { x: 92, z: -170, yaw: 1.2 },
    { x: -290, z: 210, yaw: -2.0 },
  ].forEach((r) => {
    const baseY = bermuda2GroundHeightAt(r.x, r.z);
    if (baseY <= OCEAN_LEVEL + 0.5) return;
    const rampMesh = createRampModel(8.0, 14.5, 4.2);
    rampMesh.position.set(r.x, baseY, r.z);
    rampMesh.rotation.y = r.yaw;
    group.add(rampMesh);
    shootableMeshes.push(rampMesh);
    ramps.push({ x: r.x, z: r.z, baseY, yaw: r.yaw, width: 8.0, length: 14.5, height: 4.2 });
  });

  // Ancient & Oriental Temples on Bermuda #2 hills
  [
    { cx: -65, cz: 150, theme: 'oriental' as const },
    { cx: 195, cz: -145, theme: 'ancient' as const },
  ].forEach((t) => {
    const gy = bermuda2GroundHeightAt(t.cx, t.cz);
    if (gy <= OCEAN_LEVEL + 0.5) return;
    const temple = createTempleModel(t.theme);
    temple.position.set(t.cx, gy, t.cz);
    group.add(temple);
    shootableMeshes.push(temple);
    walkableDecks.push({ minX: t.cx - 9, maxX: t.cx + 9, minZ: t.cz - 9, maxZ: t.cz + 9, topY: gy + 1.2 });
    walkableDecks.push({ minX: t.cx - 7.25, maxX: t.cx + 7.25, minZ: t.cz - 7.25, maxZ: t.cz + 7.25, topY: gy + 2.3 });
    for (let s = 0; s < 5; s++) {
      const sz = t.cz + 9.6 - s * 0.72;
      walkableDecks.push({ minX: t.cx - 2.9, maxX: t.cx + 2.9, minZ: sz - 0.6, maxZ: sz + 0.6, topY: gy + 0.45 + s * 0.44 });
    }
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
        minX: t.cx + px - 0.55,
        maxX: t.cx + px + 0.55,
        minZ: t.cz + pz - 0.55,
        maxZ: t.cz + pz + 0.55,
        maxY: gy + 8.0,
      });
    });
    colliders.push({ minX: t.cx - 1.2, maxX: t.cx + 1.2, minZ: t.cz - 1.2, maxZ: t.cz + 1.2, maxY: gy + 4.0 });
  });

  // Synchronized Loot Spawns across all Bermuda #2 POIs & open terrain
  const spawnLoot = (category: LootCategory, x: number, z: number, weaponId?: WeaponId, level = 1, lift = 0) => {
    const y = bermuda2GroundHeightAt(x, z) + lift;
    if (y <= OCEAN_LEVEL + 0.5) return;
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
      id: `b2_loot_${loots.length}`,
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

  // Jetpack & Sacred Temple Loot in Bermuda #2
  [
    { x: -65, z: 152, lift: 2.35 },
    { x: 195, z: -143, lift: 2.35 },
  ].forEach((t) => {
    spawnLoot('jetpack', t.x - 2.4, t.z, undefined, 1, t.lift);
    spawnLoot('weapon', t.x + 2.4, t.z, 'awm', 1, t.lift);
    spawnLoot('vest', t.x, t.z - 2.6, undefined, 3, t.lift);
  });
  [
    [-20, 92],
    [338, 72],
    [-195, 58],
    [138, 78],
  ].forEach(([jx, jz]) => spawnLoot('jetpack', jx, jz));

  const weaponPool: WeaponId[] = ['m4a1', 'scar', 'ak47', 'groza', 'ump', 'mp40', 'm1887', 'awm', 'desert', 'g18'];
  BERMUDA2_POIS.forEach((poi) => {
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + rng() * 0.35;
      const dist = 4.5 + rng() * 24;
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

  // Scatter EP Mushrooms, gloo, and ammo along hills & roads
  for (let i = 0; i < 65; i++) {
    const ang = rng() * Math.PI * 2;
    const r = 40 + rng() * (BERMUDA2_ISLAND_RADIUS - 250);
    const mx = Math.cos(ang) * r;
    const mz = Math.sin(ang) * r;
    if (i % 2 === 0) {
      spawnLoot('mushroom', mx, mz, undefined, (i % 3) + 1);
    } else if (i % 3 === 0) {
      spawnLoot('gloo', mx, mz);
    } else {
      spawnLoot('ammo', mx, mz);
    }
  }

  const vendingMachines: VendingMachineEntity[] = [];
  const vendingSpots = [
    { name: 'Lojinha Pochinok', x: -34, z: 96, yaw: 0.4 },
    { name: 'Lojinha Usina', x: -8, z: -212, yaw: -0.5 },
    { name: 'Lojinha Aeroporto', x: 350, z: 82, yaw: 1.5 },
    { name: 'Lojinha Hangar', x: -205, z: 68, yaw: 0.2 },
    { name: 'Lojinha Peak', x: -182, z: 215, yaw: -0.8 },
    { name: 'Lojinha Fábrica', x: 152, z: 92, yaw: 2.1 },
  ];
  vendingSpots.forEach((vs, idx) => {
    const vy = bermuda2GroundHeightAt(vs.x, vs.z);
    if (vy <= OCEAN_LEVEL + 0.5) return;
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
      id: `vending_b2_${idx}`,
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
    waterLevel: OCEAN_LEVEL,
    treeObstacles,
    loots,
    barrels,
    vehicles,
    vendingMachines,
    oceanMesh,
    shootableMeshes,
  };
}
