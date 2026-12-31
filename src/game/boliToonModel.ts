import * as THREE from 'three';
import type { CharacterRig } from './models';

const BOLI_INK_COLOR = 0x0f1018;

let sharedBoliGradient: THREE.DataTexture | null = null;

export function getAnimeToonGradient(): THREE.DataTexture {
  if (sharedBoliGradient) return sharedBoliGradient;
  // Crisp 4-band anime cel-shading ramp: cool shadow -> midtone -> bright lit -> sharp rim pop
  const data = new Uint8Array([
    118, 122, 144, 255,
    182, 186, 202, 255,
    240, 240, 244, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedBoliGradient = tex;
  return tex;
}

/**
 * Inflates a cloned geometry along position-averaged smooth normals
 * for gap-free, crisp 2D-style black ink 3D outlines on cel-shaded characters.
 */
export function createSmoothInkGeo(src: THREE.BufferGeometry, thickness: number): THREE.BufferGeometry {
  const geo = src.clone();
  const pos = geo.getAttribute('position');
  if (!pos) return geo;
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  const nrm = geo.getAttribute('normal');

  const accum = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
    const prev = accum.get(key);
    const nx = nrm.getX(i);
    const ny = nrm.getY(i);
    const nz = nrm.getZ(i);
    if (prev) {
      prev[0] += nx;
      prev[1] += ny;
      prev[2] += nz;
    } else {
      accum.set(key, [nx, ny, nz]);
    }
  }

  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
    const avg = accum.get(key)!;
    const len = Math.hypot(avg[0], avg[1], avg[2]) || 1;
    pos.setXYZ(
      i,
      pos.getX(i) + (avg[0] / len) * thickness,
      pos.getY(i) + (avg[1] / len) * thickness,
      pos.getZ(i) + (avg[2] / len) * thickness
    );
  }
  pos.needsUpdate = true;
  geo.computeBoundingSphere();
  return geo;
}

