import * as THREE from 'three';
import { CHARACTERS, ELGATO_OUTFITS, GLOO_SKINS, loadElGatoOutfit, WEAPON_SKINS } from './constants';
import { loadAndRigRinoFbx, R15BoneRig } from './fbxRigger';
import { createBoliToonRig } from './boliToonModel';
import { createHanaAnimeRig } from './hanaAnimeModel';
import { attachAnimatedSkinShader } from './skinShaders';
import { getWeaponSkinTextures } from './textures';
import {
  CharacterId,
  ElGatoOutfitId,
  EmoteId,
  GlooSkinId,
  LootCategory,
  WeaponId,
  WeaponSkinId,
} from './types';

export interface CharacterAnimState {
  lastTime: number;
  stridePhase: number;
  crawlPhase: number;
  moveBlend: number;
  sprintBlend: number;
  crouchBlend: number;
  proneBlend: number;
  aimBlend: number;
  airBlend: number;
  hairAirX: number;
  hairAirY: number;
  hairAirZ: number;
  poseBuf: Float32Array;
  poseInitialized: boolean;
  prevEmoteId: EmoteId | null;
}

export interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftElbow: THREE.Group;
  rightElbow: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  weaponMount: THREE.Group;
  vestMeshes: THREE.Object3D[];
  helmetMeshes: THREE.Object3D[];
  backpackMeshes: THREE.Object3D[];
  parachute: THREE.Group;
  muzzleFlash: THREE.Mesh;
  auraRing: THREE.Mesh;
  bandanaTails?: [THREE.Group, THREE.Group];
  closedEyesGroup?: THREE.Group;
  openEyes?: THREE.Object3D[];
  jetpackGroup?: THREE.Group;
  jetpackFlames?: THREE.Mesh[];
  hairMaterials?: Array<{
    mat: THREE.MeshStandardMaterial;
    baseColor: number;
    baseEmissive: number;
    baseEmissiveIntensity: number;
  }>;
  kiAuraGroup?: THREE.Group;
  kiGroundRing?: THREE.Mesh;
  kiInnerShell?: THREE.Mesh;
  kiOuterShell?: THREE.Mesh;
  kiFlames?: THREE.Mesh[];
  kiSparks?: THREE.Mesh[];
  fbxRig?: R15BoneRig;
  characterId?: CharacterId;
  animState: CharacterAnimState;
}

function createRoundedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  radius: number,
  segments = 5
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(width, height, depth, segments, segments, segments);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const hx = width * 0.5;
  const hy = height * 0.5;
  const hz = depth * 0.5;
  const r = Math.min(radius, hx * 0.85, hy * 0.85, hz * 0.85);
  const ix = hx - r;
  const iy = hy - r;
  const iz = hz - r;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const cx = THREE.MathUtils.clamp(x, -ix, ix);
    const cy = THREE.MathUtils.clamp(y, -iy, iy);
    const cz = THREE.MathUtils.clamp(z, -iz, iz);

    const dx = x - cx;
    const dy = y - cy;
    const dz = z - cz;
    const len = Math.hypot(dx, dy, dz);

    if (len > 1e-6) {
      const s = r / len;
      pos.setXYZ(i, cx + dx * s, cy + dy * s, cz + dz * s);
    }
  }

  geo.computeVertexNormals();
  return geo;
}

export function createWeaponModel(weaponId: WeaponId, skinId: WeaponSkinId = 'default'): THREE.Group {
  const group = new THREE.Group();
  const skin = WEAPON_SKINS[skinId] || WEAPON_SKINS.default;
  const texSet = getWeaponSkinTextures(skinId);
  const isThemed = skinId !== 'default';

  const baseColor =
    skinId === 'default'
      ? weaponId === 'm1887'
        ? 0x5c3419
        : weaponId === 'awm'
        ? 0x3f6212
        : weaponId === 'scar'
        ? 0xb45309
        : weaponId === 'desert'
        ? 0xd4d4d8
        : skin.primary
      : 0xffffff;

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: baseColor,
    map: texSet.map,
    roughness: skin.roughness,
    metalness: skin.metalness,
    clearcoat: skin.clearcoat,
    clearcoatRoughness: isThemed ? 0.12 : 0.42,
    emissive: texSet.emissiveMap ? 0xffffff : skin.emissive,
    emissiveMap: texSet.emissiveMap || null,
    emissiveIntensity: texSet.emissiveMap ? skin.emissiveIntensity : skin.emissiveIntensity * 0.35,
  });
  if (isThemed) {
    attachAnimatedSkinShader(bodyMat, skinId);
  }

  const metalMat = new THREE.MeshStandardMaterial({
    color: isThemed ? 0x111318 : 0x18181b,
    roughness: 0.24,
    metalness: 0.9,
  });

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: skin.accent,
    roughness: Math.max(0.08, skin.roughness * 0.72),
    metalness: Math.min(0.98, skin.metalness + 0.08),
    clearcoat: skin.clearcoat,
    clearcoatRoughness: 0.08,
    emissive: isThemed ? (skin.emissive === 0xffffff ? skin.accent : skin.emissive) : 0x000000,
    emissiveIntensity: isThemed ? Math.min(0.75, skin.emissiveIntensity * 0.4) : 0,
  });
  if (isThemed) {
    attachAnimatedSkinShader(accentMat, skinId);
  }

  const glowColor = isThemed ? (skin.emissive === 0xffffff ? skin.accent : skin.emissive) : 0x000000;
  const glowMat = new THREE.MeshStandardMaterial({
    color: isThemed ? skin.accent : 0x52525b,
    emissive: glowColor,
    emissiveIntensity: isThemed ? Math.max(0.95, skin.emissiveIntensity * 1.1) : 0,
    roughness: 0.16,
    metalness: 0.45,
  });

  const gripMat = new THREE.MeshStandardMaterial({
    color: isThemed ? 0x18181b : 0x27272a,
    roughness: 0.78,
    metalness: 0.15,
  });

  const woodMat = isThemed
    ? bodyMat
    : new THREE.MeshStandardMaterial({
        color: 0x7c2d12,
        roughness: 0.65,
        metalness: 0.12,
      });

  if (weaponId === 'katana') {
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.26, 8), gripMat);
    hilt.rotation.x = Math.PI / 2;
    hilt.position.z = -0.1;

    const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.035, 8), accentMat);
    pommel.rotation.x = Math.PI / 2;
    pommel.position.z = -0.23;

    const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 12), accentMat);
    guard.rotation.x = Math.PI / 2;
    guard.position.z = 0.03;

    const bladeMat = new THREE.MeshPhysicalMaterial({
      color: isThemed ? 0xffffff : 0xe4e4e7,
      map: isThemed ? texSet.map : null,
      roughness: 0.12,
      metalness: 0.96,
      clearcoat: 1.0,
      emissive: isThemed ? glowColor : 0x000000,
      emissiveMap: texSet.emissiveMap || null,
      emissiveIntensity: isThemed ? Math.max(0.7, skin.emissiveIntensity * 0.9) : 0,
    });
    if (isThemed) {
      attachAnimatedSkinShader(bladeMat, skinId);
    }
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.013, 0.044, 0.84),
      bladeMat
    );
    blade.position.z = 0.45;

    const edgeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.82), isThemed ? glowMat : metalMat);
    edgeGlow.position.set(0, -0.022, 0.45);

    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.012, 0.81), metalMat);
    spine.position.set(0, 0.021, 0.44);

    group.add(hilt, pommel, guard, blade, edgeGlow, spine);
    return group;
  }

  if (weaponId === 'marreta') {
    const shaftMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.78, metalness: 0.08 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.32, metalness: 0.88 });
    const strikeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.65 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.92, metalness: 0.04 });

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.92, 10), shaftMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.28;

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.26, 10), rubberMat);
    grip.rotation.x = Math.PI / 2;
    grip.position.z = -0.05;

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.038, 0.09, 10), strikeMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.z = 0.68;

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.16), headMat);
    head.position.z = 0.78;

    const faceL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 0.18), strikeMat);
    faceL.position.set(-0.17, 0, 0.78);
    const faceR = faceL.clone();
    faceR.position.set(0.17, 0, 0.78);

    group.add(shaft, grip, collar, head, faceL, faceR);
    return group;
  }

  if (weaponId === 'desert') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.072, 0.34), bodyMat);
    slide.position.set(0, 0.05, 0.09);
    const barrelRib = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.024, 0.24), accentMat);
    barrelRib.position.set(0, 0.092, 0.14);
    const trimLine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.01, 0.3), isThemed ? glowMat : metalMat);
    trimLine.position.set(0, 0.048, 0.09);
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.058, 0.06), isThemed ? accentMat : metalMat);
    muzzle.position.set(0, 0.05, 0.28);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.035, 0.24), metalMat);
    frame.position.set(0, 0.012, 0.07);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.155, 0.072), gripMat);
    grip.position.set(0, -0.058, -0.05);
    grip.rotation.x = 0.24;
    const magBase = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.03, 0.078), isThemed ? glowMat : accentMat);
    magBase.position.set(0, -0.14, -0.07);
    group.add(slide, barrelRib, trimLine, muzzle, frame, grip, magBase);
    return group;
  }

  if (weaponId === 'g18') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.055, 0.26), bodyMat);
    slide.position.set(0, 0.04, 0.05);
    const topStrip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.012, 0.22), isThemed ? glowMat : accentMat);
    topStrip.position.set(0, 0.07, 0.06);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 8), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.045, 0.19);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 0.06), gripMat);
    grip.position.set(0, -0.04, -0.04);
    grip.rotation.x = 0.22;
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.042), accentMat);
    mag.position.set(0, -0.11, -0.06);
    mag.rotation.x = 0.22;
    group.add(slide, topStrip, barrel, grip, mag);
    return group;
  }

  if (weaponId === 'm1887') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.28), bodyMat);
    stock.position.set(0, -0.01, -0.18);
    stock.rotation.x = -0.12;
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.078, 0.24), isThemed ? bodyMat : metalMat);
    receiver.position.set(0, 0.02, 0.04);
    const trimPlate = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.022, 0.18), isThemed ? glowMat : accentMat);
    trimPlate.position.set(0, 0.022, 0.04);
    const barrelTop = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 10), metalMat);
    barrelTop.rotation.x = Math.PI / 2;
    barrelTop.position.set(0, 0.04, 0.42);
    const barrelUnder = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.46, 10), accentMat);
    barrelUnder.rotation.x = Math.PI / 2;
    barrelUnder.position.set(0, 0.008, 0.37);
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.2, 8), bodyMat);
    pump.rotation.x = Math.PI / 2;
    pump.position.set(0, 0.005, 0.34);
    group.add(stock, receiver, trimPlate, barrelTop, barrelUnder, pump);
    return group;
  }

  if (weaponId === 'ump') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.092, 0.34), bodyMat);
    receiver.position.set(0, 0.03, 0.06);
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.072, 0.16), accentMat);
    shroud.position.set(0, 0.032, 0.29);
    const railGlow = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.014, 0.3), isThemed ? glowMat : metalMat);
    railGlow.position.set(0, 0.052, 0.07);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 8), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.032, 0.42);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 0.055), gripMat);
    grip.position.set(0, -0.06, -0.04);
    grip.rotation.x = 0.2;
    const foregrip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.1, 8), gripMat);
    foregrip.position.set(0, -0.05, 0.26);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.21, 0.048), isThemed ? bodyMat : metalMat);
    mag.position.set(0, -0.1, 0.13);
    mag.rotation.x = -0.12;
    const foldStock = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.075, 0.2), isThemed ? accentMat : gripMat);
    foldStock.position.set(0, 0.02, -0.2);
    const holo = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.042, 0.07), isThemed ? glowMat : accentMat);
    holo.position.set(0, 0.095, 0.08);
    group.add(receiver, shroud, railGlow, barrel, grip, foregrip, mag, foldStock, holo);
    return group;
  }

  if (weaponId === 'mp40') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.36), bodyMat);
    receiver.position.set(0, 0.02, 0.06);
    const shroudBand = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.08, 10), isThemed ? glowMat : accentMat);
    shroudBand.rotation.x = Math.PI / 2;
    shroudBand.position.set(0, 0.025, 0.27);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.24, 8), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.025, 0.34);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 0.055), gripMat);
    grip.position.set(0, -0.06, -0.05);
    grip.rotation.x = 0.2;
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.22, 0.042), accentMat);
    mag.position.set(0, -0.11, 0.12);
    mag.rotation.x = -0.1;
    const stockBar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.022, 0.22), isThemed ? accentMat : metalMat);
    stockBar.position.set(0, 0.02, -0.2);
    group.add(receiver, shroudBand, barrel, grip, mag, stockBar);
    return group;
  }

  if (weaponId === 'awm') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.095, 0.36), bodyMat);
    stock.position.set(0, 0, -0.16);
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.085, 0.36), bodyMat);
    receiver.position.set(0, 0.02, 0.14);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.62, 10), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.035, 0.6);
    const barrelBand = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 10), isThemed ? glowMat : accentMat);
    barrelBand.rotation.x = Math.PI / 2;
    barrelBand.position.set(0, 0.035, 0.48);
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.042, 0.07), isThemed ? glowMat : accentMat);
    muzzle.position.set(0, 0.035, 0.91);
    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.28, 12), isThemed ? bodyMat : metalMat);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.095, 0.14);
    const scopeRing = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, 0.035, 12), isThemed ? glowMat : accentMat);
    scopeRing.rotation.x = Math.PI / 2;
    scopeRing.position.set(0, 0.095, 0.22);
    const scopeLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.01, 12),
      new THREE.MeshPhysicalMaterial({
        color: isThemed ? skin.accent : 0x38bdf8,
        emissive: isThemed ? glowColor : 0x0284c7,
        emissiveIntensity: 0.7,
        roughness: 0.05,
        metalness: 0.2,
        clearcoat: 1,
      })
    );
    scopeLens.rotation.x = Math.PI / 2;
    scopeLens.position.set(0, 0.095, 0.28);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.11, 0.08), accentMat);
    mag.position.set(0, -0.065, 0.12);
    group.add(stock, receiver, barrel, barrelBand, muzzle, scopeTube, scopeRing, scopeLens, mag);
    return group;
  }

  if (weaponId === 'ak47') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.105, 0.28), woodMat);
    stock.position.set(0, -0.008, -0.22);
    stock.rotation.x = -0.1;
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.085, 0.34), isThemed ? bodyMat : metalMat);
    receiver.position.set(0, 0.024, 0.08);
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.074, 0.24), woodMat);
    handguard.position.set(0, 0.024, 0.34);
    const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 8), isThemed ? glowMat : accentMat);
    gasTube.rotation.x = Math.PI / 2;
    gasTube.position.set(0, 0.068, 0.34);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 10), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.028, 0.56);
    const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.055, 0.02), isThemed ? glowMat : accentMat);
    frontPost.position.set(0, 0.056, 0.66);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.12, 0.052), isThemed ? gripMat : woodMat);
    grip.position.set(0, -0.06, -0.03);
    grip.rotation.x = 0.26;
    const magUpper = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.13, 0.07), accentMat);
    magUpper.position.set(0, -0.065, 0.14);
    magUpper.rotation.x = -0.22;
    const magLower = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.066), isThemed ? bodyMat : accentMat);
    magLower.position.set(0, -0.155, 0.18);
    magLower.rotation.x = -0.48;
    group.add(stock, receiver, handguard, gasTube, barrel, frontPost, grip, magUpper, magLower);
    return group;
  }

  if (weaponId === 'groza') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.098, 0.42), bodyMat);
    receiver.position.set(0, 0.022, 0.02);
    const carryRail = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.055, 0.28), accentMat);
    carryRail.position.set(0, 0.095, 0.06);
    const energyTrim = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.014, 0.34), isThemed ? glowMat : metalMat);
    energyTrim.position.set(0, 0.045, 0.03);
    const silencer = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.28, 12), metalMat);
    silencer.rotation.x = Math.PI / 2;
    silencer.position.set(0, 0.03, 0.37);
    const silencerRing = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.035, 12), isThemed ? glowMat : accentMat);
    silencerRing.rotation.x = Math.PI / 2;
    silencerRing.position.set(0, 0.03, 0.47);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.125, 0.055), gripMat);
    grip.position.set(0, -0.065, 0.12);
    grip.rotation.x = 0.18;
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.19, 0.068), accentMat);
    mag.position.set(0, -0.095, -0.11);
    mag.rotation.x = -0.15;
    group.add(receiver, carryRail, energyTrim, silencer, silencerRing, grip, mag);
    return group;
  }

  if (weaponId === 'scar') {
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.105, 0.28), bodyMat);
    stock.position.set(0, 0.008, -0.21);
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.1, 0.42), bodyMat);
    receiver.position.set(0, 0.03, 0.14);
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.016, 0.42), accentMat);
    railTop.position.set(0, 0.086, 0.15);
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.015, 0.24), isThemed ? glowMat : metalMat);
    sideRail.position.set(0, 0.032, 0.22);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.26, 10), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, 0.46);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.12, 0.052), gripMat);
    grip.position.set(0, -0.065, -0.02);
    grip.rotation.x = 0.22;
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.17, 0.068), accentMat);
    mag.position.set(0, -0.09, 0.13);
    mag.rotation.x = -0.12;
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.046, 0.1), isThemed ? glowMat : metalMat);
    optic.position.set(0, 0.112, 0.08);
    group.add(stock, receiver, railTop, sideRail, barrel, grip, mag, optic);
    return group;
  }

  // M4A1 Tactical
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.095, 0.25), isThemed ? bodyMat : gripMat);
  stock.position.set(0, 0.005, -0.2);
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.085, 0.34), bodyMat);
  receiver.position.set(0, 0.02, 0.08);
  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.068, 0.26), accentMat);
  handguard.position.set(0, 0.025, 0.35);
  const railStrip = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.012, 0.24), isThemed ? glowMat : metalMat);
  railStrip.position.set(0, 0.026, 0.35);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.24, 10), metalMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.03, 0.56);
  const muzzleTip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 10), isThemed ? glowMat : metalMat);
  muzzleTip.rotation.x = Math.PI / 2;
  muzzleTip.position.set(0, 0.03, 0.67);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.05), gripMat);
  grip.position.set(0, -0.06, -0.02);
  grip.rotation.x = 0.24;
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.16, 0.065), isThemed ? accentMat : metalMat);
  mag.position.set(0, -0.085, 0.14);
  mag.rotation.x = -0.18;
  const sight = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.042, 0.09), isThemed ? glowMat : metalMat);
  sight.position.set(0, 0.082, 0.08);

  group.add(stock, receiver, handguard, railStrip, barrel, muzzleTip, grip, mag, sight);
  return group;
}

export interface LootChestBurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rotSpeed: number;
}

export interface LootChestModelData {
  group: THREE.Group;
  lidGroup: THREE.Group;
  lightBeam: THREE.Mesh;
  haloBeam: THREE.Mesh;
  floatingRings: THREE.Group;
  glowCore: THREE.Mesh;
  sparkles: THREE.Points;
  sparklePositions: Float32Array;
  burstGroup: THREE.Group;
  burstParticles: LootChestBurstParticle[];
}

export function createLootChestModel(isLegendary = false): LootChestModelData {
  const group = new THREE.Group();

  const mainColor = isLegendary ? 0x18181b : 0x27272a;
  const trimColor = isLegendary ? 0xf59e0b : 0xeab308;
  const beamColor = isLegendary ? 0xfde047 : 0x38bdf8;
  const coreColor = isLegendary ? 0xf59e0b : 0x06b6d4;

  const baseMat = new THREE.MeshStandardMaterial({
    color: mainColor,
    roughness: 0.54,
    metalness: 0.58,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    roughness: 0.22,
    metalness: 0.94,
  });

  // 1. Chest Main Tub (rounded composite silhouette)
  const baseBox = new THREE.Mesh(createRoundedBoxGeometry(0.92, 0.44, 0.58, 0.04, 2), baseMat);
  baseBox.position.y = 0.22;
  baseBox.castShadow = true;
  baseBox.receiveShadow = true;
  group.add(baseBox);

  // Corner reinforcement brackets
  [-0.44, 0.44].forEach((cx) => {
    [-0.27, 0.27].forEach((cz) => {
      const corner = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.45, 0.09), trimMat);
      corner.position.set(cx, 0.225, cz);
      group.add(corner);
    });
  });

  // Golden base rim & front lock latch
  const baseRim = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.055, 0.61), trimMat);
  baseRim.position.y = 0.42;
  group.add(baseRim);

  const lockClasp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.17, 0.06), trimMat);
  lockClasp.position.set(0, 0.34, 0.31);
  group.add(lockClasp);

  const lockCrest = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.065, 0),
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: trimColor,
      emissiveIntensity: 0.65,
      roughness: 0.2,
      metalness: 0.85,
    })
  );
  lockCrest.position.set(0, 0.34, 0.345);
  group.add(lockCrest);

  // Interior glowing treasure bullion
  const interiorGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.82, 0.09, 0.48),
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.9,
    })
  );
  interiorGlow.position.y = 0.38;
  group.add(interiorGlow);

  // 2. Hinged Chest Lid (pivots backwards on rear hinge)
  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, 0.44, -0.29);

  const lidMesh = new THREE.Mesh(createRoundedBoxGeometry(0.94, 0.19, 0.6, 0.04, 2), baseMat);
  lidMesh.position.set(0, 0.095, 0.29);
  lidMesh.castShadow = true;
  lidGroup.add(lidMesh);

  const lidRim = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.06, 0.62), trimMat);
  lidRim.position.set(0, 0.03, 0.29);
  lidGroup.add(lidRim);

  const lidHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.4, 8), trimMat);
  lidHandle.rotation.z = Math.PI / 2;
  lidHandle.position.set(0, 0.21, 0.29);
  lidGroup.add(lidHandle);

  group.add(lidGroup);

  // 3. Ground Glowing Aura Ring
  const groundRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.98, 28),
    new THREE.MeshBasicMaterial({
      color: trimColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    })
  );
  groundRing.rotation.x = -Math.PI / 2;
  groundRing.position.y = 0.035;
  group.add(groundRing);

  // 4. Feixe de Luz Vertical (Skyward Light Beam Beacon)
  const beamHeight = 68;
  const lightBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.72, beamHeight, 14, 1, true),
    new THREE.MeshBasicMaterial({
      color: beamColor,
      transparent: true,
      opacity: 0.46,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  lightBeam.position.y = beamHeight / 2;
  group.add(lightBeam);

  const haloBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.85, 1.95, beamHeight, 14, 1, true),
    new THREE.MeshBasicMaterial({
      color: beamColor,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  haloBeam.position.y = beamHeight / 2;
  group.add(haloBeam);

  // 5. Floating 3D Holographic Rings & Rotating Diamond Core
  const floatingRings = new THREE.Group();
  floatingRings.position.y = 1.15;

  const glowCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.2, 0),
    new THREE.MeshStandardMaterial({
      color: coreColor,
      emissive: coreColor,
      emissiveIntensity: 0.9,
      roughness: 0.15,
      metalness: 0.65,
    })
  );
  floatingRings.add(glowCore);

  const ring1 = new THREE.Mesh(
    new THREE.TorusGeometry(0.4, 0.022, 6, 24),
    new THREE.MeshBasicMaterial({
      color: trimColor,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  ring1.rotation.x = Math.PI / 2;
  floatingRings.add(ring1);

  const ring2 = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.016, 6, 24),
    new THREE.MeshBasicMaterial({
      color: beamColor,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  ring2.rotation.x = Math.PI / 3;
  ring2.rotation.y = Math.PI / 4;
  floatingRings.add(ring2);

  group.add(floatingRings);

  // 6. Floating Sparkles Particle System
  const sparkleCount = 28;
  const sparkleGeo = new THREE.BufferGeometry();
  const sparklePositions = new Float32Array(sparkleCount * 3);
  for (let i = 0; i < sparkleCount; i++) {
    const angle = (i / sparkleCount) * Math.PI * 2;
    const rad = 0.25 + Math.random() * 0.38;
    sparklePositions[i * 3] = Math.cos(angle) * rad;
    sparklePositions[i * 3 + 1] = 0.4 + Math.random() * 2.2;
    sparklePositions[i * 3 + 2] = Math.sin(angle) * rad;
  }
  sparkleGeo.setAttribute('position', new THREE.BufferAttribute(sparklePositions, 3));

  const sparkles = new THREE.Points(
    sparkleGeo,
    new THREE.PointsMaterial({
      color: isLegendary ? 0xfef08a : 0xbae6fd,
      size: 0.24,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  group.add(sparkles);

  // 7. Burst particle group for golden coins & floating shards when opened
  const burstGroup = new THREE.Group();
  burstGroup.position.set(0, 0.52, 0);
  burstGroup.visible = false;
  const burstParticles: LootChestBurstParticle[] = [];
  const coinGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.03, 10);
  const shardGeo = new THREE.OctahedronGeometry(0.09, 0);
  for (let i = 0; i < 14; i++) {
    const isCoin = i % 2 === 0;
    const mat = new THREE.MeshBasicMaterial({
      color: isCoin ? 0xfacc15 : beamColor,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(isCoin ? coinGeo : shardGeo, mat);
    if (isCoin) mesh.rotation.x = Math.PI / 2;
    const angle = (i / 14) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
    const spd = 1.6 + Math.random() * 1.8;
    burstGroup.add(mesh);
    burstParticles.push({
      mesh,
      vx: Math.cos(angle) * spd,
      vy: 3.4 + Math.random() * 2.2,
      vz: Math.sin(angle) * spd,
      rotSpeed: (Math.random() > 0.5 ? 1 : -1) * (4 + Math.random() * 4),
    });
  }
  group.add(burstGroup);

  return {
    group,
    lidGroup,
    lightBeam,
    haloBeam,
    floatingRings,
    glowCore,
    sparkles,
    sparklePositions,
    burstGroup,
    burstParticles,
  };
}


function buildWearableJetpack(): { group: THREE.Group; flames: THREE.Mesh[] } {
  const group = new THREE.Group();
  const flames: THREE.Mesh[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.32, metalness: 0.78 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x0891b2,
    emissiveIntensity: 0.65,
    roughness: 0.22,
    metalness: 0.7,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.28, metalness: 0.8 });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92 });

  const core = new THREE.Mesh(createRoundedBoxGeometry(0.24, 0.34, 0.14, 0.04, 2), bodyMat);
  group.add(core);

  const gauge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.03), accentMat);
  gauge.position.set(0, 0.02, -0.075);
  group.add(gauge);

  [-0.14, 0.14].forEach((tx) => {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.42, 12), bodyMat);
    tank.position.set(tx, -0.02, -0.02);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), trimMat);
    cap.position.set(tx, 0.19, -0.02);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, 0.11, 10), trimMat);
    nozzle.position.set(tx, -0.26, -0.02);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.48, 8), flameMat);
    flame.rotation.x = Math.PI;
    flame.position.set(tx, -0.54, -0.02);
    flame.visible = false;
    flames.push(flame);
    group.add(tank, cap, nozzle, flame);
  });

  return { group, flames };
}

export function createJetpackModel(): THREE.Group {
  const { group, flames } = buildWearableJetpack();
  flames.forEach((f) => {
    f.visible = true;
    f.scale.set(0.9, 0.75, 0.9);
  });
  return group;
}

export function createSupercarModel(bodyHex = 0xef4444): { group: THREE.Group; wheels: THREE.Group[] } {
  const group = new THREE.Group();
  const wheels: THREE.Group[] = [];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: bodyHex,
    roughness: 0.16,
    metalness: 0.55,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.35, metalness: 0.65 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.06,
    metalness: 0.85,
    transparent: true,
    opacity: 0.72,
  });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.85, metalness: 0.1 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.22, metalness: 0.92 });

  // Lower sculpted chassis + carbon front splitter
  const lowerHull = new THREE.Mesh(createRoundedBoxGeometry(2.12, 0.44, 4.55, 0.12, 2), bodyMat);
  lowerHull.position.set(0, 0.52, 0);
  lowerHull.castShadow = true;
  lowerHull.receiveShadow = true;
  group.add(lowerHull);

  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.08, 0.42), carbonMat);
  splitter.position.set(0, 0.28, 2.24);
  group.add(splitter);

  const nose = new THREE.Mesh(createRoundedBoxGeometry(1.94, 0.28, 1.55, 0.1, 2), bodyMat);
  nose.position.set(0, 0.72, 1.38);
  nose.rotation.x = 0.12;
  nose.castShadow = true;
  group.add(nose);

  // Sleek panoramic cockpit canopy
  const cabin = new THREE.Mesh(createRoundedBoxGeometry(1.62, 0.46, 1.95, 0.18, 2), glassMat);
  cabin.position.set(0, 0.96, -0.08);
  cabin.castShadow = true;
  group.add(cabin);

  // Rear engine deck + twin intake scoops
  const engineDeck = new THREE.Mesh(createRoundedBoxGeometry(1.88, 0.24, 1.35, 0.08, 2), carbonMat);
  engineDeck.position.set(0, 0.78, -1.45);
  group.add(engineDeck);

  // Tall Carbon GT Rear Wing Spoiler
  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.07, 0.36), carbonMat);
  wingBlade.position.set(0, 1.24, -2.06);
  wingBlade.rotation.x = 0.08;
  [-0.64, 0.64].forEach((sx) => {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.22), carbonMat);
    strut.position.set(sx, 1.02, -1.98);
    group.add(strut);
  });
  group.add(wingBlade);

  // Sharp LED Headlights + Full-width Taillight Bar + Twin Exhausts
  [-0.72, 0.72].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.1), headMat);
    hl.position.set(hx, 0.56, 2.26);
    group.add(hl);

    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 10), rimMat);
    ex.rotation.x = Math.PI / 2;
    ex.position.set(hx * 0.45, 0.36, -2.3);
    group.add(ex);
  });
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.08, 0.08), tailMat);
  tailBar.position.set(0, 0.64, -2.27);
  group.add(tailBar);

  // 4 Wide Low-Profile Racing Wheels
  [
    [-1.06, 0.38, 1.44],
    [1.06, 0.38, 1.44],
    [-1.06, 0.38, -1.42],
    [1.06, 0.38, -1.42],
  ].forEach(([wx, wy, wz]) => {
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(wx, wy, wz);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.32, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.34, 10), rimMat);
    rim.rotation.z = Math.PI / 2;
    wheelGroup.add(tire, rim);
    group.add(wheelGroup);
    wheels.push(wheelGroup);
  });

  return { group, wheels };
}

