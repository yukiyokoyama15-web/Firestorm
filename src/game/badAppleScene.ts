import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import badAppleAudioUrl from '../../Bad Apple__ - 4K _ 60fps _ Lyrics [0n3jW9vlH70].mp3';
import {
  createTouhouFigure,
  resetTouhouPose,
  TouhouCastId,
  TouhouFigureRig,
} from './badAppleCharacters';
import { CharacterRig, createCharacterModel, syncFbxR15Bones } from './models';
import { CharacterId } from './types';

export type BadAppleVisualMode = 'pure' | 'contour';
export type BadAppleCastMode = 'firestorm' | 'touhou';

export interface BadAppleTelemetry {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isMuted: boolean;
  actIndex: number;
  actTitle: string;
  lyricJp: string;
  lyricPt: string;
  visualMode: BadAppleVisualMode;
  castMode: BadAppleCastMode;
  beatEnergy: number;
}

interface NotanUniforms {
  uBaResolution: { value: THREE.Vector2 };
  uBaMode: { value: number };
  uBaInvert: { value: number };
  uBaParamA: { value: number };
  uBaParamB: { value: number };
  uBaParamC: { value: number };
  uBaContour: { value: number };
}

interface ActorEntry {
  id: TouhouCastId;
  rig: TouhouFigureRig;
  matPure: THREE.MeshBasicMaterial;
  matContour: THREE.MeshStandardMaterial;
  appliedMode: BadAppleVisualMode | null;
}

interface FirestormEntry {
  id: CharacterId;
  rig: CharacterRig;
  adapter: TouhouFigureRig;
  restBodyPos: THREE.Vector3;
  restTorsoPos: THREE.Vector3;
  restHeadPos: THREE.Vector3;
  restLeftArmPos: THREE.Vector3;
  restRightArmPos: THREE.Vector3;
  restLeftElbowPos: THREE.Vector3;
  restRightElbowPos: THREE.Vector3;
  restLeftLegPos: THREE.Vector3;
  restRightLegPos: THREE.Vector3;
  restLeftKneePos: THREE.Vector3;
  restRightKneePos: THREE.Vector3;
  appliedMode: BadAppleVisualMode | null;
  fbxAppliedMode: BadAppleVisualMode | null;
}

interface TimedLyric {
  start: number;
  end: number;
  jp: string;
  pt: string;
}

const END_SECONDS = 218.0;

const TOUHOU_CAST: TouhouCastId[] = [
  'reimu',
  'marisa',
  'sakuya',
  'remilia',
  'flandre',
  'youmu',
  'yuyuko',
  'komachi',
  'eiki',
  'mokou',
  'kaguya',
  'lunasa',
  'merlin',
  'lyrica',
  'reisen',
  'sanae',
  'yukari',
  'aya',
  'suika',
  'alice',
];

const FIRESTORM_CAST_IDS: CharacterId[] = [
  'kael',
  'hayato',
  'valk',
  'krono',
  'alok',
  'kelly',
  'wukong',
  'rino',
  'goku',
  'naruto',
  'sasuke',
  'kakashi',
];

// All simultaneous act casts map to distinct Firestorm characters.
const ROLE_TO_FIRESTORM: Record<TouhouCastId, CharacterId> = {
  reimu: 'kael',
  marisa: 'valk',
  sakuya: 'krono',
  remilia: 'rino',
  flandre: 'kelly',
  youmu: 'hayato',
  yuyuko: 'kakashi',
  komachi: 'sasuke',
  eiki: 'krono',
  mokou: 'goku',
  kaguya: 'kelly',
  lunasa: 'alok',
  merlin: 'naruto',
  lyrica: 'valk',
  reisen: 'wukong',
  sanae: 'naruto',
  yukari: 'kael',
  aya: 'hayato',
  suika: 'wukong',
  alice: 'kelly',
};

function applyNotanMatSkippingFx(obj: THREE.Object3D, mat: THREE.Material, tagSharedFbx: boolean) {
  if (obj.userData?.baSkipNotan) return;
  const m = obj as THREE.Mesh;
  if (m.isMesh) {
    m.material = mat;
    if (tagSharedFbx && m.geometry) {
      m.geometry.userData.sharedFbxAsset = true;
    }
  }
  for (const child of obj.children) {
    applyNotanMatSkippingFx(child, mat, tagSharedFbx);
  }
}

const TIMED_LYRICS: TimedLyric[] = [
  { start: 0.4, end: 14.8, jp: '— Bad Apple!! · Remake 3D —', pt: 'Código 25112015 · Reconstrução Completa em 3D' },
  { start: 14.8, end: 28.8, jp: '♪ Instrumental · Marisa ♪', pt: 'Voo na vassoura sobre a Mansão Scarlet' },
  { start: 28.8, end: 35.6, jp: '流れてく 時の中ででも', pt: 'Mesmo no fluir do tempo...' },
  { start: 35.6, end: 42.6, jp: '気だるさが ほらグルグル廻って', pt: 'A apatia gira em círculos ao redor' },
  { start: 42.6, end: 49.6, jp: '私から 離れる心も', pt: 'E o coração que se afasta de mim...' },
  { start: 49.6, end: 56.6, jp: '見えないわ そう知らない', pt: 'Não consigo ver, nem sequer saber' },
  { start: 56.6, end: 63.6, jp: '自分から 動くこともなく', pt: 'Sem conseguir me mover por conta própria' },
  { start: 63.6, end: 70.6, jp: '時の隙間に 流され続けて', pt: 'Sigo levada pelas frestas do tempo' },
  { start: 70.6, end: 77.6, jp: '知らないわ 周りのことなど', pt: 'Não sei de nada ao meu redor' },
  { start: 77.6, end: 84.6, jp: '私は私 それだけ', pt: 'Eu sou apenas eu, e nada mais' },
  { start: 84.6, end: 91.6, jp: '夢見てる？ なにも見てない？', pt: 'Estou sonhando? Ou não vejo nada?' },
  { start: 91.6, end: 98.6, jp: '語るも無駄な 自分の言葉', pt: 'Minhas próprias palavras já são vãs' },
  { start: 98.6, end: 105.6, jp: '悲しむなんて 疲れるだけよ', pt: 'Entristecer-se só traz cansaço' },
  { start: 105.6, end: 111.8, jp: '何も感じず 過ごせばいいの', pt: 'Basta seguir sem sentir mais nada' },
  { start: 111.8, end: 125.6, jp: '♪ Solo · Irmãs Prismriver ♪', pt: 'Teclado · Trompete · Violino' },
  { start: 125.6, end: 132.6, jp: '戸惑う言葉 与えられても', pt: 'Mesmo diante de palavras confusas' },
  { start: 132.6, end: 139.6, jp: '自分の心 ただ上の空', pt: 'Meu coração apenas vaga no vazio' },
  { start: 139.6, end: 146.6, jp: 'もし私から 動くのならば', pt: 'Mas se eu decidir dar o primeiro passo...' },
  { start: 146.6, end: 153.6, jp: 'すべて変えるのなら 黒にする', pt: 'Se for mudar tudo, pintarei de preto!' },
  { start: 153.6, end: 160.6, jp: 'こんな自分に 未来はあるの？', pt: 'Existe futuro para alguém como eu?' },
  { start: 160.6, end: 167.6, jp: 'こんな世界に 私はいるの？', pt: 'Ainda existo dentro desse mundo?' },
  { start: 167.6, end: 174.6, jp: '今切ないの？ 今悲しいの？', pt: 'É dor agora? É tristeza agora?' },
  { start: 174.6, end: 181.6, jp: '自分の事も わからないまま', pt: 'Sem sequer compreender a mim mesmo' },
  { start: 181.6, end: 188.6, jp: '動くのならば すべて壊すの', pt: 'Se eu me mover, quebrarei tudo!' },
  { start: 188.6, end: 195.6, jp: '悲しむならば 私の心', pt: 'Se há tristeza, meu coração se torna branco' },
  { start: 195.6, end: 202.6, jp: 'あなたのことも 私のことも', pt: 'Tudo sobre você e sobre mim...' },
  { start: 202.6, end: 209.6, jp: '重い瞼を 開けたのならば', pt: 'Se abrir os olhos pesados, tudo vira negro!' },
  { start: 209.6, end: 218.0, jp: '— Bad Apple!! · Fim —', pt: 'Obrigado por assistir!' },
];

const _tmpVec = new THREE.Vector3();
const _tmpVec2 = new THREE.Vector2();
const _tmpMat4 = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();
const _tmpEuler = new THREE.Euler();

const NOTAN_GLSL_COMMON = /* glsl */ `
uniform vec2 uBaResolution;
uniform float uBaMode;
uniform float uBaInvert;
uniform float uBaParamA;
uniform float uBaParamB;
uniform float uBaParamC;
uniform float uBaContour;

float baIsWhiteBg(vec2 uv) {
  float aspect = uBaResolution.x / max(uBaResolution.y, 1.0);
  vec2 p = uv - vec2(0.5);
  float w = 0.0;
  if (uBaMode < 0.5) {
    w = uBaInvert;
  } else if (uBaMode < 1.5) {
    // Mode 1: Vertical curtain / 50-50 split (ParamA = splitX, ParamB = tilt)
    float xLine = uv.x + p.y * uBaParamB;
    w = smoothstep(uBaParamA - 0.002, uBaParamA + 0.002, xLine);
    w = mix(w, 1.0 - w, step(0.5, uBaInvert));
  } else if (uBaMode < 2.5) {
    // Mode 2: Horizontal split (ParamA = splitY)
    w = smoothstep(uBaParamA - 0.002, uBaParamA + 0.002, uv.y);
    w = mix(w, 1.0 - w, step(0.5, uBaInvert));
  } else if (uBaMode < 3.5) {
    // Mode 3: Diagonal slash / katana wipe (ParamA = threshold, ParamB = angle)
    float c = cos(uBaParamB);
    float s = sin(uBaParamB);
    float d = dot(p * vec2(aspect, 1.0), vec2(c, s));
    w = smoothstep(uBaParamA - 0.003, uBaParamA + 0.003, d);
    w = mix(w, 1.0 - w, step(0.5, uBaInvert));
  } else if (uBaMode < 4.5) {
    // Mode 4: Circular iris wipe (ParamA = radius, ParamB = cx, ParamC = cy)
    vec2 d = (uv - vec2(uBaParamB, uBaParamC)) * vec2(aspect, 1.0);
    w = 1.0 - smoothstep(uBaParamA - 0.004, uBaParamA + 0.004, length(d));
    w = mix(w, 1.0 - w, step(0.5, uBaInvert));
  } else if (uBaMode < 5.5) {
    // Mode 5: Spiral Yin-Yang vortex swirl (ParamA = phase, ParamB = twist)
    vec2 d = p * vec2(aspect, 1.0);
    float r = length(d);
    float ang = atan(d.y, d.x);
    float val = sin(ang * 2.0 + r * uBaParamB - uBaParamA);
    w = smoothstep(-0.06, 0.06, val);
    w = mix(w, 1.0 - w, step(0.5, uBaInvert));
  } else {
    // Mode 6: Iconic giant eye aperture (ParamA = openHeight, ParamB = irisRadius)
    vec2 d = p * vec2(aspect, 1.0);
    float eyeW = 0.72;
    float upper = uBaParamA * pow(max(0.0001, 1.0 - abs(d.x) / eyeW), 1.42);
    float inEye = (1.0 - smoothstep(upper - 0.005, upper + 0.005, abs(d.y))) * step(abs(d.x), eyeW);
    float inIris = 1.0 - smoothstep(uBaParamB - 0.004, uBaParamB + 0.004, length(d));
    w = clamp((1.0 - inEye) + inIris * inEye, 0.0, 1.0);
    w = mix(w, 1.0 - w, step(0.5, uBaInvert));
  }
  return clamp(w, 0.0, 1.0);
}
`;

