import * as THREE from 'three';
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
import { createSeededRandom } from './rng';
import { DestructibleBuildingSystem } from './destructibleBuildings';
import { MegaTower100System } from './megaTower100';
import {
  createBarrelModel,
  createJetPlaneModel,
  createLootModel,
  createMotorcycleModel,
  createSupercarModel,
  createVehicleModel,
  createVendingMachineModel,
} from './models';
import { WeaponId } from './types';

function buildSnowPineTree(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d2e, roughness: 0.92, metalness: 0.02 });
  const needleMat = new THREE.MeshStandardMaterial({ color: rng() > 0.4 ? 0x14532d : 0x166534, roughness: 0.85, metalness: 0.02 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.9, metalness: 0.02 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 2.2, 7), trunkMat);
  trunk.position.y = 1.1;
  trunk.castShadow = true;
  const t1 = new THREE.Mesh(new THREE.ConeGeometry(2.2, 3.2, 7), needleMat);
  t1.position.y = 3.2;
  t1.castShadow = true;
  const t2 = new THREE.Mesh(new THREE.ConeGeometry(1.65, 2.7, 7), needleMat);
  t2.position.y = 5.0;
  t2.castShadow = true;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.55, 7), snowMat);
  cap.position.y = 6.5;
  g.add(trunk, t1, t2, cap);
  return g;
}

export const METROPOLE_RADIUS = 460;
export const RUINA_RADIUS = 380;
export const SANDBOX_RADIUS = 560;

export function metropoleGroundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const edgeStart = METROPOLE_RADIUS - 42;
  if (dist <= edgeStart) return 0;
  const t = THREE.MathUtils.clamp((dist - edgeStart) / 110, 0, 1);
  const wave = Math.sin(x * 0.03) * Math.cos(z * 0.03) * 4.5;
  return t * t * (34 + wave);
}

export function ruinaGroundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const edgeStart = RUINA_RADIUS - 38;
  if (dist <= edgeStart) {
    const centerFlat = THREE.MathUtils.smoothstep(dist, 75, 175);
    return centerFlat * (Math.sin(x * 0.022) * Math.cos(z * 0.02) * 1.15);
  }
  const t = THREE.MathUtils.clamp((dist - edgeStart) / 100, 0, 1);
  return t * t * (30 + Math.sin(x * 0.04) * 3.8);
}

export function sandboxGroundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const edgeStart = SANDBOX_RADIUS - 45;
  if (dist <= edgeStart) return 0;
  const t = THREE.MathUtils.clamp((dist - edgeStart) / 120, 0, 1);
  return t * t * (36 + Math.sin(x * 0.028) * Math.cos(z * 0.028) * 5.0);
}

function makeRoadTexture(isIndustrial: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = isIndustrial ? '#3f3f46' : '#1f2937';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 3, 3);
  }

  // Subtle dashed center stripes
  ctx.fillStyle = isIndustrial ? '#eab308' : '#e2e8f0';
  for (let y = 12; y < size; y += 52) {
    ctx.fillRect(size / 2 - 4, y, 8, 28);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function makeGroundTexture(isIndustrial: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = isIndustrial ? '#57534e' : '#334155';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1200; i++) {
    const shade = Math.random();
    ctx.fillStyle = isIndustrial
      ? shade > 0.65
        ? 'rgba(214,211,209,0.09)'
        : 'rgba(28,25,23,0.12)'
      : shade > 0.62
      ? 'rgba(226,232,240,0.12)'
      : 'rgba(15,23,42,0.12)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 4, 4);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  for (let g = 0; g <= size; g += 64) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(size, g);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function addStreetLamp(group: THREE.Group, x: number, y: number, z: number) {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.7 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 6.2, 6), poleMat);
  pole.position.set(x, y + 3.1, z);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.12), poleMat);
  arm.position.set(x + 0.65, y + 6.1, z);
  const bulb = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.14, 0.25),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  bulb.position.set(x + 1.25, y + 5.98, z);
  group.add(pole, arm, bulb);
}

function addCraneProp(group: THREE.Group, x: number, y: number, z: number, yaw: number) {
  const crane = new THREE.Group();
  crane.position.set(x, y, z);
  crane.rotation.y = yaw;
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.48, metalness: 0.52 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.75 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.4, 4.2), steelMat);
  base.position.y = 0.7;
  const mast = new THREE.Mesh(new THREE.BoxGeometry(1.2, 24, 1.2), yellowMat);
  mast.position.y = 12.7;
  const boom = new THREE.Mesh(new THREE.BoxGeometry(18, 1.1, 1.1), yellowMat);
  boom.position.set(6.5, 24.5, 0);
  const counter = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.0, 2.2), steelMat);
  counter.position.set(-3.2, 24.2, 0);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 9, 5), steelMat);
  cable.position.set(13.5, 20, 0);
  crane.add(base, mast, boom, counter, cable);
  group.add(crane);
}

function makeSkylineWindowTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, size, size);
  for (let y = 6; y < size - 4; y += 12) {
    for (let x = 6; x < size - 4; x += 14) {
      const lit = (x * 13 + y * 7) % 11 < 4;
      ctx.fillStyle = lit ? '#bae6fd' : '#0f172a';
      ctx.fillRect(x, y, 9, 7);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 6);
  tex.anisotropy = Math.min(4, maxAnisotropy);
  return tex;
}