export function createMotorcycleModel(
  bodyHex = 0xef4444,
  accentHex = 0xfacc15
): {
  group: THREE.Group;
  wheels: THREE.Group[];
  wheeliePivot: THREE.Group;
  exhaustFlames: THREE.Mesh[];
} {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const wheels: THREE.Group[] = [];
  const exhaustFlames: THREE.Mesh[] = [];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: bodyHex,
    roughness: 0.16,
    metalness: 0.58,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.25,
    metalness: 0.78,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.38,
    metalness: 0.72,
  });
  const engineMat = new THREE.MeshStandardMaterial({
    color: 0x27272a,
    roughness: 0.44,
    metalness: 0.82,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe4e4e7,
    roughness: 0.18,
    metalness: 0.95,
  });
  const goldForkMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.24,
    metalness: 0.9,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x09090b,
    roughness: 0.88,
    metalness: 0.08,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.76,
    metalness: 0.12,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.06,
    metalness: 0.8,
    transparent: true,
    opacity: 0.72,
  });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const dashMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  // Pivot right at rear axle (0, 0.42, -0.88) so rotating X lifts the front end seamlessly for wheelies ("grau")!
  const wheelR = 0.42;
  const rearZ = -0.88;
  const frontZ = 0.92;
  const wheeliePivot = new THREE.Group();
  wheeliePivot.position.set(0, wheelR, rearZ);
  group.add(wheeliePivot);

  const buildDetailedWheel = (tireWidth: number, isFront: boolean): THREE.Group => {
    const steerGroup = new THREE.Group();
    const spinGroup = new THREE.Group();
    steerGroup.add(spinGroup);

    // Rounded thick radial tire
    const tire = new THREE.Mesh(
      new THREE.TorusGeometry(wheelR - tireWidth * 0.42, tireWidth * 0.46, 12, 24),
      tireMat
    );
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    spinGroup.add(tire);

    // Inner tire shoulder bead for chunky silhouette
    const rimRing = new THREE.Mesh(
      new THREE.TorusGeometry(wheelR * 0.63, 0.032, 8, 20),
      accentMat
    );
    rimRing.rotation.y = Math.PI / 2;
    spinGroup.add(rimRing);

    // Hub
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, tireWidth * 0.9, 12), frameMat);
    hub.rotation.z = Math.PI / 2;
    spinGroup.add(hub);

    // 5 split-Y metallic spokes
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.25, 0.036), chromeMat);
      spoke.position.set(0, Math.cos(a) * 0.145, Math.sin(a) * 0.145);
      spoke.rotation.x = -a;
      spinGroup.add(spoke);
    }

    // Brake disc rotor(s) + gold caliper mount
    const rotorSides = isFront ? [-1, 1] : [1];
    for (const side of rotorSides) {
      const rotor = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.014, 18), chromeMat);
      rotor.rotation.z = Math.PI / 2;
      rotor.position.x = side * (tireWidth * 0.56);
      spinGroup.add(rotor);
    }
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.08), goldForkMat);
    caliper.position.set(tireWidth * 0.58, 0.08, -0.17);
    steerGroup.add(caliper);

    // Drive sprocket on rear left side
    if (!isFront) {
      const sprocket = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.02, 16), goldForkMat);
      sprocket.rotation.z = Math.PI / 2;
      sprocket.position.x = -(tireWidth * 0.62);
      spinGroup.add(sprocket);
    }

    return steerGroup;
  };

  // Front wheel placed FIRST in wheels[] so steering rotates index 0!
  const frontWheel = buildDetailedWheel(0.16, true);
  frontWheel.position.set(0, 0, frontZ - rearZ); // local z = 1.80
  wheeliePivot.add(frontWheel);
  wheels.push(frontWheel);

  const rearWheel = buildDetailedWheel(0.22, false);
  rearWheel.position.set(0, 0, 0); // sits right on wheeliePivot origin!
  wheeliePivot.add(rearWheel);
  wheels.push(rearWheel);

  // Rear swingarm arms + chain guard + monoshock coilover
  [-0.17, 0.17].forEach((sx) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.09, 0.64), frameMat);
    arm.position.set(sx, 0.08, 0.31);
    arm.rotation.x = -0.12;
    arm.castShadow = true;
    wheeliePivot.add(arm);
  });
  const chain = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.036, 0.62), goldForkMat);
  chain.position.set(-0.145, 0.11, 0.31);
  chain.rotation.x = -0.14;
  wheeliePivot.add(chain);

  const shockSpring = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.28, 10), accentMat);
  shockSpring.position.set(0, 0.26, 0.56);
  shockSpring.rotation.x = 0.45;
  wheeliePivot.add(shockSpring);

  // Sculpted inline-4 / V-twin engine block + cooling fins + radiator
  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.48), engineMat);
  engineBlock.position.set(0, 0.26, 0.96);
  engineBlock.castShadow = true;
  wheeliePivot.add(engineBlock);
  for (let i = -1; i <= 1; i++) {
    const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.4, 12), frameMat);
    cover.rotation.z = Math.PI / 2;
    cover.position.set(0, 0.21 + (i === 0 ? 0.04 : 0), 0.96 + i * 0.11);
    wheeliePivot.add(cover);
  }
  const radiator = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.26, 0.06), frameMat);
  radiator.position.set(0, 0.28, 1.32);
  radiator.rotation.x = -0.28;
  wheeliePivot.add(radiator);

  // Exposed sport trellis frame tubes
  [-0.2, 0.2].forEach((fx) => {
    const sparTop = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.72), accentMat);
    sparTop.position.set(fx, 0.52, 1.04);
    sparTop.rotation.x = -0.22;
    wheeliePivot.add(sparTop);
    const sparLow = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.048, 0.62), frameMat);
    sparLow.position.set(fx, 0.38, 0.94);
    sparLow.rotation.x = 0.28;
    wheeliePivot.add(sparLow);
    const subFrame = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.048, 0.76), accentMat);
    subFrame.position.set(fx * 0.78, 0.54, 0.38);
    subFrame.rotation.x = 0.34;
    wheeliePivot.add(subFrame);
  });

  // Sculpted Fuel Tank + glossy racing stripe + side fairings
  const tank = new THREE.Mesh(createRoundedBoxGeometry(0.42, 0.3, 0.68, 0.1, 2), bodyMat);
  tank.position.set(0, 0.68, 1.08);
  tank.rotation.x = -0.14;
  tank.castShadow = true;
  wheeliePivot.add(tank);

  const tankStripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.31, 0.64), accentMat);
  tankStripe.position.set(0, 0.69, 1.08);
  tankStripe.rotation.x = -0.14;
  wheeliePivot.add(tankStripe);

  // Side aerodynamic winglet fairings
  [-0.23, 0.23].forEach((fx) => {
    const fairing = new THREE.Mesh(createRoundedBoxGeometry(0.08, 0.44, 0.56, 0.03, 2), bodyMat);
    fairing.position.set(fx, 0.42, 1.24);
    fairing.rotation.x = -0.22;
    fairing.castShadow = true;
    wheeliePivot.add(fairing);

    const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.028, 0.18), frameMat);
    winglet.position.set(fx * 1.18, 0.56, 1.44);
    winglet.rotation.z = fx > 0 ? -0.18 : 0.18;
    wheeliePivot.add(winglet);
  });

  // Aggressive Dual USD Gold Front Forks + Steering Clamps + Front Fender
  [-0.125, 0.125].forEach((fx) => {
    const upperFork = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.03, 0.64, 10), goldForkMat);
    upperFork.position.set(fx, 0.48, 1.59);
    upperFork.rotation.x = 0.4;
    wheeliePivot.add(upperFork);

    const lowerFork = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.42, 10), chromeMat);
    lowerFork.position.set(fx, 0.18, 1.72);
    lowerFork.rotation.x = 0.4;
    wheeliePivot.add(lowerFork);
  });
  const topClamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.16), frameMat);
  topClamp.position.set(0, 0.72, 1.48);
  topClamp.rotation.x = 0.4;
  wheeliePivot.add(topClamp);

  const frontFender = new THREE.Mesh(createRoundedBoxGeometry(0.2, 0.06, 0.46, 0.03, 2), bodyMat);
  frontFender.position.set(0, 0.45, 1.76);
  frontFender.rotation.x = 0.18;
  wheeliePivot.add(frontFender);

  // Sharp Front Cowl, Dual LED Headlights, Windscreen & Digital TFT Dash
  const cowl = new THREE.Mesh(createRoundedBoxGeometry(0.34, 0.28, 0.42, 0.08, 2), bodyMat);
  cowl.position.set(0, 0.76, 1.54);
  cowl.rotation.x = 0.24;
  cowl.castShadow = true;
  wheeliePivot.add(cowl);

  [-0.095, 0.095].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.06), headMat);
    hl.position.set(hx, 0.73, 1.74);
    wheeliePivot.add(hl);
  });

  const windscreen = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.03), glassMat);
  windscreen.position.set(0, 0.94, 1.49);
  windscreen.rotation.x = -0.68;
  wheeliePivot.add(windscreen);

  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.03), dashMat);
  dash.position.set(0, 0.82, 1.42);
  dash.rotation.x = -0.6;
  wheeliePivot.add(dash);

  // Clip-on Handlebars, Grips, Brake/Clutch Levers & Mirrors
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.76, 8), chromeMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 0.79, 1.38);
  wheeliePivot.add(bar);
  [-0.32, 0.32].forEach((gx) => {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.16, 8), seatMat);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(gx, 0.79, 1.37);
    wheeliePivot.add(grip);

    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.014, 0.02), chromeMat);
    lever.position.set(gx * 0.88, 0.79, 1.42);
    wheeliePivot.add(lever);

    const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.02), frameMat);
    mirrorStem.position.set(gx * 0.72, 0.92, 1.49);
    mirrorStem.rotation.z = gx > 0 ? -0.45 : 0.45;
    wheeliePivot.add(mirrorStem);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.026), frameMat);
    mirror.position.set(gx * 0.92, 0.99, 1.49);
    wheeliePivot.add(mirror);
  });

  // Stepped Rider & Pillion Seat + Sport Tail Cowl + LED Taillight + Rear Mudguard
  const riderSeat = new THREE.Mesh(createRoundedBoxGeometry(0.28, 0.09, 0.48, 0.04, 2), seatMat);
  riderSeat.position.set(0, 0.56, 0.58);
  riderSeat.castShadow = true;
  wheeliePivot.add(riderSeat);

  const pillionSeat = new THREE.Mesh(createRoundedBoxGeometry(0.24, 0.08, 0.36, 0.03, 2), seatMat);
  pillionSeat.position.set(0, 0.72, 0.16);
  pillionSeat.rotation.x = 0.22;
  wheeliePivot.add(pillionSeat);

  const tailCowl = new THREE.Mesh(createRoundedBoxGeometry(0.26, 0.14, 0.52, 0.05, 2), bodyMat);
  tailCowl.position.set(0, 0.68, 0.04);
  tailCowl.rotation.x = 0.26;
  tailCowl.castShadow = true;
  wheeliePivot.add(tailCowl);

  const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.04), tailMat);
  tailLight.position.set(0, 0.74, -0.22);
  wheeliePivot.add(tailLight);

  const plateBracket = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.04), frameMat);
  plateBracket.position.set(0, 0.61, -0.28);
  plateBracket.rotation.x = -0.52;
  wheeliePivot.add(plateBracket);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.1, 0.02), chromeMat);
  plate.position.set(0, 0.54, -0.35);
  plate.rotation.x = -0.52;
  wheeliePivot.add(plate);

  // Rider Footpegs & Passenger Pegs
  [-0.26, 0.26].forEach((px) => {
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 6), chromeMat);
    peg.rotation.z = Math.PI / 2;
    peg.position.set(px, 0.18, 0.72);
    wheeliePivot.add(peg);
    const pPeg = peg.clone();
    pPeg.position.set(px * 0.9, 0.34, 0.26);
    wheeliePivot.add(pPeg);
  });

  // Twin Swept-Up Titanium Exhaust Pipes + Wheelie Exhaust Flames!
  [-0.22, 0.22].forEach((ex) => {
    const header = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.62, 8), chromeMat);
    header.rotation.x = Math.PI / 2;
    header.position.set(ex * 0.85, 0.09, 0.68);
    wheeliePivot.add(header);

    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.045, 0.54, 10), frameMat);
    can.rotation.x = Math.PI / 2 - 0.36;
    can.position.set(ex, 0.24, 0.12);
    can.castShadow = true;
    wheeliePivot.add(can);

    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.05, 10), accentMat);
    tip.rotation.x = Math.PI / 2 - 0.36;
    tip.position.set(ex, 0.33, -0.12);
    wheeliePivot.add(tip);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.068, 0.48, 8),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    flame.rotation.x = -Math.PI / 2 - 0.36;
    flame.position.set(ex, 0.42, -0.34);
    flame.visible = false;
    wheeliePivot.add(flame);
    exhaustFlames.push(flame);
  });

  return { group, wheels, wheeliePivot, exhaustFlames };
}

export function createSurfboardModel(boardHex = 0x06b6d4): { group: THREE.Group; wheels: THREE.Group[] } {
  const group = new THREE.Group();

  const deckMat = new THREE.MeshPhysicalMaterial({
    color: boardHex,
    roughness: 0.16,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });

  // Sculpted surfboard body
  const body = new THREE.Mesh(createRoundedBoxGeometry(0.84, 0.11, 2.95, 0.05, 3), deckMat);
  body.position.set(0, 0.1, 0);
  body.castShadow = true;
  group.add(body);

  // Pointed nose tip
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.65, 8), deckMat);
  nose.rotation.x = Math.PI / 2;
  nose.scale.set(1, 1, 0.15);
  nose.position.set(0, 0.12, 1.68);
  group.add(nose);

  // Racing center stripe & traction grip pad
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.115, 2.75), stripeMat);
  stripe.position.set(0, 0.105, 0.02);
  group.add(stripe);

  const gripPad = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.03, 0.86), padMat);
  gripPad.position.set(0, 0.165, -0.58);
  group.add(gripPad);

  // Bottom skeg fin
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.26, 0.34), padMat);
  fin.position.set(0, -0.06, -1.08);
  fin.rotation.x = -0.25;
  group.add(fin);

  return { group, wheels: [] };
}

export function createRampModel(width = 7.5, length = 14, height = 4.2): THREE.Group {
  const group = new THREE.Group();

  const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.45 });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.4,
    roughness: 0.35,
  });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4, metalness: 0.5 });

  const slopeLen = Math.hypot(length, height);
  const pitch = Math.atan2(height, length);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.36, slopeLen), deckMat);
  deck.position.set(0, height * 0.5, 0);
  deck.rotation.x = -pitch;
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  // Support pillars at high end
  [-width * 0.42, width * 0.42].forEach((px) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, height, 0.65), railMat);
    col.position.set(px, height * 0.5, length * 0.44);
    col.castShadow = true;
    group.add(col);
  });

  // Glowing yellow chevron speed strips up the ramp
  for (let i = 0; i < 4; i++) {
    const frac = -0.32 + i * 0.22;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(width * 0.55, 0.06, 0.65), stripeMat);
    strip.position.set(0, height * (0.5 + frac) + 0.19, frac * length);
    strip.rotation.x = -pitch;
    group.add(strip);
  }

  return group;
}

export function createTempleModel(theme: 'ancient' | 'oriental' = 'ancient'): THREE.Group {
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: theme === 'oriental' ? 0xd6d3d1 : 0xa8a29e,
    roughness: 0.85,
    metalness: 0.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: theme === 'oriental' ? 0xb91c1c : 0xd97706,
    roughness: 0.45,
    metalness: 0.35,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: theme === 'oriental' ? 0x991b1b : 0x78716c,
    roughness: 0.6,
    metalness: 0.2,
  });
  const fireMat = new THREE.MeshBasicMaterial({ color: 0xfb923c });

  // Two-tier wide stepped stone base (18x18 -> 14x14)
  const tier1 = new THREE.Mesh(new THREE.BoxGeometry(18, 1.2, 18), stoneMat);
  tier1.position.y = 0.6;
  tier1.receiveShadow = true;
  tier1.castShadow = true;
  group.add(tier1);

  const tier2 = new THREE.Mesh(new THREE.BoxGeometry(14.5, 1.1, 14.5), stoneMat);
  tier2.position.y = 1.75;
  tier2.receiveShadow = true;
  tier2.castShadow = true;
  group.add(tier2);

  // Front grand stairs (+Z side)
  for (let s = 0; s < 5; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.45, 1.1), stoneMat);
    step.position.set(0, 0.22 + s * 0.44, 9.6 - s * 0.72);
    step.receiveShadow = true;
    group.add(step);
  }

  // 8 Tall Temple Pillars around perimeter
  const pCoords: Array<[number, number]> = [
    [-5.6, 5.6],
    [0, 5.6],
    [5.6, 5.6],
    [-5.6, 0],
    [5.6, 0],
    [-5.6, -5.6],
    [0, -5.6],
    [5.6, -5.6],
  ];
  pCoords.forEach(([px, pz], idx) => {
    if (idx === 1) return; // Leave front doorway open
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 5.8, 10), stoneMat);
    pillar.position.set(px, 5.2, pz);
    pillar.castShadow = true;
    group.add(pillar);
  });

  // Ornate Sacred Roof + Golden Crown
  const roofLower = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.75, 15.6), roofMat);
  roofLower.position.y = 8.4;
  roofLower.castShadow = true;
  const roofUpper = new THREE.Mesh(new THREE.ConeGeometry(9.6, 3.6, 4), trimMat);
  roofUpper.rotation.y = Math.PI / 4;
  roofUpper.position.y = 10.55;
  roofUpper.castShadow = true;
  group.add(roofLower, roofUpper);

  // Central Golden Sacred Altar inside temple
  const altar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 0.9, 8), trimMat);
  altar.position.set(0, 2.75, 0);
  const orb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.55, 0),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.9 })
  );
  orb.position.set(0, 3.75, 0);
  group.add(altar, orb);

  // 4 Flaming Entrance Braziers
  [
    [-3.6, 9.8],
    [3.6, 9.8],
    [-5.6, 5.6],
    [5.6, 5.6],
  ].forEach(([bx, bz], i) => {
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.95, 8), stoneMat);
    stand.position.set(bx, i < 2 ? 0.48 : 2.7, bz);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.75, 7), fireMat);
    flame.position.set(bx, i < 2 ? 1.25 : 3.45, bz);
    group.add(stand, flame);
  });

  return group;
}

export interface NineTailsRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  tails: THREE.Group[];
  chakraAura: THREE.Mesh;
}

export function createNineTailsModel(): NineTailsRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const furMat = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    emissive: 0x9a3412,
    emissiveIntensity: 0.35,
    roughness: 0.7,
    metalness: 0.1,
  });
  const darkFurMat = new THREE.MeshStandardMaterial({
    color: 0x7c2d12,
    roughness: 0.75,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const fangMat = new THREE.MeshBasicMaterial({ color: 0xfef2f2 });
  const auraMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.24,
    wireframe: true,
  });

  // Muscular Fox Torso
  const torso = new THREE.Mesh(createRoundedBoxGeometry(1.75, 2.2, 2.5, 0.35, 3), furMat);
  torso.position.set(0, 2.35, 0);
  torso.rotation.x = -0.35;
  body.add(torso);

  const chestMane = new THREE.Mesh(new THREE.ConeGeometry(1.25, 1.85, 8), darkFurMat);
  chestMane.position.set(0, 2.75, 0.95);
  chestMane.rotation.x = Math.PI * 0.65;
  body.add(chestMane);

  // Snarling Fox Head + Hinged Jaw + Ears + Glowing Red Slit Eyes
  const head = new THREE.Group();
  head.position.set(0, 3.55, 1.25);
  body.add(head);

  const skull = new THREE.Mesh(createRoundedBoxGeometry(1.32, 1.15, 1.35, 0.22, 3), furMat);
  head.add(skull);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.95), furMat);
  snout.position.set(0, 0.02, 0.88);
  head.add(snout);

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.22, 0.45);
  const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.22, 0.88), darkFurMat);
  lowerJaw.position.set(0, -0.05, 0.42);
  jaw.add(lowerJaw);
  [-0.22, 0.22].forEach((fx) => {
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 5), fangMat);
    fang.position.set(fx, 0.1, 0.72);
    jaw.add(fang);
  });
  head.add(jaw);

  // Pointed Long Fox Ears + Crimson Slit Eyes
  [-0.48, 0.48].forEach((ex) => {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.26, 1.45, 5), furMat);
    ear.position.set(ex, 0.88, -0.25);
    ear.rotation.set(-0.45, 0, ex < 0 ? 0.36 : -0.36);
    head.add(ear);

    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.12), eyeMat);
    eye.position.set(ex * 0.72, 0.24, 0.65);
    eye.rotation.z = ex < 0 ? -0.25 : 0.25;
    head.add(eye);
  });

  // Clawed Arms & Legs
  [-1.12, 1.12].forEach((sx) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.85, 0.6), furMat);
    arm.position.set(sx, 1.55, 0.92);
    arm.rotation.x = -0.35;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.45, 0.75), darkFurMat);
    leg.position.set(sx * 0.85, 0.72, -0.75);
    body.add(arm, leg);
  });

  // 9 Articulated Massive Fanning Fox Tails
  const tails: THREE.Group[] = [];
  for (let i = 0; i < 9; i++) {
    const tGroup = new THREE.Group();
    const fanAngle = -1.28 + (i / 8) * 2.56;
    tGroup.position.set(0, 1.55, -1.05);
    tGroup.rotation.set(0.45 + Math.abs(fanAngle) * 0.2, fanAngle * 0.78, fanAngle * 0.42);

    const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.18, 2.2, 8), furMat);
    seg1.rotation.x = -Math.PI / 2;
    seg1.position.z = -1.1;

    const seg2 = new THREE.Mesh(new THREE.ConeGeometry(0.38, 2.4, 8), furMat);
    seg2.rotation.x = -Math.PI / 2;
    seg2.position.set(0, 0.35, -3.1);

    tGroup.add(seg1, seg2);
    body.add(tGroup);
    tails.push(tGroup);
  }

  const chakraAura = new THREE.Mesh(new THREE.IcosahedronGeometry(3.6, 1), auraMat);
  chakraAura.position.y = 2.4;
  root.add(chakraAura);

  return { root, body, head, jaw, tails, chakraAura };
}

export function animateNineTails(
  rig: NineTailsRig,
  time: number,
  mode: 'roar' | 'lunge' | 'idle' = 'roar',
  progress = 0
) {
  rig.chakraAura.rotation.y = time * 1.4;
  rig.chakraAura.scale.setScalar(1 + Math.sin(time * 9) * 0.08);

  if (mode === 'roar') {
    const roarOpen = Math.sin(Math.min(1, progress) * Math.PI);
    rig.body.rotation.x = -0.18 * roarOpen;
    rig.head.rotation.x = -0.42 * roarOpen + Math.sin(time * 24) * 0.05;
    rig.jaw.rotation.x = 0.65 * roarOpen;
  } else if (mode === 'lunge') {
    rig.body.rotation.x = 0.32;
    rig.head.rotation.x = -0.15;
    rig.jaw.rotation.x = 0.52;
  } else {
    rig.body.rotation.x = Math.sin(time * 2.2) * 0.04;
    rig.head.rotation.x = Math.sin(time * 1.7) * 0.06;
    rig.jaw.rotation.x = 0.14 + Math.sin(time * 4) * 0.06;
  }

  rig.tails.forEach((tail, idx) => {
    const fanAngle = -1.28 + (idx / 8) * 2.56;
    tail.rotation.y = fanAngle * 0.78 + Math.sin(time * 3.6 + idx * 0.7) * 0.22;
    tail.rotation.x = 0.45 + Math.abs(fanAngle) * 0.2 + Math.cos(time * 4.2 + idx * 0.5) * 0.18;
  });
}


