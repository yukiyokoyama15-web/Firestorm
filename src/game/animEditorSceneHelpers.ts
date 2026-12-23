import * as THREE from 'three';
import { AnimPropType } from './animEditorTypes';

export function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface CameraHelperRig {
  root: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshBasicMaterial;
  frustum: THREE.LineSegments;
}

export function createCameraHelperRig(hexColor: string): CameraHelperRig {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.45,
    metalness: 0.65,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.18,
    metalness: 0.9,
  });
  const accentMat = new THREE.MeshBasicMaterial({ color: hexColor });

  // Main cinema body
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.56), bodyMat);
  root.add(body);

  // Front lens barrel pointing toward -Z (Three.js camera forward)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.24, 16), lensMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0, -0.36);
  root.add(barrel);

  // Glass optic ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.015, 8, 20), accentMat);
  ring.position.set(0, 0, -0.48);
  root.add(ring);

  // Top handle
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.34), bodyMat);
  handle.position.set(0, 0.2, 0.02);
  root.add(handle);

  // Status indicator stripe on top
  const recStripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.06), accentMat);
  recStripe.position.set(0, 0.155, -0.18);
  root.add(recStripe);

  // Film magazines (retro cinema silhouette)
  const reelGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.09, 18);
  const reelA = new THREE.Mesh(reelGeo, bodyMat);
  reelA.rotation.z = Math.PI / 2;
  reelA.position.set(0, 0.28, 0.14);
  root.add(reelA);
  const reelB = new THREE.Mesh(reelGeo, bodyMat);
  reelB.rotation.z = Math.PI / 2;
  reelB.position.set(0, 0.28, -0.14);
  root.add(reelB);

  // Frustum pyramid lines facing -Z
  const d = 1.4;
  const hw = 0.72;
  const hh = 0.42;
  const pts = [
    // corners
    0, 0, -0.45, -hw, hh, -d,
    0, 0, -0.45, hw, hh, -d,
    0, 0, -0.45, hw, -hh, -d,
    0, 0, -0.45, -hw, -hh, -d,
    // front frame
    -hw, hh, -d, hw, hh, -d,
    hw, hh, -d, hw, -hh, -d,
    hw, -hh, -d, -hw, -hh, -d,
    -hw, -hh, -d, -hw, hh, -d,
  ];
  const fGeo = new THREE.BufferGeometry();
  fGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const frustum = new THREE.LineSegments(
    fGeo,
    new THREE.LineBasicMaterial({ color: hexColor, transparent: true, opacity: 0.68 })
  );
  root.add(frustum);

  return { root, bodyMat, accentMat, frustum };
}

export interface PropRig {
  root: THREE.Group;
  primaryMat: THREE.MeshStandardMaterial;
  glowMat: THREE.MeshStandardMaterial;
  light?: THREE.PointLight | THREE.SpotLight;
  spotTarget?: THREE.Object3D;
}

export function createPropRig(type: AnimPropType, hexColor: string, emissive: number, intensity: number): PropRig {
  const root = new THREE.Group();
  const primaryMat = new THREE.MeshStandardMaterial({
    color: hexColor,
    roughness: 0.35,
    metalness: 0.3,
    emissive: hexColor,
    emissiveIntensity: emissive * 0.65,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.55,
    metalness: 0.78,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: hexColor,
    emissiveIntensity: Math.max(0.4, emissive * 1.35),
    roughness: 0.15,
    metalness: 0.1,
  });

  let light: THREE.PointLight | THREE.SpotLight | undefined;
  let spotTarget: THREE.Object3D | undefined;

  if (type === 'ring') {
    const outer = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.08, 16, 48), frameMat);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.038, 12, 48), glowMat);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.4), frameMat);
    base.position.y = -1.12;
    root.add(outer, inner, base);
  } else if (type === 'pillar') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 2.2, 16), frameMat);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.0, 0.62), glowMat);
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.34, 0.16, 16), primaryMat);
    capTop.position.y = 1.14;
    const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.16, 16), primaryMat);
    capBot.position.y = -1.14;
    root.add(shaft, strip, capTop, capBot);
  } else if (type === 'sphere') {
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 18), glowMat);
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.025, 10, 32), frameMat);
    ringA.rotation.x = Math.PI / 3;
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.025, 10, 32), primaryMat);
    ringB.rotation.y = Math.PI / 3;
    root.add(core, ringA, ringB);
    light = new THREE.PointLight(hexColor, Math.max(0.5, intensity * 2.5), 10);
    root.add(light);
  } else if (type === 'spotlight') {
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.46, 16), frameMat);
    housing.rotation.x = Math.PI / 3;
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.24, 16), glowMat);
    lens.position.set(0, -0.11, -0.2);
    lens.rotation.x = Math.PI / 3 + Math.PI;
    const yoke = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 8, 20, Math.PI), frameMat);
    yoke.position.y = 0.08;
    const beamGeo = new THREE.ConeGeometry(1.15, 3.8, 20, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: hexColor,
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, -1.85, -1.05);
    beam.rotation.x = 0.52;
    root.add(housing, lens, yoke, beam);

    const spot = new THREE.SpotLight(hexColor, Math.max(0.8, intensity * 5.2), 18, Math.PI / 5.5, 0.45, 1.2);
    spot.position.set(0, 0, 0);
    spotTarget = new THREE.Object3D();
    spotTarget.position.set(0, -3.5, -2.1);
    root.add(spot, spotTarget);
    spot.target = spotTarget;
    light = spot;
  } else {
    // Composite neon cube
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), primaryMat);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(0.94, 0.94, 0.94)),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })
    );
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.96), glowMat);
    root.add(box, edges, trim);
  }

  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.material !== glowMat) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });

  return { root, primaryMat, glowMat, light, spotTarget };
}

