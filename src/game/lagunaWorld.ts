import * as THREE from 'three';
import { createAnimatedWaterMaterial } from './waterShader';
import { LAGUNA_ISLAND_RADIUS, LAGUNA_POIS, WEAPONS } from './constants';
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
import { LootCategory, WeaponId } from './types';
import { createSeededRandom } from './rng';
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

export function lagunaGroundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);

  // Outer island drop into tropical sea
  const outerEdgeT = THREE.MathUtils.clamp((dist - (LAGUNA_ISLAND_RADIUS - 150)) / 180, 0, 1);

  // Natural lush terrain outside central lake
  let h =
    Math.sin(x * 0.0068) * Math.cos(z * 0.0065) * 6.2 +
    Math.cos(x * 0.015 + 0.7) * Math.sin(z * 0.013) * 2.6 +
    4.2;

  // Northern ridge near Templo do Sol Norte
  const northRidgeDist = Math.hypot(x, z + 380);
  h += Math.max(0, 8.5 * Math.exp(-Math.pow(northRidgeDist / 160, 2)));

  // Flatten POI pads cleanly (excluding central lake island handled below)
  for (const poi of LAGUNA_POIS) {
    if (poi.x === 0 && poi.z === 0) continue;
    const dPoi = Math.hypot(x - poi.x, z - poi.z);
    if (dPoi < 64) {
      const blend = THREE.MathUtils.smoothstep(dPoi, 28, 64);
      const padH =
        poi.name.includes('Templo do Sol') ? 11.2 : poi.name.includes('Marina') || poi.name.includes('Baía') ? 1.8 : 4.2;
      h = THREE.MathUtils.lerp(padH, h, blend);
    }
  }

  // Huge Swimmable Central Lake (radius ~260m) with Sacred Central Temple Island (radius ~42m)
  if (dist < 285) {
    if (dist < 32) {
      // Flat central temple island top
      h = 2.6;
    } else if (dist < 56) {
      // Island sandy shore sloping down into deep lake
      const shoreT = THREE.MathUtils.smoothstep(dist, 32, 56);
      h = THREE.MathUtils.lerp(2.6, -2.7, shoreT);
    } else if (dist < 215) {
      // Deep swimmable turquoise lake basin
      h = -2.7 + Math.sin(x * 0.03) * Math.cos(z * 0.03) * 0.35;
    } else {
      // Outer lake beach rising smoothly onto surrounding island
      const bankT = THREE.MathUtils.smoothstep(dist, 215, 285);
      h = THREE.MathUtils.lerp(-2.7, h, bankT);
    }
  }

  return THREE.MathUtils.lerp(h, -3.6, outerEdgeT * outerEdgeT);
}