export function createCharacterModel(
  characterId: CharacterId,
  options?: { overrideColors?: { primary: number; accent: number }; elGatoOutfit?: ElGatoOutfitId }
): CharacterRig {
  if (characterId === 'boli') {
    return createBoliToonRig({ overrideColors: options?.overrideColors });
  }
  if (characterId === 'hana') {
    return createHanaAnimeRig({ overrideColors: options?.overrideColors });
  }
  const cfg = CHARACTERS[characterId] || CHARACTERS.kael;
  const elGatoSpec =
    characterId === 'elgato'
      ? ELGATO_OUTFITS.find((o) => o.id === (options?.elGatoOutfit ?? loadElGatoOutfit())) || ELGATO_OUTFITS[0]
      : null;
  const primaryCol = options?.overrideColors?.primary ?? elGatoSpec?.primaryColor ?? cfg.primaryColor;
  const accentCol = options?.overrideColors?.accent ?? elGatoSpec?.accentColor ?? cfg.accentColor;

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: primaryCol,
    roughness: elGatoSpec?.id === 'empresario' || elGatoSpec?.id === 'gala' ? 0.36 : 0.62,
    metalness: elGatoSpec?.id === 'furia_claude' ? 0.28 : 0.14,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentCol,
    roughness: elGatoSpec?.id === 'empresario' || elGatoSpec?.id === 'gala' ? 0.24 : 0.4,
    metalness: elGatoSpec?.id === 'empresario' || elGatoSpec?.id === 'gala' ? 0.72 : 0.35,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: elGatoSpec?.pantsColor ?? 0x1e293b,
    roughness: 0.76,
    metalness: 0.06,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: elGatoSpec?.bootColor ?? 0x09090b,
    roughness: 0.44,
    metalness: elGatoSpec?.id === 'gala' ? 0.65 : 0.2,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: cfg.skinTone, roughness: 0.72, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: cfg.hairColor, roughness: 0.8, metalness: 0.05 });
  const hairMaterials: Array<{
    mat: THREE.MeshStandardMaterial;
    baseColor: number;
    baseEmissive: number;
    baseEmissiveIntensity: number;
  }> = [
    {
      mat: hairMat,
      baseColor: hairMat.color.getHex(),
      baseEmissive: hairMat.emissive.getHex(),
      baseEmissiveIntensity: hairMat.emissiveIntensity,
    },
  ];

  // Torso
  const torso = new THREE.Group();
  torso.position.set(0, 0.92, 0);
  bodyPivot.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.26), jacketMat);
  chest.position.y = 0.28;
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);

  const isElGato = characterId === 'elgato' && Boolean(elGatoSpec);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.28), bootMat);
  belt.position.y = 0.03;
  belt.visible = !isElGato;
  torso.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.295), accentMat);
  buckle.position.y = 0.03;
  buckle.visible = !isElGato;
  torso.add(buckle);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.09, 10), accentMat);
  collar.position.y = 0.58;
  collar.visible = !isElGato;
  torso.add(collar);

  // Character-specific 3D torso accessories
  if (characterId === 'alok') {
    const eqBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.14, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 })
    );
    eqBar.position.set(0, 0.34, 0.135);
    torso.add(eqBar);
  } else if (characterId === 'hayato') {
    const scabbard = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.75, 0.05), accentMat);
    scabbard.position.set(0.04, 0.36, -0.16);
    scabbard.rotation.z = -0.58;
    torso.add(scabbard);
  } else if (characterId === 'valk') {
    [-0.14, 0.14].forEach((bx) => {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.14), accentMat);
      fin.position.set(bx, 0.36, -0.16);
      fin.rotation.x = -0.2;
      torso.add(fin);
    });
  } else if (characterId === 'krono') {
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.09, 0),
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 0.9 })
    );
    core.position.set(0, 0.35, 0.14);
    torso.add(core);
  } else if (characterId === 'elgato' && elGatoSpec) {
    // Exact clean El Gato meme torso (zero overlap with generic collar/belt!)
    const whiteCloth = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.58 });
    const goldMetal = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.88, roughness: 0.18 });
    const darkLapelMat = new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.34, metalness: 0.22 });
    const cyanGlowMat = new THREE.MeshStandardMaterial({
      color: 0xa5f3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.7,
      roughness: 0.16,
    });

    // Short natural sculpted neck matching El Gato proportions
    const egNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.075, 12), skinMat);
    egNeck.position.set(0, 0.58, 0);
    torso.add(egNeck);

    if (elGatoSpec.id === 'empresario') {
      // Meme El Empresário: tailored black suit blazer, crisp white dress shirt V-front, notched lapels, golden tie & pocket square
      const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.018), whiteCloth);
      shirt.position.set(0, 0.34, 0.132);
      const lapelL = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.36, 0.022), darkLapelMat);
      lapelL.position.set(-0.088, 0.38, 0.136);
      lapelL.rotation.z = -0.18;
      const lapelR = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.36, 0.022), darkLapelMat);
      lapelR.position.set(0.088, 0.38, 0.136);
      lapelR.rotation.z = 0.18;
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.33, 0.024), goldMetal);
      tie.position.set(0, 0.31, 0.145);
      const knot = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.058, 0.028), goldMetal);
      knot.position.set(0, 0.505, 0.147);
      const btn1 = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.014, 10), goldMetal);
      btn1.rotation.x = Math.PI / 2;
      btn1.position.set(0, 0.16, 0.138);
      const btn2 = btn1.clone();
      btn2.position.set(0, 0.09, 0.138);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.026, 0.018), goldMetal);
      pocket.position.set(0.135, 0.43, 0.139);
      const hem = new THREE.Mesh(new THREE.BoxGeometry(0.468, 0.022, 0.268), goldMetal);
      hem.position.set(0, 0.018, 0);
      torso.add(shirt, lapelL, lapelR, tie, knot, btn1, btn2, pocket, hem);
    } else if (elGatoSpec.id === 'gala') {
      // Luxury white VIP tuxedo blazer with golden lapels, dark inner shirt & bow tie
      const shirtG = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.43, 0.018), whiteCloth);
      shirtG.position.set(0, 0.34, 0.132);
      const lapelL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.022), goldMetal);
      lapelL.position.set(-0.085, 0.38, 0.137);
      lapelL.rotation.z = -0.18;
      const lapelR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.022), goldMetal);
      lapelR.position.set(0.085, 0.38, 0.137);
      lapelR.rotation.z = 0.18;
      const bow = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.048, 0.026), goldMetal);
      bow.position.set(0, 0.515, 0.147);
      const pocketG = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.024, 0.016), goldMetal);
      pocketG.position.set(0.13, 0.43, 0.139);
      torso.add(shirtG, lapelL, lapelR, bow, pocketG);
    } else if (elGatoSpec.id === 'furia_claude') {
      // Blazing armor shoulder trims + glowing Claude energy core emblem
      [-0.24, 0.24].forEach((sx) => {
        const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.065, 0.27), goldMetal);
        pauldron.position.set(sx, 0.555, 0);
        pauldron.rotation.z = sx < 0 ? 0.22 : -0.22;
        torso.add(pauldron);
      });
      const emblem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.082, 0),
        new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.25 })
      );
      emblem.position.set(0, 0.37, 0.146);
      const trimF = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.032, 0.27), goldMetal);
      trimF.position.set(0, 0.06, 0);
      torso.add(emblem, trimF);
    } else if (elGatoSpec.id === 'cyber') {
      // Futuristic neon glowing jacket stripes
      const stripeMat = new THREE.MeshStandardMaterial({
        color: 0xe879f9,
        emissive: 0xd946ef,
        emissiveIntensity: 1.15,
      });
      [-0.14, 0.14].forEach((sx) => {
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.46, 0.02), stripeMat);
        st.position.set(sx, 0.31, 0.134);
        torso.add(st);
      });
      const coreC = new THREE.Mesh(
        new THREE.BoxGeometry(0.15, 0.042, 0.022),
        cyanGlowMat
      );
      coreC.position.set(0, 0.42, 0.136);
      torso.add(coreC);
    } else {
      // Exact Default El Gato dark charcoal V-neck shirt from screenshot (no cyan trim!)
      const vNeck = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 3), skinMat);
      vNeck.rotation.z = Math.PI;
      vNeck.scale.set(1.0, 1.0, 0.25);
      vNeck.position.set(0, 0.45, 0.125);
      torso.add(vNeck);
    }
  } else if (characterId === 'kael') {
    const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.04), accentMat);
    scarfTail.position.set(-0.1, 0.4, -0.15);
    scarfTail.rotation.set(0.2, 0, 0.16);
    torso.add(scarfTail);
  }

  // Vest (Lv 1/2/3 visuals)
  const vestMeshes: THREE.Object3D[] = [];
  const vestPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.49, 0.38, 0.31),
    new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.45, metalness: 0.55 })
  );
  vestPlate.position.set(0, 0.3, 0);
  vestPlate.visible = false;
  torso.add(vestPlate);
  vestMeshes.push(vestPlate);

  // Backpack (Lv 1/2/3 visuals)
  const backpackMeshes: THREE.Object3D[] = [];
  const pack = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.42, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.6, metalness: 0.25 })
  );
  pack.position.set(0, 0.32, -0.2);
  pack.visible = false;
  torso.add(pack);
  backpackMeshes.push(pack);

  // Head
  const head = new THREE.Group();
  head.position.set(0, isElGato ? 0.61 : 0.62, 0);
  if (characterId === 'kael') {
    head.scale.setScalar(1.12);
  }
  torso.add(head);
  const openEyes: THREE.Object3D[] = [];

  const cranium = new THREE.Mesh(
    isElGato ? new THREE.BoxGeometry(0.25, 0.29, 0.26) : new THREE.BoxGeometry(0.27, 0.29, 0.27),
    skinMat
  );
  cranium.position.y = isElGato ? 0.145 : 0.16;
  cranium.castShadow = true;
  head.add(cranium);

  const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.11, 0.29), hairMat);
  hairTop.position.set(0, 0.29, -0.01);
  hairTop.visible = !isElGato;
  head.add(hairTop);

  // Character signature headgear / visor
  const headband = new THREE.Mesh(new THREE.BoxGeometry(0.295, 0.07, 0.295), accentMat);
  headband.position.set(0, 0.23, 0.005);
  headband.visible = !isElGato;
  head.add(headband);

  if (characterId === 'alok') {
    [-0.16, 0.16].forEach((ex) => {
      const earCup = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 12), accentMat);
      earCup.rotation.z = Math.PI / 2;
      earCup.position.set(ex, 0.17, 0);
      head.add(earCup);
    });
    const bandArc = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.018, 6, 16, Math.PI), accentMat);
    bandArc.position.set(0, 0.18, 0);
    head.add(bandArc);
  } else if (characterId === 'elgato' && elGatoSpec) {
    // EXACT elgatoScene.ts hair, sideburns, nose & G733 white headset from screenshot!
    const egHairMat = new THREE.MeshStandardMaterial({ color: 0x1b1817, roughness: 0.9, metalness: 0.02 });
    hairMaterials.push({
      mat: egHairMat,
      baseColor: egHairMat.color.getHex(),
      baseEmissive: egHairMat.emissive.getHex(),
      baseEmissiveIntensity: egHairMat.emissiveIntensity,
    });

    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.065, 0.045), skinMat);
    nose.position.set(0, 0.135, 0.14);
    head.add(nose);

    const hairCrown = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.095, 0.27), egHairMat);
    hairCrown.position.set(0, 0.305, -0.01);
    head.add(hairCrown);
    [
      [-0.08, 0.355, 0.04, 0.11, 0.07],
      [0.0, 0.365, 0.06, 0.13, 0.08],
      [0.08, 0.35, 0.03, 0.1, 0.06],
      [-0.04, 0.34, -0.06, 0.14, 0.07],
    ].forEach(([hx, hy, hz, hw, hh]) => {
      const tuft = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, 0.11), egHairMat);
      tuft.position.set(hx, hy, hz);
      tuft.rotation.z = (hx - 0.01) * 1.1;
      head.add(tuft);
    });

    // Sideburns matching screenshot
    [-0.125, 0.125].forEach((sx) => {
      const sb = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.12, 0.08), egHairMat);
      sb.position.set(sx, 0.21, 0.02);
      head.add(sb);
    });

    // Exact Logitech G733-style white headset with dark foam band & soft ice-blue glowing side bar
    const hsMat = new THREE.MeshStandardMaterial({
      color: elGatoSpec.headsetColor,
      roughness: 0.28,
      metalness: 0.18,
    });
    const hsGlowMat = new THREE.MeshStandardMaterial({
      color: 0xa5f3fc,
      emissive: elGatoSpec.headsetGlow,
      emissiveIntensity: 2.0,
      roughness: 0.15,
    });
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.019, 10, 24, Math.PI), hsMat);
    band.position.set(0, 0.195, -0.01);
    head.add(band);

    const foamBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.145, 0.012, 8, 20, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })
    );
    foamBand.position.set(0, 0.195, -0.01);
    head.add(foamBand);

    [-0.155, 0.155].forEach((cx) => {
      const cup = new THREE.Group();
      cup.position.set(cx, 0.155, -0.01);
      const shell = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.16, 0.13), hsMat);
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(0.028, 0.14, 0.11),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 })
      );
      pad.position.x = cx > 0 ? -0.036 : 0.036;
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.13, 0.022), hsGlowMat);
      glow.position.set(cx > 0 ? 0.018 : -0.018, 0, 0.068);
      cup.add(shell, pad, glow);
      head.add(cup);
    });
  } else if (characterId === 'kelly') {
    const ponytail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.24, 0.09), hairMat);
    ponytail.position.set(0, 0.18, -0.18);
    ponytail.rotation.x = 0.38;
    head.add(ponytail);
  } else if (characterId === 'wukong') {
    const crown = new THREE.Mesh(
      new THREE.TorusGeometry(0.155, 0.022, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.4, metalness: 0.9, roughness: 0.2 })
    );
    crown.rotation.x = Math.PI / 2;
    crown.position.set(0, 0.27, 0);
    head.add(crown);
  } else if (characterId === 'hayato') {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.11, 4), accentMat);
    horn.position.set(0, 0.29, 0.15);
    horn.rotation.x = 0.4;
    head.add(horn);
  } else if (characterId === 'goku') {
    // Goku: Black spiky Saiyan hair crown + Turtle kanji chest badge + blue waist sash
    headband.visible = false;
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.65 });
    hairMaterials.push({
      mat: spikeMat,
      baseColor: spikeMat.color.getHex(),
      baseEmissive: spikeMat.emissive.getHex(),
      baseEmissiveIntensity: spikeMat.emissiveIntensity,
    });
    const spikes: Array<[number, number, number, number, number, number]> = [
      [0, 0.38, -0.02, -0.1, 0, 0],
      [-0.14, 0.35, -0.01, -0.05, 0, 0.55],
      [0.14, 0.35, -0.01, -0.05, 0, -0.55],
      [-0.11, 0.29, -0.12, -0.65, 0, 0.42],
      [0.11, 0.29, -0.12, -0.65, 0, -0.42],
      [0.06, 0.33, 0.08, 0.45, 0, -0.25],
      [-0.08, 0.31, 0.09, 0.52, 0, 0.32],
    ];
    spikes.forEach(([sx, sy, sz, rx, ry, rz]) => {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 5), spikeMat);
      sp.position.set(sx, sy, sz);
      sp.rotation.set(rx, ry, rz);
      head.add(sp);
    });
    const kanjiBadge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 0.02, 12),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
    );
    kanjiBadge.rotation.x = Math.PI / 2;
    kanjiBadge.position.set(0.09, 0.41, 0.138);
    torso.add(kanjiBadge);
  } else if (characterId === 'naruto') {
    // Naruto: Spiky yellow hair + Konoha steel headband + cheek whiskers
    headband.material = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 });
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.058, 0.02),
      new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.9, roughness: 0.2 })
    );
    plate.position.set(0, 0.23, 0.155);
    head.add(plate);
    const whiskerMat = new THREE.MeshBasicMaterial({ color: 0x18181b });
    [-1, 1].forEach((side) => {
      [-0.015, 0, 0.015].forEach((wy) => {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.008, 0.01), whiskerMat);
        w.position.set(side * 0.085, 0.12 + wy, 0.138);
        head.add(w);
      });
    });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.17, 5), hairMat);
      sp.position.set(Math.cos(a) * 0.1, 0.34, Math.sin(a) * 0.09 - 0.02);
      sp.rotation.set(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45);
      head.add(sp);
    }
  } else if (characterId === 'sasuke') {
    // Sasuke: Duckbutt raven spikes + crimson Sharingan eyes + purple rope belt
    headband.visible = false;
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.55 });
    hairMaterials.push({
      mat: spikeMat,
      baseColor: spikeMat.color.getHex(),
      baseEmissive: spikeMat.emissive.getHex(),
      baseEmissiveIntensity: spikeMat.emissiveIntensity,
    });
    for (let i = 0; i < 6; i++) {
      const a = -0.7 + (i / 5) * 1.4;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.23, 5), spikeMat);
      sp.position.set(Math.sin(a) * 0.11, 0.31, -0.11 - Math.cos(a) * 0.04);
      sp.rotation.set(-0.92, 0, -Math.sin(a) * 0.4);
      head.add(sp);
    }
    const sharMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    [-0.056, 0.056].forEach((ex) => {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.02, 0.015), sharMat);
      eye.position.set(ex, 0.165, 0.138);
      head.add(eye);
      openEyes.push(eye);
    });
    const rope = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.045, 8, 18),
      new THREE.MeshStandardMaterial({ color: 0x7e22ce, roughness: 0.55 })
    );
    rope.rotation.x = Math.PI / 2;
    rope.position.y = 0.04;
    torso.add(rope);
  } else if (characterId === 'kakashi') {
    // Kakashi: Gravity-defying silver spikes + lower face mask + tilted headband
    headband.rotation.z = -0.14;
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.055, 0.02),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.2 })
    );
    plate.position.set(-0.02, 0.225, 0.154);
    plate.rotation.z = -0.14;
    head.add(plate);
    const mask = new THREE.Mesh(
      new THREE.BoxGeometry(0.282, 0.14, 0.282),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 })
    );
    mask.position.set(0, 0.075, 0.006);
    head.add(mask);
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.22, 5), hairMat);
      sp.position.set(-0.06 + i * 0.026, 0.36, -0.02);
      sp.rotation.set(-0.25, 0, 0.42 - i * 0.08);
      head.add(sp);
    }
  }

  let bandanaTails: [THREE.Group, THREE.Group] | undefined;

  if (characterId === 'kael') {
    // Expressive eyes + confident mini smile + flowing red bandana tails
    const scleraMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const browMat = new THREE.MeshStandardMaterial({ color: cfg.hairColor, roughness: 0.7 });
    hairMaterials.push({
      mat: browMat,
      baseColor: browMat.color.getHex(),
      baseEmissive: browMat.emissive.getHex(),
      baseEmissiveIntensity: browMat.emissiveIntensity,
    });

    [-0.058, 0.058].forEach((ex) => {
      const sclera = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.026, 0.012), scleraMat);
      sclera.position.set(ex, 0.165, 0.136);
      const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.015), pupilMat);
      pupil.position.set(ex * 0.96, 0.165, 0.138);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.012, 0.016), browMat);
      brow.position.set(ex, 0.19, 0.138);
      brow.rotation.z = ex < 0 ? -0.1 : 0.1;
      head.add(sclera, pupil, brow);
      openEyes.push(sclera, pupil);
    });

    // Subtle mini smile
    const smileMat = new THREE.MeshStandardMaterial({
      color: 0x5c2b21,
      roughness: 0.65,
      metalness: 0.05,
    });
    const miniSmile = new THREE.Mesh(
      new THREE.TorusGeometry(0.032, 0.0065, 6, 14, Math.PI * 0.72),
      smileMat
    );
    miniSmile.position.set(0.006, 0.098, 0.135);
    miniSmile.rotation.z = Math.PI + Math.PI * 0.14;
    head.add(miniSmile);

    // Bandana back knot + dual articulated cloth tails that whip in the wind
    const knot = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.06, 0.06), accentMat);
    knot.position.set(0, 0.225, -0.155);
    head.add(knot);

    const buildTail = (offsetX: number, rotZ: number) => {
      const rootTail = new THREE.Group();
      rootTail.position.set(offsetX, 0.22, -0.17);
      rootTail.rotation.z = rotZ;

      const seg1 = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.014, 0.19), accentMat);
      seg1.position.set(0, 0, -0.095);
      rootTail.add(seg1);

      const seg2Group = new THREE.Group();
      seg2Group.position.set(0, 0, -0.185);
      const seg2 = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.012, 0.19), accentMat);
      seg2.position.set(0, 0, -0.09);
      seg2Group.add(seg2);
      rootTail.add(seg2Group);

      head.add(rootTail);
      return rootTail;
    };

    const tailL = buildTail(-0.025, 0.16);
    const tailR = buildTail(0.025, -0.16);
    bandanaTails = [tailL, tailR];
  } else if (characterId === 'elgato' && elGatoSpec) {
    // EXACT elgatoScene.ts deadpan eyes + thick slanted eyebrows + Kael's iconic default mini smile!
    const egBrowMat = new THREE.MeshStandardMaterial({ color: 0x1b1817, roughness: 0.9 });
    hairMaterials.push({
      mat: egBrowMat,
      baseColor: egBrowMat.color.getHex(),
      baseEmissive: egBrowMat.emissive.getHex(),
      baseEmissiveIntensity: egBrowMat.emissiveIntensity,
    });
    [-0.054, 0.054].forEach((ex) => {
      const sclera = new THREE.Mesh(
        new THREE.BoxGeometry(0.048, 0.032, 0.012),
        new THREE.MeshBasicMaterial({ color: 0xf8fafc })
      );
      sclera.position.set(ex, 0.185, 0.131);
      const pupil = new THREE.Mesh(
        new THREE.BoxGeometry(0.024, 0.024, 0.015),
        new THREE.MeshBasicMaterial({ color: 0x18100c })
      );
      pupil.position.set(ex, 0.185, 0.133);
      // Slight upper eyelid matching screenshot's iconic deadpan expression
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.014, 0.018), skinMat);
      lid.position.set(ex, 0.197, 0.134);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.015, 0.02), egBrowMat);
      brow.position.set(ex, 0.222, 0.134);
      brow.rotation.z = ex < 0 ? 0.12 : -0.12;
      head.add(sclera, pupil, lid, brow);
      openEyes.push(sclera, pupil, lid);
    });

    // Optional stylish shades/visor on El Empresário & Neon Cyber outfits (keeps smile visible!)
    if (elGatoSpec.id === 'empresario') {
      const shadeMat = new THREE.MeshStandardMaterial({ color: 0x09090b, metalness: 0.92, roughness: 0.1 });
      const goldTrim = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.9, roughness: 0.18 });
      const glasses = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.016), shadeMat);
      glasses.position.set(0, 0.185, 0.14);
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.011, 0.02), goldTrim);
      rim.position.set(0, 0.21, 0.141);
      head.add(glasses, rim);
    } else if (elGatoSpec.id === 'cyber') {
      const visorCyber = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.048, 0.02),
        new THREE.MeshStandardMaterial({
          color: 0x22d3ee,
          emissive: 0x06b6d4,
          emissiveIntensity: 0.9,
          transparent: true,
          opacity: 0.72,
        })
      );
      visorCyber.position.set(0, 0.185, 0.139);
      head.add(visorCyber);
    }

    // Kael's EXACT iconic default mini smile on El Gato, cleanly in front of cranium (z=0.134)
    const smileMat = new THREE.MeshStandardMaterial({
      color: 0x5c2b21,
      roughness: 0.65,
      metalness: 0.05,
    });
    const miniSmile = new THREE.Mesh(
      new THREE.TorusGeometry(0.032, 0.0065, 6, 14, Math.PI * 0.72),
      smileMat
    );
    miniSmile.position.set(0.006, 0.088, 0.134);
    miniSmile.rotation.z = Math.PI + Math.PI * 0.14;
    head.add(miniSmile);
  } else {
    const visorColor =
      characterId === 'krono' || characterId === 'alok'
        ? 0x22d3ee
        : characterId === 'hayato'
        ? 0x60a5fa
        : 0xf59e0b;
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.055, 0.06),
      new THREE.MeshStandardMaterial({
        color: visorColor,
        roughness: 0.15,
        metalness: 0.85,
        emissive: characterId === 'krono' || characterId === 'alok' ? 0x0891b2 : 0x000000,
        emissiveIntensity: 0.5,
      })
    );
    visor.position.set(0, 0.17, 0.13);
    head.add(visor);
  }

  // Helmet (Lv1/2/3)
  const helmetMeshes: THREE.Object3D[] = [];
  const helmetShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    new THREE.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.35, metalness: 0.65 })
  );
  helmetShell.position.set(0, 0.21, 0);
  helmetShell.visible = false;
  head.add(helmetShell);
  helmetMeshes.push(helmetShell);

  // Left & Right Arms (with elbow pivot at y = -0.35 for realistic sprint pump & tactical carry)
  const buildArm = (side: -1 | 1) => {
    const armGroup = new THREE.Group();
    if (isElGato) {
      // Exact tailored sleeves matching ElGatoSkinRig (clean suit/shirt sleeves + crisp white cuffs + skin hands!)
      armGroup.position.set(side * 0.29, 0.49, 0);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.12), jacketMat);
      upper.position.y = -0.12;
      const elbowGroup = new THREE.Group();
      elbowGroup.position.set(0, -0.25, 0);
      const fore = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.24, 0.105), jacketMat);
      fore.position.y = -0.1;
      elbowGroup.add(fore);
      if (elGatoSpec?.id === 'empresario' || elGatoSpec?.id === 'gala') {
        const cuff = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.032, 0.11),
          new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 })
        );
        cuff.position.y = -0.21;
        elbowGroup.add(cuff);
      }
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.098, 0.082), skinMat);
      hand.position.y = -0.26;
      elbowGroup.add(hand);
      armGroup.add(upper, elbowGroup);
      armGroup.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) c.castShadow = true;
      });
      torso.add(armGroup);
      return { armGroup, elbowGroup };
    }
    armGroup.position.set(side * 0.31, 0.48, 0);
    const shoulder = new THREE.Mesh(createRoundedBoxGeometry(0.154, 0.166, 0.164, 0.036, 5), accentMat);
    shoulder.position.y = -0.04;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.3, 0.13), jacketMat);
    upper.position.y = -0.22;

    const elbowGroup = new THREE.Group();
    elbowGroup.position.set(0, -0.35, 0);
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26, 0.11), skinMat);
    forearm.position.y = -0.1;
    const glove = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.1, 0.115), bootMat);
    glove.position.y = -0.23;
    elbowGroup.add(forearm, glove);

    armGroup.add(shoulder, upper, elbowGroup);
    armGroup.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) c.castShadow = true;
    });
    torso.add(armGroup);
    return { armGroup, elbowGroup };
  };

  const { armGroup: leftArm, elbowGroup: leftElbow } = buildArm(-1);
  const { armGroup: rightArm, elbowGroup: rightElbow } = buildArm(1);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.23, 0.1);
  weaponMount.rotation.x = Math.PI / 2;
  rightElbow.add(weaponMount);

  // Muzzle flash mesh
  const muzzleFlash = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.12, 0),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 })
  );
  muzzleFlash.visible = false;
  weaponMount.add(muzzleFlash);

  // Left & Right Legs (with knee pivot at y = -0.44 for authentic running stride & knee tuck)
  const buildLeg = (side: -1 | 1) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * 0.13, 0.92, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.44, 0.18), pantsMat);
    thigh.position.y = -0.22;

    const kneeGroup = new THREE.Group();
    kneeGroup.position.set(0, -0.44, 0);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.36, 0.16), pantsMat);
    shin.position.y = -0.16;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.24), bootMat);
    boot.position.set(0, -0.4, 0.03);
    kneeGroup.add(shin, boot);

    legGroup.add(thigh, kneeGroup);
    legGroup.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) c.castShadow = true;
    });
    bodyPivot.add(legGroup);
    return { legGroup, kneeGroup };
  };

  const { legGroup: leftLeg, kneeGroup: leftKnee } = buildLeg(-1);
  const { legGroup: rightLeg, kneeGroup: rightKnee } = buildLeg(1);

  // Parachute Canopy (realistic stitched multi-cell ram-air wing + harness risers + suspension cords)
  const parachute = new THREE.Group();
  parachute.position.set(0, 2.25, 0);
  parachute.visible = false;

  const chuteMainMat = new THREE.MeshStandardMaterial({
    color: accentCol,
    roughness: 0.58,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const chuteTrimMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.65,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const chuteLightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.55,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const canopyGroup = new THREE.Group();
  canopyGroup.position.set(0, 1.48, 0);
  // 7 arched ram-air wing cells arranged across lateral span
  const cellCount = 7;
  for (let ci = 0; ci < cellCount; ci++) {
    const t = (ci - (cellCount - 1) / 2) / ((cellCount - 1) / 2); // -1 .. +1
    const cellX = t * 2.15;
    const archY = Math.cos(t * 1.05) * 0.48 - 0.18;
    const cellMat = ci === 0 || ci === cellCount - 1 ? chuteTrimMat : ci % 2 === 1 ? chuteLightMat : chuteMainMat;
    const cell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.48, 1.48, 10, 1, false, -Math.PI * 0.42, Math.PI * 0.84),
      cellMat
    );
    cell.rotation.x = Math.PI / 2;
    cell.rotation.z = -t * 0.36;
    cell.scale.set(0.95, 1, 0.64);
    cell.position.set(cellX, archY, 0);
    cell.castShadow = true;
    canopyGroup.add(cell);

    // Inner stitched rib seam between cells
    if (ci < cellCount - 1) {
      const seam = new THREE.Mesh(
        new THREE.BoxGeometry(0.03, 0.24, 1.38),
        chuteTrimMat
      );
      seam.position.set(cellX + 0.35, archY - 0.05, 0);
      seam.rotation.z = -t * 0.34;
      canopyGroup.add(seam);
    }
  }
  // Wingtip aerodynamic endplates / stabilizers
  [-2.58, 2.58].forEach((wx) => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.56, 1.32), chuteMainMat);
    fin.position.set(wx, 0.02, 0);
    fin.rotation.z = wx < 0 ? 0.38 : -0.38;
    canopyGroup.add(fin);
  });
  parachute.add(canopyGroup);

  // Shoulder riser straps + braided suspension cords fanning across wing span
  const cordMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.9 });
  const riserMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
  [-0.22, 0.22].forEach((rx) => {
    const riser = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.52, 0.045), riserMat);
    riser.position.set(rx * 1.4, -0.58, 0.04);
    riser.rotation.z = rx < 0 ? 0.28 : -0.28;
    parachute.add(riser);
  });
  const cordAnchors: Array<[number, number, number, number]> = [
    [-0.36, -2.25, 1.24, 0.56],
    [-0.36, -2.25, 1.24, -0.56],
    [-0.36, -1.42, 1.54, 0.62],
    [-0.36, -1.42, 1.54, -0.62],
    [-0.36, -0.45, 1.72, 0.62],
    [0.36, 0.45, 1.72, 0.62],
    [0.36, 1.42, 1.54, 0.62],
    [0.36, 1.42, 1.54, -0.62],
    [0.36, 2.25, 1.24, 0.56],
    [0.36, 2.25, 1.24, -0.56],
  ];
  cordAnchors.forEach(([sx, cx, cy, cz]) => {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(sx, -0.34, 0.04),
      new THREE.Vector3(cx, cy, cz),
    ]);
    parachute.add(new THREE.Line(geo, cordMat));
  });
  root.add(parachute);

  // Krono / Skill active aura ring
  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(2.4, 2.75, 32),
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
    })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.08;
  auraRing.visible = false;
  root.add(auraRing);

  // Super Saiyan golden Ki aura VFX (hidden unless super_saiyan emote plays)
  const kiAuraGroup = new THREE.Group();
  kiAuraGroup.visible = false;
  root.add(kiAuraGroup);

  const kiGroundRing = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 1.35, 32),
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  kiGroundRing.rotation.x = -Math.PI / 2;
  kiGroundRing.position.y = 0.05;
  kiAuraGroup.add(kiGroundRing);

  const kiInnerShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.72, 2.35, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  kiInnerShell.position.y = 1.15;
  kiAuraGroup.add(kiInnerShell);

  const kiOuterShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 1.02, 2.85, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  kiOuterShell.position.y = 1.35;
  kiAuraGroup.add(kiOuterShell);

  const kiFlames: THREE.Mesh[] = [];
  const kiFlameGeo = new THREE.ConeGeometry(0.24, 1.45, 5);
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    const flameMat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xfde047 : 0xf59e0b,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flame = new THREE.Mesh(kiFlameGeo, flameMat);
    flame.position.set(Math.cos(angle) * 0.56, 0.75, Math.sin(angle) * 0.56);
    flame.rotation.z = -Math.cos(angle) * 0.14;
    flame.rotation.x = Math.sin(angle) * 0.14;
    kiAuraGroup.add(flame);
    kiFlames.push(flame);
  }

  const kiSparks: THREE.Mesh[] = [];
  const kiSparkGeo = new THREE.OctahedronGeometry(0.065, 0);
  const kiSparkMat = new THREE.MeshBasicMaterial({
    color: 0xfef9c3,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let i = 0; i < 8; i++) {
    const spark = new THREE.Mesh(kiSparkGeo, kiSparkMat);
    kiAuraGroup.add(spark);
    kiSparks.push(spark);
  }

  // Wearable Twin-Thruster Jetpack attached to torso (hidden until equipped)
  const jpBuilt = buildWearableJetpack();
  jpBuilt.group.position.set(0, 0.33, -0.2);
  jpBuilt.group.visible = false;
  torso.add(jpBuilt.group);

  // Articulated 3D Closed Eyelids (hidden while alive, shown automatically on ragdoll death!)
  const closedEyesGroup = new THREE.Group();
  closedEyesGroup.visible = false;
  const closedEyeY = isElGato ? 0.185 : 0.165;
  const closedEyeZ = isElGato ? 0.135 : 0.141;
  const closedEyeX = isElGato ? 0.054 : 0.058;
  const lashMat = new THREE.MeshBasicMaterial({ color: 0x18100c });
  [-closedEyeX, closedEyeX].forEach((ex) => {
    const lidPad = new THREE.Mesh(
      new THREE.BoxGeometry(0.054, 0.036, 0.012),
      skinMat
    );
    lidPad.position.set(ex, closedEyeY, closedEyeZ - 0.002);
    // Crisp closed-eye downward curve / sleeping lash line
    const lash = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.009, 0.01),
      lashMat
    );
    lash.position.set(ex, closedEyeY - 0.004, closedEyeZ + 0.004);
    lash.rotation.z = ex < 0 ? -0.06 : 0.06;
    closedEyesGroup.add(lidPad, lash);
  });
  head.add(closedEyesGroup);

  const rig: CharacterRig = {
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
    vestMeshes,
    helmetMeshes,
    backpackMeshes,
    parachute,
    muzzleFlash,
    auraRing,
    bandanaTails,
    closedEyesGroup,
    openEyes,
    jetpackGroup: jpBuilt.group,
    jetpackFlames: jpBuilt.flames,
    hairMaterials,
    kiAuraGroup,
    kiGroundRing,
    kiInnerShell,
    kiOuterShell,
    kiFlames,
    kiSparks,
    characterId,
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

  if (characterId === 'rino') {
    // Rino has his own complete Sakura Season 1 outfit; completely detach & remove vest/helmet/backpack boxes
    for (const m of vestMeshes) m.removeFromParent();
    for (const m of helmetMeshes) m.removeFromParent();
    for (const m of backpackMeshes) m.removeFromParent();
    vestMeshes.length = 0;
    helmetMeshes.length = 0;
    backpackMeshes.length = 0;

    // Hide ONLY procedural fallback body/limb meshes while NEVER hiding weaponMount or its gun meshes
    const hideProceduralSkippingWeapon = (obj: THREE.Object3D) => {
      if (obj === weaponMount) return;
      if ((obj as THREE.Mesh).isMesh) {
        obj.visible = false;
      }
      for (const child of obj.children) {
        hideProceduralSkippingWeapon(child);
      }
    };

    const fallbackGroups = [torso, leftLeg, rightLeg];
    for (const grp of fallbackGroups) {
      hideProceduralSkippingWeapon(grp);
    }

    loadAndRigRinoFbx((fbxRig) => {
      if (root.userData.disposed) return;

      for (const grp of fallbackGroups) {
        hideProceduralSkippingWeapon(grp);
      }

      // Mount R15 FBX SkinnedMesh skeleton onto bodyPivot
      bodyPivot.add(fbxRig.rootGroup);
      fbxRig.rightHandWeaponAnchor.add(weaponMount);
      weaponMount.position.set(0, 0, 0);
      weaponMount.rotation.set(Math.PI / 2, 0, 0);
      weaponMount.scale.setScalar(1.08);
      weaponMount.visible = true;

      // Ensure all weapon meshes attached inside weaponMount stay visible (only muzzleFlash stays off)
      weaponMount.traverse((obj) => {
        if (obj === muzzleFlash) return;
        obj.visible = true;
      });

      rig.fbxRig = fbxRig;
      syncFbxR15Bones(rig);
    });
  }

  return rig;
}

export function syncFbxR15Bones(rig: CharacterRig) {
  const fbx = rig.fbxRig;
  if (!fbx) return;
  const b = fbx.bones;
  const st = rig.animState;

  // Multi-bone spine & hip articulation (scaled for 2.12m Rino)
  const torsoDrop = (rig.torso.position.y - 0.92) * 1.14;
  const hipLateralSway = Math.sin(st.stridePhase) * 0.026 * st.moveBlend * (1 - st.airBlend);
  b.LowerTorso.position.set(hipLateralSway, 1.04 + torsoDrop, 0);
  b.LowerTorso.rotation.set(
    rig.torso.rotation.x * 0.25,
    -rig.torso.rotation.y * 0.35,
    -rig.torso.rotation.z * 0.45
  );
  b.UpperTorso.rotation.set(
    rig.torso.rotation.x * 0.78 + 0.04 * st.aimBlend,
    rig.torso.rotation.y * 1.15 + 0.16 * st.aimBlend,
    rig.torso.rotation.z * 1.1
  );

  // Expressive free-moving head with slight follow-through
  b.Head.rotation.set(
    rig.head.rotation.x * 1.12,
    rig.head.rotation.y * 1.15 - 0.08 * st.aimBlend,
    rig.head.rotation.z * 1.1
  );

  // A-pose rest-angle adduction correction (relaxes stiff outward A-pose into natural athletic stance)
  const armFadeL = Math.max(0.15, 1 - Math.abs(rig.leftArm.rotation.z) * 0.65);
  const armFadeR = Math.max(0.15, 1 - Math.abs(rig.rightArm.rotation.z) * 0.65);

  b.LeftUpperArm.rotation.set(
    rig.leftArm.rotation.x,
    rig.leftArm.rotation.y,
    rig.leftArm.rotation.z + 0.14 * armFadeL
  );
  b.LeftLowerArm.rotation.set(
    rig.leftElbow.rotation.x,
    rig.leftElbow.rotation.y,
    rig.leftElbow.rotation.z + 0.04
  );
  b.LeftHand.rotation.set(
    rig.leftElbow.rotation.x * 0.18 + Math.sin(st.stridePhase) * 0.12 * st.moveBlend,
    0.06 * st.aimBlend,
    0.08
  );

  b.RightUpperArm.rotation.set(
    rig.rightArm.rotation.x,
    rig.rightArm.rotation.y,
    rig.rightArm.rotation.z - 0.14 * armFadeR
  );
  b.RightLowerArm.rotation.set(
    rig.rightElbow.rotation.x,
    rig.rightElbow.rotation.y,
    rig.rightElbow.rotation.z - 0.04
  );
  b.RightHand.rotation.set(
    rig.rightElbow.rotation.x * 0.16 + 0.06 * st.aimBlend,
    -0.06 * st.aimBlend,
    -0.06
  );

  // Leg adduction brings wide A-pose legs together cleanly; ankle pitch adds heel-strike/toe-off life
  const legFade = Math.max(0.2, 1 - st.crouchBlend * 0.35 - st.airBlend * 0.25 - st.proneBlend * 0.45);
  const ankleStrideL = -Math.cos(st.stridePhase) * 0.26 * st.moveBlend * (1 - st.airBlend) * (1 - st.proneBlend);
  const ankleStrideR = -Math.cos(st.stridePhase + Math.PI) * 0.26 * st.moveBlend * (1 - st.airBlend) * (1 - st.proneBlend);

  b.LeftUpperLeg.rotation.set(
    rig.leftLeg.rotation.x,
    rig.leftLeg.rotation.y,
    rig.leftLeg.rotation.z + 0.13 * legFade
  );
  b.LeftLowerLeg.rotation.copy(rig.leftKnee.rotation);
  b.LeftFoot.rotation.set(
    -rig.leftKnee.rotation.x * 0.36 + ankleStrideL + st.airBlend * 0.32,
    0,
    -0.1 * legFade
  );

  b.RightUpperLeg.rotation.set(
    rig.rightLeg.rotation.x,
    rig.rightLeg.rotation.y,
    rig.rightLeg.rotation.z - 0.11 * legFade
  );
  b.RightLowerLeg.rotation.copy(rig.rightKnee.rotation);
  b.RightFoot.rotation.set(
    -rig.rightKnee.rotation.x * 0.36 + ankleStrideR + st.airBlend * 0.32,
    0,
    0.09 * legFade
  );
}

export function updateGearVisuals(
  rig: CharacterRig,
  vestLv: number,
  helmetLv: number,
  backpackLv: number
) {
  // Rino (Sakura Season 1) is a specialized full-body outfit skin;
  // it should NEVER display boxy vests, helmets, or backpacks.
  if (rig.characterId === 'rino' || rig.fbxRig) {
    rig.vestMeshes.forEach((m) => (m.visible = false));
    rig.helmetMeshes.forEach((m) => (m.visible = false));
    rig.backpackMeshes.forEach((m) => (m.visible = false));
    return;
  }
  const lvColors = [0x3f3f46, 0x3b82f6, 0x8b5cf6, 0xf59e0b];
  rig.vestMeshes.forEach((m) => {
    m.visible = vestLv > 0;
    const mesh = m as THREE.Mesh;
    if (mesh.material && vestLv > 0) {
      (mesh.material as THREE.MeshStandardMaterial).color.setHex(lvColors[Math.min(3, vestLv)]);
    }
  });
  rig.helmetMeshes.forEach((m) => {
    m.visible = helmetLv > 0;
    const mesh = m as THREE.Mesh;
    if (mesh.material && helmetLv > 0) {
      (mesh.material as THREE.MeshStandardMaterial).color.setHex(lvColors[Math.min(3, helmetLv)]);
    }
  });
  rig.backpackMeshes.forEach((m) => {
    m.visible = backpackLv > 0;
    const mesh = m as THREE.Mesh;
    if (mesh.material && backpackLv > 0) {
      (mesh.material as THREE.MeshStandardMaterial).color.setHex(lvColors[Math.min(3, backpackLv)]);
      mesh.scale.setScalar(0.85 + backpackLv * 0.14);
    }
  });
}

export interface CharacterPoseOptions {
  crouching?: boolean;
  prone?: boolean;
  aiming?: boolean;
  aimPitch?: number;
  headLookYaw?: number;
  skydiving?: boolean;
  parachuting?: boolean;
  recoil?: number;
  hasWeapon?: boolean;
  emoteId?: EmoteId | null;
  emoteTime?: number;
  windSpeed?: number;
  windDirX?: number;
  windDirZ?: number;
  moveVelX?: number;
  moveVelZ?: number;
  inAir?: boolean;
  verticalVel?: number;
  seated?: boolean;
  isDriver?: boolean;
  downed?: boolean;
  finisherWeaponId?: WeaponId | null;
  finisherProgress?: number;
  swimming?: boolean;
  inWater?: boolean;
  surfing?: boolean;
  wheeliePitch?: number;
  isMotorcycle?: boolean;
  hasJetpack?: boolean;
  jetpackThrusting?: boolean;
  cutsceneSkillId?: CharacterId | null;
  cutsceneProgress?: number;
  deathProgress?: number;
  deathKind?: 'body' | 'headshot' | 'explosion';
  blastProgress?: number;
}

