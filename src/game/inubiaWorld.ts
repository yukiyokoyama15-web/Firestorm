import * as THREE from 'three';
import { INUBIA_POIS, WEAPONS } from './constants';
import {
  createBarrelModel,
  createLootModel,
  createMotorcycleModel,
  createRampModel,
  createSupercarModel,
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

export function inubiaGroundHeightAt(x: number, z: number): number {
  const maxAbs = Math.max(Math.abs(x), Math.abs(z));
  const urbanHeight = 2.0;
  if (maxAbs <= 118) return urbanHeight;

  const ruralBlend = THREE.MathUtils.smoothstep(maxAbs, 118, 165);
  const hills =
    urbanHeight +
    Math.sin(x * 0.025) * Math.cos(z * 0.028) * 3.6 +
    Math.cos(x * 0.055 + 0.8) * 1.4;
  return THREE.MathUtils.lerp(urbanHeight, hills, ruralBlend);
}

function createSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  fgHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = fgHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 116);

  ctx.fillStyle = fgHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 38px sans-serif';
  ctx.fillText(title, 256, subtitle ? 46 : 64);

  if (subtitle) {
    ctx.font = '600 22px sans-serif';
    ctx.fillStyle = '#fde68a';
    ctx.fillText(subtitle, 256, 92);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createGustavoMonitorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1e1e2e';
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = '#11111b';
  ctx.fillRect(0, 0, 512, 32);
  ctx.fillStyle = '#a6e3a1';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText('🔒 https://ais-pre-ubttc2h47d4qulrallsasb-146046715944.us-west2.run.app/', 12, 20);

  ctx.fillStyle = '#0c4a6e';
  ctx.fillRect(16, 44, 480, 196);
  ctx.fillStyle = '#3f6212';
  ctx.fillRect(16, 175, 480, 65);

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(120, 70, 75, 22);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(150, 105, 14, 28);

  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GUSTAVO YOKOYAMA · JUMP PHASE AO VIVO', 256, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function buildInubiaWorld(maxAnisotropy: number, seed = 12345): WorldData {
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

  const grassTex = createGrassTexture(maxAnisotropy);
  const concreteTex = createConcreteTexture(maxAnisotropy, '#e5e7eb');
  const warmWallTex = createConcreteTexture(maxAnisotropy, '#e7d5be');
  const darkConcreteTex = createConcreteTexture(maxAnisotropy, '#64748b');
  const metalTex = createMetalCorrugatedTexture(maxAnisotropy, '#475569');
  const woodTex = createCrateWoodTexture(maxAnisotropy);
  const roadTex = createRoadTexture(maxAnisotropy);

  // 1. Rural Terra Roxa + Urban Ground Mesh (no ocean, inland Paulista plateau)
  const terrainSize = 420;
  const segments = 112;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segments, segments);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const colUrbanGrass = new THREE.Color(0x5f853b);
  const colPasture = new THREE.Color(0x6d9338);
  const colTerraRoxa = new THREE.Color(0x8c4728);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = inubiaGroundHeightAt(vx, vz);
    posAttr.setY(i, vy);

    const distEdge = Math.max(Math.abs(vx), Math.abs(vz));
    if (distEdge < 118) {
      tmpCol.copy(colUrbanGrass);
    } else {
      const soilMix = THREE.MathUtils.clamp((Math.sin(vx * 0.04) * Math.cos(vz * 0.04) + 1) * 0.35, 0, 0.72);
      tmpCol.copy(colPasture).lerp(colTerraRoxa, soilMix);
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
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  shootableMeshes.push(terrainMesh);

  // Dummy horizon ground to fulfill WorldData.oceanMesh cleanly without ocean water
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x5c7f33, roughness: 0.95, metalness: 0.0 })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = 0.8;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  // Shared materials
  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.88, metalness: 0.04 });
  const asphaltMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.86, metalness: 0.06 });
  const tileFloorMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.55, metalness: 0.08 });
  const wallWhiteMat = new THREE.MeshStandardMaterial({ map: concreteTex, color: 0xf8fafc, roughness: 0.82 });
  const wallCreamMat = new THREE.MeshStandardMaterial({ map: warmWallTex, roughness: 0.84 });
  const wallDarkMat = new THREE.MeshStandardMaterial({ map: darkConcreteTex, roughness: 0.78 });
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.76, metalness: 0.05 });
  const metalMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.48, metalness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    roughness: 0.18,
    metalness: 0.35,
    transparent: true,
    opacity: 0.62,
  });

  const gy = 2.0;

  const registerBox = (
    mesh: THREE.Mesh,
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    collide = true
  ) => {
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    shootableMeshes.push(mesh);
    if (collide) {
      colliders.push({
        minX: cx - w / 2,
        maxX: cx + w / 2,
        minZ: cz - d / 2,
        maxZ: cz + d / 2,
        maxY: cy + h / 2,
      });
    }
  };

  // 2. Urban Sidewalk Base + Paved Street Grid of Inúbia Paulista
  const urbanPad = new THREE.Mesh(new THREE.BoxGeometry(224, 0.14, 224), sidewalkMat);
  urbanPad.position.set(0, gy + 0.02, 0);
  urbanPad.receiveShadow = true;
  group.add(urbanPad);

  const addStreet = (x1: number, z1: number, x2: number, z2: number, width = 8.4) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.08, len + 2), asphaltMat);
    mesh.position.set((x1 + x2) / 2, gy + 0.08, (z1 + z2) / 2);
    mesh.rotation.y = angle;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  // Main North-South Avenues
  addStreet(0, -112, 0, 112, 9.2); // Av. Indústria e Comércio
  addStreet(46, -112, 46, 112, 8.6); // Av. Kenji Muramatsu
  addStreet(-46, -112, -46, 112, 8.6); // Av. Leão Miguel Bannwart
  addStreet(-90, -108, -90, 108, 7.6); // Av. Marechal Deodoro
  addStreet(90, -108, 90, 108, 7.6); // Rua dos Pioneiros

  // Main East-West Streets & Avenues
  addStreet(-112, -18, 112, -18, 9.4); // Av. Campos Sales (Civic & Commercial Center)
  addStreet(-112, 26, 112, 26, 8.4); // Rua Carlos Gomes
  addStreet(-112, -56, 112, -56, 8.0); // Rua Armando Delai
  addStreet(-112, 68, 112, 68, 8.0); // Rua General Osório
  addStreet(-112, -96, 112, -96, 7.2);
  addStreet(-112, 102, 112, 102, 7.2);

  // 3. Street Name Signs & Streetlamps at Key Intersections (Street View orientation!)
  const addStreetSign = (x: number, z: number, streetName: string, sub = 'Inúbia Paulista - SP', rotY = 0) => {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.08, 3.2, 8),
      metalMat
    );
    pole.position.set(x, gy + 1.6, z);
    pole.castShadow = true;
    group.add(pole);

    const signMat = new THREE.MeshStandardMaterial({
      map: createSignTexture(streetName, sub, '#14532d', '#ffffff', maxAnisotropy),
      roughness: 0.45,
    });
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.65, 0.1), signMat);
    plaque.position.set(x, gy + 3.05, z);
    plaque.rotation.y = rotY;
    group.add(plaque);
  };

  addStreetSign(-5.5, -13, 'Av. Campos Sales', 'Centro · Inúbia Paulista', 0);
  addStreetSign(5.5, -23, 'Av. Ind. e Comércio', 'Centro', Math.PI / 2);
  addStreetSign(41, -13, 'Av. Kenji Muramatsu', 'Área Comercial', 0);
  addStreetSign(-41, -13, 'Av. Leão M. Bannwart', 'Prefeitura', 0);
  addStreetSign(5.5, 21, 'Rua Carlos Gomes', 'Praça da Matriz', 0);
  addStreetSign(-5.5, -51, 'Rua Armando Delai', 'Bairro Residencial', 0);
  addStreetSign(-51, 63, 'Rua General Osório', 'Estádio Municipal', 0);

  // Streetlamps along main avenues
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.45,
  });
  for (let pos = -76; pos <= 76; pos += 38) {
    [
      [pos, -13],
      [pos, 21],
      [-5.5, pos],
      [41.5, pos],
    ].forEach(([lx, lz]) => {
      if (Math.abs(lx) < 8 && Math.abs(lz - 4) < 12) return;
      const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 4.4, 7), metalMat);
      lampPole.position.set(lx, gy + 2.2, lz);
      group.add(lampPole);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.35), lampHeadMat);
      lamp.position.set(lx, gy + 4.4, lz);
      group.add(lamp);
    });
  }

  // Helper: 3D Building Facade Signboard
  const addFacadeSign = (
    x: number,
    yOffset: number,
    z: number,
    w: number,
    h: number,
    rotY: number,
    title: string,
    sub: string,
    bgHex: string,
    fgHex: string
  ) => {
    const mat = new THREE.MeshStandardMaterial({
      map: createSignTexture(title, sub, bgHex, fgHex, maxAnisotropy),
      roughness: 0.4,
    });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.16), mat);
    sign.position.set(x, gy + yOffset, z);
    sign.rotation.y = rotY;
    group.add(sign);
  };

  // Helper: Generic Walkable Interior Building (segmented walls around open doors + optional interior partition + roof)
  const buildWalkableBuilding = (opts: {
    cx: number;
    cz: number;
    w: number;
    d: number;
    wallH: number;
    wallColor: number;
    roofColor: number;
    floorColor?: number;
    doorW?: number;
    frontDoor?: boolean;
    backDoor?: boolean;
    sideDoors?: boolean;
    interiorSplit?: boolean;
    pitchedRoof?: boolean;
  }) => {
    const {
      cx,
      cz,
      w,
      d,
      wallH,
      wallColor,
      roofColor,
      floorColor = 0xd6d3d1,
      doorW = 3.0,
      frontDoor = true,
      backDoor = true,
      sideDoors = false,
      interiorSplit = true,
      pitchedRoof = true,
    } = opts;

    const bWallMat = new THREE.MeshStandardMaterial({ map: concreteTex, color: wallColor, roughness: 0.8 });
    const bFloorMat = new THREE.MeshStandardMaterial({ color: floorColor, roughness: 0.6, metalness: 0.05 });

    // Raised walkable interior floor
    const floor = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.18, d + 0.3), bFloorMat);
    floor.position.set(cx, gy + 0.12, cz);
    floor.receiveShadow = true;
    group.add(floor);

    const wallT = 0.35;
    const frontBackSegW = Math.max(0.8, (w - doorW) / 2);

    // Front wall (+Z)
    if (frontDoor) {
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(frontBackSegW, wallH, wallT), bWallMat),
        cx - w / 2 + frontBackSegW / 2,
        gy + wallH / 2,
        cz + d / 2,
        frontBackSegW,
        wallH,
        wallT
      );
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(frontBackSegW, wallH, wallT), bWallMat),
        cx + w / 2 - frontBackSegW / 2,
        gy + wallH / 2,
        cz + d / 2,
        frontBackSegW,
        wallH,
        wallT
      );
      // Door lintel above head height (non-blocking)
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(doorW, 0.9, wallT), bWallMat),
        cx,
        gy + wallH - 0.45,
        cz + d / 2,
        doorW,
        0.9,
        wallT,
        false
      );
    } else {
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(w, wallH, wallT), bWallMat),
        cx,
        gy + wallH / 2,
        cz + d / 2,
        w,
        wallH,
        wallT
      );
    }

    // Back wall (-Z)
    if (backDoor) {
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(frontBackSegW, wallH, wallT), bWallMat),
        cx - w / 2 + frontBackSegW / 2,
        gy + wallH / 2,
        cz - d / 2,
        frontBackSegW,
        wallH,
        wallT
      );
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(frontBackSegW, wallH, wallT), bWallMat),
        cx + w / 2 - frontBackSegW / 2,
        gy + wallH / 2,
        cz - d / 2,
        frontBackSegW,
        wallH,
        wallT
      );
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(doorW, 0.9, wallT), bWallMat),
        cx,
        gy + wallH - 0.45,
        cz - d / 2,
        doorW,
        0.9,
        wallT,
        false
      );
    } else {
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(w, wallH, wallT), bWallMat),
        cx,
        gy + wallH / 2,
        cz - d / 2,
        w,
        wallH,
        wallT
      );
    }

    // Side walls (-X, +X)
    const sideSegD = Math.max(0.8, (d - doorW) / 2);
    [-1, 1].forEach((dir) => {
      if (sideDoors) {
        registerBox(
          new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, sideSegD), bWallMat),
          cx + dir * (w / 2),
          gy + wallH / 2,
          cz - d / 2 + sideSegD / 2,
          wallT,
          wallH,
          sideSegD
        );
        registerBox(
          new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, sideSegD), bWallMat),
          cx + dir * (w / 2),
          gy + wallH / 2,
          cz + d / 2 - sideSegD / 2,
          wallT,
          wallH,
          sideSegD
        );
      } else {
        registerBox(
          new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, d), bWallMat),
          cx + dir * (w / 2),
          gy + wallH / 2,
          cz,
          wallT,
          wallH,
          d
        );
      }
    });

    // Interior room partition with wide internal doorway
    if (interiorSplit && w >= 8) {
      const innerGap = 2.6;
      const partW = (w - innerGap) / 2 - 0.25;
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(partW, wallH - 0.2, 0.24), wallCreamMat),
        cx - w / 2 + partW / 2 + 0.2,
        gy + wallH / 2,
        cz,
        partW,
        wallH - 0.2,
        0.24
      );
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(partW, wallH - 0.2, 0.24), wallCreamMat),
        cx + w / 2 - partW / 2 - 0.2,
        gy + wallH / 2,
        cz,
        partW,
        wallH - 0.2,
        0.24
      );
    }

    // Roof
    const rMat = new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.64, metalness: 0.14 });
    if (pitchedRoof) {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.3, 4), rMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(cx, gy + wallH + 1.15, cz);
      roof.castShadow = true;
      group.add(roof);
      shootableMeshes.push(roof);
    } else {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.35, d + 0.8), rMat);
      slab.position.set(cx, gy + wallH + 0.18, cz);
      slab.castShadow = true;
      group.add(slab);
      shootableMeshes.push(slab);
    }
  };

  // Helper: Interior Wooden Table / Desk / Bed / Counter
  const addFurniture = (cx: number, cz: number, w: number, h: number, d: number, colorHex: number) => {
    const fMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.72 });
    registerBox(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fMat), cx, gy + 0.18 + h / 2, cz, w, h, d);
  };

  // =====================================================================
  // POI 1: PRAÇA DA MATRIZ & IGREJA MATRIZ (Central Square & Enterable Church)
  // =====================================================================
  {
    // Central landscaped square (between Av. Ind. e Comércio x=0 and Rua Carlos Gomes z=26)
    const sqX = -16;
    const sqZ = 4;
    const plazaFloor = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.2, 26),
      new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.75 })
    );
    plazaFloor.position.set(sqX, gy + 0.14, sqZ);
    plazaFloor.receiveShadow = true;
    group.add(plazaFloor);

    // Fountain center
    registerBox(
      new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 0.75, 20), wallDarkMat),
      sqX,
      gy + 0.52,
      sqZ,
      5.2,
      0.75,
      5.2
    );
    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(2.25, 2.25, 0.12, 20),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.15, metalness: 0.3 })
    );
    water.position.set(sqX, gy + 0.86, sqZ);
    group.add(water);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 1.5, 12), wallWhiteMat);
    spout.position.set(sqX, gy + 1.35, sqZ);
    group.add(spout);

    // Square Benches
    [
      [sqX - 6.5, sqZ - 5.5],
      [sqX + 6.5, sqZ - 5.5],
      [sqX - 6.5, sqZ + 5.5],
      [sqX + 6.5, sqZ + 5.5],
    ].forEach(([bx, bz]) => {
      addFurniture(bx, bz, 2.4, 0.55, 0.75, 0x78350f);
    });

    // IGREJA MATRIZ (East side of Praça: x=19, z=4 — Enterable Nave + Pews + Altar + Bell Tower!)
    const chX = 20;
    const chZ = 4;
    buildWalkableBuilding({
      cx: chX,
      cz: chZ,
      w: 14,
      d: 18,
      wallH: 6.0,
      wallColor: 0xfef3c7,
      roofColor: 0xb45309,
      floorColor: 0xf5f5f4,
      doorW: 3.8,
      frontDoor: true,
      backDoor: true,
      sideDoors: true,
      interiorSplit: false,
      pitchedRoof: false,
    });

    // Bell Tower above front entrance
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4.2, 7.5, 4.2), wallWhiteMat);
    tower.position.set(chX, gy + 9.75, chZ + 6.8);
    tower.castShadow = true;
    group.add(tower);
    const towerRoof = new THREE.Mesh(
      new THREE.ConeGeometry(3.2, 3.8, 4),
      new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.6 })
    );
    towerRoof.rotation.y = Math.PI / 4;
    towerRoof.position.set(chX, gy + 15.4, chZ + 6.8);
    group.add(towerRoof);
    // Cross on top
    const crossMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.5 });
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.8, 0.22), crossMat);
    crossV.position.set(chX, gy + 17.8, chZ + 6.8);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.22, 0.22), crossMat);
    crossH.position.set(chX, gy + 18.1, chZ + 6.8);
    group.add(crossV, crossH);

    addFacadeSign(chX, 5.2, chZ + 9.25, 4.8, 0.95, 0, 'IGREJA MATRIZ', 'Inúbia Paulista - SP', '#78350f', '#fef3c7');

    // Church Interior: Red carpet runner + Wooden Pews + Altar!
    const carpet = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 0.04, 13.5),
      new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.85 })
    );
    carpet.position.set(chX, gy + 0.23, chZ + 0.5);
    group.add(carpet);

    [-4.2, -1.2, 1.8, 4.8].forEach((rowZ) => {
      addFurniture(chX - 3.6, chZ + rowZ, 3.2, 0.72, 0.65, 0x713f12);
      addFurniture(chX + 3.6, chZ + rowZ, 3.2, 0.72, 0.65, 0x713f12);
    });
    // Raised Altar
    addFurniture(chX, chZ - 6.6, 5.2, 0.95, 1.6, 0xe7e5e4);
  }

  // =====================================================================
  // POI 2: PREFEITURA MUNICIPAL — Av. Campos Sales, 213 (Enterable Civic Hall!)
  // =====================================================================
  {
    const px = -24;
    const pz = -36;
    buildWalkableBuilding({
      cx: px,
      cz: pz,
      w: 18,
      d: 14,
      wallH: 4.8,
      wallColor: 0xe2e8f0,
      roofColor: 0x1e3a8a,
      floorColor: 0xe5e7eb,
      doorW: 3.8,
      frontDoor: true,
      backDoor: true,
      sideDoors: false,
      interiorSplit: true,
      pitchedRoof: false,
    });

    // Civic Entrance Pillars
    [-3.2, 3.2].forEach((ox) => {
      registerBox(
        new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 4.6, 12), wallWhiteMat),
        px + ox,
        gy + 2.3,
        pz + 8.1,
        0.72,
        4.6,
        0.72
      );
    });
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.3, 2.4), wallDarkMat);
    canopy.position.set(px, gy + 4.5, pz + 7.9);
    group.add(canopy);

    addFacadeSign(
      px,
      5.5,
      pz + 7.25,
      6.8,
      1.2,
      0,
      'PREFEITURA MUNICIPAL',
      'Av. Campos Sales, 213 · Centro',
      '#1e3a8a',
      '#ffffff'
    );

    // Interior Reception Counter & Office Desks
    addFurniture(px - 4.2, pz + 3.4, 3.6, 0.95, 0.9, 0x78350f);
    addFurniture(px + 4.8, pz - 3.6, 2.8, 0.85, 1.1, 0x475569);
    addFurniture(px - 4.8, pz - 3.6, 2.8, 0.85, 1.1, 0x475569);
  }

  // =====================================================================
  // POI: CASA MINHASHITA TIUITI Nº 645 (Afastada, Sem Sobreposição)
  // =====================================================================
  {
    const cx = 18;
    const cz = -68;
    buildWalkableBuilding({
      cx,
      cz,
      w: 16,
      d: 14,
      wallH: 5.2,
      wallColor: 0xd97706,
      roofColor: 0x9a3412,
      floorColor: 0xf5f5f4,
      doorW: 3.6,
      frontDoor: true,
      backDoor: true,
      sideDoors: true,
      interiorSplit: true,
      pitchedRoof: true,
    });
    addFacadeSign(
      cx,
      5.8,
      cz + 7.25,
      6.5,
      1.15,
      0,
      'CASA MINHASHITA Nº 645',
      'Esquina Residencial · Inúbia Paulista',
      '#78350f',
      '#fef3c7'
    );
    addFurniture(cx - 3.5, cz - 3.2, 2.4, 0.75, 1.2, 0x1e3a8a);
    addFurniture(cx + 3.5, cz + 3.2, 2.0, 0.85, 1.0, 0x78350f);
  }

  // =====================================================================
  // POI: BAR DO BAINGA & MERCEARIA SÃO BENTO (Edifício Único e Isolado)
  // =====================================================================
  {
    const bx = 48;
    const bz = -24;
    buildWalkableBuilding({
      cx: bx,
      cz: bz,
      w: 16,
      d: 14,
      wallH: 4.4,
      wallColor: 0xfef9c3,
      roofColor: 0x78350f,
      floorColor: 0xe5e7eb,
      doorW: 4.0,
      frontDoor: true,
      backDoor: true,
      sideDoors: false,
      interiorSplit: false,
      pitchedRoof: false,
    });
    addFacadeSign(
      bx,
      4.9,
      bz + 7.25,
      7.0,
      1.15,
      0,
      'BAR DO BAINGA & MERC. SÃO BENTO',
      'Gelada & Porções · Clássico',
      '#b45309',
      '#ffffff'
    );
    addFurniture(bx - 4.0, bz - 2.5, 4.2, 0.95, 0.9, 0xd97706);
    addFurniture(bx + 4.5, bz + 3.0, 2.0, 1.85, 1.4, 0x0284c7);
  }

  // =====================================================================
  // POI: COCIPA SUPERMERCADOS (Megacomplexo Gigante no Fundo da Cidade - 50x Maior)
  // =====================================================================
  {
    const cx = -95;
    const cz = -95;
    buildWalkableBuilding({
      cx,
      cz,
      w: 85,
      d: 65,
      wallH: 7.5,
      wallColor: 0xffffff,
      roofColor: 0xb91c1c,
      floorColor: 0xf1f5f9,
      doorW: 8.0,
      frontDoor: true,
      backDoor: true,
      sideDoors: true,
      interiorSplit: true,
      pitchedRoof: false,
    });
    addFacadeSign(
      cx,
      8.2,
      cz + 32.75,
      18.0,
      2.5,
      0,
      'COCIPA SUPERMERCADOS · MEGA LOJA',
      'Desde 1968 · O Maior Supermercado de Inúbia Paulista',
      '#b91c1c',
      '#fef08a'
    );

    // Multiple Cash Registers (Vários caixas e utilidades)
    [-24, -12, 0, 12, 24].forEach((rx, idx) => {
      addFurniture(cx + rx, cz + 22.0, 3.2, 0.95, 1.0, idx % 2 === 0 ? 0x0f766e : 0xb45309);
    });

    // Massive Supermarket Aisles / Gondolas inside
    [-30, -18, -6, 6, 18, 30].forEach((aisleX) => {
      [-15, -5, 5, 15].forEach((aisleZ) => {
        addFurniture(cx + aisleX, cz + aisleZ, 2.4, 2.2, 12.0, 0x1e293b);
      });
    });
  }

  // =====================================================================
  // POI: CENTRO CULTURAL DE INÚBIA PAULISTA (Lote Isolado · Sem sobreposição)
  // =====================================================================
  {
    const cx = 85;
    const cz = 65;
    buildWalkableBuilding({
      cx,
      cz,
      w: 26,
      d: 20,
      wallH: 5.6,
      wallColor: 0xfdf4ff,
      roofColor: 0x7e22ce,
      floorColor: 0xf3e8ff,
      doorW: 4.2,
      frontDoor: true,
      backDoor: true,
      sideDoors: true,
      interiorSplit: true,
      pitchedRoof: false,
    });
    addFacadeSign(
      cx,
      6.2,
      cz + 10.25,
      9.5,
      1.35,
      0,
      'CENTRO CULTURAL DE INÚBIA',
      'Música (Bateria) & Informática (Gustavo Yokoyama)',
      '#7e22ce',
      '#fef08a'
    );

    // Sala de Bateria (Lado Esquerdo): Multiple drum kits for kids/teens practicing
    [-4, 4].forEach((dz) => {
      addFurniture(cx - 6.5, cz + dz, 3.2, 0.95, 2.2, 0xd97706);
    });

    // Sala de Informática (Lado Direito): Multiple computer desks & Gustavo Yokoyama at PC running live app
    [-4, 4].forEach((dz) => {
      addFurniture(cx + 6.5, cz + dz, 3.8, 0.85, 1.4, 0x1e293b);
    });

    const monitorMat = new THREE.MeshBasicMaterial({
      map: createGustavoMonitorTexture(maxAnisotropy),
    });
    const monitor = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.0, 0.1), monitorMat);
    monitor.position.set(cx + 6.5, gy + 3.1, cz - 4.0);
    group.add(monitor);
    shootableMeshes.push(monitor);
  }

  // =====================================================================
  // POI 3: AV. KENJI MURAMATSU — SUPERMERCADO & FARMÁCIA / LANCHONETE (Enterable!)
  // =====================================================================
  {
    // Supermercado Inúbia (x=64, z=-36)
    const sx = 64;
    const sz = -36;
    buildWalkableBuilding({
      cx: sx,
      cz: sz,
      w: 18,
      d: 14,
      wallH: 4.8,
      wallColor: 0xfef2f2,
      roofColor: 0xb91c1c,
      floorColor: 0xf1f5f9,
      doorW: 4.4,
      frontDoor: true,
      backDoor: true,
      sideDoors: false,
      interiorSplit: false,
      pitchedRoof: false,
    });
    addFacadeSign(
      sx,
      5.4,
      sz + 7.25,
      7.2,
      1.25,
      0,
      'SUPERMERCADO INÚBIA',
      'Av. Kenji Muramatsu · Aberto',
      '#b91c1c',
      '#ffffff'
    );
    // Supermarket Glass Front Windows (above waist height visual accent)
    [-5.8, 5.8].forEach((ox) => {
      const win = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 0.12), glassMat);
      win.position.set(sx + ox, gy + 2.2, sz + 7.12);
      group.add(win);
    });
    // Interior Gondolas / Product Shelves & Checkout Counter
    [-3.5, 1.5].forEach((aisleX) => {
      addFurniture(sx + aisleX, sz - 0.8, 1.0, 1.85, 5.6, 0x0f766e);
    });
    addFurniture(sx + 5.4, sz + 3.2, 3.0, 0.95, 0.9, 0xd97706);

    // Farmácia & Lanchonete (x=24, z=-36)
    const fx = 24;
    const fz = -36;
    buildWalkableBuilding({
      cx: fx,
      cz: fz,
      w: 14,
      d: 12,
      wallH: 4.2,
      wallColor: 0xf0fdf4,
      roofColor: 0x15803d,
      floorColor: 0xe2e8f0,
      doorW: 3.4,
      frontDoor: true,
      backDoor: true,
      interiorSplit: true,
      pitchedRoof: false,
    });
    addFacadeSign(fx, 4.7, fz + 6.25, 5.8, 1.05, 0, 'FARMÁCIA & LANCHONETE', 'Av. Campos Sales · Centro', '#15803d', '#ffffff');
    addFurniture(fx - 3.4, fz - 2.6, 3.2, 1.0, 0.8, 0x0f766e);
    addFurniture(fx + 3.6, fz + 2.6, 1.4, 0.78, 1.4, 0x92400e);
  }

  // =====================================================================
  // POI 4: POSTO DE COMBUSTÍVEL & BARRACÃO AGRÍCOLA (South-East)
  // =====================================================================
  {
    // Posto Central (x=24, z=44)
    const px = 24;
    const pz = 44;
    // Fuel Canopy
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.45, 9),
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45 })
    );
    canopy.position.set(px, gy + 4.8, pz - 4);
    canopy.castShadow = true;
    group.add(canopy);
    addFacadeSign(px, 5.3, pz + 0.65, 5.4, 0.95, 0, 'POSTO CENTRAL', 'Etanol · Gasolina · Conveniência', '#b45309', '#ffffff');

    [-4.5, 4.5].forEach((ox) => {
      registerBox(new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.8, 0.45), metalMat), px + ox, gy + 2.4, pz - 4, 0.45, 4.8, 0.45);
      // Fuel pump
      registerBox(
        new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.65, 0.65), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })),
        px + ox * 0.4,
        gy + 0.85,
        pz - 4,
        0.95,
        1.65,
        0.65
      );
    });

    // Conveniência do Posto (Walkable!)
    buildWalkableBuilding({
      cx: px,
      cz: pz + 5.5,
      w: 11,
      d: 7,
      wallH: 3.8,
      wallColor: 0xfef9c3,
      roofColor: 0xca8a04,
      doorW: 3.0,
      frontDoor: true,
      backDoor: true,
      interiorSplit: false,
      pitchedRoof: false,
    });
    addFurniture(px + 2.6, pz + 4.5, 2.4, 0.95, 0.8, 0x334155);

    // Barracão Agrícola (x=66, z=46 — Giant Enterable Warehouse!)
    const bx = 66;
    const bz = 46;
    buildWalkableBuilding({
      cx: bx,
      cz: bz,
      w: 20,
      d: 16,
      wallH: 5.6,
      wallColor: 0x64748b,
      roofColor: 0x334155,
      floorColor: 0x94a3b8,
      doorW: 5.2,
      frontDoor: true,
      backDoor: true,
      sideDoors: true,
      interiorSplit: false,
      pitchedRoof: false,
    });
    addFacadeSign(bx, 5.2, bz + 8.25, 6.4, 1.0, 0, 'COOPERATIVA AGRÍCOLA', 'Inúbia Paulista · Armazém', '#334155', '#facc15');
    addFurniture(bx - 5.5, bz - 4.0, 2.2, 1.6, 2.2, 0x854d0e);
    addFurniture(bx + 5.5, bz + 3.5, 2.2, 1.6, 2.2, 0x854d0e);
  }

  // =====================================================================
  // POI 5: CAMPO / ESTÁDIO MUNICIPAL & ESCOLA MUNICIPAL (South-West)
  // =====================================================================
  {
    // Soccer Pitch (x=-70, z=46)
    const fx = -70;
    const fz = 46;
    const pitch = new THREE.Mesh(
      new THREE.BoxGeometry(28, 0.14, 34),
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.88 })
    );
    pitch.position.set(fx, gy + 0.12, fz);
    pitch.receiveShadow = true;
    group.add(pitch);

    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const midLine = new THREE.Mesh(new THREE.BoxGeometry(26, 0.04, 0.18), lineMat);
    midLine.position.set(fx, gy + 0.2, fz);
    group.add(midLine);

    // Goalposts (north & south)
    [-15, 15].forEach((gz) => {
      [-2.8, 2.8].forEach((gx) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 8), lineMat);
        post.position.set(fx + gx, gy + 1.3, fz + gz);
        group.add(post);
      });
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.7, 8), lineMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(fx, gy + 2.5, fz + gz);
      group.add(bar);
    });

    // Bleachers & Walkable Locker Room
    addFurniture(fx + 16, fz, 2.8, 1.8, 16, 0x475569);
    buildWalkableBuilding({
      cx: fx - 14,
      cz: fz + 28,
      w: 14,
      d: 9,
      wallH: 3.8,
      wallColor: 0xdbeafe,
      roofColor: 0x1d4ed8,
      doorW: 3.0,
      frontDoor: true,
      backDoor: true,
      interiorSplit: true,
      pitchedRoof: false,
    });
    addFacadeSign(fx - 14, 4.1, fz + 32.7, 5.4, 0.9, 0, 'ESTÁDIO MUNICIPAL', 'Vestiário & Ginásio', '#1d4ed8', '#ffffff');

    // Escola Municipal (x=-24, z=48)
    const ex = -24;
    const ez = 48;
    buildWalkableBuilding({
      cx: ex,
      cz: ez,
      w: 16,
      d: 12,
      wallH: 4.2,
      wallColor: 0xfef3c7,
      roofColor: 0xc2410c,
      doorW: 3.4,
      frontDoor: true,
      backDoor: true,
      interiorSplit: true,
      pitchedRoof: true,
    });
    addFacadeSign(ex, 4.2, ez + 6.25, 5.8, 1.0, 0, 'ESCOLA MUNICIPAL', 'Ensino Fundamental · Inúbia', '#9a3412', '#ffffff');
    addFurniture(ex - 4.2, ez - 2.8, 1.8, 0.78, 1.0, 0x78350f);
    addFurniture(ex + 4.2, ez - 2.8, 1.8, 0.78, 1.0, 0x78350f);
    addFurniture(ex - 4.2, ez + 2.8, 1.8, 0.78, 1.0, 0x78350f);
  }

  // =====================================================================
  // POI 6: BAIRRO RESIDENCIAL (~9 Walkable Brazilian Houses with Interiors)
  // =====================================================================
  const houses = [
    { x: -68, z: -36, w: 10, d: 9, wall: 0xfef3c7, roof: 0x9a3412 },
    { x: -68, z: -74, w: 10, d: 9, wall: 0xdbeafe, roof: 0x7c2d12 },
    { x: -24, z: -74, w: 11, d: 9, wall: 0xdcfce7, roof: 0xb45309 },
    { x: 24, z: -74, w: 10, d: 9, wall: 0xfee2e2, roof: 0x9a3412 },
    { x: 66, z: -74, w: 10, d: 9, wall: 0xf3e8ff, roof: 0x7c2d12 },
    { x: 68, z: 6, w: 10, d: 9, wall: 0xffedd5, roof: 0xb45309 },
    { x: -68, z: 4, w: 10, d: 9, wall: 0xe0f2fe, roof: 0x9a3412 },
    { x: 22, z: 84, w: 11, d: 9, wall: 0xfef9c3, roof: 0x7c2d12 },
    { x: -22, z: 84, w: 10, d: 9, wall: 0xf1f5f9, roof: 0x9a3412 },
  ];

  houses.forEach((h) => {
    buildWalkableBuilding({
      cx: h.x,
      cz: h.z,
      w: h.w,
      d: h.d,
      wallH: 3.7,
      wallColor: h.wall,
      roofColor: h.roof,
      doorW: 2.8,
      frontDoor: true,
      backDoor: true,
      interiorSplit: true,
      pitchedRoof: true,
    });
    // Interior residential furniture (bed + dining table)
    addFurniture(h.x - h.w * 0.26, h.z - h.d * 0.24, 1.9, 0.55, 1.3, 0x1e40af);
    addFurniture(h.x + h.w * 0.24, h.z + h.d * 0.22, 1.6, 0.78, 1.0, 0x78350f);
  });

  // 4. Instanced Trees (Royal Palms on Praça + Countryside Trees on Outskirts)
  const treeCount = 110;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 4.2, 7);
  trunkGeo.translate(0, 2.1, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;

  const crownGeo = new THREE.SphereGeometry(2.1, 8, 7);
  crownGeo.translate(0, 5.1, 0);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.85 });
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  crownInst.castShadow = true;
  crownInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const leafColors = [
    new THREE.Color(0x3f6212),
    new THREE.Color(0x4d7c0f),
    new THREE.Color(0x15803d),
    new THREE.Color(0x365314),
  ];

  // Fixed Praça & Boulevard Trees first
  const fixedTreeCoords: Array<[number, number]> = [
    [-25, -4],
    [-7, -4],
    [-25, 12],
    [-7, 12],
    [-38, -24],
    [-10, -24],
    [10, -24],
    [38, -24],
    [76, -24],
    [-76, -24],
  ];

  let placedTrees = 0;
  for (const [tx, tz] of fixedTreeCoords) {
    const ty = inubiaGroundHeightAt(tx, tz);
    dummy.position.set(tx, ty - 0.1, tz);
    dummy.rotation.set(0, placedTrees * 1.1, 0);
    dummy.scale.setScalar(1.0);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(placedTrees, dummy.matrix);
    crownInst.setMatrixAt(placedTrees, dummy.matrix);
    crownInst.setColorAt(placedTrees, leafColors[placedTrees % leafColors.length]);
    treeObstacles.push({ x: tx, z: tz, radius: 0.5 });
    placedTrees++;
  }

  let attempts = 0;
  while (placedTrees < treeCount && attempts < 900) {
    attempts++;
    const angle = rng() * Math.PI * 2;
    const rad = 114 + rng() * 52; // Countryside perimeter ring around town
    const tx = Math.cos(angle) * rad;
    const tz = Math.sin(angle) * rad;
    const ty = inubiaGroundHeightAt(tx, tz);

    const sc = 0.85 + rng() * 0.55;
    dummy.position.set(tx, ty - 0.1, tz);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(placedTrees, dummy.matrix);
    crownInst.setMatrixAt(placedTrees, dummy.matrix);
    crownInst.setColorAt(placedTrees, leafColors[placedTrees % leafColors.length]);
    treeObstacles.push({ x: tx, z: tz, radius: 0.55 * sc });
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

  // 5. Explosive Barrels around Posto, Barracão & Intersections
  INUBIA_POIS.forEach((poi, idx) => {
    [
      [11, 6],
      [-11, -5],
    ].forEach(([ox, oz], j) => {
      const bx = poi.x + ox;
      const bz = poi.z + oz;
      const by = inubiaGroundHeightAt(bx, bz) + 0.16;
      const mesh = createBarrelModel();
      mesh.position.set(bx, by, bz);
      group.add(mesh);
      barrels.push({
        id: `inubia_barrel_${idx}_${j}`,
        x: bx,
        y: by,
        z: bz,
        hp: 60,
        exploded: false,
        mesh,
      });
    });
  });

  // 6. Drivable Tactical Vehicles on Real Avenues
  const vehicleSpawns = [
    { x: 0, z: -38, yaw: Math.PI }, // Av. Indústria e Comércio
    { x: 46, z: -4, yaw: 0 }, // Av. Kenji Muramatsu
    { x: -46, z: 12, yaw: Math.PI }, // Av. Leão Miguel Bannwart
    { x: -12, z: -18, yaw: Math.PI / 2 }, // Av. Campos Sales
  ];
  vehicleSpawns.forEach((vs, idx) => {
    const vy = inubiaGroundHeightAt(vs.x, vs.z) + 0.12;
    const { group: vGroup, wheels } = createVehicleModel();
    vGroup.position.set(vs.x, vy, vs.z);
    vGroup.rotation.y = vs.yaw;
    group.add(vGroup);
    vehicles.push({
      id: `jeep_inubia_${idx}`,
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

  // Supercars on Inúbia streets & ramps
  [
    { x: 14, z: -18, yaw: Math.PI / 2, color: 0xef4444 },
    { x: -46, z: -32, yaw: 0, color: 0xfacc15 },
  ].forEach((sc, idx) => {
    const sy = inubiaGroundHeightAt(sc.x, sc.z) + 0.12;
    const { group: vGroup, wheels } = createSupercarModel(sc.color);
    vGroup.position.set(sc.x, sy, sc.z);
    vGroup.rotation.y = sc.yaw;
    group.add(vGroup);
    vehicles.push({
      id: `supercar_inubia_${idx}`,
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

  // Super-Detailed Sport Motorcycles (Grau!) on Inúbia Paulista streets
  [
    { x: 6, z: -12, yaw: Math.PI / 2, body: 0xef4444, accent: 0xfacc15 },
    { x: -38, z: -24, yaw: 0.1, body: 0x22c55e, accent: 0x06b6d4 },
    { x: 32, z: 36, yaw: -Math.PI / 2, body: 0x18181b, accent: 0xf97316 },
  ].forEach((m, idx) => {
    const sy = inubiaGroundHeightAt(m.x, m.z) + 0.12;
    const { group: vGroup, wheels, wheeliePivot, exhaustFlames } = createMotorcycleModel(m.body, m.accent);
    vGroup.position.set(m.x, sy, m.z);
    vGroup.rotation.y = m.yaw;
    group.add(vGroup);
    vehicles.push({
      id: `moto_inubia_${idx}`,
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

  [
    { x: 0, z: 54, yaw: Math.PI },
    { x: 46, z: 68, yaw: 0 },
  ].forEach((r) => {
    const baseY = inubiaGroundHeightAt(r.x, r.z) + 0.12;
    const rampMesh = createRampModel(6.8, 12, 3.6);
    rampMesh.position.set(r.x, baseY, r.z);
    rampMesh.rotation.y = r.yaw;
    group.add(rampMesh);
    shootableMeshes.push(rampMesh);
    ramps.push({ x: r.x, z: r.z, baseY, yaw: r.yaw, width: 6.8, length: 12, height: 3.6 });
  });

  // 7. Rich Loot Placed INSIDE Buildings & Plazas
  const spawnLoot = (category: LootCategory, x: number, z: number, weaponId?: WeaponId, level = 1, floorLift = 0.22) => {
    const y = inubiaGroundHeightAt(x, z) + floorLift;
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
      id: `inubia_loot_${loots.length}`,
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

  // Loot right inside landmark buildings so entering buildings rewards players!
  const interiorSpots: Array<{ x: number; z: number; cat: LootCategory; wid?: WeaponId; lv?: number }> = [
    // Igreja Matriz nave
    { x: 20, z: 6, cat: 'weapon', wid: 'scar' },
    { x: 20, z: 0, cat: 'vest', lv: 3 },
    { x: 20, z: -2.8, cat: 'medkit' },
    // Praça da Matriz
    { x: -16, z: 11, cat: 'gloo' },
    { x: -12, z: 4, cat: 'weapon', wid: 'mp40' },
    // Prefeitura Municipal
    { x: -24, z: -33, cat: 'weapon', wid: 'm4a1' },
    { x: -20, z: -39, cat: 'helmet', lv: 3 },
    { x: -28, z: -39, cat: 'medkit' },
    { x: -24, z: -39, cat: 'backpack', lv: 2 },
    // Supermercado Inúbia
    { x: 60, z: -34, cat: 'weapon', wid: 'm1887' },
    { x: 67, z: -39, cat: 'medkit' },
    { x: 64, z: -39, cat: 'gloo' },
    { x: 60, z: -39, cat: 'vest', lv: 2 },
    // Farmácia & Lanchonete
    { x: 24, z: -33, cat: 'medkit' },
    { x: 21, z: -38, cat: 'weapon', wid: 'mp40' },
    { x: 27, z: -38, cat: 'grenade' },
    // Posto & Conveniência
    { x: 24, z: 49.5, cat: 'gloo' },
    { x: 21, z: 49.5, cat: 'weapon', wid: 'scar' },
    // Barracão Cooperativa
    { x: 66, z: 46, cat: 'weapon', wid: 'awm' },
    { x: 62, z: 42, cat: 'vest', lv: 3 },
    { x: 70, z: 42, cat: 'ammo' },
    { x: 66, z: 50, cat: 'medkit' },
    // Escola & Estádio
    { x: -24, z: 45, cat: 'weapon', wid: 'm4a1' },
    { x: -20, z: 51, cat: 'helmet', lv: 2 },
    { x: -70, z: 46, cat: 'mushroom', lv: 3 },
    { x: -84, z: 74, cat: 'weapon', wid: 'm1887' },
    // Jetpacks na Praça, Prefeitura e Cooperativa
    { x: -16, z: 8, cat: 'jetpack' },
    { x: -24, z: -36, cat: 'jetpack' },
    { x: 66, z: 42, cat: 'jetpack' },
  ];

  interiorSpots.forEach((s) => spawnLoot(s.cat, s.x, s.z, s.wid, s.lv ?? 1));

  // Loot inside all 9 residential houses
  const weaponPool: WeaponId[] = ['m4a1', 'scar', 'ak47', 'ump', 'mp40', 'm1887', 'desert', 'g18'];
  houses.forEach((h, idx) => {
    spawnLoot('weapon', h.x + 1.5, h.z + 2.0, weaponPool[idx % weaponPool.length]);
    spawnLoot(idx % 2 === 0 ? 'medkit' : 'gloo', h.x - 1.5, h.z - 2.0);
    spawnLoot(idx % 3 === 0 ? 'vest' : 'helmet', h.x + 1.8, h.z - 2.0, undefined, (idx % 2) + 1);
  });

  // Scatter EP Mushrooms & extra ammo along parks & streets
  for (let i = 0; i < 24; i++) {
    const mx = (rng() - 0.5) * 180;
    const mz = (rng() - 0.5) * 180;
    spawnLoot(i % 2 === 0 ? 'mushroom' : 'ammo', mx, mz, undefined, (i % 3) + 1, 0.14);
  }

  // 8. Lojinhas (Máquinas de Vendas "Novo Futuro") nas Praças de Inúbia Paulista
  const vendingMachines: VendingMachineEntity[] = [];
  const inubiaVendingSpots = [
    { name: 'Lojinha Praça da Matriz', x: -11, z: 12, yaw: 0.4 },
    { name: 'Lojinha Prefeitura', x: -16, z: -26, yaw: -0.2 },
    { name: 'Lojinha Av. Kenji', x: 52, z: -26, yaw: 3.14 },
    { name: 'Lojinha Posto & Campo', x: 42, z: 42, yaw: 1.57 },
  ];
  inubiaVendingSpots.forEach((vs, idx) => {
    const vy = inubiaGroundHeightAt(vs.x, vs.z);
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
      id: `vending_inubia_${idx}`,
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
    waterLevel: -999,
    treeObstacles,
    loots,
    barrels,
    vehicles,
    vendingMachines,
    oceanMesh: outerGround,
    shootableMeshes,
  };
}
