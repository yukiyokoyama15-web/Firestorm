import * as THREE from 'three';
import { CarModelId, CarSkinSpec } from './types';
import { CAR_MODELS, getCarSkin } from './carCatalog';

export interface BuiltCarModel {
  group: THREE.Group;
  wheels: THREE.Group[];
  carId: CarModelId;
  skinId: string;
}

let cachedCarbonTex: THREE.CanvasTexture | null = null;
let cachedTireTreadTex: THREE.CanvasTexture | null = null;
const cachedPlateTextures = new Map<string, THREE.CanvasTexture>();

function createCarbonFiberTexture(): THREE.CanvasTexture {
  if (cachedCarbonTex) return cachedCarbonTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0e1014';
  ctx.fillRect(0, 0, 128, 128);
  const cell = 16;
  for (let y = 0; y < 128; y += cell) {
    for (let x = 0; x < 128; x += cell) {
      const diag = ((x / cell) + (y / cell)) % 2 === 0;
      const g = ctx.createLinearGradient(x, y, x + cell, y + cell);
      if (diag) {
        g.addColorStop(0, '#14171d');
        g.addColorStop(0.5, '#2b303a');
        g.addColorStop(1, '#12151a');
      } else {
        g.addColorStop(0, '#0a0c0f');
        g.addColorStop(0.5, '#1d2128');
        g.addColorStop(1, '#090b0e');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x, y, cell, cell);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = 4;
  cachedCarbonTex = tex;
  return tex;
}

function createTireTreadTexture(): THREE.CanvasTexture {
  if (cachedTireTreadTex) return cachedTireTreadTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#111317';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#07080a';
  ctx.fillRect(28, 0, 8, 128);
  ctx.fillRect(60, 0, 8, 128);
  ctx.fillRect(92, 0, 8, 128);
  for (let y = 0; y < 128; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(28, y + 8);
    ctx.lineTo(28, y + 12);
    ctx.lineTo(0, y + 4);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(128, y);
    ctx.lineTo(100, y + 8);
    ctx.lineTo(100, y + 12);
    ctx.lineTo(128, y + 4);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  cachedTireTreadTex = tex;
  return tex;
}

function createPlateTexture(text: string, bgHex = '#f8fafc', fgHex = '#0f172a'): THREE.CanvasTexture {
  const key = `${text}_${bgHex}_${fgHex}`;
  const existing = cachedPlateTextures.get(key);
  if (existing) return existing;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 120);
  ctx.fillStyle = '#065f46';
  ctx.fillRect(14, 14, 228, 22);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('JDM · SPEC-II', 128, 30);
  ctx.fillStyle = fgHex;
  ctx.font = '900 44px monospace';
  ctx.fillText(text, 128, 92);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedPlateTextures.set(key, tex);
  return tex;
}

function createIntercoolerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? '#e2e8f0' : '#475569';
    ctx.fillRect(0, y, 256, 4);
  }
  ctx.fillStyle = '#1e293b';
  for (let x = 0; x < 256; x += 6) {
    ctx.fillRect(x, 0, 1, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSideLiveryTexture(skin: CarSkinSpec): THREE.CanvasTexture | null {
  if (skin.pattern === 'solid' || skin.pattern === 'panda_carbon') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 128);

  const sec = '#' + (skin.secondaryColor ?? skin.accentColor).toString(16).padStart(6, '0');
  const acc = '#' + skin.accentColor.toString(16).padStart(6, '0');

  if (skin.pattern === 'r34_stripes') {
    // Classic street silver + bold royal blue geometric side slashes
    ctx.fillStyle = sec;
    ctx.beginPath();
    ctx.moveTo(40, 118);
    ctx.lineTo(155, 118);
    ctx.lineTo(310, 18);
    ctx.lineTo(255, 18);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(190, 118);
    ctx.lineTo(260, 118);
    ctx.lineTo(415, 22);
    ctx.lineTo(368, 22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = acc;
    ctx.fillRect(10, 96, 492, 10);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 108, 512, 14);
    // Checkered flag blocks near rear quarter
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 2; j++) {
        ctx.fillStyle = (i + j) % 2 === 0 ? '#0f172a' : '#f8fafc';
        ctx.fillRect(365 + i * 18, 66 + j * 14, 16, 12);
      }
    }
  } else if (skin.pattern === 'nismo_ztune') {
    // Sleek Nismo red/black diagonal slash
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.moveTo(150, 116);
    ctx.lineTo(490, 116);
    ctx.lineTo(465, 84);
    ctx.lineTo(185, 84);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = sec;
    ctx.beginPath();
    ctx.moveTo(120, 98);
    ctx.lineTo(468, 98);
    ctx.lineTo(454, 72);
    ctx.lineTo(155, 72);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'italic 900 22px sans-serif';
    ctx.fillText('NISMO Z-TUNE', 235, 64);
  } else if (skin.pattern === 'supra_street') {
    // Iconic vibrant street side decal (lime/slate energy stripe)
    ctx.fillStyle = sec;
    ctx.beginPath();
    ctx.moveTo(75, 112);
    ctx.lineTo(455, 112);
    ctx.lineTo(420, 32);
    ctx.lineTo(368, 48);
    ctx.lineTo(315, 74);
    ctx.lineTo(150, 82);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = acc;
    ctx.beginPath();
    ctx.moveTo(110, 114);
    ctx.lineTo(430, 114);
    ctx.lineTo(400, 62);
    ctx.lineTo(295, 88);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(92, 92, 240, 5);
  } else if (skin.pattern === 'rx7_drift') {
    // Drift slashes in cyan + crisp white
    ctx.fillStyle = sec;
    for (let i = 0; i < 3; i++) {
      const bx = 90 + i * 95;
      ctx.beginPath();
      ctx.moveTo(bx, 118);
      ctx.lineTo(bx + 54, 118);
      ctx.lineTo(bx + 125, 18);
      ctx.lineTo(bx + 82, 18);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'italic 900 24px sans-serif';
    ctx.fillText('DRIFT SPEC', 210, 108);
  } else if (skin.pattern === 'hyper_neon') {
    ctx.fillStyle = acc;
    ctx.fillRect(24, 96, 464, 7);
    ctx.fillStyle = sec;
    ctx.beginPath();
    ctx.moveTo(110, 86);
    ctx.lineTo(440, 86);
    ctx.lineTo(465, 68);
    ctx.lineTo(140, 68);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeBodyMaterial(skin: CarSkinSpec): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: skin.bodyColor,
    metalness: skin.metalness,
    roughness: skin.roughness,
    clearcoat: skin.clearcoat,
    clearcoatRoughness: 0.06,
    reflectivity: 1.0,
  });
  if (skin.iridescence) {
    mat.iridescence = skin.iridescence;
    mat.iridescenceIOR = 1.45;
    mat.iridescenceThicknessRange = [220, 560];
  }
  return mat;
}

function makeCarbonMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    map: createCarbonFiberTexture(),
    color: 0x3b3f47,
    metalness: 0.35,
    roughness: 0.28,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
}

/**
 * Builds a high-detail multi-spoke forged wheel (e.g. Volk TE37 / 5-spoke deep-dish)
 * Structure matches engine.ts rotation contract:
 *  - wheelGroup.rotation.y steers the front wheels
 *  - wheelGroup.children[0] (spinGroup) rotates on X while driving
 *  - wheelGroup.children[1] (caliper) stays fixed in place!
 */
function buildSportWheel(
  radius: number,
  width: number,
  rimHex: number,
  caliperHex: number,
  spokes: number,
  isLeftSide: boolean
): THREE.Group {
  const wheelGroup = new THREE.Group();
  const spinGroup = new THREE.Group();
  wheelGroup.add(spinGroup);

  const outerSign = isLeftSide ? 1 : -1;

  const tireMat = new THREE.MeshStandardMaterial({
    map: createTireTreadTexture(),
    color: 0x16181d,
    roughness: 0.86,
    metalness: 0.05,
  });
  const sidewallMat = new THREE.MeshStandardMaterial({
    color: 0x0d0f13,
    roughness: 0.78,
    metalness: 0.08,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimHex,
    roughness: 0.22,
    metalness: 0.88,
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.16,
    metalness: 0.95,
  });
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.35,
    metalness: 0.88,
  });

  // Main tire tread cylinder (aligned along X axis)
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  spinGroup.add(tire);

  // Rounded tire shoulder torus rings
  const rimRadius = radius * 0.68;
  [-1, 1].forEach((s) => {
    const sh = new THREE.Mesh(
      new THREE.TorusGeometry(radius - 0.025, 0.032, 8, 22),
      sidewallMat
    );
    sh.rotation.y = Math.PI / 2;
    sh.position.x = s * (width * 0.5 - 0.026);
    spinGroup.add(sh);
  });

  // Outer polished deep-dish lip barrel
  const lip = new THREE.Mesh(
    new THREE.TorusGeometry(rimRadius, 0.024, 10, 22),
    barrelMat
  );
  lip.rotation.y = Math.PI / 2;
  lip.position.x = outerSign * (width * 0.5 + 0.004);
  spinGroup.add(lip);

  // Recessed inner dark dish backing
  const innerDishGeo = new THREE.CylinderGeometry(rimRadius - 0.01, rimRadius - 0.01, width * 0.72, 20);
  innerDishGeo.rotateZ(Math.PI / 2);
  const innerDish = new THREE.Mesh(
    innerDishGeo,
    new THREE.MeshStandardMaterial({ color: 0x0b0d11, roughness: 0.5, metalness: 0.6 })
  );
  innerDish.position.x = -outerSign * 0.02;
  spinGroup.add(innerDish);

  // Drilled steel brake rotor
  const rotorGeo = new THREE.CylinderGeometry(rimRadius * 0.74, rimRadius * 0.74, 0.036, 18);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);
  rotor.position.x = outerSign * (width * 0.24);
  spinGroup.add(rotor);

  // Forged multi-spokes (6 spokes = TE37 look for R34, 5 spokes for Supra/RX-7)
  const spokeLen = rimRadius * 0.94;
  for (let i = 0; i < spokes; i++) {
    const ang = (i / spokes) * Math.PI * 2;
    const sp = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, spokeLen * 0.52, rimRadius * 0.2),
      rimMat
    );
    const rMid = rimRadius * 0.5;
    sp.position.set(
      outerSign * (width * 0.42),
      Math.cos(ang) * rMid,
      Math.sin(ang) * rMid
    );
    sp.rotation.x = ang;
    spinGroup.add(sp);
  }

  // Center hub & lug nut ring
  const hubGeo = new THREE.CylinderGeometry(0.068, 0.075, 0.055, 14);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, rimMat);
  hub.position.x = outerSign * (width * 0.43);
  spinGroup.add(hub);

  const capGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.06, 10);
  capGeo.rotateZ(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.3, metalness: 0.8 }));
  cap.position.x = outerSign * (width * 0.435);
  spinGroup.add(cap);

  // Fixed painted Brembo brake caliper (child index 1 — stays upright while spinning!)
  const caliperMat = new THREE.MeshStandardMaterial({
    color: caliperHex,
    roughness: 0.24,
    metalness: 0.55,
  });
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.17, 0.11), caliperMat);
  caliper.position.set(outerSign * (width * 0.26), 0.04, -rimRadius * 0.52);
  wheelGroup.add(caliper);

  return wheelGroup;
}