/**
 * Renders 2,400+ surrounding skyscrapers across the horizon using only 2 InstancedMesh draw calls!
 */
function addSkylineMegacityInstanced(
  group: THREE.Group,
  rng: () => number,
  innerRadius: number,
  outerRadius: number,
  count: number,
  maxAnisotropy: number
) {
  const tex = makeSkylineWindowTexture(maxAnisotropy);
  const bGeo = new THREE.BoxGeometry(1, 1, 1);
  bGeo.translate(0, 0.5, 0);
  const bMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex,
    roughness: 0.62,
    metalness: 0.35,
  });
  const inst = new THREE.InstancedMesh(bGeo, bMat, count);

  const beaconCount = Math.floor(count * 0.25);
  const beaconGeo = new THREE.BoxGeometry(1.6, 1.6, 1.6);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const beaconInst = new THREE.InstancedMesh(beaconGeo, beaconMat, beaconCount);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const palette = [0x94a3b8, 0xcbd5e1, 0x64748b, 0x7dd3fc, 0x475569, 0xe2e8f0, 0x93c5fd, 0xfde68a];
  let bIdx = 0;

  for (let i = 0; i < count; i++) {
    const ang = rng() * Math.PI * 2;
    // Denser near inner rim, stretching deep into the horizon fog
    const t = Math.pow(rng(), 0.72);
    const dist = innerRadius + t * (outerRadius - innerRadius);
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;

    // Wide architectural variety: mid-rises up to colossal 300m super-skyscrapers!
    const w = 14 + rng() * 24;
    const d = 14 + rng() * 24;
    const tallRoll = rng();
    const h =
      tallRoll > 0.92
        ? 180 + rng() * 145
        : tallRoll > 0.65
        ? 95 + rng() * 95
        : 38 + rng() * 68;

    dummy.position.set(x, -2, z);
    dummy.rotation.set(0, Math.floor(rng() * 4) * (Math.PI / 2), 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);

    color.setHex(palette[Math.floor(rng() * palette.length)]);
    color.multiplyScalar(0.82 + rng() * 0.25);
    inst.setColorAt(i, color);

    if (bIdx < beaconCount && h > 95) {
      dummy.position.set(x, h - 1.2, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      beaconInst.setMatrixAt(bIdx++, dummy.matrix);
    }
  }
  beaconInst.count = bIdx;
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.frustumCulled = false;
  beaconInst.instanceMatrix.needsUpdate = true;
  beaconInst.frustumCulled = false;
  group.add(inst, beaconInst);
}

