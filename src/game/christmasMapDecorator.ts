import * as THREE from 'three';
import { POIS } from './constants';
import { MapId, MatchMode } from './types';
import { WorldData } from './world';

export interface ChristmasOrnamentRef {
  mesh: THREE.Mesh;
  phase: number;
}

export function createChristmasTreeProp(scale = 1): {
  group: THREE.Group;
  ornaments: ChristmasOrnamentRef[];
} {
  const group = new THREE.Group();
  const ornaments: ChristmasOrnamentRef[] = [];

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.78 });
  const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 1.1, 8), trunkMat);
  trunk.position.y = 0.55;
  trunk.castShadow = true;
  group.add(trunk);

  for (let t = 0; t < 4; t++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.1 - t * 0.4, 1.8 - t * 0.14, 12), pineMat);
    cone.position.y = 1.55 + t * 1.05;
    cone.castShadow = true;
    cone.receiveShadow = true;

    const snowTip = new THREE.Mesh(new THREE.ConeGeometry(1.45 - t * 0.3, 0.48, 12), snowCapMat);
    snowTip.position.y = cone.position.y + 0.64;
    group.add(cone, snowTip);
  }

  const starMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 2.0,
    roughness: 0.2,
  });
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), starMat);
  star.position.y = 5.8;
  group.add(star);
  ornaments.push({ mesh: star, phase: 0 });

  const colors = [0xef4444, 0xfacc15, 0x38bdf8, 0xa855f7, 0x22c55e];
  for (let b = 0; b < 22; b++) {
    const frac = b / 22;
    const h = 1.15 + frac * 4.1;
    const rad = THREE.MathUtils.lerp(1.85, 0.45, frac);
    const ang = frac * Math.PI * 8;
    const hex = colors[b % colors.length];
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 8),
      new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 1.15,
        roughness: 0.25,
      })
    );
    bulb.position.set(Math.cos(ang) * rad, h, Math.sin(ang) * rad);
    group.add(bulb);
    ornaments.push({ mesh: bulb, phase: b * 0.55 });
  }

  // Stacked Christmas gift boxes at tree base
  const gifts: Array<[number, number, number, number, number, number]> = [
    [-1.0, 0.28, 0.7, 0.58, 0xdc2626, 0xfacc15],
    [1.05, 0.24, 0.65, 0.5, 0x2563eb, 0xf8fafc],
    [0.05, 0.22, 1.15, 0.46, 0x16a34a, 0xfbbf24],
    [-0.45, 0.22, -1.05, 0.48, 0x9333ea, 0xfde047],
  ];
  gifts.forEach(([gx, gy, gz, gs, boxCol, ribCol]) => {
    const gift = new THREE.Group();
    gift.position.set(gx, gy, gz);
    gift.rotation.y = gx * 0.8;
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(gs, gs * 0.85, gs),
      new THREE.MeshStandardMaterial({ color: boxCol, roughness: 0.55 })
    );
    const ribA = new THREE.Mesh(
      new THREE.BoxGeometry(gs + 0.03, gs * 0.88, gs * 0.2),
      new THREE.MeshStandardMaterial({ color: ribCol, roughness: 0.35 })
    );
    const ribB = new THREE.Mesh(
      new THREE.BoxGeometry(gs * 0.2, gs * 0.88, gs + 0.03),
      new THREE.MeshStandardMaterial({ color: ribCol, roughness: 0.35 })
    );
    gift.add(box, ribA, ribB);
    group.add(gift);
  });

  group.scale.setScalar(scale);
  return { group, ornaments };
}

export function createSnowmanProp(scale = 1): THREE.Group {
  const snowman = new THREE.Group();
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });
  const coalMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.5 });

  const sBot = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), snowMat);
  sBot.position.y = 0.5;
  const sMid = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), snowMat);
  sMid.position.y = 1.25;
  const sHead = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), snowMat);
  sHead.position.y = 1.82;
  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.05, 0.24, 8),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.7 })
  );
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.82, 0.34);
  const scarf = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.055, 8, 14),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 })
  );
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.56;
  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 12), coalMat);
  hatBrim.position.y = 2.06;
  const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.32, 12), coalMat);
  hatTop.position.y = 2.22;

  snowman.add(sBot, sMid, sHead, nose, scarf, hatBrim, hatTop);
  snowman.scale.setScalar(scale);
  return snowman;
}

