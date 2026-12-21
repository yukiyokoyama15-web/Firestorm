import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

export type R15BoneName =
  | 'HumanoidRoot'
  | 'LowerTorso'
  | 'UpperTorso'
  | 'Head'
  | 'LeftUpperArm'
  | 'LeftLowerArm'
  | 'LeftHand'
  | 'RightUpperArm'
  | 'RightLowerArm'
  | 'RightHand'
  | 'LeftUpperLeg'
  | 'LeftLowerLeg'
  | 'LeftFoot'
  | 'RightUpperLeg'
  | 'RightLowerLeg'
  | 'RightFoot';

export interface R15BoneRig {
  rootGroup: THREE.Group;
  skeleton: THREE.Skeleton;
  bones: Record<R15BoneName, THREE.Bone>;
  rightHandWeaponAnchor: THREE.Group;
  upperTorsoGearAnchor: THREE.Group;
  headGearAnchor: THREE.Group;
}

interface PreparedPartTemplate {
  name: string;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

const BONE_ORDER: R15BoneName[] = [
  'HumanoidRoot',
  'LowerTorso',
  'UpperTorso',
  'Head',
  'LeftUpperArm',
  'LeftLowerArm',
  'LeftHand',
  'RightUpperArm',
  'RightLowerArm',
  'RightHand',
  'LeftUpperLeg',
  'LeftLowerLeg',
  'LeftFoot',
  'RightUpperLeg',
  'RightLowerLeg',
  'RightFoot',
];

const BONE_INDEX: Record<R15BoneName, number> = BONE_ORDER.reduce(
  (acc, name, idx) => {
    acc[name] = idx;
    return acc;
  },
  {} as Record<R15BoneName, number>
);

let cachedTemplatesPromise: Promise<PreparedPartTemplate[]> | null = null;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function makeFabricTexture(
  baseHex: string,
  accentHex: string,
  stripeHex: string,
  variant: 'hoodie' | 'pants' | 'boots' | 'skin' | 'mask' | 'hat'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  if (variant === 'hoodie') {
    // Sakura Season 1 pink/crimson weave + cherry blossom petals + gold accent trim
    const grad = ctx.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, baseHex);
    grad.addColorStop(0.55, accentHex);
    grad.addColorStop(1, '#9f1239');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 256; i += 16) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
    ctx.fillStyle = stripeHex;
    ctx.fillRect(0, 22, 256, 12);
    ctx.fillRect(0, 212, 256, 10);