function populateCommonProps(
  rng: () => number,
  group: THREE.Group,
  getY: (x: number, z: number) => number,
  radius: number,
  barrels: BarrelEntity[],
  loots: LootEntity[],
  vehicles: VehicleEntity[],
  vendingMachines: VendingMachineEntity[],
  treeObstacles: TreeObstacle[],
  barrelSpots: Array<[number, number]>,
  vehicleSpots: Array<{ x: number; z: number; yaw: number; kind: 'jeep' | 'supercar' | 'motorcycle' }>
) {
  // Strategic explosive barrels near destructible pillars!
  barrelSpots.forEach(([bx, bz], i) => {
    const by = getY(bx, bz);
    const mesh = createBarrelModel();
    mesh.position.set(bx, by, bz);
    group.add(mesh);
    barrels.push({ id: `dbarrel_${i}`, x: bx, y: by, z: bz, hp: 35, exploded: false, mesh });
  });

  // Vehicles along main avenues
  vehicleSpots.forEach((vs, i) => {
    const vy = getY(vs.x, vs.z);
    const model =
      vs.kind === 'supercar'
        ? createSupercarModel(i % 2 === 0 ? 0xf97316 : 0x38bdf8)
        : vs.kind === 'motorcycle'
        ? createMotorcycleModel(0xef4444)
        : createVehicleModel();
    model.group.position.set(vs.x, vy, vs.z);
    model.group.rotation.y = vs.yaw;
    group.add(model.group);
    vehicles.push({
      id: `dveh_${i}`,
      kind: vs.kind,
      x: vs.x,
      y: vy,
      z: vs.z,
      yaw: vs.yaw,
      speed: 0,
      hp: vs.kind === 'supercar' ? 280 : vs.kind === 'motorcycle' ? 180 : 340,
      maxHp: vs.kind === 'supercar' ? 280 : vs.kind === 'motorcycle' ? 180 : 340,
      driverId: null,
      seats: [null, null, null, null],
      group: model.group,
      wheels: model.wheels,
      wheeliePivot: 'wheeliePivot' in model ? (model.wheeliePivot as THREE.Group) : undefined,
      exhaustFlames: 'exhaustFlames' in model ? (model.exhaustFlames as THREE.Mesh[]) : undefined,
    });
  });

  // Vending machines at key plazas
  const vmSpots: Array<[number, number, number]> = [
    [22, 22, -Math.PI * 0.75],
    [-22, -22, Math.PI * 0.25],
    [0, 96, Math.PI],
  ];
  vmSpots.forEach(([vx, vz, yaw], i) => {
    const vy = getY(vx, vz);
    const vmMesh = createVendingMachineModel();
    vmMesh.position.set(vx, vy, vz);
    vmMesh.rotation.y = yaw;
    group.add(vmMesh);
    vendingMachines.push({ id: `dvm_${i}`, name: `Lojinha C4 #${i + 1}`, x: vx, y: vy, z: vz, yaw, mesh: vmMesh });
  });

  // Generous explosives & weapons loot scattered around plazas & alleys
  const weaponPool: WeaponId[] = ['m4a1', 'scar', 'ak47', 'groza', 'ump', 'mp40', 'm1887', 'awm'];
  for (let i = 0; i < 68; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 16 + rng() * (radius - 68);
    const lx = Math.cos(ang) * dist;
    const lz = Math.sin(ang) * dist;
    const ly = getY(lx, lz);
    const roll = rng();
    if (roll < 0.34) {
      const wid = weaponPool[Math.floor(rng() * weaponPool.length)];
      const mesh = createLootModel('weapon', wid);
      mesh.position.set(lx, ly + 0.15, lz);
      group.add(mesh);
      loots.push({
        id: `dloot_w_${i}`,
        category: 'weapon',
        weaponId: wid,
        level: 1,
        amount: 1,
        label: wid.toUpperCase(),
        x: lx,
        y: ly,
        z: lz,
        collected: false,
        mesh,
      });
    } else if (roll < 0.62) {
      const mesh = createLootModel('grenade');
      mesh.position.set(lx, ly + 0.15, lz);
      group.add(mesh);
      loots.push({
        id: `dloot_g_${i}`,
        category: 'grenade',
        level: 1,
        amount: 2,
        label: 'Granada + C4',
        x: lx,
        y: ly,
        z: lz,
        collected: false,
        mesh,
      });
    } else if (roll < 0.8) {
      const mesh = createLootModel('medkit');
      mesh.position.set(lx, ly + 0.15, lz);
      group.add(mesh);
      loots.push({
        id: `dloot_m_${i}`,
        category: 'medkit',
        level: 1,
        amount: 1,
        label: 'Kit Médico',
        x: lx,
        y: ly,
        z: lz,
        collected: false,
        mesh,
      });
    } else {
      const mesh = createLootModel('gloo');
      mesh.position.set(lx, ly + 0.15, lz);
      group.add(mesh);
      loots.push({
        id: `dloot_gl_${i}`,
        category: 'gloo',
        level: 1,
        amount: 2,
        label: 'Parede de Gel',
        x: lx,
        y: ly,
        z: lz,
        collected: false,
        mesh,
      });
    }
  }

  // Snow-dusted pine trees lining the outer perimeter hills
  for (let i = 0; i < 42; i++) {
    const ang = (i / 42) * Math.PI * 2 + (rng() - 0.5) * 0.08;
    const rad = radius - 42 + (rng() - 0.5) * 26;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    const ty = getY(tx, tz);
    const tree = buildSnowPineTree(rng);
    const sc = 0.95 + rng() * 0.55;
    tree.scale.setScalar(sc);
    tree.position.set(tx, ty, tz);
    group.add(tree);
    treeObstacles.push({ x: tx, z: tz, radius: 0.75 * sc });
  }
}