function wrapAngleDiff(target: number, current: number): number {
  let d = (target - current) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function smoothstep01(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

function smoothCharacterPose(
  rig: CharacterRig,
  time: number,
  options: CharacterPoseOptions
) {
  const st = rig.animState;
  const buf = st.poseBuf;
  const rawDt = st.lastTime < 0 ? 0 : time - st.lastTime;
  const isScrubOrFirst = !st.poseInitialized || rawDt < 0 || rawDt > 0.12;
  const dt = isScrubOrFirst ? 0.016 : rawDt;

  const isEmote = Boolean(options.emoteId);
  const isActionCrisp = Boolean(
    options.aiming ||
      options.recoil ||
      options.cutsceneSkillId ||
      options.finisherWeaponId ||
      options.deathProgress !== undefined ||
      options.blastProgress !== undefined
  );
  // Silky exponential damping rates (higher = snappier combat, smoother = buttery emotes)
  const posLambda = isEmote ? 14 : isActionCrisp ? 24 : 16;
  const rotLambda = isEmote ? 13 : isActionCrisp ? 24 : 16;
  const spinLambda = isEmote ? 16 : 20;

  const kp = isScrubOrFirst ? 1 : 1 - Math.exp(-posLambda * dt);
  const kr = isScrubOrFirst ? 1 : 1 - Math.exp(-rotLambda * dt);
  const ks = isScrubOrFirst ? 1 : 1 - Math.exp(-spinLambda * dt);

  const dampPos = (idx: number, target: number) => {
    const next = isScrubOrFirst ? target : buf[idx] + (target - buf[idx]) * kp;
    buf[idx] = next;
    return next;
  };
  const dampRot = (idx: number, target: number) => {
    const next = isScrubOrFirst ? target : buf[idx] + (target - buf[idx]) * kr;
    buf[idx] = next;
    return next;
  };
  const dampSpin = (idx: number, target: number) => {
    const next = isScrubOrFirst ? target : buf[idx] + wrapAngleDiff(target, buf[idx]) * ks;
    buf[idx] = next;
    return next;
  };

  // Detect continuous emote spin modes where exact raw rotation should stay unwrapped
  const keepRawSpinY =
    options.emoteId === 'spin_jump' ||
    options.emoteId === 'breakdance' ||
    options.emoteId === 'moonwalk';

  rig.bodyPivot.position.set(
    dampPos(0, rig.bodyPivot.position.x),
    dampPos(1, rig.bodyPivot.position.y),
    dampPos(2, rig.bodyPivot.position.z)
  );
  rig.bodyPivot.rotation.set(
    dampRot(3, rig.bodyPivot.rotation.x),
    keepRawSpinY && !isScrubOrFirst
      ? (buf[4] = buf[4] + wrapAngleDiff(rig.bodyPivot.rotation.y, buf[4]) * Math.min(1, 1 - Math.exp(-20 * dt)))
      : dampSpin(4, rig.bodyPivot.rotation.y),
    dampRot(5, rig.bodyPivot.rotation.z)
  );
  rig.torso.position.y = dampPos(6, rig.torso.position.y);
  rig.torso.rotation.set(
    dampRot(7, rig.torso.rotation.x),
    dampRot(8, rig.torso.rotation.y),
    dampRot(9, rig.torso.rotation.z)
  );
  rig.head.rotation.set(
    dampRot(10, rig.head.rotation.x),
    dampRot(11, rig.head.rotation.y),
    dampRot(12, rig.head.rotation.z)
  );
  rig.leftArm.rotation.set(
    dampRot(13, rig.leftArm.rotation.x),
    dampRot(14, rig.leftArm.rotation.y),
    dampRot(15, rig.leftArm.rotation.z)
  );
  rig.rightArm.rotation.set(
    dampRot(16, rig.rightArm.rotation.x),
    dampRot(17, rig.rightArm.rotation.y),
    dampRot(18, rig.rightArm.rotation.z)
  );
  rig.leftElbow.rotation.x = dampRot(19, rig.leftElbow.rotation.x);
  rig.rightElbow.rotation.x = dampRot(20, rig.rightElbow.rotation.x);
  rig.leftLeg.rotation.set(
    dampRot(21, rig.leftLeg.rotation.x),
    dampRot(22, rig.leftLeg.rotation.y),
    dampRot(23, rig.leftLeg.rotation.z)
  );
  rig.rightLeg.rotation.set(
    dampRot(24, rig.rightLeg.rotation.x),
    dampRot(25, rig.rightLeg.rotation.y),
    dampRot(26, rig.rightLeg.rotation.z)
  );
  rig.leftKnee.rotation.x = dampRot(27, rig.leftKnee.rotation.x);
  rig.rightKnee.rotation.x = dampRot(28, rig.rightKnee.rotation.x);

  st.poseInitialized = true;
  st.prevEmoteId = options.emoteId ?? null;
}

export function setCharacterEyesClosed(rig: CharacterRig, closed: boolean): void {
  if (rig.closedEyesGroup) {
    rig.closedEyesGroup.visible = closed;
  }
  if (rig.openEyes) {
    for (let i = 0; i < rig.openEyes.length; i++) {
      rig.openEyes[i].visible = !closed;
    }
  }
}

export function animateCharacterRig(
  rig: CharacterRig,
  time: number,
  speed: number,
  options: CharacterPoseOptions
) {
  const prevTime = rig.animState.lastTime;
  applyCharacterRigPose(rig, time, speed, options);
  // Restore prevTime temporarily so smoothCharacterPose computes exact frame dt
  const newTime = rig.animState.lastTime;
  rig.animState.lastTime = prevTime;
  smoothCharacterPose(rig, time, options);
  rig.animState.lastTime = newTime;
  updateSuperSaiyanFX(rig, time, options);
  updateWindHairAndCloth(rig, time, speed, options);
  syncFbxR15Bones(rig);
}

const _ssjGoldColor = new THREE.Color(0xfacc15);
const _ssjEmissiveColor = new THREE.Color(0xf59e0b);
const _ssjTempColor = new THREE.Color();

function updateSuperSaiyanFX(
  rig: CharacterRig,
  time: number,
  options: CharacterPoseOptions
) {
  const active = options.emoteId === 'super_saiyan';
  if (!active) {
    if (rig.kiAuraGroup && rig.kiAuraGroup.visible) {
      rig.kiAuraGroup.visible = false;
    }
    if (rig.hairMaterials) {
      for (let i = 0; i < rig.hairMaterials.length; i++) {
        const entry = rig.hairMaterials[i];
        if (entry.mat.emissiveIntensity !== entry.baseEmissiveIntensity || entry.mat.color.getHex() !== entry.baseColor) {
          entry.mat.color.setHex(entry.baseColor);
          entry.mat.emissive.setHex(entry.baseEmissive);
          entry.mat.emissiveIntensity = entry.baseEmissiveIntensity;
        }
      }
    }
    return;
  }

  const t = Math.max(0, options.emoteTime ?? time);
  const u = Math.min(1, t / 4.5);
  // 0..0.52 charge ramp, 0.52..0.85 explosive roar climax, 0.85..1.0 cool down & stop
  const chargeRamp = smoothstep01(u / 0.52);
  const climaxIn = smoothstep01((u - 0.50) / 0.08);
  const coolOut = u > 0.84 ? 1 - smoothstep01((u - 0.84) / 0.16) : 1;
  const auraPower = (0.18 + chargeRamp * 0.52 + climaxIn * 0.65) * coolOut;
  const hairTransform = THREE.MathUtils.clamp((chargeRamp * 0.35 + climaxIn * 0.9) * coolOut, 0, 1);

  // Fierce RANDOM Ki tremor applied AFTER pose smoothing so it hits hard like Goku!
  const shakeAmp = (0.012 + chargeRamp * 0.03 + climaxIn * 0.048) * coolOut;
  const randX = (Math.random() - 0.5) * 2 * shakeAmp;
  const randY = (Math.random() - 0.5) * 1.4 * shakeAmp;
  const randZ = (Math.random() - 0.5) * 1.6 * shakeAmp;
  rig.bodyPivot.position.x += randX;
  rig.bodyPivot.position.y += randY;
  rig.bodyPivot.position.z += randZ;
  rig.head.rotation.x += (Math.random() - 0.5) * 0.08 * shakeAmp * 14;
  rig.head.rotation.z += (Math.random() - 0.5) * 0.08 * shakeAmp * 14;
  rig.leftArm.rotation.z += (Math.random() - 0.5) * 0.12 * auraPower * 0.45;
  rig.rightArm.rotation.z += (Math.random() - 0.5) * 0.12 * auraPower * 0.45;

  // Golden Super Saiyan hair transformation (ramps to bright blazing yellow, restores at end)
  if (rig.hairMaterials) {
    for (let i = 0; i < rig.hairMaterials.length; i++) {
      const entry = rig.hairMaterials[i];
      _ssjTempColor.setHex(entry.baseColor).lerp(_ssjGoldColor, hairTransform);
      entry.mat.color.copy(_ssjTempColor);
      _ssjTempColor.setHex(entry.baseEmissive).lerp(_ssjEmissiveColor, hairTransform);
      entry.mat.emissive.copy(_ssjTempColor);
      entry.mat.emissiveIntensity = THREE.MathUtils.lerp(
        entry.baseEmissiveIntensity,
        1.15 + Math.sin(t * 28) * 0.25,
        hairTransform
      );
    }
  }

  // Rising golden flame aura shells, tongues, ground ring & energy sparks
  if (rig.kiAuraGroup) {
    rig.kiAuraGroup.visible = auraPower > 0.03;
    const flicker = 0.9 + Math.random() * 0.28;
    const burstScale = 0.55 + auraPower * 0.92 + climaxIn * 0.28;

    if (rig.kiGroundRing) {
      const ringScale = 0.55 + auraPower * 1.15 + Math.sin(t * 24) * 0.08;
      rig.kiGroundRing.scale.set(ringScale, ringScale, 1);
      const rMat = rig.kiGroundRing.material as THREE.MeshBasicMaterial;
      rMat.opacity = THREE.MathUtils.clamp(auraPower * 0.78 * flicker, 0, 0.95);
    }

    if (rig.kiInnerShell) {
      rig.kiInnerShell.scale.set(burstScale * 0.85, (0.45 + auraPower * 0.95) * flicker, burstScale * 0.85);
      rig.kiInnerShell.rotation.y = t * 7.5;
      rig.kiInnerShell.position.y = 0.85 + auraPower * 0.45;
      (rig.kiInnerShell.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(
        auraPower * 0.44 * flicker,
        0,
        0.72
      );
    }

    if (rig.kiOuterShell) {
      rig.kiOuterShell.scale.set(burstScale * 1.05, (0.48 + auraPower * 1.12) * (0.92 + Math.random() * 0.3), burstScale * 1.05);
      rig.kiOuterShell.rotation.y = -t * 5.2;
      rig.kiOuterShell.position.y = 0.95 + auraPower * 0.62;
      (rig.kiOuterShell.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(
        auraPower * 0.36 * flicker,
        0,
        0.65
      );
    }

    if (rig.kiFlames) {
      for (let i = 0; i < rig.kiFlames.length; i++) {
        const flame = rig.kiFlames[i];
        const angle = (i / rig.kiFlames.length) * Math.PI * 2 + t * 2.4;
        const radius = (0.34 + auraPower * 0.44) * (0.85 + Math.sin(t * 17 + i * 1.7) * 0.16);
        const rise = ((t * (2.6 + climaxIn * 2.8) + i * 0.31) % 1);
        flame.position.set(
          Math.cos(angle) * radius,
          0.35 + rise * (1.2 + auraPower * 1.35),
          Math.sin(angle) * radius
        );
        const fScale = (0.45 + auraPower * 0.88) * (1 - rise * 0.55) * (0.8 + Math.random() * 0.45);
        flame.scale.set(fScale * 0.85, fScale * (1.1 + climaxIn * 0.65), fScale * 0.85);
        flame.rotation.y = angle;
        const fMat = flame.material as THREE.MeshBasicMaterial;
        fMat.opacity = THREE.MathUtils.clamp((1 - rise * 0.65) * auraPower * 0.72, 0, 0.88);
      }
    }

    if (rig.kiSparks) {
      for (let i = 0; i < rig.kiSparks.length; i++) {
        const spark = rig.kiSparks[i];
        const phase = ((t * (1.8 + climaxIn * 1.8) + i * 0.19) % 1);
        const a = (i / rig.kiSparks.length) * Math.PI * 2 - t * 3.1;
        const r = 0.45 + auraPower * 0.85 + phase * 0.35;
        spark.position.set(Math.cos(a) * r, 0.15 + phase * (2.4 + auraPower * 1.4), Math.sin(a) * r);
        const s = (0.5 + auraPower * 0.9) * (1 - phase * 0.6);
        spark.scale.setScalar(s);
        spark.rotation.set(t * 8 + i, t * 6, 0);
      }
    }
  }
}

function updateWindHairAndCloth(
  rig: CharacterRig,
  time: number,
  speed: number,
  options: CharacterPoseOptions
) {
  const {
    skydiving = false,
    parachuting = false,
    windSpeed,
    windDirX,
    windDirZ,
    moveVelX,
    moveVelZ,
    inAir = false,
    verticalVel = 0,
  } = options;

  const st = rig.animState;
  const rawDt = st.lastTime < 0 ? 0.016 : Math.abs(time - st.lastTime);
  const dt = rawDt > 0 && rawDt <= 0.12 ? rawDt : 0.016;

  // Ambient shifting breeze if caller does not override wind vector
  const autoWindAngle = time * 0.24 + Math.sin(time * 0.11) * 0.72;
  const wDirX = windDirX !== undefined ? windDirX : Math.cos(autoWindAngle);
  const wDirZ = windDirZ !== undefined ? windDirZ : Math.sin(autoWindAngle);
  const baseBreeze = windSpeed !== undefined ? windSpeed : 0.95 + Math.sin(time * 0.55) * 0.35;

  // Combine ambient world wind with inverse character motion (relative headwind)
  const hasExplicitVel = moveVelX !== undefined && moveVelZ !== undefined;
  const worldAirX = wDirX * baseBreeze - (hasExplicitVel ? moveVelX! : 0);
  const worldAirZ = wDirZ * baseBreeze - (hasExplicitVel ? moveVelZ! : 0);

  // Transform world air into character head-local coordinate space (zero allocations)
  const headYaw =
    rig.root.rotation.y + rig.bodyPivot.rotation.y + rig.torso.rotation.y + rig.head.rotation.y;
  const cosY = Math.cos(headYaw);
  const sinY = Math.sin(headYaw);

  let localAirX = worldAirX * cosY - worldAirZ * sinY;
  let localAirZHoriz = worldAirX * sinY + worldAirZ * cosY;

  // If caller only passed scalar speed without moveVelX/Z, apply forward headwind along local -Z
  if (!hasExplicitVel && speed > 0.2) {
    localAirZHoriz -= speed;
  }

  // Upward airflow from falling / parachuting / skydiving
  const worldUpAir = skydiving
    ? 9.5
    : parachuting
    ? 5.2
    : inAir
    ? THREE.MathUtils.clamp(-verticalVel * 0.55, -2.0, 5.8)
    : 0;

  // Project vertical + horizontal air through head/body pitch
  const pitch = rig.bodyPivot.rotation.x + rig.torso.rotation.x + rig.head.rotation.x;
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);

  const targetAirY = worldUpAir * cosP + localAirZHoriz * sinP;
  const targetAirZ = -worldUpAir * sinP + localAirZHoriz * cosP;

  // Exponential aerodynamic damping for fluid hair inertia
  const airSmooth = 1 - Math.exp(-9.5 * dt);
  st.hairAirX = THREE.MathUtils.lerp(st.hairAirX, localAirX, airSmooth);
  st.hairAirY = THREE.MathUtils.lerp(st.hairAirY, targetAirY, airSmooth);
  st.hairAirZ = THREE.MathUtils.lerp(st.hairAirZ, targetAirZ, airSmooth);

  const ax = st.hairAirX;
  const ay = st.hairAirY;
  const az = st.hairAirZ;
  const airMag = Math.hypot(ax, ay, az);
  const normFlow = THREE.MathUtils.clamp(airMag / 6.5, 0, 1.8);

  // Drive directional bandana tails using the exact same local air vector
  if (rig.bandanaTails) {
    const freq = 3.4 + normFlow * 8.5;
    const flutterAmp = 0.06 + normFlow * 0.24;
    const liftBias = THREE.MathUtils.clamp(ay * 0.07 - az * 0.045, -0.35, 0.72);
    const sideBias = THREE.MathUtils.clamp(-ax * 0.075, -0.58, 0.58);

    rig.bandanaTails.forEach((tail, idx) => {
      const phase = idx * 1.45;
      tail.rotation.x = -0.14 + liftBias + Math.sin(time * freq + phase) * flutterAmp;
      tail.rotation.y = (idx === 0 ? -0.14 : 0.14) + sideBias + Math.cos(time * (freq * 0.85) + phase) * (flutterAmp * 0.7);
      const seg2 = tail.children[1];
      if (seg2) {
        seg2.rotation.x = liftBias * 0.45 + Math.sin(time * freq - 0.9 + phase) * (flutterAmp * 1.25);
        seg2.rotation.y = sideBias * 0.5 + Math.cos(time * freq - 0.7 + phase) * (flutterAmp * 0.9);
      }
    });
  }
}

function applyCharacterRigPose(
  rig: CharacterRig,
  time: number,
  speed: number,
  options: CharacterPoseOptions
) {
  const {
    crouching = false,
    prone = false,
    aiming = false,
    aimPitch = 0,
    headLookYaw = 0,
    skydiving = false,
    parachuting = false,
    recoil = 0,
    hasWeapon = true,
    emoteId = null,
    emoteTime = 0,
    inAir = false,
    verticalVel = 0,
    seated = false,
    isDriver = false,
    downed = false,
    finisherWeaponId = null,
    finisherProgress = 0,
    swimming = false,
    inWater = false,
    surfing = false,
    wheeliePitch = 0,
    isMotorcycle = false,
    hasJetpack = false,
    jetpackThrusting = false,
    cutsceneSkillId = null,
    cutsceneProgress = 0,
    deathProgress,
    deathKind = 'body',
    blastProgress,
  } = options;

  rig.parachute.visible = parachuting;
  if (rig.jetpackGroup) {
    rig.jetpackGroup.visible = Boolean(hasJetpack) && !parachuting && !skydiving;
  }
  if (rig.jetpackFlames) {
    const flameScale = jetpackThrusting ? 0.85 + Math.sin(time * 36) * 0.25 : 0;
    rig.jetpackFlames.forEach((fl) => {
      fl.visible = Boolean(hasJetpack && jetpackThrusting);
      if (fl.visible) {
        fl.scale.set(1, flameScale, 1);
      }
    });
  }

  // Smooth dt & locomotion state integration
  const st = rig.animState;
  const rawDt = st.lastTime < 0 ? 0.016 : time - st.lastTime;
  const dt = rawDt >= 0 && rawDt <= 0.12 ? rawDt : 0.016;
  st.lastTime = time;

  // Reset root-level emote twists & offsets before active pose (prevents stuck drift after moonwalk/shakes)
  rig.weaponMount.visible = true;
  rig.bodyPivot.position.set(0, 0, 0);
  rig.bodyPivot.rotation.set(0, 0, 0);
  rig.torso.rotation.set(0, 0, 0);
  rig.head.rotation.set(0, 0, 0);

  if (deathProgress !== undefined) {
    // Authored 3D Death Animation (body collapse, headshot snap-back, explosion blast)
    const p = THREE.MathUtils.clamp(deathProgress, 0, 1);
    const seg = (a: number, b: number) => THREE.MathUtils.clamp((p - a) / Math.max(0.001, b - a), 0, 1);
    const easeOut = (x: number) => 1 - (1 - x) * (1 - x);
    const easeInOut = (x: number) => x * x * (3 - 2 * x);
    const lerp = THREE.MathUtils.lerp;

    rig.weaponMount.visible = false;
    rig.parachute.visible = false;
    rig.torso.position.y = 0.92;

    if (deathKind === 'explosion') {
      // Airborne shockwave arch -> slam onto back with arms & legs splayed on ground
      const launch = seg(0, 0.36);
      const fall = seg(0.36, 0.68);
      const settle = easeOut(seg(0.68, 1.0));
      const arcY = launch < 1 ? Math.sin(launch * Math.PI) * 0.62 : 0;
      const tumble = easeInOut(seg(0, 0.65));
      const groundH = 0.14;
      rig.bodyPivot.position.y = lerp(0.08, groundH, Math.max(fall, settle)) + arcY * (1 - fall * 0.65);
      rig.bodyPivot.rotation.set(
        lerp(0, -1.52, tumble) + Math.sin(settle * Math.PI) * -0.06,
        lerp(0, 0.32, tumble),
        lerp(0, -0.24, tumble)
      );
      rig.torso.rotation.set(lerp(-0.25, 0.04, settle), lerp(0.18, 0.08, settle), 0);
      rig.head.rotation.set(lerp(-0.55, 0.2, settle), lerp(0, -0.45, settle), lerp(0.15, -0.18, settle));
      rig.leftArm.rotation.set(lerp(-1.9, -0.45, settle), lerp(0.25, 0.55, settle), lerp(-1.25, -1.12, settle));
      rig.rightArm.rotation.set(lerp(-1.7, -0.35, settle), lerp(-0.2, -0.42, settle), lerp(1.3, 1.05, settle));
      rig.leftElbow.rotation.set(lerp(-0.6, -0.28, settle), 0, 0);
      rig.rightElbow.rotation.set(lerp(-0.5, -0.22, settle), 0, 0);
      rig.leftLeg.rotation.set(lerp(-0.85, -0.12, settle), 0, lerp(-0.28, -0.22, settle));
      rig.rightLeg.rotation.set(lerp(-0.55, -0.2, settle), 0, lerp(0.24, 0.3, settle));
      rig.leftKnee.rotation.set(lerp(1.25, 0.24, settle), 0, 0);
      rig.rightKnee.rotation.set(lerp(0.95, 0.38, settle), 0, 0);
      return;
    }

    if (deathKind === 'headshot') {
      // Violent head snap back -> stiff backward drop -> slam onto back on the ground
      const snap = easeOut(seg(0, 0.18));
      const drop = easeInOut(seg(0.16, 0.68));
      const settle = easeOut(seg(0.68, 1.0));
      const bounce = Math.sin(seg(0.62, 0.88) * Math.PI) * 0.07;
      rig.bodyPivot.position.y = lerp(0, 0.14, drop) + bounce;
      rig.bodyPivot.rotation.set(
        lerp(-0.28 * snap, -1.53, drop),
        lerp(0, -0.18, drop),
        lerp(0.08 * snap, 0.14, drop)
      );
      rig.torso.rotation.set(lerp(-0.34 * snap, 0.02, drop), lerp(0.12 * snap, -0.05, drop), 0);
      rig.head.rotation.set(
        lerp(-0.92 * snap, 0.22, drop),
        lerp(0.38 * snap, 0.56, settle),
        lerp(-0.25 * snap, 0.22, drop)
      );
      rig.leftArm.rotation.set(lerp(-0.55 * snap, -0.28, drop), 0.25, lerp(-0.68 * snap, -1.08, drop));
      rig.rightArm.rotation.set(lerp(-0.75 * snap, -0.16, drop), -0.2, lerp(0.82 * snap, 1.24, drop));
      rig.leftElbow.rotation.set(lerp(-0.75 * snap, -0.18, drop), 0, 0);
      rig.rightElbow.rotation.set(lerp(-0.6 * snap, -0.26, drop), 0, 0);
      rig.leftLeg.rotation.set(lerp(-0.22 * snap, -0.08, drop), 0, -0.18);
      rig.rightLeg.rotation.set(lerp(0.12 * snap, -0.18, drop), 0, 0.24);
      rig.leftKnee.rotation.set(lerp(0.45 * snap, 0.18, drop), 0, 0);
      rig.rightKnee.rotation.set(lerp(0.32 * snap, 0.42, drop), 0, 0);
      return;
    }

    // Standard body death: stagger -> clutch chest & kneel -> collapse sideways onto ground
    const kneel = easeInOut(seg(0, 0.42));
    const fall = easeInOut(seg(0.38, 0.82));
    const settle = easeOut(seg(0.82, 1.0));
    rig.bodyPivot.position.y = lerp(0, -0.22, kneel * (1 - fall)) * (1 - fall) + lerp(0.16, 0.14, settle) * fall;
    rig.bodyPivot.rotation.set(
      lerp(0.26 * kneel, 1.5, fall),
      lerp(0.18 * kneel, 0.42, fall),
      lerp(-0.12 * kneel, 0.36, fall)
    );
    rig.torso.rotation.set(lerp(0.28 * kneel, 0.06, fall), lerp(-0.18 * kneel, 0.1, fall), 0);
    rig.head.rotation.set(lerp(0.42 * kneel, -0.35, fall), lerp(-0.16, 0.48, settle), lerp(0, -0.2, fall));
    // Arms clutch chest while kneeling, then relax outward on the ground
    rig.leftArm.rotation.set(lerp(-1.15 * kneel, -0.62, fall), lerp(0.45 * kneel, 0.18, fall), lerp(-0.15, -0.95, fall));
    rig.rightArm.rotation.set(lerp(-1.05 * kneel, -0.45, fall), lerp(-0.42 * kneel, -0.18, fall), lerp(0.18, 0.82, fall));
    rig.leftElbow.rotation.set(lerp(-1.25 * kneel, -0.48, fall), 0, 0);
    rig.rightElbow.rotation.set(lerp(-1.15 * kneel, -0.32, fall), 0, 0);
    // Drop to knees, then sprawl out
    rig.leftLeg.rotation.set(lerp(-0.85 * kneel, -0.15, fall), 0, -0.16);
    rig.rightLeg.rotation.set(lerp(0.48 * kneel, -0.28, fall), 0, 0.22);
    rig.leftKnee.rotation.set(lerp(1.65 * kneel, 0.26, fall), 0, 0);
    rig.rightKnee.rotation.set(lerp(1.42 * kneel, 0.56, fall), 0, 0);
    return;
  }

  if (blastProgress !== undefined) {
    // Authored 3D Bomb / Explosion Knockback & Get-Up Animation (no floppy ragdoll!)
    const p = THREE.MathUtils.clamp(blastProgress, 0, 1);
    const seg = (a: number, b: number) => THREE.MathUtils.clamp((p - a) / Math.max(0.001, b - a), 0, 1);
    const easeOut = (x: number) => 1 - (1 - x) * (1 - x);
    const easeInOut = (x: number) => x * x * (3 - 2 * x);
    const lerp = THREE.MathUtils.lerp;

    rig.weaponMount.visible = p > 0.82;
    rig.torso.position.y = 0.92;

    if (p < 0.44) {
      // Phase 1: Launched airborne backward — arched chest, flailing arms, tucked knees!
      const t = seg(0, 0.44);
      const flail = Math.sin(time * 22) * 0.22;
      rig.bodyPivot.position.y = lerp(0.18, 0.26, Math.sin(t * Math.PI));
      rig.bodyPivot.rotation.set(lerp(-0.35, -1.32, easeOut(t)), Math.sin(t * Math.PI) * 0.28, Math.sin(t * Math.PI) * -0.18);
      rig.torso.rotation.set(-0.28, flail * 0.4, 0);
      rig.head.rotation.set(-0.46, Math.sin(time * 18) * 0.22, 0);
      rig.leftArm.rotation.set(-1.95 + flail, 0.22, -0.95 - flail * 0.5);
      rig.rightArm.rotation.set(-1.82 - flail, -0.22, 0.95 + flail * 0.5);
      rig.leftElbow.rotation.set(-0.55 - Math.abs(flail) * 0.6, 0, 0);
      rig.rightElbow.rotation.set(-0.55 - Math.abs(flail) * 0.6, 0, 0);
      rig.leftLeg.rotation.set(-0.92 + flail * 0.4, 0, -0.24);
      rig.rightLeg.rotation.set(-0.68 - flail * 0.4, 0, 0.24);
      rig.leftKnee.rotation.set(1.38, 0, 0);
      rig.rightKnee.rotation.set(1.12, 0, 0);
    } else if (p < 0.72) {
      // Phase 2: Hard skid impact on ground, bouncing slightly onto back/side
      const t = seg(0.44, 0.72);
      const hop = Math.sin(t * Math.PI) * 0.09;
      rig.bodyPivot.position.y = 0.16 + hop;
      rig.bodyPivot.rotation.set(lerp(-1.32, -1.48, t) + hop * 1.4, lerp(0.28, 0.12, t), lerp(-0.18, -0.08, t));
      rig.torso.rotation.set(lerp(-0.2, 0.05, t), 0, 0);
      rig.head.rotation.set(lerp(-0.35, 0.25, t), Math.sin(t * Math.PI) * 0.35, 0);
      rig.leftArm.rotation.set(lerp(-1.4, -0.45, t), 0.25, -0.98);
      rig.rightArm.rotation.set(lerp(-1.3, -0.35, t), -0.25, 0.95);
      rig.leftElbow.rotation.set(-0.38, 0, 0);
      rig.rightElbow.rotation.set(-0.32, 0, 0);
      rig.leftLeg.rotation.set(lerp(-0.7, -0.18, t), 0, -0.2);
      rig.rightLeg.rotation.set(lerp(-0.48, -0.3, t), 0, 0.22);
      rig.leftKnee.rotation.set(lerp(1.05, 0.45, t), 0, 0);
      rig.rightKnee.rotation.set(lerp(0.85, 0.65, t), 0, 0);
    } else {
      // Phase 3: Crisp athletic recovery kip-up back onto feet
      const t = easeInOut(seg(0.72, 1.0));
      rig.bodyPivot.position.y = lerp(0.16, 0, t);
      rig.bodyPivot.rotation.set(lerp(-1.48, 0, t), lerp(0.12, 0, t), lerp(-0.08, 0, t));
      rig.torso.rotation.set(lerp(0.28 * (1 - t), 0, t), 0, 0);
      rig.head.rotation.set(lerp(0.18, 0, t), 0, 0);
      rig.leftArm.rotation.set(lerp(-1.1, 0, t), 0, lerp(-0.38, 0, t));
      rig.rightArm.rotation.set(lerp(-1.1, 0, t), 0, lerp(0.38, 0, t));
      rig.leftElbow.rotation.set(lerp(-0.85, -0.22, t), 0, 0);
      rig.rightElbow.rotation.set(lerp(-0.85, -0.22, t), 0, 0);
      rig.leftLeg.rotation.set(lerp(-0.75 * (1 - t), 0, t), 0, lerp(-0.18, 0, t));
      rig.rightLeg.rotation.set(lerp(0.35 * (1 - t), 0, t), 0, lerp(0.18, 0, t));
      rig.leftKnee.rotation.set(lerp(1.15 * (1 - t), 0, t), 0, 0);
      rig.rightKnee.rotation.set(lerp(0.85 * (1 - t), 0, t), 0, 0);
    }
    return;
  }

  if (cutsceneSkillId) {
    const p = THREE.MathUtils.clamp(cutsceneProgress, 0, 1);
    rig.weaponMount.visible = false;
    rig.torso.position.y = 0.92;
    rig.bodyPivot.position.y = -0.06;
    if (cutsceneSkillId === 'goku') {
      if (p < 0.52) {
        // Kamehameha charge: deep horse stance, twist right, hands cupped at right hip!
        const ch = Math.min(1, p / 0.35);
        rig.bodyPivot.position.y = -0.16 * ch;
        rig.bodyPivot.rotation.set(0.18 * ch, -0.58 * ch, 0);
        rig.torso.rotation.set(0.14 * ch, -0.35 * ch, 0);
        rig.head.rotation.set(-0.08 * ch, 0.72 * ch, 0);
        rig.rightArm.rotation.set(-0.65 * ch, -0.45 * ch, 0.42 * ch);
        rig.rightElbow.rotation.set(-1.35 * ch, 0, 0);
        rig.leftArm.rotation.set(-0.78 * ch, 0.85 * ch, -0.15 * ch);
        rig.leftElbow.rotation.set(-1.42 * ch, 0, 0);
        rig.leftLeg.rotation.set(-0.42 * ch, 0, -0.32 * ch);
        rig.rightLeg.rotation.set(0.32 * ch, 0, 0.32 * ch);
        rig.leftKnee.rotation.set(0.75 * ch, 0, 0);
        rig.rightKnee.rotation.set(0.45 * ch, 0, 0);
      } else {
        // KAMEHAMEHA BLAST! Both palms thrust straight forward!
        const blast = Math.min(1, (p - 0.52) / 0.16);
        const shake = Math.sin(time * 42) * 0.03;
        rig.bodyPivot.position.y = -0.14;
        rig.bodyPivot.rotation.set(0.18, 0, 0);
        rig.torso.rotation.set(0.16, 0, 0);
        rig.head.rotation.set(-0.12, 0, 0);
        rig.rightArm.rotation.set(-1.55 * blast + shake, 0.28, -0.05);
        rig.rightElbow.rotation.set(-0.1, 0, 0);
        rig.leftArm.rotation.set(-1.55 * blast - shake, -0.28, 0.05);
        rig.leftElbow.rotation.set(-0.1, 0, 0);
        rig.leftLeg.rotation.set(-0.48, 0, -0.22);
        rig.rightLeg.rotation.set(0.36, 0, 0.22);
        rig.leftKnee.rotation.set(0.8, 0, 0);
        rig.rightKnee.rotation.set(0.4, 0, 0);
      }
    } else if (cutsceneSkillId === 'naruto') {
      // Rasengan: crouched ninja stance, right hand spinning sphere forward -> explosive lunge!
      const lunge = p > 0.55 ? Math.min(1, (p - 0.55) / 0.2) : 0;
      rig.bodyPivot.position.y = -0.15;
      rig.bodyPivot.rotation.set(0.28 + lunge * 0.24, -0.22 * (1 - lunge), 0);
      rig.torso.rotation.set(0.12, 0.15 * (1 - lunge), 0);
      rig.head.rotation.set(-0.18, 0.12 * (1 - lunge), 0);
      rig.rightArm.rotation.set(-1.35 - lunge * 0.35, -0.15, 0.2);
      rig.rightElbow.rotation.set(-0.55 + lunge * 0.42, 0, 0);
      rig.leftArm.rotation.set(0.55, 0, -0.38);
      rig.leftElbow.rotation.set(-0.35, 0, 0);
      rig.leftLeg.rotation.set(-0.55 - lunge * 0.2, 0, -0.18);
      rig.rightLeg.rotation.set(0.45 + lunge * 0.2, 0, 0.18);
      rig.leftKnee.rotation.set(0.88, 0, 0);
      rig.rightKnee.rotation.set(0.52, 0, 0);
    } else if (cutsceneSkillId === 'elgato') {
      // El Gato Fury Awakening ("CLAUDEEEEEEE!!"): arched roar stance, clenched fists bursting outward!
      const blast = p > 0.4 ? Math.min(1, (p - 0.4) / 0.18) : 0;
      const shake = Math.sin(time * 48) * 0.045;
      rig.bodyPivot.position.y = -0.1 + Math.sin(p * Math.PI) * 0.14;
      rig.bodyPivot.rotation.set(-0.18 - blast * 0.12 + shake, shake, 0);
      rig.torso.rotation.set(-0.18, 0, 0);
      rig.head.rotation.set(-0.32, 0, 0);
      rig.leftArm.rotation.set(-0.38, 0.18, -0.92 - blast * 0.35 + shake);
      rig.leftElbow.rotation.set(-1.35 + blast * 0.3, 0, 0);
      rig.rightArm.rotation.set(-0.38, -0.18, 0.92 + blast * 0.35 - shake);
      rig.rightElbow.rotation.set(-1.35 + blast * 0.3, 0, 0);
      rig.leftLeg.rotation.set(-0.35, 0, -0.28);
      rig.rightLeg.rotation.set(0.28, 0, 0.28);
      rig.leftKnee.rotation.set(0.58, 0, 0);
      rig.rightKnee.rotation.set(0.45, 0, 0);
    } else {
      // Sasuke Chidori / Kakashi Raikiri: low lightning dash stance, glowing arm tucked low then thrust forward!
      const strike = p > 0.48 ? Math.min(1, (p - 0.48) / 0.18) : 0;
      rig.bodyPivot.position.y = -0.22;
      rig.bodyPivot.rotation.set(0.42, -0.35 * (1 - strike), 0);
      rig.torso.rotation.set(0.18, 0.25 * (1 - strike), 0);
      rig.head.rotation.set(-0.28, 0.18 * (1 - strike), 0);
      rig.rightArm.rotation.set(0.65 * (1 - strike) - 1.52 * strike, -0.1, 0.18);
      rig.rightElbow.rotation.set(-0.5 * (1 - strike) - 0.08, 0, 0);
      rig.leftArm.rotation.set(-0.85, 0.42, -0.25);
      rig.leftElbow.rotation.set(-0.95, 0, 0);
      rig.leftLeg.rotation.set(-0.62, 0, -0.2);
      rig.rightLeg.rotation.set(0.55, 0, 0.2);
      rig.leftKnee.rotation.set(0.95, 0, 0);
      rig.rightKnee.rotation.set(0.55, 0, 0);
    }
    return;
  }

  if (surfing) {
    // Sideways surfboard riding stance with balanced arms!
    const sway = Math.sin(time * 4.2) * 0.08;
    rig.weaponMount.visible = false;
    rig.bodyPivot.position.y = 0.04 + Math.sin(time * 6.5) * 0.025;
    rig.bodyPivot.rotation.set(0.05, 1.05, sway);
    rig.torso.position.y = 0.92;
    rig.torso.rotation.set(0.12, -0.45, -sway * 0.6);
    rig.head.rotation.set(-0.08, -0.55, 0);
    rig.leftArm.rotation.set(-0.52, 0.1, -0.95 + sway);
    rig.rightArm.rotation.set(-0.48, -0.1, 0.95 + sway);
    rig.leftElbow.rotation.set(-0.35, 0, 0);
    rig.rightElbow.rotation.set(-0.35, 0, 0);
    rig.leftLeg.rotation.set(-0.38, 0, -0.26);
    rig.rightLeg.rotation.set(0.24, 0, 0.26);
    rig.leftKnee.rotation.set(0.68, 0, 0);
    rig.rightKnee.rotation.set(0.42, 0, 0);
    return;
  }

  if (finisherWeaponId && inWater) {
    // Dedicated Underwater Execution Animation: plunge beneath surface, pin & eliminate drowning foe!
    const p = THREE.MathUtils.clamp(finisherProgress, 0, 1);
    const lerp = THREE.MathUtils.lerp;
    const smooth01 = (a: number, b: number) => {
      const t = THREE.MathUtils.clamp((p - a) / (b - a), 0, 1);
      return t * t * (3 - 2 * t);
    };
    const submerge = smooth01(0, 0.25) * (1 - smooth01(0.84, 1));
    const impact = p >= 0.56 && p < 0.78 ? Math.sin(THREE.MathUtils.clamp((p - 0.56) / 0.22, 0, 1) * Math.PI) : 0;
    const thrash = Math.sin(time * 18) * 0.08 * submerge;
    rig.weaponMount.visible = true;
    rig.torso.position.y = 0.92;
    rig.bodyPivot.position.y = lerp(0.18, -0.44, submerge) + Math.sin(p * Math.PI * 3) * 0.04;
    rig.bodyPivot.rotation.set(0.68 * submerge - 0.28 * impact, lerp(0, -0.35, smooth01(0.15, 0.5)), thrash);
    rig.torso.rotation.set(0.24 * submerge - 0.2 * impact, 0.16 * submerge, 0);
    rig.head.rotation.set(0.32 * submerge, -0.1, 0);
    if (finisherWeaponId === 'katana') {
      const slash = smooth01(0.26, 0.72);
      rig.rightArm.rotation.set(lerp(-2.35, -0.42, slash), -0.3, lerp(0.45, -0.5, slash));
      rig.rightElbow.rotation.set(-0.55, 0, 0);
      rig.leftArm.rotation.set(-1.35 * submerge, 0.48, -0.25);
      rig.leftElbow.rotation.set(-0.62, 0, 0);
    } else {
      rig.rightArm.rotation.set(-1.05 - impact * 0.65, -0.14, 0.16);
      rig.rightElbow.rotation.set(-0.35 - impact * 0.45, 0, 0);
      rig.leftArm.rotation.set(-1.12 - impact * 0.35, 0.44, -0.18);
      rig.leftElbow.rotation.set(-0.48, 0, 0);
    }
    // Underwater stabilizing frog-kick legs
    const kick = Math.sin(time * 10);
    rig.leftLeg.rotation.set(-0.45 + kick * 0.38, 0, -0.18);
    rig.rightLeg.rotation.set(-0.45 - kick * 0.38, 0, 0.18);
    rig.leftKnee.rotation.set(0.68 + Math.max(0, -kick) * 0.4, 0, 0);
    rig.rightKnee.rotation.set(0.68 + Math.max(0, kick) * 0.4, 0, 0);
    return;
  }

  if (downed && (inWater || swimming)) {
    // Floating / Drowning knockdown struggle at the water surface ("boiar se afogando")
    rig.weaponMount.visible = false;
    const flail = time * 6.8;
    const gasp = Math.sin(time * 4.4);
    const bob = Math.sin(time * 3.6);
    rig.bodyPivot.position.y = 0.28 + bob * 0.085;
    // Semi-reclined bobbing posture struggling to keep face above waves
    rig.bodyPivot.rotation.set(-0.78 + gasp * 0.16, Math.sin(time * 2.1) * 0.22, Math.sin(flail * 0.65) * 0.22);
    rig.torso.position.y = 0.92;
    rig.torso.rotation.set(-0.14 + gasp * 0.1, Math.sin(flail * 0.5) * 0.18, Math.cos(flail * 0.5) * 0.12);
    // Head tilted upward gasping for air
    rig.head.rotation.set(0.68 + gasp * 0.18, Math.sin(time * 3.1) * 0.34, Math.sin(flail * 0.7) * 0.1);
    // Desperate splashing / flailing arms trying to float
    rig.leftArm.rotation.set(-1.75 + Math.sin(flail) * 0.85, 0.22, -0.75 - Math.cos(flail) * 0.45);
    rig.rightArm.rotation.set(-1.75 - Math.sin(flail + 0.9) * 0.85, -0.22, 0.75 + Math.cos(flail + 0.9) * 0.45);
    rig.leftElbow.rotation.set(-0.55 - Math.max(0, Math.sin(flail)) * 0.65, 0, 0);
    rig.rightElbow.rotation.set(-0.55 - Math.max(0, -Math.sin(flail + 0.9)) * 0.65, 0, 0);
    // Treading/kicking legs underwater
    rig.leftLeg.rotation.set(-0.32 + Math.sin(flail * 1.15) * 0.48, 0, -0.16);
    rig.rightLeg.rotation.set(-0.32 - Math.sin(flail * 1.15) * 0.48, 0, 0.16);
    rig.leftKnee.rotation.set(0.55 + Math.max(0, -Math.sin(flail * 1.15)) * 0.5, 0, 0);
    rig.rightKnee.rotation.set(0.55 + Math.max(0, Math.sin(flail * 1.15)) * 0.5, 0, 0);
    return;
  }

  if (swimming) {
    if (aiming && hasWeapon) {
      // Player tries to aim/shoot from water: braces upright treading water so weapon clears the surface!
      const tread = time * 5.8;
      const clampedPitch = THREE.MathUtils.clamp(aimPitch, -0.85, 0.85);
      rig.weaponMount.visible = true;
      rig.bodyPivot.position.y = 0.28 + Math.sin(time * 3.2) * 0.04;
      rig.bodyPivot.rotation.set(0.08, 0, Math.sin(tread * 0.5) * 0.04);
      rig.torso.position.y = 0.92;
      rig.torso.rotation.set(THREE.MathUtils.clamp(-clampedPitch * 0.25, -0.25, 0.25), 0.12, 0);
      rig.head.rotation.set(THREE.MathUtils.clamp(-clampedPitch * 0.45, -0.35, 0.35), headLookYaw * 0.5, 0);
      rig.leftArm.rotation.set(-1.35 - clampedPitch * 0.65 - recoil * 0.18, 0.48, -0.12);
      rig.leftElbow.rotation.set(-0.42, 0, 0);
      rig.rightArm.rotation.set(-1.38 - clampedPitch * 0.72 - recoil * 0.36, -0.12, 0.08);
      rig.rightElbow.rotation.set(-0.22 - recoil * 0.18, 0, 0);
      rig.leftLeg.rotation.set(-0.25 + Math.sin(tread) * 0.42, 0, -0.15);
      rig.rightLeg.rotation.set(-0.25 - Math.sin(tread) * 0.42, 0, 0.15);
      rig.leftKnee.rotation.set(0.58 + Math.max(0, -Math.sin(tread)) * 0.4, 0, 0);
      rig.rightKnee.rotation.set(0.58 + Math.max(0, Math.sin(tread)) * 0.4, 0, 0);
      return;
    }

    // Freestyle/breaststroke swimming animation at water surface
    const strokeSpeed = speed > 0.8 ? 7.2 : 2.6;
    const sp = time * strokeSpeed;
    const activeStroke = speed > 0.8 ? 1 : 0.25;
    rig.weaponMount.visible = false;
    rig.bodyPivot.position.y = 0.45 + Math.sin(time * 3.2) * 0.04;
    rig.bodyPivot.rotation.set(1.32 - 0.18 * (1 - activeStroke), 0, Math.sin(sp) * 0.16 * activeStroke);
    rig.torso.position.y = 0.92;
    rig.torso.rotation.set(0, Math.sin(sp) * 0.2 * activeStroke, 0);
    rig.head.rotation.set(-1.12, 0, 0);
    rig.leftArm.rotation.set(-2.2 + Math.sin(sp) * 1.1 * activeStroke, 0.15, -0.32 - Math.cos(sp) * 0.28 * activeStroke);
    rig.rightArm.rotation.set(-2.2 - Math.sin(sp) * 1.1 * activeStroke, -0.15, 0.32 + Math.cos(sp) * 0.28 * activeStroke);
    rig.leftElbow.rotation.set(-0.4 - Math.max(0, Math.cos(sp)) * 0.7 * activeStroke, 0, 0);
    rig.rightElbow.rotation.set(-0.4 - Math.max(0, -Math.cos(sp)) * 0.7 * activeStroke, 0, 0);
    rig.leftLeg.rotation.set(Math.sin(sp * 1.5) * 0.34, 0, -0.1);
    rig.rightLeg.rotation.set(-Math.sin(sp * 1.5) * 0.34, 0, 0.1);
    rig.leftKnee.rotation.set(0.26 + Math.max(0, -Math.sin(sp * 1.5)) * 0.3, 0, 0);
    rig.rightKnee.rotation.set(0.26 + Math.max(0, Math.sin(sp * 1.5)) * 0.3, 0, 0);
    return;
  }

  if (finisherWeaponId) {
    const p = THREE.MathUtils.clamp(finisherProgress, 0, 1);
    const lerp = THREE.MathUtils.lerp;
    const clamp01 = (a: number, b: number) => THREE.MathUtils.clamp((p - a) / (b - a), 0, 1);
    const smooth01 = (a: number, b: number) => {
      const t = clamp01(a, b);
      return t * t * (3 - 2 * t);
    };

    rig.weaponMount.visible = true;
    rig.torso.position.y = 0.92;

    if (finisherWeaponId === 'katana') {
      // Samurai execution: low stance windup -> wide cross slash -> overhead reverse-grip plunge -> blade flick
      if (p < 0.28) {
        const u = smooth01(0, 0.28);
        rig.bodyPivot.position.y = lerp(0, -0.18, u);
        rig.bodyPivot.rotation.set(lerp(0, 0.14, u), lerp(0, -0.82, u), 0);
        rig.torso.rotation.set(lerp(0, -0.08, u), lerp(0, -0.25, u), 0);
        rig.head.rotation.set(lerp(0, 0.34, u), lerp(0, 0.55, u), 0);
        rig.rightArm.rotation.set(lerp(-0.9, -2.58, u), lerp(0, -0.34, u), lerp(0.1, 0.52, u));
        rig.rightElbow.rotation.set(lerp(-0.4, -0.95, u), 0, 0);
        rig.leftArm.rotation.set(lerp(-0.3, -2.15, u), lerp(0, 0.56, u), lerp(-0.1, -0.14, u));
        rig.leftElbow.rotation.set(lerp(-0.4, -0.82, u), 0, 0);
        rig.leftLeg.rotation.set(lerp(0, -0.58, u), 0, -0.16);
        rig.rightLeg.rotation.set(lerp(0, 0.38, u), 0, 0.18);
        rig.leftKnee.rotation.set(lerp(0.1, 0.96, u), 0, 0);
        rig.rightKnee.rotation.set(lerp(0.1, 0.48, u), 0, 0);
      } else if (p < 0.54) {
        const u = smooth01(0.28, 0.54);
        rig.bodyPivot.position.y = lerp(-0.18, -0.24, u);
        rig.bodyPivot.rotation.set(lerp(0.14, 0.38, u), lerp(-0.82, 0.78, u), 0);
        rig.torso.rotation.set(0.12, lerp(-0.25, 0.32, u), lerp(-0.08, 0.14, u));
        rig.head.rotation.set(0.46, lerp(0.55, -0.36, u), 0);
        rig.rightArm.rotation.set(lerp(-2.58, -0.58, u), lerp(-0.34, 0.42, u), lerp(0.52, -0.56, u));
        rig.rightElbow.rotation.set(lerp(-0.95, -0.22, u), 0, 0);
        rig.leftArm.rotation.set(lerp(-2.15, -0.68, u), lerp(0.56, 0.65, u), -0.18);
        rig.leftElbow.rotation.set(lerp(-0.82, -0.42, u), 0, 0);
        rig.leftLeg.rotation.set(-0.66, 0, -0.18);
        rig.rightLeg.rotation.set(0.46, 0, 0.18);
        rig.leftKnee.rotation.set(1.06, 0, 0);
        rig.rightKnee.rotation.set(0.58, 0, 0);
      } else if (p < 0.76) {
        const u = smooth01(0.54, 0.76);
        const raise = u < 0.45 ? u / 0.45 : 1 - (u - 0.45) / 0.55;
        rig.bodyPivot.position.y = lerp(-0.24, -0.32, smooth01(0.6, 0.76));
        rig.bodyPivot.rotation.set(lerp(0.18, 0.52, clamp01(0.62, 0.76)), lerp(0.78, 0.08, u), 0);
        rig.torso.rotation.set(lerp(-0.12, 0.24, clamp01(0.62, 0.76)), 0, 0);
        rig.head.rotation.set(lerp(0.28, 0.62, clamp01(0.62, 0.76)), -0.04, 0);
        rig.rightArm.rotation.set(lerp(-0.62, -2.75, raise), 0.14, 0.08);
        rig.rightElbow.rotation.set(lerp(-0.24, -0.65, raise), 0, 0);
        rig.leftArm.rotation.set(lerp(-0.72, -2.65, raise), 0.36, -0.12);
        rig.leftElbow.rotation.set(lerp(-0.35, -0.72, raise), 0, 0);
        rig.leftLeg.rotation.set(-0.74, 0, -0.16);
        rig.rightLeg.rotation.set(0.54, 0, 0.16);
        rig.leftKnee.rotation.set(1.22, 0, 0);
        rig.rightKnee.rotation.set(0.84, 0, 0);
      } else {
        const u = smooth01(0.76, 1);
        const flick = Math.sin(u * Math.PI);
        rig.bodyPivot.position.y = lerp(-0.32, 0, u);
        rig.bodyPivot.rotation.set(lerp(0.52, 0.05, u), lerp(0.08, -0.18 * flick, u), 0);
        rig.torso.rotation.set(lerp(0.24, 0, u), 0, 0);
        rig.head.rotation.set(lerp(0.62, 0.15, u), 0, 0);
        rig.rightArm.rotation.set(lerp(-0.64, -0.95, u), 0.14, lerp(0.08, 0.75 * flick + 0.12, u));
        rig.rightElbow.rotation.set(lerp(-0.24, -0.45, u), 0, 0);
        rig.leftArm.rotation.set(lerp(-0.74, -0.25, u), lerp(0.36, 0, u), -0.15);
        rig.leftElbow.rotation.set(-0.4, 0, 0);
        rig.leftLeg.rotation.set(lerp(-0.74, -0.06, u), 0, -0.12);
        rig.rightLeg.rotation.set(lerp(0.54, 0.06, u), 0, 0.12);
        rig.leftKnee.rotation.set(lerp(1.22, 0.14, u), 0, 0);
        rig.rightKnee.rotation.set(lerp(0.84, 0.14, u), 0, 0);
      }
      return;
    }

    if (finisherWeaponId === 'm1887') {
      // Heavy Shotgun: pump-action rack -> knee-drop barrel press -> explosive heavy kick recoil -> lower
      const pump = p < 0.34 ? Math.sin(clamp01(0.08, 0.32) * Math.PI) : 0;
      const blast = p >= 0.62 && p < 0.84 ? Math.sin(clamp01(0.62, 0.84) * Math.PI) : 0;
      const stand = clamp01(0.84, 1);
      const drop = smooth01(0.2, 0.55) * (1 - stand);
      rig.bodyPivot.position.y = -0.22 * drop;
      rig.bodyPivot.rotation.set(0.32 * drop - 0.36 * blast, lerp(0.24, -0.28 * blast, clamp01(0.55, 0.8)), 0);
      rig.torso.rotation.set(-0.22 * blast, 0.14 * drop, 0);
      rig.head.rotation.set(0.45 * drop - 0.25 * blast, -0.12, 0);
      rig.rightArm.rotation.set(
        lerp(-0.88, -0.78, drop) - 0.78 * blast,
        -0.14,
        0.16 + 0.18 * blast
      );
      rig.rightElbow.rotation.set(-0.36 - 0.55 * blast, 0, 0);
      rig.leftArm.rotation.set(lerp(-1.02, -0.88, drop) - 0.45 * blast, 0.48, -0.14);
      rig.leftElbow.rotation.set(-0.42 - 0.72 * pump - 0.35 * blast, 0, 0);
      rig.leftLeg.rotation.set(-0.56 * drop, 0, -0.16);
      rig.rightLeg.rotation.set(0.42 * drop, 0, 0.16);
      rig.leftKnee.rotation.set(0.12 + 0.92 * drop, 0, 0);
      rig.rightKnee.rotation.set(0.12 + 0.58 * drop, 0, 0);
      return;
    }

    if (finisherWeaponId === 'mp40' || finisherWeaponId === 'ump') {
      // SMG CQB: sideways tactical lean + angled rapid sweeping execution burst
      const aimIn = smooth01(0, 0.26);
      const standOut = smooth01(0.8, 1);
      const active = aimIn * (1 - standOut);
      const firing = p >= 0.28 && p <= 0.76 ? 1 : 0;
      const sweep = firing ? Math.sin((p - 0.28) * 14) * 0.24 : 0;
      const jitter = firing ? Math.sin((p - 0.28) * 58) * 0.1 : 0;
      rig.bodyPivot.position.y = -0.16 * active;
      rig.bodyPivot.rotation.set(0.36 * active, 0.46 * active + sweep * 0.35, -0.08 * active);
      rig.torso.rotation.set(0.08 * active - Math.abs(jitter) * 0.4, sweep * 0.4, 0);
      rig.head.rotation.set(0.48 * active, -0.34 * active, -0.12 * active);
      rig.rightArm.rotation.set(-0.78 * active - 0.9 * (1 - active) - jitter, -0.22 + sweep, 0.28 * active);
      rig.rightElbow.rotation.set(-0.42 - Math.abs(jitter), 0, 0);
      rig.leftArm.rotation.set(-0.88 * active - 0.2 * (1 - active), 0.52 * active, -0.14);
      rig.leftElbow.rotation.set(-0.52 * active - 0.3, 0, 0);
      rig.leftLeg.rotation.set(-0.48 * active, 0, -0.18);
      rig.rightLeg.rotation.set(0.34 * active, 0, 0.18);
      rig.leftKnee.rotation.set(0.12 + 0.78 * active, 0, 0);
      rig.rightKnee.rotation.set(0.12 + 0.44 * active, 0, 0);
      return;
    }

    if (finisherWeaponId === 'awm') {
      // Sniper: towering barrel press onto victim -> tense hold -> thunderous blast kick -> bolt-action cycle
      const press = smooth01(0, 0.34) * (1 - smooth01(0.86, 1));
      const kick = p >= 0.62 && p < 0.78 ? Math.sin(clamp01(0.62, 0.78) * Math.PI) : 0;
      const bolt = p >= 0.78 && p < 0.96 ? Math.sin(clamp01(0.78, 0.96) * Math.PI) : 0;
      rig.bodyPivot.position.y = -0.14 * press;
      rig.bodyPivot.rotation.set(0.28 * press - 0.28 * kick, -0.18 * press + 0.25 * bolt, 0);
      rig.torso.rotation.set(-0.18 * kick, 0.18 * bolt, 0);
      rig.head.rotation.set(0.52 * press - 0.2 * kick, 0.08 * press, 0);
      rig.rightArm.rotation.set(-0.78 * press - 0.92 * (1 - press) - 0.72 * kick - 0.25 * bolt, -0.16, 0.16 + 0.3 * bolt);
      rig.rightElbow.rotation.set(-0.32 - 0.45 * kick - 0.92 * bolt, 0, 0);
      rig.leftArm.rotation.set(-0.86 * press - 0.2 * (1 - press) - 0.3 * kick, 0.46, -0.16);
      rig.leftElbow.rotation.set(-0.46, 0, 0);
      rig.leftLeg.rotation.set(-0.42 * press, 0, -0.14);
      rig.rightLeg.rotation.set(0.32 * press, 0, 0.14);
      rig.leftKnee.rotation.set(0.1 + 0.68 * press, 0, 0);
      rig.rightKnee.rotation.set(0.1 + 0.42 * press, 0, 0);
      return;
    }

    if (finisherWeaponId === 'desert' || finisherWeaponId === 'g18') {
      // Pistol: cool one-handed execution! Left hand behind back/hip, right arm long downward point-blank shot(s)
      const pose = smooth01(0, 0.3) * (1 - smooth01(0.84, 1));
      const shotKick =
        finisherWeaponId === 'desert'
          ? p >= 0.6 && p < 0.82
            ? Math.sin(clamp01(0.6, 0.82) * Math.PI) * 0.82
            : 0
          : p >= 0.52 && p < 0.78
          ? Math.max(0, Math.sin((p - 0.52) * 38)) * 0.42
          : 0;
      rig.bodyPivot.position.y = -0.1 * pose;
      rig.bodyPivot.rotation.set(0.2 * pose - shotKick * 0.18, 0.42 * pose, 0);
      rig.torso.rotation.set(-shotKick * 0.14, 0.16 * pose, 0);
      rig.head.rotation.set(0.46 * pose - shotKick * 0.15, -0.34 * pose, -0.18 * pose);
      rig.rightArm.rotation.set(-0.82 * pose - 0.88 * (1 - pose) - shotKick, 0.08, 0.08);
      rig.rightElbow.rotation.set(-0.08 - shotKick * 0.32, 0, 0);
      // Left hand held casually behind hip
      rig.leftArm.rotation.set(0.34 * pose - 0.18 * (1 - pose), 0, -0.22);
      rig.leftElbow.rotation.set(-0.92 * pose - 0.3 * (1 - pose), 0, 0);
      rig.leftLeg.rotation.set(-0.28 * pose, 0, -0.12);
      rig.rightLeg.rotation.set(0.24 * pose, 0, 0.12);
      rig.leftKnee.rotation.set(0.1 + 0.46 * pose, 0, 0);
      rig.rightKnee.rotation.set(0.1 + 0.24 * pose, 0, 0);
      return;
    }

    // Assault Rifles (m4a1, scar, ak47, groza): aggressive rifle-butt smash -> point-blank double tap!
    if (p < 0.34) {
      const smash = Math.sin(clamp01(0, 0.34) * Math.PI);
      const u = smooth01(0, 0.34);
      rig.bodyPivot.position.y = -0.22 * u;
      rig.bodyPivot.rotation.set(0.42 * smash, lerp(-0.55, 0.48, u), 0);
      rig.torso.rotation.set(0.18 * smash, lerp(-0.2, 0.25, u), 0);
      rig.head.rotation.set(0.44 * u, lerp(0.3, -0.2, u), 0);
      rig.rightArm.rotation.set(lerp(-1.25, -0.58, u), 0.24, -0.12);
      rig.rightElbow.rotation.set(-0.65, 0, 0);
      rig.leftArm.rotation.set(lerp(-1.35, -0.68, u), 0.56, -0.12);
      rig.leftElbow.rotation.set(-0.72, 0, 0);
      rig.leftLeg.rotation.set(-0.58 * u, 0, -0.16);
      rig.rightLeg.rotation.set(0.42 * u, 0, 0.16);
      rig.leftKnee.rotation.set(0.1 + 0.96 * u, 0, 0);
      rig.rightKnee.rotation.set(0.1 + 0.58 * u, 0, 0);
    } else {
      const stand = smooth01(0.82, 1);
      const hold = 1 - stand;
      const tap1 = p >= 0.52 && p < 0.64 ? Math.sin(clamp01(0.52, 0.64) * Math.PI) : 0;
      const tap2 = p >= 0.66 && p < 0.78 ? Math.sin(clamp01(0.66, 0.78) * Math.PI) : 0;
      const kick = tap1 * 0.32 + tap2 * 0.38;
      rig.bodyPivot.position.y = -0.2 * hold;
      rig.bodyPivot.rotation.set(0.32 * hold - kick * 0.22, 0.12 * hold, 0);
      rig.torso.rotation.set(-kick * 0.18, 0, 0);
      rig.head.rotation.set(0.52 * hold - kick * 0.15, -0.06, 0);
      rig.rightArm.rotation.set(-0.84 * hold - 0.9 * stand - kick, -0.12, 0.1);
      rig.rightElbow.rotation.set(-0.34 - kick * 0.4, 0, 0);
      rig.leftArm.rotation.set(-0.92 * hold - 0.2 * stand - kick * 0.5, 0.5, -0.14);
      rig.leftElbow.rotation.set(-0.46, 0, 0);
      rig.leftLeg.rotation.set(-0.56 * hold, 0, -0.16);
      rig.rightLeg.rotation.set(0.4 * hold, 0, 0.16);
      rig.leftKnee.rotation.set(0.1 + 0.9 * hold, 0, 0);
      rig.rightKnee.rotation.set(0.1 + 0.54 * hold, 0, 0);
    }
    return;
  }

  if (downed) {
    rig.weaponMount.visible = false;
    const isCrawling = speed > 0.2;
    const targetMove = isCrawling ? Math.min(1, speed / 2.6) : 0;
    st.moveBlend = THREE.MathUtils.lerp(st.moveBlend, targetMove, 1 - Math.exp(-12 * dt));
    st.proneBlend = THREE.MathUtils.lerp(st.proneBlend, 1, 1 - Math.exp(-14 * dt));
    st.crawlPhase = (st.crawlPhase + dt * (isCrawling ? 7.2 : 1.6)) % (Math.PI * 2);

    const cp = st.crawlPhase;
    const crawlSin = Math.sin(cp);
    const crawlCos = Math.cos(cp);
    const cw = st.moveBlend;

    // Exact hands-and-knees ("de quatro") crawl pose: horizontal back, palms and knees resting at ground level (y ~ 0.04m)
    const baseHeight = rig.fbxRig ? 0.46 : 0.4;
    rig.bodyPivot.position.y = baseHeight + Math.abs(crawlSin) * 0.03 * cw;
    rig.bodyPivot.rotation.x = 1.44 + Math.sin(time * 2.2) * 0.025 * (1 - cw);
    rig.torso.position.y = 0.92;
    rig.torso.rotation.x = 0.04;
    rig.torso.rotation.y = -crawlSin * 0.19 * cw;
    rig.torso.rotation.z = crawlSin * 0.14 * cw;

    rig.head.rotation.set(
      -1.18 + Math.sin(time * 2.2) * 0.05,
      Math.sin(time * 1.45) * 0.26 * (1 - cw * 0.45) + crawlSin * 0.12 * cw,
      -crawlSin * 0.08 * cw
    );

    // Alternating palms supporting body on the ground
    rig.leftArm.rotation.set(-1.44 + crawlSin * 0.56 * cw, 0.12, -0.16);
    rig.rightArm.rotation.set(-1.44 - crawlSin * 0.56 * cw, -0.12, 0.16);
    rig.leftElbow.rotation.set(-0.16 - Math.max(0, crawlCos) * 0.48 * cw, 0, 0);
    rig.rightElbow.rotation.set(-0.16 - Math.max(0, -crawlCos) * 0.48 * cw, 0, 0);

    // Thighs vertical to knees on the ground, shins & boots extending backward along the floor
    rig.leftLeg.rotation.set(-1.42 - crawlSin * 0.42 * cw, 0, -0.14);
    rig.rightLeg.rotation.set(-1.42 + crawlSin * 0.42 * cw, 0, 0.14);
    rig.leftKnee.rotation.set(1.44 - Math.max(0, -crawlCos) * 0.34 * cw, 0, 0);
    rig.rightKnee.rotation.set(1.44 - Math.max(0, crawlCos) * 0.34 * cw, 0, 0);
    return;
  }

  if (skydiving) {
    const flutter = Math.sin(time * 16) * 0.08;
    const kick = Math.sin(time * 9.5) * 0.07;
    rig.bodyPivot.rotation.set(1.16 + Math.sin(time * 3.2) * 0.04, 0, Math.sin(time * 2.4) * 0.05);
    rig.bodyPivot.position.y = 0.6 + Math.sin(time * 5.2) * 0.04;
    rig.torso.rotation.set(-0.08, 0, Math.sin(time * 4.5) * 0.04);
    rig.head.rotation.set(-0.56 + Math.sin(time * 3.6) * 0.04, Math.sin(time * 1.4) * 0.14, 0);
    rig.leftArm.rotation.set(-0.48 + flutter, 0.18, -0.96 - flutter * 0.5);
    rig.rightArm.rotation.set(-0.48 - flutter, -0.18, 0.96 + flutter * 0.5);
    rig.leftElbow.rotation.set(-0.52 - flutter * 0.5, 0, 0);
    rig.rightElbow.rotation.set(-0.52 + flutter * 0.5, 0, 0);
    rig.leftLeg.rotation.set(0.28 + kick, 0, -0.22);
    rig.rightLeg.rotation.set(0.28 - kick, 0, 0.22);
    rig.leftKnee.rotation.set(0.52 + Math.abs(kick) * 0.6, 0, 0);
    rig.rightKnee.rotation.set(0.52 + Math.abs(kick) * 0.6, 0, 0);
    return;
  }

  if (parachuting) {
    const swayZ = Math.sin(time * 2.3) * 0.06;
    const swayX = Math.sin(time * 1.7) * 0.04;
    rig.bodyPivot.rotation.set(0.14 + swayX, 0, swayZ);
    rig.bodyPivot.position.y = 0;
    rig.torso.rotation.set(-0.05, 0, swayZ * 0.45);
    rig.head.rotation.set(0.14, Math.sin(time * 1.1) * 0.22, -swayZ * 0.4);
    // Arms grip steering risers overhead with realistic slight brake tug motion
    const riserTug = Math.sin(time * 2.8) * 0.08;
    rig.leftArm.rotation.set(-2.36 + riserTug, 0.12, -0.34);
    rig.rightArm.rotation.set(-2.36 - riserTug, -0.12, 0.34);
    rig.leftElbow.rotation.set(-0.42 - riserTug * 0.4, 0, 0);
    rig.rightElbow.rotation.set(-0.42 + riserTug * 0.4, 0, 0);
    rig.leftLeg.rotation.set(0.18 + Math.sin(time * 3.4) * 0.11, 0, -0.06);
    rig.rightLeg.rotation.set(-0.12 - Math.sin(time * 3.4) * 0.11, 0, 0.06);
    rig.leftKnee.rotation.set(0.36 + Math.max(0, Math.sin(time * 3.4)) * 0.18, 0, 0);
    rig.rightKnee.rotation.set(0.42 + Math.max(0, -Math.sin(time * 3.4)) * 0.18, 0, 0);
    // Gentle aerodynamic canopy inflation & pendulum sway
    rig.parachute.rotation.z = Math.sin(time * 2.1) * 0.055;
    rig.parachute.rotation.x = Math.cos(time * 1.8) * 0.035;
    return;
  }

  if (seated) {
    if (isMotorcycle) {
      const wPitch = Math.max(0, wheeliePitch);
      const isWheelie = wPitch > 0.08;
      // Lowered saddle straddle pose so rider stays firmly seated on moto saddle even in deep wheelie
      rig.bodyPivot.position.y = -0.34;
      rig.bodyPivot.rotation.x = isDriver ? 0.18 - wPitch * 0.12 : 0.12 - wPitch * 0.1;
      rig.torso.position.y = 0.9;
      // Rider leans back slightly & counter-balances chest/head forward during "grau"
      rig.torso.rotation.x = isWheelie ? wPitch * 0.22 : 0.08;
      rig.head.rotation.set(isWheelie ? wPitch * 0.32 : -0.08, 0, 0);
      rig.leftLeg.rotation.set(-1.14, 0.14, -0.22);
      rig.rightLeg.rotation.set(-1.14, -0.14, 0.22);
      rig.leftKnee.rotation.set(1.38, 0, 0);
      rig.rightKnee.rotation.set(1.38, 0, 0);
      if (isDriver) {
        rig.weaponMount.visible = false;
        const steerWave = Math.sin(time * 1.4) * 0.035;
        const armReach = -1.26 - (isWheelie ? wPitch * 0.24 : 0);
        rig.leftArm.rotation.set(armReach, 0.18, -0.14 + steerWave);
        rig.rightArm.rotation.set(armReach, -0.18, 0.14 + steerWave);
        rig.leftElbow.rotation.set(-0.34 + (isWheelie ? 0.16 : 0), 0, 0);
        rig.rightElbow.rotation.set(-0.34 + (isWheelie ? 0.16 : 0), 0, 0);
      } else if (aiming) {
        rig.weaponMount.visible = hasWeapon;
        rig.leftArm.rotation.set(-1.16, 0.48, -0.14);
        rig.leftElbow.rotation.set(-0.4, 0, 0);
        rig.rightArm.rotation.set(-1.26 - recoil * 0.34, -0.14, 0.08);
        rig.rightElbow.rotation.set(-0.24 - recoil * 0.18, 0, 0);
      } else {
        rig.weaponMount.visible = hasWeapon;
        rig.leftArm.rotation.set(-0.95, 0.14, -0.18);
        rig.leftElbow.rotation.set(-0.58, 0, 0);
        rig.rightArm.rotation.set(-0.95, -0.14, 0.18);
        rig.rightElbow.rotation.set(-0.58, 0, 0);
      }
      return;
    }

    rig.bodyPivot.position.y = -0.22;
    rig.bodyPivot.rotation.x = isDriver ? 0.08 : 0.04;
    rig.torso.position.y = 0.9;
    rig.torso.rotation.x = 0;
    rig.leftLeg.rotation.set(-1.45, 0, -0.08);
    rig.rightLeg.rotation.set(-1.45, 0, 0.08);
    rig.leftKnee.rotation.set(1.45, 0, 0);
    rig.rightKnee.rotation.set(1.45, 0, 0);
    if (isDriver) {
      rig.weaponMount.visible = false;
      const steerWave = Math.sin(time * 1.4) * 0.04;
      rig.leftArm.rotation.set(-1.18, 0.24, -0.1 + steerWave);
      rig.rightArm.rotation.set(-1.18, -0.24, 0.1 + steerWave);
      rig.leftElbow.rotation.set(-0.48, 0, 0);
      rig.rightElbow.rotation.set(-0.48, 0, 0);
    } else if (aiming) {
      rig.weaponMount.visible = hasWeapon;
      rig.leftArm.rotation.set(-1.16, 0.48, -0.14);
      rig.leftElbow.rotation.set(-0.4, 0, 0);
      rig.rightArm.rotation.set(-1.26 - recoil * 0.34, -0.14, 0.08);
      rig.rightElbow.rotation.set(-0.24 - recoil * 0.18, 0, 0);
    } else {
      rig.weaponMount.visible = hasWeapon;
      rig.leftArm.rotation.set(-0.52, 0.14, -0.14);
      rig.leftElbow.rotation.set(-0.72, 0, 0);
      rig.rightArm.rotation.set(-0.74 - recoil * 0.22, -0.1, 0.1);
      rig.rightElbow.rotation.set(-0.54, 0, 0);
    }
    return;
  }

  // Emote Choreography (takes over idle/stand pose when active)
  if (emoteId && speed < 0.8) {
    const t = Math.max(0, emoteTime);
    const intro = Math.min(1, t / 0.16);
    rig.weaponMount.visible = false;
    rig.bodyPivot.rotation.x = 0;
    rig.bodyPivot.position.y = 0;
    rig.torso.rotation.x = 0;
    rig.leftElbow.rotation.set(0, 0, 0);
    rig.rightElbow.rotation.set(0, 0, 0);
    rig.leftKnee.rotation.set(0, 0, 0);
    rig.rightKnee.rotation.set(0, 0, 0);

    if (emoteId === 'festa_estelar') {
      const cyc = t % 4.5;
      if (cyc < 0.36) {
        // Energetic squat anticipation crouch
        const u = cyc / 0.36;
        rig.bodyPivot.position.y = -0.22 * u;
        rig.bodyPivot.rotation.x = 0.22 * u;
        rig.torso.position.y = 0.9;
        rig.leftArm.rotation.set(0.55 * u, 0, -0.35 * u);
        rig.rightArm.rotation.set(0.55 * u, 0, 0.35 * u);
        rig.leftElbow.rotation.x = -0.6 * u;
        rig.rightElbow.rotation.x = -0.6 * u;
        rig.leftLeg.rotation.set(-0.46 * u, 0, -0.14);
        rig.rightLeg.rotation.set(-0.46 * u, 0, 0.14);
        rig.leftKnee.rotation.x = 0.92 * u;
        rig.rightKnee.rotation.x = 0.92 * u;
        rig.head.rotation.x = -0.18 * u;
      } else if (cyc < 1.25) {
        // Explosive spinning victory jump with wide V-pose arms
        const u = (cyc - 0.36) / 0.89;
        const arc = Math.sin(u * Math.PI);
        rig.bodyPivot.position.y = arc * 0.72;
        rig.bodyPivot.rotation.y = u * Math.PI * 2;
        rig.bodyPivot.rotation.x = -0.14 * arc;
        rig.torso.position.y = 0.95;
        rig.leftArm.rotation.set(-2.65, 0.12, -0.62 - Math.sin(u * Math.PI * 2) * 0.16);
        rig.rightArm.rotation.set(-2.65, -0.12, 0.62 + Math.sin(u * Math.PI * 2) * 0.16);
        rig.leftElbow.rotation.x = -0.18;
        rig.rightElbow.rotation.x = -0.18;
        rig.leftLeg.rotation.set(-0.28 * arc, 0, -0.2 * arc);
        rig.rightLeg.rotation.set(0.22 * arc, 0, 0.2 * arc);
        rig.leftKnee.rotation.x = 0.75 * arc;
        rig.rightKnee.rotation.x = 0.45 * arc;
        rig.head.rotation.x = -0.2 * arc;
      } else if (cyc < 3.1) {
        // High-energy alternating fist pumps, hip sway & joyous bounce
        const gt = cyc - 1.25;
        const beat = gt * 9.0;
        const bounce = Math.abs(Math.sin(beat));
        const sway = Math.sin(gt * 4.5);
        const pumpSide = Math.sin(gt * 4.5) >= 0 ? 1 : -1;
        rig.bodyPivot.position.y = bounce * 0.19;
        rig.bodyPivot.rotation.y = sway * 0.42;
        rig.torso.position.y = 0.93 + bounce * 0.04;
        rig.torso.rotation.z = sway * 0.2;
        rig.torso.rotation.x = -0.05 + Math.cos(beat) * 0.06;
        if (pumpSide > 0) {
          rig.rightArm.rotation.set(-2.85 + Math.sin(beat) * 0.22, -0.18, 0.44);
          rig.rightElbow.rotation.x = -0.15 - bounce * 0.25;
          rig.leftArm.rotation.set(-1.35 + Math.cos(beat) * 0.28, 0.35, -0.45);
          rig.leftElbow.rotation.x = -1.05;
        } else {
          rig.leftArm.rotation.set(-2.85 + Math.sin(beat) * 0.22, 0.18, -0.44);
          rig.leftElbow.rotation.x = -0.15 - bounce * 0.25;
          rig.rightArm.rotation.set(-1.35 + Math.cos(beat) * 0.28, -0.35, 0.45);
          rig.rightElbow.rotation.x = -1.05;
        }
        rig.leftLeg.rotation.set(Math.sin(beat) * 0.32, 0, -0.16);
        rig.rightLeg.rotation.set(-Math.sin(beat) * 0.32, 0, 0.16);
        rig.leftKnee.rotation.x = 0.18 + Math.max(0, -Math.sin(beat)) * 0.56;
        rig.rightKnee.rotation.x = 0.18 + Math.max(0, Math.sin(beat)) * 0.56;
        rig.head.rotation.x = Math.sin(beat) * 0.14 - 0.06;
        rig.head.rotation.z = -sway * 0.22;
      } else {
        // Overhead celebratory double-clap flourish + triumphant pose
        const ft = cyc - 3.1;
        const clap = Math.abs(Math.sin(ft * 10.5));
        const bounce = Math.abs(Math.sin(ft * 5.25));
        const finishEase = Math.min(1, ft / 0.25);
        rig.bodyPivot.position.y = bounce * 0.09 * finishEase;
        rig.bodyPivot.rotation.y = Math.sin(ft * 2.5) * 0.18;
        rig.torso.position.y = 0.93 + bounce * 0.03;
        rig.leftArm.rotation.set(-2.45 * finishEase, (0.08 + clap * 0.38) * finishEase, -0.25);
        rig.rightArm.rotation.set(-2.45 * finishEase, (-0.08 - clap * 0.38) * finishEase, 0.25);
        rig.leftElbow.rotation.x = (-0.52 - (1 - clap) * 0.16) * finishEase;
        rig.rightElbow.rotation.x = (-0.52 - (1 - clap) * 0.16) * finishEase;
        rig.leftLeg.rotation.set(-0.08, 0, -0.18);
        rig.rightLeg.rotation.set(0.08, 0, 0.18);
        rig.leftKnee.rotation.x = bounce * 0.22;
        rig.rightKnee.rotation.x = bounce * 0.22;
        rig.head.rotation.x = -0.1 + Math.sin(ft * 5.25) * 0.1;
      }
      return;
    }

    if (emoteId === 'booyah_dance') {
      const beat = t * 7.2;
      const bounce = Math.abs(Math.sin(beat));
      const sway = Math.sin(t * 3.6);
      const sideFlip = Math.sin(t * 1.8) >= 0 ? 1 : -1;

      rig.bodyPivot.position.y = bounce * 0.14 * intro;
      rig.bodyPivot.rotation.y = sway * 0.32 * intro;
      rig.torso.position.y = 0.92 + bounce * 0.04;
      rig.torso.rotation.x = (0.06 + Math.cos(beat) * 0.07) * intro;
      rig.torso.rotation.z = sway * 0.18 * intro;

      // Alternating high victory pump & cross-chest groove
      if (sideFlip > 0) {
        rig.rightArm.rotation.set(-2.45 + Math.sin(beat) * 0.25, -0.15, 0.55);
        rig.rightElbow.rotation.x = -0.25 - bounce * 0.22;
        rig.leftArm.rotation.set(-1.05 + Math.cos(beat) * 0.25, 0.45, -0.35);
        rig.leftElbow.rotation.x = -1.25;
      } else {
        rig.leftArm.rotation.set(-2.45 + Math.sin(beat) * 0.25, 0.15, -0.55);
        rig.leftElbow.rotation.x = -0.25 - bounce * 0.22;
        rig.rightArm.rotation.set(-1.05 + Math.cos(beat) * 0.25, -0.45, 0.35);
        rig.rightElbow.rotation.x = -1.25;
      }

      rig.leftLeg.rotation.set(Math.sin(beat) * 0.34 * intro, 0, -0.14);
      rig.rightLeg.rotation.set(-Math.sin(beat) * 0.34 * intro, 0, 0.14);
      rig.leftKnee.rotation.x = (0.18 + Math.max(0, -Math.sin(beat)) * 0.58) * intro;
      rig.rightKnee.rotation.x = (0.18 + Math.max(0, Math.sin(beat)) * 0.58) * intro;
      rig.head.rotation.x = Math.sin(beat) * 0.14 * intro;
      rig.head.rotation.z = -sway * 0.2 * intro;
      return;
    }

    if (emoteId === 'flex') {
      if (t < 0.42) {
        const charge = t / 0.42;
        rig.bodyPivot.position.y = -0.14 * charge;
        rig.bodyPivot.rotation.x = 0.16 * charge;
        rig.torso.position.y = 0.9;
        rig.leftArm.rotation.set(-0.5 * charge, 0, -0.45 * charge);
        rig.rightArm.rotation.set(-0.5 * charge, 0, 0.45 * charge);
        rig.leftElbow.rotation.x = -0.4 * charge;
        rig.rightElbow.rotation.x = -0.4 * charge;
        rig.leftLeg.rotation.set(-0.22 * charge, 0, -0.18 * charge);
        rig.rightLeg.rotation.set(-0.22 * charge, 0, 0.18 * charge);
        rig.leftKnee.rotation.x = 0.45 * charge;
        rig.rightKnee.rotation.x = 0.45 * charge;
      } else {
        const ft = t - 0.42;
        const snap = Math.min(1, ft / 0.16);
        const tension = Math.sin(ft * 14) * 0.035;
        rig.torso.position.y = 0.94;
        rig.bodyPivot.rotation.x = -0.12 * snap;
        rig.leftArm.rotation.set(-1.35 * snap, 0.32 * snap, (-1.28 - tension) * snap);
        rig.rightArm.rotation.set(-1.35 * snap, -0.32 * snap, (1.28 + tension) * snap);
        rig.leftElbow.rotation.x = (-1.52 - tension * 1.5) * snap;
        rig.rightElbow.rotation.x = (-1.52 - tension * 1.5) * snap;
        rig.leftLeg.rotation.set(-0.1, 0, -0.24 * snap);
        rig.rightLeg.rotation.set(-0.1, 0, 0.24 * snap);
        rig.leftKnee.rotation.x = 0.22 * snap;
        rig.rightKnee.rotation.x = 0.22 * snap;
        rig.head.rotation.y = Math.sin(ft * 2.4) * 0.34 * snap;
        rig.head.rotation.x = -0.06 * snap;
      }
      return;
    }

    if (emoteId === 'wave') {
      const waveOsc = Math.sin(t * 10.5);
      rig.torso.position.y = 0.92 + Math.sin(t * 5.2) * 0.015;
      rig.torso.rotation.z = -0.08 * intro;
      rig.bodyPivot.rotation.y = Math.sin(t * 2.2) * 0.14 * intro;
      rig.rightArm.rotation.set(-2.68 * intro, 0, (0.34 + waveOsc * 0.24) * intro);
      rig.rightElbow.rotation.x = (-0.42 + waveOsc * 0.34) * intro;
      // Casual hand-on-hip left arm
      rig.leftArm.rotation.set(-0.22 * intro, 0, -0.44 * intro);
      rig.leftElbow.rotation.x = -1.12 * intro;
      rig.leftLeg.rotation.set(0.06, 0, -0.08);
      rig.rightLeg.rotation.set(-0.08, 0, 0.08);
      rig.leftKnee.rotation.x = 0.08;
      rig.rightKnee.rotation.x = 0.16;
      rig.head.rotation.z = (0.1 + Math.sin(t * 5.2) * 0.08) * intro;
      return;
    }

    if (emoteId === 'applause') {
      const clap = Math.abs(Math.sin(t * 9.5));
      const bounce = Math.abs(Math.sin(t * 4.75));
      rig.torso.position.y = 0.92 + bounce * 0.025;
      rig.bodyPivot.rotation.y = Math.sin(t * 2.1) * 0.12 * intro;
      rig.leftArm.rotation.set(-1.05 * intro, (0.16 + clap * 0.36) * intro, -0.14);
      rig.rightArm.rotation.set(-1.05 * intro, (-0.16 - clap * 0.36) * intro, 0.14);
      rig.leftElbow.rotation.x = (-0.86 - (1 - clap) * 0.12) * intro;
      rig.rightElbow.rotation.x = (-0.86 - (1 - clap) * 0.12) * intro;
      rig.leftLeg.rotation.set(-0.05, 0, -0.08);
      rig.rightLeg.rotation.set(-0.05, 0, 0.08);
      rig.leftKnee.rotation.x = bounce * 0.12;
      rig.rightKnee.rotation.x = bounce * 0.12;
      rig.head.rotation.x = (0.06 + Math.sin(t * 4.75) * 0.14) * intro;
      return;
    }

    if (emoteId === 'kungfu') {
      const cycle = t % 1.8;
      if (cycle < 0.45) {
        // Low horse-stance guard
        rig.bodyPivot.position.y = -0.14;
        rig.torso.position.y = 0.88;
        rig.bodyPivot.rotation.y = 0.18;
        rig.leftArm.rotation.set(-1.2, 0.35, -0.32);
        rig.rightArm.rotation.set(-1.1, -0.35, 0.32);
        rig.leftElbow.rotation.x = -1.15;
        rig.rightElbow.rotation.x = -1.2;
        rig.leftLeg.rotation.set(-0.36, 0, -0.28);
        rig.rightLeg.rotation.set(-0.36, 0, 0.28);
        rig.leftKnee.rotation.x = 0.72;
        rig.rightKnee.rotation.x = 0.72;
      } else if (cycle < 0.9) {
        // Snappy right cross punch
        const u = Math.sin(((cycle - 0.45) / 0.45) * Math.PI);
        rig.bodyPivot.position.y = -0.08;
        rig.torso.position.y = 0.9;
        rig.bodyPivot.rotation.y = -0.58 * u;
        rig.rightArm.rotation.set(-1.55 * u - 0.5 * (1 - u), -0.15, 0.12);
        rig.rightElbow.rotation.x = -0.12 * u - 1.1 * (1 - u);
        rig.leftArm.rotation.set(-0.7, 0.25, -0.25);
        rig.leftElbow.rotation.x = -1.3;
        rig.leftLeg.rotation.set(-0.32, 0, -0.22);
        rig.rightLeg.rotation.set(0.24, 0, 0.22);
        rig.leftKnee.rotation.x = 0.55;
        rig.rightKnee.rotation.x = 0.28;
      } else if (cycle < 1.35) {
        // Snappy left jab
        const u = Math.sin(((cycle - 0.9) / 0.45) * Math.PI);
        rig.bodyPivot.position.y = -0.08;
        rig.torso.position.y = 0.9;
        rig.bodyPivot.rotation.y = 0.58 * u;
        rig.leftArm.rotation.set(-1.55 * u - 0.5 * (1 - u), 0.15, -0.12);
        rig.leftElbow.rotation.x = -0.12 * u - 1.1 * (1 - u);
        rig.rightArm.rotation.set(-0.7, -0.25, 0.25);
        rig.rightElbow.rotation.x = -1.3;
        rig.leftLeg.rotation.set(0.24, 0, -0.22);
        rig.rightLeg.rotation.set(-0.32, 0, 0.22);
        rig.leftKnee.rotation.x = 0.28;
        rig.rightKnee.rotation.x = 0.55;
      } else {
        // High front snap kick
        const u = Math.sin(((cycle - 1.35) / 0.45) * Math.PI);
        rig.bodyPivot.rotation.x = -0.18 * u;
        rig.torso.position.y = 0.92;
        rig.leftArm.rotation.set(-1.2, 0.2, -0.45);
        rig.rightArm.rotation.set(-1.2, -0.2, 0.45);
        rig.leftElbow.rotation.x = -1.0;
        rig.rightElbow.rotation.x = -1.0;
        rig.leftLeg.rotation.set(-0.08, 0, -0.12);
        rig.leftKnee.rotation.x = 0.16;
        rig.rightLeg.rotation.set(-1.38 * u - 0.15, 0, 0.1);
        rig.rightKnee.rotation.x = 0.2 + (1 - u) * 0.6;
      }
      return;
    }

    if (emoteId === 'spin_jump') {
      const cycle = t % 1.7;
      if (cycle < 0.28) {
        // Squat anticipation
        const u = cycle / 0.28;
        rig.bodyPivot.position.y = -0.22 * u;
        rig.bodyPivot.rotation.x = 0.2 * u;
        rig.leftArm.rotation.set(0.45 * u, 0, -0.28 * u);
        rig.rightArm.rotation.set(0.45 * u, 0, 0.28 * u);
        rig.leftElbow.rotation.x = -0.4 * u;
        rig.rightElbow.rotation.x = -0.4 * u;
        rig.leftLeg.rotation.set(-0.48 * u, 0, -0.12);
        rig.rightLeg.rotation.set(-0.48 * u, 0, 0.12);
        rig.leftKnee.rotation.x = 0.95 * u;
        rig.rightKnee.rotation.x = 0.95 * u;
      } else if (cycle < 1.25) {
        // 720-degree aerial corkscrew
        const airU = (cycle - 0.28) / 0.97;
        const arc = Math.sin(airU * Math.PI);
        rig.bodyPivot.position.y = arc * 0.92;
        rig.bodyPivot.rotation.y = airU * Math.PI * 4;
        rig.bodyPivot.rotation.x = 0.12 * arc;
        rig.leftArm.rotation.set(-1.45, 0, -1.15 * arc - 0.2);
        rig.rightArm.rotation.set(-1.45, 0, 1.15 * arc + 0.2);
        rig.leftElbow.rotation.x = -0.55;
        rig.rightElbow.rotation.x = -0.55;
        rig.leftLeg.rotation.set(-0.62 * arc, 0, -0.12);
        rig.rightLeg.rotation.set(0.18 * arc, 0, 0.12);
        rig.leftKnee.rotation.x = 1.1 * arc;
        rig.rightKnee.rotation.x = 0.72 * arc;
      } else {
        // Superhero landing absorption
        const landU = (cycle - 1.25) / 0.45;
        const impact = Math.sin(landU * Math.PI);
        rig.bodyPivot.position.y = -0.18 * impact;
        rig.bodyPivot.rotation.x = 0.18 * impact;
        rig.leftArm.rotation.set(-0.55, 0, -0.65 * impact - 0.15);
        rig.rightArm.rotation.set(-0.55, 0, 0.65 * impact + 0.15);
        rig.leftElbow.rotation.x = -0.5;
        rig.rightElbow.rotation.x = -0.5;
        rig.leftLeg.rotation.set(-0.42 * impact, 0, -0.14);
        rig.rightLeg.rotation.set(-0.22 * impact, 0, 0.14);
        rig.leftKnee.rotation.x = 0.85 * impact + 0.1;
        rig.rightKnee.rotation.x = 0.65 * impact + 0.1;
      }
      return;
    }

    if (emoteId === 'laugh') {
      const shake = Math.sin(t * 15);
      const wave = Math.sin(t * 6.5);
      rig.bodyPivot.rotation.x = (-0.18 + wave * 0.11) * intro;
      rig.torso.position.y = 0.9 + Math.abs(shake) * 0.04;
      rig.torso.rotation.z = shake * 0.06;
      // Left hand clutches belly, right arm points/slaps knee playfully
      rig.leftArm.rotation.set(-0.85 * intro, 0.45, -0.12);
      rig.leftElbow.rotation.x = -1.22 * intro;
      rig.rightArm.rotation.set((-1.35 + wave * 0.28) * intro, -0.25, 0.32);
      rig.rightElbow.rotation.x = (-0.65 + shake * 0.12) * intro;
      rig.head.rotation.x = (-0.34 + shake * 0.16) * intro;
      rig.head.rotation.y = Math.sin(t * 4.5) * 0.14;
      rig.leftLeg.rotation.set(-0.14, 0, -0.14);
      rig.rightLeg.rotation.set(-0.14, 0, 0.14);
      rig.leftKnee.rotation.x = 0.28 + Math.abs(wave) * 0.18;
      rig.rightKnee.rotation.x = 0.28 + Math.abs(wave) * 0.18;
      return;
    }

    if (emoteId === 'salute') {
      const snap = Math.min(1, t / 0.18);
      rig.torso.position.y = 0.94;
      rig.bodyPivot.rotation.x = -0.04 * snap;
      rig.rightArm.rotation.set(-1.76 * snap, -0.36 * snap, 0.54 * snap);
      rig.rightElbow.rotation.x = -1.28 * snap;
      rig.leftArm.rotation.set(0.04, 0, -0.06);
      rig.leftElbow.rotation.x = -0.12;
      rig.leftLeg.rotation.set(0, 0, -0.04);
      rig.rightLeg.rotation.set(0, 0, 0.04);
      rig.leftKnee.rotation.x = 0.05;
      rig.rightKnee.rotation.x = 0.05;
      rig.head.rotation.x = -0.06 * snap;
      return;
    }

    if (emoteId === 'chicken_dance') {
      const flapSpeed = 15.0;
      const flap = Math.sin(t * flapSpeed);
      const flapUp = Math.pow(Math.max(0, flap), 0.85);
      const waddle = Math.sin(t * 7.5);
      const bob = Math.abs(Math.sin(t * 7.5));
      const pecking = Math.sin(t * 15.0);
      const cycle = t % 3.6;
      // Smooth blend between Mode A (wing flap) and Mode B (tail shake) instead of abrupt cut
      const modeB =
        cycle < 1.85
          ? 0
          : cycle < 2.2
          ? smoothstep01((cycle - 1.85) / 0.35)
          : cycle < 3.25
          ? 1
          : 1 - smoothstep01((cycle - 3.25) / 0.35);

      const shake = Math.sin(t * 18.0);
      const aBodyY = -0.14 + bob * 0.14;
      const bBodyY = -0.17 + Math.abs(Math.sin(t * 9.0)) * 0.08;
      rig.bodyPivot.position.y = THREE.MathUtils.lerp(aBodyY, bBodyY, modeB) * intro;
      rig.bodyPivot.rotation.y = THREE.MathUtils.lerp(waddle * 0.28, 0.65 + shake * 0.3, modeB) * intro;
      rig.torso.position.y = THREE.MathUtils.lerp(0.88 + bob * 0.055, 0.86, modeB);
      rig.torso.rotation.x = THREE.MathUtils.lerp(0.2 + pecking * 0.14, 0.34, modeB) * intro;
      rig.torso.rotation.z = THREE.MathUtils.lerp(-waddle * 0.2, shake * 0.26, modeB) * intro;

      rig.leftArm.rotation.set(
        THREE.MathUtils.lerp(-0.34 + pecking * 0.1, -0.4, modeB) * intro,
        THREE.MathUtils.lerp(0.45, 0.32, modeB) * intro,
        THREE.MathUtils.lerp(-1.22 - flapUp * 0.62, -1.1 - flapUp * 0.48, modeB) * intro
      );
      rig.rightArm.rotation.set(
        THREE.MathUtils.lerp(-0.34 + pecking * 0.1, -0.4, modeB) * intro,
        THREE.MathUtils.lerp(-0.45, -0.32, modeB) * intro,
        THREE.MathUtils.lerp(1.22 + flapUp * 0.62, 1.1 + flapUp * 0.48, modeB) * intro
      );
      rig.leftElbow.rotation.x = THREE.MathUtils.lerp(-2.1 + flap * 0.34, -1.96, modeB) * intro;
      rig.rightElbow.rotation.x = THREE.MathUtils.lerp(-2.1 + flap * 0.34, -1.96, modeB) * intro;

      rig.head.rotation.x = THREE.MathUtils.lerp(0.32 + pecking * 0.34, -0.1, modeB) * intro;
      rig.head.rotation.y = THREE.MathUtils.lerp(0, -0.52, modeB) * intro;
      rig.head.rotation.z = THREE.MathUtils.lerp(waddle * 0.18, shake * 0.14, modeB) * intro;

      rig.leftLeg.rotation.set(
        THREE.MathUtils.lerp(-0.3 + waddle * 0.22, -0.24, modeB) * intro,
        0,
        THREE.MathUtils.lerp(-0.18, -0.15, modeB) * intro
      );
      rig.rightLeg.rotation.set(
        THREE.MathUtils.lerp(-0.3 - waddle * 0.22, -0.24, modeB) * intro,
        0,
        THREE.MathUtils.lerp(0.18, 0.15, modeB) * intro
      );
      rig.leftKnee.rotation.x =
        THREE.MathUtils.lerp(0.72 + Math.max(0, waddle) * 0.34, 0.84, modeB) * intro;
      rig.rightKnee.rotation.x =
        THREE.MathUtils.lerp(0.72 + Math.max(0, -waddle) * 0.34, 0.84, modeB) * intro;
      return;
    }

    if (emoteId === 'breakdance') {
      const cycle = t % 4.4;
      // Clean grounded 3-phase breakdance with zero floor clipping:
      // 1) Toprock groove (0..1.25s) -> 2) Elevated Flare Spin (1.25..2.95s) -> 3) One-hand Freeze (2.95..4.05s) -> Return
      const wSpin =
        cycle < 1.25
          ? 0
          : cycle < 1.6
          ? smoothstep01((cycle - 1.25) / 0.35)
          : cycle < 2.95
          ? 1
          : cycle < 3.25
          ? 1 - smoothstep01((cycle - 2.95) / 0.3)
          : 0;
      const wFreeze =
        cycle < 2.95
          ? 0
          : cycle < 3.28
          ? smoothstep01((cycle - 2.95) / 0.33)
          : cycle < 4.05
          ? 1
          : 1 - smoothstep01((cycle - 4.05) / 0.35);
      const wTop = Math.max(0, 1 - wSpin - wFreeze);

      // Phase 1: Crisp upright Toprock footwork
      const beat = Math.sin(t * 9.2);
      const bounce = Math.abs(Math.sin(t * 9.2));

      // Phase 2: Elevated wide-leg flare spin (kept strictly above y = 0)
      const spinPhase = Math.max(0, cycle - 1.25);
      const spinAngle = spinPhase * Math.PI * 2.2;
      const legSweep = Math.sin(spinAngle * 2) * 0.25;

      // Ground-safe heights (hip pivot sits at bodyPivot.y + 0.92; knees/feet bent high during spin & freeze)
      const py = wTop * (-0.04 + bounce * 0.08) + wSpin * 0.08 + wFreeze * -0.06;
      const ry = wTop * (beat * 0.35) + wSpin * spinAngle + wFreeze * 0.72;
      const rx = wTop * 0.04 + wSpin * -0.44 + wFreeze * 0.14;
      const rz = wTop * (-beat * 0.06) + wSpin * 0.08 + wFreeze * -0.48;

      rig.bodyPivot.position.set(0, py * intro, 0);
      rig.bodyPivot.rotation.set(rx * intro, ry * intro, rz * intro);
      rig.torso.position.y = 0.92 + wTop * (bounce * 0.02);
      rig.torso.rotation.set(
        (wTop * 0.12 + wSpin * -0.22 + wFreeze * 0.18) * intro,
        (wTop * (beat * 0.18) + wFreeze * 0.16) * intro,
        (wTop * (-beat * 0.12) + wFreeze * -0.14) * intro
      );

      // Arms: Toprock groove -> Flare wide balance -> One-hand freeze (left arm supporting, right arm styling up)
      rig.leftArm.rotation.set(
        (wTop * (-0.98 + beat * 0.34) + wSpin * 0.16 + wFreeze * -0.22) * intro,
        (wTop * 0.26) * intro,
        (wTop * (-0.58 - bounce * 0.22) + wSpin * -1.35 + wFreeze * -1.42) * intro
      );
      rig.rightArm.rotation.set(
        (wTop * (-0.98 - beat * 0.34) + wSpin * 0.16 + wFreeze * -2.25) * intro,
        (wTop * -0.26 + wFreeze * -0.24) * intro,
        (wTop * (0.58 + bounce * 0.22) + wSpin * 1.35 + wFreeze * 0.56) * intro
      );
      rig.leftElbow.rotation.x =
        (wTop * (-1.15 + bounce * 0.28) + wSpin * -0.45 + wFreeze * -0.22) * intro;
      rig.rightElbow.rotation.x =
        (wTop * (-1.15 + bounce * 0.28) + wSpin * -0.45 + wFreeze * -1.15) * intro;

      // Legs: cleanly bent/lifted during spin & freeze so boots never pierce ground plane!
      const lStep = Math.max(0, beat);
      const rStep = Math.max(0, -beat);
      rig.leftLeg.rotation.set(
        (wTop * (-0.18 + beat * 0.38) + wSpin * (-1.28 + legSweep) + wFreeze * -1.05) * intro,
        0,
        (wTop * -0.12 + wSpin * -0.46 + wFreeze * -0.58) * intro
      );
      rig.rightLeg.rotation.set(
        (wTop * (-0.18 - beat * 0.38) + wSpin * (-1.28 - legSweep) + wFreeze * -0.35) * intro,
        0,
        (wTop * 0.12 + wSpin * 0.46 + wFreeze * 0.72) * intro
      );
      rig.leftKnee.rotation.x =
        (wTop * (0.28 + lStep * 0.36) + wSpin * 1.05 + wFreeze * 1.42) * intro;
      rig.rightKnee.rotation.x =
        (wTop * (0.28 + rStep * 0.36) + wSpin * 1.05 + wFreeze * 0.92) * intro;

      rig.head.rotation.set(
        (wTop * 0.06 + wSpin * 0.38 + wFreeze * -0.12) * intro,
        (wTop * (-beat * 0.28) + wFreeze * 0.46) * intro,
        (wFreeze * 0.24) * intro
      );
      return;
    }

    if (emoteId === 'super_saiyan') {
      // 3-Stage Super Saiyan Transformation (random fierce tremor & golden aura/hair applied post-smoothing):
      // 0..2.3s: tense charging crouch -> 2.3..3.85s: head thrown UP roaring "AAAA!" -> 3.85..4.5s: cool down
      const u = Math.min(1, t / 4.5);
      const charge = smoothstep01(u / 0.5);
      const roarIn = smoothstep01((u - 0.5) / 0.09);
      const coolOut = u > 0.84 ? 1 - smoothstep01((u - 0.84) / 0.16) : 1;
      const stance = Math.max(charge, roarIn) * coolOut;
      const roar = roarIn * coolOut;

      rig.bodyPivot.position.set(0, (-0.22 * charge + 0.08 * roar) * coolOut, 0);
      rig.bodyPivot.rotation.set(0.16 * charge * (1 - roar) - 0.12 * roar, 0, 0);
      rig.torso.position.y = 0.89 + roar * 0.06;
      // Head bowed during charge, thrown straight back & skyward screaming "AAAAA!" at climax!
      rig.torso.rotation.x = (0.14 * charge * (1 - roar) - 0.32 * roar) * coolOut;

      // Clenched fists curled tight charging -> slammed down & wide open roaring!
      rig.leftArm.rotation.set(
        (-0.88 * charge * (1 - roar) - 0.42 * roar) * coolOut,
        0.38 * stance,
        (-0.62 * charge - 0.45 * roar) * coolOut
      );
      rig.rightArm.rotation.set(
        (-0.88 * charge * (1 - roar) - 0.42 * roar) * coolOut,
        -0.38 * stance,
        (0.62 * charge + 0.45 * roar) * coolOut
      );
      rig.leftElbow.rotation.x = (-1.75 * charge * (1 - roar) - 1.15 * roar) * coolOut;
      rig.rightElbow.rotation.x = (-1.75 * charge * (1 - roar) - 1.15 * roar) * coolOut;

      // Wide grounded Saiyan horse stance
      rig.leftLeg.rotation.set((-0.26 * stance), 0, -0.34 * stance);
      rig.rightLeg.rotation.set((-0.26 * stance), 0, 0.34 * stance);
      rig.leftKnee.rotation.x = (0.68 * charge * (1 - roar) + 0.32 * roar) * coolOut;
      rig.rightKnee.rotation.x = (0.68 * charge * (1 - roar) + 0.32 * roar) * coolOut;

      // Look down concentrating -> SNAP head straight up skyward screaming!
      rig.head.rotation.x = (0.28 * charge * (1 - roar) - 0.82 * roar) * coolOut;
      rig.head.rotation.y = 0;
      rig.head.rotation.z = 0;
      return;
    }

    if (emoteId === 'ninja_pose') {
      const snap = smoothstep01(t / 0.35);
      const breath = Math.sin(t * 3.4) * 0.025;
      const sealSway = Math.sin(t * 2.2) * 0.03;

      rig.bodyPivot.position.y = (-0.28 + breath * 0.45) * snap;
      rig.bodyPivot.rotation.y = (0.62 + sealSway) * snap;
      rig.torso.position.y = 0.86 + breath * 0.35;
      rig.torso.rotation.x = (0.26 + breath * 0.25) * snap;

      // Flowing mudra hand seal in front of chest
      rig.leftArm.rotation.set((-1.42 + breath * 0.5) * snap, 0.64 * snap, -0.4 * snap);
      rig.rightArm.rotation.set((-1.42 + breath * 0.5) * snap, -0.64 * snap, 0.4 * snap);
      rig.leftElbow.rotation.x = (-1.92 - breath * 0.4) * snap;
      rig.rightElbow.rotation.x = (-1.92 - breath * 0.4) * snap;

      rig.leftLeg.rotation.set(-0.44 * snap, 0, -0.28 * snap);
      rig.rightLeg.rotation.set(0.18 * snap, 0, 0.32 * snap);
      rig.leftKnee.rotation.x = 0.94 * snap + breath * 0.6;
      rig.rightKnee.rotation.x = 0.35 * snap;

      rig.head.rotation.set((-0.14 - breath * 0.25) * snap, (-0.62 - sealSway) * snap, 0);
      return;
    }

    if (emoteId === 'moonwalk') {
      // Iconic smooth BACKWARD-gliding Moonwalk (-Z is backward since eyes face +Z!)
      const duration = 4.2;
      const u = (t % duration) / duration;
      const glideEnd = 0.78;

      // Continuous sinusoidal moonwalk stride cycle (smooth weight transfer, zero snapping!)
      const strideRate = 5.4;
      const phase = t * strideRate;
      const rawAlt = Math.sin(phase);
      // Smooth blend weight: 0 = left foot slides flat back, 1 = right foot slides flat back
      const rightWeight = smoothstep01(rawAlt * 0.5 + 0.5);
      const leftWeight = 1 - rightWeight;
      const isGliding = u < glideEnd;
      const glideAlpha = isGliding
        ? 1
        : 1 - smoothstep01((u - glideEnd) / 0.1);
      const spinWindow = u >= glideEnd && u < 0.94
        ? smoothstep01((u - glideEnd) / 0.16)
        : u >= 0.94
        ? 1
        : 0;
      const returnFade = u >= 0.9 ? smoothstep01((u - 0.9) / 0.1) : 0;

      // Actual backward displacement along -Z (from +0.46 forward to -0.92 backward = 1.38m smooth glide!)
      const glideProgress = smoothstep01(Math.min(1, u / glideEnd));
      const linearTravel = THREE.MathUtils.lerp(0.46, -0.92, glideProgress);
      const backZ = THREE.MathUtils.lerp(linearTravel, 0.46, returnFade) * intro;

      // Subtle liquid side-shift as weight transfers from foot to foot
      const swayX = Math.sin(phase) * 0.045 * glideAlpha * intro;
      const glideBob = Math.abs(Math.sin(phase)) * 0.032 * glideAlpha;

      // Iconic MJ 360° pivot spin & lean-freeze at the end of the backward glide
      const spinYaw = spinWindow * Math.PI * 2;
      const freezePose = u >= glideEnd && u < 0.94
        ? Math.sin(smoothstep01((u - glideEnd) / 0.16) * Math.PI)
        : 0;

      rig.bodyPivot.position.set(swayX, -0.055 + glideBob + freezePose * 0.05, backZ);
      rig.bodyPivot.rotation.set(
        freezePose * -0.1 * intro,
        (Math.sin(phase * 0.5) * 0.12 * glideAlpha + spinYaw) * intro,
        (rawAlt * 0.035 * glideAlpha) * intro
      );
      rig.torso.position.y = 0.93 - glideBob * 0.35;
      rig.torso.rotation.set(
        (0.11 - freezePose * 0.14) * intro,
        (-rawAlt * 0.11 * glideAlpha) * intro,
        (rawAlt * 0.07 * glideAlpha) * intro
      );

      // Right arm gracefully tips fedora/visor; left arm flows in silky counterbalance
      rig.rightArm.rotation.set(
        (-2.06 + Math.sin(phase) * 0.06 * glideAlpha) * intro,
        -0.22 * intro,
        (0.48 + freezePose * 0.14) * intro
      );
      rig.rightElbow.rotation.x = (-1.82 + Math.cos(phase) * 0.08 * glideAlpha) * intro;
      rig.leftArm.rotation.set(
        (0.28 + Math.sin(phase + Math.PI * 0.5) * 0.38 * glideAlpha - freezePose * 0.55) * intro,
        0,
        (-0.34 - Math.abs(Math.sin(phase)) * 0.12 * glideAlpha - freezePose * 0.32) * intro
      );
      rig.leftElbow.rotation.x = (-0.42 - Math.max(0, Math.cos(phase)) * 0.25 * glideAlpha) * intro;

      // True continuous Moonwalk footwork (flat foot pushes smoothly BACK while popped knee glides forward)
      const slideSweep = Math.cos(phase); // -1..+1 smooth travel of each foot
      const flatHip = slideSweep * 0.31; // swings cleanly from forward (-0.31) to back (+0.31)
      const poppedHip = -slideSweep * 0.22 - 0.08;
      const flatKnee = 0.06 + Math.pow(Math.max(0, -slideSweep), 2) * 0.08;
      const poppedKnee = 0.62 + Math.sin(phase) * Math.sin(phase) * 0.22;

      const rHip = THREE.MathUtils.lerp(poppedHip, flatHip, rightWeight);
      const lHip = THREE.MathUtils.lerp(poppedHip, flatHip, leftWeight);
      const rKnee = THREE.MathUtils.lerp(poppedKnee, flatKnee, rightWeight);
      const lKnee = THREE.MathUtils.lerp(poppedKnee, flatKnee, leftWeight);

      rig.rightLeg.rotation.set(
        THREE.MathUtils.lerp(rHip, -0.06, freezePose) * intro,
        0,
        (0.05 + freezePose * 0.08) * intro
      );
      rig.leftLeg.rotation.set(
        THREE.MathUtils.lerp(lHip, 0.14, freezePose) * intro,
        0,
        (-0.05 - freezePose * 0.06) * intro
      );
      rig.rightKnee.rotation.x = THREE.MathUtils.lerp(rKnee, 0.08, freezePose) * intro;
      rig.leftKnee.rotation.x = THREE.MathUtils.lerp(lKnee, 0.42, freezePose) * intro;

      // Smooth cool head tilt tracking the audience with subtle beat nod
      rig.head.rotation.set(
        (0.15 + Math.cos(phase * 2) * 0.03 * glideAlpha - freezePose * 0.22) * intro,
        (0.24 - rawAlt * 0.08 * glideAlpha) * intro,
        (-0.11 + rawAlt * 0.05 * glideAlpha) * intro
      );
      return;
    }
  }

  // Ensure weapon is visible during normal locomotion & combat
  rig.weaponMount.visible = true;

  // Smoothly damp movement, sprint, crouch, aim, and air weights
  const damp = (cur: number, target: number, lambda: number) =>
    THREE.MathUtils.lerp(cur, target, 1 - Math.exp(-lambda * dt));

  const targetMove = speed > 0.25 ? Math.min(1, speed / (prone ? 2.9 : 6.6)) : 0;
  const targetSprint = !prone && speed > 5.2 ? Math.min(1, (speed - 5.2) / 3.8) : 0;

  st.moveBlend = damp(st.moveBlend, targetMove, 14);
  st.sprintBlend = damp(st.sprintBlend, targetSprint, 11);
  st.crouchBlend = damp(st.crouchBlend, crouching && !prone ? 1 : 0, 15);
  st.proneBlend = damp(st.proneBlend, prone ? 1 : 0, 11);
  st.aimBlend = damp(st.aimBlend, aiming ? 1 : 0, 18);
  st.airBlend = damp(st.airBlend, inAir ? 1 : 0, 16);

  // Continuous stride & crawl frequencies + Character-unique walking/running biomechanics
  const cid = rig.characterId ?? 'kael';
  const isShinobiGait = cid === 'kakashi' || cid === 'naruto' || cid === 'sasuke';
  const isSprinterGait = cid === 'kelly';
  const isHeavyGait = cid === 'krono' || cid === 'rino';
  const isSamuraiGait = cid === 'hayato';
  const isProwlGait = cid === 'wukong';
  const isFighterGait = cid === 'goku';
  const isGrooveGait = cid === 'valk' || cid === 'alok' || cid === 'elgato';

  const charFreqMul = isSprinterGait
    ? 1.18
    : isHeavyGait
    ? 0.9
    : isShinobiGait
    ? 1.12
    : isProwlGait
    ? 1.08
    : isSamuraiGait
    ? 0.96
    : 1.0;

  const strideFreq =
    THREE.MathUtils.lerp(7.6, 12.8, st.sprintBlend) * charFreqMul * (1 - st.crouchBlend * 0.15);
  st.stridePhase = (st.stridePhase + dt * strideFreq * (0.28 + 0.72 * st.moveBlend)) % (Math.PI * 2);
  st.crawlPhase = (st.crawlPhase + dt * (1.2 + 6.4 * st.moveBlend)) % (Math.PI * 2);

  const p = st.stridePhase;
  const leftSin = Math.sin(p);
  const rightSin = -leftSin;
  const groundedWeight = 1 - st.airBlend;
  const shinobiBlend = isShinobiGait ? st.moveBlend * st.sprintBlend * (1 - st.aimBlend) * (1 - st.crouchBlend) * groundedWeight : 0;

  // 1. Body lean, character posture, crouch drop & crisp step bounce
  const baseLean = isSamuraiGait
    ? st.moveBlend * (0.03 + st.sprintBlend * 0.05)
    : isSprinterGait
    ? st.moveBlend * (0.1 + st.sprintBlend * 0.24)
    : isShinobiGait
    ? st.moveBlend * (0.1 + st.sprintBlend * 0.34)
    : isProwlGait
    ? st.moveBlend * (0.16 + st.sprintBlend * 0.18)
    : st.moveBlend * (0.07 + st.sprintBlend * 0.18);
  const sprintLean = baseLean * (1 - st.aimBlend * 0.48);
  const airPitch = st.airBlend * THREE.MathUtils.clamp(-verticalVel * 0.025, -0.16, 0.18);
  const prowlLowDrop = isProwlGait ? 0.12 * st.moveBlend : 0;
  const grooveRollZ = isGrooveGait ? leftSin * 0.045 * st.moveBlend * (1 - st.aimBlend) * groundedWeight : 0;

  rig.bodyPivot.rotation.set(
    sprintLean + st.crouchBlend * 0.28 + airPitch + prowlLowDrop * 0.65,
    0,
    grooveRollZ
  );

  const bounceHeight = isHeavyGait ? 0.042 : isProwlGait ? 0.058 : isSamuraiGait ? 0.018 : 0.032;
  const fighterIdleBounce =
    isFighterGait && !crouching ? (1 - st.moveBlend) * Math.abs(Math.sin(time * 4.4)) * 0.024 * groundedWeight : 0;
  const stepBounce =
    st.moveBlend * Math.abs(Math.sin(p)) * (bounceHeight + st.sprintBlend * (isSamuraiGait ? 0.028 : 0.058)) * groundedWeight;
  rig.bodyPivot.position.y = -st.crouchBlend * 0.27 - prowlLowDrop * 0.75 + st.airBlend * 0.06 + fighterIdleBounce;
  rig.torso.position.y =
    0.92 -
    st.crouchBlend * 0.09 +
    stepBounce +
    (1 - st.moveBlend) * Math.sin(time * (isGrooveGait ? 3.2 : 2.3)) * 0.015;

  // 2. Torso counter-rotation, breathing sway & shoulder sway while running (stabilized when aiming)
  const twistScale =
    st.moveBlend *
    (isHeavyGait ? 0.12 : isGrooveGait ? 0.14 : isSamuraiGait ? 0.05 : 0.08 + st.sprintBlend * 0.14) *
    (1 - st.aimBlend * 0.78) *
    (1 - shinobiBlend * 0.55) *
    groundedWeight;
  const idleBreathTwist =
    (1 - st.moveBlend) *
    (1 - st.aimBlend) *
    (isFighterGait ? 0.26 + Math.sin(time * 2.2) * 0.05 : Math.sin(time * (isGrooveGait ? 2.4 : 1.35)) * (isGrooveGait ? 0.065 : 0.035));
  rig.torso.rotation.y = -leftSin * twistScale + idleBreathTwist;
  rig.torso.rotation.z =
    leftSin * st.moveBlend * ((isHeavyGait ? 0.055 : isGrooveGait ? 0.06 : 0.03) + st.sprintBlend * 0.045) * (1 - st.aimBlend * 0.7) +
    (1 - st.moveBlend) * (1 - st.aimBlend) * Math.sin(time * (isGrooveGait ? 3.1 : 0.95)) * (isGrooveGait ? 0.055 : 0.025);

  // Expressive head movement: battlefield look-around when idle, counter-stabilization & aim pitch tracking in combat
  const idleScanYaw = Math.sin(time * 0.85) * 0.25 + Math.sin(time * 0.37) * 0.12;
  const idleScanPitch = Math.sin(time * 1.15) * 0.08 + (isGrooveGait ? Math.sin(time * 4.8) * 0.045 : 0);
  const idleScanRoll = Math.sin(time * 0.62) * 0.06 + (cid === 'elgato' ? 0.06 : 0);
  const idleHeadWeight = (1 - st.moveBlend) * (1 - st.aimBlend);
  const aimHeadPitch = THREE.MathUtils.clamp(-aimPitch * 0.68, -0.52, 0.52);
  const strideHeadNod = st.moveBlend * Math.sin(p * 2) * (isHeavyGait ? 0.06 : 0.042) * groundedWeight;

  rig.head.rotation.y =
    -rig.torso.rotation.y * 0.82 +
    headLookYaw +
    idleHeadWeight * idleScanYaw -
    0.06 * st.aimBlend;
  rig.head.rotation.x =
    aimHeadPitch -
    rig.bodyPivot.rotation.x * 0.42 +
    strideHeadNod +
    idleHeadWeight * idleScanPitch;
  rig.head.rotation.z =
    -rig.torso.rotation.z * 0.72 +
    idleHeadWeight * idleScanRoll -
    0.07 * st.aimBlend;

  // 3. Legs & Knees (stride + character stance width + biomechanical knee tuck/extension + crouch + jump)
  const legAmpBoost = isSprinterGait ? 1.16 : isProwlGait ? 1.12 : isHeavyGait ? 0.92 : isSamuraiGait ? 0.86 : 1.0;
  const legAmp = st.moveBlend * THREE.MathUtils.lerp(0.48, 0.88, st.sprintBlend) * legAmpBoost * (1 - st.crouchBlend * 0.28);
  const crouchHipOffset = -st.crouchBlend * 0.36 - prowlLowDrop * 0.55;
  const sprintBias = -st.sprintBlend * st.moveBlend * (isShinobiGait ? 0.16 : 0.1);
  const idleHipShift = (1 - st.moveBlend) * (1 - st.crouchBlend) * Math.sin(time * (isGrooveGait ? 3.2 : 1.1)) * (isGrooveGait ? 0.055 : 0.035);

  const groundLeftHip = leftSin * legAmp + sprintBias + crouchHipOffset + idleHipShift;
  const groundRightHip = rightSin * legAmp + sprintBias + crouchHipOffset - idleHipShift;

  // Knee bends deeply during back-kick and forward swing recovery, extends before heel strike
  const kneeSwingAmp = (isSprinterGait ? 0.88 : isProwlGait ? 0.82 : 0.72);
  const leftKneeSwing = Math.max(0, Math.cos(p + 0.45)) * (0.5 + st.sprintBlend * kneeSwingAmp) * st.moveBlend;
  const rightKneeSwing = Math.max(0, Math.cos(p + Math.PI + 0.45)) * (0.5 + st.sprintBlend * kneeSwingAmp) * st.moveBlend;
  const baseKnee = 0.1 + st.crouchBlend * 0.72 + prowlLowDrop * 1.4 + (isFighterGait && !crouching ? (1 - st.moveBlend) * 0.18 : 0);
  const groundLeftKnee = baseKnee + leftKneeSwing + Math.max(0, -idleHipShift) * 0.9;
  const groundRightKnee = baseKnee + rightKneeSwing + Math.max(0, idleHipShift) * 0.9;

  // Jump tuck pose
  const airLeftHip = -0.62;
  const airRightHip = 0.24;
  const airLeftKnee = 1.08;
  const airRightKnee = 0.62;

  const stanceSplayZ = isHeavyGait ? 0.075 : isProwlGait ? 0.08 : isFighterGait ? 0.055 : 0;
  rig.leftLeg.rotation.set(
    THREE.MathUtils.lerp(groundLeftHip, airLeftHip, st.airBlend),
    0,
    -st.crouchBlend * 0.08 - st.airBlend * 0.08 - stanceSplayZ
  );
  rig.rightLeg.rotation.set(
    THREE.MathUtils.lerp(groundRightHip, airRightHip, st.airBlend),
    0,
    st.crouchBlend * 0.08 + st.airBlend * 0.08 + stanceSplayZ
  );
  rig.leftKnee.rotation.set(THREE.MathUtils.lerp(groundLeftKnee, airLeftKnee, st.airBlend), 0, 0);
  rig.rightKnee.rotation.set(THREE.MathUtils.lerp(groundRightKnee, airRightKnee, st.airBlend), 0, 0);

  // 4. Arms, Elbows & Weapon Handling (Idle -> Character Gait -> Sprint / Shinobi Run -> Aim)
  const sprintCarry = st.sprintBlend * (1 - st.aimBlend) * (hasWeapon ? 1 : 0) * groundedWeight * (1 - shinobiBlend);

  const armPumpScale = isSprinterGait ? 1.18 : isSamuraiGait ? 0.45 : isGrooveGait ? 1.1 : 1.0;
  // Left arm: athletic pump, martial guard for Goku, sword-hip guard for Hayato, or swept-back shinobi sprint
  const fighterGuardLX = isFighterGait ? (1 - st.moveBlend) * -0.78 : 0;
  const samuraiHipLX = isSamuraiGait ? -0.32 * (1 - st.aimBlend) : 0;
  const baseLeftPumpX =
    (-leftSin * st.moveBlend * armPumpScale * THREE.MathUtils.lerp(0.58, 0.94, st.sprintBlend) -
      0.18 +
      (1 - st.moveBlend) * Math.sin(time * 2.2) * 0.055) *
      groundedWeight +
    fighterGuardLX +
    samuraiHipLX +
    st.airBlend * -0.55;
  const leftPumpX = THREE.MathUtils.lerp(baseLeftPumpX, 1.08 + Math.sin(p) * 0.06, shinobiBlend);
  const baseLeftElbow =
    -0.38 -
    st.moveBlend * (0.35 + st.sprintBlend * 0.65) -
    Math.max(0, -leftSin) * st.moveBlend * 0.35 +
    (isFighterGait ? (1 - st.moveBlend) * -0.72 : 0) +
    (1 - st.moveBlend) * Math.sin(time * 2.2 + 0.6) * 0.04;
  const leftPumpElbow = THREE.MathUtils.lerp(baseLeftElbow, -0.14, shinobiBlend);

  const leftAimX = -1.16;
  const leftAimY = 0.48;
  const leftAimZ = -0.14;
  const leftAimElbow = -0.4;

  const armSplayZ = isHeavyGait ? 0.08 : isProwlGait ? 0.06 : 0;
  rig.leftArm.rotation.set(
    THREE.MathUtils.lerp(leftPumpX, leftAimX, st.aimBlend),
    THREE.MathUtils.lerp(0, leftAimY, st.aimBlend),
    THREE.MathUtils.lerp(-0.08 - armSplayZ - shinobiBlend * 0.16 - st.airBlend * 0.28, leftAimZ, st.aimBlend)
  );
  rig.leftElbow.rotation.set(
    THREE.MathUtils.lerp(leftPumpElbow, leftAimElbow, st.aimBlend),
    0,
    0
  );

  // Right arm: combat aim vs tactical sprint carry vs character jog/shinobi sprint
  const jogRightX = -0.88 + rightSin * 0.14 * st.moveBlend * armPumpScale + (1 - st.moveBlend) * Math.sin(time * 2.2) * 0.04;
  const jogRightElbow = -0.4 - st.moveBlend * 0.12 + (1 - st.moveBlend) * Math.cos(time * 2.2) * 0.03;

  const sprintCarryX = -0.74 + rightSin * 0.15;
  const sprintCarryY = 0.44;
  const sprintCarryZ = 0.12 + armSplayZ;
  const sprintCarryElbow = -0.86;

  const unAimedRightX = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(jogRightX, sprintCarryX, sprintCarry),
    0.96 - Math.sin(p) * 0.06,
    shinobiBlend
  ) + st.airBlend * -0.25;
  const unAimedRightY = THREE.MathUtils.lerp(THREE.MathUtils.lerp(-0.08, sprintCarryY, sprintCarry), 0, shinobiBlend);
  const unAimedRightZ = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(0.08 + armSplayZ, sprintCarryZ, sprintCarry),
    0.24,
    shinobiBlend
  ) + st.airBlend * 0.25;
  const unAimedRightElbow = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(jogRightElbow, sprintCarryElbow, sprintCarry),
    -0.16,
    shinobiBlend
  );

  const aimRightX = -1.26 - recoil * 0.34;
  const aimRightY = -0.14;
  const aimRightZ = 0.08;
  const aimRightElbow = -0.24 - recoil * 0.18;

  rig.rightArm.rotation.set(
    THREE.MathUtils.lerp(unAimedRightX, aimRightX, st.aimBlend) - recoil * 0.22 * (1 - st.aimBlend),
    THREE.MathUtils.lerp(unAimedRightY, aimRightY, st.aimBlend),
    THREE.MathUtils.lerp(unAimedRightZ, aimRightZ, st.aimBlend)
  );
  rig.rightElbow.rotation.set(
    THREE.MathUtils.lerp(unAimedRightElbow, aimRightElbow, st.aimBlend),
    0,
    0
  );

  // 5. Smooth Deitar & Engatinhar (Tactical Prone + Crawling) blend
  const pb = st.proneBlend;
  if (pb > 0.005) {
    const cp = st.crawlPhase;
    const crawlSin = Math.sin(cp);
    const crawlCos = Math.cos(cp);
    const cw = st.moveBlend * (1 - st.airBlend);

    // Body drops smoothly to belly/low-crawl posture without sinking underground
    rig.bodyPivot.position.y = THREE.MathUtils.lerp(
      rig.bodyPivot.position.y,
      0.08 + Math.abs(crawlSin) * 0.028 * cw,
      pb
    );
    rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(
      rig.bodyPivot.rotation.x,
      1.34 - st.aimBlend * 0.06,
      pb
    );
    rig.torso.position.y = THREE.MathUtils.lerp(
      rig.torso.position.y,
      0.92 + (1 - cw) * Math.sin(time * 2.1) * 0.012,
      pb
    );
    rig.torso.rotation.y = THREE.MathUtils.lerp(
      rig.torso.rotation.y,
      -crawlSin * 0.2 * cw,
      pb
    );
    rig.torso.rotation.z = THREE.MathUtils.lerp(
      rig.torso.rotation.z,
      crawlSin * 0.15 * cw,
      pb
    );

    // Head lifts cleanly forward to keep sightline over weapon / ground
    rig.head.rotation.x = THREE.MathUtils.lerp(
      rig.head.rotation.x,
      -1.12 + aimHeadPitch * 0.75 + Math.sin(cp * 2) * 0.04 * cw,
      pb
    );
    rig.head.rotation.y = THREE.MathUtils.lerp(
      rig.head.rotation.y,
      headLookYaw + crawlSin * 0.14 * cw + (1 - cw) * (1 - st.aimBlend) * Math.sin(time * 0.9) * 0.14,
      pb
    );
    rig.head.rotation.z = THREE.MathUtils.lerp(
      rig.head.rotation.z,
      -crawlSin * 0.09 * cw,
      pb
    );

    // Prone weapon support vs active forearm crawling ("engatinhar")
    const idleProneLArmX = -2.25;
    const idleProneLArmY = 0.36;
    const idleProneLArmZ = -0.14;
    const idleProneLElbowX = -1.08;

    const crawlLArmX = -2.18 + crawlSin * 0.62;
    const crawlLArmY = 0.14;
    const crawlLArmZ = -0.26 - Math.max(0, crawlCos) * 0.16;
    const crawlLElbowX = -0.92 - Math.max(0, crawlCos) * 0.55;

    const idleProneRArmX = -2.32 - recoil * 0.22;
    const idleProneRArmY = -0.12;
    const idleProneRArmZ = 0.1;
    const idleProneRElbowX = -0.88 - recoil * 0.15;

    const crawlRArmX = -2.18 - crawlSin * 0.62 - recoil * 0.18;
    const crawlRArmY = -0.14;
    const crawlRArmZ = 0.26 + Math.max(0, -crawlCos) * 0.16;
    const crawlRElbowX = -0.92 - Math.max(0, -crawlCos) * 0.55;

    const armCrawlWeight = cw * (1 - st.aimBlend * 0.65);
    rig.leftArm.rotation.set(
      THREE.MathUtils.lerp(rig.leftArm.rotation.x, THREE.MathUtils.lerp(idleProneLArmX, crawlLArmX, armCrawlWeight), pb),
      THREE.MathUtils.lerp(rig.leftArm.rotation.y, THREE.MathUtils.lerp(idleProneLArmY, crawlLArmY, armCrawlWeight), pb),
      THREE.MathUtils.lerp(rig.leftArm.rotation.z, THREE.MathUtils.lerp(idleProneLArmZ, crawlLArmZ, armCrawlWeight), pb)
    );
    rig.leftElbow.rotation.x = THREE.MathUtils.lerp(
      rig.leftElbow.rotation.x,
      THREE.MathUtils.lerp(idleProneLElbowX, crawlLElbowX, armCrawlWeight),
      pb
    );

    rig.rightArm.rotation.set(
      THREE.MathUtils.lerp(rig.rightArm.rotation.x, THREE.MathUtils.lerp(idleProneRArmX, crawlRArmX, armCrawlWeight), pb),
      THREE.MathUtils.lerp(rig.rightArm.rotation.y, THREE.MathUtils.lerp(idleProneRArmY, crawlRArmY, armCrawlWeight), pb),
      THREE.MathUtils.lerp(rig.rightArm.rotation.z, THREE.MathUtils.lerp(idleProneRArmZ, crawlRArmZ, armCrawlWeight), pb)
    );
    rig.rightElbow.rotation.x = THREE.MathUtils.lerp(
      rig.rightElbow.rotation.x,
      THREE.MathUtils.lerp(idleProneRElbowX, crawlRElbowX, armCrawlWeight),
      pb
    );

    // Legs & knees alternate push-drive when crawling on ground
    const leftTuck = Math.max(0, -crawlSin) * cw;
    const rightTuck = Math.max(0, crawlSin) * cw;
    rig.leftLeg.rotation.set(
      THREE.MathUtils.lerp(rig.leftLeg.rotation.x, -0.18 - leftTuck * 0.68, pb),
      0,
      THREE.MathUtils.lerp(rig.leftLeg.rotation.z, -0.12 - leftTuck * 0.18, pb)
    );
    rig.rightLeg.rotation.set(
      THREE.MathUtils.lerp(rig.rightLeg.rotation.x, -0.18 - rightTuck * 0.68, pb),
      0,
      THREE.MathUtils.lerp(rig.rightLeg.rotation.z, 0.12 + rightTuck * 0.18, pb)
    );
    rig.leftKnee.rotation.x = THREE.MathUtils.lerp(
      rig.leftKnee.rotation.x,
      0.32 + leftTuck * 1.15,
      pb
    );
    rig.rightKnee.rotation.x = THREE.MathUtils.lerp(
      rig.rightKnee.rotation.x,
      0.32 + rightTuck * 1.15,
      pb
    );
  }
}