/**
 * Adds recessed cabin interior (bucket seats, dashboard, RHD steering wheel) visible through tinted glass.
 */
function addCarInterior(group: THREE.Group, seatZ: number, dashZ: number, seatHex = 0x1c1917, accentHex = 0xef4444) {
  const darkMat = new THREE.MeshStandardMaterial({ color: seatHex, roughness: 0.85, metalness: 0.1 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.72, metalness: 0.1 });

  // Dashboard
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.24, 0.42), darkMat);
  dash.position.set(0, 0.82, dashZ);
  group.add(dash);

  // RHD Steering wheel (authentic JDM right side = -X in +Z forward coords!)
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.02, 8, 16), darkMat);
  wheel.position.set(-0.36, 0.9, dashZ - 0.26);
  wheel.rotation.x = -0.32;
  group.add(wheel);

  // Twin sport bucket seats
  [-0.36, 0.36].forEach((sx) => {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.46), darkMat);
    base.position.set(sx, 0.48, seatZ);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.56, 0.12), darkMat);
    back.position.set(sx, 0.76, seatZ - 0.2);
    back.rotation.x = -0.18;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.13), accentMat);
    stripe.position.set(sx, 0.76, seatZ - 0.205);
    stripe.rotation.x = -0.18;
    group.add(base, back, stripe);
  });
}

function addUnderglow(group: THREE.Group, colorHex: number | undefined, w: number, l: number) {
  if (!colorHex) return;
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(w, l),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.03;
  group.add(glow);

  [-w * 0.46, w * 0.46].forEach((sx) => {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.03, l * 0.62),
      new THREE.MeshBasicMaterial({ color: colorHex })
    );
    bar.position.set(sx, 0.18, 0);
    group.add(bar);
  });
}

function addLicensePlate(group: THREE.Group, text: string, x: number, y: number, z: number, faceBack: boolean) {
  const tex = createPlateTexture(text);
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.19, 0.025),
    [
      new THREE.MeshStandardMaterial({ color: 0x1e293b }),
      new THREE.MeshStandardMaterial({ color: 0x1e293b }),
      new THREE.MeshStandardMaterial({ color: 0x1e293b }),
      new THREE.MeshStandardMaterial({ color: 0x1e293b }),
      new THREE.MeshBasicMaterial({ map: tex }),
      new THREE.MeshBasicMaterial({ map: tex }),
    ]
  );
  plate.position.set(x, y, z);
  if (faceBack) plate.rotation.y = Math.PI;
  group.add(plate);
}

/**
 * Helper to extrude a side-profile shape centered on X so +shapeX maps to +Z (forward)!
 */
function extrudeCarProfile(
  shape: THREE.Shape,
  width: number,
  bevelSize = 0.055,
  bevelThickness = 0.06,
  material: THREE.Material
): THREE.Mesh {
  const innerDepth = Math.max(0.1, width - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 14,
  });
  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Faithful Nissan Skyline GT-R R34 (BNR34 V-Spec II)
 * Signature features: boxy aggressive silhouette, exposed FMIC intercooler, angular twin-projector headlights,
 * hood power bulge + twin NACA ducts, squared fender flares, R34 bi-plane rear wing,
 * iconic 4 round quad-ring "afterburner" taillights, burnt-tip twin cannon exhausts, TE37 6-spoke rims & Brembos.
 */