export function buildMetropoleWorld(maxAnisotropy: number, seed = 2026): WorldData {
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

  const destructibleSystem = new DestructibleBuildingSystem(maxAnisotropy);
  destructibleSystem.bindWorldArrays(colliders, walkableDecks, shootableMeshes);

  // Expanded terrain plateau with natural surrounding snow-rimmed ridge
  const terrainGeo = new THREE.PlaneGeometry(1240, 1240, 74, 74);
  terrainGeo.rotateX(-Math.PI / 2);
  const pos = terrainGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    pos.setY(i, metropoleGroundHeightAt(vx, vz));
  }
  terrainGeo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({
    map: makeGroundTexture(false, maxAnisotropy),
    roughness: 0.9,
    metalness: 0.05,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  group.add(terrain);

  // Wide cross-axis asphalt avenues
  const roadTex = makeRoadTexture(false, maxAnisotropy);
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.72, metalness: 0.08, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const roadNS = new THREE.Mesh(new THREE.PlaneGeometry(28, METROPOLE_RADIUS * 1.92), roadMat);
  roadNS.rotation.x = -Math.PI / 2;
  roadNS.position.y = 0.04;
  roadNS.receiveShadow = true;
  const roadEW = new THREE.Mesh(new THREE.PlaneGeometry(METROPOLE_RADIUS * 1.92, 28), roadMat);
  roadEW.rotation.x = -Math.PI / 2;
  roadEW.position.y = 0.045;
  roadEW.receiveShadow = true;
  group.add(roadNS, roadEW);

  // Street lamps along main boulevard
  for (let d = -320; d <= 320; d += 80) {
    if (Math.abs(d) < 35) continue;
    addStreetLamp(group, -15.5, 0, d);
    addStreetLamp(group, 15.5, 0, d);
    addStreetLamp(group, d, 0, -15.5);
  }

  // Hero Destructible SUPER-TALL Skyscrapers & City Blocks with generous space for toppling!
  const cityLayout: Array<{ name: string; x: number; z: number; w: number; d: number; floors: number; fh: number; style: 'tower' | 'apartment' | 'warehouse'; color: number; accent: number }> = [
    // Centerpiece Super-Tall Skyline Towers (10–14 stories!)
    { name: 'Arranha-Céu Alfa', x: -46, z: -56, w: 18, d: 16, floors: 14, fh: 4.1, style: 'tower', color: 0xe2e8f0, accent: 0x0ea5e9 },
    { name: 'Arranha-Céu Beta', x: 46, z: -56, w: 18, d: 16, floors: 11, fh: 4.1, style: 'tower', color: 0xcbd5e1, accent: 0xf97316 },
    { name: 'Torre Plaza Sul', x: -48, z: 62, w: 17, d: 15, floors: 9, fh: 4.0, style: 'tower', color: 0xfde68a, accent: 0xef4444 },
    { name: 'Torre Comercial Sul', x: 52, z: 64, w: 17, d: 15, floors: 10, fh: 4.0, style: 'tower', color: 0xbfdbfe, accent: 0x3b82f6 },
    // North Avenue High-Rises
    { name: 'Torre Norte 1', x: -62, z: -158, w: 18, d: 15, floors: 12, fh: 4.0, style: 'tower', color: 0xdbeafe, accent: 0x2563eb },
    { name: 'Torre Norte 2', x: 62, z: -158, w: 18, d: 15, floors: 10, fh: 4.0, style: 'tower', color: 0xe2e8f0, accent: 0x06b6d4 },
    { name: 'Super Torre Norte', x: 0, z: -245, w: 20, d: 16, floors: 15, fh: 4.2, style: 'tower', color: 0xf1f5f9, accent: 0xf59e0b },
    // Residential West Block
    { name: 'Residencial Oeste A', x: -165, z: -65, w: 16, d: 14, floors: 7, fh: 3.9, style: 'apartment', color: 0xfed7aa, accent: 0xea580c },
    { name: 'Residencial Oeste B', x: -248, z: -65, w: 16, d: 14, floors: 9, fh: 3.9, style: 'tower', color: 0xe2e8f0, accent: 0x10b981 },
    { name: 'Condomínio Oeste Sul', x: -175, z: 88, w: 17, d: 14, floors: 6, fh: 3.9, style: 'apartment', color: 0xfecaca, accent: 0xdc2626 },
    { name: 'Torre Mirante Oeste', x: -265, z: 165, w: 16, d: 15, floors: 11, fh: 4.0, style: 'tower', color: 0xcbd5e1, accent: 0x8b5cf6 },
    // Commercial East Block
    { name: 'Centro Leste A', x: 165, z: -72, w: 17, d: 15, floors: 10, fh: 4.0, style: 'tower', color: 0xcbd5e1, accent: 0x14b8a6 },
    { name: 'Centro Leste B', x: 255, z: -72, w: 16, d: 14, floors: 8, fh: 4.0, style: 'apartment', color: 0xfef3c7, accent: 0xf59e0b },
    { name: 'Galpão Logístico Leste', x: 175, z: 92, w: 20, d: 15, floors: 3, fh: 4.6, style: 'warehouse', color: 0xd97706, accent: 0x475569 },
    { name: 'Torre Solar Leste', x: 265, z: 185, w: 16, d: 15, floors: 13, fh: 4.0, style: 'tower', color: 0xe0f2fe, accent: 0x0284c7 },
    // South District
    { name: 'Galeria Sul A', x: -78, z: 188, w: 16, d: 14, floors: 8, fh: 4.0, style: 'tower', color: 0xe2e8f0, accent: 0xf43f5e },
    { name: 'Galeria Sul B', x: 78, z: 188, w: 16, d: 14, floors: 9, fh: 4.0, style: 'tower', color: 0xd1fae5, accent: 0x059669 },
    { name: 'Mercado Sul Central', x: 0, z: 278, w: 22, d: 14, floors: 3, fh: 4.5, style: 'warehouse', color: 0xc2410c, accent: 0xf59e0b },
  ];

  const barrelSpots: Array<[number, number]> = [];
  cityLayout.forEach((b, idx) => {
    destructibleSystem.addBuilding({
      id: `metro_b${idx}`,
      name: b.name,
      x: b.x,
      z: b.z,
      baseY: 0,
      width: b.w,
      depth: b.d,
      floors: b.floors,
      floorHeight: b.fh,
      style: b.style,
      wallColor: b.color,
      accentColor: b.accent,
      snowy: true,
    });
    // Place an explosive red barrel right beside a ground-floor load-bearing corner!
    barrelSpots.push([b.x - b.w * 0.42, b.z + b.d * 0.52 + 1.2]);
  });

  // Subtle decorative ramps so players can launch cars/jump onto side plazas
  ramps.push({ x: -8, z: 68, baseY: 0, yaw: 0, width: 4.2, length: 8.5, height: 2.3 });
  const rampMesh = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.35, 8.8),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.6, metalness: 0.35 })
  );
  rampMesh.position.set(-8, 1.15, 68);
  rampMesh.rotation.x = Math.atan2(2.3, 8.5);
  group.add(rampMesh);

  addCraneProp(group, 68, 0, -108, 0.4);
  addCraneProp(group, -82, 0, 128, -1.2);

  populateCommonProps(
    rng,
    group,
    metropoleGroundHeightAt,
    METROPOLE_RADIUS,
    barrels,
    loots,
    vehicles,
    vendingMachines,
    treeObstacles,
    barrelSpots,
    [
      { x: 4, z: 12, yaw: 0, kind: 'supercar' },
      { x: -5, z: -55, yaw: Math.PI, kind: 'jeep' },
      { x: 58, z: 4, yaw: Math.PI / 2, kind: 'motorcycle' },
      { x: -64, z: -4, yaw: -Math.PI / 2, kind: 'supercar' },
      { x: 4, z: 118, yaw: 0, kind: 'jeep' },
    ]
  );

  // Mount the 100-STORY MEGA TOWER at North End of Metropole + 2,200 instanced megacity skyscrapers!
  const megaTower = new MegaTower100System(0, 0.1, -308, maxAnisotropy);
  megaTower.bindWorldArrays(colliders, ramps, walkableDecks);
  group.add(megaTower.group);
  addSkylineMegacityInstanced(group, rng, METROPOLE_RADIUS + 42, METROPOLE_RADIUS + 760, 2200, maxAnisotropy);

  group.add(destructibleSystem.group);

  // Dummy submerged ocean plane (required by WorldData)
  const oceanMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  oceanMesh.position.y = -999;
  group.add(oceanMesh);

  return {
    group,
    colliders,
    ramps,
    walkableDecks,
    waterLevel: -999,
    treeObstacles,
    loots,
    barrels,
    vehicles,
    vendingMachines,
    oceanMesh,
    shootableMeshes,
    destructibleSystem,
    megaTower,
  };
}