export function createVehicleModel(): { group: THREE.Group; wheels: THREE.Group[] } {
  const group = new THREE.Group();
  const wheels: THREE.Group[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x365314, roughness: 0.55, metalness: 0.32 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.45, metalness: 0.65 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    roughness: 0.1,
    metalness: 0.1,
    transparent: true,
    opacity: 0.52,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfde047,
    emissiveIntensity: 0.85,
  });

  // Lower chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.68, 4.3), bodyMat);
  chassis.position.set(0, 0.82, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  group.add(chassis);

  // Hood
  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.22, 1.35), bodyMat);
  hood.position.set(0, 1.24, 1.35);
  hood.castShadow = true;
  group.add(hood);

  // Front Bumper & Grille
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.26, 0.28), trimMat);
  bumper.position.set(0, 0.66, 2.22);
  group.add(bumper);

  // Headlights
  [-0.72, 0.72].forEach((hx) => {
    const light = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 12), headlightMat);
    light.rotation.x = Math.PI / 2;
    light.position.set(hx, 1.0, 2.16);
    group.add(light);
  });

  // Roll Cage Pillars & Roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.12, 2.25), trimMat);
  roof.position.set(0, 2.1, -0.35);
  roof.castShadow = true;
  group.add(roof);

  [
    [-0.9, 1.62, 0.72],
    [0.9, 1.62, 0.72],
    [-0.9, 1.62, -1.4],
    [0.9, 1.62, -1.4],
  ].forEach(([px, py, pz]) => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.96, 8), trimMat);
    pillar.position.set(px, py, pz);
    group.add(pillar);
  });

  // Windshield
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.72, 0.06), glassMat);
  windshield.position.set(0, 1.66, 0.72);
  windshield.rotation.x = -0.22;
  group.add(windshield);

  // Dashboard, Steering Wheel (Driver Left +X) & 4 Seat Cushions
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.32, 0.36), trimMat);
  dash.position.set(0, 1.24, 0.62);
  group.add(dash);

  const steerCol = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.36, 8), trimMat);
  steerCol.position.set(0.46, 1.32, 0.5);
  steerCol.rotation.x = 0.7;
  const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.028, 8, 16), trimMat);
  steerWheel.position.set(0.46, 1.4, 0.38);
  steerWheel.rotation.x = 0.55;
  group.add(steerCol, steerWheel);

  const seatMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.75 });
  [
    [0.46, 0.16],
    [-0.46, 0.16],
    [0.46, -0.78],
    [-0.46, -0.78],
  ].forEach(([sx, sz]) => {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.5), seatMat);
    cushion.position.set(sx, 1.18, sz);
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.5, 0.12), seatMat);
    backrest.position.set(sx, 1.44, sz - 0.22);
    backrest.rotation.x = -0.14;
    group.add(cushion, backrest);
  });

  // Spare Tire on back
  const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 16), trimMat);
  spare.rotation.x = Math.PI / 2;
  spare.position.set(0, 1.15, -2.24);
  group.add(spare);

  // 4 Wheels
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.85, metalness: 0.1 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xa1a1aa, roughness: 0.3, metalness: 0.85 });

  [
    [-1.12, 0.48, 1.42],
    [1.12, 0.48, 1.42],
    [-1.12, 0.48, -1.35],
    [1.12, 0.48, -1.35],
  ].forEach(([wx, wy, wz]) => {
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(wx, wy, wz);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.34, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.36, 10), rimMat);
    rim.rotation.z = Math.PI / 2;
    wheelGroup.add(tire, rim);
    group.add(wheelGroup);
    wheels.push(wheelGroup);
  });

  return { group, wheels };
}