function buildSkylineR34(skin: CarSkinSpec): BuiltCarModel {
  const group = new THREE.Group();
  const wheels: THREE.Group[] = [];

  const bodyMat = makeBodyMaterial(skin);
  const carbonMat = makeCarbonMaterial();
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x0b0e13, roughness: 0.48, metalness: 0.42 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    metalness: 0.85,
    roughness: 0.05,
    transparent: true,
    opacity: 0.72,
    clearcoat: 1.0,
  });
  const intercoolerMat = new THREE.MeshStandardMaterial({
    map: createIntercoolerTexture(),
    metalness: 0.86,
    roughness: 0.28,
  });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.96, roughness: 0.12 });
  const headGlowMat = new THREE.MeshBasicMaterial({ color: 0xf0f9ff });
  const amberMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const tailGlowMat = new THREE.MeshBasicMaterial({ color: 0xff1e27 });
  const tailDarkMat = new THREE.MeshStandardMaterial({ color: 0x2a080c, roughness: 0.2, metalness: 0.5 });

  const frontZ = 1.34;
  const rearZ = -1.32;
  const wheelR = 0.35;
  const archR = 0.415;

  // --- 1. Authentic Boxy BNR34 Lower Body Shell (with sculpted wheel arch cutouts!) ---
  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(-2.22, 0.24);
  lowerShape.lineTo(rearZ - archR, 0.22);
  lowerShape.absarc(rearZ, wheelR, archR, Math.PI, 0, true);
  lowerShape.lineTo(frontZ - archR, 0.22);
  lowerShape.absarc(frontZ, wheelR, archR, Math.PI, 0, true);
  lowerShape.lineTo(2.26, 0.22); // aggressive front lip height
  lowerShape.lineTo(2.3, 0.42);
  lowerShape.lineTo(2.22, 0.72); // crisp angular R34 nose
  lowerShape.lineTo(1.78, 0.78);
  lowerShape.lineTo(0.84, 0.86); // flat muscular long hood line
  lowerShape.lineTo(-1.38, 0.89); // crisp shoulder beltline
  lowerShape.lineTo(-2.16, 0.88); // signature boxy rear deck
  lowerShape.lineTo(-2.26, 0.64);
  lowerShape.lineTo(-2.26, 0.3);
  lowerShape.closePath();

  const lowerBody = extrudeCarProfile(lowerShape, 1.82, 0.045, 0.055, bodyMat);
  group.add(lowerBody);

  // Inner dark wheel-well backing box (prevents seeing daylight through arches)
  const coreChassis = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.52, 4.15), trimMat);
  coreChassis.position.set(0, 0.52, 0);
  group.add(coreChassis);

  // --- 2. Squared BNR34 Wide Fender Flares & Side Skirts ---
  [frontZ, rearZ].forEach((az) => {
    [-0.93, 0.93].forEach((sx) => {
      const flare = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.94), bodyMat);
      flare.position.set(sx, 0.72, az);
      group.add(flare);
    });
  });
  [-0.92, 0.92].forEach((sx) => {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 1.78), skin.pattern === 'nismo_ztune' ? carbonMat : bodyMat);
    skirt.position.set(sx, 0.25, 0.01);
    group.add(skirt);
  });

  // --- 3. Upper Coupe Greenhouse (Classic upright R34 A-pillar + crisp boxy C-pillar!) ---
  const roofMat = skin.carbonRoof ? carbonMat : bodyMat;
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.42, 0.86);
  cabinShape.lineTo(-0.88, 1.32); // crisp angular R34 C-pillar
  cabinShape.lineTo(0.28, 1.34); // boxy flat roof
  cabinShape.lineTo(0.86, 0.84); // steeply raked A-pillar
  cabinShape.closePath();

  const cabinGlass = extrudeCarProfile(cabinShape, 1.46, 0.03, 0.04, glassMat);
  group.add(cabinGlass);

  // Solid roof cap panel
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.06, 1.24), roofMat);
  roofCap.position.set(0, 1.34, -0.3);
  roofCap.castShadow = true;
  group.add(roofCap);

  // Body-color A/B/C pillars framing the windows
  [-0.73, 0.73].forEach((px) => {
    // A-pillar
    const aP = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.74, 0.075), bodyMat);
    aP.position.set(px, 1.09, 0.56);
    aP.rotation.x = -0.84;
    // B-pillar
    const bP = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.48, 0.09), trimMat);
    bP.position.set(px, 1.1, -0.18);
    // C-pillar (thick iconic R34 coupe quarter pillar!)
    const cP = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.66, 0.17), bodyMat);
    cP.position.set(px, 1.09, -1.12);
    cP.rotation.x = 0.78;
    group.add(aP, bP, cP);
  });

  // Interior bucket seats, dash, RHD steering wheel
  addCarInterior(group, -0.18, 0.7, 0x18181b, skin.caliperColor);

  // --- 4. Hood Power Bulge, Twin NACA Ducts & Racing Stripes ---
  const hoodMat = skin.carbonHood ? carbonMat : bodyMat;
  const hoodPanel = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.045, 1.36), hoodMat);
  hoodPanel.position.set(0, 0.845, 1.48);
  hoodPanel.rotation.x = 0.055;
  group.add(hoodPanel);

  // Raised center power bulge & twin NACA vents
  const bulge = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.035, 1.06), hoodMat);
  bulge.position.set(0, 0.868, 1.44);
  bulge.rotation.x = 0.055;
  group.add(bulge);
  [-0.38, 0.38].forEach((nx) => {
    const duct = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.24), trimMat);
    duct.position.set(nx, 0.868, 1.56);
    duct.rotation.x = 0.055;
    group.add(duct);
  });

  // Twin racing stripes over hood/roof/trunk for r34_stripes livery!
  if (skin.pattern === 'r34_stripes') {
    const stripeMat = new THREE.MeshStandardMaterial({
      color: skin.secondaryColor ?? 0x1d4ed8,
      metalness: 0.72,
      roughness: 0.16,
    });
    [-0.22, 0.22].forEach((sx) => {
      const sHood = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.014, 1.38), stripeMat);
      sHood.position.set(sx, 0.89, 1.49);
      sHood.rotation.x = 0.055;
      const sRoof = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.014, 1.24), stripeMat);
      sRoof.position.set(sx, 1.375, -0.3);
      const sTrunk = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.014, 0.78), stripeMat);
      sTrunk.position.set(sx, 0.912, -1.82);
      group.add(sHood, sRoof, sTrunk);
    });
  }

  // --- 5. Iconic R34 Front Bumper, Huge Exposed FMIC Intercooler, Splitter & Canards ---
  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.05, 0.24), carbonMat);
  frontLip.position.set(0, 0.2, 2.24);
  group.add(frontLip);

  // Dark bumper recess + aluminum intercooler core
  const lowerOpening = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.28, 0.08), trimMat);
  lowerOpening.position.set(0, 0.37, 2.29);
  group.add(lowerOpening);
  const icCore = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.24, 0.06), intercoolerMat);
  icCore.position.set(0, 0.37, 2.315);
  group.add(icCore);

  // Left & right side brake cooling bumper ducts
  [-0.74, 0.74].forEach((dx) => {
    const duct = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.08), trimMat);
    duct.position.set(dx, 0.37, 2.28);
    group.add(duct);
  });

  // Upper GT-R grille + signature red GT-R badge
  const upperGrille = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.13, 0.08), trimMat);
  upperGrille.position.set(0, 0.65, 2.275);
  group.add(upperGrille);
  const gtrBadgeFront = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.065, 0.025),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  gtrBadgeFront.position.set(0, 0.65, 2.32);
  group.add(gtrBadgeFront);

  // Angular clear-lens R34 twin-projector headlights
  [-0.68, 0.68].forEach((hx) => {
    const side = hx < 0 ? -1 : 1;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.15, 0.1), trimMat);
    housing.position.set(hx, 0.66, 2.25);
    housing.rotation.y = side * -0.09;
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.13, 0.04), glassMat);
    lens.position.set(hx, 0.66, 2.3);
    lens.rotation.y = side * -0.09;
    const proj1 = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.05, 12), headGlowMat);
    proj1.rotation.x = Math.PI / 2;
    proj1.position.set(hx - side * 0.08, 0.66, 2.285);
    const proj2 = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 12), headGlowMat);
    proj2.rotation.x = Math.PI / 2;
    proj2.position.set(hx + side * 0.04, 0.66, 2.285);
    const blinker = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.11, 0.045), amberMat);
    blinker.position.set(hx + side * 0.16, 0.66, 2.27);
    group.add(housing, lens, proj1, proj2, blinker);
  });

  // --- 6. SIGNATURE R34 QUAD ROUND "AFTERBURNER" TAILLIGHTS ---
  [-0.64, 0.64].forEach((tx) => {
    const outerSign = tx < 0 ? -1 : 1;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.24, 0.06), trimMat);
    panel.position.set(tx, 0.71, -2.27);
    group.add(panel);

    // Outer BIG round taillight ring + inner glowing core
    const outerX = tx + outerSign * 0.12;
    const outerBack = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.045, 20), tailDarkMat);
    outerBack.rotation.x = Math.PI / 2;
    outerBack.position.set(outerX, 0.71, -2.29);
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.076, 0.019, 10, 22), tailGlowMat);
    outerRing.position.set(outerX, 0.71, -2.312);
    const outerCore = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 14), tailGlowMat);
    outerCore.rotation.x = Math.PI / 2;
    outerCore.position.set(outerX, 0.71, -2.3);

    // Inner slightly smaller round taillight ring (authentic R34 asymmetry!)
    const innerX = tx - outerSign * 0.1;
    const innerBack = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.045, 18), tailDarkMat);
    innerBack.rotation.x = Math.PI / 2;
    innerBack.position.set(innerX, 0.71, -2.29);
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.016, 10, 20), tailGlowMat);
    innerRing.position.set(innerX, 0.71, -2.312);
    const innerCore = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 12), tailGlowMat);
    innerCore.rotation.x = Math.PI / 2;
    innerCore.position.set(innerX, 0.71, -2.3);

    group.add(outerBack, outerRing, outerCore, innerBack, innerRing, innerCore);
  });

  // Rear center GT-R emblem & License Plate
  const rearBadge = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.065, 0.025),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  rearBadge.position.set(0.24, 0.74, -2.29);
  group.add(rearBadge);
  addLicensePlate(group, skin.plateText ?? 'R34-GTR', 0, 0.56, -2.3, true);
  addLicensePlate(group, skin.plateText ?? 'R34-GTR', -0.74, 0.5, 2.33, false);

  // --- 7. Rear Diffuser & Twin Titanium Burnt-Tip Cannon Exhausts ---
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.18, 0.22), carbonMat);
  diffuser.position.set(0, 0.26, -2.22);
  group.add(diffuser);
  for (let i = -3; i <= 3; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.16, 0.26), trimMat);
    fin.position.set(i * 0.16, 0.26, -2.25);
    group.add(fin);
  }
  // Twin big-bore cannon exhausts (burnt blue inner lip!)
  [-0.58, 0.58].forEach((exX) => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.072, 0.22, 16), chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(exX, 0.29, -2.31);
    const burnt = new THREE.Mesh(
      new THREE.TorusGeometry(0.074, 0.014, 8, 16),
      new THREE.MeshBasicMaterial({ color: 0x3b82f6 })
    );
    burnt.position.set(exX, 0.29, -2.41);
    const hole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.056, 0.04, 14),
      new THREE.MeshBasicMaterial({ color: 0x050507 })
    );
    hole.rotation.x = Math.PI / 2;
    hole.position.set(exX, 0.29, -2.4);
    group.add(pipe, burnt, hole);
  });

  // --- 8. Iconic R34 GT-R Bi-Plane Rear Wing ---
  const wingBladeMat = skin.carbonWing ? carbonMat : bodyMat;
  [-0.78, 0.78].forEach((wx) => {
    // Tall angled vertical endplates (signature BNR34 wing!)
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.42), bodyMat);
    endplate.position.set(wx, 1.12, -2.02);
    // Strut base mounting to trunk
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.24, 0.28), bodyMat);
    strut.position.set(wx * 0.92, 0.98, -2.0);
    group.add(endplate, strut);
  });
  const lowerWing = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.045, 0.22), bodyMat);
  lowerWing.position.set(0, 0.98, -2.02);
  const upperWing = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.055, 0.3), wingBladeMat);
  upperWing.position.set(0, 1.24, -2.06);
  upperWing.rotation.x = 0.09;
  group.add(lowerWing, upperWing);

  // Side mirrors & door handles
  [-0.96, 0.96].forEach((mx) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.13), bodyMat);
    mirror.position.set(mx, 0.94, 0.54);
    group.add(mirror);
  });

  // Procedural side livery decal overlay planes (flush with body sides using polygonOffset!)
  const liveryTex = createSideLiveryTexture(skin);
  if (liveryTex) {
    const liveryMat = new THREE.MeshStandardMaterial({
      map: liveryTex,
      transparent: true,
      roughness: 0.2,
      metalness: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      depthWrite: false,
    });
    [-0.925, 0.925].forEach((sx) => {
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(2.35, 0.56), liveryMat);
      decal.position.set(sx, 0.56, 0.02);
      decal.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      group.add(decal);
    });
  }

  // Optional neon underglow
  addUnderglow(group, skin.underglowColor, 1.9, 4.1);

  // --- 9. 4 Forged 6-Spoke TE37 Wheels (indices 0,1 = FRONT for steering!) ---
  const wheelPositions: Array<[number, number, number, boolean]> = [
    [0.91, wheelR, frontZ, true],   // 0: Front Left
    [-0.91, wheelR, frontZ, false], // 1: Front Right
    [0.91, wheelR, rearZ, true],    // 2: Rear Left
    [-0.91, wheelR, rearZ, false],  // 3: Rear Right
  ];
  wheelPositions.forEach(([wx, wy, wz, isLeft]) => {
    const wg = buildSportWheel(wheelR, 0.28, skin.rimColor, skin.caliperColor, 6, isLeft);
    wg.position.set(wx, wy, wz);
    group.add(wg);
    wheels.push(wg);
  });

  return { group, wheels, carId: 'skyline_r34', skinId: skin.id };
}