    // Subtle blossom dots
    ctx.fillStyle = 'rgba(255,241,242,0.55)';
    for (let p = 0; p < 18; p++) {
      const px = (p * 53) % 240 + 8;
      const py = (p * 89) % 240 + 8;
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (variant === 'pants') {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 256; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
    }
    ctx.fillStyle = accentHex;
    ctx.fillRect(118, 0, 14, 256);
    ctx.fillStyle = stripeHex;
    ctx.fillRect(132, 0, 4, 256);
  } else if (variant === 'boots') {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 180, 256, 76);
    ctx.fillStyle = stripeHex;
    ctx.fillRect(0, 168, 256, 12);
  } else if (variant === 'mask') {
    const grad = ctx.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, baseHex);
    grad.addColorStop(1, accentHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = stripeHex;
    ctx.fillRect(0, 108, 256, 14);
  } else if (variant === 'hat') {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 256, 92);
    ctx.fillStyle = stripeHex;
    ctx.fillRect(0, 88, 256, 8);
  } else {
    // Natural skin subtle gradient
    const grad = ctx.createRadialGradient(128, 128, 24, 128, 128, 150);
    grad.addColorStop(0, baseHex);
    grad.addColorStop(1, accentHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

const textureLoader = new THREE.TextureLoader();
const rinoTextureCache = new Map<string, THREE.Texture>();

function loadRinoTexture(fileName: string, fallbackVariant: 'hoodie' | 'pants' | 'boots' | 'skin' | 'mask' | 'hat'): THREE.Texture {
  if (rinoTextureCache.has(fileName)) {
    return rinoTextureCache.get(fileName)!;
  }

  const primaryUrl = `/textures/rino/${fileName}`;
  const fallbackUrl = `/AAA/${fileName}`;

  const tex = textureLoader.load(
    primaryUrl,
    (loadedTex) => {
      loadedTex.colorSpace = THREE.SRGBColorSpace;
      loadedTex.wrapS = THREE.ClampToEdgeWrapping;
      loadedTex.wrapT = THREE.ClampToEdgeWrapping;
      loadedTex.minFilter = THREE.LinearMipmapLinearFilter;
      loadedTex.magFilter = THREE.LinearFilter;
      loadedTex.generateMipmaps = true;
      loadedTex.needsUpdate = true;
    },
    undefined,
    () => {
      // Fallback to /AAA/ path if /textures/rino/ was not reached
      textureLoader.load(
        fallbackUrl,
        (fbTex) => {
          tex.image = fbTex.image;
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = true;
          tex.needsUpdate = true;
        },
        undefined,
        () => {
          // If network failed completely, fall back to procedural texture
          const procedural = makeFabricTexture('#f43f5e', '#e11d48', '#fde68a', fallbackVariant);
          (tex as any).image = procedural.image;
          tex.needsUpdate = true;
        }
      );
    }
  );

  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;

  rinoTextureCache.set(fileName, tex);
  return tex;
}

function buildPartMaterial(meshName: string): THREE.MeshStandardMaterial {
  const n = meshName.toLowerCase();

  // Mesh_0005 (Sakura Kimono Hoodie / Shirt)
  if (n.includes('0005')) {
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: loadRinoTexture('SHIRT.png', 'hoodie'),
      roughness: 0.52,
      metalness: 0.08,
      side: THREE.DoubleSide,
      alphaTest: 0.22,
      depthWrite: true,
    });
  }

  // Mesh_0004 (Sakura Pants with Dragon/Floral Painting)
  if (n.includes('0004')) {
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: loadRinoTexture('PAINT.png', 'pants'),
      roughness: 0.65,
      metalness: 0.06,
      side: THREE.DoubleSide,
      alphaTest: 0.15,
      depthWrite: true,
    });
  }

  // Mesh_0008 (Sakura Shoes / High-tops)
  if (n.includes('0008')) {
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: loadRinoTexture('SHOE.png', 'boots'),
      roughness: 0.42,
      metalness: 0.14,
      side: THREE.DoubleSide,
      alphaTest: 0.12,
      depthWrite: true,
    });
  }

  // Mesh_0011 (Sakura Kitsune Oni Face Mask)
  if (n.includes('0011')) {
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: loadRinoTexture('MASK.png', 'mask'),
      roughness: 0.32,
      metalness: 0.24,
      side: THREE.DoubleSide,
      alphaTest: 0.35,
      depthWrite: true,
    });
  }

  // Mesh_0014 (Sakura Hairstyle / Straw Hat Accent)
  if (n.includes('0014')) {
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: loadRinoTexture('HAIR.png', 'hat'),
      roughness: 0.62,
      metalness: 0.08,
      side: THREE.DoubleSide,
      alphaTest: 0.42,
      depthWrite: true,
    });
  }

  // Mesh_0002 (Skin, Chest, Forearms, Hands, Face)
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: loadRinoTexture('SKIN.png', 'skin'),
    roughness: 0.58,
    metalness: 0.03,
    side: THREE.DoubleSide,
    depthWrite: true,
  });
}

const RINO_TARGET_HEIGHT = 2.12;