export function createPlaneModel(): { group: THREE.Group; propellers: THREE.Object3D[] } {
  const group = new THREE.Group();
  const propellers: THREE.Object3D[] = [];

  // Fortnite-Inspired Battle Bus Materials
  const busBlueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.36, metalness: 0.45 });
  const busLightBlueMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.35, metalness: 0.35 });
  const roofWhiteMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.25 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.35 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.7 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.9 });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    emissive: 0x1e40af,
    emissiveIntensity: 0.45,
    roughness: 0.12,
    metalness: 0.7,
  });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const taillightMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.88 });

  // 1. Main School Bus Body (blue + roof + yellow trim)
  const busHull = new THREE.Mesh(createRoundedBoxGeometry(3.5, 2.75, 11.4, 0.25, 2), busBlueMat);
  busHull.position.set(0, 0.35, -0.4);
  busHull.castShadow = true;
  group.add(busHull);

  const busRoof = new THREE.Mesh(createRoundedBoxGeometry(3.32, 0.42, 11.1, 0.18, 2), roofWhiteMat);
  busRoof.position.set(0, 1.82, -0.4);
  group.add(busRoof);

  // Classic Yellow Warning Stripe along both sides & back
  const sideStripe = new THREE.Mesh(new THREE.BoxGeometry(3.58, 0.32, 11.2), stripeMat);
  sideStripe.position.set(0, 0.25, -0.4);
  group.add(sideStripe);

  // Dark Bottom Bumper Skirt
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.48, 12.6), darkMetalMat);
  skirt.position.set(0, -0.95, 0.1);
  group.add(skirt);

  // 2. Classic Bus Front Engine Hood + Grille + Windshield (+Z is forward)
  const hood = new THREE.Mesh(createRoundedBoxGeometry(3.15, 1.55, 2.45, 0.24, 2), busBlueMat);
  hood.position.set(0, -0.22, 6.25);
  group.add(hood);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.92, 0.16), chromeMat);
  grille.position.set(0, -0.25, 7.46);
  group.add(grille);

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.36, 0.42), chromeMat);
  frontBumper.position.set(0, -0.95, 7.55);
  group.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.36, 0.42), chromeMat);
  rearBumper.position.set(0, -0.95, -6.22);
  group.add(rearBumper);

  // Windshield + Side Driver Window
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.92, 0.14), windowMat);
  windshield.position.set(0, 0.98, 5.26);
  windshield.rotation.x = -0.14;
  group.add(windshield);

  // Side Panoramic Bus Windows (6 bays per side)
  [-1.77, 1.77].forEach((wx) => {
    for (let i = 0; i < 6; i++) {
      const wz = 4.0 - i * 1.75;
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 1.32), windowMat);
      win.position.set(wx, 0.92, wz);
      group.add(win);
    }
  });

  // Glowing Headlights & Taillights
  [-1.12, 1.12].forEach((lx) => {
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 12), headlightMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(lx, -0.22, 7.48);
    group.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.24, 0.12), taillightMat);
    tl.position.set(lx, -0.15, -6.12);
    group.add(tl);
  });

  // Light-up Rooftop "BATTLE BUS" Marquee & Flashing Beacon Bars
  const marquee = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.45), stripeMat);
  marquee.position.set(0, 2.22, 4.95);
  group.add(marquee);

  const sirenBar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 0.34), flameMat);
  sirenBar.position.set(0, 2.18, 3.85);
  group.add(sirenBar);

  // Rear Boarding / Jump Door & Speaker Boombox Pods
  const rearDoor = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.1, 0.22), darkMetalMat);
  rearDoor.position.set(0, 0.15, -6.08);
  group.add(rearDoor);

  // Side Turbo Thruster Pods (keep the bus flying steadily & spin via `propellers`)
  [-2.35, 2.35].forEach((px) => {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 2.4, 12), darkMetalMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(px, 0.75, -1.6);
    group.add(pod);

    const thrusterGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.22, 0.9, 10), flameMat);
    thrusterGlow.rotation.x = Math.PI / 2;
    thrusterGlow.position.set(px, 0.75, -3.1);
    group.add(thrusterGlow);

    const turbineGroup = new THREE.Group();
    turbineGroup.position.set(px, 0.75, -0.35);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.05), chromeMat);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 0.05), chromeMat);
    turbineGroup.add(b1, b2);
    group.add(turbineGroup);
    propellers.push(turbineGroup);
  });

  // 4 Heavy Bus Tires Beneath the Chassis
  [
    [-1.78, -1.25, 4.2],
    [1.78, -1.25, 4.2],
    [-1.78, -1.25, -3.6],
    [1.78, -1.25, -3.6],
  ].forEach(([tx, ty, tz]) => {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.42, 16), darkMetalMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(tx, ty, tz);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.44, 10), chromeMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(tx, ty, tz);
    group.add(tire, hub);
  });

  // 3. Giant Iconic Hot-Air Balloon Mounted Above the Bus!
  const burnerRig = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.28, 2.2), darkMetalMat);
  burnerRig.position.set(0, 2.55, 0);
  group.add(burnerRig);

  // Glowing Blue Plasma Flame Feeding the Balloon
  const blueFlame = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.9, 12), flameMat);
  blueFlame.position.set(0, 3.65, 0);
  group.add(blueFlame);

  // 4 Steel Suspension Cables Connecting Bus Roof to Balloon Collar
  const cablePositions: Array<[number, number, number, number]> = [
    [-1.4, 1.95, 2.2, 0.35],
    [1.4, 1.95, 2.2, -0.35],
    [-1.4, 1.95, -2.6, 0.35],
    [1.4, 1.95, -2.6, -0.35],
  ];
  cablePositions.forEach(([cx, cy, cz, tiltZ]) => {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 4.4, 6), chromeMat);
    cable.position.set(cx * 0.72, cy + 2.0, cz * 0.68);
    cable.rotation.z = tiltZ;
    cable.rotation.x = cz > 0 ? 0.28 : -0.28;
    group.add(cable);
  });

  // Striped Hot-Air Balloon Envelope (Blue + Sky Blue + Gold Equator Band)
  const balloonEnvelope = new THREE.Mesh(new THREE.SphereGeometry(5.1, 20, 16), busLightBlueMat);
  balloonEnvelope.scale.set(0.92, 1.24, 1.05);
  balloonEnvelope.position.set(0, 9.6, -0.2);
  balloonEnvelope.castShadow = true;
  group.add(balloonEnvelope);

  const balloonThroat = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 1.45, 2.2, 18), busBlueMat);
  balloonThroat.position.set(0, 4.85, -0.2);
  group.add(balloonThroat);

  const balloonBand = new THREE.Mesh(new THREE.TorusGeometry(4.78, 0.28, 10, 28), stripeMat);
  balloonBand.rotation.x = Math.PI / 2;
  balloonBand.position.set(0, 9.6, -0.2);
  group.add(balloonBand);

  const balloonCap = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 10), busBlueMat);
  balloonCap.scale.set(1, 0.45, 1);
  balloonCap.position.set(0, 15.2, -0.2);
  group.add(balloonCap);

  // Twin Sky Contrails behind Battle Bus
  const contrailMat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.46,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  [-2.35, 2.35].forEach((wx) => {
    const trail = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 30), contrailMat);
    trail.rotation.x = -Math.PI / 2;
    trail.position.set(wx, 0.75, -18.5);
    group.add(trail);
  });

  return { group, propellers };
}