/**
 * Supra MK4 A80 (Twin-Turbo)
 * Curvy fastback silhouette, iconic tall rounded hoop rear spoiler, curved teardrop headlights,
 * giant round single cannon exhaust, quad horizontal smoky taillights.
 */
function buildSupraMK4(skin: CarSkinSpec): BuiltCarModel {
  const group = new THREE.Group();
  const wheels: THREE.Group[] = [];

  const bodyMat = makeBodyMaterial(skin);
  const carbonMat = makeCarbonMaterial();
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x0b0e13, roughness: 0.5, metalness: 0.4 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    metalness: 0.85,
    roughness: 0.05,
    transparent: true,
    opacity: 0.72,
    clearcoat: 1.0,
  });
  const intercoolerMat = new THREE.MeshStandardMaterial({
    map: createIntercoolerTexture(),
    metalness: 0.86,
    roughness: 0.26,
  });
  const headGlowMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const tailGlowMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.96, roughness: 0.12 });

  const frontZ = 1.28;
  const rearZ = -1.26;
  const wheelR = 0.35;
  const archR = 0.415;

  // Smooth curvy Supra lower body profile
  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(-2.14, 0.25);
  lowerShape.lineTo(rearZ - archR, 0.22);
  lowerShape.absarc(rearZ, wheelR, archR, Math.PI, 0, true);
  lowerShape.lineTo(frontZ - archR, 0.22);
  lowerShape.absarc(frontZ, wheelR, archR, Math.PI, 0, true);
  lowerShape.lineTo(2.18, 0.22);
  lowerShape.quadraticCurveTo(2.3, 0.48, 2.04, 0.72);
  lowerShape.lineTo(0.76, 0.86);
  lowerShape.lineTo(-1.35, 0.92); // signature thick rear haunch
  lowerShape.quadraticCurveTo(-2.12, 0.92, -2.22, 0.68);
  lowerShape.lineTo(-2.22, 0.3);
  lowerShape.closePath();

  group.add(extrudeCarProfile(lowerShape, 1.86, 0.06, 0.07, bodyMat));

  const core = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.5, 4.05), trimMat);
  core.position.set(0, 0.52, 0);
  group.add(core);

  // Curved fastback cabin
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.62, 0.88);
  cabinShape.quadraticCurveTo(-0.98, 1.28, -0.32, 1.3);
  cabinShape.lineTo(0.22, 1.3);
  cabinShape.lineTo(0.78, 0.84);
  cabinShape.closePath();
  group.add(extrudeCarProfile(cabinShape, 1.44, 0.05, 0.06, glassMat));

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.06, 0.92), skin.carbonRoof ? carbonMat : bodyMat);
  roof.position.set(0, 1.31, -0.1);
  group.add(roof);

  // Hood (optional carbon)
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.05, 1.32), skin.carbonHood ? carbonMat : bodyMat);
  hood.position.set(0, 0.82, 1.4);
  hood.rotation.x = 0.095;
  group.add(hood);

  // Iconic massive smiling front mouth intercooler
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.3, 0.08), trimMat);
  mouth.position.set(0, 0.36, 2.24);
  const ic = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.24, 0.06), intercoolerMat);
  ic.position.set(0, 0.36, 2.265);
  group.add(mouth, ic);

  // Rounded teardrop headlights
  [-0.68, 0.68].forEach((hx) => {
    const pod = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), glassMat);
    pod.scale.set(1.4, 0.56, 1.2);
    pod.position.set(hx, 0.67, 2.08);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), headGlowMat);
    bulb.position.set(hx, 0.67, 2.18);
    group.add(pod, bulb);
  });

  // ICONIC SUPRA MK4 TALL ROUNDED HOOP SPOILER!
  const hoopMat = skin.carbonWing ? carbonMat : bodyMat;
  const hoopGeo = new THREE.TorusGeometry(0.76, 0.075, 12, 26, Math.PI);
  const hoop = new THREE.Mesh(hoopGeo, hoopMat);
  hoop.scale.set(1.08, 0.56, 1.65);
  hoop.position.set(0, 0.9, -1.96);
  hoop.castShadow = true;
  group.add(hoop);

  // Quad smoky horizontal rear taillight pods
  [-0.62, 0.62].forEach((tx) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.06), trimMat);
    bar.position.set(tx, 0.72, -2.23);
    group.add(bar);
    [-0.18, -0.06, 0.06, 0.18].forEach((ox) => {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.04, 12), tailGlowMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(tx + ox, 0.72, -2.26);
      group.add(pod);
    });
  });

  // Huge single angled titanium cannon exhaust
  const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.09, 0.24, 16), chromeMat);
  cannon.rotation.x = Math.PI / 2;
  cannon.rotation.z = -0.2;
  cannon.position.set(-0.56, 0.29, -2.26);
  group.add(cannon);

  addLicensePlate(group, skin.plateText ?? '2JZ-GTE', 0, 0.54, -2.26, true);
  addCarInterior(group, -0.18, 0.64, 0x18181b, skin.caliperColor);

  const liveryTex = createSideLiveryTexture(skin);
  if (liveryTex) {
    const liveryMat = new THREE.MeshStandardMaterial({
      map: liveryTex,
      transparent: true,
      roughness: 0.2,
      metalness: 0.4,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      depthWrite: false,
    });
    [-0.94, 0.94].forEach((sx) => {
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(2.32, 0.55), liveryMat);
      decal.position.set(sx, 0.56, 0.02);
      decal.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      group.add(decal);
    });
  }

  addUnderglow(group, skin.underglowColor, 1.9, 4.0);

  const wheelPositions: Array<[number, number, number, boolean]> = [
    [0.92, wheelR, frontZ, true],
    [-0.92, wheelR, frontZ, false],
    [0.94, wheelR, rearZ, true],
    [-0.94, wheelR, rearZ, false],
  ];
  wheelPositions.forEach(([wx, wy, wz, isLeft]) => {
    const wg = buildSportWheel(wheelR, 0.3, skin.rimColor, skin.caliperColor, 5, isLeft);
    wg.position.set(wx, wy, wz);
    group.add(wg);
    wheels.push(wg);
  });

  return { group, wheels, carId: 'supra_mk4', skinId: skin.id };
}