function computeR15WeightsForVertex(
  x: number,
  y: number,
  z: number,
  meshName: string
): [number, number, number, number, number, number, number, number] {
  const weights: Array<{ bone: R15BoneName; w: number }> = [];
  const add = (bone: R15BoneName, w: number) => {
    if (w > 0.0001) weights.push({ bone, w });
  };

  const n = meshName.toLowerCase();
  const isPants = n.includes('0004');
  const isShirt = n.includes('0005');
  const isShoes = n.includes('0008');
  const isHeadMesh = n.includes('0011') || n.includes('0014');

  if (isHeadMesh) {
    // Mask (Mesh_0011) and Hair (Mesh_0014) belong 100% to Head so it turns freely
    add('Head', 1);
  } else if (isShoes) {
    // Shoes follow Foot with smooth ankle overlap near the cuff
    const t = smoothstep(0.11, 0.18, y);
    const isLeft = x < 0;
    if (t > 0.001) add(isLeft ? 'LeftLowerLeg' : 'RightLowerLeg', t * 0.45);
    add(isLeft ? 'LeftFoot' : 'RightFoot', 1 - t * 0.45);
  } else if (!isPants && !isShirt && y >= 1.66 && Math.abs(x) <= 0.16) {
    // Skin (Mesh_0002) neck & skull: smooth neck transition from 1.66 to 1.77, full Head above 1.77
    const headW = smoothstep(1.66, 1.77, y);
    if (headW > 0.001) add('Head', headW);
    if (1 - headW > 0.001) add('UpperTorso', 1 - headW);
  } else {
    // Arm threshold in 2.12m coordinates: clean gap between torso and arms
    const armThresh = y < 1.38 ? 0.235 : 0.235 - smoothstep(1.38, 1.66, y) * 0.085;
    if (!isPants && y >= 0.86 && y <= 1.69 && Math.abs(x) > armThresh) {
      const isLeft = x < 0;
      const upperArm: R15BoneName = isLeft ? 'LeftUpperArm' : 'RightUpperArm';
      const lowerArm: R15BoneName = isLeft ? 'LeftLowerArm' : 'RightLowerArm';
      const hand: R15BoneName = isLeft ? 'LeftHand' : 'RightHand';

      // Smooth deltoid blend into UpperTorso so arms pivot smoothly without pinching
      const shoulderBlend =
        y > 1.44 ? smoothstep(armThresh - 0.02, armThresh + 0.065, Math.abs(x)) : 1;
      const torsoWeight = 1 - shoulderBlend;
      if (torsoWeight > 0.001) add('UpperTorso', torsoWeight);

      if (y >= 1.44) {
        add(upperArm, shoulderBlend);
      } else if (y >= 1.25) {
        // Smooth elbow capsule blend (1.25 .. 1.44)
        const t = smoothstep(1.25, 1.44, y);
        add(upperArm, shoulderBlend * t);
        add(lowerArm, shoulderBlend * (1 - t));
      } else if (y >= 1.15) {
        add(lowerArm, shoulderBlend);
      } else if (y >= 1.03) {
        // Smooth wrist capsule blend (1.03 .. 1.15)
        const t = smoothstep(1.03, 1.15, y);
        add(lowerArm, shoulderBlend * t);
        add(hand, shoulderBlend * (1 - t));
      } else {
        add(hand, shoulderBlend);
      }
    } else if (y >= 1.12 || (!isPants && y >= 0.98)) {
      // Torso, Spine/Waist, and Jacket Collar
      if (isShirt && y >= 1.67 && Math.abs(x) <= 0.14 && z > -0.02) {
        // Only front-most neck trim subtly follows head; back hood stays on UpperTorso
        add('Head', 0.15);
        add('UpperTorso', 0.85);
      } else if (y >= 1.34) {
        add('UpperTorso', 1);
      } else if (y >= 1.12) {
        // Smooth mid-spine twist & flex zone (1.12 .. 1.34)
        const t = smoothstep(1.12, 1.34, y);
        add('UpperTorso', t);
        add('LowerTorso', 1 - t);
      } else {
        add('LowerTorso', 1);
      }
    } else {
      // Hips + Left/Right Legs with smooth hip, knee, and ankle joints
      const isLeft = x < 0;
      const upperLeg: R15BoneName = isLeft ? 'LeftUpperLeg' : 'RightUpperLeg';
      const lowerLeg: R15BoneName = isLeft ? 'LeftLowerLeg' : 'RightLowerLeg';
      const foot: R15BoneName = isLeft ? 'LeftFoot' : 'RightFoot';

      const hipBlend = y >= 0.86 ? smoothstep(0.86, 1.08, y) : 0;
      const crotchSoft = y >= 0.80 && Math.abs(x) < 0.06 ? (1 - Math.abs(x) / 0.06) * 0.45 : 0;
      const pelvisW = Math.min(1, Math.max(hipBlend, crotchSoft));
      if (pelvisW > 0.001) add('LowerTorso', pelvisW);

      const legW = 1 - pelvisW;
      if (legW > 0.001) {
        if (y >= 0.66) {
          add(upperLeg, legW);
        } else if (y >= 0.49) {
          // Smooth knee capsule blend (0.49 .. 0.66)
          const t = smoothstep(0.49, 0.66, y);
          add(upperLeg, legW * t);
          add(lowerLeg, legW * (1 - t));
        } else if (y >= 0.21) {
          add(lowerLeg, legW);
        } else {
          // Smooth ankle capsule blend (0.11 .. 0.21)
          const t = smoothstep(0.11, 0.21, y);
          add(lowerLeg, legW * t);
          add(foot, legW * (1 - t));
        }
      }
    }
  }

  if (weights.length === 0) {
    weights.push({ bone: 'LowerTorso', w: 1 });
  }

  // Merge duplicates & sort top 4
  const merged = new Map<number, number>();
  for (const item of weights) {
    const idx = BONE_INDEX[item.bone];
    merged.set(idx, (merged.get(idx) || 0) + item.w);
  }
  const top = Array.from(merged.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const sum = top.reduce((s, [, w]) => s + w, 0) || 1;
  while (top.length < 4) top.push([0, 0]);

  return [
    top[0][0],
    top[1][0],
    top[2][0],
    top[3][0],
    top[0][1] / sum,
    top[1][1] / sum,
    top[2][1] / sum,
    top[3][1] / sum,
  ];
}

async function loadAndPrepareTemplates(): Promise<PreparedPartTemplate[]> {
  const res = await fetch('/models/season1.fbx');
  if (!res.ok) {
    throw new Error(`Falha ao carregar SEASON 1 FBX (${res.status})`);
  }
  const arrayBuffer = await res.arrayBuffer();

  // Prevent external texture 404 requests from D:\1k charr\... references
  const manager = new THREE.LoadingManager();
  const dummyPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  manager.setURLModifier((url) => {
    const lower = url.toLowerCase();
    if (lower.includes('tex_0018') || lower.includes('skin')) return '/textures/rino/SKIN.png';
    if (lower.includes('tex_0036') || lower.includes('paint')) return '/textures/rino/PAINT.png';
    if (lower.includes('tex_0045') || lower.includes('shirt')) return '/textures/rino/SHIRT.png';
    if (lower.includes('tex_0027') || lower.includes('shoe')) return '/textures/rino/SHOE.png';
    if (lower.includes('tex_0054') || lower.includes('mask')) return '/textures/rino/MASK.png';
    if (lower.includes('tex_0117') || lower.includes('hair')) return '/textures/rino/HAIR.png';
    if (/\.(png|jpg|jpeg|tga|bmp|dds)$/i.test(url)) return dummyPng;
    return url;
  });

  const loader = new FBXLoader(manager);
  const rawGroup = loader.parse(arrayBuffer, '');
  rawGroup.updateMatrixWorld(true);

  const bbox = new THREE.Box3().setFromObject(rawGroup);
  const rawHeight = Math.max(0.01, bbox.max.y - bbox.min.y);
  const scale = RINO_TARGET_HEIGHT / rawHeight;
  const minY = bbox.min.y;
  const centerX = (bbox.min.x + bbox.max.x) * 0.5;
  const centerZ = (bbox.min.z + bbox.max.z) * 0.5;

  const templates: PreparedPartTemplate[] = [];
  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();

  rawGroup.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;

    const geom = mesh.geometry.clone();
    const posAttr = geom.attributes.position as THREE.BufferAttribute;
    const normAttr = geom.attributes.normal as THREE.BufferAttribute | undefined;
    normalMat.getNormalMatrix(mesh.matrixWorld);

    const count = posAttr.count;
    const skinIndices = new Uint16Array(count * 4);
    const skinWeights = new Float32Array(count * 4);

    for (let i = 0; i < count; i++) {
      tmpPos.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
      const nx = (tmpPos.x - centerX) * scale;
      const ny = (tmpPos.y - minY) * scale;
      const nz = (tmpPos.z - centerZ) * scale;
      posAttr.setXYZ(i, nx, ny, nz);

      if (normAttr) {
        tmpNorm.fromBufferAttribute(normAttr, i).applyMatrix3(normalMat).normalize();
        normAttr.setXYZ(i, tmpNorm.x, tmpNorm.y, tmpNorm.z);
      }

      const [i0, i1, i2, i3, w0, w1, w2, w3] = computeR15WeightsForVertex(nx, ny, nz, mesh.name);
      const base = i * 4;
      skinIndices[base] = i0;
      skinIndices[base + 1] = i1;
      skinIndices[base + 2] = i2;
      skinIndices[base + 3] = i3;
      skinWeights[base] = w0;
      skinWeights[base + 1] = w1;
      skinWeights[base + 2] = w2;
      skinWeights[base + 3] = w3;
    }

    posAttr.needsUpdate = true;
    if (normAttr) {
      normAttr.needsUpdate = true;
    } else {
      geom.computeVertexNormals();
    }
    geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    geom.userData.sharedFbxAsset = true;

    const mat = buildPartMaterial(mesh.name);
    mat.userData.sharedFbxAsset = true;

    templates.push({
      name: mesh.name,
      geometry: geom,
      material: mat,
    });
  });

  return templates;
}