export function buildRuinaWorld(maxAnisotropy: number, seed = 4040): WorldData {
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

  const destructibleSystem = new DestructibleBuildingSystem(maxAnisotropy);
  destructibleSystem.bindWorldArrays(colliders, walkableDecks, shootableMeshes);

  const terrainGeo = new THREE.PlaneGeometry(1040, 1040, 68, 68);
  terrainGeo.rotateX(-Math.PI / 2);
  const pos = terrainGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    pos.setY(i, ruinaGroundHeightAt(vx, vz));
  }
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshStandardMaterial({
      map: makeGroundTexture(true, maxAnisotropy),
      roughness: 0.94,
      metalness: 0.04,
    })
  );
  terrain.receiveShadow = true;
  group.add(terrain);

  // Industrial haul road
  const roadMat = new THREE.MeshStandardMaterial({
    map: makeRoadTexture(true, maxAnisotropy),
    roughness: 0.78,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const haulRoad = new THREE.Mesh(new THREE.PlaneGeometry(26, RUINA_RADIUS * 1.9), roadMat);
  haulRoad.rotation.x = -Math.PI / 2;
  haulRoad.position.y = 0.04;
  group.add(haulRoad);

  const siteLayout: Array<{ name: string; x: number; z: number; w: number; d: number; floors: number; fh: number; style: 'tower' | 'warehouse' | 'bunker' | 'watchtower'; color: number; accent: number }> = [
    // Massive Central Reactor Factory Hall
    { name: 'Usina Central', x: 0, z: 0, w: 22, d: 17, floors: 6, fh: 4.3, style: 'warehouse', color: 0xb45309, accent: 0xef4444 },
    // Flanking Bunkers & Warehouses
    { name: 'Galpão Norte A', x: -58, z: -88, w: 18, d: 14, floors: 3, fh: 4.6, style: 'warehouse', color: 0x9a3412, accent: 0xf59e0b },
    { name: 'Galpão Norte B', x: 58, z: -88, w: 18, d: 14, floors: 3, fh: 4.6, style: 'warehouse', color: 0x78350f, accent: 0xfacc15 },
    { name: 'Torre de Controle', x: 0, z: -158, w: 16, d: 15, floors: 10, fh: 4.1, style: 'tower', color: 0x94a3b8, accent: 0xf97316 },
    // West Industrial Wing
    { name: 'Bunker Oeste 1', x: -120, z: -32, w: 15, d: 12, floors: 3, fh: 3.9, style: 'bunker', color: 0x64748b, accent: 0xeab308 },
    { name: 'Galpão A (Oeste)', x: -185, z: -36, w: 20, d: 15, floors: 4, fh: 4.3, style: 'warehouse', color: 0x991b1b, accent: 0xf59e0b },
    { name: 'Torre de Vigia Oeste', x: -145, z: 88, w: 10, d: 10, floors: 8, fh: 4.0, style: 'watchtower', color: 0x475569, accent: 0xef4444 },
    { name: 'Depósito Oeste Sul', x: -155, z: 165, w: 16, d: 14, floors: 5, fh: 4.0, style: 'bunker', color: 0x71717a, accent: 0xf97316 },
    // East Loading Dock
    { name: 'Bunker Leste 1', x: 120, z: -30, w: 15, d: 12, floors: 3, fh: 3.9, style: 'bunker', color: 0x64748b, accent: 0x38bdf8 },
    { name: 'Doca de Carga', x: 185, z: -34, w: 20, d: 15, floors: 4, fh: 4.3, style: 'warehouse', color: 0xc2410c, accent: 0xfacc15 },
    { name: 'Torre de Vigia Leste', x: 148, z: 88, w: 10, d: 10, floors: 8, fh: 4.0, style: 'watchtower', color: 0x475569, accent: 0xf59e0b },
    { name: 'Silo Leste Alto', x: 152, z: 168, w: 16, d: 16, floors: 9, fh: 4.0, style: 'tower', color: 0x94a3b8, accent: 0xef4444 },
    // South Fortress Bunkers
    { name: 'Bunker Sul A', x: -56, z: 118, w: 16, d: 12, floors: 3, fh: 3.9, style: 'bunker', color: 0x57534e, accent: 0xf59e0b },
    { name: 'Bunker Sul B', x: 56, z: 118, w: 16, d: 12, floors: 3, fh: 3.9, style: 'bunker', color: 0x57534e, accent: 0xf59e0b },
    { name: 'Fortaleza Sul', x: 0, z: 198, w: 20, d: 15, floors: 9, fh: 4.1, style: 'tower', color: 0x64748b, accent: 0xea580c },
    { name: 'Torre Vigia Norte', x: -115, z: -158, w: 10, d: 10, floors: 8, fh: 4.0, style: 'watchtower', color: 0x334155, accent: 0xef4444 },
  ];

  const barrelSpots: Array<[number, number]> = [];
  siteLayout.forEach((b, idx) => {
    destructibleSystem.addBuilding({
      id: `ruina_b${idx}`,
      name: b.name,
      x: b.x,
      z: b.z,
      baseY: ruinaGroundHeightAt(b.x, b.z),
      width: b.w,
      depth: b.d,
      floors: b.floors,
      floorHeight: b.fh,
      style: b.style,
      wallColor: b.color,
      accentColor: b.accent,
      snowy: false,
    });
    // Double barrels right beside load-bearing pillars for massive chain demolitions!
    barrelSpots.push([b.x - b.w * 0.44, b.z + b.d * 0.54 + 1.0]);
    if (idx % 2 === 0) barrelSpots.push([b.x + b.w * 0.44, b.z - b.d * 0.54 - 1.0]);
  });

  addCraneProp(group, -58, 0, -24, 0.8);
  addCraneProp(group, 62, 0, 32, -2.1);

  populateCommonProps(
    rng,
    group,
    ruinaGroundHeightAt,
    RUINA_RADIUS,
    barrels,
    loots,
    vehicles,
    vendingMachines,
    treeObstacles,
    barrelSpots,
    [
      { x: 0, z: 32, yaw: 0, kind: 'jeep' },
      { x: 18, z: -34, yaw: Math.PI, kind: 'motorcycle' },
      { x: -46, z: 22, yaw: Math.PI / 2, kind: 'supercar' },
      { x: 52, z: -64, yaw: -Math.PI / 2, kind: 'jeep' },
    ]
  );

  group.add(destructibleSystem.group);

  const oceanMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  oceanMesh.position.y = -999;
  group.add(oceanMesh);

  return {
    group,
    colliders,
    ramps,
    walkableDecks,
    waterLevel: -999,
    treeObstacles,
    loots,
    barrels,
    vehicles,
    vendingMachines,
    oceanMesh,
    shootableMeshes,
    destructibleSystem,
  };
}

export function buildSandboxWorld(maxAnisotropy: number, seed = 7777): WorldData {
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

  const destructibleSystem = new DestructibleBuildingSystem(maxAnisotropy);
  destructibleSystem.bindWorldArrays(colliders, walkableDecks, shootableMeshes);

  // MASSIVE open test plateau (1480x1480) with clean concrete grid & wide boulevards
  const terrainGeo = new THREE.PlaneGeometry(1480, 1480, 76, 76);
  terrainGeo.rotateX(-Math.PI / 2);
  const pos = terrainGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    pos.setY(i, sandboxGroundHeightAt(vx, vz));
  }
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshStandardMaterial({
      map: makeGroundTexture(false, maxAnisotropy),
      color: 0xcbd5e1,
      roughness: 0.9,
      metalness: 0.06,
    })
  );
  terrain.receiveShadow = true;
  group.add(terrain);

  // Grand cross-axis boulevards + ring highway
  const roadMat = new THREE.MeshStandardMaterial({
    map: makeRoadTexture(false, maxAnisotropy),
    roughness: 0.72,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roadNS = new THREE.Mesh(new THREE.PlaneGeometry(32, SANDBOX_RADIUS * 1.92), roadMat);
  roadNS.rotation.x = -Math.PI / 2;
  roadNS.position.y = 0.04;
  const roadEW = new THREE.Mesh(new THREE.PlaneGeometry(SANDBOX_RADIUS * 1.92, 32), roadMat);
  roadEW.rotation.x = -Math.PI / 2;
  roadEW.position.y = 0.045;
  group.add(roadNS, roadEW);

  // Giant Sandbox Demolition Skyline (24 huge spaced-out buildings up to 18 stories!)
  const sandboxLayout: Array<{
    name: string;
    x: number;
    z: number;
    w: number;
    d: number;
    floors: number;
    fh: number;
    style: 'tower' | 'apartment' | 'warehouse' | 'bunker' | 'watchtower';
    color: number;
    accent: number;
  }> = [
    // Flanked SUPER-TALL Destructible Skyscrapers (up to 28 stories!) framing the 100-story Mega Tower!
    { name: 'Arranha-Céu Alfa 28F', x: -58, z: -92, w: 20, d: 18, floors: 28, fh: 4.2, style: 'tower', color: 0xf8fafc, accent: 0xef4444 },
    { name: 'Arranha-Céu Azul', x: -124, z: -78, w: 18, d: 16, floors: 22, fh: 4.1, style: 'tower', color: 0xe0f2fe, accent: 0x0284c7 },
    { name: 'Arranha-Céu Laranja', x: 118, z: -78, w: 18, d: 16, floors: 24, fh: 4.1, style: 'tower', color: 0xffedd5, accent: 0xf97316 },
    { name: 'Torre Esmeralda', x: -118, z: 92, w: 18, d: 16, floors: 18, fh: 4.0, style: 'tower', color: 0xd1fae5, accent: 0x10b981 },
    { name: 'Torre Solar', x: 118, z: 92, w: 18, d: 16, floors: 20, fh: 4.0, style: 'tower', color: 0xfef3c7, accent: 0xf59e0b },
    // North Skyline Row
    { name: 'Mega Norte Oeste', x: -195, z: -225, w: 20, d: 16, floors: 15, fh: 4.1, style: 'tower', color: 0xdbeafe, accent: 0x2563eb },
    { name: 'Mega Norte Centro', x: 0, z: -265, w: 22, d: 16, floors: 16, fh: 4.2, style: 'tower', color: 0xe2e8f0, accent: 0x8b5cf6 },
    { name: 'Mega Norte Leste', x: 195, z: -225, w: 20, d: 16, floors: 12, fh: 4.1, style: 'tower', color: 0xfecdd3, accent: 0xe11d48 },
    // West Demolition District
    { name: 'Torre Oeste 1', x: -255, z: -92, w: 18, d: 16, floors: 11, fh: 4.0, style: 'tower', color: 0xcbd5e1, accent: 0x06b6d4 },
    { name: 'Residencial Oeste Mega', x: -265, z: 45, w: 18, d: 15, floors: 8, fh: 3.9, style: 'apartment', color: 0xfed7aa, accent: 0xea580c },
    { name: 'Galpão Industrial A', x: -235, z: 188, w: 22, d: 15, floors: 4, fh: 4.6, style: 'warehouse', color: 0xc2410c, accent: 0xfacc15 },
    { name: 'Torre de Vigia Oeste', x: -355, z: -18, w: 10, d: 10, floors: 10, fh: 4.0, style: 'watchtower', color: 0x475569, accent: 0xef4444 },
    { name: 'Super Bloco Oeste', x: -365, z: 135, w: 20, d: 16, floors: 13, fh: 4.1, style: 'tower', color: 0xf1f5f9, accent: 0x6366f1 },
    // East Demolition District
    { name: 'Torre Leste 1', x: 255, z: -92, w: 18, d: 16, floors: 12, fh: 4.0, style: 'tower', color: 0xcbd5e1, accent: 0x14b8a6 },
    { name: 'Apartamentos Leste', x: 265, z: 45, w: 18, d: 15, floors: 9, fh: 3.9, style: 'apartment', color: 0xfef08a, accent: 0xd97706 },
    { name: 'Galpão Industrial B', x: 235, z: 188, w: 22, d: 15, floors: 4, fh: 4.6, style: 'warehouse', color: 0x9a3412, accent: 0xf59e0b },
    { name: 'Torre de Vigia Leste', x: 355, z: -18, w: 10, d: 10, floors: 10, fh: 4.0, style: 'watchtower', color: 0x475569, accent: 0xf59e0b },
    { name: 'Super Bloco Leste', x: 365, z: 135, w: 20, d: 16, floors: 14, fh: 4.1, style: 'tower', color: 0xe0f2fe, accent: 0x0ea5e9 },
    // South Twin Towers & Fortress
    { name: 'Torre Gêmea Sul A', x: -58, z: 228, w: 18, d: 16, floors: 15, fh: 4.1, style: 'tower', color: 0xe2e8f0, accent: 0xef4444 },
    { name: 'Torre Gêmea Sul B', x: 58, z: 228, w: 18, d: 16, floors: 15, fh: 4.1, style: 'tower', color: 0xe2e8f0, accent: 0x3b82f6 },
    { name: 'Bunker Teste Norte', x: -95, z: -195, w: 16, d: 14, floors: 3, fh: 4.0, style: 'bunker', color: 0x64748b, accent: 0xeab308 },
    { name: 'Bunker Teste Leste', x: 95, z: -195, w: 16, d: 14, floors: 3, fh: 4.0, style: 'bunker', color: 0x64748b, accent: 0x22c55e },
    { name: 'Mega Torre Sul', x: 0, z: 365, w: 22, d: 18, floors: 16, fh: 4.2, style: 'tower', color: 0xf8fafc, accent: 0xf97316 },
    { name: 'Complexo Sul Oeste', x: -165, z: 345, w: 18, d: 15, floors: 10, fh: 4.0, style: 'tower', color: 0xd1fae5, accent: 0x059669 },
  ];

  const barrelSpots: Array<[number, number]> = [];
  sandboxLayout.forEach((b, idx) => {
    destructibleSystem.addBuilding({
      id: `sb_b${idx}`,
      name: b.name,
      x: b.x,
      z: b.z,
      baseY: 0,
      width: b.w,
      depth: b.d,
      floors: b.floors,
      floorHeight: b.fh,
      style: b.style,
      wallColor: b.color,
      accentColor: b.accent,
      snowy: false,
    });
    // Place clusters of red barrels near one side's columns to make demolition super fun!
    barrelSpots.push([b.x - b.w * 0.45, b.z + b.d * 0.56 + 1.2]);
    if (idx % 2 === 0) barrelSpots.push([b.x + b.w * 0.45, b.z + b.d * 0.56 + 1.2]);
  });

  // Grand boulevard cranes for industrial skyline scale
  addCraneProp(group, -155, 0, -165, 0.6);
  addCraneProp(group, 155, 0, -165, -0.8);
  addCraneProp(group, 165, 0, 295, 2.2);
  addCraneProp(group, -165, 0, 295, -2.2);

  // Fun launch ramps right along the open demolition plaza
  ramps.push({ x: -24, z: 48, baseY: 0, yaw: 0, width: 5.5, length: 10, height: 3.0 });
  const rMesh = new THREE.Mesh(
    new THREE.BoxGeometry(5.5, 0.4, 10.4),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55, metalness: 0.35 })
  );
  rMesh.position.set(-24, 1.5, 48);
  rMesh.rotation.x = Math.atan2(3.0, 10);
  group.add(rMesh);

  // Spawn 3 Flyable Fighter Jets in Sandbox mode on a marked runway apron
  const runwayStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 120),
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.85,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    })
  );
  runwayStrip.rotation.x = -Math.PI / 2;
  runwayStrip.position.set(-48, 0.055, -20);
  group.add(runwayStrip);
  for (let d = -70; d <= 30; d += 14) {
    const dash = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 6.5),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, polygonOffset: true, polygonOffsetFactor: -2 })
    );
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(-48, 0.065, d);
    group.add(dash);
  }

  const jetSpawns: Array<{ x: number; z: number; yaw: number; body: number; accent: number }> = [
    { x: -24, z: -26, yaw: 0.18, body: 0x475569, accent: 0xf59e0b }, // Tactical Slate / Amber
    { x: 24, z: -26, yaw: -0.18, body: 0x991b1b, accent: 0xfacc15 }, // Crimson Stunt Jet
    { x: -48, z: -12, yaw: 0, body: 0x1e3a8a, accent: 0x38bdf8 },    // Airforce Blue / Cyan
  ];
  jetSpawns.forEach((js, idx) => {
    const jetModel = createJetPlaneModel(js.body, js.accent);
    jetModel.group.position.set(js.x, 0, js.z);
    jetModel.group.rotation.y = js.yaw;
    group.add(jetModel.group);
    vehicles.push({
      id: `sandbox_plane_${idx}`,
      kind: 'plane',
      x: js.x,
      y: 0,
      z: js.z,
      yaw: js.yaw,
      speed: 0,
      hp: 600,
      maxHp: 600,
      group: jetModel.group,
      wheels: jetModel.wheels,
      driverId: null,
      seats: [null, null, null, null],
      propellers: jetModel.propellers,
      exhaustFlames: jetModel.exhaustFlames,
    });
  });

  populateCommonProps(
    rng,
    group,
    sandboxGroundHeightAt,
    SANDBOX_RADIUS,
    barrels,
    loots,
    vehicles,
    vendingMachines,
    treeObstacles,
    barrelSpots,
    [
      { x: 10, z: 10, yaw: Math.PI, kind: 'supercar' },
      { x: -12, z: 10, yaw: 0, kind: 'motorcycle' },
      { x: 26, z: -12, yaw: -Math.PI / 2, kind: 'jeep' },
      { x: -32, z: -24, yaw: Math.PI / 2, kind: 'supercar' },
      { x: 8, z: 145, yaw: 0, kind: 'motorcycle' },
      { x: -155, z: 12, yaw: 0, kind: 'jeep' },
      { x: 155, z: 12, yaw: Math.PI, kind: 'supercar' },
    ]
  );

  // Mount the playable 100-STORY MEGA TOWER straight ahead of spawn + 2,600+ instanced megacity skyscrapers!
  const megaTower = new MegaTower100System(0, 0.1, -86, maxAnisotropy);
  megaTower.bindWorldArrays(colliders, ramps, walkableDecks);
  group.add(megaTower.group);
  addSkylineMegacityInstanced(group, rng, SANDBOX_RADIUS + 46, SANDBOX_RADIUS + 880, 2600, maxAnisotropy);

  group.add(destructibleSystem.group);

  const oceanMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  oceanMesh.position.y = -999;
  group.add(oceanMesh);

  return {
    group,
    colliders,
    ramps,
    walkableDecks,
    waterLevel: -999,
    treeObstacles,
    loots,
    barrels,
    vehicles,
    vendingMachines,
    oceanMesh,
    shootableMeshes,
    destructibleSystem,
    megaTower,
  };
}