function applyNotanHook(
  mat: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial,
  uniforms: NotanUniforms,
  isContour: boolean
) {
  mat.customProgramCacheKey = () => `ba-notan-v2-${isContour ? 'contour' : 'pure'}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBaResolution = uniforms.uBaResolution;
    shader.uniforms.uBaMode = uniforms.uBaMode;
    shader.uniforms.uBaInvert = uniforms.uBaInvert;
    shader.uniforms.uBaParamA = uniforms.uBaParamA;
    shader.uniforms.uBaParamB = uniforms.uBaParamB;
    shader.uniforms.uBaParamC = uniforms.uBaParamC;
    shader.uniforms.uBaContour = uniforms.uBaContour;

    if (shader.fragmentShader.includes('#include <common>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>\n${NOTAN_GLSL_COMMON}`
      );
    }

    if (shader.fragmentShader.includes('#include <dithering_fragment>')) {
      const body = isContour
        ? /* glsl */ `
          vec2 screenUv = gl_FragCoord.xy / max(uBaResolution, vec2(1.0));
          float isWhiteActor = 1.0 - baIsWhiteBg(screenUv);
          float shade = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
          vec3 darkTone = mix(vec3(0.012), vec3(0.24), clamp(shade * 0.85, 0.0, 1.0));
          vec3 lightTone = mix(vec3(0.76), vec3(1.0), clamp(0.42 + shade * 0.65, 0.0, 1.0));
          gl_FragColor.rgb = mix(darkTone, lightTone, isWhiteActor);
        `
        : /* glsl */ `
          vec2 screenUv = gl_FragCoord.xy / max(uBaResolution, vec2(1.0));
          float isWhiteActor = 1.0 - baIsWhiteBg(screenUv);
          gl_FragColor.rgb = mix(vec3(0.0), vec3(1.0), isWhiteActor);
        `;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>\n{\n${body}\n}`
      );
    }
  };
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

// ---------- ICONIC BAD APPLE PROPS ----------
function createAppleMesh(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.34),
    new THREE.Vector2(0.14, -0.36),
    new THREE.Vector2(0.32, -0.22),
    new THREE.Vector2(0.41, 0.02),
    new THREE.Vector2(0.39, 0.25),
    new THREE.Vector2(0.24, 0.39),
    new THREE.Vector2(0.09, 0.36),
    new THREE.Vector2(0.0, 0.26),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), mat);
  const stem = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.24, 0),
        new THREE.Vector3(0.02, 0.42, 0.02),
        new THREE.Vector3(0.08, 0.56, -0.02),
      ]),
      10,
      0.026,
      8,
      false
    ),
    mat
  );
  g.add(body, stem);
  return g;
}

function createVialMesh(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const pts = [
    new THREE.Vector2(0.0, -0.22),
    new THREE.Vector2(0.11, -0.22),
    new THREE.Vector2(0.13, -0.02),
    new THREE.Vector2(0.065, 0.14),
    new THREE.Vector2(0.075, 0.24),
    new THREE.Vector2(0.09, 0.26),
    new THREE.Vector2(0.065, 0.26),
    new THREE.Vector2(0.055, 0.32),
    new THREE.Vector2(0.0, 0.32),
  ];
  g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 18), mat));
  return g;
}

function createBroomMesh(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.8, 10), mat);
  stick.rotation.z = Math.PI * 0.5;
  g.add(stick);
  const bristles = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.85, 14), mat);
  bristles.rotation.z = -Math.PI * 0.5;
  bristles.position.x = 1.48;
  g.add(bristles);
  for (let i = 0; i < 8; i++) {
    const strand = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.72, 6), mat);
    strand.rotation.z = -Math.PI * 0.5 + (i - 3.5) * 0.08;
    strand.position.set(1.62, (i - 3.5) * 0.055, (i % 2 === 0 ? 1 : -1) * 0.05);
    g.add(strand);
  }
  return g;
}

function createCastleSkyline(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.6, 0.4), mat);
  base.position.set(0, 1.3, 0);
  g.add(base);
  const towers: Array<[number, number, number, number]> = [
    [-2.1, 3.1, 0.65, 1.8],
    [-1.0, 3.8, 0.9, 2.6],
    [0.08, 4.9, 1.05, 3.8],
    [1.2, 3.5, 0.8, 2.3],
    [2.25, 3.0, 0.62, 1.6],
  ];
  for (const [tx, ty, tw, th] of towers) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(tw, th, 0.42), mat);
    body.position.set(tx, ty - th * 0.5, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(tw * 0.74, tw * 1.4, 4), mat);
    roof.position.set(tx, ty + tw * 0.68, 0);
    roof.rotation.y = Math.PI * 0.25;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.036, 0.82, 6), mat);
    spire.position.set(tx, ty + tw * 1.42, 0);
    g.add(body, roof, spire);
  }
  return g;
}

function createTeaCupMesh(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const pts = [
    new THREE.Vector2(0, -0.18),
    new THREE.Vector2(0.14, -0.18),
    new THREE.Vector2(0.24, 0.02),
    new THREE.Vector2(0.3, 0.2),
    new THREE.Vector2(0.26, 0.22),
  ];
  const cup = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), mat);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.024, 8, 16, Math.PI * 1.28), mat);
  handle.position.set(0.27, 0.05, 0);
  handle.rotation.z = -Math.PI * 0.62;
  g.add(cup, handle);
  return g;
}

function createKatanaMesh(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.75, 0.025, 0),
    new THREE.Vector3(1.65, 0.1, 0),
    new THREE.Vector3(2.2, 0.2, 0),
  ]);
  const blade = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.03, 6, false), mat);
  blade.scale.set(1, 0.85, 0.28);
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.42, 8), mat);
  hilt.rotation.z = Math.PI * 0.5;
  hilt.position.x = -0.22;
  const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 12), mat);
  guard.rotation.z = Math.PI * 0.5;
  g.add(blade, hilt, guard);
  return g;
}

function createScytheMesh(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -1.6, 0),
        new THREE.Vector3(-0.08, 0, 0),
        new THREE.Vector3(0.06, 1.55, 0),
      ]),
      14,
      0.036,
      8,
      false
    ),
    mat
  );
  const s = new THREE.Shape();
  s.moveTo(0.05, 1.52);
  s.quadraticCurveTo(1.15, 1.78, 1.82, 0.72);
  s.quadraticCurveTo(1.12, 1.32, 0.05, 1.24);
  const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.028, bevelEnabled: false }), mat);
  g.add(pole, blade);
  return g;
}

function createBoatMesh(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Shape();
  hull.moveTo(-2.7, 0.65);
  hull.quadraticCurveTo(-1.4, -0.35, 0, -0.35);
  hull.quadraticCurveTo(1.6, -0.35, 2.95, 0.78);
  hull.lineTo(2.1, 0.14);
  hull.lineTo(-1.95, 0.14);
  hull.closePath();
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(hull, { depth: 0.55, bevelEnabled: false }), mat);
  mesh.position.z = -0.275;
  g.add(mesh);
  return g;
}

function createDeadSakuraTree(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const addBranch = (pts: THREE.Vector3[], r: number) => {
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, r, 7, false), mat));
  };
  addBranch([new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.22, 1.2, 0), new THREE.Vector3(0.14, 2.45, 0), new THREE.Vector3(-0.35, 3.6, 0)], 0.18);
  addBranch([new THREE.Vector3(-0.02, 2.0, 0), new THREE.Vector3(0.88, 2.65, 0.12), new THREE.Vector3(1.85, 3.05, 0.04)], 0.09);
  addBranch([new THREE.Vector3(0.75, 2.55, 0.08), new THREE.Vector3(1.25, 3.45, 0.15)], 0.045);
  addBranch([new THREE.Vector3(-0.22, 2.75, 0), new THREE.Vector3(-1.25, 3.25, -0.1), new THREE.Vector3(-2.1, 3.48, 0)], 0.075);
  addBranch([new THREE.Vector3(-0.95, 3.15, -0.08), new THREE.Vector3(-1.4, 3.85, 0.05)], 0.04);
  // Stylized cloud canopy mass (iconic Yuyuko silhouette!)
  const cloudGeo = new THREE.SphereGeometry(0.95, 16, 12);
  cloudGeo.scale(1.9, 0.72, 0.85);
  const cloud = new THREE.Mesh(cloudGeo, mat);
  cloud.position.set(-0.25, 3.55, -0.2);
  g.add(cloud);
  return g;
}

function createUmbrellaMesh(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const pts = [
    new THREE.Vector2(0.0, 0.3),
    new THREE.Vector2(0.5, 0.24),
    new THREE.Vector2(0.95, 0.04),
    new THREE.Vector2(1.16, -0.18),
    new THREE.Vector2(1.06, -0.2),
    new THREE.Vector2(0.0, 0.22),
  ];
  const canopy = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), mat);
  canopy.position.y = 1.08;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.48, 8), mat);
  shaft.position.y = 0.65;
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 8, 12, Math.PI), mat);
  hook.position.set(0.08, -0.04, 0);
  hook.rotation.z = Math.PI;
  g.add(canopy, shaft, hook);
  return g;
}

function createMapleLeaf(mat: THREE.Material): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(0, -0.45);
  s.lineTo(0.08, -0.18);
  s.lineTo(0.45, -0.22);
  s.lineTo(0.28, -0.02);
  s.lineTo(0.56, 0.2);
  s.lineTo(0.22, 0.22);
  s.lineTo(0.12, 0.55);
  s.lineTo(0, 0.34);
  s.lineTo(-0.12, 0.55);
  s.lineTo(-0.22, 0.22);
  s.lineTo(-0.56, 0.2);
  s.lineTo(-0.28, -0.02);
  s.lineTo(-0.45, -0.22);
  s.lineTo(-0.08, -0.18);
  s.closePath();
  return new THREE.Mesh(new THREE.ShapeGeometry(s), mat);
}

function createGourdMesh(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), mat);
  top.position.y = 0.26;
  const bot = new THREE.Mesh(new THREE.SphereGeometry(0.37, 18, 16), mat);
  bot.position.y = -0.18;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.14, 0.2, 12), mat);
  neck.position.y = 0.49;
  const linkGeo = new THREE.TorusGeometry(0.048, 0.014, 6, 10);
  for (let i = 0; i < 10; i++) {
    const link = new THREE.Mesh(linkGeo, mat);
    link.position.set(0.22, 0.14 - i * 0.08, 0);
    link.rotation.y = (i % 2) * (Math.PI * 0.5);
    g.add(link);
  }
  g.add(top, bot, neck);
  return g;
}

function createGoheiStaff(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 2.2, 8), mat);
  stick.position.y = 0.5;
  g.add(stick);
  for (let i = 0; i < 4; i++) {
    const zig = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.025), mat);
    zig.position.set(i % 2 === 0 ? -0.1 : 0.1, 1.48 - i * 0.16, 0);
    zig.rotation.z = i % 2 === 0 ? 0.35 : -0.35;
    g.add(zig);
  }
  return g;
}

function createMusicBandProps(
  mat: THREE.Material,
  blackMat: THREE.Material,
  whiteMat: THREE.Material
) {
  // Upgraded Center Keyboard / Piano with X-stand and 12 articulated keys
  const keyboard = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.12, 0.44), mat);
  board.position.set(0, 0.98, 0.52);
  board.rotation.x = 0.16;
  const backPanel = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.22, 0.06), mat);
  backPanel.position.set(0, 1.07, 0.72);
  backPanel.rotation.x = 0.12;
  // Crossed X-stand legs
  const legA = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.18, 0.055), mat);
  legA.position.set(-0.34, 0.49, 0.52);
  legA.rotation.z = -0.32;
  const legB = legA.clone();
  legB.position.set(-0.34, 0.49, 0.52);
  legB.rotation.z = 0.32;
  const legC = legA.clone();
  legC.position.set(0.34, 0.49, 0.52);
  legC.rotation.z = -0.32;
  const legD = legA.clone();
  legD.position.set(0.34, 0.49, 0.52);
  legD.rotation.z = 0.32;
  const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.045, 0.045), mat);
  crossBar.position.set(0, 0.48, 0.52);
  keyboard.add(board, backPanel, legA, legB, legC, legD, crossBar);

  const pianoKeys: THREE.Mesh[] = [];
  const keyGeoW = new THREE.BoxGeometry(0.082, 0.036, 0.24);
  const keyGeoB = new THREE.BoxGeometry(0.05, 0.044, 0.14);
  for (let i = 0; i < 12; i++) {
    const isBlack = i % 5 === 1 || i % 5 === 3;
    const key = new THREE.Mesh(isBlack ? keyGeoB : keyGeoW, isBlack ? blackMat : whiteMat);
    const kx = (i - 5.5) * 0.098;
    key.position.set(kx, isBlack ? 1.072 : 1.052, isBlack ? 0.49 : 0.44);
    key.rotation.x = 0.16;
    key.userData.baseY = key.position.y;
    key.userData.isBlack = isBlack;
    key.userData.baSkipNotan = true;
    keyboard.add(key);
    pianoKeys.push(key);
  }

  // Upgraded Brass Trumpet with valves and flaring bell
  const trumpet = new THREE.Group();
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.52, 10), mat);
  tube.rotation.z = Math.PI * 0.5;
  tube.position.x = 0.22;
  const mouthpiece = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.08, 10), mat);
  mouthpiece.rotation.z = Math.PI * 0.5;
  mouthpiece.position.x = -0.06;
  const bell = new THREE.Mesh(new THREE.ConeGeometry(0.145, 0.24, 16), mat);
  bell.rotation.z = -Math.PI * 0.5;
  bell.position.x = 0.54;
  const valveBlock = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.055), mat);
  valveBlock.position.set(0.18, 0.015, 0);
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 6, 14), mat);
  loop.position.set(0.2, -0.055, 0);
  loop.scale.set(1.5, 0.72, 1);
  trumpet.add(tube, mouthpiece, bell, valveBlock, loop);

  // Sculpted Hourglass Violin (held along neck/shoulder)
  const violin = new THREE.Group();
  const lowerBout = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.145, 0.055, 16), mat);
  lowerBout.rotation.x = Math.PI * 0.5;
  lowerBout.position.y = -0.085;
  lowerBout.scale.set(0.95, 1, 0.85);
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.052, 14), mat);
  waist.rotation.x = Math.PI * 0.5;
  waist.position.y = 0.035;
  const upperBout = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.054, 16), mat);
  upperBout.rotation.x = Math.PI * 0.5;
  upperBout.position.y = 0.14;
  upperBout.scale.set(0.94, 1, 0.82);
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.34, 0.036), mat);
  neck.position.set(0, 0.36, 0.01);
  const scroll = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), mat);
  scroll.position.set(0, 0.54, 0.01);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.018, 0.04), mat);
  bridge.position.set(0, -0.01, 0.042);
  const chinrest = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), mat);
  chinrest.scale.set(1.1, 0.72, 0.5);
  chinrest.position.set(-0.055, -0.175, 0.028);
  violin.add(lowerBout, waist, upperBout, neck, scroll, bridge, chinrest);

  // Articulated Violin Bow
  const bow = new THREE.Group();
  const bowStick = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.018, 0.018), mat);
  const bowHair = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.009, 0.012), whiteMat);
  bowHair.position.set(-0.02, -0.018, 0);
  bowHair.userData.baSkipNotan = true;
  const frog = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.036, 0.028), mat);
  frog.position.set(0.38, -0.01, 0);
  bow.add(bowStick, bowHair, frog);

  // Floating Musical Notes (eighth-note silhouettes ♪)
  const musicNotes = new THREE.Group();
  const noteItems: Array<{ group: THREE.Group; baseX: number; baseY: number; phase: number; speed: number }> = [];
  for (let i = 0; i < 8; i++) {
    const ng = new THREE.Group();
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), mat);
    head.scale.set(1.25, 0.88, 0.5);
    head.rotation.z = 0.25;
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.24, 0.02), mat);
    stem.position.set(0.065, 0.12, 0);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.02), mat);
    flag.position.set(0.11, 0.22, 0);
    flag.rotation.z = -0.35;
    ng.add(head, stem, flag);
    if (i % 2 === 1) {
      const head2 = head.clone();
      head2.position.set(0.16, -0.04, 0);
      const stem2 = stem.clone();
      stem2.position.set(0.225, 0.08, 0);
      flag.scale.x = 1.65;
      flag.position.set(0.145, 0.22, 0);
      flag.rotation.z = -0.2;
      ng.add(head2, stem2);
    }
    const baseX = (i - 3.5) * 0.52;
    const baseY = 1.9 + (i % 3) * 0.25;
    musicNotes.add(ng);
    noteItems.push({ group: ng, baseX, baseY, phase: i * 1.15, speed: 0.72 + (i % 3) * 0.22 });
  }

  return { keyboard, pianoKeys, trumpet, violin, bow, bowHair, musicNotes, noteItems };
}

function createConfidentSmirkOverlay(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.userData.baSkipNotan = true;

  // Cheeky asymmetric side-smirk curve ("sorrisinho de lado")
  const smileCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.026, 0.092, 0),
    new THREE.Vector3(0.018, 0.086, 0.008),
    new THREE.Vector3(0.064, 0.118, -0.004)
  );
  const mouth = new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 14, 0.009, 6, false), mat);
  // Subtle corner dimple tick at the smirk peak
  const tick = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.007, 0.007), mat);
  tick.position.set(0.066, 0.121, -0.002);
  tick.rotation.z = -0.78;

  // Confident narrowed eyes
  const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.015, 0.008), mat);
  leftEye.position.set(-0.052, 0.172, 0.002);
  leftEye.rotation.z = -0.14;
  const rightEye = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.018, 0.008), mat);
  rightEye.position.set(0.05, 0.175, 0.002);
  rightEye.rotation.z = 0.22;

  // Smug angled glint in the right eye corner
  const glint = new THREE.Mesh(new THREE.OctahedronGeometry(0.011, 0), mat);
  glint.position.set(0.058, 0.176, 0.009);

  // Expressive cocked eyebrows
  const leftBrow = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.011, 0.007), mat);
  leftBrow.position.set(-0.052, 0.205, 0.002);
  leftBrow.rotation.z = -0.22;
  const rightBrow = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.011, 0.007), mat);
  rightBrow.position.set(0.052, 0.214, 0.002);
  rightBrow.rotation.z = 0.18;

  g.add(mouth, tick, leftEye, rightEye, glint, leftBrow, rightBrow);
  g.traverse((o) => {
    o.userData.baSkipNotan = true;
  });
  return g;
}

export class BadApple3DTheater {
  private container: HTMLElement;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envMap: THREE.Texture;
  private contourKeyLight: THREE.DirectionalLight;
  private contourRimLight: THREE.DirectionalLight;
  private contourHemi: THREE.HemisphereLight;

  private notanUniforms: NotanUniforms;
  private bgQuadScene: THREE.Scene;
  private bgQuadCamera: THREE.OrthographicCamera;
  private bgQuadMat: THREE.ShaderMaterial;

  private audio: HTMLAudioElement;
  private wantPlaying = false;
  private virtualTime = 0;
  private pendingSeek: number | null = null;

  private cast = new Map<TouhouCastId, ActorEntry>();
  private firestormCast = new Map<CharacterId, FirestormEntry>();
  private propMatAuto: THREE.MeshBasicMaterial;
  private propMatContour: THREE.MeshStandardMaterial;
  private fixedBlackMat: THREE.MeshBasicMaterial;
  private fixedWhiteMat: THREE.MeshBasicMaterial;
  private shadowMat: THREE.MeshBasicMaterial;

  // Stage & Props
  private shadowOvalA: THREE.Mesh;
  private shadowOvalB: THREE.Mesh;
  private shadowOvalC: THREE.Mesh;
  private yinYangGroup: THREE.Group;
  private appleProp: THREE.Group;
  private vialProp: THREE.Group;
  private broomProp: THREE.Group;
  private castleSkyline: THREE.Group;
  private teaCupProp: THREE.Group;
  private daggerProp: THREE.Mesh;
  private katanaProp: THREE.Group;
  private katanaPropB: THREE.Group;
  private scytheProp: THREE.Group;
  private boatProp: THREE.Group;
  private sakuraTree: THREE.Group;
  private flameGroup: THREE.Group;
  private moonOrb: THREE.Mesh;
  private bandProps: ReturnType<typeof createMusicBandProps>;
  private mapleGroup: THREE.Group;
  private goheiProp: THREE.Group;
  private umbrellaProp: THREE.Group;
  private gourdProp: THREE.Group;
  private bookProp: THREE.Mesh;
  private quillProp: THREE.Mesh;
  private dollProp: THREE.Group;
  private beamLine: THREE.Mesh;
  private smirkGroup: THREE.Group;
  private clenchFistProp: THREE.Group;

  private starStreaks: THREE.InstancedMesh;
  private starCount = 56;
  private starSeeds: Array<{ x: number; y: number; z: number; len: number; spd: number }> = [];

  private haloOrbs: THREE.InstancedMesh;
  private petals: THREE.InstancedMesh;
  private petalCount = 150;
  private petalSeeds: Array<{ angle: number; radius: number; y: number; speed: number; spin: number; scale: number }> = [];

  private visualMode: BadAppleVisualMode = 'pure';
  private castMode: BadAppleCastMode = 'firestorm';
  private isMuted = false;
  private isDisposed = false;
  private rafId = 0;
  private timeoutId = 0;
  private lastTickPerf = 0;
  private beatEnergy = 0;
  private onTelemetry?: (t: BadAppleTelemetry) => void;
  private lastTelemetryAt = 0;
  private lastActInfo = { actIndex: 1, actTitle: 'ATO I · A MAÇÃ PROIBIDA' };

  constructor(container: HTMLElement, onTelemetry?: (t: BadAppleTelemetry) => void) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.renderer.getDrawingBufferSize(_tmpVec2);
    this.notanUniforms = {
      uBaResolution: { value: new THREE.Vector2(_tmpVec2.x || window.innerWidth, _tmpVec2.y || window.innerHeight) },
      uBaMode: { value: 0 },
      uBaInvert: { value: 0 },
      uBaParamA: { value: 0.5 },
      uBaParamB: { value: 0 },
      uBaParamC: { value: 0.5 },
      uBaContour: { value: 0 },
    };

    this.bgQuadScene = new THREE.Scene();
    this.bgQuadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.bgQuadMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { ...this.notanUniforms },
      vertexShader: /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.9999, 1.0); }`,
      fragmentShader: /* glsl */ `
        ${NOTAN_GLSL_COMMON}
        void main() {
          vec2 screenUv = gl_FragCoord.xy / max(uBaResolution, vec2(1.0));
          float w = baIsWhiteBg(screenUv);
          gl_FragColor = vec4(mix(vec3(0.0), vec3(1.0), w), 1.0);
        }
      `,
    });
    const bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bgQuadMat);
    bgMesh.frustumCulled = false;
    this.bgQuadScene.add(bgMesh);

    this.scene = new THREE.Scene();
    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.1, 260);
    this.camera.position.set(0, 1.35, 3.6);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.contourHemi = new THREE.HemisphereLight(0xffffff, 0x111111, 0);
    this.contourKeyLight = new THREE.DirectionalLight(0xffffff, 0);
    this.contourKeyLight.position.set(4, 7, 5);
    this.contourRimLight = new THREE.DirectionalLight(0xffffff, 0);
    this.contourRimLight.position.set(-4, 4, -6);
    this.scene.add(this.contourHemi, this.contourKeyLight, this.contourRimLight);

    // Core Notan materials
    this.propMatAuto = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    applyNotanHook(this.propMatAuto, this.notanUniforms, false);

    this.propMatContour = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.38,
      metalness: 0.18,
      side: THREE.DoubleSide,
    });
    applyNotanHook(this.propMatContour, this.notanUniforms, true);

    this.fixedBlackMat = new THREE.MeshBasicMaterial({ color: 0x030303, side: THREE.DoubleSide });
    this.fixedWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    this.shadowMat = new THREE.MeshBasicMaterial({ color: 0x08080a, transparent: true, opacity: 0.2, depthWrite: false });

    const shGeo = new THREE.CircleGeometry(0.55, 24);
    this.shadowOvalA = new THREE.Mesh(shGeo, this.shadowMat);
    this.shadowOvalA.rotation.x = -Math.PI * 0.5;
    this.shadowOvalA.position.y = 0.004;
    this.shadowOvalB = this.shadowOvalA.clone();
    this.shadowOvalC = this.shadowOvalA.clone();
    this.scene.add(this.shadowOvalA, this.shadowOvalB, this.shadowOvalC);

    // Giant spinning Yin-Yang orb (facing camera in climax)
    this.yinYangGroup = new THREE.Group();
    const halfGeo = new THREE.CircleGeometry(2.6, 48, 0, Math.PI);
    const halfB = new THREE.Mesh(halfGeo, this.fixedBlackMat);
    const halfW = new THREE.Mesh(halfGeo, this.fixedWhiteMat);
    halfW.rotation.z = Math.PI;
    const lobeW = new THREE.Mesh(new THREE.CircleGeometry(1.3, 32), this.fixedWhiteMat);
    lobeW.position.set(-1.3, 0, 0.01);
    const lobeB = new THREE.Mesh(new THREE.CircleGeometry(1.3, 32), this.fixedBlackMat);
    lobeB.position.set(1.3, 0, 0.01);
    const dotB = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), this.fixedBlackMat);
    dotB.position.set(-1.3, 0, 0.02);
    const dotW = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), this.fixedWhiteMat);
    dotW.position.set(1.3, 0, 0.02);
    this.yinYangGroup.add(halfB, halfW, lobeW, lobeB, dotB, dotW);
    this.scene.add(this.yinYangGroup);

    // Props
    this.appleProp = createAppleMesh(this.propMatAuto);
    this.vialProp = createVialMesh(this.propMatAuto);
    this.broomProp = createBroomMesh(this.propMatAuto);
    this.castleSkyline = createCastleSkyline(this.propMatAuto);
    this.teaCupProp = createTeaCupMesh(this.propMatAuto);
    this.daggerProp = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.68, 6), this.propMatAuto);
    this.katanaProp = createKatanaMesh(this.propMatAuto);
    this.katanaPropB = createKatanaMesh(this.propMatAuto);
    this.scytheProp = createScytheMesh(this.propMatAuto);
    this.boatProp = createBoatMesh(this.propMatAuto);
    this.sakuraTree = createDeadSakuraTree(this.propMatAuto);
    this.moonOrb = new THREE.Mesh(new THREE.SphereGeometry(2.35, 36, 28), this.propMatAuto);
    this.bandProps = createMusicBandProps(this.propMatAuto, this.fixedBlackMat, this.fixedWhiteMat);
    this.goheiProp = createGoheiStaff(this.propMatAuto);
    this.umbrellaProp = createUmbrellaMesh(this.propMatAuto);
    this.gourdProp = createGourdMesh(this.propMatAuto);
    this.bookProp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.04), this.propMatAuto);
    this.quillProp = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.56, 6), this.propMatAuto);
    this.beamLine = new THREE.Mesh(new THREE.BoxGeometry(8, 0.05, 0.05), this.propMatAuto);
    this.smirkGroup = createConfidentSmirkOverlay(this.fixedWhiteMat);
    this.smirkGroup.visible = false;

    // Stylized clenched fist silhouette for the confident 56s hand-squeeze moment
    this.clenchFistProp = new THREE.Group();
    const fistCore = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), this.propMatAuto);
    fistCore.scale.set(1.05, 0.92, 0.95);
    this.clenchFistProp.add(fistCore);
    for (let i = 0; i < 4; i++) {
      const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), this.propMatAuto);
      knuckle.position.set((i - 1.5) * 0.04, 0.032, 0.068);
      this.clenchFistProp.add(knuckle);
    }
    this.clenchFistProp.visible = false;

    this.flameGroup = new THREE.Group();
    for (let i = 0; i < 8; i++) {
      const f = new THREE.Mesh(
        new THREE.ConeGeometry(0.14 + (i % 2) * 0.06, 0.8 + (i % 3) * 0.35, 8),
        this.propMatAuto
      );
      f.position.set((i - 3.5) * 0.14, 0.4 + (i % 2) * 0.18, (i % 3 - 1) * 0.04);
      this.flameGroup.add(f);
    }

    this.mapleGroup = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const leaf = createMapleLeaf(this.propMatAuto);
      leaf.position.set((i - 3) * 1.15, (i % 2 === 0 ? 0.95 : -0.55), (i % 3) * 0.25);
      leaf.scale.setScalar(1.35 + (i % 3) * 0.42);
      this.mapleGroup.add(leaf);
    }

    this.dollProp = new THREE.Group();
    const dHead = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), this.propMatAuto);
    dHead.position.y = 0.28;
    const dBody = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.26, 12), this.propMatAuto);
    dBody.position.y = 0.11;
    this.dollProp.add(dHead, dBody);

    this.starStreaks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.036, 0.036), this.propMatAuto, this.starCount);
    this.starStreaks.frustumCulled = false;
    for (let i = 0; i < this.starCount; i++) {
      this.starSeeds.push({
        x: ((i * 37) % 100) / 5 - 10,
        y: ((i * 61) % 100) / 14 - 1.2,
        z: -4 - ((i * 29) % 50) / 8,
        len: 0.12 + ((i * 19) % 10) * 0.1,
        spd: 1.8 + ((i * 23) % 10) * 0.65,
      });
    }

    this.haloOrbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 14, 12), this.propMatAuto, 16);
    this.haloOrbs.frustumCulled = false;

    const petalShape = new THREE.Shape();
    petalShape.moveTo(0, 0);
    petalShape.quadraticCurveTo(0.09, 0.11, 0, 0.24);
    petalShape.quadraticCurveTo(-0.09, 0.11, 0, 0);
    this.petals = new THREE.InstancedMesh(new THREE.ShapeGeometry(petalShape), this.propMatAuto, this.petalCount);
    this.petals.frustumCulled = false;
    for (let i = 0; i < this.petalCount; i++) {
      this.petalSeeds.push({
        angle: (i / this.petalCount) * Math.PI * 2 + (i % 7) * 0.4,
        radius: 1.4 + ((i * 37) % 100) / 16,
        y: -0.4 + ((i * 53) % 100) / 18,
        speed: 0.45 + ((i * 19) % 10) * 0.08,
        spin: 1.2 + ((i * 29) % 10) * 0.25,
        scale: 0.52 + ((i * 13) % 10) * 0.09,
      });
    }

    this.scene.add(
      this.appleProp,
      this.vialProp,
      this.broomProp,
      this.castleSkyline,
      this.teaCupProp,
      this.daggerProp,
      this.katanaProp,
      this.katanaPropB,
      this.scytheProp,
      this.boatProp,
      this.sakuraTree,
      this.flameGroup,
      this.moonOrb,
      this.bandProps.keyboard,
      this.bandProps.trumpet,
      this.bandProps.violin,
      this.bandProps.bow,
      this.bandProps.musicNotes,
      this.mapleGroup,
      this.goheiProp,
      this.umbrellaProp,
      this.gourdProp,
      this.bookProp,
      this.quillProp,
      this.dollProp,
      this.beamLine,
      this.clenchFistProp,
      this.starStreaks,
      this.haloOrbs,
      this.petals
    );

    // Build all 20 sculpted anime silhouette figures!
    for (const id of TOUHOU_CAST) {
      const matPure = this.propMatAuto;
      const matContour = this.propMatContour;
      const rig = createTouhouFigure(id, matPure);
      rig.root.visible = false;
      this.scene.add(rig.root);
      this.cast.set(id, { id, rig, matPure, matContour, appliedMode: 'pure' });
    }

    // Build all 12 Firestorm game characters (default cast)
    for (const id of FIRESTORM_CAST_IDS) {
      const rig = createCharacterModel(id);
      const skipList: Array<THREE.Object3D | undefined> = [
        rig.parachute,
        rig.muzzleFlash,
        rig.auraRing,
        rig.kiAuraGroup,
        rig.jetpackGroup,
        rig.weaponMount,
        ...rig.vestMeshes,
        ...rig.helmetMeshes,
        ...rig.backpackMeshes,
      ];
      for (const obj of skipList) {
        if (!obj) continue;
        obj.visible = false;
        obj.userData.baSkipNotan = true;
      }

      const leftHandAnchor = new THREE.Object3D();
      leftHandAnchor.position.set(0, -0.26, 0.04);
      rig.leftElbow.add(leftHandAnchor);

      const rightHandAnchor = new THREE.Object3D();
      rightHandAnchor.position.set(0, -0.26, 0.04);
      rig.rightElbow.add(rightHandAnchor);

      const adapter: TouhouFigureRig = {
        id: 'reimu',
        root: rig.root,
        bodyPivot: rig.bodyPivot,
        torso: rig.torso,
        head: rig.head,
        skirt: new THREE.Group(),
        hairBack: new THREE.Group(),
        leftArm: rig.leftArm,
        rightArm: rig.rightArm,
        leftElbow: rig.leftElbow,
        rightElbow: rig.rightElbow,
        leftLeg: rig.leftLeg,
        rightLeg: rig.rightLeg,
        leftKnee: rig.leftKnee,
        rightKnee: rig.rightKnee,
        leftHandAnchor,
        rightHandAnchor,
        extraGroup: new THREE.Group(),
      };

      applyNotanMatSkippingFx(rig.root, this.propMatAuto, false);
      rig.root.visible = false;
      this.scene.add(rig.root);

      this.firestormCast.set(id, {
        id,
        rig,
        adapter,
        restBodyPos: rig.bodyPivot.position.clone(),
        restTorsoPos: rig.torso.position.clone(),
        restHeadPos: rig.head.position.clone(),
        restLeftArmPos: rig.leftArm.position.clone(),
        restRightArmPos: rig.rightArm.position.clone(),
        restLeftElbowPos: rig.leftElbow.position.clone(),
        restRightElbowPos: rig.rightElbow.position.clone(),
        restLeftLegPos: rig.leftLeg.position.clone(),
        restRightLegPos: rig.rightLeg.position.clone(),
        restLeftKneePos: rig.leftKnee.position.clone(),
        restRightKneePos: rig.rightKnee.position.clone(),
        appliedMode: 'pure',
        fbxAppliedMode: null,
      });
    }

    this.audio = new Audio(badAppleAudioUrl);
    this.audio.preload = 'auto';
    this.audio.loop = false;
    this.audio.volume = 0.85;
    this.audio.addEventListener('loadedmetadata', () => {
      if (this.pendingSeek !== null) {
        this.audio.currentTime = this.pendingSeek;
        this.pendingSeek = null;
      }
      this.emitTelemetryNow();
    });
    this.audio.addEventListener('play', () => {
      this.wantPlaying = true;
      this.emitTelemetryNow();
    });
    this.audio.addEventListener('pause', () => {
      if (!this.audio.ended) this.wantPlaying = false;
      this.emitTelemetryNow();
    });
    this.audio.addEventListener('ended', () => {
      this.wantPlaying = false;
      this.emitTelemetryNow();
    });

    window.addEventListener('resize', this.handleResize);
    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // ignore prewarm error on constrained contexts
      }
    }

    this.lastTickPerf = performance.now();
    this.startLoop();
    void this.play(false);
  }

  public async play(fromUserGesture = false) {
    if (this.isDisposed) return;
    if (fromUserGesture) {
      this.wantPlaying = true;
      this.emitTelemetryNow();
    }
    try {
      await this.audio.play();
      if (this.isDisposed) return;
      if (this.pendingSeek !== null && this.audio.readyState >= 1) {
        this.audio.currentTime = this.pendingSeek;
        this.pendingSeek = null;
      }
      this.wantPlaying = true;
      this.emitTelemetryNow();
    } catch {
      if (!fromUserGesture) this.wantPlaying = false;
      this.emitTelemetryNow();
    }
  }

  public pause() {
    this.wantPlaying = false;
    this.audio.pause();
    this.emitTelemetryNow();
  }

  public togglePlayPause() {
    if (this.wantPlaying || !this.audio.paused) this.pause();
    else void this.play(true);
  }

  public restart() {
    this.virtualTime = 0;
    this.pendingSeek = null;
    if (this.audio.readyState >= 1) this.audio.currentTime = 0;
    void this.play(true);
  }

  public seek(sec: number) {
    const clamped = THREE.MathUtils.clamp(sec, 0, END_SECONDS);
    this.virtualTime = clamped;
    if (this.audio.readyState >= 1) {
      this.pendingSeek = null;
      this.audio.currentTime = clamped;
    } else {
      this.pendingSeek = clamped;
    }
    this.emitTelemetryNow();
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    this.audio.muted = muted;
    this.emitTelemetryNow();
  }

  public setCastMode(mode: BadAppleCastMode) {
    if (this.castMode === mode) return;
    this.castMode = mode;
    this.hideAll();
    this.emitTelemetryNow();
  }

  public setVisualMode(mode: BadAppleVisualMode) {
    this.visualMode = mode;
    this.notanUniforms.uBaContour.value = mode === 'contour' ? 1 : 0;
    if (mode === 'contour') {
      this.scene.environment = this.envMap;
      this.contourHemi.intensity = 1.1;
      this.contourKeyLight.intensity = 2.2;
      this.contourRimLight.intensity = 2.6;
    } else {
      this.scene.environment = null;
      this.contourHemi.intensity = 0;
      this.contourKeyLight.intensity = 0;
      this.contourRimLight.intensity = 0;
    }
    const targetMat = mode === 'pure' ? this.propMatAuto : this.propMatContour;
    for (const actor of this.cast.values()) {
      if (actor.appliedMode !== mode) {
        actor.appliedMode = mode;
        actor.rig.root.traverse((c) => {
          const m = c as THREE.Mesh;
          if (m.isMesh) m.material = targetMat;
        });
      }
    }
    for (const entry of this.firestormCast.values()) {
      if (entry.appliedMode !== mode) {
        entry.appliedMode = mode;
        applyNotanMatSkippingFx(entry.rig.root, targetMat, false);
      }
      if (entry.rig.fbxRig && entry.fbxAppliedMode !== mode) {
        entry.fbxAppliedMode = mode;
        applyNotanMatSkippingFx(entry.rig.fbxRig.rootGroup, targetMat, true);
      }
    }
    this.emitTelemetryNow();
  }

  private handleResize = () => {
    if (this.isDisposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.getDrawingBufferSize(_tmpVec2);
    this.notanUniforms.uBaResolution.value.set(_tmpVec2.x || w, _tmpVec2.y || h);
  };

  private setNotanStage(mode: number, invert: boolean, paramA = 0.5, paramB = 0, paramC = 0.5) {
    this.notanUniforms.uBaMode.value = mode;
    this.notanUniforms.uBaInvert.value = invert ? 1 : 0;
    this.notanUniforms.uBaParamA.value = paramA;
    this.notanUniforms.uBaParamB.value = paramB;
    this.notanUniforms.uBaParamC.value = paramC;
  }

  private hideAll() {
    for (const actor of this.cast.values()) actor.rig.root.visible = false;
    for (const entry of this.firestormCast.values()) entry.rig.root.visible = false;
    this.shadowOvalA.visible = false;
    this.shadowOvalB.visible = false;
    this.shadowOvalC.visible = false;
    this.yinYangGroup.visible = false;
    this.appleProp.visible = false;
    this.vialProp.visible = false;
    this.broomProp.visible = false;
    this.castleSkyline.visible = false;
    this.teaCupProp.visible = false;
    this.daggerProp.visible = false;
    this.katanaProp.visible = false;
    this.katanaPropB.visible = false;
    this.scytheProp.visible = false;
    this.boatProp.visible = false;
    this.sakuraTree.visible = false;
    this.flameGroup.visible = false;
    this.moonOrb.visible = false;
    this.bandProps.keyboard.visible = false;
    this.bandProps.trumpet.visible = false;
    this.bandProps.violin.visible = false;
    this.bandProps.bow.visible = false;
    this.bandProps.musicNotes.visible = false;
    this.mapleGroup.visible = false;
    this.goheiProp.visible = false;
    this.umbrellaProp.visible = false;
    this.gourdProp.visible = false;
    this.bookProp.visible = false;
    this.quillProp.visible = false;
    this.dollProp.visible = false;
    this.beamLine.visible = false;
    this.smirkGroup.visible = false;
    this.smirkGroup.removeFromParent();
    this.clenchFistProp.visible = false;
    this.starStreaks.visible = false;
    this.haloOrbs.visible = false;
    this.petals.visible = false;
  }

  private resetFirestormPose(entry: FirestormEntry) {
    const { rig, adapter } = entry;
    rig.root.position.set(0, 0, 0);
    rig.root.rotation.set(0, 0, 0);
    rig.root.scale.set(1, 1, 1);

    rig.bodyPivot.position.copy(entry.restBodyPos);
    rig.bodyPivot.rotation.set(0, 0, 0);
    rig.torso.position.copy(entry.restTorsoPos);
    rig.torso.rotation.set(0, 0, 0);
    rig.head.position.copy(entry.restHeadPos);
    rig.head.rotation.set(0, 0, 0);

    rig.leftArm.position.copy(entry.restLeftArmPos);
    rig.leftArm.rotation.set(0, 0, 0);
    rig.rightArm.position.copy(entry.restRightArmPos);
    rig.rightArm.rotation.set(0, 0, 0);
    rig.leftElbow.position.copy(entry.restLeftElbowPos);
    rig.leftElbow.rotation.set(0, 0, 0);
    rig.rightElbow.position.copy(entry.restRightElbowPos);
    rig.rightElbow.rotation.set(0, 0, 0);

    rig.leftLeg.position.copy(entry.restLeftLegPos);
    rig.leftLeg.rotation.set(0, 0, 0);
    rig.rightLeg.position.copy(entry.restRightLegPos);
    rig.rightLeg.rotation.set(0, 0, 0);
    rig.leftKnee.position.copy(entry.restLeftKneePos);
    rig.leftKnee.rotation.set(0, 0, 0);
    rig.rightKnee.position.copy(entry.restRightKneePos);
    rig.rightKnee.rotation.set(0, 0, 0);

    adapter.skirt.rotation.set(0, 0, 0);
    adapter.skirt.scale.set(1, 1, 1);
    adapter.hairBack.rotation.set(0, 0, 0);
    adapter.extraGroup.rotation.set(0, 0, 0);
  }

  private showFigure(id: TouhouCastId): TouhouFigureRig {
    if (this.castMode === 'firestorm') {
      const charId = ROLE_TO_FIRESTORM[id];
      const entry = this.firestormCast.get(charId)!;
      if (entry.rig.fbxRig && entry.fbxAppliedMode !== this.visualMode) {
        entry.fbxAppliedMode = this.visualMode;
        const targetMat = this.visualMode === 'pure' ? this.propMatAuto : this.propMatContour;
        applyNotanMatSkippingFx(entry.rig.fbxRig.rootGroup, targetMat, true);
      }
      entry.rig.root.visible = true;
      this.resetFirestormPose(entry);
      return entry.adapter;
    }
    const entry = this.cast.get(id)!;
    entry.rig.root.visible = true;
    resetTouhouPose(entry.rig);
    return entry.rig;
  }

  private snapPropToHand(rig: TouhouFigureRig, prop: THREE.Object3D, side: 'left' | 'right', offsetY = 0, offsetZ = 0) {
    rig.root.updateMatrixWorld(true);
    const anchor = side === 'right' ? rig.rightHandAnchor : rig.leftHandAnchor;
    anchor.getWorldPosition(_tmpVec);
    prop.position.set(_tmpVec.x, _tmpVec.y + offsetY, _tmpVec.z + offsetZ);
  }

  private updateStars(t: number, stretch = 1) {
    this.starStreaks.visible = true;
    for (let i = 0; i < this.starCount; i++) {
      const s = this.starSeeds[i];
      const px = ((s.x + t * s.spd * 2.2) % 20 + 20) % 20 - 10;
      _tmpVec.set(px, s.y, s.z);
      _tmpEuler.set(0, 0, 0);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.set(s.len * stretch, 1, 1);
      _tmpMat4.compose(_tmpVec, _tmpQuat, _tmpScale);
      this.starStreaks.setMatrixAt(i, _tmpMat4);
    }
    this.starStreaks.instanceMatrix.needsUpdate = true;
  }

  private updatePetals(t: number, mode: 'swirl' | 'burst' | 'drift', scaleMul = 1) {
    this.petals.visible = true;
    for (let i = 0; i < this.petalCount; i++) {
      const p = this.petalSeeds[i];
      if (mode === 'swirl') {
        const a = p.angle + t * p.speed;
        const r = p.radius + Math.sin(t + i) * 0.45;
        _tmpVec.set(Math.cos(a) * r, ((p.y - t * 0.55) % 5.5 + 5.5) % 5.5 - 1.2, Math.sin(a) * r * 0.7 - 0.8);
      } else if (mode === 'burst') {
        const prog = ((t * p.speed * 0.75 + i * 0.03) % 1);
        const r = 0.25 + prog * 4.8;
        _tmpVec.set(Math.cos(p.angle) * r, 1.35 + Math.sin(p.angle) * r * 0.72, -1 + Math.sin(i + t) * 1.4);
      } else {
        _tmpVec.set(((p.radius * 2.1 - t * p.speed * 2.4) % 9 + 9) % 9 - 4.5, ((p.y - t * 0.45) % 4.5 + 4.5) % 4.5 - 0.8, -0.5 + (i % 5) * 0.22);
      }
      _tmpEuler.set(t * p.spin + i, t * p.spin * 0.7, i * 0.3);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.setScalar(p.scale * scaleMul);
      _tmpMat4.compose(_tmpVec, _tmpQuat, _tmpScale);
      this.petals.setMatrixAt(i, _tmpMat4);
    }
    this.petals.instanceMatrix.needsUpdate = true;
  }

  private updateChoreography(t: number): { actIndex: number; actTitle: string } {
    this.hideAll();
    const sstep = THREE.MathUtils.smoothstep;
    const lerp = THREE.MathUtils.lerp;

    // =========================================================================
    // ACT 1 (0.0s – 14.8s): Curtain reveals Reimu -> profile holding Apple -> Apple zooms
    // =========================================================================
    if (t < 14.8) {
      if (t < 2.2) {
        const openP = sstep(t, 0.55, 2.0);
        this.setNotanStage(1, false, 1.04 - openP * 1.06, 0.05);
      } else {
        this.setNotanStage(0, true);
      }

      const dropOut = sstep(t, 10.6, 11.7);
      const reimu = this.showFigure('reimu');
      reimu.root.position.set(lerp(0, -0.35, dropOut), lerp(0, -0.65, dropOut), 0);
      reimu.root.rotation.y = lerp(Math.PI * 0.86, -Math.PI * 0.5, sstep(t, 1.8, 6.8));
      const raise = sstep(t, 5.2, 7.6);
      const lookDown = sstep(t, 6.8, 9.6);
      const toss = sstep(t, 10.2, 11.2);
      reimu.head.rotation.x = 0.24 * lookDown - 0.35 * toss;
      reimu.hairBack.rotation.x = Math.sin(t * 1.8) * 0.06;
      reimu.rightArm.rotation.x = lerp(-0.12, -1.15, raise) - 0.65 * toss;
      reimu.rightElbow.rotation.x = lerp(-0.15, -0.92, raise) + 0.35 * toss;
      reimu.leftArm.rotation.x = lerp(-0.1, -0.95, raise) - 0.45 * toss;
      reimu.leftElbow.rotation.x = lerp(-0.12, -0.78, raise);
      if (dropOut >= 0.99) reimu.root.visible = false;

      this.appleProp.visible = t >= 6.1;
      if (t >= 6.1 && t < 10.8) {
        this.snapPropToHand(reimu, this.appleProp, 'right', 0.09, 0.02);
        this.appleProp.rotation.set(0.08, t * 0.5, 0.08);
        this.appleProp.scale.setScalar(0.28);
      } else if (t >= 10.8) {
        const blend = sstep(t, 10.8, 11.5);
        const spinP = Math.min(1, (t - 10.8) / 3.9);
        this.appleProp.position.set(lerp(-0.24, 0, blend), lerp(1.22, 1.38 + Math.sin(spinP * Math.PI) * 0.22, blend), 0);
        this.appleProp.rotation.set(spinP * 5.8, spinP * 8.4, 0.32);
        this.appleProp.scale.setScalar(lerp(0.28, 1.48, spinP));
      }

      const solo = sstep(t, 10.8, 11.7);
      const orbit = lerp(0.32, -0.22, sstep(t, 1.8, 10.4)) * (1 - solo);
      const dist = lerp(lerp(1.42, 1.78, sstep(t, 1.8, 10.4)), 2.25, solo);
      this.camera.position.set(Math.sin(orbit) * dist, lerp(1.38, 1.34, solo), Math.cos(orbit) * dist);
      this.camera.lookAt(0, 1.34, 0);
      return { actIndex: 1, actTitle: 'ATO I · A MAÇÃ PROIBIDA' };
    }

    // =========================================================================
    // ACT 2 (14.8s – 28.8s): Marisa flying LEFT on broom past Mansion -> Vial drop
    // =========================================================================
    if (t < 28.8) {
      const local = t - 14.8;
      if (local < 2.2) {
        const p = sstep(local, 0, 1.2);
        this.setNotanStage(4, true, p * 1.45, 0.5, 0.5);
        const marisa = this.showFigure('marisa');
        marisa.root.rotation.y = -Math.PI * 0.5;
        marisa.rightArm.rotation.x = -1.25;
        marisa.rightElbow.rotation.x = -0.82;
        this.appleProp.visible = local < 1.3;
        this.snapPropToHand(marisa, this.appleProp, 'right', 0.08, 0.02);
        this.appleProp.scale.setScalar(0.26);
        this.camera.position.set(lerp(-0.2, 0, sstep(local, 1.1, 2.2)), 1.42, lerp(1.65, 3.8, sstep(local, 1.1, 2.2)));
        this.camera.lookAt(0, 1.36, 0);
      } else if (local < 10.4) {
        this.setNotanStage(0, false);
        const flyP = (local - 2.2) / 8.2;
        const speedStretch = flyP > 0.35 && flyP < 0.72 ? 3.8 : 0.35;
        this.updateStars(t, speedStretch);

        this.broomProp.visible = true;
        this.broomProp.position.set(lerp(0.2, -0.35, sstep(flyP, 0.25, 0.85)), 1.7 + Math.sin(t * 3.8) * 0.14, 0);
        this.broomProp.rotation.z = Math.sin(t * 2.5) * 0.06;

        const marisa = this.showFigure('marisa');
        marisa.root.position.set(this.broomProp.position.x - 0.15, this.broomProp.position.y - 0.62, 0);
        marisa.root.rotation.set(0, -Math.PI * 0.5, -0.18);
        marisa.torso.rotation.x = 0.22;
        marisa.hairBack.rotation.x = 0.58 + Math.sin(t * 9) * 0.1;
        marisa.rightArm.rotation.x = -1.05;
        marisa.leftArm.rotation.x = -0.82;
        marisa.rightLeg.rotation.x = -0.45;
        marisa.rightKnee.rotation.x = 0.92;
        marisa.leftLeg.rotation.x = 0.25;
        marisa.leftKnee.rotation.x = 0.85;

        if (flyP > 0.48) {
          this.castleSkyline.visible = true;
          const cp = (flyP - 0.48) / 0.52;
          this.castleSkyline.position.set(lerp(-3.5, -1.5, cp), lerp(-2.8, -1.25, sstep(cp, 0, 0.45)), -3.8);
          this.castleSkyline.scale.setScalar(0.95);
        }

        this.camera.position.set(0, 1.8, lerp(4.8, 3.8, sstep(flyP, 0.45, 0.95)));
        this.camera.lookAt(0, 1.4, -0.5);
      } else {
        // Marisa drops potion vial -> tumbles onto white!
        const vp = (local - 10.4) / 3.6;
        this.setNotanStage(0, vp > 0.5);
        this.vialProp.visible = true;
        if (vp < 0.48) {
          const marisa = this.showFigure('marisa');
          marisa.root.position.set(1.05, 0.4, 0);
          marisa.root.rotation.y = -Math.PI * 0.5;
          marisa.rightArm.rotation.x = -1.35 + vp * 0.8;
          this.vialProp.position.set(lerp(0.25, 0.0, vp / 0.48), lerp(1.62, 0.95, vp / 0.48), 0);
          this.vialProp.scale.setScalar(0.85);
          this.vialProp.rotation.z = vp * 1.4;
        } else {
          const tp = (vp - 0.48) / 0.52;
          this.vialProp.position.set(0, lerp(1.65, 1.15, tp), 0);
          this.vialProp.rotation.set(tp * 2.8, tp * 5.2, tp * 3.8);
          this.vialProp.scale.setScalar(lerp(1.05, 1.5, tp));
        }
        this.camera.position.set(0, 1.32, 2.75);
        this.camera.lookAt(0, 1.25, 0);
      }
      return { actIndex: 2, actTitle: 'ATO II · VOO NA VASSOURA' };
    }

    // =========================================================================
    // ACT 3 (28.8s – 43.0s): Sakuya snap point -> Remilia Bat Wings & Teacup spill
    // =========================================================================
    if (t < 43.0) {
      const local = t - 28.8;
      if (local < 7.2) {
        this.setNotanStage(0, true);
        const sakuya = this.showFigure('sakuya');
        sakuya.root.position.set(lerp(-0.45, -0.15, sstep(local, 0, 2)), 0, 0);
        sakuya.root.rotation.y = -Math.PI * 0.5;
        const point = sstep(local, 3.2, 4.4);
        const snap = sstep(local, 4.4, 5.4);
        sakuya.rightArm.rotation.set(-1.35 * point, 0, 0.14);
        sakuya.rightElbow.rotation.x = lerp(-0.1, -1.2 * snap, point);
        sakuya.skirt.rotation.z = Math.sin(t * 2.2) * 0.05;
        this.camera.position.set(0, 1.36, lerp(2.85, 1.85, sstep(local, 4.0, 6.8)));
        this.camera.lookAt(-0.1, 1.32, 0);
      } else {
        const rp = (local - 7.2) / 7.0;
        const inv = rp < 0.72;
        this.setNotanStage(0, inv);
        const remilia = this.showFigure('remilia');
        remilia.root.rotation.y = lerp(0, -Math.PI * 0.5, sstep(rp, 0.24, 0.68));
        const flap = Math.sin(t * 3.2) * 0.22;
        if (remilia.leftWing && remilia.rightWing) {
          remilia.leftWing.rotation.y = -0.15 + flap;
          remilia.rightWing.rotation.y = 0.15 - flap;
        }
        const lift = sstep(rp, 0.26, 0.62);
        remilia.rightArm.rotation.x = lerp(-0.2, -1.25, lift);
        remilia.rightElbow.rotation.x = lerp(-0.2, -0.75, lift);

        this.teaCupProp.visible = true;
        if (rp < 0.72) {
          this.snapPropToHand(remilia, this.teaCupProp, 'right', 0.05, 0.04);
          this.teaCupProp.scale.setScalar(0.45);
          this.teaCupProp.rotation.set(0, 0, -0.05);
        } else {
          const spill = sstep(rp, 0.72, 1.0);
          this.teaCupProp.position.set(0, lerp(1.5, 1.15, spill), 0);
          this.teaCupProp.rotation.set(spill * 2.4, spill * 3.8, spill * 1.8);
          this.teaCupProp.scale.setScalar(lerp(0.55, 1.35, spill));
          remilia.root.visible = false;
        }
        const camZ = lerp(3.45, 2.3, sstep(rp, 0.22, 0.78));
        this.camera.position.set(lerp(0, -0.08, sstep(rp, 0.4, 0.8)), 1.38, camZ);
        this.camera.lookAt(0, 1.3, 0);
      }
      return { actIndex: 3, actTitle: 'ATO III · ASAS NA SOMBRA' };
    }

    // =========================================================================
    // ACT 4 (43.0s – 57.5s): Sakuya spin & knife throw -> Flandre Crystal Wings + 56s Smirk & Hand Clench!
    // =========================================================================
    if (t < 57.5) {
      const local = t - 43.0;
      if (local < 6.5) {
        this.setNotanStage(0, false);
        const sakuya = this.showFigure('sakuya');
        const spin = sstep(local, 0, 3.6);
        sakuya.root.rotation.y = spin * Math.PI * 2.5 - Math.PI * 0.5;
        sakuya.skirt.scale.set(1 + Math.sin(spin * Math.PI) * 0.25, 1, 1 + Math.sin(spin * Math.PI) * 0.25);
        sakuya.leftArm.rotation.z = -1.25 * (1 - sstep(local, 3.4, 5.2));
        sakuya.rightArm.rotation.set(lerp(-0.2, -1.65, sstep(local, 3.2, 4.8)), 0, 0.85 * (1 - sstep(local, 3.2, 4.8)));

        this.daggerProp.visible = local > 3.1;
        if (local < 5.0) {
          this.snapPropToHand(sakuya, this.daggerProp, 'right', 0.14, 0);
          this.daggerProp.rotation.set(0, 0, 0);
          this.daggerProp.scale.setScalar(0.85);
        } else {
          const fp = sstep(local, 5.0, 6.5);
          sakuya.root.visible = false;
          this.daggerProp.position.set(lerp(2.4, -2.6, fp), 1.36, 0);
          this.daggerProp.rotation.set(0, 0, Math.PI * 0.5);
          this.daggerProp.scale.setScalar(1.35);
        }
        this.camera.position.set(0, 1.35, lerp(3.25, 2.95, sstep(local, 3.8, 6.4)));
        this.camera.lookAt(0, 1.25, 0);
      } else {
        const fp = (local - 6.5) / 8.0; // 0..1 across 49.5s..57.5s
        const smirkPhase = sstep(fp, 0.52, 0.78); // ramps cleanly into 53.7s..57.5s (peaks right at ~56s!)
        const squeezeHold = sstep(fp, 0.62, 0.88);
        const flip = fp > 0.62; // flips to black-on-white right as the iconic smirk appears (~54.5s)!
        this.setNotanStage(0, flip);

        const flandre = this.showFigure('flandre');
        // Smoothly turn to dramatic 3/4 confident side angle facing camera (never showing back!)
        flandre.root.rotation.y = lerp(0, 0.52, smirkPhase);
        flandre.bodyPivot.rotation.z = lerp(0, -0.05, smirkPhase);
        flandre.torso.rotation.x = lerp(0, 0.08, smirkPhase);

        if (flandre.leftWing && flandre.rightWing) {
          const sway = Math.sin(t * 2.2) * 0.08;
          flandre.leftWing.rotation.z = sway;
          flandre.rightWing.rotation.z = -sway;
        }

        const openHands = sstep(fp, 0.14, 0.48);
        const tremor = Math.sin(t * 28) * 0.024 * squeezeHold;
        // First opens arms softly, then smoothly pulls & clenches hand tighter with confident attitude!
        flandre.leftArm.rotation.set(
          lerp(-0.88 * openHands, -1.02 + tremor, smirkPhase),
          lerp(0, 0.34, smirkPhase),
          lerp(-0.56 * openHands - 0.14, -0.22, smirkPhase)
        );
        flandre.leftElbow.rotation.set(
          lerp(-0.52 * openHands, -1.36 - tremor, smirkPhase),
          0,
          lerp(0, 0.16, smirkPhase)
        );
        flandre.rightArm.rotation.set(
          lerp(-0.88 * openHands, -1.38 + tremor, smirkPhase),
          lerp(0, -0.42, smirkPhase),
          lerp(0.56 * openHands + 0.14, 0.24, smirkPhase)
        );
        flandre.rightElbow.rotation.set(
          lerp(-0.52 * openHands, -1.56 - tremor, smirkPhase),
          0,
          lerp(0, -0.22, smirkPhase)
        );

        // Head tilts subtly into a confident side-smirk facing the viewer
        flandre.head.rotation.set(
          lerp(0, 0.08, smirkPhase),
          lerp(0, -0.34, smirkPhase),
          lerp(0, -0.14, smirkPhase)
        );

        // Crisp high-contrast side-smirk + narrowed eyes + brow overlay ("sorrisinho de lado" aos 56s!)
        if (smirkPhase > 0.18) {
          const contrastMat = flip ? this.fixedWhiteMat : this.fixedBlackMat;
          this.smirkGroup.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) m.material = contrastMat;
          });
          flandre.head.add(this.smirkGroup);
          const faceZ = this.castMode === 'firestorm' ? 0.15 : 0.144;
          this.smirkGroup.position.set(0.01, 0, faceZ);
          const popScale = 0.72 + smirkPhase * 0.34;
          this.smirkGroup.scale.set(popScale, popScale, 1);
          this.smirkGroup.visible = true;
        }

        // Tightened fist silhouette squeezing in rhythm on her right hand
        if (smirkPhase > 0.22) {
          this.clenchFistProp.visible = true;
          this.snapPropToHand(flandre, this.clenchFistProp, 'right', 0.02, 0.02);
          const pulse = 1.0 + Math.sin(t * 22) * 0.08 * squeezeHold + squeezeHold * 0.22;
          this.clenchFistProp.scale.setScalar(pulse);
        }

        // Smooth cinematic close-up zoom onto the smirk & clenched hand
        const zoomP = sstep(fp, 0.12, 0.88);
        const camX = lerp(0, 0.08, smirkPhase);
        const camY = lerp(1.38, 1.54, smirkPhase);
        const camZ = lerp(3.45, 1.55, zoomP * 0.75 + smirkPhase * 0.25);
        this.camera.position.set(camX, camY, camZ);
        this.camera.lookAt(lerp(0, 0.02, smirkPhase), lerp(1.32, 1.52, smirkPhase), 0);
      }
      return { actIndex: 4, actTitle: 'ATO IV · ADAGAS & SORRISO' };
    }

    // =========================================================================
    // ACT 5 (57.5s – 71.8s): Youmu Katana slash & Yuyuko under Dead Sakura Tree
    // =========================================================================
    if (t < 71.8) {
      const local = t - 57.5;
      if (local < 5.5) {
        const wipe = sstep(local, 0, 0.92);
        this.setNotanStage(wipe < 0.99 ? 2 : 0, false, 0.5 - wipe * 0.5);
        const youmu = this.showFigure('youmu');
        youmu.root.position.set(lerp(0.68, 0.08, sstep(local, 0.15, 3.2)), 0, 0);
        youmu.root.rotation.y = lerp(-0.52, 0.26, sstep(local, 0.25, 4.6));
        const slash = sstep(local, 0.65, 2.95);
        youmu.rightArm.rotation.set(-1.35 + slash * 0.92, 0.35, 0.65);
        youmu.leftArm.rotation.set(-0.6, -0.35, -0.45);
        if (youmu.myonWisp) {
          youmu.myonWisp.position.set(0.55 + Math.sin(t * 2.5) * 0.14, 0.72 + Math.cos(t * 2.1) * 0.1, -0.2);
        }
        this.katanaProp.visible = true;
        this.snapPropToHand(youmu, this.katanaProp, 'right', 0.05, 0);
        this.katanaProp.rotation.set(0.08, 0.2, lerp(0.12, -0.48, slash));
        this.katanaPropB.visible = true;
        this.katanaPropB.position.set(youmu.root.position.x - 0.1, 0.88, -0.1);
        this.katanaPropB.rotation.set(0, 0, -0.52);

        const yuyukoBg = this.showFigure('yuyuko');
        yuyukoBg.root.position.set(-1.65, 0.1, -2.1);
        yuyukoBg.root.rotation.y = 0.2;
        this.updatePetals(t, 'swirl', 0.85);
        const drift = sstep(local, 0.2, 5.2);
        this.camera.position.set(lerp(0.08, 0, drift), lerp(1.48, 1.38, drift), lerp(3.85, 2.8, drift));
        this.camera.lookAt(0, 1.25, -0.4);
      } else {
        this.setNotanStage(0, false);
        this.sakuraTree.visible = true;
        this.sakuraTree.position.set(0.45, -0.1, -1.35);
        const yuyuko = this.showFigure('yuyuko');
        yuyuko.root.position.set(-0.65, 0, 0);
        yuyuko.root.rotation.y = lerp(0.15, Math.PI * 0.42, sstep(local, 5.5, 8.2));
        yuyuko.head.rotation.x = lerp(0, 0.16, sstep(local, 5.8, 9.0));
        this.updatePetals(t, 'drift', 1.0);
        const camP = sstep(local, 5.5, 13.8);
        this.camera.position.set(lerp(0.22, -0.45, camP), lerp(1.52, 1.56, camP), lerp(4.1, 2.35, camP));
        this.camera.lookAt(-0.1, 1.45, -0.5);
      }
      return { actIndex: 5, actTitle: 'ATO V · KATANA & CEREJEIRA' };
    }

    // =========================================================================
    // ACT 6 (71.8s – 85.0s): Komachi Ferry Boat + Giant Scythe -> Eiki 50/50 Split
    // =========================================================================
    if (t < 85.0) {
      const local = t - 71.8;
      if (local < 6.8) {
        this.setNotanStage(0, false);
        this.boatProp.visible = true;
        this.boatProp.position.set(lerp(1.4, -0.5, local / 6.8), 0.35 + Math.sin(t * 2.2) * 0.08, -0.5);
        const komachi = this.showFigure('komachi');
        komachi.root.position.set(this.boatProp.position.x + 0.15, this.boatProp.position.y + 0.12, -0.4);
        komachi.root.rotation.y = -Math.PI * 0.5;
        komachi.rightArm.rotation.x = -1.1;
        komachi.leftArm.rotation.x = -0.95;
        this.scytheProp.visible = true;
        this.scytheProp.position.set(komachi.root.position.x, komachi.root.position.y + 1.38, -0.35);
        this.scytheProp.rotation.set(0, 0, Math.PI * 0.48);
        this.camera.position.set(0, 1.52, lerp(5.2, 2.55, sstep(local, 1.5, 6.2)));
        this.camera.lookAt(komachi.root.position.x, 1.42, -0.4);
      } else {
        // ICONIC 50/50 VERTICAL BLACK/WHITE SPLIT with Eiki!
        const sp = (local - 6.8) / 6.4;
        const wipe = sstep(sp, 0.55, 0.88);
        this.setNotanStage(1, false, lerp(0.5, 0.98, wipe), 0);
        const eiki = this.showFigure('eiki');
        eiki.root.position.set(0, 0, 0);
        const raise = sstep(sp, 0.25, 0.55);
        eiki.rightArm.rotation.set(-2.65 * raise, 0, 0.15);
        eiki.leftArm.rotation.set(-0.2, 0, -0.18);
        this.katanaProp.visible = raise > 0.1;
        this.snapPropToHand(eiki, this.katanaProp, 'right', 0.08, 0);
        this.katanaProp.rotation.set(0, 0, lerp(Math.PI * 0.5, -0.05, wipe));
        this.camera.position.set(0, 1.38, 2.55);
        this.camera.lookAt(0, 1.32, 0);
      }
      return { actIndex: 6, actTitle: 'ATO VI · A FOICE & 50/50' };
    }

    // =========================================================================
    // ACT 7 (85.0s – 99.0s): Reimu Twin Flames -> Mokou & Keine Spiral Swirl
    // =========================================================================
    if (t < 99.0) {
      const local = t - 85.0;
      if (local < 6.8) {
        this.setNotanStage(0, false);
        const reimu = this.showFigure('reimu');
        reimu.root.rotation.y = Math.PI * 0.5;
        const lift = sstep(local, 1.2, 3.8);
        reimu.rightArm.rotation.set(-1.1 * lift, 0, 0.22);
        reimu.leftArm.rotation.set(-1.1 * lift, 0, -0.22);
        if (local > 2.2) {
          this.flameGroup.visible = true;
          const fp = sstep(local, 2.2, 6.2);
          this.flameGroup.position.set(0.25, 1.15 + fp * 0.55, 0);
          this.flameGroup.scale.set(0.55 + fp * 2.2, 0.5 + fp * 2.8, 0.55 + fp * 1.4);
          this.flameGroup.rotation.y = Math.sin(t * 9) * 0.18;
        }
        this.camera.position.set(0, 1.36, lerp(2.7, 2.2, sstep(local, 1, 6)));
        this.camera.lookAt(0, 1.32, 0);
      } else {
        const vp = (local - 6.8) / 7.2;
        if (vp > 0.65) {
          const twist = sstep(vp, 0.65, 1.0);
          this.setNotanStage(5, false, twist * 12, 4.5 + twist * 5.0);
        } else {
          this.setNotanStage(0, false);
        }
        const mokou = this.showFigure('mokou');
        mokou.root.position.set(-0.62, 0, 0);
        mokou.root.rotation.y = Math.PI * 0.5;
        mokou.rightArm.rotation.x = -1.1;
        const keine = this.showFigure('sanae');
        keine.root.position.set(0.62, 0, 0);
        keine.root.rotation.y = -Math.PI * 0.5;
        keine.leftArm.rotation.x = -1.1;
        this.camera.position.set(0, 1.35, 3.05);
        this.camera.lookAt(0, 1.3, 0);
      }
      return { actIndex: 7, actTitle: 'ATO VII · CHAMAS & ESPIRAL' };
    }

    // =========================================================================
    // ACT 8 (99.0s – 112.0s): Kaguya reaching for Giant White Moon
    // =========================================================================
    if (t < 112.0) {
      const local = t - 99.0;
      const slide = sstep(local, 4.8, 7.6);
      this.setNotanStage(0, false);
      this.moonOrb.visible = true;
      this.moonOrb.position.set(lerp(-2.5, 2.5, slide), 1.9, -2.5);
      const kaguya = this.showFigure('kaguya');
      kaguya.root.position.set(lerp(1.05, -1.05, slide), 0, 0);
      kaguya.root.rotation.y = lerp(-Math.PI * 0.5, Math.PI * 0.5, slide);
      kaguya.head.rotation.x = -0.18;
      kaguya.rightArm.rotation.x = -1.45 * Math.sin(sstep(local, 1, 5.2) * Math.PI * 0.5);
      kaguya.hairBack.rotation.x = 0.25 + Math.sin(t * 2.1) * 0.08;
      this.camera.position.set(0, 1.38, 3.6);
      this.camera.lookAt(0, 1.38, -0.5);
      return { actIndex: 8, actTitle: 'ATO VIII · A LUA ETERNA' };
    }

    // =========================================================================
    // ACT 9 (112.0s – 126.0s): Upgraded Prismriver Band (Center Piano, Right Violin, Left Trumpet) + Dance!
    // =========================================================================
    if (t < 126.0) {
      const local = t - 112.0;
      if (local < 8.0) {
        this.setNotanStage(0, true);
        const bpm = 138 / 60;
        const beat = t * bpm * Math.PI * 2;
        const halfBeat = beat * 0.5;
        const groove = Math.sin(halfBeat); // smooth left-right hip sway
        const hop = Math.abs(Math.sin(beat * 0.5)); // upbeat bounce
        const fastKeyWave = t * 13.5;

        // Musicians: Left = Trumpet (lyrica/valk), Center = Piano (merlin/naruto), Right = Violin (lunasa/alok)
        const lyrica = this.showFigure('lyrica'); // Left — Trumpet dancer
        const merlin = this.showFigure('merlin'); // Center — Pianist virtuoso!
        const lunasa = this.showFigure('lunasa'); // Right — Violinist bowing!

        // 1) LEFT MUSICIAN: Trumpet + lively side-step dance
        const tBounce = Math.abs(Math.sin(halfBeat + 0.35)) * 0.085;
        lyrica.root.position.set(-1.42 + groove * 0.07, tBounce, 0);
        lyrica.root.rotation.y = 0.48 + groove * 0.14;
        lyrica.bodyPivot.rotation.z = groove * 0.09;
        lyrica.torso.rotation.x = 0.06 + hop * 0.06;
        lyrica.head.rotation.set(-0.1 - Math.max(0, Math.sin(halfBeat * 2)) * 0.12, 0, groove * 0.12);
        lyrica.leftKnee.rotation.x = hop * 0.24;
        lyrica.rightKnee.rotation.x = (1 - hop) * 0.2;
        lyrica.leftLeg.rotation.x = -hop * 0.14;
        lyrica.rightLeg.rotation.x = -(1 - hop) * 0.1;
        // Both hands raised holding trumpet to mouth, popping upward on accents
        const hornPop = Math.max(0, Math.sin(halfBeat)) * 0.2;
        lyrica.rightArm.rotation.set(-1.32 - hornPop, -0.18, 0.18);
        lyrica.rightElbow.rotation.set(-1.18, 0, 0);
        lyrica.leftArm.rotation.set(-1.26 - hornPop, 0.22, -0.14);
        lyrica.leftElbow.rotation.set(-1.05, 0, 0);

        this.bandProps.trumpet.visible = true;
        this.bandProps.trumpet.position.set(
          -1.42 + groove * 0.07 + 0.12,
          1.42 + tBounce + hornPop * 0.08,
          0.2
        );
        this.bandProps.trumpet.rotation.set(-0.08 - hornPop * 0.65, -0.45 + groove * 0.16, 0.1 + groove * 0.06);

        // 2) CENTER MUSICIAN: Virtuoso Pianist with full two-handed bouncing & swaying groove!
        const pBounce = Math.abs(Math.sin(beat * 0.5)) * 0.065;
        const pSway = Math.sin(halfBeat * 0.85);
        merlin.root.position.set(pSway * 0.09, pBounce, -0.08);
        merlin.root.rotation.y = pSway * 0.12;
        merlin.bodyPivot.rotation.z = pSway * 0.08;
        merlin.torso.rotation.set(0.2 + Math.sin(beat) * 0.05, pSway * 0.14, pSway * 0.05);
        merlin.head.rotation.set(0.18 + Math.sin(beat) * 0.14, -pSway * 0.18, pSway * 0.12);
        merlin.leftKnee.rotation.x = pBounce * 3.2;
        merlin.rightKnee.rotation.x = (0.065 - pBounce) * 2.8;
        // Left & right arms actively sweeping across keys & tapping chords!
        const lTap = Math.sin(fastKeyWave) * 0.16;
        const rTap = Math.sin(fastKeyWave + 1.9) * 0.18;
        const lSweep = Math.sin(t * 2.9) * 0.24;
        const rSweep = Math.cos(t * 3.4) * 0.26;
        merlin.leftArm.rotation.set(-0.92 + lTap, lSweep, -0.2 - Math.abs(lSweep) * 0.14);
        merlin.leftElbow.rotation.set(-0.42 - lTap * 1.15, 0, 0.08);
        merlin.rightArm.rotation.set(-0.92 + rTap, rSweep, 0.2 + Math.abs(rSweep) * 0.14);
        merlin.rightElbow.rotation.set(-0.42 - rTap * 1.15, 0, -0.08);

        this.bandProps.keyboard.visible = true;
        this.bandProps.keyboard.position.set(0, 0, 0.06);
        this.bandProps.keyboard.rotation.y = Math.sin(halfBeat * 0.5) * 0.04;
        // Animate individual piano keys pressing down in sparkling waves!
        for (let i = 0; i < this.bandProps.pianoKeys.length; i++) {
          const key = this.bandProps.pianoKeys[i];
          const press = Math.max(0, Math.sin(fastKeyWave * 1.15 - i * 0.72));
          key.position.y = (key.userData.baseY as number) - (press > 0.62 ? 0.022 : 0);
        }

        // 3) RIGHT MUSICIAN: Expressive Violinist with proper shoulder hold & real bowing motion!
        const vSway = Math.sin(halfBeat - 0.55);
        const vBounce = Math.abs(Math.sin(halfBeat - 0.3)) * 0.072;
        const bowStroke = Math.sin(t * bpm * Math.PI * 1.95); // full back-and-forth bow sweep!
        lunasa.root.position.set(1.42 + vSway * 0.07, vBounce, 0);
        lunasa.root.rotation.y = -0.44 + vSway * 0.13;
        lunasa.bodyPivot.rotation.z = -vSway * 0.08;
        lunasa.torso.rotation.set(0.08 + hop * 0.04, vSway * 0.12, -vSway * 0.06);
        // Head tilted affectionately onto the violin chinrest
        lunasa.head.rotation.set(0.16, 0.22 + vSway * 0.08, 0.26);
        lunasa.leftKnee.rotation.x = (1 - hop) * 0.22;
        lunasa.rightKnee.rotation.x = hop * 0.22;
        // Left arm cradling the violin neck with subtle vibrato!
        const vibrato = Math.sin(t * 24) * 0.018;
        lunasa.leftArm.rotation.set(-1.38 + vibrato, 0.42, -0.34);
        lunasa.leftElbow.rotation.set(-1.08, 0, 0.22);
        // Right arm & elbow sawing the bow smoothly back-and-forth across the strings!
        lunasa.rightArm.rotation.set(-1.12 + bowStroke * 0.12, -0.28 + bowStroke * 0.16, 0.42 - bowStroke * 0.18);
        lunasa.rightElbow.rotation.set(-0.98 + bowStroke * 0.38, 0, -0.18);

        // Anchor violin tucked smoothly against left shoulder
        const vx = 1.42 + vSway * 0.07 - 0.16;
        const vy = 1.38 + vBounce;
        const vz = 0.22;
        this.bandProps.violin.visible = true;
        this.bandProps.violin.position.set(vx, vy, vz);
        this.bandProps.violin.rotation.set(-1.15, -0.58 + vSway * 0.1, 0.68);

        // Synchronized bow sliding smoothly across the bridge!
        const bowAngle = -0.38 + vSway * 0.08;
        this.bandProps.bow.visible = true;
        this.bandProps.bow.position.set(
          vx - 0.05 + bowStroke * 0.24 * Math.cos(bowAngle),
          vy + 0.04 + bowStroke * 0.24 * Math.sin(bowAngle),
          vz + 0.11
        );
        this.bandProps.bow.rotation.set(0.15, 0.32, bowAngle);

        // Rising floating musical notes across the stage!
        this.bandProps.musicNotes.visible = true;
        for (const n of this.bandProps.noteItems) {
          const cycle = (t * n.speed + n.phase) % 2.4;
          const prog = cycle / 2.4;
          n.group.position.set(
            n.baseX + Math.sin(t * 2.6 + n.phase) * 0.18,
            n.baseY + prog * 1.45,
            -0.35 + Math.cos(t * 1.8 + n.phase) * 0.2
          );
          n.group.rotation.z = Math.sin(t * 3.4 + n.phase) * 0.22;
          const fadeScale = Math.sin(prog * Math.PI);
          n.group.scale.setScalar(0.75 * fadeScale + 0.22);
        }

        this.shadowOvalA.visible = true;
        this.shadowOvalA.position.set(-1.42 + groove * 0.07, 0.004, 0);
        this.shadowOvalB.visible = true;
        this.shadowOvalB.position.set(pSway * 0.09, 0.004, -0.08);
        this.shadowOvalC.visible = true;
        this.shadowOvalC.position.set(1.42 + vSway * 0.07, 0.004, 0);

        // Silky-smooth gliding band camera (wide -> Violin -> Center Piano -> Trumpet -> wide finale)
        let camX = Math.sin(local * 0.65) * 0.3;
        let camY = 1.5;
        let camZ = lerp(5.15, 4.55, sstep(local, 0, 2.8));
        let lookX = 0;
        let lookY = 1.12;
        if (local >= 2.8 && local < 4.5) {
          const p = sstep(local, 2.8, 3.6);
          camX = lerp(0.15, 1.48, p);
          camY = lerp(1.5, 1.46, p);
          camZ = lerp(4.55, 2.15, p);
          lookX = lerp(0, 1.38, p);
          lookY = lerp(1.12, 1.36, p);
        } else if (local >= 4.5 && local < 6.2) {
          const p = sstep(local, 4.5, 5.25);
          camX = lerp(1.48, 0.0, p);
          camY = lerp(1.46, 1.48, p);
          camZ = lerp(2.15, 2.28, p);
          lookX = lerp(1.38, 0.0, p);
          lookY = lerp(1.36, 1.24, p);
        } else if (local >= 6.2 && local < 7.2) {
          const p = sstep(local, 6.2, 6.85);
          camX = lerp(0.0, -1.42, p);
          camY = lerp(1.48, 1.46, p);
          camZ = lerp(2.28, 2.25, p);
          lookX = lerp(0.0, -1.38, p);
          lookY = lerp(1.24, 1.36, p);
        } else if (local >= 7.2) {
          const p = sstep(local, 7.2, 7.95);
          camX = lerp(-1.42, 0.0, p);
          camY = lerp(1.46, 1.48, p);
          camZ = lerp(2.25, 4.65, p);
          lookX = lerp(-1.38, 0.0, p);
          lookY = lerp(1.36, 1.15, p);
        }
        this.camera.position.set(camX, camY, camZ);
        this.camera.lookAt(lookX, lookY, 0);
      } else {
        // Reisen iconic bunny ears + horizontal beam point!
        const rp = (local - 8.0) / 6.0;
        this.setNotanStage(0, false);
        const reisen = this.showFigure('reisen');
        const slide = sstep(rp, 0, 0.92);
        reisen.root.position.set(lerp(0.75, -0.35, slide), 0, 0);
        reisen.root.rotation.y = Math.PI * 0.5;
        const point = sstep(rp, 0.14, 0.48);
        reisen.rightArm.rotation.x = -1.52 * point;
        this.beamLine.visible = point > 0.48;
        this.beamLine.position.set(reisen.root.position.x + 2.8, 1.26, 0);
        this.beamLine.scale.x = sstep(rp, 0.35, 0.65);
        this.mapleGroup.visible = rp > 0.5;
        this.mapleGroup.rotation.z = t * 0.45;
        this.camera.position.set(0, 1.36, lerp(3.15, 2.75, sstep(rp, 0, 0.5)));
        this.camera.lookAt(0, 1.28, 0);
      }
      return { actIndex: 9, actTitle: 'ATO IX · BANDA PRISMRIVER' };
    }

    // =========================================================================
    // ACT 10 (126.0s – 154.0s): Sanae Gohei -> Giant Eye -> Yukari Parasol
    // =========================================================================
    if (t < 154.0) {
      const local = t - 126.0;
      if (local < 12.0) {
        this.setNotanStage(0, true);
        const sanae = this.showFigure('sanae');
        sanae.root.position.set(0, 0, 0);
        sanae.root.rotation.y = lerp(-Math.PI * 0.4, 0.25, sstep(local, 0, 7));
        sanae.hairBack.rotation.x = 0.22 + Math.sin(t * 2.5) * 0.08;
        this.goheiProp.visible = true;
        this.snapPropToHand(sanae, this.goheiProp, 'right', 0.2, 0);
        if (local > 6.5) {
          const marisa = this.showFigure('marisa');
          marisa.root.position.set(0.85, 0, 0);
          marisa.root.rotation.y = -0.35;
          marisa.rightArm.rotation.z = 2.4 * sstep(local, 6.8, 9.2);
          marisa.leftArm.rotation.z = -2.4 * sstep(local, 6.8, 9.2);
        }
        this.camera.position.set(0, 1.38, 3.2);
        this.camera.lookAt(0.2, 1.25, 0);
      } else {
        const ep = (local - 12.0) / 16.0;
        if (ep < 0.25) {
          const open = Math.sin((ep / 0.25) * Math.PI * 0.5);
          this.setNotanStage(6, false, 0.34 * open, 0.14 + open * 0.06);
        } else {
          this.setNotanStage(0, ep > 0.65);
        }
        const yukari = this.showFigure('yukari');
        yukari.root.rotation.y = lerp(0, Math.PI * 2, sstep(ep, 0.55, 0.95));
        yukari.rightArm.rotation.x = -0.95;
        this.shadowOvalA.visible = ep >= 0.25 && ep <= 0.65;
        this.shadowOvalA.position.set(0, 0.004, 0);
        this.umbrellaProp.visible = ep >= 0.2 && ep < 0.72;
        this.umbrellaProp.position.set(0.22, 0.95, 0.08);
        this.umbrellaProp.rotation.set(0, t * 1.4, -0.15);
        this.camera.position.set(0, 1.4, lerp(3.4, 2.45, sstep(ep, 0.3, 0.85)));
        this.camera.lookAt(0, 1.3, 0);
      }
      return { actIndex: 10, actTitle: 'ATO X · OLHO & GUARDA-CHUVA' };
    }

    // =========================================================================
    // ACT 11 (154.0s – 189.0s): Aya Crow Wing + Quill -> Suika Gourd -> Alice Doll -> Petal Fall
    // =========================================================================
    if (t < 189.0) {
      const local = t - 154.0;
      if (local < 9.0) {
        this.setNotanStage(0, true);
        const aya = this.showFigure('aya');
        aya.root.rotation.y = Math.PI * 0.42;
        aya.rightArm.rotation.x = -1.05;
        aya.leftArm.rotation.x = -0.85;
        this.bookProp.visible = true;
        this.snapPropToHand(aya, this.bookProp, 'left', 0.04, 0.08);
        this.quillProp.visible = true;
        this.snapPropToHand(aya, this.quillProp, 'right', 0.1 + Math.sin(t * 14) * 0.04, 0.06);
        this.quillProp.rotation.z = -0.45;
        this.camera.position.set(0, 1.38, 2.25);
        this.camera.lookAt(0, 1.3, 0);
      } else if (local < 17.5) {
        this.setNotanStage(0, true);
        const suika = this.showFigure('suika');
        suika.root.rotation.y = Math.PI * 0.5;
        suika.head.rotation.x = -0.42;
        suika.rightArm.rotation.x = -1.85;
        this.gourdProp.visible = true;
        this.gourdProp.position.set(0.32, 1.58, 0.05);
        this.gourdProp.rotation.z = 0.85;
        this.camera.position.set(0, 1.4, 2.5);
        this.camera.lookAt(0.1, 1.38, 0);
      } else if (local < 25.0) {
        const ap = (local - 17.5) / 7.5;
        this.setNotanStage(0, ap < 0.72);
        const alice = this.showFigure('alice');
        alice.root.rotation.y = -Math.PI * 0.5;
        alice.rightArm.rotation.x = -1.05;
        this.dollProp.visible = true;
        if (ap < 0.6) {
          this.snapPropToHand(alice, this.dollProp, 'right', 0.05, 0.06);
        } else {
          const drop = (ap - 0.6) / 0.4;
          this.dollProp.position.set(0, lerp(1.3, 0.4, drop), 0);
          this.dollProp.rotation.z = drop * 3.8;
        }
        this.camera.position.set(0, 1.35, 2.75);
        this.camera.lookAt(0, 1.25, 0);
      } else {
        // Tumbling fall into exploding white petal storm!
        const fp = (local - 25.0) / 10.0;
        this.setNotanStage(0, false);
        const marisa = this.showFigure('marisa');
        marisa.root.rotation.set(fp * Math.PI * 2, fp * 2.4, Math.PI);
        marisa.root.position.set(0, 1.4 + Math.sin(t * 2) * 0.15, 0);
        this.updatePetals(t, 'burst', 1.25);
        this.camera.position.set(0, 1.4, 3.6);
        this.camera.lookAt(0, 1.35, 0);
      }
      return { actIndex: 11, actTitle: 'ATO XI · BONECA & PÉTALAS' };
    }

    // =========================================================================
    // ACT 12 (189.0s – 218.0s): Scythe Sweep -> Orbit Halos -> Split Drop -> Yin-Yang -> Reimu Apple End!
    // =========================================================================
    const local = t - 189.0;
    if (local < 8.0) {
      this.setNotanStage(0, false);
      const komachi = this.showFigure('komachi');
      komachi.root.rotation.y = Math.PI * 0.45;
      komachi.rightArm.rotation.x = -1.25;
      this.scytheProp.visible = true;
      this.scytheProp.position.set(0.2, 1.35, 0.1);
      this.scytheProp.rotation.z = lerp(-0.8, 1.4, local / 8.0);
      this.updatePetals(t, 'swirl', 0.9);
      this.camera.position.set(0, 1.38, 2.8);
      this.camera.lookAt(0, 1.3, 0);
    } else if (local < 14.0) {
      const hp = (local - 8.0) / 6.0;
      this.setNotanStage(0, false);
      this.haloOrbs.visible = true;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + t * 1.4;
        _tmpVec.set(Math.cos(a) * 1.65, 1.55 + Math.sin(a * 2) * 0.18, Math.sin(a) * 1.65);
        _tmpEuler.set(0, 0, 0);
        _tmpQuat.setFromEuler(_tmpEuler);
        _tmpScale.setScalar(0.85);
        _tmpMat4.compose(_tmpVec, _tmpQuat, _tmpScale);
        this.haloOrbs.setMatrixAt(i, _tmpMat4);
      }
      this.haloOrbs.instanceMatrix.needsUpdate = true;
      const reimu = this.showFigure('reimu');
      reimu.root.position.set(0, lerp(-1.2, 0, sstep(hp, 0, 0.6)), 0);
      this.camera.position.set(0, 1.38, 3.6);
      this.camera.lookAt(0, 1.3, 0);
    } else if (local < 20.0) {
      // Dramatic vertical 50/50 split: falling upside-down black vs standing white!
      this.setNotanStage(1, false, 0.5, 0);
      const a = this.showFigure('reimu');
      a.root.position.set(-1.15, 1.4 + Math.sin(t * 1.6) * 0.15, 0);
      a.root.rotation.set(0, Math.PI * 0.5, Math.PI);
      const b = this.showFigure('marisa');
      b.root.position.set(1.15, 0, 0);
      b.root.rotation.y = -Math.PI * 0.5;
      this.camera.position.set(0, 1.35, 3.8);
      this.camera.lookAt(0, 1.25, 0);
    } else if (local < 24.5) {
      // Iconic giant spinning Yin-Yang vortex zoom!
      const yp = (local - 20.0) / 4.5;
      this.setNotanStage(5, yp > 0.65, yp * 8, 4.2);
      this.yinYangGroup.visible = true;
      this.yinYangGroup.position.set(0, 1.35, lerp(0, 1.8, sstep(yp, 0.2, 1.0)));
      this.yinYangGroup.rotation.z = yp * Math.PI * 3.5;
      this.yinYangGroup.scale.setScalar(lerp(0.65, 1.55, yp));
      this.camera.position.set(0, 1.35, 4.2);
      this.camera.lookAt(0, 1.35, 0);
    } else {
      // Final return: tumbling apple -> Reimu catches in profile -> fade to black!
      const fp = (local - 24.5) / 4.5;
      this.setNotanStage(0, fp < 0.85);
      const reimu = this.showFigure('reimu');
      reimu.root.rotation.y = -Math.PI * 0.5;
      reimu.rightArm.rotation.x = -1.25;
      reimu.rightElbow.rotation.x = -0.82;
      this.appleProp.visible = fp < 0.85;
      this.snapPropToHand(reimu, this.appleProp, 'right', 0.08, 0.02);
      this.appleProp.scale.setScalar(0.28);
      this.camera.position.set(0, 1.35, 1.9);
      this.camera.lookAt(0, 1.32, 0);
    }
    return { actIndex: 12, actTitle: 'ATO XII · YIN-YANG & FINAL' };
  }

  private getCurrentLyric(t: number): { jp: string; pt: string } {
    for (let i = 0; i < TIMED_LYRICS.length; i++) {
      const l = TIMED_LYRICS[i];
      if (t >= l.start && t < l.end) return { jp: l.jp, pt: l.pt };
    }
    return { jp: '', pt: '' };
  }

  private emitTelemetryNow() {
    if (!this.onTelemetry) return;
    const t = this.audio.readyState >= 1 ? this.audio.currentTime : this.virtualTime;
    const lyric = this.getCurrentLyric(t);
    this.onTelemetry({
      currentTime: Math.min(t, END_SECONDS),
      duration: END_SECONDS,
      isPlaying: this.wantPlaying && !this.audio.paused,
      isMuted: this.isMuted,
      actIndex: this.lastActInfo.actIndex,
      actTitle: this.lastActInfo.actTitle,
      lyricJp: lyric.jp,
      lyricPt: lyric.pt,
      visualMode: this.visualMode,
      castMode: this.castMode,
      beatEnergy: this.beatEnergy,
    });
  }

  private startLoop() {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.isDisposed) return;
        const state = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.timeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          this.timeoutId = window.setTimeout(cb, 80);
        }
      };
      this.timeoutId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.isDisposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - this.lastTickPerf) / 1000);
      this.lastTickPerf = now;

      let t = this.virtualTime;
      if (this.audio.readyState >= 1 && !this.audio.paused) {
        t = this.audio.currentTime;
        this.virtualTime = t;
      } else if (this.wantPlaying) {
        this.virtualTime = Math.min(END_SECONDS, this.virtualTime + dt);
        t = this.virtualTime;
      }
      if (t >= END_SECONDS) {
        this.audio.pause();
        this.wantPlaying = false;
        t = END_SECONDS;
      }

      const bp = (t * (138 / 60)) % 1;
      this.beatEnergy = Math.exp(-bp * 4.5);
      this.lastActInfo = this.updateChoreography(t);
      if (this.castMode === 'firestorm') {
        for (const entry of this.firestormCast.values()) {
          if (entry.rig.root.visible && entry.rig.fbxRig) {
            syncFbxR15Bones(entry.rig);
          }
        }
      }

      this.renderer.clear();
      this.renderer.render(this.bgQuadScene, this.bgQuadCamera);
      this.renderer.clearDepth();
      this.renderer.render(this.scene, this.camera);

      if (now - this.lastTelemetryAt > 90) {
        this.lastTelemetryAt = now;
        this.emitTelemetryNow();
      }

      if (this.isSoftwareGl) afterDraw(tick);
      else this.rafId = requestAnimationFrame(tick);
    };

    if (this.isSoftwareGl) afterDraw(tick);
    else this.rafId = requestAnimationFrame(tick);
  }

  public dispose() {
    this.isDisposed = true;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.timeoutId);
    window.removeEventListener('resize', this.handleResize);
    this.audio.pause();
    this.audio.src = '';
    for (const entry of this.firestormCast.values()) {
      entry.rig.root.userData.disposed = true;
    }
    this.scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry && !m.geometry.userData?.sharedFbxAsset) m.geometry.dispose();
    });
    this.propMatAuto.dispose();
    this.propMatContour.dispose();
    this.fixedBlackMat.dispose();
    this.fixedWhiteMat.dispose();
    this.shadowMat.dispose();
    this.bgQuadMat.dispose();
    this.envMap.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