export function createGlooWallModel(hexTex: THREE.Texture, skinId: GlooSkinId = 'default'): THREE.Group {
  const group = new THREE.Group();
  const skin = GLOO_SKINS[skinId] || GLOO_SKINS.default;

  const wallMat = new THREE.MeshStandardMaterial({
    map: hexTex,
    color: skin.wallColor,
    emissive: skin.emissiveColor,
    emissiveIntensity: 0.42,
    roughness: 0.22,
    metalness: 0.45,
    transparent: true,
    opacity: 0.92,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    color: skin.frameColor,
    emissive: skin.wallColor,
    emissiveIntensity: 0.55,
    roughness: 0.2,
    metalness: 0.75,
  });

  // Curved 3-panel tactical shield (bottom at y=0)
  const centerPanel = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.35, 0.24), wallMat);
  centerPanel.position.set(0, 1.18, 0);
  centerPanel.castShadow = true;
  centerPanel.receiveShadow = true;

  const leftWing = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.25, 0.22), wallMat);
  leftWing.position.set(-1.45, 1.13, 0.32);
  leftWing.rotation.y = -0.48;
  leftWing.castShadow = true;

  const rightWing = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.25, 0.22), wallMat);
  rightWing.position.set(1.45, 1.13, 0.32);
  rightWing.rotation.y = 0.48;
  rightWing.castShadow = true;

  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.1, 0.28), frameMat);
  topTrim.position.set(0, 2.36, 0);

  const baseAnchor = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 0.18, 0.42),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.7 })
  );
  baseAnchor.position.set(0, 0.09, 0);

  group.add(centerPanel, leftWing, rightWing, topTrim, baseAnchor);

  // Custom 3D Skin Emblems & Attachments
  if (skinId === 'dragon') {
    // Twin Dragon Horns + Golden Teeth
    const hornGeo = new THREE.ConeGeometry(0.12, 0.55, 6);
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, roughness: 0.2, metalness: 0.8 });
    const hornLeft = new THREE.Mesh(hornGeo, hornMat);
    hornLeft.position.set(-0.85, 2.65, 0);
    hornLeft.rotation.z = 0.35;
    const hornRight = new THREE.Mesh(hornGeo, hornMat);
    hornRight.position.set(0.85, 2.65, 0);
    hornRight.rotation.z = -0.35;
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.32), hornMat);
    crest.position.set(0, 1.45, 0.08);
    crest.rotation.z = 0.78;
    group.add(hornLeft, hornRight, crest);
  } else if (skinId === 'skull') {
    // 3D Skull Emblem with glowing sockets
    const skullMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.3, metalness: 0.4 });
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.32), skullMat);
    skull.position.set(0, 1.45, 0.08);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.06), eyeMat);
    eyeL.position.set(-0.14, 1.5, 0.25);
    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.06), eyeMat);
    eyeR.position.set(0.14, 1.5, 0.25);
    group.add(skull, eyeL, eyeR);
  } else if (skinId === 'cyberpunk') {
    // Neon Cyber Fins and Cyan/Magenta glowing core
    const finMat = new THREE.MeshStandardMaterial({ color: 0xdb2777, emissive: 0xf43f5e, emissiveIntensity: 0.8 });
    const finL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.22), finMat);
    finL.position.set(-1.0, 2.6, 0);
    const finR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.22), finMat);
    finR.position.set(1.0, 2.6, 0);
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.25, 0.32, 8),
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.9 })
    );
    core.position.set(0, 1.4, 0.08);
    core.rotation.x = 1.57;
    group.add(finL, finR, core);
  } else if (skinId === 'ice') {
    // Crystal Ice Spikes on top
    const spikeGeo = new THREE.ConeGeometry(0.14, 0.65, 5);
    const iceMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x38bdf8, roughness: 0.1, metalness: 0.9, transparent: true, opacity: 0.85 });
    [-0.7, -0.25, 0.25, 0.7].forEach((x, i) => {
      const sp = new THREE.Mesh(spikeGeo, iceMat);
      sp.position.set(x, 2.65 + (i === 1 || i === 2 ? 0.12 : 0), 0);
      group.add(sp);
    });
  } else if (skinId === 'lava') {
    // Magma rock protrusions with intense orange core
    const lavaMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xdc2626, emissiveIntensity: 1.2 });
    const rockGeo = new THREE.DodecahedronGeometry(0.24, 0);
    const rock1 = new THREE.Mesh(rockGeo, lavaMat);
    rock1.position.set(-0.4, 2.5, 0);
    const rock2 = new THREE.Mesh(rockGeo, lavaMat);
    rock2.position.set(0.4, 2.5, 0);
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.3), lavaMat);
    core.position.set(0, 1.35, 0.08);
    core.rotation.z = 0.78;
    group.add(rock1, rock2, core);
  } else if (skinId === 'gold') {
    // Imperial Crown Crest
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, metalness: 0.95, roughness: 0.15 });
    const crown = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.35, 0.3), crownMat);
    crown.position.set(0, 2.5, 0);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.18), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xb91c1c }));
    gem.position.set(0, 1.45, 0.14);
    group.add(crown, gem);
  } else if (skinId === 'emerald') {
    // Hexagonal Emerald Gemstone in center
    const gemMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x059669, roughness: 0.1, metalness: 0.7 });
    const gem = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.28, 6), gemMat);
    gem.position.set(0, 1.45, 0.08);
    gem.rotation.x = 1.57;
    group.add(gem);
  }

  return group;
}