export function applyChristmasThemeToWorld(
  world: WorldData,
  options: {
    mapId: MapId;
    matchMode: MatchMode;
    getHeight: (x: number, z: number) => number;
    waterLevel: number;
  }
): { ornaments: ChristmasOrnamentRef[] } {
  const ornaments: ChristmasOrnamentRef[] = [];
  const snowTint = new THREE.Color(0xeef6fc);
  const icyTint = new THREE.Color(0xcbdff2);
  const frostedPineTint = new THREE.Color(0xbce3f7);
  const tmpColor = new THREE.Color();

  // 1. Frost terrain vertex colors, ground materials, foliage & rocks into snowy winter look
  world.group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;

    const geo = mesh.geometry;
    const mat = mesh.material;

    // Instanced foliage / rocks (trees, crowns, boulders)
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
      const inst = mesh as THREE.InstancedMesh;
      if (inst.instanceColor) {
        for (let i = 0; i < inst.count; i++) {
          inst.getColorAt(i, tmpColor);
          if (tmpColor.g > tmpColor.r * 1.04) {
            // Green tree canopy -> snowy frosted evergreen
            tmpColor.lerp(frostedPineTint, i % 2 === 0 ? 0.56 : 0.42);
            inst.setColorAt(i, tmpColor);
          }
        }
        inst.instanceColor.needsUpdate = true;
      } else if (mat instanceof THREE.MeshStandardMaterial) {
        const c = mat.color;
        if (c.g > c.r * 1.05) {
          c.lerp(frostedPineTint, 0.55);
        } else if (Math.abs(c.r - c.g) < 0.08 && c.r > 0.28 && c.r < 0.55) {
          // Boulders frosted with snow
          c.lerp(icyTint, 0.45);
        }
      }
      return;
    }

    // Terrain meshes with vertex colors -> snow-covered hills & shores
    const colorAttr = geo?.getAttribute('color') as THREE.BufferAttribute | undefined;
    if (colorAttr && colorAttr.itemSize === 3) {
      for (let i = 0; i < colorAttr.count; i++) {
        tmpColor.setRGB(colorAttr.getX(i), colorAttr.getY(i), colorAttr.getZ(i));
        // Keep deep mountain slate slightly darker for ridge contrast; turn greens/sand to crisp snow
        const isDarkRock = tmpColor.r < 0.35 && tmpColor.g < 0.35 && tmpColor.b > 0.28;
        tmpColor.lerp(isDarkRock ? icyTint : snowTint, isDarkRock ? 0.55 : 0.84);
        colorAttr.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
      }
      colorAttr.needsUpdate = true;
    }

    // Ground/terrain planes & green foliage meshes (when no vertex colors)
    if (mat instanceof THREE.MeshStandardMaterial) {
      const name = (mesh.name || '').toLowerCase();
      const isRoad = /road|highway|asphalt|track|street/.test(name);
      if (isRoad) {
        mat.color.lerp(new THREE.Color(0x94a3b8), 0.28);
        return;
      }

      if (colorAttr) {
        // Detint underlying grass texture toward bright snow white
        mat.color.lerp(new THREE.Color(0xffffff), 0.7);
        mat.map = null;
        mat.roughness = 0.86;
        mat.needsUpdate = true;
      } else if (mat.color.g > mat.color.r * 1.12 && mat.color.g > mat.color.b * 1.1) {
        // Pure green lawn or bush/canopy -> frosty snow!
        const bbox = geo.boundingBox ?? (geo.computeBoundingBox(), geo.boundingBox);
        const isFlatGround = bbox ? bbox.max.y - bbox.min.y < 1.2 && (bbox.max.x - bbox.min.x > 8 || bbox.max.z - bbox.min.z > 8) : false;
        if (isFlatGround) {
          mat.map = null;
          mat.color.copy(snowTint);
          mat.roughness = 0.88;
          mat.needsUpdate = true;
        } else {
          mat.color.lerp(frostedPineTint, 0.52);
        }
      } else if (/terrain|ground/i.test(mesh.name || '')) {
        mat.color.lerp(snowTint, 0.68);
        mat.roughness = 0.86;
        mat.needsUpdate = true;
      }
    }
  });

  // 2. Place Festive 3D Christmas Trees & Snowmen around the active map
  const treeSpots: Array<{ x: number; z: number; scale: number; hasSnowman?: boolean }> = [];
  if (options.matchMode === 'treinamento') {
    treeSpots.push(
      { x: 24, z: -2.5, scale: 1.35, hasSnowman: true },
      { x: -19, z: 22, scale: 1.2, hasSnowman: true },
      { x: -24, z: -26, scale: 1.15 }
    );
  } else if (options.matchMode === 'gladiadores') {
    treeSpots.push(
      { x: 0, z: -25.5, scale: 1.25, hasSnowman: true },
      { x: 0, z: 25.5, scale: 1.25 },
      { x: -25.5, z: 0, scale: 1.15 },
      { x: 25.5, z: 0, scale: 1.15, hasSnowman: true }
    );
  } else if (options.mapId === 'laguna') {
    const lagunaSpots = [
      { x: 0, z: 185, scale: 1.5, hasSnowman: true },
      { x: 185, z: 15, scale: 1.45, hasSnowman: true },
      { x: -185, z: -15, scale: 1.45 },
      { x: -15, z: -185, scale: 1.5, hasSnowman: true },
    ];
    treeSpots.push(...lagunaSpots);
  } else {
    // Bermuda & Bermuda #2 POIs — place beside major landmarks without blocking doors
    POIS.slice(0, 8).forEach((poi, idx) => {
      const ang = idx * 1.15 + 0.4;
      treeSpots.push({
        x: poi.x + Math.cos(ang) * 26,
        z: poi.z + Math.sin(ang) * 26,
        scale: 1.45,
        hasSnowman: idx % 2 === 0,
      });
    });
  }

  for (const spot of treeSpots) {
    const ty = options.getHeight(spot.x, spot.z);
    if (!Number.isFinite(ty) || ty <= options.waterLevel + 0.4) continue;
    const { group: treeGrp, ornaments: treeOrns } = createChristmasTreeProp(spot.scale);
    treeGrp.position.set(spot.x, ty - 0.05, spot.z);
    world.group.add(treeGrp);
    ornaments.push(...treeOrns);
    world.treeObstacles.push({ x: spot.x, z: spot.z, radius: 1.1 * spot.scale });

    if (spot.hasSnowman) {
      const sx = spot.x + 2.8 * spot.scale;
      const sz = spot.z + 1.4 * spot.scale;
      const sy = options.getHeight(sx, sz);
      if (Number.isFinite(sy) && sy > options.waterLevel + 0.4) {
        const snowman = createSnowmanProp(spot.scale * 0.92);
        snowman.position.set(sx, sy - 0.04, sz);
        snowman.rotation.y = -spot.x * 0.01;
        world.group.add(snowman);
      }
    }
  }

  return { ornaments };
}