/**
 * RX-7 FD3S (Spirit R Rotary Drift Spec)
 */
function buildRx7Fd(skin: CarSkinSpec): BuiltCarModel {
  const group = new THREE.Group();
  const wheels: THREE.Group[] = [];

  const bodyMat = makeBodyMaterial(skin);
  const carbonMat = makeCarbonMaterial();
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x0b0e13, roughness: 0.5, metalness: 0.4 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a101d,
    metalness: 0.85,
    roughness: 0.05,
    transparent: true,
    opacity: 0.72,
    clearcoat: 1.0,
  });
  const headGlowMat = new THREE.MeshBasicMaterial({ color: 0xf0f9ff });
  const tailGlowMat = new THREE.MeshBasicMaterial({ color: 0xff1e27 });

  const frontZ = 1.24;
  const rearZ = -1.24;
  const wheelR = 0.34;
  const archR = 0.405;

  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(-2.06, 0.24);
  lowerShape.lineTo(rearZ - archR, 0.21);
  lowerShape.absarc(rearZ, wheelR, archR, Math.PI, 0, true);
  lowerShape.lineTo(frontZ - archR, 0.21);
  lowerShape.absarc(frontZ, wheelR, archR, Math.PI, 0, true);
  lowerShape.lineTo(2.1, 0.2);
  lowerShape.quadraticCurveTo(2.24, 0.42, 1.98, 0.64);
  lowerShape.lineTo(0.7, 0.8);
  lowerShape.lineTo(-1.35, 0.84);
  lowerShape.quadraticCurveTo(-2.06, 0.82, -2.14, 0.56);
  lowerShape.lineTo(-2.12, 0.28);
  lowerShape.closePath();

  group.add(extrudeCarProfile(lowerShape, 1.84, 0.06, 0.065, bodyMat));

  const core = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.46, 3.88), trimMat);
  core.position.set(0, 0.48, 0);
  group.add(core);

  // Sleek low bubble cockpit
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.45, 0.82);
  cabinShape.quadraticCurveTo(-0.85, 1.22, -0.25, 1.24);
  cabinShape.lineTo(0.18, 1.24);
  cabinShape.lineTo(0.72, 0.79);
  cabinShape.closePath();
  group.add(extrudeCarProfile(cabinShape, 1.4, 0.05, 0.06, glassMat));

  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 1.26), skin.carbonHood ? carbonMat : bodyMat);
  hood.position.set(0, 0.75, 1.38);
  hood.rotation.x = 0.12;
  group.add(hood);

  // Sleek recessed headlight pods
  [-0.66, 0.66].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.16), headGlowMat);
    hl.position.set(hx, 0.62, 2.02);
    hl.rotation.x = 0.16;
    group.add(hl);
  });

  // Full-width smoked red FD3S rear taillight strip!
  const tailPanel = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.17, 0.06), trimMat);
  tailPanel.position.set(0, 0.68, -2.14);
  const tailStrip = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.09, 0.04), tailGlowMat);
  tailStrip.position.set(0, 0.68, -2.17);
  group.add(tailPanel, tailStrip);

  // Low-profile GT drift wing
  [-0.72, 0.72].forEach((wx) => {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.24), carbonMat);
    st.position.set(wx, 0.96, -1.94);
    group.add(st);
  });
  const blade = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.05, 0.32), skin.carbonWing ? carbonMat : bodyMat);
  blade.position.set(0, 1.12, -2.02);
  blade.rotation.x = 0.12;
  group.add(blade);

  // Twin rotary exhausts
  [-0.45, 0.45].forEach((ex) => {
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.072, 0.072, 0.2, 14),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.95, roughness: 0.15 })
    );
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.26, -2.18);
    group.add(pipe);
  });

  addLicensePlate(group, skin.plateText ?? 'RX7-FD3S', 0, 0.48, -2.17, true);
  addCarInterior(group, -0.18, 0.6, 0x18181b, skin.caliperColor);

  const liveryTex = createSideLiveryTexture(skin);
  if (liveryTex) {
    const liveryMat = new THREE.MeshStandardMaterial({
      map: liveryTex,
      transparent: true,
      roughness: 0.2,
      metalness: 0.4,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      depthWrite: false,
    });
    [-0.93, 0.93].forEach((sx) => {
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.5), liveryMat);
      decal.position.set(sx, 0.52, 0.0);
      decal.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      group.add(decal);
    });
  }

  addUnderglow(group, skin.underglowColor, 1.88, 3.85);

  const wheelPositions: Array<[number, number, number, boolean]> = [
    [0.91, wheelR, frontZ, true],
    [-0.91, wheelR, frontZ, false],
    [0.93, wheelR, rearZ, true],
    [-0.93, wheelR, rearZ, false],
  ];
  wheelPositions.forEach(([wx, wy, wz, isLeft]) => {
    const wg = buildSportWheel(wheelR, 0.29, skin.rimColor, skin.caliperColor, 5, isLeft);
    wg.position.set(wx, wy, wz);
    group.add(wg);
    wheels.push(wg);
  });

  return { group, wheels, carId: 'rx7_fd', skinId: skin.id };
}