export function createAirdropModel(): THREE.Group {
  const group = new THREE.Group();

  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 1.4, 1.6),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.4 })
  );
  crate.position.y = 0.7;
  crate.castShadow = true;

  const lid = new THREE.Mesh(
    new THREE.BoxGeometry(1.72, 0.22, 1.72),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.55 })
  );
  lid.position.y = 1.42;

  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.55, 28, 10, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beacon.position.y = 14.5;

  group.add(crate, lid, beacon);
  return group;
}

export function createBarrelModel(): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.55 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, metalness: 0.3 });

  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 1.32, 14), bodyMat);
  cyl.position.y = 0.66;
  cyl.castShadow = true;
  cyl.receiveShadow = true;

  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.495, 0.495, 0.22, 14), stripeMat);
  band.position.y = 0.66;

  const rimTop = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.04, 8, 16), bodyMat);
  rimTop.rotation.x = Math.PI / 2;
  rimTop.position.y = 1.32;

  group.add(cyl, band, rimTop);
  return group;
}

export function createLootModel(category: LootCategory, weaponId?: WeaponId, level = 1): THREE.Group {
  const group = new THREE.Group();

  if (category === 'weapon' && weaponId) {
    const w = createWeaponModel(weaponId, 'default');
    w.scale.setScalar(1.35);
    w.rotation.z = Math.PI / 2;
    w.position.y = 0.28;
    group.add(w);
  } else if (category === 'medkit') {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.22, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xf4f4f5, roughness: 0.4, metalness: 0.1 })
    );
    box.position.y = 0.14;
    const cross1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    cross1.position.y = 0.14;
    const cross2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.24, 0.24),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    cross2.position.y = 0.14;
    group.add(box, cross1, cross2);
  } else if (category === 'gloo') {
    const orb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.24, 0),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.4, roughness: 0.2, metalness: 0.6 })
    );
    orb.position.y = 0.28;
    group.add(orb);
  } else if (category === 'grenade') {
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.5, metalness: 0.4 })
    );
    body.position.y = 0.24;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.08, 0.02, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.8, roughness: 0.2 })
    );
    ring.position.set(0.08, 0.42, 0);
    group.add(body, ring);
  } else if (category === 'mushroom') {
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 })
    );
    stem.position.y = 0.11;
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.26 + level * 0.06, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({
        color: level >= 3 ? 0xf59e0b : level === 2 ? 0xea580c : 0xef4444,
        emissive: 0x7c2d12,
        emissiveIntensity: 0.25,
        roughness: 0.45,
      })
    );
    cap.position.y = 0.22;
    group.add(stem, cap);
  } else if (category === 'vest' || category === 'helmet' || category === 'backpack') {
    const lvCol = level >= 3 ? 0xf59e0b : level === 2 ? 0x8b5cf6 : 0x3b82f6;
    const mat = new THREE.MeshStandardMaterial({ color: lvCol, roughness: 0.38, metalness: 0.55 });
    const mesh =
      category === 'helmet'
        ? new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), mat)
        : new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 0.26), mat);
    mesh.position.y = 0.26;
    group.add(mesh);
  } else if (category === 'jetpack') {
    const jp = createJetpackModel();
    jp.scale.setScalar(0.85);
    jp.position.y = 0.42;
    group.add(jp);
  } else {
    // Ammo box
    const ammo = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.24, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.55, metalness: 0.35 })
    );
    ammo.position.y = 0.14;
    group.add(ammo);
  }

  // Subtle glowing ground ring so loot is clearly readable like Free Fire
  const glowColor =
    category === 'weapon'
      ? 0xf59e0b
      : category === 'medkit'
      ? 0xef4444
      : category === 'gloo'
      ? 0x38bdf8
      : category === 'jetpack'
      ? 0x22d3ee
      : category === 'mushroom'
      ? 0xf97316
      : 0xa855f7;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.46, 18),
    new THREE.MeshBasicMaterial({ color: glowColor, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(ring);

  return group;
}

export function createBirthdayCakeModel(): THREE.Group {
  const group = new THREE.Group();

  const platterMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.85,
    roughness: 0.22,
  });
  const baseTierMat = new THREE.MeshStandardMaterial({
    color: 0xfda4af,
    roughness: 0.55,
    metalness: 0.08,
  });
  const topTierMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    roughness: 0.5,
    metalness: 0.08,
  });
  const icingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.35,
    metalness: 0.05,
  });

  // Pedestal table/stand
  const standLeg = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.28, 0.65, 12),
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 })
  );
  standLeg.position.y = 0.325;
  group.add(standLeg);

  const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.58, 0.08, 20), platterMat);
  platter.position.y = 0.68;
  group.add(platter);

  // Bottom Cake Tier
  const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.56, 0.38, 20), baseTierMat);
  tier1.position.y = 0.91;
  group.add(tier1);

  // Icing Drip Rim 1
  const rim1 = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.05, 8, 20), icingMat);
  rim1.rotation.x = Math.PI / 2;
  rim1.position.y = 1.1;
  group.add(rim1);

  // Top Cake Tier
  const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.3, 20), topTierMat);
  tier2.position.y = 1.25;
  group.add(tier2);

  // Icing Drip Rim 2
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.04, 8, 20), icingMat);
  rim2.rotation.x = Math.PI / 2;
  rim2.position.y = 1.4;
  group.add(rim2);

  // 3 Birthday Candles + Glowing Flames
  const candleColors = [0x38bdf8, 0xf59e0b, 0xec4899];
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  [
    [-0.14, 0.06],
    [0.14, 0.06],
    [0, -0.14],
  ].forEach(([cx, cz], idx) => {
    const candle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.24, 8),
      new THREE.MeshStandardMaterial({ color: candleColors[idx], roughness: 0.4 })
    );
    candle.position.set(cx, 1.52, cz);
    group.add(candle);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 8), flameMat);
    flame.position.set(cx, 1.69, cz);
    group.add(flame);
  });

  // Festive Floor Glow Ring
  const glowRing = new THREE.Mesh(
    new THREE.RingGeometry(0.75, 0.92, 24),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
  );
  glowRing.rotation.x = -Math.PI / 2;
  glowRing.position.y = 0.03;
  group.add(glowRing);

  const pointLight = new THREE.PointLight(0xfbbf24, 2.2, 6.5);
  pointLight.position.set(0, 1.9, 0);
  group.add(pointLight);

  return group;
}

export function createPlaneCabinModel(): {
  group: THREE.Group;
  rampDoor: THREE.Object3D;
  statusLightMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();

  // Battle Bus Party Interior Palette (Royal Blue + Amber Bus Trim + Cyan Disco Lights)
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65, metalness: 0.4 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.5, metalness: 0.38 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.45 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65, metalness: 0.2 });
  const windowMat = new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.8 });
  const ceilingStripMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  // Huge Spacious Battle Bus Cabin Floor (12.2m wide x 34m long)
  const floor = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.24, 34), floorMat);
  floor.position.set(0, -0.12, 0);
  group.add(floor);

  // Center Bus Rubber Aisle + Yellow Safety Stripes
  const centerPath = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 0.02, 30),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 })
  );
  centerPath.position.set(0, 0.008, 0);
  group.add(centerPath);

  [-1.55, 1.55].forEach((sx) => {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 30), trimMat);
    stripe.position.set(sx, 0.012, 0);
    group.add(stripe);
  });

  // High Battle Bus Ceiling (y = 4.45m)
  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.24, 34), wallMat);
  ceiling.position.set(0, 4.45, 0);
  group.add(ceiling);

  // Overhead Neon Cyan & Gold Party Light Strips
  [-2.2, 0, 2.2].forEach((lx, idx) => {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.08, 28),
      idx === 1 ? trimMat : ceilingStripMat
    );
    strip.position.set(lx, 4.31, 0);
    group.add(strip);
  });

  // Side Walls + Panoramic School Bus Windows
  [-5.95, 5.95].forEach((wx) => {
    const lowerWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.55, 34), wallMat);
    lowerWall.position.set(wx, 0.78, 0);
    group.add(lowerWall);

    const upperWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.45, 34), wallMat);
    upperWall.position.set(wx, 3.65, 0);
    group.add(upperWall);

    const interiorStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 33.6), trimMat);
    interiorStripe.position.set(wx, 1.48, 0);
    group.add(interiorStripe);

    for (let z = -15; z <= 15; z += 3.75) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.4, 0.65), wallMat);
      pillar.position.set(wx, 2.25, z);
      group.add(pillar);

      if (z < 15) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 2.4), windowMat);
        win.position.set(wx, 2.25, z + 1.875);
        group.add(win);
      }
    }
  });

  // Yellow Bus Bench Seats along Left and Right Walls (x = ±5.15)
  for (let z = -13; z <= 13; z += 2.2) {
    [-5.15, 5.15].forEach((sx) => {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.45, 1.35), seatMat);
      seat.position.set(sx, 0.22, z);
      group.add(seat);

      const back = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.0, 1.35), seatMat);
      back.position.set(sx + (sx < 0 ? -0.38 : 0.38), 0.72, z);
      group.add(back);
    });
  }

  // Front Driver Cockpit Bulkhead (z = +16.8) + Boombox Speaker Towers
  const frontWall = new THREE.Mesh(new THREE.BoxGeometry(11.8, 4.5, 0.32), wallMat);
  frontWall.position.set(0, 2.25, 16.85);
  group.add(frontWall);

  const cockpitDoor = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.6, 0.38), floorMat);
  cockpitDoor.position.set(0, 1.3, 16.8);
  group.add(cockpitDoor);

  [-3.8, 3.8].forEach((bx) => {
    const speaker = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 0.8), floorMat);
    speaker.position.set(bx, 1.2, 16.1);
    const woofer = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.12, 14), ceilingStripMat);
    woofer.rotation.x = Math.PI / 2;
    woofer.position.set(bx, 1.55, 15.65);
    group.add(speaker, woofer);
  });

  // Rear Bus Jump Ramp Door (hinged at z = -16.8, y = 0)
  const rampPivot = new THREE.Group();
  rampPivot.position.set(0, 0, -16.8);
  const rampDoor = new THREE.Mesh(new THREE.BoxGeometry(11.4, 4.3, 0.28), wallMat);
  rampDoor.position.set(0, 2.15, 0);
  const rampHazard = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.36, 0.34), trimMat);
  rampHazard.position.set(0, 0.4, 0);
  rampPivot.add(rampDoor, rampHazard);
  group.add(rampPivot);

  // Jump Status Beacon Light (Amber during countdown, Green when doors open)
  const statusLightMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.5,
  });
  const beacon = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.34, 0.28), statusLightMat);
  beacon.position.set(0, 4.05, -16.35);
  group.add(beacon);

  [-9, 0, 9].forEach((lz) => {
    const cabinLight = new THREE.PointLight(0x93c5fd, 2.5, 24);
    cabinLight.position.set(0, 3.9, lz);
    group.add(cabinLight);
  });

  return { group, rampDoor: rampPivot, statusLightMat };
}

export function createVendingMachineModel(): THREE.Group {
  const group = new THREE.Group();

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.38, metalness: 0.72 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x0891b2,
    emissiveIntensity: 0.7,
    roughness: 0.25,
    metalness: 0.6,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.8,
  });
  const screenMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

  // Main Machine Cabinet (1.5m wide x 2.55m tall x 1.1m deep)
  const body = new THREE.Mesh(createRoundedBoxGeometry(1.48, 2.55, 1.05, 0.08, 2), frameMat);
  body.position.y = 1.28;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Side Neon Rails
  [-0.75, 0.75].forEach((sx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.38, 0.9), accentMat);
    rail.position.set(sx, 1.28, 0);
    group.add(rail);
  });

  // Glowing Holographic Shop Window
  const windowPanel = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.22, 0.08), screenMat);
  windowPanel.position.set(-0.1, 1.48, 0.51);
  group.add(windowPanel);

  // Display Shelves + Novo Futuro Orb Inside Showcase
  [1.18, 1.5, 1.82].forEach((sy) => {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.04, 0.09), frameMat);
    shelf.position.set(-0.1, sy, 0.53);
    group.add(shelf);
  });
  const futureCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), goldMat);
  futureCore.position.set(-0.1, 1.67, 0.55);
  group.add(futureCore);

  // Keypad & Gold Coin Slot
  const keypad = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.45, 0.08), goldMat);
  keypad.position.set(0.52, 1.38, 0.52);
  group.add(keypad);

  // Pickup Dispenser Bay
  const dispenser = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.36, 0.14), accentMat);
  dispenser.position.set(-0.1, 0.46, 0.49);
  group.add(dispenser);

  // Top "LOJINHA / NOVO FUTURO" Crown Sign
  const topSign = new THREE.Mesh(createRoundedBoxGeometry(1.62, 0.38, 1.12, 0.06, 2), goldMat);
  topSign.position.set(0, 2.7, 0);
  group.add(topSign);

  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.25, 12, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beacon.position.y = 8.7;
  group.add(beacon);

  return group;
}

export function attachSantaHatToRig(rig: CharacterRig): THREE.Group {
  const hat = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 });
  const fluffMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.92 });

  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.044, 10, 22), fluffMat);
  brim.rotation.x = Math.PI / 2;
  brim.position.set(0, 0.28, 0);
  hat.add(brim);

  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.175, 0.34, 14), redMat);
  cone.position.set(0.02, 0.43, -0.02);
  cone.rotation.z = -0.24;
  cone.rotation.x = -0.18;
  cone.castShadow = true;
  hat.add(cone);

  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), fluffMat);
  pom.position.set(0.08, 0.58, -0.08);
  hat.add(pom);

  rig.head.add(hat);
  return hat;
}

export function createC4Model(): { group: THREE.Group; ledMat: THREE.MeshBasicMaterial } {
  const group = new THREE.Group();
  const blockMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.78, metalness: 0.08 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.6, metalness: 0.25 });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.72 });
  const lcdMat = new THREE.MeshBasicMaterial({ color: 0x84cc16 });
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  // Explosive brick pack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.3), blockMat);
  pack.castShadow = true;
  group.add(pack);

  // Two dark duct-tape straps
  const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.175, 0.32), strapMat);
  strapL.position.x = -0.11;
  const strapR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.175, 0.32), strapMat);
  strapR.position.x = 0.11;
  group.add(strapL, strapR);

  // Top detonator housing + LCD screen + keypad accent
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.055, 0.18), plateMat);
  housing.position.set(0, 0.1, 0);
  const lcd = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 0.06), lcdMat);
  lcd.position.set(0, 0.132, -0.035);
  group.add(housing, lcd);

  // Short whip antenna
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.22, 6), plateMat);
  antenna.position.set(0.14, 0.16, -0.09);
  antenna.rotation.z = -0.22;
  group.add(antenna);

  // Blinking armed LED beacon
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), ledMat);
  led.position.set(0, 0.142, 0.045);
  group.add(led);

  return { group, ledMat };
}

export function createJetPlaneModel(
  bodyColor = 0x475569,
  accentColor = 0xf59e0b
): { group: THREE.Group; wheels: THREE.Group[]; propellers: THREE.Object3D[]; exhaustFlames: THREE.Mesh[] } {
  const group = new THREE.Group();
  const wheels: THREE.Group[] = [];
  const propellers: THREE.Object3D[] = [];
  const exhaustFlames: THREE.Mesh[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.42, metalness: 0.58 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.35, metalness: 0.45 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.82 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.88, metalness: 0.08 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.92 });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0369a1,
    emissiveIntensity: 0.35,
    roughness: 0.08,
    metalness: 0.88,
    transparent: true,
    opacity: 0.78,
  });
  const afterburnerOuterMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.85,
  });
  const afterburnerInnerMat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.95,
  });
  const missileMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.4 });
  const redTipMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const greenTipMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });

  // Lift root so landing gear bottom rests at y = 0
  const airframe = new THREE.Group();
  airframe.position.y = 1.15;
  group.add(airframe);

  // 1. Sculpted Central Fuselage (+Z = forward)
  const midHull = new THREE.Mesh(createRoundedBoxGeometry(1.55, 0.96, 6.4, 0.26, 2), bodyMat);
  midHull.position.set(0, 0.08, -0.4);
  midHull.castShadow = true;
  airframe.add(midHull);

  const spine = new THREE.Mesh(createRoundedBoxGeometry(0.72, 0.42, 4.4, 0.16, 2), accentMat);
  spine.position.set(0, 0.62, -1.05);
  airframe.add(spine);

  // Sleek tapered nose cone
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.74, 3.6, 14), darkMetalMat);
  nose.rotation.x = Math.PI / 2;
  nose.scale.set(0.95, 1.0, 0.72);
  nose.position.set(0, 0.04, 4.55);
  nose.castShadow = true;
  airframe.add(nose);

  const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.04, 0.85, 6), chromeMat);
  pitot.rotation.x = Math.PI / 2;
  pitot.position.set(0, 0.04, 6.72);
  airframe.add(pitot);

  // 2. Bubble Cockpit Canopy with Metal Frame
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), canopyMat);
  canopy.scale.set(0.88, 0.74, 2.35);
  canopy.position.set(0, 0.66, 1.85);
  airframe.add(canopy);

  const canopyFrame = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.045, 6, 14), darkMetalMat);
  canopyFrame.position.set(0, 0.56, 2.2);
  canopyFrame.scale.set(0.98, 0.72, 1);
  airframe.add(canopyFrame);

  // 3. Side Air Intakes + Spinning Turbofan Disks
  [-0.96, 0.96].forEach((ix) => {
    const intake = new THREE.Mesh(createRoundedBoxGeometry(0.56, 0.58, 3.2, 0.12, 1), darkMetalMat);
    intake.position.set(ix, -0.02, 0.55);
    airframe.add(intake);

    const fan = new THREE.Group();
    fan.position.set(ix, -0.02, 2.12);
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.04), chromeMat);
    const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.04), chromeMat);
    fan.add(blade1, blade2);
    airframe.add(fan);
    propellers.push(fan);
  });

  // 4. Swept Delta Main Wings (ExtrudeGeometry with bevel)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0.65, 1.3);
  wingShape.lineTo(5.6, -1.8);
  wingShape.lineTo(5.6, -2.55);
  wingShape.lineTo(0.65, -2.35);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  wingGeo.rotateX(-Math.PI / 2);

  const rightWing = new THREE.Mesh(wingGeo, bodyMat);
  rightWing.position.set(0, -0.06, 0.2);
  rightWing.castShadow = true;
  airframe.add(rightWing);

  const leftWing = rightWing.clone();
  leftWing.scale.x = -1;
  airframe.add(leftWing);

  // Wing Accent Stripes & Nav Lights
  [-1, 1].forEach((side) => {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.21, 0.55), accentMat);
    stripe.position.set(side * 3.15, 0.01, -0.85);
    stripe.rotation.y = side * 0.52;
    airframe.add(stripe);

    const navLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 8),
      side < 0 ? redTipMat : greenTipMat
    );
    navLight.position.set(side * 5.65, 0.02, -2.05);
    airframe.add(navLight);

    // Under-wing Air-to-Ground Missiles
    [2.55, 4.15].forEach((mx) => {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.8), darkMetalMat);
      pylon.position.set(side * mx, -0.22, -0.75 - mx * 0.22);
      const missileBody = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1.85, 8), missileMat);
      missileBody.rotation.x = Math.PI / 2;
      missileBody.position.set(side * mx, -0.4, -0.65 - mx * 0.22);
      const mTip = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.34, 8), redTipMat);
      mTip.rotation.x = Math.PI / 2;
      mTip.position.set(side * mx, -0.4, 0.44 - mx * 0.22);
      airframe.add(pylon, missileBody, mTip);
    });
  });

  // 5. Horizontal Stabilizers & Twin Canted Vertical Tail Fins
  const stabShape = new THREE.Shape();
  stabShape.moveTo(0.45, 0.6);
  stabShape.lineTo(2.4, -0.8);
  stabShape.lineTo(2.4, -1.35);
  stabShape.lineTo(0.45, -1.1);
  stabShape.closePath();
  const stabGeo = new THREE.ExtrudeGeometry(stabShape, { depth: 0.09, bevelEnabled: false });
  stabGeo.rotateX(-Math.PI / 2);
  const stabR = new THREE.Mesh(stabGeo, bodyMat);
  stabR.position.set(0, -0.02, -3.2);
  const stabL = stabR.clone();
  stabL.scale.x = -1;
  airframe.add(stabR, stabL);

  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(-1.35, 1.95);
  finShape.lineTo(-2.15, 1.95);
  finShape.lineTo(-1.95, 0);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
  finGeo.rotateY(-Math.PI / 2);
  [-0.78, 0.78].forEach((fx) => {
    const fin = new THREE.Mesh(finGeo, accentMat);
    fin.position.set(fx, 0.35, -2.55);
    fin.rotation.z = fx < 0 ? 0.24 : -0.24;
    fin.castShadow = true;
    airframe.add(fin);
  });

  // 6. Twin Jet Exhaust Nozzles + Dynamic Afterburner Cones
  [-0.44, 0.44].forEach((ex) => {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.9, 12), darkMetalMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(ex, 0.05, -3.9);
    airframe.add(nozzle);

    const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.6, 10), afterburnerOuterMat);
    flameOuter.rotation.x = -Math.PI / 2;
    flameOuter.position.set(ex, 0.05, -5.55);
    flameOuter.visible = false;
    airframe.add(flameOuter);

    const flameInner = new THREE.Mesh(new THREE.ConeGeometry(0.15, 1.65, 8), afterburnerInnerMat);
    flameInner.rotation.x = -Math.PI / 2;
    flameInner.position.set(ex, 0.05, -5.05);
    flameInner.visible = false;
    airframe.add(flameInner);

    exhaustFlames.push(flameOuter, flameInner);
  });

  // 7. Tricycle Landing Gear Wheels (resting flush at y = 0)
  const wheelCoords: Array<[number, number, number]> = [
    [0, 0.26, 2.65],
    [-1.4, 0.3, -1.2],
    [1.4, 0.3, -1.2],
  ];
  wheelCoords.forEach(([wx, wy, wz]) => {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.92, 6), chromeMat);
    strut.position.set(wx, wy + 0.45, wz);
    group.add(strut);

    const wGroup = new THREE.Group();
    wGroup.position.set(wx, wy, wz);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(wy, wy, 0.2, 12), tireMat);
    tire.rotation.z = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(wy * 0.5, wy * 0.5, 0.22, 8), chromeMat);
    rim.rotation.z = Math.PI / 2;
    wGroup.add(tire, rim);
    group.add(wGroup);
    wheels.push(wGroup);
  });

  return { group, wheels, propellers, exhaustFlames };
}





