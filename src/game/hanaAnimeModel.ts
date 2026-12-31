import * as THREE from 'three';
import { createSmoothInkGeo, getAnimeToonGradient } from './boliToonModel';
import type { CharacterRig } from './models';

const HANA_INK_COLOR = 0x1a1026;

function makeHanaFaceTexture(closed: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.translate(256, 192);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Soft anime sakura cheek blush with subtle diagonal lines
  ctx.fillStyle = closed ? 'rgba(244,114,182,0.22)' : 'rgba(244,114,182,0.34)';
  ctx.beginPath();
  ctx.ellipse(-98, 42, 30, 14, 0, 0, Math.PI * 2);
  ctx.ellipse(98, 42, 30, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  const drawAnimeEye = (ex: number, side: -1 | 1) => {
    if (closed) {
      // Gentle curved anime eyelashes shut
      ctx.strokeStyle = '#1a1026';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(ex - 28, -4);
      ctx.quadraticCurveTo(ex, 16, ex + 28, -4);
      ctx.stroke();
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(ex + side * 24, -4);
      ctx.lineTo(ex + side * 36, -12);
      ctx.stroke();
      return;
    }

    // Sclera rounded-almond anime eye shape
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(ex - side * 34, -14);
    ctx.quadraticCurveTo(ex, -46, ex + side * 34, -12);
    ctx.quadraticCurveTo(ex + side * 28, 28, ex, 30);
    ctx.quadraticCurveTo(ex - side * 30, 26, ex - side * 34, -14);
    ctx.closePath();
    ctx.fill();

    // Rich violet-to-sakura-pink vertical iris gradient!
    const grad = ctx.createLinearGradient(ex, -30, ex, 26);
    grad.addColorStop(0.0, '#1e1b4b');
    grad.addColorStop(0.45, '#9333ea');
    grad.addColorStop(0.85, '#f472b6');
    grad.addColorStop(1.0, '#fbcfe8');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(ex, -2, 21, 27, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark iris rim + deep pupil
    ctx.strokeStyle = '#1a1026';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.fillStyle = '#1e1b4b';
    ctx.beginPath();
    ctx.ellipse(ex, -4, 9, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bright anime twin catchlight sparkles
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 9, -16, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + 8, 11, 4.2, 0, Math.PI * 2);
    ctx.fill();
    // Tiny star glint
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(ex - 4, 14, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Signature glossy winged upper anime eyelash!
    ctx.strokeStyle = '#1a1026';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(ex - side * 36, -12);
    ctx.quadraticCurveTo(ex, -46, ex + side * 36, -14);
    ctx.stroke();
    // Outer lash wing flick
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(ex + side * 30, -14);
    ctx.lineTo(ex + side * 44, -24);
    ctx.stroke();

    // Delicate lower lash accent
    ctx.strokeStyle = 'rgba(26,16,38,0.55)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(ex - side * 18, 28);
    ctx.quadraticCurveTo(ex, 33, ex + side * 20, 26);
    ctx.stroke();
  };

  drawAnimeEye(-70, -1);
  drawAnimeEye(70, 1);

  // Delicate slim arched anime eyebrows
  ctx.strokeStyle = '#312e81';
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.moveTo(-104, -56);
  ctx.quadraticCurveTo(-70, -68, -36, -54);
  ctx.moveTo(104, -56);
  ctx.quadraticCurveTo(70, -68, 36, -54);
  ctx.stroke();

  // Tiny cute anime nose dot
  ctx.fillStyle = 'rgba(180,100,90,0.45)';
  ctx.beginPath();
  ctx.arc(0, 28, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Sweet confident anime smile!
  ctx.strokeStyle = '#701a3a';
  ctx.lineWidth = 6.5;
  if (closed) {
    ctx.beginPath();
    ctx.moveTo(-18, 70);
    ctx.quadraticCurveTo(0, 62, 18, 70);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-26, 66);
    ctx.quadraticCurveTo(0, 82, 26, 64);
    ctx.stroke();
    ctx.fillStyle = '#fb7185';
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.ellipse(0, 74, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * Builds **Hana**, Firestorm Royale's first stylized 3D **anime female character**!
 * Crafted with crisp cel-shading (`MeshToonMaterial`), fine dark-violet inverted-hull
 * 2D-style ink outlines, expressive sparkling violet/pink anime eyes & eyelashes,
 * layered bob + sweeping bangs + flowing high ponytail with sakura crystal clip,
 * cropped midnight-navy jacket, pleated sakura battle skirt, and sleek knee-high boots.
 */
export function createHanaAnimeRig(options?: {
  overrideColors?: { primary: number; accent: number };
}): CharacterRig {
  const gradMap = getAnimeToonGradient();
  const outlineMat = new THREE.MeshBasicMaterial({
    color: HANA_INK_COLOR,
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
    thickness = 0.015,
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

  const primaryCol = options?.overrideColors?.primary ?? 0x1e1b4b; // Midnight Indigo Anime Uniform
  const accentCol = options?.overrideColors?.accent ?? 0xf472b6; // Sakura Pink

  const navyMat = makeToon(primaryCol);
  const pinkMat = makeToon(accentCol);
  const whiteMat = makeToon(0xf8fafc);
  const goldMat = makeToon(0xfacc15);
  const cyanMat = makeToon(0x38bdf8);
  const skinMat = makeToon(0xfce0cd);
  const hairMat = makeToon(0x2e1a47); // Deep glossy anime violet-indigo hair
  const hairTipMat = makeToon(0x7e22ce); // Subtle violet highlight gradient locks
  const darkShortsMat = makeToon(0x18182b);
  const bootMat = makeToon(0x1f1933);

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // ==================== SLENDER FEMININE ANIME TORSO (Anchored at y = 0.92) ====================
  const torso = new THREE.Group();
  torso.position.set(0, 0.92, 0);
  bodyPivot.add(torso);

  // Contoured fitted waist & upper blouse/jacket
  const waistGeo = new THREE.CylinderGeometry(0.165, 0.14, 0.28, 16);
  waistGeo.scale(1.06, 1, 0.72);
  const waist = addOutlined(torso, waistGeo, whiteMat, 0.012, true);
  waist.position.y = 0.14;

  const bustGeo = new THREE.CylinderGeometry(0.205, 0.165, 0.3, 16);
  bustGeo.scale(1.08, 1, 0.76);
  const bust = addOutlined(torso, bustGeo, navyMat, 0.014, true);
  bust.position.y = 0.41;

  // Sailor/anime crisp white collar + pink neck ribbon + glowing cyan crystal brooch!
  const collarGeo = new THREE.CylinderGeometry(0.145, 0.185, 0.085, 16);
  collarGeo.scale(1.08, 1, 0.8);
  const collar = addOutlined(torso, collarGeo, whiteMat, 0.011, false);
  collar.position.y = 0.54;

  // Cute anime chest ribbon bow
  for (const side of [-1, 1]) {
    const bowLoop = addOutlined(torso, new THREE.SphereGeometry(0.055, 10, 8), pinkMat, 0.008, false);
    bowLoop.scale.set(1.4, 0.75, 0.45);
    bowLoop.position.set(side * 0.058, 0.46, 0.155);
    bowLoop.rotation.z = side * -0.22;
  }
  const brooch = addOutlined(torso, new THREE.OctahedronGeometry(0.048, 0), cyanMat, 0.008, false);
  brooch.scale.set(1, 1.2, 0.5);
  brooch.position.set(0, 0.46, 0.175);

  // Flared pleated sakura combat mini-skirt (iconic anime silhouette!)
  const skirtGeo = new THREE.CylinderGeometry(0.175, 0.34, 0.28, 18);
  skirtGeo.scale(1.06, 1, 0.92);
  const skirt = addOutlined(torso, skirtGeo, pinkMat, 0.015, true);
  skirt.position.y = -0.02;

  const skirtTrimGeo = new THREE.TorusGeometry(0.325, 0.02, 8, 22);
  skirtTrimGeo.rotateX(Math.PI / 2);
  skirtTrimGeo.scale(1.06, 1, 0.92);
  const skirtTrim = addOutlined(torso, skirtTrimGeo, whiteMat, 0.007, false);
  skirtTrim.position.y = -0.14;

  // Gold diagonal belt & pouch
  const beltGeo = new THREE.TorusGeometry(0.176, 0.026, 8, 20);
  beltGeo.rotateX(Math.PI / 2);
  beltGeo.scale(1.06, 1, 0.78);
  const belt = addOutlined(torso, beltGeo, goldMat, 0.009, false);
  belt.position.y = 0.1;

  // Slim neck
  const neck = addOutlined(torso, new THREE.CylinderGeometry(0.056, 0.068, 0.12, 12), skinMat, 0.01, false);
  neck.position.y = 0.59;

  // ==================== EXPRESSIVE 3D ANIME HEAD & FLOWING PONYTAIL ====================
  const head = new THREE.Group();
  head.position.set(0, 0.62, 0);
  torso.add(head);

  const headGeo = new THREE.SphereGeometry(0.228, 26, 22);
  headGeo.scale(0.95, 1.04, 0.95);
  const headMesh = addOutlined(head, headGeo, skinMat, 0.016, true);
  headMesh.position.y = 0.21;

  for (const side of [-1, 1]) {
    const ear = addOutlined(head, new THREE.SphereGeometry(0.044, 10, 8), skinMat, 0.009, false);
    ear.position.set(side * 0.215, 0.19, -0.02);
  }

  // Curved Anime Eyes & Lash Face Decal (zero z-fighting)
  const faceGeo = new THREE.SphereGeometry(
    0.234,
    24,
    18,
    Math.PI / 2 - 0.88,
    1.76,
    Math.PI * 0.22,
    Math.PI * 0.58
  );
  faceGeo.scale(0.95, 1.04, 0.95);
  const openFaceMesh = new THREE.Mesh(
    faceGeo,
    new THREE.MeshBasicMaterial({
      map: makeHanaFaceTexture(false),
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
      map: makeHanaFaceTexture(true),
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

  // Glossy layered anime hair cap sitting HIGH above her eyes + lush back skull volume
  const capGeo = new THREE.SphereGeometry(0.246, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.39);
  capGeo.scale(0.99, 1.04, 1.02);
  const cap = addOutlined(head, capGeo, hairMat, 0.015, true);
  cap.position.set(0, 0.255, -0.025);
  cap.rotation.x = -0.24;

  const backSkull = addOutlined(head, new THREE.SphereGeometry(0.215, 16, 14), hairMat, 0.014, true);
  backSkull.scale.set(0.96, 1.12, 0.72);
  backSkull.position.set(0, 0.16, -0.145);

  // Delicate parted bangs framing upper forehead WITHOUT touching her eyes!
  const bangs: Array<[number, number, number, number, number, number, number, number]> = [
    [-0.14, 0.395, 0.16, 0.048, 0.125, 2.52, 0.18, -0.52],
    [-0.055, 0.415, 0.18, 0.044, 0.105, 2.48, 0.08, -0.38],
    [0.055, 0.415, 0.18, 0.044, 0.105, 2.48, -0.08, 0.38],
    [0.14, 0.395, 0.16, 0.048, 0.125, 2.52, -0.18, 0.52],
  ];
  bangs.forEach(([x, y, z, r, h, rx, ry, rz]) => {
    const bang = addOutlined(head, new THREE.ConeGeometry(r, h, 8), hairMat, 0.009, true);
    bang.position.set(x, y, z);
    bang.rotation.set(rx, ry, rz);
  });

  // Iconic long anime side locks framing cheeks OUTSIDE her eyes!
  for (const side of [-1, 1]) {
    const lock = addOutlined(head, new THREE.ConeGeometry(0.05, 0.38, 8), hairTipMat, 0.01, true);
    lock.position.set(side * 0.235, 0.1, 0.05);
    lock.rotation.set(3.08, 0, side * -0.16);
  }

  // Sakura crystal hair clip sitting neatly on upper temple!
  const clip = addOutlined(head, new THREE.OctahedronGeometry(0.044, 0), pinkMat, 0.008, false);
  clip.scale.set(1.3, 0.85, 0.45);
  clip.position.set(-0.17, 0.365, 0.165);
  clip.rotation.z = -0.35;

  // High glossy flowing anime ponytail + fluttering twin pink ribbons!
  const scrunchy = addOutlined(head, new THREE.TorusGeometry(0.065, 0.025, 8, 16), pinkMat, 0.009, false);
  scrunchy.position.set(0, 0.36, -0.22);
  scrunchy.rotation.x = 0.85;

  const ponyCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.36, -0.24),
    new THREE.Vector3(0, 0.3, -0.4),
    new THREE.Vector3(0, 0.02, -0.48),
    new THREE.Vector3(0, -0.32, -0.42),
  ]);
  const ponyTube = addOutlined(head, new THREE.TubeGeometry(ponyCurve, 16, 0.09, 10, false), hairTipMat, 0.015, true);
  ponyTube.scale.set(1.15, 1, 0.85);
  const ponyTip = addOutlined(head, new THREE.ConeGeometry(0.095, 0.26, 10), hairTipMat, 0.013, true);
  ponyTip.position.set(0, -0.4, -0.41);
  ponyTip.rotation.x = Math.PI - 0.1;

  const makeRibbonTail = (side: -1 | 1) => {
    const tg = new THREE.Group();
    tg.position.set(side * 0.05, 0.35, -0.25);
    const rib = addOutlined(tg, new THREE.BoxGeometry(0.045, 0.34, 0.016), pinkMat, 0.007, false);
    rib.position.set(side * 0.06, -0.15, -0.06);
    rib.rotation.set(0.4, 0, side * 0.35);
    head.add(tg);
    return tg;
  };
  const bandanaTails: [THREE.Group, THREE.Group] = [makeRibbonTail(-1), makeRibbonTail(1)];

  // ==================== SLENDER ARMS + FINGERLESS COMBAT GLOVES ====================
  const buildArm = (side: -1 | 1) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.26, 0.48, 0);

    const shoulder = addOutlined(armGroup, new THREE.SphereGeometry(0.072, 12, 10), navyMat, 0.011, true);
    shoulder.position.y = -0.02;

    const upper = addOutlined(armGroup, new THREE.CapsuleGeometry(0.052, 0.22, 8, 10), navyMat, 0.011, true);
    upper.position.y = -0.2;

    const elbowGroup = new THREE.Group();
    elbowGroup.position.set(0, -0.35, 0);

    const forearm = addOutlined(elbowGroup, new THREE.CapsuleGeometry(0.046, 0.2, 8, 10), skinMat, 0.01, true);
    forearm.position.y = -0.1;

    const wrist = addOutlined(elbowGroup, new THREE.CylinderGeometry(0.054, 0.052, 0.045, 10), pinkMat, 0.007, false);
    wrist.position.y = -0.17;

    const hand = addOutlined(elbowGroup, new THREE.SphereGeometry(0.056, 10, 10), bootMat, 0.01, true);
    hand.position.y = -0.23;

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
    new THREE.MeshBasicMaterial({ color: 0xf9a8d4, transparent: true, opacity: 0.95 })
  );
  muzzleFlash.visible = false;
  weaponMount.add(muzzleFlash);

  // ==================== SLENDER ANIME LEGS + KNEE-HIGH BOOTS (Feet flush at y = 0!) ====================
  const buildLeg = (side: -1 | 1) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * 0.115, 0.92, 0);

    // Upper thigh (dark shorts under skirt + graceful bare thigh)
    const upperShort = addOutlined(legGroup, new THREE.CapsuleGeometry(0.08, 0.12, 8, 12), darkShortsMat, 0.012, true);
    upperShort.position.y = -0.11;

    const thigh = addOutlined(legGroup, new THREE.CapsuleGeometry(0.068, 0.24, 8, 12), skinMat, 0.012, true);
    thigh.position.y = -0.27;

    const kneeGroup = new THREE.Group();
    kneeGroup.position.set(0, -0.44, 0);

    // Sleek knee-high anime boots with sakura pink cuff!
    const bootTop = addOutlined(kneeGroup, new THREE.TorusGeometry(0.074, 0.018, 8, 16), pinkMat, 0.007, false);
    bootTop.rotation.x = Math.PI / 2;
    bootTop.position.y = -0.02;

    const shin = addOutlined(kneeGroup, new THREE.CapsuleGeometry(0.062, 0.28, 8, 12), bootMat, 0.012, true);
    shin.position.y = -0.18;

    const shoeGeo = new THREE.SphereGeometry(0.088, 12, 10);
    shoeGeo.scale(0.88, 0.68, 1.48);
    const shoe = addOutlined(kneeGroup, shoeGeo, bootMat, 0.012, true);
    shoe.position.set(0, -0.405, 0.055);

    const soleGeo = new THREE.CylinderGeometry(0.08, 0.085, 0.036, 12);
    soleGeo.scale(0.92, 1, 1.42);
    const sole = addOutlined(kneeGroup, soleGeo, pinkMat, 0.008, false);
    sole.position.set(0, -0.462, 0.055);

    legGroup.add(kneeGroup);
    bodyPivot.add(legGroup);
    return { legGroup, kneeGroup };
  };

  const { legGroup: leftLeg, kneeGroup: leftKnee } = buildLeg(-1);
  const { legGroup: rightLeg, kneeGroup: rightKnee } = buildLeg(1);

  // Sakura Parachute
  const parachute = new THREE.Group();
  parachute.position.set(0, 2.3, 0);
  parachute.visible = false;
  const canopy = addOutlined(
    parachute,
    new THREE.SphereGeometry(1.75, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
    pinkMat,
    0.03,
    false
  );
  canopy.scale.set(1.25, 0.65, 0.72);
  canopy.position.y = 0.55;
  const cordMat = new THREE.LineBasicMaterial({ color: HANA_INK_COLOR });
  for (const sx of [-1.6, -0.7, 0.7, 1.6]) {
    const cg = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(sx * 0.18, -0.5, 0),
      new THREE.Vector3(sx, 0.75, 0),
    ]);
    parachute.add(new THREE.Line(cg, cordMat));
  }
  root.add(parachute);

  // Sakura Dança das Pétalas aura ring
  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(1.9, 2.3, 32),
    new THREE.MeshBasicMaterial({
      color: 0xf472b6,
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
    characterId: 'hana',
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