function instantiateR15RigFromTemplates(templates: PreparedPartTemplate[]): R15BoneRig {
  const rootGroup = new THREE.Group();

  const bones = {} as Record<R15BoneName, THREE.Bone>;
  for (const name of BONE_ORDER) {
    const b = new THREE.Bone();
    b.name = name;
    bones[name] = b;
  }

  // Exact R15 humanoid bone hierarchy & anatomical joint pivots for 2.12m Rino
  bones.HumanoidRoot.position.set(0, 0, 0);
  bones.LowerTorso.position.set(0, 1.04, 0);
  bones.UpperTorso.position.set(0, 0.22, 0.0);
  bones.Head.position.set(-0.02, 0.46, 0.045);

  bones.LeftUpperArm.position.set(-0.25, 0.34, -0.06);
  bones.LeftLowerArm.position.set(-0.08, -0.25, -0.01);
  bones.LeftHand.position.set(-0.035, -0.26, 0.06);

  bones.RightUpperArm.position.set(0.25, 0.34, -0.08);
  bones.RightLowerArm.position.set(0.06, -0.25, -0.055);
  bones.RightHand.position.set(0.055, -0.26, 0.06);

  bones.LeftUpperLeg.position.set(-0.14, -0.05, 0.02);
  bones.LeftLowerLeg.position.set(-0.055, -0.415, -0.015);
  bones.LeftFoot.position.set(-0.11, -0.44, 0.04);

  bones.RightUpperLeg.position.set(0.137, -0.05, -0.005);
  bones.RightLowerLeg.position.set(0.047, -0.42, -0.02);
  bones.RightFoot.position.set(0.085, -0.435, -0.035);

  bones.HumanoidRoot.add(bones.LowerTorso);
  bones.LowerTorso.add(bones.UpperTorso);
  bones.UpperTorso.add(bones.Head);

  bones.UpperTorso.add(bones.LeftUpperArm);
  bones.LeftUpperArm.add(bones.LeftLowerArm);
  bones.LeftLowerArm.add(bones.LeftHand);

  bones.UpperTorso.add(bones.RightUpperArm);
  bones.RightUpperArm.add(bones.RightLowerArm);
  bones.RightLowerArm.add(bones.RightHand);

  bones.LowerTorso.add(bones.LeftUpperLeg);
  bones.LeftUpperLeg.add(bones.LeftLowerLeg);
  bones.LeftLowerLeg.add(bones.LeftFoot);

  bones.LowerTorso.add(bones.RightUpperLeg);
  bones.RightUpperLeg.add(bones.RightLowerLeg);
  bones.RightLowerLeg.add(bones.RightFoot);

  rootGroup.add(bones.HumanoidRoot);

  // Attachment anchor positioned squarely inside Rino's right palm
  const rightHandWeaponAnchor = new THREE.Group();
  rightHandWeaponAnchor.position.set(0.0, -0.10, 0.045);
  bones.RightHand.add(rightHandWeaponAnchor);

  const upperTorsoGearAnchor = new THREE.Group();
  upperTorsoGearAnchor.position.set(0, -0.22, -0.01);
  bones.UpperTorso.add(upperTorsoGearAnchor);

  const headGearAnchor = new THREE.Group();
  headGearAnchor.position.set(0, -0.02, -0.02);
  bones.Head.add(headGearAnchor);

  rootGroup.updateMatrixWorld(true);

  const boneArray = BONE_ORDER.map((n) => bones[n]);
  const skeleton = new THREE.Skeleton(boneArray);

  for (const tpl of templates) {
    const skinned = new THREE.SkinnedMesh(tpl.geometry, tpl.material);
    skinned.name = tpl.name;
    skinned.castShadow = true;
    skinned.receiveShadow = true;
    skinned.frustumCulled = false;
    skinned.bind(skeleton);
    rootGroup.add(skinned);
  }

  return {
    rootGroup,
    skeleton,
    bones,
    rightHandWeaponAnchor,
    upperTorsoGearAnchor,
    headGearAnchor,
  };
}

export function loadAndRigRinoFbx(onReady: (rig: R15BoneRig) => void) {
  if (!cachedTemplatesPromise) {
    cachedTemplatesPromise = loadAndPrepareTemplates().catch((err) => {
      console.warn('[FBX R15 Rigging fallback]', err);
      cachedTemplatesPromise = null;
      return [];
    });
  }
  cachedTemplatesPromise.then((templates) => {
    if (templates.length > 0) {
      onReady(instantiateR15RigFromTemplates(templates));
    }
  });
}