/**
 * Apex V12 Hypercar
 */
function buildApexHyper(skin: CarSkinSpec): BuiltCarModel {
  const group = new THREE.Group();
  const wheels: THREE.Group[] = [];

  const bodyMat = makeBodyMaterial(skin);
  const carbonMat = makeCarbonMaterial();
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x090a0e, roughness: 0.45, metalness: 0.55 });
  const accentGlowMat = new THREE.MeshBasicMaterial({ color: skin.accentColor });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    metalness: 0.88,
    roughness: 0.04,
    transparent: true,
    opacity: 0.72,
    clearcoat: 1.0,
  });
  const headGlowMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const tailGlowMat = new THREE.MeshBasicMaterial({ color: skin.secondaryColor ?? 0xef4444 });

  const frontZ = 1.38;
  const rearZ = -1.36;
  const wheelR = 0.36;
  const archR = 0.425;

  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(-2.22, 0.22);
  lowerShape.lineTo(rearZ - archR, 0.2);
  lowerShape.absarc(rearZ, wheelR, archR, Math.PI, 0, true);
  lowerShape.lineTo(frontZ - archR, 0.19);
  lowerShape.absarc(frontZ, wheelR, archR, Math.PI, 0, true);
  lowerShape.lineTo(2.34, 0.18);
  lowerShape.lineTo(2.38, 0.38);
  lowerShape.lineTo(1.2, 0.66);
  lowerShape.lineTo(-1.1, 0.84);
  lowerShape.lineTo(-2.28, 0.78);
  lowerShape.lineTo(-2.3, 0.28);
  lowerShape.closePath();

  group.add(extrudeCarProfile(lowerShape, 2.02, 0.045, 0.055, bodyMat));

  const core = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.44, 4.25), trimMat);
  core.position.set(0, 0.46, 0);
  group.add(core);

  // Teardrop fighter-jet canopy
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.35, 0.8);
  cabinShape.quadraticCurveTo(-0.35, 1.18, 0.2, 1.18);
  cabinShape.lineTo(0.92, 0.66);
  cabinShape.closePath();
  group.add(extrudeCarProfile(cabinShape, 1.44, 0.06, 0.07, glassMat));

  // Rear engine deck carbon louvers & shark fin
  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.14, 1.25), carbonMat);
  deck.position.set(0, 0.84, -1.4);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.9), carbonMat);
  fin.position.set(0, 1.06, -1.25);
  group.add(deck, fin);

  // Aggressive carbon front splitter & glowing trim line
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.05, 0.34), carbonMat);
  splitter.position.set(0, 0.18, 2.3);
  const trimStrip = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.025, 0.04), accentGlowMat);
  trimStrip.position.set(0, 0.21, 2.47);
  group.add(splitter, trimStrip);

  // Blade LED headlights & full-width rear lightbar
  [-0.74, 0.74].forEach((hx) => {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.12), headGlowMat);
    blade.position.set(hx, 0.46, 2.26);
    blade.rotation.y = hx < 0 ? 0.22 : -0.22;
    group.add(blade);
  });
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.065, 0.06), tailGlowMat);
  tailBar.position.set(0, 0.7, -2.31);
  group.add(tailBar);

  // Swan-neck carbon GT wing
  [-0.58, 0.58].forEach((wx) => {
    const swan = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.44, 0.26), carbonMat);
    swan.position.set(wx, 1.04, -2.06);
    group.add(swan);
  });
  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.055, 0.38), carbonMat);
  wing.position.set(0, 1.28, -2.14);
  wing.rotation.x = 0.08;
  group.add(wing);

  // Center quad exhaust
  [-0.18, -0.06, 0.06, 0.18].forEach((ex) => {
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.18, 12),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.96, roughness: 0.14 })
    );
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex, 0.36, -2.32);
    group.add(pipe);
  });

  addLicensePlate(group, skin.plateText ?? 'APEX-V12', 0, 0.52, -2.32, true);
  addUnderglow(group, skin.underglowColor, 2.08, 4.3);

  const wheelPositions: Array<[number, number, number, boolean]> = [
    [0.98, wheelR, frontZ, true],
    [-0.98, wheelR, frontZ, false],
    [1.01, wheelR, rearZ, true],
    [-1.01, wheelR, rearZ, false],
  ];
  wheelPositions.forEach(([wx, wy, wz, isLeft]) => {
    const wg = buildSportWheel(wheelR, 0.34, skin.rimColor, skin.caliperColor, 7, isLeft);
    wg.position.set(wx, wy, wz);
    group.add(wg);
    wheels.push(wg);
  });

  return { group, wheels, carId: 'apex_hyper', skinId: skin.id };
}

/**
 * Main factory: builds any car model with any skin livery.
 */
export function createCustomCarModel(carId: CarModelId, skinId?: string): BuiltCarModel {
  const skin = getCarSkin(skinId || CAR_MODELS[carId].defaultSkinId);
  const resolvedSkin = skin.carId === carId ? skin : getCarSkin(CAR_MODELS[carId].defaultSkinId);
  switch (carId) {
    case 'skyline_r34':
      return buildSkylineR34(resolvedSkin);
    case 'supra_mk4':
      return buildSupraMK4(resolvedSkin);
    case 'rx7_fd':
      return buildRx7Fd(resolvedSkin);
    case 'apex_hyper':
      return buildApexHyper(resolvedSkin);
    default:
      return buildSkylineR34(resolvedSkin);
  }
}
