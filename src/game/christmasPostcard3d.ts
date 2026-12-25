import * as THREE from 'three';
import { animateCharacterRig, attachSantaHatToRig, createCharacterModel, updateGearVisuals } from './models';
import { CharacterId } from './types';

export type ChristmasPostcardAngle = 'hero' | 'campfire' | 'wide';

function makeSoftSnowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(235,248,255,0.85)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makeSkyDomeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#04091a');
    grad.addColorStop(0.45, '#0b1d3d');
    grad.addColorStop(0.82, '#173663');
    grad.addColorStop(1, '#264d7d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle festive aurora wash
    const aur = ctx.createRadialGradient(350, 155, 10, 350, 155, 220);
    aur.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
    aur.addColorStop(0.5, 'rgba(16, 185, 129, 0.12)');
    aur.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = aur;
    ctx.fillRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export async function renderChristmasPostcard3D(
  angle: ChristmasPostcardAngle = 'hero'
): Promise<string> {
  const width = 1920;
  const height = 1080;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setSize(width, height, false);
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = makeSkyDomeTexture();
  scene.fog = new THREE.FogExp2(0x0d1f3f, 0.02);

  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 140);
  if (angle === 'campfire') {
    camera.position.set(2.9, 2.05, 6.9);
    camera.lookAt(-0.4, 1.32, 0.25);
  } else if (angle === 'wide') {
    camera.position.set(-0.6, 2.95, 10.6);
    camera.lookAt(0, 1.5, -0.4);
  } else {
    camera.position.set(0.15, 1.82, 6.85);
    camera.lookAt(0.0, 1.38, 0.2);
  }

  // --- STUDIO + WINTER MOONLIGHT + CAMPFIRE LIGHTING ---
  const hemi = new THREE.HemisphereLight(0xbfe3ff, 0xcbd5e1, 1.15);
  scene.add(hemi);

  const moonLight = new THREE.DirectionalLight(0xe0f2fe, 1.65);
  moonLight.position.set(-10, 18, 12);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.near = 1;
  moonLight.shadow.camera.far = 55;
  moonLight.shadow.camera.left = -14;
  moonLight.shadow.camera.right = 14;
  moonLight.shadow.camera.top = 14;
  moonLight.shadow.camera.bottom = -14;
  moonLight.shadow.bias = -0.0005;
  scene.add(moonLight);

  // Soft front studio fill so squad faces and details read crystal-clear
  const frontFill = new THREE.DirectionalLight(0xfff1e0, 0.72);
  frontFill.position.set(2.5, 3.2, 8.5);
  scene.add(frontFill);

  // Crisp cyan icy rim backlight
  const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.9);
  rimLight.position.set(8, 6, -9);
  scene.add(rimLight);

  // Warm campfire bounce light
  const hearthLight = new THREE.PointLight(0xf97316, 6.2, 16, 1.5);
  hearthLight.position.set(-2.2, 1.15, 2.25);
  hearthLight.castShadow = true;
  hearthLight.shadow.mapSize.set(1024, 1024);
  scene.add(hearthLight);

  // Warm Christmas tree starlight
  const treeLight = new THREE.PointLight(0xfbbf24, 4.8, 18, 1.4);
  treeLight.position.set(0.0, 3.8, -1.7);
  scene.add(treeLight);

  // --- GLOWING 3D MOON & STARS ---
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(2.1, 28, 24),
    new THREE.MeshBasicMaterial({ color: 0xf0f9ff })
  );
  moonMesh.position.set(-11.5, 11.2, -32);
  scene.add(moonMesh);

  const moonHalo = new THREE.Mesh(
    new THREE.SphereGeometry(3.4, 24, 20),
    new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.22 })
  );
  moonHalo.position.copy(moonMesh.position);
  scene.add(moonHalo);

  const starCount = 340;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const ang = ((i * 137.5) % 360) * (Math.PI / 180);
    const dist = 28 + (i % 17) * 2.5;
    starPos[i * 3] = Math.cos(ang) * dist;
    starPos[i * 3 + 1] = 4.5 + ((i * 73) % 24);
    starPos[i * 3 + 2] = -Math.abs(Math.sin(ang) * dist) - 10;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starPts = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xf8fafc, size: 0.24, transparent: true, opacity: 0.9 })
  );
  scene.add(starPts);

  // --- SNOWY GROUND & SCULPTED DRIFTS ---
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.88,
    metalness: 0.02,
  });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(65, 64), snowMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2;
    const r = 13 + (i % 3) * 5.2;
    const drift = new THREE.Mesh(new THREE.SphereGeometry(4.0 + (i % 3) * 1.4, 16, 12), snowMat);
    drift.scale.set(1.8, 0.36, 1.3);
    drift.position.set(Math.cos(ang) * r, -0.35, Math.sin(ang) * r - 2.5);
    drift.receiveShadow = true;
    scene.add(drift);
  }

  // --- RING OF SNOW-COVERED PINE TREES ---
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.82 });
  const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });

  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    if (Math.sin(ang) > 0.38 && Math.abs(Math.cos(ang)) < 0.72) continue; // keep front open for camera
    const dist = 8.6 + (i % 4) * 2.9;
    const pine = new THREE.Group();
    pine.position.set(Math.cos(ang) * dist, 0, Math.sin(ang) * dist - 1.8);
    pine.scale.setScalar(0.88 + (i % 4) * 0.25);

    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 1.2, 8), trunkMat);
    tr.position.y = 0.6;
    tr.castShadow = true;
    pine.add(tr);
    for (let tier = 0; tier < 3; tier++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.5 - tier * 0.32, 1.9 - tier * 0.2, 10), pineMat);
      cone.position.y = 1.65 + tier * 1.1;
      cone.castShadow = true;
      cone.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.16 - tier * 0.24, 0.52, 10), snowCapMat);
      cap.position.y = cone.position.y + 0.68;
      pine.add(cone, cap);
    }
    scene.add(pine);
  }

  // --- COZY ALPINE LOG CABIN (LEFT-BACK) ---
  const cabin = new THREE.Group();
  cabin.position.set(-5.8, 0, -4.9);
  cabin.rotation.y = 0.48;
  const cabinWalls = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 2.4, 3.0),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 })
  );
  cabinWalls.position.y = 1.2;
  cabinWalls.castShadow = true;
  cabinWalls.receiveShadow = true;

  const roofL = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.24, 3.5), snowCapMat);
  roofL.position.set(-0.98, 2.86, 0);
  roofL.rotation.z = 0.56;
  roofL.castShadow = true;
  const roofR = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.24, 3.5), snowCapMat);
  roofR.position.set(0.98, 2.86, 0);
  roofR.rotation.z = -0.56;
  roofR.castShadow = true;

  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 1.4, 0.55),
    new THREE.MeshStandardMaterial({ color: 0x44403c, roughness: 0.9 })
  );
  chimney.position.set(1.0, 3.4, -0.55);

  const glowWinMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.1,
  });
  [-0.95, 0.95].forEach((wx) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.72, 0.1), glowWinMat);
    win.position.set(wx, 1.35, 1.52);
    cabin.add(win);
  });
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 1.45, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.85 })
  );
  door.position.set(0, 0.72, 1.52);
  // Chimney smoke puffs
  const smokeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0.55,
    roughness: 1,
  });
  for (let si = 0; si < 4; si++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.24 + si * 0.11, 10, 10), smokeMat);
    puff.position.set(1.05 + si * 0.18, 4.3 + si * 0.45, -0.55);
    cabin.add(puff);
  }
  cabin.add(cabinWalls, roofL, roofR, chimney, door);
  scene.add(cabin);

  // --- GRAND DECORATED CHRISTMAS TREE (CENTER-BACK) ---
  const tree = new THREE.Group();
  tree.position.set(0.0, 0, -2.15);
  const treeTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 1.15, 10), trunkMat);
  treeTrunk.position.y = 0.58;
  treeTrunk.castShadow = true;
  tree.add(treeTrunk);
  const treeGreen = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.72 });
  for (let t = 0; t < 4; t++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.35 - t * 0.44, 1.95 - t * 0.14, 16), treeGreen);
    cone.position.y = 1.65 + t * 1.14;
    cone.castShadow = true;
    cone.receiveShadow = true;
    tree.add(cone);
  }
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 2.8,
    roughness: 0.15,
  });
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), starMat);
  star.position.y = 6.22;
  tree.add(star);

  const ornamentColors = [0xef4444, 0xfacc15, 0x38bdf8, 0xa855f7, 0x22c55e];
  for (let b = 0; b < 42; b++) {
    const frac = b / 42;
    const h = 1.15 + frac * 4.55;
    const rad = THREE.MathUtils.lerp(2.08, 0.46, frac);
    const ang = frac * Math.PI * 11;
    const hex = ornamentColors[b % ornamentColors.length];
    const bMat = new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: 1.4,
      roughness: 0.22,
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 12), bMat);
    bulb.position.set(Math.cos(ang) * rad, h, Math.sin(ang) * rad);
    tree.add(bulb);
  }
  scene.add(tree);

  // --- WRAPPED CHRISTMAS GIFT BOXES ---
  const giftSpecs: Array<[number, number, number, number, number, number]> = [
    [-1.45, 0.28, -0.95, 0.62, 0xdc2626, 0xfacc15],
    [1.45, 0.24, -1.0, 0.54, 0x2563eb, 0xf8fafc],
    [-0.55, 0.22, -0.7, 0.48, 0x16a34a, 0xfbbf24],
    [0.75, 0.32, -0.82, 0.68, 0x9333ea, 0xfde047],
    [2.35, 0.22, -0.2, 0.5, 0x0ea5e9, 0xfef08a],
    [-2.55, 0.2, -0.7, 0.46, 0xf59e0b, 0xdc2626],
  ];
  giftSpecs.forEach(([gx, gy, gz, gs, boxCol, ribCol]) => {
    const gift = new THREE.Group();
    gift.position.set(gx, gy, gz);
    gift.rotation.y = gx * 0.7;
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(gs, gs * 0.85, gs),
      new THREE.MeshStandardMaterial({ color: boxCol, roughness: 0.5 })
    );
    box.castShadow = true;
    box.receiveShadow = true;
    const ribA = new THREE.Mesh(
      new THREE.BoxGeometry(gs + 0.03, gs * 0.88, gs * 0.2),
      new THREE.MeshStandardMaterial({ color: ribCol, roughness: 0.3 })
    );
    const ribB = new THREE.Mesh(
      new THREE.BoxGeometry(gs * 0.2, gs * 0.88, gs + 0.03),
      new THREE.MeshStandardMaterial({ color: ribCol, roughness: 0.3 })
    );
    gift.add(box, ribA, ribB);
    scene.add(gift);
  });

  // --- CHEERFUL SNOWMAN (RIGHT) ---
  const snowman = new THREE.Group();
  snowman.position.set(3.45, 0, -0.15);
  snowman.rotation.y = -0.45;
  const sBot = new THREE.Mesh(new THREE.SphereGeometry(0.56, 16, 14), snowMat);
  sBot.position.y = 0.5;
  sBot.castShadow = true;
  const sMid = new THREE.Mesh(new THREE.SphereGeometry(0.41, 16, 14), snowMat);
  sMid.position.y = 1.25;
  sMid.castShadow = true;
  const sHead = new THREE.Mesh(new THREE.SphereGeometry(0.29, 16, 14), snowMat);
  sHead.position.y = 1.82;
  sHead.castShadow = true;
  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.05, 0.26, 8),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.65 })
  );
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.82, 0.35);
  const scarf = new THREE.Mesh(
    new THREE.TorusGeometry(0.29, 0.06, 8, 16),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65 })
  );
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.56;
  const coalMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.5 });
  [-0.09, 0.09].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), coalMat);
    eye.position.set(ex, 1.89, 0.26);
    snowman.add(eye);
  });
  const topHatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 14), coalMat);
  topHatBrim.position.y = 2.06;
  const topHatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.32, 14), coalMat);
  topHatTop.position.y = 2.22;
  snowman.add(sBot, sMid, sHead, nose, scarf, topHatBrim, topHatTop);
  scene.add(snowman);

  // --- CRACKLING STONE-RINGED CAMPFIRE (LEFT FOREGROUND) ---
  const campfire = new THREE.Group();
  campfire.position.set(-2.2, 0, 2.25);
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9 });
  for (let si = 0; si < 10; si++) {
    const sa = (si / 10) * Math.PI * 2;
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), stoneMat);
    stone.position.set(Math.cos(sa) * 0.52, 0.09, Math.sin(sa) * 0.52);
    stone.castShadow = true;
    campfire.add(stone);
  }
  const logMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.92 });
  for (let li = 0; li < 4; li++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.85, 8), logMat);
    log.rotation.z = Math.PI / 2 - 0.16;
    log.rotation.y = (li / 4) * Math.PI;
    log.position.y = 0.16;
    campfire.add(log);
  }
  const fireOuter = new THREE.Mesh(
    new THREE.ConeGeometry(0.36, 0.86, 10),
    new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 })
  );
  fireOuter.position.y = 0.5;
  const fireInner = new THREE.Mesh(
    new THREE.ConeGeometry(0.2, 0.55, 10),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  fireInner.position.y = 0.38;
  campfire.add(fireOuter, fireInner);

  for (let ei = 0; ei < 18; ei++) {
    const ember = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.045, 0.045),
      new THREE.MeshBasicMaterial({ color: ei % 2 === 0 ? 0xfef08a : 0xf97316 })
    );
    ember.position.set(
      (Math.sin(ei * 2.1) * 0.32),
      0.65 + (ei % 6) * 0.24,
      (Math.cos(ei * 1.7) * 0.32)
    );
    campfire.add(ember);
  }
  scene.add(campfire);

  // --- KAEL & HIS 3D SQUAD POSING FOR THE HOLIDAY POSTCARD ---
  interface SquadPoseSpec {
    id: CharacterId;
    x: number;
    z: number;
    yaw: number;
    scale: number;
    pose: 'kaelHero' | 'waveBoth' | 'salute' | 'coolArms' | 'cheer';
  }
  const squadSpecs: SquadPoseSpec[] = [
    { id: 'kael', x: 0.0, z: 1.55, yaw: 0.04, scale: 1.12, pose: 'kaelHero' },
    { id: 'kelly', x: 1.38, z: 0.95, yaw: -0.26, scale: 1.01, pose: 'waveBoth' },
    { id: 'hayato', x: -1.38, z: 0.92, yaw: 0.32, scale: 1.02, pose: 'coolArms' },
    { id: 'valk', x: 2.35, z: 0.15, yaw: -0.45, scale: 0.99, pose: 'cheer' },
    { id: 'krono', x: -2.2, z: 0.05, yaw: 0.44, scale: 1.02, pose: 'salute' },
    { id: 'elgato', x: -0.82, z: 1.95, yaw: 0.22, scale: 0.9, pose: 'waveBoth' },
  ];

  squadSpecs.forEach((spec) => {
    const rig = createCharacterModel(spec.id);
    if (spec.id === 'kael') {
      updateGearVisuals(rig, 1, 0, 1);
    }
    attachSantaHatToRig(rig);
    rig.root.position.set(spec.x, 0, spec.z);
    rig.root.rotation.y = spec.yaw;
    rig.root.scale.setScalar(spec.scale);

    // Enable shadow casting on all character parts
    rig.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    // Natural expressive 3D postcard poses driven by the game's real rig animator
    if (spec.pose === 'kaelHero') {
      // Kael waving cheerfully ("dando tchau") right in the center!
      animateCharacterRig(rig, 0.72, 0, { emoteId: 'wave', emoteTime: 0.72, hasWeapon: false });
      rig.torso.rotation.z = -0.07;
      rig.bodyPivot.rotation.y = 0.04;
      rig.rightArm.rotation.set(-2.68, 0, 0.46);
      rig.rightElbow.rotation.set(0, 0, 0);
      rig.rightElbow.rotation.x = -0.28;
      rig.leftArm.rotation.set(-0.22, 0, -0.44);
      rig.leftElbow.rotation.set(0, 0, 0);
      rig.leftElbow.rotation.x = -1.12;
      rig.head.rotation.set(0, 0, 0.1);
    } else if (spec.pose === 'waveBoth') {
      animateCharacterRig(rig, 0.95, 0, { emoteId: 'applause', emoteTime: 0.95, hasWeapon: false });
    } else if (spec.pose === 'coolArms') {
      animateCharacterRig(rig, 0.65, 0, { emoteId: 'laugh', emoteTime: 0.65, hasWeapon: false });
    } else if (spec.pose === 'salute') {
      animateCharacterRig(rig, 0.85, 0, { emoteId: 'booyah_dance', emoteTime: 0.85, hasWeapon: false });
    } else {
      animateCharacterRig(rig, 0.8, 0, { emoteId: 'wave', emoteTime: 0.8, hasWeapon: false });
    }

    scene.add(rig.root);
  });

  // --- SOFT BOKEH FALLING 3D SNOWFLAKES ---
  const flakeCount = 520;
  const flakePos = new Float32Array(flakeCount * 3);
  for (let i = 0; i < flakeCount; i++) {
    flakePos[i * 3] = (((i * 97) % 1000) / 1000 - 0.5) * 18;
    flakePos[i * 3 + 1] = 0.4 + (((i * 53) % 1000) / 1000) * 9.5;
    flakePos[i * 3 + 2] = (((i * 193) % 1000) / 1000 - 0.35) * 16;
  }
  const flakeGeo = new THREE.BufferGeometry();
  flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3));
  const snowTex = makeSoftSnowTexture();
  const snowMatPts = new THREE.PointsMaterial({
    map: snowTex,
    color: 0xffffff,
    size: 0.19,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const snowPts = new THREE.Points(flakeGeo, snowMatPts);
  scene.add(snowPts);

  // Render the 1920x1080 3D scene frame
  renderer.render(scene, camera);

  // Composite onto 1920x1080 postcard canvas (white postcard frame + corner Firestorm logo)
  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const ctx = outCanvas.getContext('2d');
  if (ctx) {
    // 1. Crisp vintage white postcard outer mat
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, width, height);

    const pad = 26;
    ctx.save();
    ctx.shadowColor = 'rgba(2, 6, 23, 0.35)';
    ctx.shadowBlur = 18;
    ctx.drawImage(renderer.domElement, pad, pad, width - pad * 2, height - pad * 2);
    ctx.restore();

    // 2. Subtle delicate festive inner postcard hairline border
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(pad + 14, pad + 14, width - (pad + 14) * 2, height - (pad + 14) * 2);

    ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad + 22, pad + 22, width - (pad + 22) * 2, height - (pad + 22) * 2);

    // 3. Subtle postcard stamp greeting in top-left corner (optional light watermark)
    ctx.save();
    ctx.fillStyle = 'rgba(9, 9, 11, 0.52)';
    const pillW = 310;
    const pillH = 44;
    const px = pad + 32;
    const py = pad + 32;
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.font = '900 18px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('BOAS FESTAS · KAEL & TROPA', px + 18, py + pillH / 2);
    ctx.restore();

    // 4. Firestorm Emblem + Tactical Knife Wordmark neatly tucked in bottom-right corner ("no cantinho")
    ctx.save();
    const badgeW = 300;
    const badgeH = 74;
    const bx = width - pad - 28 - badgeW;
    const by = height - pad - 28 - badgeH;

    // Dark glass badge with golden trim
    ctx.fillStyle = 'rgba(9, 9, 11, 0.8)';
    ctx.beginPath();
    ctx.roundRect(bx, by, badgeW, badgeH, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Draw tactical golden knife icon matching SplashScreen wordmark
    const kx = bx + 20;
    const ky = by + 9;
    const bladeGrad = ctx.createLinearGradient(kx, ky, kx, ky + 54);
    bladeGrad.addColorStop(0, '#fef08a');
    bladeGrad.addColorStop(0.55, '#f59e0b');
    bladeGrad.addColorStop(1, '#ea580c');
    ctx.fillStyle = bladeGrad;
    ctx.beginPath();
    ctx.moveTo(kx + 12, ky);
    ctx.lineTo(kx + 19, ky + 10);
    ctx.lineTo(kx + 17, ky + 36);
    ctx.lineTo(kx + 7, ky + 36);
    ctx.lineTo(kx + 7, ky + 10);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(kx + 3, ky + 36, 18, 4);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(kx + 8, ky + 40, 8, 12);
    ctx.beginPath();
    ctx.moveTo(kx + 7, ky + 52);
    ctx.lineTo(kx + 17, ky + 52);
    ctx.lineTo(kx + 12, ky + 56);
    ctx.closePath();
    ctx.fill();

    // FIRESTORM + ROYALE typography
    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic 900 32px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('FIRESTORM', bx + 54, by + 40);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '900 13px system-ui, -apple-system, sans-serif';
    ctx.fillText('ROYALE · NATAL 3D', bx + 57, by + 60);
    ctx.restore();
  }

  const dataUrl = outCanvas.toDataURL('image/png');

  // Dispose WebGL resources cleanly
  snowTex.dispose();
  if (scene.background instanceof THREE.Texture) scene.background.dispose();
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
  });
  renderer.dispose();

  return dataUrl;
}