export interface StageScenarioSet {
  neonCity: THREE.Group;
  praiaSunset: THREE.Group;
  arenaGold: THREE.Group;
  neonStage: THREE.Group;
  dispose: () => void;
}

export function createStageScenarios(): StageScenarioSet {
  const neonCity = new THREE.Group();
  const bldgDark = new THREE.MeshStandardMaterial({ color: 0x0b1020, roughness: 0.72, metalness: 0.3 });
  const neonPink = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  const neonCyan = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const citySpecs = [
    [-7.5, 4.5, -8, 2.2, 9, 2.0, neonCyan],
    [-4.8, 3.2, -9.2, 2.4, 6.4, 2.2, neonPink],
    [-1.8, 5.2, -10.5, 2.8, 10.4, 2.4, neonCyan],
    [1.6, 3.9, -9.8, 2.5, 7.8, 2.1, neonPink],
    [4.6, 5.0, -9.0, 2.4, 10.0, 2.2, neonCyan],
    [7.6, 3.5, -7.8, 2.2, 7.0, 2.0, neonPink],
  ] as const;
  for (const [x, y, z, w, h, d, stripMat] of citySpecs) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bldgDark);
    tower.position.set(x, y, z);
    neonCity.add(tower);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, h * 0.85, 0.14), stripMat);
    strip.position.set(x + (x < 0 ? w * 0.42 : -w * 0.42), y, z + d * 0.51);
    neonCity.add(strip);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(w * 0.6, 0.22, 0.1), stripMat);
    sign.position.set(x, y * 1.15, z + d * 0.52);
    neonCity.add(sign);
  }
  const roadLineMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.75 });
  for (let i = -2; i <= 2; i++) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 1.3), roadLineMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.03, i * 2.2 - 3);
    neonCity.add(dash);
  }
  neonCity.visible = false;

  const praiaSunset = new THREE.Group();
  const sunDisc = new THREE.Mesh(
    new THREE.CircleGeometry(4.4, 48),
    new THREE.MeshBasicMaterial({ color: 0xfb923c })
  );
  sunDisc.position.set(0, 2.8, -11.5);
  praiaSunset.add(sunDisc);
  const sunGlow = new THREE.Mesh(
    new THREE.CircleGeometry(5.6, 48),
    new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.3 })
  );
  sunGlow.position.set(0, 2.8, -11.7);
  praiaSunset.add(sunGlow);
  const oceanRing = new THREE.Mesh(
    new THREE.RingGeometry(4.8, 17.5, 64),
    new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.25, metalness: 0.55 })
  );
  oceanRing.rotation.x = -Math.PI / 2;
  oceanRing.position.y = 0.015;
  praiaSunset.add(oceanRing);
  // Stylized palm silhouettes flanking the beach stage
  const palmMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.9 });
  for (const side of [-1, 1]) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 4.6, 8), palmMat);
    trunk.position.set(side * 4.9, 2.1, -3.5);
    trunk.rotation.z = side * 0.18;
    praiaSunset.add(trunk);
    for (let f = 0; f < 5; f++) {
      const frond = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.42), palmMat);
      const ang = (f / 5) * Math.PI * 2;
      frond.position.set(
        side * 4.5 + Math.cos(ang) * 0.95,
        4.35,
        -3.5 + Math.sin(ang) * 0.95
      );
      frond.rotation.y = -ang;
      frond.rotation.z = -0.25;
      praiaSunset.add(frond);
    }
  }
  praiaSunset.visible = false;

  const arenaGold = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.25,
    metalness: 0.85,
    emissive: 0xb45309,
    emissiveIntensity: 0.25,
  });
  const colMat = new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.55, metalness: 0.5 });
  for (let i = 0; i < 6; i++) {
    const ang = (i / 5) * Math.PI - Math.PI / 2;
    const px = Math.sin(ang) * 6.0;
    const pz = -Math.cos(ang) * 5.6 - 0.6;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 5.2, 12), colMat);
    pillar.position.set(px, 2.6, pz);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.06, 8, 24), goldMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(px, 4.9, pz);
    arenaGold.add(pillar, band);
  }
  const arch = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.16, 12, 64, Math.PI), goldMat);
  arch.position.set(0, 0.2, -5.2);
  arenaGold.add(arch);
  arenaGold.visible = false;

  const neonStage = new THREE.Group();
  const archCyan = new THREE.Mesh(
    new THREE.TorusGeometry(4.8, 0.09, 10, 64, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee })
  );
  archCyan.position.set(0, 0.0, -4.4);
  const archPurple = new THREE.Mesh(
    new THREE.TorusGeometry(5.6, 0.09, 10, 64, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0xa855f7 })
  );
  archPurple.position.set(0, 0.0, -5.1);
  neonStage.add(archCyan, archPurple);
  neonStage.visible = false;

  return {
    neonCity,
    praiaSunset,
    arenaGold,
    neonStage,
    dispose: () => {
      disposeSceneGroup(neonCity);
      disposeSceneGroup(praiaSunset);
      disposeSceneGroup(arenaGold);
      disposeSceneGroup(neonStage);
    },
  };
}

export function disposeSceneGroup(obj: THREE.Object3D): void {
  obj.userData.disposed = true;
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const origMat = mesh.userData?.__origMat as THREE.Material | THREE.Material[] | undefined;
    if (origMat) {
      if (Array.isArray(origMat)) origMat.forEach((m) => m.dispose());
      else origMat.dispose();
      delete mesh.userData.__origMat;
    } else if (mesh.material) {
      if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
      else mesh.material.dispose();
    }
  });
}