export function buildLagunaWorld(maxAnisotropy: number, seed = 67890): WorldData {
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
  const concreteTex = createConcreteTexture(maxAnisotropy, '#e2e8f0');
  const darkConcreteTex = createConcreteTexture(maxAnisotropy, '#64748b');
  const woodTex = createCrateWoodTexture(maxAnisotropy);
  const metalTex = createMetalCorrugatedTexture(maxAnisotropy, '#0284c7');
  const roadTex = createRoadTexture(maxAnisotropy);

  // 1. Tropical Laguna Island Terrain Mesh
  const terrainSize = 2400;
  const segments = 156;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segments, segments);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const colDeepSand = new THREE.Color(0xc2b280);
  const colSand = new THREE.Color(0xfde68a);
  const colGrass = new THREE.Color(0x4d9e48);
  const colLush = new THREE.Color(0x2f7532);
  const colRock = new THREE.Color(0x64748b);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = lagunaGroundHeightAt(vx, vz);
    posAttr.setY(i, vy);

    if (vy < -0.5) {
      tmpCol.copy(colDeepSand);
    } else if (vy < 0.85) {
      tmpCol.copy(colSand);
    } else if (vy > 10.5) {
      tmpCol.copy(colRock);
    } else if (vy > 5.0) {
      tmpCol.copy(colLush);
    } else {
      const t = THREE.MathUtils.clamp((vy - 0.85) / 4.15, 0, 1);
      tmpCol.copy(colSand).lerp(colGrass, t);
    }
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMesh = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshStandardMaterial({
      map: grassTex,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
    })
  );
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  shootableMeshes.push(terrainMesh);

  // 2. Crystal Turquoise Animated Water Plane (covers both Central Swimmable Lake & Outer Ocean at y = 0.0)
  const waterLevel = 0.0;
  const oceanGeo = new THREE.PlaneGeometry(7600, 7600, 72, 72);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = createAnimatedWaterMaterial({
    color: 0x06b6d4,
    deepColor: 0x0e7490,
    foamColor: 0xecfeff,
    opacity: 0.85,
    roughness: 0.12,
    metalness: 0.4,
    waveScale: 0.075,
    waveSpeed: 1.05,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = waterLevel;
  oceanMesh.receiveShadow = true;
  group.add(oceanMesh);

  // 3. Lake Perimeter Highway Ring connecting POIs
  const addRoadSegment = (x1: number, z1: number, x2: number, z2: number, width = 10.5) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const steps = Math.max(5, Math.floor(len / 32));
    const stepLen = len / steps;

    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      const mx = THREE.MathUtils.lerp(x1, x2, (t0 + t1) / 2);
      const mz = THREE.MathUtils.lerp(z1, z2, (t0 + t1) / 2);
      const h0 = lagunaGroundHeightAt(THREE.MathUtils.lerp(x1, x2, t0), THREE.MathUtils.lerp(z1, z2, t0));
      const h1 = lagunaGroundHeightAt(THREE.MathUtils.lerp(x1, x2, t1), THREE.MathUtils.lerp(z1, z2, t1));
      if ((h0 + h1) * 0.5 < 0.2) continue;
      const pitch = Math.atan2(h1 - h0, stepLen);

      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.22, stepLen + 0.6),
        new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.82, metalness: 0.05 })
      );
      seg.position.set(mx, (h0 + h1) * 0.5 + 0.09, mz);
      seg.rotation.y = angle;
      seg.rotation.x = -pitch;
      seg.receiveShadow = true;
      group.add(seg);
    }
  };

  addRoadSegment(-40, 360, -165, 120);
  addRoadSegment(-165, 120, -390, -90);
  addRoadSegment(-390, -90, 0, -380);
  addRoadSegment(0, -380, 240, -210);
  addRoadSegment(240, -210, 420, 20);
  addRoadSegment(420, 20, 280, 220);
  addRoadSegment(280, 220, -40, 360);

  const wallMat = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.78 });
  const darkWallMat = new THREE.MeshStandardMaterial({ map: darkConcreteTex, roughness: 0.76 });
  const metalMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.45, metalness: 0.62 });
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.78, metalness: 0.04 });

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

  const buildHouse = (cx: number, cz: number, w = 11, d = 9, wallH = 3.8, accentHex = 0x0284c7) => {
    const gy = lagunaGroundHeightAt(cx, cz);
    if (gy < 0.4) return;
    const doorW = 2.8;
    const sideWallW = (w - doorW) / 2;

    const floor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.25, d + 0.4), darkWallMat);
    floor.position.set(cx, gy + 0.12, cz);
    floor.receiveShadow = true;
    group.add(floor);

    [-1, 1].forEach((dir) => {
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(sideWallW, wallH, 0.35), wallMat),
        cx - w / 2 + sideWallW / 2,
        gy + wallH / 2,
        cz + dir * (d / 2),
        sideWallW,
        wallH,
        0.35
      );
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(sideWallW, wallH, 0.35), wallMat),
        cx + w / 2 - sideWallW / 2,
        gy + wallH / 2,
        cz + dir * (d / 2),
        sideWallW,
        wallH,
        0.35
      );
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(0.35, wallH, d), wallMat),
        cx + dir * (w / 2),
        gy + wallH / 2,
        cz,
        0.35,
        wallH,
        d
      );
    });

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.3, 4),
      new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.62 })
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.set(cx, gy + wallH + 1.15, cz);
    roof.castShadow = true;
    group.add(roof);
    shootableMeshes.push(roof);
  };

  // 4. Grand Wooden Bridge across South Lake + Beachfront Marina Piers (all walkable!)
  {
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.35, 224), woodMat);
    bridge.position.set(0, 1.12, 146);
    bridge.receiveShadow = true;
    bridge.castShadow = true;
    group.add(bridge);
    shootableMeshes.push(bridge);
    walkableDecks.push({ minX: -2.9, maxX: 2.9, minZ: 34, maxZ: 258, topY: 1.3 });

    // Wooden pilings under the bridge
    for (let pz = 44; pz <= 250; pz += 22) {
      [-2.3, 2.3].forEach((px) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 3.8, 7), woodMat);
        post.position.set(px, -0.7, pz);
        group.add(post);
      });
    }

    // Marina das Pranchas Pier (-165, 120 -> reaching into lake toward center)
    const westPier = new THREE.Mesh(new THREE.BoxGeometry(36, 0.35, 7.2), woodMat);
    westPier.position.set(-158, 1.15, 114);
    westPier.receiveShadow = true;
    group.add(westPier);
    walkableDecks.push({ minX: -176, maxX: -140, minZ: 110.4, maxZ: 117.6, topY: 1.32 });
  }

  // 5. Two Grand Temples (Central Lake Oriental Temple & North Ancient Sun Temple)
  const addTemple = (cx: number, cz: number, theme: 'ancient' | 'oriental') => {
    const gy = lagunaGroundHeightAt(cx, cz);
    const temple = createTempleModel(theme);
    temple.position.set(cx, gy, cz);
    group.add(temple);
    shootableMeshes.push(temple);

    walkableDecks.push({ minX: cx - 9, maxX: cx + 9, minZ: cz - 9, maxZ: cz + 9, topY: gy + 1.2 });
    walkableDecks.push({ minX: cx - 7.25, maxX: cx + 7.25, minZ: cz - 7.25, maxZ: cz + 7.25, topY: gy + 2.3 });
    for (let s = 0; s < 5; s++) {
      const sz = cz + 9.6 - s * 0.72;
      walkableDecks.push({ minX: cx - 2.9, maxX: cx + 2.9, minZ: sz - 0.6, maxZ: sz + 0.6, topY: gy + 0.45 + s * 0.44 });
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
        minX: cx + px - 0.55,
        maxX: cx + px + 0.55,
        minZ: cz + pz - 0.55,
        maxZ: cz + pz + 0.55,
        maxY: gy + 8.0,
      });
    });
    colliders.push({ minX: cx - 1.2, maxX: cx + 1.2, minZ: cz - 1.2, maxZ: cz + 1.2, maxY: gy + 4.0 });
  };
  addTemple(0, 0, 'oriental');
  addTemple(0, -380, 'ancient');

  // Resort & Coastal Villa Structures at Laguna POIs
  buildHouse(-185, 138, 15, 11, 4.4, 0x06b6d4); // Marina
  buildHouse(-165, 162, 12, 9, 4.0, 0xf97316);
  buildHouse(240, -210, 18, 13, 4.8, 0xef4444); // Vila dos Supercarros
  buildHouse(264, -195, 13, 10, 4.2, 0xfacc15);
  buildHouse(280, 220, 15, 11, 4.4, 0x0284c7); // Baía dos Surfistas
  buildHouse(-40, 360, 16, 12, 4.4, 0xea580c); // Píer Sul & Rampas
  buildHouse(-390, -90, 14, 11, 4.2, 0x10b981); // Mirante Oeste
  buildHouse(420, 20, 16, 12, 4.4, 0x0ea5e9); // Costa Esmeralda

  // Cover containers near garages
  [
    [220, -225, true],
    [255, -230, false],
    [-25, 342, true],
    [400, 35, false],
  ].forEach(([cx, cz, red]) => {
    const gy = lagunaGroundHeightAt(cx as number, cz as number);
    registerBox(
      new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.0, 7.2), red ? new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55 }) : metalMat),
      cx as number,
      gy + 1.5,
      cz as number,
      3.4,
      3.0,
      7.2
    );
  });

  // 6. Stunt Ramps (including lakeside launch ramps over water!)
  const addRamp = (rx: number, rz: number, yaw: number, width = 8.4, length = 15, height = 4.6) => {
    const baseY = Math.max(0.15, lagunaGroundHeightAt(rx, rz));
    const rampMesh = createRampModel(width, length, height);
    rampMesh.position.set(rx, baseY, rz);
    rampMesh.rotation.y = yaw;
    group.add(rampMesh);
    shootableMeshes.push(rampMesh);
    ramps.push({ x: rx, z: rz, baseY, yaw, width, length, height });
  };
  [
    { x: -18, z: 270, yaw: Math.PI }, // Jump North from south shore across central lake!
    { x: 185, z: 180, yaw: -Math.PI * 0.75 }, // Launch into lake from East!
    { x: -215, z: -155, yaw: Math.PI * 0.25 }, // Jump NW lake shore!
    { x: 0, z: -272, yaw: 0 }, // Jump South into lake!
    { x: 225, z: -195, yaw: 1.0 }, // Vila dos Supercarros stunt ramp
    { x: -55, z: 330, yaw: 0.3 }, // Píer Sul ramp
    { x: -355, z: -70, yaw: 1.4 }, // Mirante Oeste
    { x: 385, z: 10, yaw: -1.5 }, // Costa Esmeralda
  ].forEach((r) => addRamp(r.x, r.z, r.yaw));

  // 7. Vehicles: Supercars, Surfboards (for Swimming & Surfing the Lake!), and Jeeps
  const supercarSpawns = [
    { x: 235, z: -195, yaw: 0.4, color: 0xef4444 },
    { x: 252, z: -218, yaw: -0.9, color: 0xfacc15 },
    { x: -22, z: 345, yaw: Math.PI, color: 0x06b6d4 },
    { x: -195, z: 118, yaw: 1.3, color: 0x2563eb },
    { x: 405, z: 12, yaw: -1.4, color: 0x10b981 },
    { x: -370, z: -85, yaw: 0.6, color: 0x9333ea },
  ];
  supercarSpawns.forEach((sc, idx) => {
    const sy = lagunaGroundHeightAt(sc.x, sc.z);
    const { group: vGroup, wheels } = createSupercarModel(sc.color);
    vGroup.position.set(sc.x, sy, sc.z);
    vGroup.rotation.y = sc.yaw;
    group.add(vGroup);
    vehicles.push({
      id: `supercar_lag_${idx}`,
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

  // 4 Super-Detailed Sport Motorcycles (Grau!) around Lagoa Paraíso roads
  [
    { x: 222, z: -182, yaw: 0.45, body: 0xef4444, accent: 0xfacc15 },
    { x: -12, z: 332, yaw: Math.PI, body: 0x22c55e, accent: 0x06b6d4 },
    { x: -182, z: 128, yaw: 1.25, body: 0x2563eb, accent: 0xf8fafc },
    { x: 392, z: 24, yaw: -1.3, body: 0x9333ea, accent: 0x22d3ee },
  ].forEach((m, idx) => {
    const sy = lagunaGroundHeightAt(m.x, m.z);
    const { group: vGroup, wheels, wheeliePivot, exhaustFlames } = createMotorcycleModel(m.body, m.accent);
    vGroup.position.set(m.x, sy, m.z);
    vGroup.rotation.y = m.yaw;
    group.add(vGroup);
    vehicles.push({
      id: `moto_lag_${idx}`,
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

  // 10 Surfboards ready at the lake water edge & beaches!
  const surfboardSpawns = [
    { x: -14, z: 235, yaw: Math.PI, color: 0x06b6d4 },
    { x: 14, z: 235, yaw: Math.PI, color: 0xf97316 },
    { x: -142, z: 110, yaw: Math.PI * 0.5, color: 0xfacc15 },
    { x: -142, z: 122, yaw: Math.PI * 0.5, color: 0x10b981 },
    { x: 175, z: 145, yaw: -Math.PI * 0.7, color: 0xef4444 },
    { x: 168, z: -145, yaw: -Math.PI * 0.3, color: 0xa855f7 },
    { x: -165, z: -145, yaw: Math.PI * 0.3, color: 0x38bdf8 },
    { x: 18, z: -232, yaw: 0, color: 0xf43f5e },
    { x: 28, z: 22, yaw: 0.4, color: 0x22d3ee }, // Central temple beach
    { x: -28, z: 22, yaw: -0.4, color: 0xfbbf24 },
  ];
  surfboardSpawns.forEach((sb, idx) => {
    const sy = Math.max(waterLevel + 0.02, lagunaGroundHeightAt(sb.x, sb.z));
    const { group: vGroup, wheels } = createSurfboardModel(sb.color);
    vGroup.position.set(sb.x, sy, sb.z);
    vGroup.rotation.y = sb.yaw;
    group.add(vGroup);
    vehicles.push({
      id: `surfboard_lag_${idx}`,
      kind: 'surfboard',
      vy: 0,
      x: sb.x,
      y: sy,
      z: sb.z,
      yaw: sb.yaw,
      speed: 0,
      hp: 280,
      maxHp: 280,
      driverId: null,
      seats: [null, null, null, null],
      group: vGroup,
      wheels,
    });
  });

  // 4 Tactical Jeeps
  [
    { x: 12, z: -348, yaw: 1.4 },
    { x: 295, z: 205, yaw: -1.1 },
    { x: -58, z: 375, yaw: 0.4 },
    { x: -378, z: -115, yaw: 2.0 },
  ].forEach((jp, idx) => {
    const jy = lagunaGroundHeightAt(jp.x, jp.z);
    const { group: vGroup, wheels } = createVehicleModel();
    vGroup.position.set(jp.x, jy, jp.z);
    vGroup.rotation.y = jp.yaw;
    group.add(vGroup);
    vehicles.push({
      id: `jeep_lag_${idx}`,
      kind: 'jeep',
      vy: 0,
      x: jp.x,
      y: jy,
      z: jp.z,
      yaw: jp.yaw,
      speed: 0,
      hp: 450,
      maxHp: 450,
      driverId: null,
      seats: [null, null, null, null],
      group: vGroup,
      wheels,
    });
  });

  // 8. Instanced Palm/Tropical Trees (~260 trees on dry land)
  const treeCount = 260;
  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.4, 4.8, 7);
  trunkGeo.translate(0, 2.4, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  trunkInst.castShadow = true;

  const crownGeo = new THREE.DodecahedronGeometry(2.5, 0);
  crownGeo.translate(0, 5.8, 0);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 });
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  crownInst.castShadow = true;

  const dummy = new THREE.Object3D();
  let placedTrees = 0;
  for (let i = 0; i < 1600 && placedTrees < treeCount; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 285 + rng() * (LAGUNA_ISLAND_RADIUS - 390);
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    const ty = lagunaGroundHeightAt(tx, tz);
    if (ty < 0.9) continue;
    if (LAGUNA_POIS.some((p) => Math.hypot(tx - p.x, tz - p.z) < 38)) continue;

    const sc = 0.9 + rng() * 0.5;
    dummy.position.set(tx, ty - 0.1, tz);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(placedTrees, dummy.matrix);
    crownInst.setMatrixAt(placedTrees, dummy.matrix);
    treeObstacles.push({ x: tx, z: tz, radius: 0.65 * sc });
    placedTrees++;
  }
  trunkInst.count = placedTrees;
  crownInst.count = placedTrees;
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  group.add(trunkInst, crownInst);

  // 9. Explosive Barrels
  LAGUNA_POIS.forEach((poi, idx) => {
    [
      [10, 10],
      [-10, -8],
    ].forEach(([ox, oz], j) => {
      const bx = poi.x + ox;
      const bz = poi.z + oz;
      const by = lagunaGroundHeightAt(bx, bz);
      if (by < 0.25) return;
      const mesh = createBarrelModel();
      mesh.position.set(bx, by, bz);
      group.add(mesh);
      barrels.push({
        id: `lag_barrel_${idx}_${j}`,
        x: bx,
        y: by,
        z: bz,
        hp: 60,
        exploded: false,
        mesh,
      });
    });
  });

  // 10. Loot Spawns (Weapons, Medkits, Jetpacks, Sacred Temple Gear)
  const spawnLoot = (category: LootCategory, x: number, z: number, weaponId?: WeaponId, level = 1, lift = 0) => {
    const base = lagunaGroundHeightAt(x, z);
    if (base < 0.1 && lift === 0) return;
    const y = base + lift;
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
      id: `lag_loot_${loots.length}`,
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

  // Sacred Temple Jetpacks & Legendaries
  [
    { x: 0, z: 0, lift: 2.35 },
    { x: 0, z: -380, lift: 2.35 },
  ].forEach((t) => {
    spawnLoot('jetpack', t.x - 2.6, t.z + 2.2, undefined, 1, t.lift);
    spawnLoot('weapon', t.x + 2.6, t.z + 2.2, 'awm', 1, t.lift);
    spawnLoot('weapon', t.x, t.z - 3.2, 'groza', 1, t.lift);
    spawnLoot('vest', t.x + 2.4, t.z - 2.2, undefined, 3, t.lift);
    spawnLoot('medkit', t.x - 2.4, t.z - 2.2, undefined, 1, t.lift);
  });

  // Extra lakeside Jetpacks
  [
    [-162, 114],
    [245, -200],
    [275, 212],
    [-38, 345],
    [405, 25],
    [-375, -80],
  ].forEach(([jx, jz]) => spawnLoot('jetpack', jx, jz));

  const weaponPool: WeaponId[] = ['m4a1', 'scar', 'ak47', 'groza', 'ump', 'mp40', 'm1887', 'awm', 'desert', 'g18'];
  LAGUNA_POIS.forEach((poi) => {
    if (poi.x === 0 && poi.z === 0) return;
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + rng() * 0.3;
      const dist = 6 + rng() * 24;
      const lx = poi.x + Math.cos(ang) * dist;
      const lz = poi.z + Math.sin(ang) * dist;
      if (i < 4) {
        spawnLoot('weapon', lx, lz, weaponPool[Math.floor(rng() * weaponPool.length)]);
      } else if (i === 4 || i === 5) {
        spawnLoot('medkit', lx, lz);
      } else if (i === 6) {
        spawnLoot('gloo', lx, lz);
      } else if (i === 7) {
        spawnLoot('vest', lx, lz, undefined, rng() > 0.6 ? 3 : 2);
      } else if (i === 8) {
        spawnLoot('helmet', lx, lz, undefined, rng() > 0.6 ? 3 : 2);
      } else if (i === 9) {
        spawnLoot('grenade', lx, lz);
      } else {
        spawnLoot('backpack', lx, lz, undefined, 2);
      }
    }
  });

  for (let i = 0; i < 55; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 285 + rng() * (LAGUNA_ISLAND_RADIUS - 390);
    const mx = Math.cos(ang) * rad;
    const mz = Math.sin(ang) * rad;
    spawnLoot(i % 2 === 0 ? 'mushroom' : 'ammo', mx, mz, undefined, (i % 3) + 1);
  }

  // 11. Lojinhas "Novo Futuro" across Laguna
  [
    { name: 'Lojinha Templo da Lagoa', x: 5.5, z: 12, yaw: 0 },
    { name: 'Lojinha Marina das Pranchas', x: -178, z: 126, yaw: 0.7 },
    { name: 'Lojinha Supercarros', x: 226, z: -202, yaw: -0.6 },
    { name: 'Lojinha Baía Surf', x: 266, z: 222, yaw: -2.0 },
    { name: 'Lojinha Píer Sul', x: -24, z: 352, yaw: 3.14 },
    { name: 'Lojinha Templo do Sol', x: 14, z: -368, yaw: 0.2 },
  ].forEach((vs, idx) => {
    const vy = lagunaGroundHeightAt(vs.x, vs.z);
    if (vy < 0.2) return;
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
      id: `vending_lag_${idx}`,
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