function makeBoliFaceTexture(closed: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.translate(256, 192);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Subtle athletic anime skin shade / faint blush (no oversized kiddie circles)
  ctx.fillStyle = 'rgba(244,63,94,0.16)';
  ctx.beginPath();
  ctx.ellipse(-98, 42, 26, 10, 0, 0, Math.PI * 2);
  ctx.ellipse(98, 42, 26, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  const drawEye = (ex: number, side: -1 | 1) => {
    if (closed) {
      ctx.strokeStyle = '#0f1018';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(ex - 28, -4);
      ctx.quadraticCurveTo(ex, 10, ex + 28, -4);
      ctx.stroke();
      return;
    }
    // Sharp stylish cel-shaded anime-action eye!
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f1018';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(ex - side * 34, -22);
    ctx.quadraticCurveTo(ex, -42, ex + side * 32, -16);
    ctx.quadraticCurveTo(ex + side * 26, 22, ex - side * 6, 22);
    ctx.quadraticCurveTo(ex - side * 30, 18, ex - side * 34, -22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Thick sharp top eyelid line
    ctx.strokeStyle = '#0f1018';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(ex - side * 38, -22);
    ctx.quadraticCurveTo(ex, -44, ex + side * 34, -14);
    ctx.stroke();

    // Vibrant electric-cyan iris gradient
    const g = ctx.createLinearGradient(ex, -28, ex, 20);
    g.addColorStop(0, '#0c4a6e');
    g.addColorStop(0.55, '#06b6d4');
    g.addColorStop(1, '#67e8f9');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(ex + side * 2, -2, 16, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark pupil + crisp specular highlight
    ctx.fillStyle = '#0f1018';
    ctx.beginPath();
    ctx.ellipse(ex + side * 2, -4, 7, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 6, -13, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + 8, 8, 3, 0, Math.PI * 2);
    ctx.fill();
  };
  drawEye(-70, -1);
  drawEye(70, 1);

  // Determined sharp brows tilted slightly inward
  ctx.strokeStyle = '#1e1b2e';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(-110, -56);
  ctx.quadraticCurveTo(-70, -48, -32, -38);
  ctx.moveTo(110, -56);
  ctx.quadraticCurveTo(70, -48, 32, -38);
  ctx.stroke();

  // Minimal sharp anime nose tick
  ctx.strokeStyle = 'rgba(130,72,48,0.6)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(2, 24);
  ctx.lineTo(-4, 34);
  ctx.stroke();

  // Confident cool half-smirk!
  ctx.strokeStyle = '#0f1018';
  ctx.lineWidth = 8;
  if (closed) {
    ctx.beginPath();
    ctx.moveTo(-22, 72);
    ctx.lineTo(22, 72);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-28, 72);
    ctx.quadraticCurveTo(4, 78, 34, 60);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * Refined **Boli** — sleek athletic stylized 3D toon/anime fighter with thinner crisp
 * 2D-style black ink 3D outlines, sculpted spiky layered anime hair, cool cropped tech jacket,
 * sharp cyan eyes, and confident smirk.
 */
export function createBoliToonRig(options?: {
  overrideColors?: { primary: number; accent: number };
}): CharacterRig {
  const gradMap = getAnimeToonGradient();
  const outlineMat = new THREE.MeshBasicMaterial({
    color: BOLI_INK_COLOR,
    side: THREE.BackSide,
  });

  const makeToon = (color: number) =>
    new THREE.MeshToonMaterial({
      color,
      gradientMap: gradMap,
    });

  const addOutlined = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    thickness = 0.017,
    castShadow = true
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    const outGeo = createSmoothInkGeo(geo, thickness);
    const outMesh = new THREE.Mesh(outGeo, outlineMat);
    mesh.add(outMesh);
    parent.add(mesh);
    return mesh;
  };

  const primaryCol = options?.overrideColors?.primary ?? 0x0ea5e9; // Sleek Electric Cyan
  const accentCol = options?.overrideColors?.accent ?? 0xfacc15; // Sharp Gold Accent

  const jacketMat = makeToon(primaryCol);
  const darkJacketMat = makeToon(0x111827);
  const shirtMat = makeToon(0xf8fafc);
  const accentMat = makeToon(accentCol);
  const scarfMat = makeToon(0xe11d48);
  const skinMat = makeToon(0xf3caa6);
  const hairMat = makeToon(0x1c1926); // Sleek deep espresso-indigo anime hair
  const hairHighlightMat = makeToon(0x312e47);
  const pantsMat = makeToon(0x1e293b);
  const shoeMat = makeToon(0xf8fafc);
  const shoeAccentMat = makeToon(0xe11d48);
  const gloveMat = makeToon(0x18181b);

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // ==================== ATHLETIC SLEEK TORSO (Anchored at y = 0.92) ====================
  const torso = new THREE.Group();
  torso.position.set(0, 0.92, 0);
  bodyPivot.add(torso);

  // Tapered athletic rounded upper chest + slim waist
  const chestGeo = new THREE.CylinderGeometry(0.245, 0.185, 0.56, 16);
  chestGeo.scale(1.06, 1, 0.72);
  const chest = addOutlined(torso, chestGeo, darkJacketMat, 0.018, true);
  chest.position.y = 0.3;

  // Inner white tee V-panel peeking from open cropped jacket
  const teeGeo = new THREE.CylinderGeometry(0.11, 0.1, 0.52, 12);
  teeGeo.scale(1.05, 1, 0.65);
  const tee = new THREE.Mesh(teeGeo, shirtMat);
  tee.position.set(0, 0.31, 0.068);
  torso.add(tee);

  // Cool cropped cyan jacket shoulders & side lapels
  for (const side of [-1, 1]) {
    const lapelGeo = new THREE.BoxGeometry(0.15, 0.48, 0.24);
    const lapel = addOutlined(torso, lapelGeo, jacketMat, 0.014, true);
    lapel.position.set(side * 0.165, 0.32, 0.015);
    lapel.rotation.z = side * -0.07;
  }

  // Stylized belt & glowing gold buckle
  const beltGeo = new THREE.CylinderGeometry(0.196, 0.2, 0.075, 16);
  beltGeo.scale(1.06, 1, 0.74);
  const belt = addOutlined(torso, beltGeo, gloveMat, 0.012, false);
  belt.position.y = 0.04;
  const buckle = addOutlined(torso, new THREE.BoxGeometry(0.09, 0.065, 0.04), accentMat, 0.008, false);
  buckle.position.set(0, 0.04, 0.15);

  // Sleek high collar + flowing ninja-street scarf (thin, badass!)
  const collarGeo = new THREE.CylinderGeometry(0.135, 0.16, 0.1, 14);
  const collar = addOutlined(torso, collarGeo, scarfMat, 0.014, true);
  collar.position.y = 0.58;

  const scarfTrail = addOutlined(torso, new THREE.BoxGeometry(0.12, 0.42, 0.03), scarfMat, 0.01, true);
  scarfTrail.position.set(0.1, 0.44, -0.21);
  scarfTrail.rotation.set(0.32, 0.08, -0.18);

  // Slim neck
  const neck = addOutlined(torso, new THREE.CylinderGeometry(0.072, 0.084, 0.11, 12), skinMat, 0.012, false);
  neck.position.y = 0.61;

  // ==================== STYLISH SLIM ANIME HEAD & BADASS SPIKY HAIR ====================
  const head = new THREE.Group();
  head.position.set(0, 0.64, 0);
  torso.add(head);

  // Clean slightly tapered anime jawline (less round/chubby!)
  const headGeo = new THREE.SphereGeometry(0.24, 24, 20);
  headGeo.scale(0.95, 1.05, 0.96);
  const headMesh = addOutlined(head, headGeo, skinMat, 0.018, true);
  headMesh.position.y = 0.21;

  // Cute sleek ears
  for (const side of [-1, 1]) {
    const ear = addOutlined(head, new THREE.SphereGeometry(0.052, 10, 8), skinMat, 0.01, false);
    ear.position.set(side * 0.23, 0.19, -0.02);
  }

  // Curved dynamic sharp anime face decal (zero z-fighting)
  const faceGeo = new THREE.SphereGeometry(
    0.246,
    22,
    16,
    Math.PI / 2 - 0.88,
    1.76,
    Math.PI * 0.24,
    Math.PI * 0.56
  );
  faceGeo.scale(0.95, 1.05, 0.96);
  const openFaceMesh = new THREE.Mesh(
    faceGeo,
    new THREE.MeshBasicMaterial({
      map: makeBoliFaceTexture(false),
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  openFaceMesh.position.y = 0.21;
  openFaceMesh.renderOrder = 3;
  head.add(openFaceMesh);

  const closedEyesGroup = new THREE.Group();
  closedEyesGroup.visible = false;
  const closedFaceMesh = new THREE.Mesh(
    faceGeo,
    new THREE.MeshBasicMaterial({
      map: makeBoliFaceTexture(true),
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  closedFaceMesh.position.y = 0.21;
  closedFaceMesh.renderOrder = 3;
  closedEyesGroup.add(closedFaceMesh);
  head.add(closedEyesGroup);

  // Badass layered anime hairstyle: sculpted base dome sitting HIGH above eyes + swept bangs framing forehead!
  const hairBaseGeo = new THREE.SphereGeometry(0.258, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.4);
  hairBaseGeo.scale(0.98, 1.04, 1.02);
  const hairBase = addOutlined(head, hairBaseGeo, hairMat, 0.017, true);
  hairBase.position.set(0, 0.255, -0.025);
  hairBase.rotation.x = -0.22;

  const backHair = addOutlined(head, new THREE.SphereGeometry(0.22, 16, 14), hairMat, 0.015, true);
  backHair.scale.set(0.95, 1.15, 0.72);
  backHair.position.set(0, 0.14, -0.155);

  // Short sharp parted bangs framing upper forehead WITHOUT covering eyes or eyebrows!
  const bangs: Array<[number, number, number, number, number, number, number, number]> = [
    [-0.15, 0.4, 0.17, 0.056, 0.13, 2.55, 0.2, -0.58],
    [-0.06, 0.42, 0.19, 0.05, 0.11, 2.48, 0.1, -0.45],
    [0.06, 0.42, 0.19, 0.05, 0.11, 2.48, -0.1, 0.45],
    [0.15, 0.4, 0.17, 0.056, 0.13, 2.55, -0.2, 0.58],
  ];
  bangs.forEach(([x, y, z, r, h, rx, ry, rz]) => {
    const bang = addOutlined(head, new THREE.ConeGeometry(r, h, 7), hairHighlightMat, 0.01, true);
    bang.position.set(x, y, z);
    bang.rotation.set(rx, ry, rz);
  });

  // Dramatic windswept shonen crown spikes sweeping dynamically back!
  const crownSpikes: Array<[number, number, number, number, number, number, number, number]> = [
    [0, 0.52, -0.03, 0.095, 0.36, -0.58, 0, 0],
    [-0.15, 0.47, -0.07, 0.085, 0.34, -0.68, -0.25, 0.46],
    [0.15, 0.47, -0.07, 0.085, 0.34, -0.68, 0.25, -0.46],
    [-0.09, 0.49, -0.17, 0.082, 0.34, -1.05, -0.18, 0.22],
    [0.09, 0.49, -0.17, 0.082, 0.34, -1.05, 0.18, -0.22],
    [0, 0.41, -0.25, 0.09, 0.32, -1.25, 0, 0],
  ];
  crownSpikes.forEach(([x, y, z, r, h, rx, ry, rz], idx) => {
    const sp = addOutlined(
      head,
      new THREE.ConeGeometry(r, h, 7),
      idx === 0 || idx === 2 ? hairHighlightMat : hairMat,
      0.013,
      true
    );
    sp.position.set(x, y, z);
    sp.rotation.set(rx, ry, rz);
  });

  // Sleek slim gold-accent headband strap sitting high on forehead + back tails
  const bandGeo = new THREE.TorusGeometry(0.225, 0.022, 8, 26);
  bandGeo.rotateX(Math.PI / 2 - 0.18);
  bandGeo.scale(0.98, 1, 1.03);
  const band = addOutlined(head, bandGeo, accentMat, 0.009, false);
  band.position.set(0, 0.375, -0.025);

  const makeTail = (side: -1 | 1) => {
    const tg = new THREE.Group();
    tg.position.set(side * 0.04, 0.33, -0.26);
    const seg = addOutlined(tg, new THREE.BoxGeometry(0.055, 0.28, 0.02), scarfMat, 0.008, false);
    seg.position.set(side * 0.04, -0.12, -0.06);
    seg.rotation.set(0.45, 0, side * 0.26);
    head.add(tg);
    return tg;
  };
  const bandanaTails: [THREE.Group, THREE.Group] = [makeTail(-1), makeTail(1)];

  // ==================== ATHLETIC ARMS + TACTICAL GLOVES ====================
  const buildArm = (side: -1 | 1) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.3, 0.48, 0);

    const shoulder = addOutlined(armGroup, new THREE.SphereGeometry(0.088, 12, 10), jacketMat, 0.013, true);
    shoulder.position.y = -0.03;

    const upper = addOutlined(armGroup, new THREE.CapsuleGeometry(0.068, 0.21, 8, 10), darkJacketMat, 0.014, true);
    upper.position.y = -0.2;

    const elbowGroup = new THREE.Group();
    elbowGroup.position.set(0, -0.35, 0);

    const forearm = addOutlined(elbowGroup, new THREE.CapsuleGeometry(0.058, 0.19, 8, 10), skinMat, 0.012, true);
    forearm.position.y = -0.1;

    const cuff = addOutlined(elbowGroup, new THREE.CylinderGeometry(0.068, 0.064, 0.05, 10), accentMat, 0.008, false);
    cuff.position.y = -0.18;

    const glove = addOutlined(elbowGroup, new THREE.SphereGeometry(0.068, 10, 10), gloveMat, 0.012, true);
    glove.scale.set(0.95, 1.05, 0.95);
    glove.position.y = -0.23;

    armGroup.add(elbowGroup);
    torso.add(armGroup);
    return { armGroup, elbowGroup };
  };

  const { armGroup: leftArm, elbowGroup: leftElbow } = buildArm(-1);
  const { armGroup: rightArm, elbowGroup: rightElbow } = buildArm(1);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.23, 0.1);
  weaponMount.rotation.x = Math.PI / 2;
  rightElbow.add(weaponMount);

  const muzzleFlash = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.13, 0),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 })
  );
  muzzleFlash.visible = false;
  weaponMount.add(muzzleFlash);

  // ==================== SLIM ATHLETIC LEGS + HIGH-TOP ANIME SNEAKERS (Feet flush at y = 0!) ====================
  const buildLeg = (side: -1 | 1) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * 0.125, 0.92, 0);

    const thigh = addOutlined(legGroup, new THREE.CapsuleGeometry(0.088, 0.28, 8, 12), pantsMat, 0.015, true);
    thigh.position.y = -0.22;

    const kneeGroup = new THREE.Group();
    kneeGroup.position.set(0, -0.44, 0);

    const shin = addOutlined(kneeGroup, new THREE.CapsuleGeometry(0.072, 0.25, 8, 12), pantsMat, 0.014, true);
    shin.position.y = -0.17;

    const sneakerGeo = new THREE.SphereGeometry(0.105, 14, 12);
    sneakerGeo.scale(0.92, 0.72, 1.48);
    const sneaker = addOutlined(kneeGroup, sneakerGeo, shoeMat, 0.015, true);
    sneaker.position.set(0, -0.39, 0.065);

    const soleGeo = new THREE.CylinderGeometry(0.095, 0.1, 0.045, 12);
    soleGeo.scale(0.95, 1, 1.42);
    const sole = addOutlined(kneeGroup, soleGeo, shoeAccentMat, 0.009, false);
    sole.position.set(0, -0.455, 0.065);

    legGroup.add(kneeGroup);
    bodyPivot.add(legGroup);
    return { legGroup, kneeGroup };
  };

  const { legGroup: leftLeg, kneeGroup: leftKnee } = buildLeg(-1);
  const { legGroup: rightLeg, kneeGroup: rightKnee } = buildLeg(1);

  // Outlined stylized parachute
  const parachute = new THREE.Group();
  parachute.position.set(0, 2.3, 0);
  parachute.visible = false;
  const canopy = addOutlined(
    parachute,
    new THREE.SphereGeometry(1.75, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
    jacketMat,
    0.032,
    false
  );
  canopy.scale.set(1.25, 0.65, 0.72);
  canopy.position.y = 0.55;
  const cordMat = new THREE.LineBasicMaterial({ color: BOLI_INK_COLOR });
  for (const sx of [-1.6, -0.7, 0.7, 1.6]) {
    const cg = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(sx * 0.18, -0.5, 0),
      new THREE.Vector3(sx, 0.75, 0),
    ]);
    parachute.add(new THREE.Line(cg, cordMat));
  }
  root.add(parachute);

  // Active skill aura ring
  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(1.85, 2.25, 32),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.08;
  auraRing.visible = false;
  root.add(auraRing);

  return {
    root,
    bodyPivot,
    torso,
    head,
    leftArm,
    rightArm,
    leftElbow,
    rightElbow,
    leftLeg,
    rightLeg,
    leftKnee,
    rightKnee,
    weaponMount,
    vestMeshes: [],
    helmetMeshes: [],
    backpackMeshes: [],
    parachute,
    muzzleFlash,
    auraRing,
    bandanaTails,
    closedEyesGroup,
    openEyes: [openFaceMesh],
    characterId: 'boli',
    animState: {
      lastTime: -1,
      stridePhase: 0,
      crawlPhase: 0,
      moveBlend: 0,
      sprintBlend: 0,
      crouchBlend: 0,
      proneBlend: 0,
      aimBlend: 0,
      airBlend: 0,
      hairAirX: 0,
      hairAirY: 0,
      hairAirZ: -0.2,
      poseBuf: new Float32Array(29),
      poseInitialized: false,
      prevEmoteId: null,
    },
  };
}
