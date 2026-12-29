import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  createTouhouFigure,
  resetTouhouPose,
  TouhouCastId,
  TouhouFigureRig,
} from './badAppleCharacters';
import { CharacterRig, createCharacterModel, syncFbxR15Bones } from './models';
import { CharacterId } from './types';

const BAD_APPLE_5M_AUDIO_URL = '/assets/aistudio/bad_apple_5m_audio.m4a';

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
  compareMode: boolean;
  compareOpacity: number;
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
  appliedMode: BadAppleVisualMode | 'compare' | null;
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
  appliedMode: BadAppleVisualMode | 'compare' | null;
  fbxAppliedMode: BadAppleVisualMode | 'compare' | null;
}

interface TimedLyric {
  start: number;
  end: number;
  jp: string;
  pt: string;
}

const END_SECONDS = 317.44;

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
  { start: 0.0, end: 15.0, jp: '— Bad Apple!! · Firestorm 3D (5:17) —', pt: 'Código 25112015 · Recriação 3D Completa com Elenco Firestorm' },
  { start: 15.0, end: 26.8, jp: '♪ Instrumental · Voo na Vassoura ♪', pt: 'Valk cruza o céu estrelado e atravessa o arco' },
  { start: 26.8, end: 43.6, jp: '♪ Mansão Scarlet · Gramofone ♪', pt: 'Do gramofone ao livro na mesa e a sala ampla' },
  { start: 43.6, end: 56.5, jp: '♪ Sobrevoando o Castelo ♪', pt: 'Sobrevoo na mansão e o frasco solto no escuro' },
  { start: 56.5, end: 64.0, jp: '流れてく 時の中ででも', pt: 'Mesmo no fluir do tempo...' },
  { start: 64.0, end: 70.0, jp: '気だるさが ほらグルグル廻って', pt: 'Remilia abre as asas e serve a xícara de chá' },
  { start: 70.0, end: 75.5, jp: '私から 離れる心も', pt: 'Krono surge no escuro enquanto o coração se afasta' },
  { start: 75.5, end: 85.5, jp: '見えないわ そう知らない', pt: 'As asas de cristal se abrem na escuridão' },
  { start: 85.5, end: 96.5, jp: '自分から 動くこともなく', pt: 'Katanas cruzadas sob o céu de estrelas' },
  { start: 96.5, end: 101.0, jp: '時の隙間に 流され続けて', pt: 'Pétalas arrastadas pelas frestas do tempo' },
  { start: 101.0, end: 106.5, jp: '知らないわ 周りのことなど', pt: 'A foice corta a noite sem olhar ao redor' },
  { start: 106.5, end: 114.5, jp: '私は私 それだけ', pt: 'Divisão 50/50 · Eu sou apenas eu' },
  { start: 114.5, end: 121.0, jp: '夢見てる？ なにも見てない？', pt: 'Chamas gêmeas irrompem no silêncio' },
  { start: 121.0, end: 126.0, jp: '語るも無駄な 自分の言葉', pt: 'Duas silhuetas frente a frente no escuro' },
  { start: 126.0, end: 139.0, jp: '悲しむなんて 疲れるだけよ', pt: 'Sob a lua branca · Basta seguir sem sentir' },
  { start: 139.0, end: 148.5, jp: '♪ Solo · Banda Prismriver ♪', pt: 'Teclado (Naruto) · Trompete (Valk) · Violino (Alok)' },
  { start: 148.5, end: 170.0, jp: '♪ Lua Negra & Folhas de Outono ♪', pt: 'Wukong diante do orbe negro e folhas ao vento' },
  { start: 170.0, end: 181.5, jp: '戸惑う言葉 与えられても', pt: 'Naruto empunha o bastão ao lado da dupla' },
  { start: 181.5, end: 195.5, jp: '自分の心 ただ上の空', pt: 'O olho gigante se abre e o guarda-chuva corta a luz' },
  { start: 195.5, end: 205.5, jp: 'もし私から 動くのならば', pt: 'A pena escreve e atravessa o papel branco' },
  { start: 205.5, end: 211.5, jp: 'すべて変えるのなら 黒にする', pt: 'Cabaça erguida · Se for mudar, pintarei de preto!' },
  { start: 211.5, end: 224.0, jp: 'こんな自分に 未来はあるの？', pt: 'A boneca nas mãos · Existe futuro pra mim?' },
  { start: 224.0, end: 238.2, jp: '今切ないの？ 今悲しいの？', pt: 'Sob a lua negra, aproximação em clarão branco' },
  { start: 238.2, end: 250.0, jp: '自分の事も わからないまま', pt: 'Duas silhuetas espelhadas sob a lua cheia' },
  { start: 250.0, end: 262.0, jp: '歩むことさえ 疲れるだけよ', pt: 'Corrida e cortes rápidos em meio ao caos monocromático' },
  { start: 262.0, end: 272.0, jp: '人のことなど 知りもしないわ', pt: 'Não conheço nada sobre as pessoas' },
  { start: 272.0, end: 284.0, jp: 'もし変われるのなら 白になる', pt: 'Se puder mudar, me tornarei branca!' },
  { start: 284.0, end: 295.0, jp: '今夢見てる？ なにも見てない？', pt: 'Mãos sobre a lâmina · Estou sonhando?' },
  { start: 295.0, end: 300.5, jp: '語るも無駄な 自分の言葉', pt: 'Silhueta branca erguendo-se na escuridão' },
  { start: 300.5, end: 306.0, jp: '動くのならば すべて壊すの', pt: 'Queda invertida · Se me mover, quebrarei tudo!' },
  { start: 306.0, end: 311.5, jp: '重い瞼を 開けたのならば', pt: 'Yin-Yang gigante gira tomando toda a tela' },
  { start: 311.5, end: END_SECONDS + 1, jp: '— Bad Apple!! · Maçã Final —', pt: 'Obrigado por assistir · Firestorm 3D' },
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
  } else if (uBaMode < 6.5) {
    // Mode 6: Iconic giant eye aperture (ParamA = openHeight, ParamB = irisRadius)
    vec2 d = p * vec2(aspect, 1.0);
    float eyeW = 0.72;
    float upper = uBaParamA * pow(max(0.0001, 1.0 - abs(d.x) / eyeW), 1.42);
    float inEye = (1.0 - smoothstep(upper - 0.005, upper + 0.005, abs(d.y))) * step(abs(d.x), eyeW);
    float inIris = 1.0 - smoothstep(uBaParamB - 0.004, uBaParamB + 0.004, length(d));
    w = clamp((1.0 - inEye) + inIris * inEye, 0.0, 1.0);
    w = mix(w, 1.0 - w, step(0.5, uBaInvert));
  } else {
    // Mode 7: Iconic gothic arched doorway iris (ParamA = doorHalfWidth, ParamB = cx, ParamC = cy)
    vec2 d = (uv - vec2(uBaParamB, uBaParamC)) * vec2(aspect, 1.0);
    float hw = max(0.01, uBaParamA);
    float topArch = hw * 0.65;
    float bot = -hw * 1.35;
    float inRect = step(abs(d.x), hw) * step(bot, d.y) * step(d.y, topArch);
    float inCap = step(topArch, d.y) * (1.0 - smoothstep(hw - 0.005, hw + 0.005, length(vec2(d.x, d.y - topArch))));
    float inDoor = clamp(inRect + inCap, 0.0, 1.0);
    // Default (invert=0): white outside, black doorway inside
    w = 1.0 - inDoor;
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

function applyCompareMaskHook(mat: THREE.MeshBasicMaterial, uniforms: NotanUniforms) {
  mat.customProgramCacheKey = () => 'ba-compare-mask-v1';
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
      const body = /* glsl */ `
        if (uBaMode > 0.5) {
          vec2 screenUv = gl_FragCoord.xy / max(uBaResolution, vec2(1.0));
          float bgWhite = baIsWhiteBg(screenUv);
          if (uBaMode > 5.5) {
            // Mode 6 (eye aperture) & Mode 7 (arched gothic doorway): strictly clip overlay inside opening!
            if (bgWhite > 0.5) discard;
          } else {
            // Modes 1-5 (splits, wipes, spiral): color-code opposite half so transition line reads sharply!
            gl_FragColor.rgb = mix(vec3(0.0, 0.90, 1.0), vec3(1.0, 0.22, 0.72), bgWhite);
          }
        }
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
  // Sleek distant gothic manor silhouette (inspired by Bad Apple!! 0:50 corner shot)
  const wallShape = new THREE.Shape();
  wallShape.moveTo(-2.8, 0);
  wallShape.lineTo(-2.8, 0.95);
  wallShape.lineTo(-2.25, 0.95);
  wallShape.lineTo(-2.25, 1.25);
  wallShape.lineTo(-1.75, 1.25);
  wallShape.lineTo(-1.75, 1.02);
  wallShape.lineTo(-1.2, 1.02);
  wallShape.lineTo(-0.85, 1.55);
  wallShape.lineTo(-0.45, 1.02);
  wallShape.lineTo(0.45, 1.02);
  wallShape.lineTo(0.85, 1.55);
  wallShape.lineTo(1.2, 1.02);
  wallShape.lineTo(1.75, 1.02);
  wallShape.lineTo(1.75, 1.25);
  wallShape.lineTo(2.25, 1.25);
  wallShape.lineTo(2.25, 0.95);
  wallShape.lineTo(2.8, 0.95);
  wallShape.lineTo(2.8, 0);
  wallShape.closePath();
  const wall = new THREE.Mesh(new THREE.ShapeGeometry(wallShape), mat);
  g.add(wall);

  const spireSpecs: Array<[number, number, number, number]> = [
    [-2.5, 0.95, 0.24, 0.85],
    [-1.48, 1.15, 0.28, 1.1],
    [0.0, 1.0, 0.42, 1.45],
    [1.48, 1.15, 0.28, 1.1],
    [2.5, 0.95, 0.24, 0.85],
  ];
  for (const [tx, baseY, r, h] of spireSpecs) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r * 0.95, h * 0.55, 8), mat);
    shaft.position.set(tx, baseY + h * 0.25, 0.02);
    const dome = new THREE.Mesh(new THREE.ConeGeometry(r * 1.12, h * 0.72, 10), mat);
    dome.position.set(tx, baseY + h * 0.86, 0.02);
    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, h * 0.36, 6), mat);
    needle.position.set(tx, baseY + h * 1.32, 0.02);
    g.add(shaft, dome, needle);
  }
  return g;
}

function createGramophoneMesh(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  // Ornate parlor stand / table
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.22, 0.56), mat);
  box.position.set(0, 0.92, 0);
  const legSpread: Array<[number, number]> = [
    [-0.31, -0.21],
    [0.31, -0.21],
    [-0.31, 0.21],
    [0.31, 0.21],
  ];
  for (const [lx, lz] of legSpread) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.02, 0.84, 8), mat);
    leg.position.set(lx, 0.42, lz);
    g.add(leg);
  }
  // Plinth + vinyl disc
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.46), mat);
  plinth.position.set(-0.08, 1.09, 0);
  const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.2, 0.028, 24), mat);
  platter.position.set(-0.08, 1.18, 0);
  // Curved brass horn arm
  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, 1.18, 0),
    new THREE.Vector3(-0.34, 1.34, 0),
    new THREE.Vector3(-0.24, 1.54, 0),
    new THREE.Vector3(-0.02, 1.66, 0),
  ]);
  const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 18, 0.042, 10, false), mat);
  // Flared gramophone horn bell
  const hornPts = [
    new THREE.Vector2(0.04, 0.0),
    new THREE.Vector2(0.08, 0.14),
    new THREE.Vector2(0.16, 0.28),
    new THREE.Vector2(0.32, 0.44),
    new THREE.Vector2(0.39, 0.5),
  ];
  const horn = new THREE.Mesh(new THREE.LatheGeometry(hornPts, 24), mat);
  horn.position.set(-0.02, 1.66, 0);
  horn.rotation.z = -1.16;
  // Side cabinet & winding crank
  const crank = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.022), mat);
  crank.position.set(0.2, 1.08, 0.1);
  g.add(box, plinth, platter, arm, horn, crank);
  return g;
}

function createArchedWindowMesh(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  const hw = 0.16;
  const h = 0.28;
  s.moveTo(-hw, 0);
  s.lineTo(-hw, h);
  s.absarc(0, h, hw, Math.PI, 0, true);
  s.lineTo(hw, 0);
  s.closePath();
  g.add(new THREE.Mesh(new THREE.ShapeGeometry(s, 20), mat));
  return g;
}

function createParlorSetMesh(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  // Round pedestal side table
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.62, 0.08, 20), mat);
  top.position.set(0, 0.86, 0);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.82, 10), mat);
  stem.position.set(0, 0.42, 0);
  const footA = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.07, 0.1), mat);
  footA.position.set(0, 0.05, 0);
  footA.rotation.z = 0.12;
  const footB = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.84), mat);
  footB.position.set(0, 0.05, 0);
  // High-back gothic chair
  const chair = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.42), mat);
  seat.position.set(0, 0.56, 0);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.82, 0.42), mat);
  back.position.set(0.2, 0.96, 0);
  const finial = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 6), mat);
  finial.position.set(0.2, 1.44, 0);
  for (const [lx, lz] of [[-0.18, -0.16], [0.18, -0.16], [-0.18, 0.16], [0.18, 0.16]]) {
    const cLeg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.56, 0.05), mat);
    cLeg.position.set(lx, 0.28, lz);
    chair.add(cLeg);
  }
  chair.add(seat, back, finial);
  chair.position.set(1.18, 0, 0);
  g.add(top, stem, footA, footB, chair);
  return g;
}

function createOpenBookMesh(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const left = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.024), mat);
  left.position.set(-0.225, 0, 0.02);
  left.rotation.y = 0.2;
  const right = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.024), mat);
  right.position.set(0.225, 0, 0.02);
  right.rotation.y = -0.2;
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.36, 8), mat);
  spine.position.set(0, 0, 0.005);
  g.add(left, right, spine);
  return g;
}

function createReachingHandMesh(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  // Forearm extending right -> palm -> 4 fingers + thumb pointing left (matches 00:38 & 00:54!)
  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.13, 1.35, 10), mat);
  forearm.rotation.z = Math.PI * 0.5;
  forearm.position.set(0.75, 0, 0);
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.09), mat);
  palm.position.set(-0.05, 0, 0);
  g.add(forearm, palm);
  const fingerSpecs: Array<[number, number, number, number]> = [
    [-0.36, 0.075, 0.12, 0.28],
    [-0.41, 0.025, 0.03, 0.34],
    [-0.39, -0.028, -0.05, 0.32],
    [-0.34, -0.078, -0.14, 0.26],
  ];
  for (const [fx, fy, rot, len] of fingerSpecs) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.026, len, 7), mat);
    f.rotation.z = Math.PI * 0.5 + rot;
    f.position.set(fx, fy, 0);
    g.add(f);
  }
  const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.24, 7), mat);
  thumb.rotation.z = Math.PI * 0.5 - 0.62;
  thumb.position.set(-0.18, -0.14, 0.01);
  g.add(thumb);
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
  private compareMat: THREE.MeshBasicMaterial;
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
  private bookProp: THREE.Group;
  private gramophoneProp: THREE.Group;
  private archedWindowProp: THREE.Group;
  private parlorSetProp: THREE.Group;
  private reachingHandProp: THREE.Group;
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
  private compareMode = false;
  private compareOpacity = 0.62;
  private propsMatMode: BadAppleVisualMode | 'compare' = 'pure';
  private resizeObserver: ResizeObserver | null = null;
  private onFrameSync?: (time: number, isPlaying: boolean) => void;
  private isMuted = false;
  private isDisposed = false;
  private rafId = 0;
  private timeoutId = 0;
  private lastTickPerf = 0;
  private beatEnergy = 0;
  private onTelemetry?: (t: BadAppleTelemetry) => void;
  private lastTelemetryAt = 0;
  private lastActInfo = { actIndex: 1, actTitle: 'ATO I · A MAÇÃ PROIBIDA' };

  constructor(
    container: HTMLElement,
    onTelemetry?: (t: BadAppleTelemetry) => void,
    onFrameSync?: (time: number, isPlaying: boolean) => void
  ) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.onFrameSync = onFrameSync;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0x000000, 1);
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

    this.compareMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: this.compareOpacity,
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    applyCompareMaskHook(this.compareMat, this.notanUniforms);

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
    this.bookProp = createOpenBookMesh(this.propMatAuto);
    this.gramophoneProp = createGramophoneMesh(this.propMatAuto);
    this.archedWindowProp = createArchedWindowMesh(this.propMatAuto);
    this.parlorSetProp = createParlorSetMesh(this.propMatAuto);
    this.reachingHandProp = createReachingHandMesh(this.propMatAuto);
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
      this.gramophoneProp,
      this.archedWindowProp,
      this.parlorSetProp,
      this.reachingHandProp,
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

    this.audio = new Audio(BAD_APPLE_5M_AUDIO_URL);
    this.audio.preload = 'auto';
    this.audio.loop = false;
    this.audio.volume = 0.88;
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
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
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

  public setCompareMode(enabled: boolean) {
    if (this.compareMode === enabled) return;
    this.compareMode = enabled;
    this.renderer.setClearColor(0x000000, enabled ? 0 : 1);
    this.syncActiveMaterials();
    this.handleResize();
    this.emitTelemetryNow();
  }

  public setCompareOpacity(alpha: number) {
    const clamped = THREE.MathUtils.clamp(alpha, 0.15, 1.0);
    this.compareOpacity = clamped;
    this.compareMat.opacity = clamped;
    this.emitTelemetryNow();
  }

  private getActiveMaterialMode(): BadAppleVisualMode | 'compare' {
    return this.compareMode ? 'compare' : this.visualMode;
  }

  private syncActiveMaterials() {
    const activeMode = this.getActiveMaterialMode();
    const targetMat =
      activeMode === 'compare'
        ? this.compareMat
        : activeMode === 'pure'
          ? this.propMatAuto
          : this.propMatContour;

    if (activeMode === 'contour') {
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

    for (const actor of this.cast.values()) {
      if (actor.appliedMode !== activeMode) {
        actor.appliedMode = activeMode;
        actor.rig.root.traverse((c) => {
          const m = c as THREE.Mesh;
          if (m.isMesh) m.material = targetMat;
        });
      }
    }
    for (const entry of this.firestormCast.values()) {
      if (entry.appliedMode !== activeMode) {
        entry.appliedMode = activeMode;
        applyNotanMatSkippingFx(entry.rig.root, targetMat, false);
      }
      if (entry.rig.fbxRig && entry.fbxAppliedMode !== activeMode) {
        entry.fbxAppliedMode = activeMode;
        applyNotanMatSkippingFx(entry.rig.fbxRig.rootGroup, targetMat, true);
      }
    }
    if (this.propsMatMode !== activeMode) {
      this.propsMatMode = activeMode;
      const swappable = new Set<THREE.Material>([this.propMatAuto, this.propMatContour, this.compareMat]);
      this.scene.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh || m.userData?.baSkipNotan) return;
        const cur = m.material;
        if (cur && !Array.isArray(cur) && swappable.has(cur)) {
          m.material = activeMode === 'compare' ? this.compareMat : this.propMatAuto;
        }
      });
    }
  }

  public setVisualMode(mode: BadAppleVisualMode) {
    this.visualMode = mode;
    this.notanUniforms.uBaContour.value = mode === 'contour' ? 1 : 0;
    this.syncActiveMaterials();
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
    this.yinYangGroup.scale.setScalar(1);
    this.appleProp.visible = false;
    this.appleProp.scale.setScalar(1);
    this.vialProp.visible = false;
    this.vialProp.scale.setScalar(1);
    this.broomProp.visible = false;
    this.broomProp.scale.setScalar(1);
    this.castleSkyline.visible = false;
    this.teaCupProp.visible = false;
    this.teaCupProp.scale.setScalar(1);
    this.daggerProp.visible = false;
    this.daggerProp.scale.setScalar(1);
    this.katanaProp.visible = false;
    this.katanaPropB.visible = false;
    this.scytheProp.visible = false;
    this.scytheProp.scale.setScalar(1);
    this.boatProp.visible = false;
    this.sakuraTree.visible = false;
    this.flameGroup.visible = false;
    this.moonOrb.visible = false;
    this.moonOrb.scale.setScalar(1);
    this.bandProps.keyboard.visible = false;
    this.bandProps.trumpet.visible = false;
    this.bandProps.violin.visible = false;
    this.bandProps.bow.visible = false;
    this.bandProps.musicNotes.visible = false;
    this.mapleGroup.visible = false;
    this.mapleGroup.scale.setScalar(1);
    this.goheiProp.visible = false;
    this.umbrellaProp.visible = false;
    this.gourdProp.visible = false;
    this.bookProp.visible = false;
    this.bookProp.scale.setScalar(1);
    this.bookProp.rotation.set(0, 0, 0);
    this.gramophoneProp.visible = false;
    this.gramophoneProp.scale.setScalar(1);
    this.gramophoneProp.rotation.set(0, 0, 0);
    this.archedWindowProp.visible = false;
    this.archedWindowProp.scale.setScalar(1);
    this.parlorSetProp.visible = false;
    this.parlorSetProp.scale.setScalar(1);
    this.reachingHandProp.visible = false;
    this.reachingHandProp.scale.setScalar(1);
    this.reachingHandProp.rotation.set(0, 0, 0);
    this.quillProp.visible = false;
    this.dollProp.visible = false;
    this.beamLine.visible = false;
    this.beamLine.scale.setScalar(1);
    this.beamLine.rotation.set(0, 0, 0);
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
      const activeMode = this.getActiveMaterialMode();
      if (entry.rig.fbxRig && entry.fbxAppliedMode !== activeMode) {
        entry.fbxAppliedMode = activeMode;
        const targetMat =
          activeMode === 'compare'
            ? this.compareMat
            : activeMode === 'pure'
              ? this.propMatAuto
              : this.propMatContour;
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
    const easeOut = (x: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
    const easeInOut = (x: number) => {
      const c = Math.max(0, Math.min(1, x));
      return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
    };
    const snap = (val: number, start: number, dur = 0.25) => easeOut((val - start) / dur);

    // Beat-reactive subtle breathing camera FOV
    const targetFov = 38 - this.beatEnergy * 1.15;
    if (Math.abs(this.camera.fov - targetFov) > 0.04) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    // Subtle continuous living motion so NO silhouette ever looks frozen
    const animateBreath = (fig: TouhouFigureRig, speed = 2.4, amp = 0.045) => {
      fig.torso.rotation.x += Math.sin(t * speed) * amp;
      fig.head.rotation.z += Math.sin(t * speed * 0.7) * (amp * 0.8);
      fig.leftArm.rotation.z -= Math.abs(Math.sin(t * speed * 0.5)) * amp;
      fig.rightArm.rotation.z += Math.abs(Math.sin(t * speed * 0.5)) * amp;
    };

    const animateStride = (fig: TouhouFigureRig, speed = 7.2, amp = 0.55) => {
      const s = Math.sin(t * speed);
      fig.leftLeg.rotation.x = s * amp;
      fig.rightLeg.rotation.x = -s * amp;
      fig.leftKnee.rotation.x = Math.max(0, -s) * amp * 0.85;
      fig.rightKnee.rotation.x = Math.max(0, s) * amp * 0.85;
      fig.bodyPivot.position.y += Math.abs(Math.cos(t * speed)) * 0.055;
      fig.leftArm.rotation.x = -s * amp * 0.65;
      fig.rightArm.rotation.x = s * amp * 0.65;
    };

    const poseBroomRider = (bx: number, by: number, starStretch = 0.16) => {
      this.updateStars(t, starStretch);
      this.broomProp.visible = true;
      this.broomProp.position.set(bx, by, 0);
      this.broomProp.rotation.set(0, 0, Math.sin(t * 3.1) * 0.045);
      this.broomProp.scale.setScalar(0.88);
      const marisa = this.showFigure('marisa');
      marisa.root.position.set(bx - 0.12, by - 0.56, 0);
      marisa.root.rotation.set(0, -Math.PI * 0.5, -0.14 + Math.sin(t * 3.1) * 0.04);
      marisa.root.scale.setScalar(0.92);
      marisa.torso.rotation.x = 0.22 + Math.sin(t * 4.2) * 0.05;
      marisa.head.rotation.x = -0.12 + Math.cos(t * 3.4) * 0.04;
      marisa.rightArm.rotation.x = -1.02 + Math.sin(t * 5.0) * 0.05;
      marisa.leftArm.rotation.x = -0.82 - Math.sin(t * 5.0) * 0.05;
      marisa.rightLeg.rotation.x = -0.45 + Math.sin(t * 3.6) * 0.08;
      marisa.rightKnee.rotation.x = 0.88;
      marisa.leftLeg.rotation.x = 0.25 - Math.sin(t * 3.6) * 0.08;
      marisa.leftKnee.rotation.x = 0.82;
      return marisa;
    };

    const updateHaloOrbsRing = (cy: number, radius: number, tiltX: number, speed: number, orbScale: number) => {
      this.haloOrbs.visible = true;
      const cosT = Math.cos(tiltX);
      const sinT = Math.sin(tiltX);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + t * speed;
        const x = Math.cos(a) * radius;
        const z0 = Math.sin(a) * radius;
        const y = cy + z0 * sinT;
        const z = z0 * cosT;
        _tmpVec.set(x, y, z);
        _tmpQuat.identity();
        _tmpScale.setScalar(orbScale * (0.85 + 0.25 * Math.sin(t * 4 + i)));
        _tmpMat4.compose(_tmpVec, _tmpQuat, _tmpScale);
        this.haloOrbs.setMatrixAt(i, _tmpMat4);
      }
      this.haloOrbs.instanceMatrix.needsUpdate = true;
    };

    // =========================================================================
    // ACT I (0.0 – 15.0s): Smooth pull-back, apple presentation, toss & drop
    // =========================================================================
    if (t < 15.0) {
      if (t < 1.35) {
        this.setNotanStage(4, false, easeOut(t / 1.35) * 0.12, 0.5, 0.5);
        this.camera.position.set(0, 1.35, 3.0);
        this.camera.lookAt(0, 1.35, 0);
        return { actIndex: 1, actTitle: 'ATO I · REIMU & A MAÇÃ PROIBIDA' };
      }
      if (t < 6.5) {
        const p = (t - 1.35) / 5.15;
        this.setNotanStage(0, true);
        const reimu = this.showFigure('reimu');
        reimu.root.position.set(Math.sin(p * Math.PI) * 0.08, 0, 0);
        reimu.root.rotation.y = lerp(Math.PI * 0.22, -Math.PI * 0.45, easeInOut(p));
        animateBreath(reimu, 2.2, 0.05);
        reimu.head.rotation.x = 0.08 * p;
        reimu.rightArm.rotation.x = lerp(-0.15, -0.55, easeInOut(p));
        this.camera.position.set(Math.sin(p * 1.4) * 0.12, lerp(1.54, 1.36, easeOut(p)), lerp(1.42, 3.12, easeOut(p)));
        this.camera.lookAt(0, 1.35, 0);
        return { actIndex: 1, actTitle: 'ATO I · REIMU & A MAÇÃ PROIBIDA' };
      }
      if (t < 11.7) {
        this.setNotanStage(0, true);
        const isToss = t >= 10.6;
        const tossP = isToss ? snap(t, 10.6, 0.35) : 0;
        const reimu = this.showFigure('reimu');
        reimu.root.position.set(lerp(0.62, 0.78, sstep(t, 6.5, 10.6)), 0, 0);
        reimu.root.rotation.y = -Math.PI * 0.5;
        const holdP = sstep(t, 6.5, 8.8);
        reimu.head.rotation.x = 0.22 * holdP - 0.42 * tossP;
        reimu.rightArm.rotation.x = lerp(-1.1, -1.3, holdP) - 0.72 * tossP;
        reimu.rightElbow.rotation.x = lerp(-0.52, -0.82, holdP) + 0.38 * tossP;
        reimu.leftArm.rotation.x = lerp(-0.85, -1.08, holdP) - 0.45 * tossP;
        reimu.leftElbow.rotation.x = -0.68;
        animateBreath(reimu, 2.4, 0.04);

        this.appleProp.visible = t < 11.45;
        if (!isToss) {
          this.snapPropToHand(reimu, this.appleProp, 'right', 0.08, 0.02);
          this.appleProp.scale.setScalar(0.28);
          this.appleProp.rotation.set(0.08, t * 1.1, 0.1);
        } else {
          this.appleProp.position.set(lerp(0.18, 0.0, tossP), lerp(1.22, 2.38, tossP), 0);
          this.appleProp.scale.setScalar(lerp(0.28, 0.52, tossP));
          this.appleProp.rotation.set(tossP * 3.8, tossP * 5.2, 0.2);
        }
        this.camera.position.set(0, 1.38, lerp(2.95, 2.15, sstep(t, 6.5, 11.5)));
        this.camera.lookAt(0.22, 1.35, 0);
        return { actIndex: 1, actTitle: 'ATO I · REIMU & A MAÇÃ PROIBIDA' };
      }
      if (t < 13.5) {
        const ap = (t - 11.7) / 1.8;
        this.setNotanStage(0, true);
        this.appleProp.visible = true;
        this.appleProp.position.set(lerp(-0.1, 0.16, ap), lerp(2.22, 1.12, easeInOut(ap)), 0);
        this.appleProp.rotation.set(ap * 3.2, ap * 4.5, -0.4 + ap * 1.1);
        this.appleProp.scale.setScalar(lerp(0.55, 0.88, easeOut(ap)));
        this.camera.position.set(0, 1.35, lerp(3.4, 3.0, ap));
        this.camera.lookAt(0, 1.35, 0);
      } else {
        // Fast slash transition into black inverted apple shot!
        const ap = (t - 13.5) / 1.5;
        const wipe = ap < 0.25;
        this.setNotanStage(wipe ? 2 : 0, wipe, lerp(0.0, 1.0, ap / 0.25));
        this.appleProp.visible = true;
        this.appleProp.position.set(-0.04, lerp(1.92, 1.48, easeOut(ap)), 0);
        this.appleProp.rotation.set(Math.PI, ap * 2.4, 0.25);
        this.appleProp.scale.setScalar(lerp(0.95, 1.18, ap));
        this.camera.position.set(0, 1.35, 3.15);
        this.camera.lookAt(0, 1.35, 0);
      }
      return { actIndex: 1, actTitle: 'ATO I · REIMU & A MAÇÃ PROIBIDA' };
    }

    // =========================================================================
    // ACT II (15.0 – 26.8s): Slash catch -> Valk broom flight -> Arched doorway!
    // =========================================================================
    if (t < 26.8) {
      if (t < 17.5) {
        const local = t - 15.0;
        const wipe = local < 0.55;
        this.setNotanStage(wipe ? 3 : 0, wipe, lerp(-0.9, 0.9, local / 0.55), 0.35);
        const marisa = this.showFigure('marisa');
        marisa.root.position.set(lerp(-0.55, -0.18, easeOut(local / 2.5)), 0, 0);
        marisa.root.rotation.y = lerp(Math.PI * 0.5, Math.PI * 0.35, local / 2.5);
        marisa.rightArm.rotation.x = lerp(-1.55, -1.08, easeOut(local / 1.6));
        marisa.rightElbow.rotation.x = -0.78;
        animateBreath(marisa, 3.2, 0.05);
        this.appleProp.visible = local < 1.85;
        this.snapPropToHand(marisa, this.appleProp, 'right', 0.08, 0.02);
        this.appleProp.scale.setScalar(0.32);
        this.camera.position.set(0, 1.42, lerp(2.05, 2.85, local / 2.5));
        this.camera.lookAt(0.05, 1.36, 0);
      } else if (t < 22.5) {
        this.setNotanStage(0, false);
        const fp = (t - 17.5) / 5.0;
        poseBroomRider(lerp(0.45, -0.18, fp), 1.64 + Math.sin(t * 4.2) * 0.08, 0.16 + this.beatEnergy * 0.18);
        this.camera.position.set(lerp(0.35, -0.2, fp), 1.42, lerp(7.8, 6.8, fp));
        this.camera.lookAt(0, 1.38, 0);
      } else {
        const dp = (t - 22.5) / 4.3;
        const doorW = lerp(0.48, 0.035, easeOut(Math.min(1, dp * 1.1)));
        this.setNotanStage(7, false, doorW, 0.5, 0.51);
        poseBroomRider(lerp(0.1, -0.02, dp), 1.54 + Math.sin(t * 4.0) * 0.05, 0.1);
        this.camera.position.set(0, 1.42, lerp(7.0, 8.6, dp));
        this.camera.lookAt(0, 1.38, 0);
      }
      return { actIndex: 2, actTitle: 'ATO II · VOO NA VASSOURA' };
    }

    // =========================================================================
    // ACT III (26.8 – 43.6s): EXACT match to ba_exact18.png with smooth wipes!
    // =========================================================================
    if (t < 43.6) {
      if (t < 30.2) {
        const lp = (t - 26.8) / 3.4;
        const wipe = lp < 0.16;
        this.setNotanStage(wipe ? 4 : 0, true, wipe ? easeOut(lp / 0.16) * 1.1 : 0.5, 0.5, 0.5);
        this.gramophoneProp.visible = true;
        this.gramophoneProp.position.set(lerp(-0.42, -0.68, lp), -0.62 + Math.sin(t * 2.4) * 0.02, 0);
        this.gramophoneProp.rotation.y = lerp(0.08, 0.24, lp);
        this.gramophoneProp.scale.setScalar(lerp(1.64, 1.5, lp) + this.beatEnergy * 0.035);
        this.archedWindowProp.visible = true;
        this.archedWindowProp.position.set(lerp(1.52, 1.22, lp), 1.66, -0.8);
        this.archedWindowProp.scale.setScalar(1.08);
        this.camera.position.set(lerp(0.18, -0.1, lp), 1.32, lerp(3.4, 3.85, lp));
        this.camera.lookAt(0, 1.28, 0);
      } else if (t < 33.2) {
        const lp = (t - 30.2) / 3.0;
        this.setNotanStage(0, true);
        this.gramophoneProp.visible = true;
        this.gramophoneProp.position.set(-1.55, -0.18, -0.15);
        this.gramophoneProp.rotation.y = 0.18;
        this.gramophoneProp.scale.setScalar(1.06 + this.beatEnergy * 0.02);
        this.archedWindowProp.visible = true;
        this.archedWindowProp.position.set(-0.55, 1.56, -0.95);
        this.archedWindowProp.scale.setScalar(0.76);
        this.parlorSetProp.visible = true;
        this.parlorSetProp.position.set(0.35, -0.35, -0.1);
        this.parlorSetProp.scale.setScalar(0.95);
        this.camera.position.set(lerp(-0.65, 0.55, easeInOut(lp)), 1.18, lerp(4.6, 4.15, lp));
        this.camera.lookAt(0, 1.02, 0);
      } else if (t < 36.2) {
        const pp = (t - 33.2) / 3.0;
        this.setNotanStage(pp < 0.14 ? 2 : 0, false, lerp(0.0, 1.0, pp / 0.14));
        this.bookProp.visible = true;
        this.bookProp.position.set(lerp(-0.1, 0.06, pp), 1.12, 0.25);
        this.bookProp.rotation.set(-1.08 + pp * 0.16, 0.08 + pp * 0.12, -0.22 + pp * 0.14);
        this.bookProp.scale.set(lerp(3.05, 3.65, easeOut(pp)), lerp(2.5, 3.0, easeOut(pp)), 1.5);
        this.camera.position.set(lerp(-0.22, 0.18, pp), lerp(2.25, 2.0, pp), lerp(2.85, 2.45, pp));
        this.camera.lookAt(0, 1.12, 0.1);
      } else if (t < 39.2) {
        const hp = (t - 36.2) / 3.0;
        this.setNotanStage(0, true);
        this.reachingHandProp.visible = true;
        this.reachingHandProp.position.set(lerp(1.52, 0.52, easeInOut(hp)), lerp(2.18, 1.62, easeInOut(hp)), 0.1);
        this.reachingHandProp.rotation.set(0, 0, lerp(0.38, 0.12, hp));
        this.reachingHandProp.scale.setScalar(1.38);
        this.camera.position.set(lerp(0.18, -0.1, hp), 1.45, lerp(3.25, 2.85, hp));
        this.camera.lookAt(0, 1.42, 0);
      } else if (t < 41.3) {
        const rp = (t - 39.2) / 2.1;
        this.setNotanStage(0, true);
        const reisen = this.showFigure('reisen');
        reisen.root.position.set(0, lerp(-0.62, -0.12, easeOut(rp)), 0);
        reisen.root.rotation.y = lerp(-0.35, 0.18, easeInOut(rp));
        animateBreath(reisen, 3.0, 0.05);
        this.camera.position.set(0, 1.74, lerp(1.9, 2.52, rp));
        this.camera.lookAt(0, 1.68, 0);
      } else if (t < 42.6) {
        const lp = (t - 41.3) / 1.3;
        this.setNotanStage(0, true);
        this.gramophoneProp.visible = true;
        this.gramophoneProp.position.set(-1.32, 0.02, -0.1);
        this.gramophoneProp.rotation.y = 0.18;
        this.gramophoneProp.scale.setScalar(0.95);
        this.archedWindowProp.visible = true;
        this.archedWindowProp.position.set(-0.22, 1.48, -0.85);
        this.archedWindowProp.scale.setScalar(0.84);
        this.parlorSetProp.visible = true;
        this.parlorSetProp.position.set(0.18, -0.02, -0.05);
        this.parlorSetProp.scale.setScalar(0.92);
        const host = this.showFigure('reisen');
        host.root.position.set(0.68, 0.02, 0.08);
        host.root.rotation.y = -Math.PI * 0.45 + lp * 0.18;
        animateBreath(host, 2.8, 0.04);
        this.camera.position.set(lerp(-0.18, 0.18, lp), 1.38, lerp(5.45, 5.0, lp));
        this.camera.lookAt(0, 1.15, 0);
      } else {
        const ap = (t - 42.6) / 1.0;
        this.setNotanStage(7, false, lerp(0.16, 0.96, snap(ap, 0, 0.85)), 0.5, 0.5);
        poseBroomRider(lerp(-0.1, 0.12, ap), 1.54, 0.14);
        this.camera.position.set(0, 1.42, lerp(8.6, 7.2, ap));
        this.camera.lookAt(0, 1.38, 0);
      }
      return { actIndex: 3, actTitle: 'ATO III · MANSÃO & GRAMOFONE' };
    }

    // =========================================================================
    // ACT IV (43.6 – 56.5s): Broom flight -> Corner castle -> Vial drop & tumble!
    // =========================================================================
    if (t < 56.5) {
      if (t < 50.2) {
        this.setNotanStage(0, false);
        const fp = (t - 43.6) / 6.6;
        poseBroomRider(lerp(0.32, -0.06, fp), 1.64 + Math.sin(t * 4.4) * 0.08, fp > 0.45 ? 0.65 : 0.18);
        this.camera.position.set(lerp(-0.2, 0.25, fp), 1.42, lerp(7.4, 6.7, fp));
        this.camera.lookAt(0, 1.38, 0);
      } else if (t < 53.0) {
        const cp = snap(t, 50.2, 0.5);
        this.setNotanStage(0, false);
        poseBroomRider(lerp(0.55, 0.82, (t - 50.2) / 2.8), 1.62 + Math.sin(t * 4.0) * 0.07, 0.2);
        this.castleSkyline.visible = true;
        this.castleSkyline.position.set(lerp(-3.2, -1.95, cp), -0.58, -1.8);
        this.castleSkyline.scale.setScalar(0.68);
        this.camera.position.set(0, 1.42, 7.2);
        this.camera.lookAt(0, 1.38, 0);
      } else if (t < 55.2) {
        const vp = (t - 53.0) / 2.2;
        this.setNotanStage(vp < 0.15 ? 4 : 0, false, lerp(0.05, 1.15, vp / 0.15), 0.5, 0.5);
        this.reachingHandProp.visible = true;
        this.reachingHandProp.position.set(lerp(0.52, 0.92, easeOut(vp)), lerp(1.52, 1.88, easeOut(vp)), 0);
        this.reachingHandProp.rotation.set(0, 0, 0.08 + vp * 0.24);
        this.reachingHandProp.scale.setScalar(1.22);
        this.vialProp.visible = true;
        this.vialProp.position.set(lerp(0.06, -0.14, vp), lerp(1.44, 0.85, vp * vp), 0);
        this.vialProp.rotation.set(vp * 2.4, vp * 3.6, vp * 1.1);
        this.vialProp.scale.setScalar(0.92);
        this.camera.position.set(0, 1.35, lerp(2.85, 3.15, vp));
        this.camera.lookAt(0, 1.3, 0);
      } else {
        const wp = (t - 55.2) / 1.3;
        this.setNotanStage(wp < 0.22 ? 3 : 0, true, lerp(-0.85, 0.85, wp / 0.22), 0.45);
        this.vialProp.visible = true;
        this.vialProp.position.set(lerp(-0.22, 0.22, wp), lerp(1.55, 1.08, wp), 0);
        this.vialProp.rotation.set(wp * 4.2, wp * 5.0, Math.PI * 0.35 + wp * 1.8);
        this.vialProp.scale.setScalar(1.1);
        this.camera.position.set(0, 1.35, 3.1);
        this.camera.lookAt(0, 1.3, 0);
      }
      return { actIndex: 4, actTitle: 'ATO IV · SOBREVOANDO O CASTELO' };
    }

    // =========================================================================
    // ACT V (56.5 – 75.5s): Patchouli -> Pointing -> Remilia wings -> Teacup -> Sakuya!
    // =========================================================================
    if (t < 75.5) {
      if (t < 61.5) {
        const pp = (t - 56.5) / 5.0;
        this.setNotanStage(0, true);
        const patch = this.showFigure('yuyuko');
        patch.root.position.set(lerp(-0.55, -0.18, easeInOut(pp)), 0, 0);
        patch.root.rotation.y = lerp(0.28, -0.35, easeInOut(pp));
        animateBreath(patch, 2.5, 0.045);
        this.bookProp.visible = true;
        this.snapPropToHand(patch, this.bookProp, 'left', 0.05, 0.06);
        this.bookProp.rotation.set(0.2, Math.sin(t * 2.1) * 0.25, 0);
        this.bookProp.scale.setScalar(0.62);
        this.camera.position.set(0, 1.35, lerp(3.6, 3.15, pp));
        this.camera.lookAt(0, 1.28, 0);
      } else if (t < 64.0) {
        const rp = (t - 61.5) / 2.5;
        this.setNotanStage(rp < 0.16 ? 1 : 0, true, lerp(0.2, 0.85, rp / 0.16));
        const rem = this.showFigure('remilia');
        rem.root.position.set(lerp(0.45, 0.25, easeOut(rp)), -0.08, 0);
        rem.root.rotation.y = -Math.PI * 0.48;
        rem.rightArm.rotation.x = -1.65 + Math.sin(rp * Math.PI) * 0.22;
        rem.rightElbow.rotation.x = -0.35;
        animateBreath(rem, 3.2, 0.04);
        this.camera.position.set(0, 1.62, lerp(2.15, 1.88, rp));
        this.camera.lookAt(-0.08, 1.56, 0);
      } else if (t < 67.0) {
        const bp = (t - 64.0) / 3.0;
        this.setNotanStage(0, true);
        const rem = this.showFigure('remilia');
        rem.root.position.set(0, -0.04 + Math.sin(bp * Math.PI) * 0.06, 0);
        rem.root.rotation.y = Math.sin(bp * Math.PI * 2) * 0.12;
        rem.leftArm.rotation.set(-0.15, 0, -1.18 - Math.sin(t * 3.8) * 0.12);
        rem.rightArm.rotation.set(-0.15, 0, 1.18 + Math.sin(t * 3.8) * 0.12);
        if (rem.leftWing && rem.rightWing) {
          rem.leftWing.rotation.z = Math.sin(t * 4.0) * 0.14;
          rem.rightWing.rotation.z = -Math.sin(t * 4.0) * 0.14;
        }
        this.camera.position.set(0, 1.48, lerp(2.75, 2.38, bp));
        this.camera.lookAt(0, 1.42, 0);
      } else if (t < 70.0) {
        const tp = (t - 67.0) / 3.0;
        this.setNotanStage(0, true);
        const rem = this.showFigure('remilia');
        rem.root.position.set(lerp(0.72, 0.48, easeInOut(tp)), -0.02, 0);
        rem.root.rotation.y = -Math.PI * 0.5;
        rem.rightArm.rotation.x = lerp(-1.18, -1.42, easeInOut(tp));
        rem.rightElbow.rotation.x = -0.35;
        this.teaCupProp.visible = true;
        this.snapPropToHand(rem, this.teaCupProp, 'right', 0.06, 0.02);
        this.teaCupProp.rotation.set(0, tp * 1.4, -0.18 - tp * 0.38);
        this.teaCupProp.scale.setScalar(0.55);
        this.camera.position.set(0, 1.5, lerp(2.45, 2.2, tp));
        this.camera.lookAt(0.08, 1.44, 0);
      } else if (t < 72.2) {
        const tp = (t - 70.0) / 2.2;
        this.setNotanStage(tp < 0.2 ? 4 : 0, false, lerp(0.08, 1.1, tp / 0.2), 0.5, 0.5);
        this.teaCupProp.visible = true;
        this.teaCupProp.position.set(Math.sin(tp * 4) * 0.08, lerp(1.18, 0.65, easeInOut(tp)), 0);
        this.teaCupProp.rotation.set(tp * 1.2, tp * 2.8, tp * 0.7);
        this.teaCupProp.scale.setScalar(lerp(1.15, 1.38, tp));
        this.camera.position.set(0, 1.25, 2.65);
        this.camera.lookAt(0, 1.0, 0);
      } else {
        const sp = (t - 72.2) / 3.3;
        this.setNotanStage(0, false);
        const sakuya = this.showFigure('sakuya');
        sakuya.root.position.set(lerp(0.25, -0.1, sp), 0, 0);
        sakuya.root.rotation.y = lerp(-0.1, -Math.PI * 0.5, easeInOut(sp));
        sakuya.rightArm.rotation.set(-1.15 - Math.sin(sp * Math.PI) * 0.45, 0, 0.28);
        animateBreath(sakuya, 3.0, 0.045);
        this.daggerProp.visible = sp > 0.35;
        this.snapPropToHand(sakuya, this.daggerProp, 'right', 0.1, 0);
        this.camera.position.set(0, 1.42, lerp(2.85, 2.45, sp));
        this.camera.lookAt(0, 1.38, 0);
      }
      return { actIndex: 5, actTitle: 'ATO V · REMILIA & ADAGAS' };
    }

    // =========================================================================
    // ACT VI (75.5 – 101.0s): Flandre crystal wings -> Slash -> Youmu 2 katanas -> Petals
    // =========================================================================
    if (t < 101.0) {
      if (t < 85.5) {
        const fp = (t - 75.5) / 10.0;
        const smirkPhase = sstep(fp, 0.58, 0.88);
        this.setNotanStage(fp < 0.06 ? 3 : 0, false, lerp(-0.85, 0.85, fp / 0.06), 0.22);
        const flandre = this.showFigure('flandre');
        flandre.root.position.set(0, Math.sin(t * 2.2) * 0.04, 0);
        flandre.root.rotation.y = lerp(-0.15, 0.32, smirkPhase);
        flandre.leftArm.rotation.set(-0.45, 0, -0.95 - Math.sin(t * 2.8) * 0.1);
        flandre.rightArm.rotation.set(-0.45, 0, 0.95 + Math.sin(t * 2.8) * 0.1);
        if (flandre.leftWing && flandre.rightWing) {
          flandre.leftWing.rotation.z = Math.sin(t * 3.0) * 0.1;
          flandre.rightWing.rotation.z = -Math.sin(t * 3.0) * 0.1;
        }
        if (smirkPhase > 0.25) {
          this.smirkGroup.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) m.material = this.fixedBlackMat;
          });
          flandre.head.add(this.smirkGroup);
          this.smirkGroup.position.set(0.01, 0, this.castMode === 'firestorm' ? 0.15 : 0.144);
          this.smirkGroup.scale.setScalar(0.82);
          this.smirkGroup.visible = true;
        }
        this.camera.position.set(Math.sin(fp * 2.4) * 0.2, lerp(1.42, 1.54, smirkPhase), lerp(3.45, 1.98, easeInOut(fp)));
        this.camera.lookAt(0, lerp(1.36, 1.5, smirkPhase), 0);
      } else if (t < 86.4) {
        // Sharp katana beam slash cut!
        const sp = (t - 85.5) / 0.9;
        this.setNotanStage(3, false, lerp(-1.0, 1.0, sp), 0.04);
        this.beamLine.visible = true;
        this.beamLine.position.set(0, 1.38, 0);
        this.beamLine.scale.set(1.2, 2.8 * Math.sin(sp * Math.PI), 1);
        this.camera.position.set(0, 1.38, 3.0);
        this.camera.lookAt(0, 1.38, 0);
      } else if (t < 91.5) {
        const kp = (t - 86.4) / 5.1;
        this.setNotanStage(0, false);
        this.updateStars(t, 0.24);
        this.moonOrb.visible = true;
        this.moonOrb.position.set(1.25, 2.55, -2.5);
        this.moonOrb.scale.setScalar(0.16);
        const youmu = this.showFigure('youmu');
        youmu.root.position.set(lerp(0.25, -0.1, kp), 0, 0);
        youmu.root.rotation.y = lerp(-0.42, 0.35, easeInOut(kp));
        youmu.rightArm.rotation.set(-1.15 - Math.sin(t * 4.5) * 0.2, 0.35, 0.55);
        youmu.leftArm.rotation.set(-0.55 + Math.cos(t * 4.5) * 0.2, -0.35, -0.45);
        animateStride(youmu, 4.0, 0.22);
        this.katanaProp.visible = true;
        this.snapPropToHand(youmu, this.katanaProp, 'right', 0.05, 0);
        this.katanaProp.rotation.set(0.08, 0.2, -0.48 + Math.sin(t * 3.8) * 0.14);
        this.katanaPropB.visible = true;
        this.katanaPropB.position.set(-0.15, 0.9, -0.1);
        this.katanaPropB.rotation.set(0, 0, 0.42 - Math.sin(t * 3.8) * 0.12);
        const yuyukoBg = this.showFigure('yuyuko');
        yuyukoBg.root.position.set(-1.85, 0, -2.0);
        yuyukoBg.root.scale.setScalar(0.82);
        this.camera.position.set(lerp(-0.25, 0.25, kp), 1.38, lerp(4.25, 3.75, kp));
        this.camera.lookAt(0, 1.28, -0.4);
      } else if (t < 96.5) {
        const qp = (t - 91.5) / 5.0;
        this.setNotanStage(0, false);
        this.updateStars(t, 0.24);
        this.updatePetals(t, 'drift', 0.65);
        const youmu = this.showFigure('youmu');
        youmu.root.position.set(lerp(-0.58, -0.32, qp), 0, 0);
        youmu.root.rotation.y = Math.PI * 0.42 + Math.sin(qp * Math.PI) * 0.18;
        animateBreath(youmu, 2.8, 0.05);
        this.camera.position.set(0, 1.48, lerp(2.25, 1.98, qp));
        this.camera.lookAt(-0.25, 1.44, 0);
      } else {
        this.setNotanStage(0, false);
        this.updatePetals(t, 'burst', 0.92);
        this.camera.position.set(0, 1.35, 3.8);
        this.camera.lookAt(0, 1.35, 0);
      }
      return { actIndex: 6, actTitle: 'ATO VI · FLANDRE, KATANA & CEREJEIRA' };
    }

    // =========================================================================
    // ACT VII (101.0 – 114.5s): Komachi boat+scythe -> 50/50 vertical split -> profile!
    // =========================================================================
    if (t < 114.5) {
      if (t < 106.5) {
        const kp = (t - 101.0) / 5.5;
        this.setNotanStage(kp < 0.12 ? 3 : 0, false, lerp(-0.85, 0.85, kp / 0.12), -0.35);
        this.boatProp.visible = kp < 0.45;
        this.boatProp.position.set(lerp(-0.5, 0.5, kp / 0.45), 0.1, -0.2);
        this.boatProp.rotation.z = Math.sin(t * 2.2) * 0.04;
        const komachi = this.showFigure('komachi');
        komachi.root.position.set(lerp(-0.35, 0.18, kp), 0, 0);
        komachi.root.rotation.y = Math.PI * 0.46;
        komachi.rightArm.rotation.x = -0.95 + Math.sin(t * 2.8) * 0.14;
        animateBreath(komachi, 2.6, 0.04);
        this.scytheProp.visible = true;
        this.scytheProp.position.set(komachi.root.position.x - 0.1, 1.48, -0.08);
        this.scytheProp.rotation.set(0, 0, Math.PI * 0.48 + Math.sin(t * 2.8) * 0.08);
        this.scytheProp.scale.setScalar(1.22);
        this.camera.position.set(lerp(-0.2, 0.2, kp), 1.4, lerp(3.35, 2.85, kp));
        this.camera.lookAt(0, 1.3, 0);
      } else if (t < 110.5) {
        // EXACT 50/50 vertical split line!
        const sp = (t - 106.5) / 4.0;
        this.setNotanStage(1, false, lerp(0.45, 0.55, Math.sin(sp * Math.PI * 2) * 0.5 + 0.5), 0);
        const eiki = this.showFigure('eiki');
        eiki.root.position.set(0, 0, 0);
        eiki.root.rotation.y = Math.sin(sp * Math.PI * 2) * 0.28;
        animateBreath(eiki, 3.0, 0.045);
        this.camera.position.set(0, 1.38, lerp(2.7, 2.35, sp));
        this.camera.lookAt(0, 1.32, 0);
      } else {
        const yp = (t - 110.5) / 4.0;
        this.setNotanStage(0, false);
        const prof = this.showFigure('yuyuko');
        prof.root.position.set(lerp(0.28, 0.02, yp), 0, 0);
        prof.root.rotation.y = -Math.PI * 0.48 + yp * 0.2;
        prof.rightArm.rotation.x = lerp(-0.2, -1.05, easeOut(yp));
        this.camera.position.set(0, 1.45, lerp(2.75, 2.45, yp));
        this.camera.lookAt(0, 1.36, 0);
      }
      return { actIndex: 7, actTitle: 'ATO VII · A FOICE & 50/50' };
    }

    // =========================================================================
    // ACT VIII (114.5 – 139.0s): Twin flames -> Duo -> SPIRAL SWIRL (02:06!) -> Kaguya & Hand!
    // =========================================================================
    if (t < 139.0) {
      if (t < 116.8) {
        const mp = (t - 114.5) / 2.3;
        this.setNotanStage(0, false);
        const mokou = this.showFigure('mokou');
        mokou.root.position.set(lerp(0.28, 0.06, mp), 0, 0);
        mokou.root.rotation.y = -Math.PI * 0.48;
        mokou.rightArm.rotation.x = lerp(-0.6, -1.22, easeOut(mp));
        animateBreath(mokou, 3.0, 0.045);
        this.camera.position.set(0, 1.4, lerp(2.95, 2.65, mp));
        this.camera.lookAt(0, 1.34, 0);
      } else if (t < 121.0) {
        const fp = (t - 116.8) / 4.2;
        this.setNotanStage(0, false);
        const mokou = this.showFigure('mokou');
        mokou.rightArm.rotation.set(-1.15 - Math.sin(t * 6.0) * 0.08, 0, 0.35);
        mokou.leftArm.rotation.set(-1.15 + Math.sin(t * 6.0) * 0.08, 0, -0.35);
        this.flameGroup.visible = true;
        this.flameGroup.position.set(0, 1.15, -0.25);
        this.flameGroup.scale.set(1.2 + fp * 1.1 + this.beatEnergy * 0.2, 1.2 + fp * 1.4, 1.0);
        this.flameGroup.rotation.y = Math.sin(t * 6) * 0.14;
        this.camera.position.set(0, 1.38, lerp(3.05, 2.65, fp));
        this.camera.lookAt(0, 1.34, 0);
      } else if (t < 125.0) {
        const dp = (t - 121.0) / 4.0;
        this.setNotanStage(0, false);
        const mokou = this.showFigure('mokou');
        mokou.root.position.set(lerp(-0.85, -0.58, easeInOut(dp)), 0, 0);
        mokou.root.rotation.y = Math.PI * 0.46;
        animateBreath(mokou, 2.8, 0.04);
        const keine = this.showFigure('sanae');
        keine.root.position.set(lerp(0.85, 0.58, easeInOut(dp)), 0, 0);
        keine.root.rotation.y = -Math.PI * 0.46;
        animateBreath(keine, 2.8, 0.04);
        this.camera.position.set(0, 1.38, 3.25);
        this.camera.lookAt(0, 1.32, 0);
      } else if (t < 128.2) {
        // 02:06 EXACT: Iconic GIANT SPIRAL YIN-YANG VORTEX SWIRL!
        const sp = (t - 125.0) / 3.2;
        this.setNotanStage(5, false, sp * Math.PI * 3.8, lerp(2.0, 5.2, sp));
        this.camera.position.set(0, 1.38, 3.5);
        this.camera.lookAt(0, 1.35, 0);
      } else if (t < 135.5) {
        // 02:09–02:15: Kaguya reaching out with moon drifting across sky!
        const mp = (t - 128.2) / 7.3;
        this.setNotanStage(0, false);
        this.moonOrb.visible = true;
        this.moonOrb.position.set(lerp(-2.2, 2.1, mp), 2.08, -2.5);
        this.moonOrb.scale.setScalar(0.84);
        const kaguya = this.showFigure('kaguya');
        kaguya.root.position.set(lerp(0.75, -0.65, mp), 0, 0);
        kaguya.root.rotation.y = -Math.PI * 0.45;
        kaguya.rightArm.rotation.x = lerp(-0.5, -1.52, easeInOut(mp));
        animateBreath(kaguya, 2.4, 0.04);
        this.camera.position.set(0, 1.4, lerp(3.65, 3.25, mp));
        this.camera.lookAt(0, 1.36, 0);
      } else {
        // 02:16–02:19: Giant reaching hand upward into white flash!
        const hp = (t - 135.5) / 3.5;
        this.setNotanStage(hp > 0.68 ? 4 : 0, hp > 0.68, lerp(0.08, 1.45, (hp - 0.68) / 0.32), 0.5, 0.5);
        this.reachingHandProp.visible = hp < 0.85;
        this.reachingHandProp.position.set(lerp(-0.45, -0.05, hp), lerp(0.75, 1.72, easeOut(hp)), 0);
        this.reachingHandProp.rotation.set(0, 0, -Math.PI * 0.42);
        this.reachingHandProp.scale.setScalar(1.45);
        this.camera.position.set(0, 1.38, 3.2);
        this.camera.lookAt(0, 1.35, 0);
      }
      return { actIndex: 8, actTitle: 'ATO VIII · CHAMAS & A LUA ETERNA' };
    }

    // =========================================================================
    // ACT IX (139.0 – 148.5s): Prismriver Band grooving + Close-up Violin & Trumpet!
    // =========================================================================
    if (t < 148.5) {
      const local = t - 139.0;
      this.setNotanStage(0, true);
      const bpm = 138 / 60;
      const beat = t * bpm * Math.PI * 2;
      const groove = Math.sin(beat * 0.5);
      if (local < 4.8) {
        const merlin = this.showFigure('merlin');
        merlin.root.position.set(-1.05, Math.abs(groove) * 0.04, 0.05);
        merlin.root.rotation.y = 0.55;
        merlin.rightArm.rotation.x = -0.95 + Math.sin(beat) * 0.14;
        merlin.leftArm.rotation.x = -0.95 - Math.sin(beat) * 0.14;
        this.bandProps.keyboard.visible = true;
        this.bandProps.keyboard.position.set(-1.0, 0, 0.08);
        this.bandProps.keyboard.scale.setScalar(0.85);

        const lyrica = this.showFigure('lyrica');
        lyrica.root.position.set(0.0 + groove * 0.09, Math.abs(groove) * 0.07, 0);
        lyrica.root.rotation.y = 0.15 + groove * 0.18;
        lyrica.rightArm.rotation.x = -1.28;
        this.bandProps.trumpet.visible = true;
        this.bandProps.trumpet.position.set(0.08 + groove * 0.06, 1.44 + Math.abs(groove) * 0.05, 0.2);

        const lunasa = this.showFigure('lunasa');
        lunasa.root.position.set(1.05 - groove * 0.08, Math.abs(groove) * 0.06, 0);
        lunasa.root.rotation.y = -0.45 - groove * 0.15;
        lunasa.rightArm.rotation.x = -1.15 + Math.sin(beat) * 0.28;
        this.bandProps.violin.visible = true;
        this.bandProps.violin.position.set(0.88, 1.38, 0.2);
        this.camera.position.set(Math.sin(local * 0.9) * 0.35, 1.4, lerp(4.55, 4.05, local / 4.8));
        this.camera.lookAt(0, 1.25, 0);
      } else if (local < 7.2) {
        // 02:24 EXACT: Close-up Violinist swinging bow!
        const lunasa = this.showFigure('lunasa');
        lunasa.root.position.set(-0.08, 0, 0);
        lunasa.root.rotation.y = 0.25 + groove * 0.22;
        lunasa.rightArm.rotation.x = -1.35 + Math.sin(beat) * 0.35;
        this.bandProps.violin.visible = true;
        this.bandProps.violin.position.set(-0.15, 1.56, 0.2);
        this.bandProps.bow.visible = true;
        this.bandProps.bow.position.set(0.05 + Math.sin(beat) * 0.22, 1.56, 0.26);
        this.bandProps.bow.rotation.z = 0.18;
        this.camera.position.set(0, 1.48, 2.25);
        this.camera.lookAt(0, 1.42, 0);
      } else {
        // 02:27 EXACT: Trumpet player presenting palm left!
        const merlin = this.showFigure('merlin');
        merlin.root.position.set(0.28, 0, 0);
        merlin.root.rotation.y = -0.45;
        merlin.rightArm.rotation.x = -1.25;
        this.camera.position.set(0, 1.46, 2.35);
        this.camera.lookAt(0, 1.4, 0);
      }
      return { actIndex: 9, actTitle: 'ATO IX · BANDA PRISMRIVER' };
    }

    // =========================================================================
    // ACT X (148.5 – 170.0s): Orb T-pose (02:33) -> Leap (02:36) -> Kick (02:39) -> Reisen (02:45) -> Maple (02:48)
    // =========================================================================
    if (t < 170.0) {
      if (t < 154.0) {
        const rp = (t - 148.5) / 5.5;
        this.setNotanStage(0, true);
        this.moonOrb.visible = true;
        this.moonOrb.position.set(0, 2.48, -2.5);
        this.moonOrb.scale.setScalar(0.24 + this.beatEnergy * 0.02);
        const reisen = this.showFigure('reisen');
        reisen.root.position.set(0, 0, 0);
        reisen.leftArm.rotation.z = -1.05 - Math.sin(rp * Math.PI) * 0.4;
        reisen.rightArm.rotation.z = 1.05 + Math.sin(rp * Math.PI) * 0.4;
        this.camera.position.set(0, 1.45, lerp(4.6, 3.9, rp));
        this.camera.lookAt(0, 1.42, 0);
      } else if (t < 158.0) {
        const rp = (t - 154.0) / 4.0;
        this.setNotanStage(0, true);
        const reisen = this.showFigure('reisen');
        reisen.root.position.set(lerp(-0.45, 0.25, easeOut(rp)), Math.sin(rp * Math.PI) * 0.35, 0);
        reisen.root.rotation.set(0, -Math.PI * 0.48, 0.32 - rp * 0.55);
        reisen.leftArm.rotation.x = -1.75;
        animateStride(reisen, 6.0, 0.45);
        this.camera.position.set(0, 1.38, 3.55);
        this.camera.lookAt(0, 1.3, 0);
      } else if (t < 161.2) {
        const rp = (t - 158.0) / 3.2;
        this.setNotanStage(0, true);
        const reisen = this.showFigure('reisen');
        reisen.root.position.set(lerp(-0.32, 0.42, rp), 0.12, 0);
        reisen.root.rotation.set(0, -Math.PI * 0.48, 0.42);
        animateStride(reisen, 7.5, 0.65);
        this.moonOrb.visible = true;
        this.moonOrb.position.set(lerp(-0.52, -1.6, rp), lerp(0.55, 1.45, rp), 0);
        this.moonOrb.scale.setScalar(0.14);
        this.camera.position.set(0, 1.36, 3.65);
        this.camera.lookAt(0, 1.3, 0);
      } else if (t < 164.0) {
        this.setNotanStage(0, true);
        this.moonOrb.visible = true;
        this.moonOrb.position.set(0, 1.45, -1.5);
        this.moonOrb.scale.setScalar(0.18 + this.beatEnergy * 0.03);
        const tiny = this.showFigure('reisen');
        tiny.root.position.set(0, 0, 0);
        tiny.root.scale.setScalar(0.52);
        this.camera.position.set(0, 1.35, 5.2);
        this.camera.lookAt(0, 1.32, 0);
      } else if (t < 166.8) {
        const rp = (t - 164.0) / 2.8;
        this.setNotanStage(0, false);
        const reisen = this.showFigure('reisen');
        reisen.root.position.set(lerp(0.28, -0.08, rp), 0, 0);
        reisen.root.rotation.y = -Math.PI * 0.48;
        animateBreath(reisen, 3.0, 0.045);
        this.camera.position.set(0, 1.62, 2.05);
        this.camera.lookAt(0, 1.56, 0);
      } else {
        const mp = (t - 166.8) / 3.2;
        this.setNotanStage(mp < 0.2 ? 4 : 0, true, lerp(0.08, 1.3, mp / 0.2), 0.5, 0.5);
        this.mapleGroup.visible = true;
        this.mapleGroup.rotation.z = t * 0.72;
        this.mapleGroup.scale.setScalar(lerp(1.05, 1.65, easeOut(mp)));
        this.camera.position.set(0, 0.2, 4.1);
        this.camera.lookAt(0, 0.2, 0);
      }
      return { actIndex: 10, actTitle: 'ATO X · REISEN & FOLHAS' };
    }

    // =========================================================================
    // ACT XI (170.0 – 181.5s): Sanae + gohei (02:51) -> Spin (02:54) -> Duo (03:00)!
    // =========================================================================
    if (t < 181.5) {
      this.setNotanStage(0, true);
      if (t < 173.5) {
        const sp = (t - 170.0) / 3.5;
        const sanae = this.showFigure('sanae');
        sanae.root.position.set(0.32, 0, 0);
        sanae.root.rotation.y = -Math.PI * 0.48;
        sanae.rightArm.rotation.x = -0.95 + Math.sin(sp * Math.PI) * 0.25;
        this.goheiProp.visible = true;
        this.snapPropToHand(sanae, this.goheiProp, 'right', 0.16, 0);
        this.camera.position.set(0, 1.4, lerp(3.15, 2.65, sp));
        this.camera.lookAt(0, 1.34, 0);
      } else if (t < 176.2) {
        const sp = (t - 173.5) / 2.7;
        const sanae = this.showFigure('sanae');
        sanae.root.position.set(0, 0, 0);
        sanae.root.rotation.y = sp * Math.PI * 1.4;
        sanae.rightArm.rotation.z = 0.85;
        sanae.leftArm.rotation.z = -0.85;
        this.camera.position.set(0, 1.4, 2.45);
        this.camera.lookAt(0, 1.34, 0);
      } else {
        const dp = (t - 176.2) / 5.3;
        const sanae = this.showFigure('sanae');
        sanae.root.position.set(lerp(-0.62, -0.35, dp), 0, 0);
        sanae.root.rotation.y = Math.PI * 0.35;
        animateBreath(sanae, 3.0, 0.045);
        const marisa = this.showFigure('marisa');
        marisa.root.position.set(lerp(0.72, 0.42, dp), 0, 0);
        marisa.root.rotation.y = -Math.PI * 0.28;
        marisa.rightArm.rotation.z = 1.95 + Math.sin(t * 5.0) * 0.22;
        marisa.leftArm.rotation.z = -1.95 - Math.sin(t * 5.0) * 0.22;
        this.camera.position.set(0, 1.4, 3.15);
        this.camera.lookAt(0, 1.34, 0);
      }
      return { actIndex: 11, actTitle: 'ATO XI · SANAE & DUPLA' };
    }

    // =========================================================================
    // ACT XII (181.5 – 195.5s): GIANT EYE (03:03!) -> Umbrella (03:06) -> Fan Slash (03:09) -> Yukari (03:12)!
    // =========================================================================
    if (t < 195.5) {
      if (t < 184.8) {
        // 03:03 EXACT: Iconic giant eye aperture snapping wide open!
        const open = snap(t, 181.5, 0.65);
        const blink = t > 184.2 ? 1 - (t - 184.2) / 0.6 : 1;
        this.setNotanStage(6, false, 0.42 * open * blink, 0.14 + open * 0.07);
        this.camera.position.set(0, 1.4, 3.0);
        this.camera.lookAt(0, 1.35, 0);
      } else if (t < 188.0) {
        const up = (t - 184.8) / 3.2;
        this.setNotanStage(0, false);
        const yukari = this.showFigure('yukari');
        yukari.root.position.set(0, 0, 0);
        animateBreath(yukari, 2.8, 0.04);
        this.umbrellaProp.visible = true;
        this.umbrellaProp.position.set(0, 1.32 + Math.sin(up * Math.PI) * 0.08, 0.08);
        this.umbrellaProp.rotation.set(0, t * 0.9, 0);
        this.beamLine.visible = true;
        this.beamLine.position.set(0, 2.45, -0.2);
        this.beamLine.rotation.set(0, 0, Math.PI * 0.5);
        this.beamLine.scale.set(0.45, 4.2, 1);
        this.camera.position.set(0, 1.4, lerp(3.9, 3.45, up));
        this.camera.lookAt(0, 1.35, 0);
      } else if (t < 190.5) {
        // 03:09 EXACT: Bright diagonal fan/beam slash!
        const sp = (t - 188.0) / 2.5;
        this.setNotanStage(3, false, lerp(-0.9, 0.9, easeInOut(sp)), 0.18);
        this.camera.position.set(0, 1.4, 3.2);
        this.camera.lookAt(0, 1.35, 0);
      } else {
        const yp = (t - 190.5) / 5.0;
        this.setNotanStage(0, false);
        const yukari = this.showFigure('yukari');
        yukari.root.position.set(lerp(0.25, -0.1, yp), 0, 0);
        yukari.root.rotation.y = lerp(Math.PI * 0.3, Math.PI * 0.55, yp);
        yukari.rightArm.rotation.x = lerp(-0.4, -1.55, easeInOut(yp));
        animateBreath(yukari, 2.8, 0.045);
        this.camera.position.set(0, 1.4, lerp(3.45, 2.85, yp));
        this.camera.lookAt(0, 1.35, 0);
      }
      return { actIndex: 12, actTitle: 'ATO XII · O OLHO & GUARDA-CHUVA' };
    }

    // =========================================================================
    // ACT XIII (195.5 – 224.0s): Aya (03:18) -> Quill (03:21) -> Suika (03:24–03:27) -> Orb (03:30) -> Alice (03:33–03:39) -> Split (03:42)
    // =========================================================================
    if (t < 224.0) {
      if (t < 200.0) {
        const ap = (t - 195.5) / 4.5;
        this.setNotanStage(0, true);
        const aya = this.showFigure('aya');
        aya.root.position.set(lerp(0.55, 0.25, ap), 0, 0);
        aya.root.rotation.y = -Math.PI * 0.42;
        aya.rightArm.rotation.x = -1.05 + Math.sin(t * 9.0) * 0.14;
        this.quillProp.visible = true;
        this.snapPropToHand(aya, this.quillProp, 'right', 0.08, 0.04);
        this.camera.position.set(0, 1.42, lerp(2.6, 2.25, ap));
        this.camera.lookAt(0.1, 1.36, 0);
      } else if (t < 203.0) {
        const qp = (t - 200.0) / 3.0;
        this.setNotanStage(0, true);
        this.quillProp.visible = true;
        this.quillProp.position.set(lerp(-1.45, 1.45, qp), lerp(1.08, 1.62, qp), 0);
        this.quillProp.rotation.set(0, 0, -1.25);
        this.quillProp.scale.setScalar(1.75);
        this.camera.position.set(0, 1.35, 3.05);
        this.camera.lookAt(0, 1.35, 0);
      } else if (t < 208.5) {
        const sp = (t - 203.0) / 5.5;
        this.setNotanStage(0, true);
        const suika = this.showFigure('suika');
        suika.root.position.set(0.12, Math.sin(sp * Math.PI) * 0.08, 0);
        suika.root.rotation.y = Math.PI * 0.45;
        suika.head.rotation.x = -0.35 - Math.sin(t * 3.0) * 0.12;
        suika.rightArm.rotation.x = -1.75 + Math.sin(t * 3.0) * 0.14;
        this.gourdProp.visible = true;
        this.gourdProp.position.set(0.12, 1.65 + Math.sin(t * 3.0) * 0.06, 0.05);
        this.gourdProp.rotation.z = 0.65 + Math.sin(t * 3.0) * 0.22;
        this.camera.position.set(0, 1.42, lerp(2.85, 2.45, sp));
        this.camera.lookAt(0, 1.36, 0);
      } else if (t < 211.5) {
        this.setNotanStage(0, true);
        this.moonOrb.visible = true;
        this.moonOrb.position.set(0, 1.35, -1.5);
        this.moonOrb.scale.setScalar(0.14 + this.beatEnergy * 0.04);
        this.camera.position.set(0, 1.35, 3.6);
        this.camera.lookAt(0, 1.35, 0);
      } else if (t < 215.5) {
        const ap = (t - 211.5) / 4.0;
        this.setNotanStage(0, true);
        const alice = this.showFigure('alice');
        alice.root.position.set(lerp(0.45, 0.22, ap), 0, 0);
        alice.root.rotation.y = -Math.PI * 0.5;
        alice.rightArm.rotation.x = -1.08 + Math.sin(t * 2.8) * 0.1;
        this.dollProp.visible = true;
        this.snapPropToHand(alice, this.dollProp, 'right', 0.06, 0.08);
        this.camera.position.set(0, 1.38, lerp(2.85, 2.55, ap));
        this.camera.lookAt(0, 1.32, 0);
      } else if (t < 219.5) {
        const fp = (t - 215.5) / 4.0;
        this.setNotanStage(0, true);
        const alice = this.showFigure('alice');
        alice.root.position.set(lerp(-0.45, 0.35, fp), lerp(1.55, 0.45, easeInOut(fp)), 0);
        alice.root.rotation.set(0, Math.PI * 0.5, lerp(Math.PI * 0.65, Math.PI * 1.45, fp));
        this.camera.position.set(0, 1.35, 3.75);
        this.camera.lookAt(0, 1.3, 0);
      } else {
        // 03:42 EXACT: Rising silhouette over dark horizon split!
        const hp = (t - 219.5) / 4.5;
        this.setNotanStage(2, false, lerp(0.15, 0.38, hp));
        const r = this.showFigure('alice');
        r.root.position.set(0, lerp(-0.65, 0.22, easeOut(hp)), 0);
        r.rightArm.rotation.x = -1.45;
        this.camera.position.set(0, 1.35, 3.35);
        this.camera.lookAt(0, 1.3, 0);
      }
      return { actIndex: 13, actTitle: 'ATO XIII · AYA, SUIKA & BONECA' };
    }

    // =========================================================================
    // ACT XIV (224.0 – 250.0s): Seated pair (03:45) -> Burst (03:48) -> Black Moon (03:54)
    //   -> White Close-up Surge (03:56!) -> Mirror Pair (04:02) -> Pillar Flash (04:08)!
    // =========================================================================
    if (t < 250.0) {
      if (t < 227.5) {
        this.setNotanStage(0, false);
        const left = this.showFigure('reisen');
        left.root.position.set(-0.32, -0.35, 0);
        left.root.rotation.y = Math.PI * 0.42;
        animateBreath(left, 2.5, 0.04);
        const right = this.showFigure('kaguya');
        right.root.position.set(0.32, -0.35, 0);
        right.root.rotation.y = -Math.PI * 0.42;
        animateBreath(right, 2.5, 0.04);
        this.camera.position.set(0, 1.25, 3.15);
        this.camera.lookAt(0, 1.15, 0);
      } else if (t < 230.5) {
        const bp = (t - 227.5) / 3.0;
        this.setNotanStage(bp < 0.35 ? 4 : 0, true, lerp(0.05, 1.4, bp / 0.35), 0.5, 0.5);
        this.updatePetals(t, 'burst', 1.1);
        this.camera.position.set(0, 1.4, 3.4);
        this.camera.lookAt(0, 1.35, 0);
      } else if (t < 235.0) {
        // 03:51–03:55: Small Reisen standing below black moon orb!
        const mp = (t - 230.5) / 4.5;
        this.setNotanStage(0, true);
        this.moonOrb.visible = true;
        this.moonOrb.position.set(0, 2.48, -2.5);
        this.moonOrb.scale.setScalar(lerp(0.14, 0.28, easeOut(mp)));
        const reisen = this.showFigure('reisen');
        reisen.root.position.set(0, 0, 0);
        animateBreath(reisen, 2.8, 0.04);
        this.camera.position.set(0, 1.42, lerp(6.2, 4.4, mp));
        this.camera.lookAt(0, 1.42, 0);
      } else if (t < 238.2) {
        // 03:56 EXACT (user's image_c13e8f98.png!): White glowing close-up surge filling screen!
        const wp = (t - 235.0) / 3.2;
        this.setNotanStage(wp < 0.25 ? 4 : 0, true, lerp(0.15, 1.5, wp / 0.25), 0.5, 0.5);
        const reisen = this.showFigure('reisen');
        reisen.root.position.set(0, lerp(-0.1, 0.08, wp), 0);
        reisen.root.rotation.y = lerp(-0.28, 0.28, wp);
        reisen.root.scale.setScalar(lerp(1.55, 2.1, easeOut(wp)));
        animateBreath(reisen, 3.4, 0.05);
        this.camera.position.set(0, 1.48, lerp(2.05, 1.45, wp));
        this.camera.lookAt(0, 1.42, 0);
      } else if (t < 241.0) {
        const sp = (t - 238.2) / 2.8;
        this.setNotanStage(0, false);
        const k = this.showFigure('kaguya');
        k.root.position.set(lerp(0.28, 0.0, sp), 0, 0);
        k.root.rotation.y = lerp(-0.5, 0.25, sp);
        animateStride(k, 4.2, 0.24);
        this.camera.position.set(0, 1.42, 3.05);
        this.camera.lookAt(0, 1.38, 0);
      } else if (t < 245.5) {
        // 04:02–04:04 EXACT: Mirror pair at edges under top-center white moon!
        const mp = (t - 241.0) / 4.5;
        this.setNotanStage(0, false);
        this.moonOrb.visible = true;
        this.moonOrb.position.set(0, 2.45, -2.5);
        this.moonOrb.scale.setScalar(0.32 + this.beatEnergy * 0.02);
        const left = this.showFigure('kaguya');
        left.root.position.set(lerp(-1.55, -1.25, mp), 0, 0);
        left.root.rotation.y = Math.PI * 0.5;
        animateBreath(left, 2.6, 0.04);
        const right = this.showFigure('reisen');
        right.root.position.set(lerp(1.55, 1.25, mp), 0, 0);
        right.root.rotation.y = -Math.PI * 0.5;
        animateBreath(right, 2.6, 0.04);
        this.camera.position.set(0, 1.38, 4.15);
        this.camera.lookAt(0, 1.35, 0);
      } else if (t < 247.5) {
        // 04:06 EXACT: Reisen white close-up!
        this.setNotanStage(0, false);
        const r = this.showFigure('reisen');
        r.root.position.set(0, -0.08, 0);
        r.root.rotation.y = Math.sin((t - 245.5) * 2.2) * 0.22;
        this.camera.position.set(0, 1.56, 2.05);
        this.camera.lookAt(0, 1.5, 0);
      } else {
        // 04:08–04:10 EXACT: Bright vertical arch pillar flash opening!
        const pp = (t - 247.5) / 2.5;
        this.setNotanStage(7, true, lerp(0.14, 0.52, easeInOut(pp)), 0.5, 0.5);
        this.camera.position.set(0, 1.4, 3.4);
        this.camera.lookAt(0, 1.35, 0);
      }
      return { actIndex: 14, actTitle: 'ATO XIV · LUA & ESPELHO' };
    }

    // =========================================================================
    // ACT XV (250.0 – 284.0s): HIGH-ENERGY CLIMAX MONTAGE (NO T-POSE SPINNING!!)
    //  250–254s (04:12): Fast swinging combat dash across white!
    //  254–257s (04:16): Rapid close-up lunge + diagonal slash flash!
    //  257–260s (04:18): Bright white flash wipe!
    //  260–265s (04:20–04:24): Rapid heroic rhythmic cuts (tilt, rush, turn)!
    //  265–273s (04:26–04:32): ICONIC winged angelic silhouette standing STRONG (wings flapping!)
    //  273–279s (04:34–04:38): Whipping scythe/ribbon sweeps left & right!
    //  279–281s (04:40): Crisp vertical split wipe sliding into black starry petals!
    //  281–284s (04:42): Yukari white silhouette holding parasol with falling petals!
    // =========================================================================
    if (t < 284.0) {
      if (t < 254.0) {
        const dp = (t - 250.0) / 4.0;
        this.setNotanStage(dp < 0.12 ? 1 : 0, true, lerp(0.15, 0.92, dp / 0.12));
        const fighter = this.showFigure('youmu');
        fighter.root.position.set(lerp(-0.95, 0.65, easeInOut(dp)), Math.sin(dp * Math.PI) * 0.18, 0);
        fighter.root.rotation.y = Math.PI * 0.42;
        fighter.torso.rotation.x = 0.32;
        animateStride(fighter, 9.5, 0.72);
        this.katanaProp.visible = true;
        this.snapPropToHand(fighter, this.katanaProp, 'right', 0.06, 0);
        this.katanaProp.rotation.set(0.1, 0, -0.65 + Math.sin(t * 7.5) * 0.45);
        this.camera.position.set(lerp(-0.2, 0.25, dp), 1.38, lerp(3.45, 2.75, dp));
        this.camera.lookAt(0, 1.3, 0);
      } else if (t < 257.2) {
        const lp = (t - 254.0) / 3.2;
        this.setNotanStage(lp < 0.18 ? 3 : 0, true, lerp(-0.9, 0.9, lp / 0.18), 0.32);
        const f = this.showFigure('sakuya');
        f.root.position.set(lerp(0.35, -0.25, lp), 0, 0);
        f.root.rotation.y = lerp(-Math.PI * 0.35, Math.PI * 0.18, easeOut(lp));
        f.rightArm.rotation.x = -1.45;
        f.leftArm.rotation.x = -0.65;
        animateBreath(f, 4.5, 0.05);
        this.camera.position.set(0, 1.48, lerp(2.5, 2.05, lp));
        this.camera.lookAt(0, 1.42, 0);
      } else if (t < 259.6) {
        // 04:18 EXACT: Crisp bright white flash cut!
        const fp = (t - 257.2) / 2.4;
        this.setNotanStage(4, true, lerp(0.05, 1.4, fp), 0.5, 0.5);
        this.camera.position.set(0, 1.4, 3.0);
        this.camera.lookAt(0, 1.35, 0);
      } else if (t < 265.0) {
        // 04:20–04:24: Fast 3-beat rhythmic close-up cuts!
        this.setNotanStage(0, true);
        const phase = Math.floor((t - 259.6) / 1.8);
        const sub = ((t - 259.6) % 1.8) / 1.8;
        if (phase === 0) {
          const r = this.showFigure('remilia');
          r.root.position.set(lerp(-0.55, -0.25, sub), 0, 0);
          r.root.rotation.set(0, Math.PI * 0.35, -0.14);
          this.camera.position.set(0, 1.56, 2.05);
        } else if (phase === 1) {
          const r = this.showFigure('flandre');
          r.root.position.set(lerp(0.15, -0.25, sub), 0.08, 0);
          r.root.rotation.set(0, -Math.PI * 0.42, 0.2);
          r.rightArm.rotation.x = -1.6;
          this.camera.position.set(0, 1.5, 2.25);
        } else {
          const r = this.showFigure('reimu');
          r.root.position.set(lerp(-0.35, 0.12, sub), 0, 0);
          r.root.rotation.y = lerp(0.5, -0.3, sub);
          r.rightArm.rotation.x = -1.2;
          this.camera.position.set(0, 1.46, 2.45);
        }
        this.camera.lookAt(0, 1.38, 0);
      } else if (t < 273.0) {
        // 04:26–04:32 EXACT: HEROIC WINGED SILHOUETTE standing strong (NO spinning!)
        const wp = (t - 265.0) / 8.0;
        this.setNotanStage(wp < 0.08 ? 4 : 0, true, lerp(0.05, 1.4, wp / 0.08), 0.5, 0.5);
        const angel = this.showFigure('flandre');
        angel.root.position.set(0, Math.sin(t * 2.4) * 0.05, 0);
        angel.root.rotation.y = Math.sin(wp * Math.PI) * 0.12;
        const spread = easeOut(Math.min(1, wp * 2.4));
        angel.leftArm.rotation.set(-0.2, 0, lerp(-0.35, -1.05, spread) - Math.sin(t * 3.8) * 0.08);
        angel.rightArm.rotation.set(-0.2, 0, lerp(0.35, 1.05, spread) + Math.sin(t * 3.8) * 0.08);
        if (angel.leftWing && angel.rightWing) {
          angel.leftWing.rotation.z = Math.sin(t * 3.6) * 0.15;
          angel.rightWing.rotation.z = -Math.sin(t * 3.6) * 0.15;
        }
        this.camera.position.set(0, 1.42, lerp(3.45, 2.75, wp));
        this.camera.lookAt(0, 1.36, 0);
      } else if (t < 279.2) {
        // 04:34–04:38 EXACT: Whipping scythe/chain sweeping action!
        const sp = (t - 273.0) / 6.2;
        this.setNotanStage(0, true);
        const komachi = this.showFigure('komachi');
        komachi.root.position.set(Math.sin(sp * Math.PI * 2) * 0.35, 0, 0);
        komachi.root.rotation.y = lerp(Math.PI * 0.48, -Math.PI * 0.42, easeInOut(sp));
        komachi.rightArm.rotation.x = -1.25 + Math.sin(t * 6.0) * 0.45;
        this.scytheProp.visible = true;
        this.scytheProp.position.set(komachi.root.position.x - 0.15, 1.42, 0.12);
        this.scytheProp.rotation.set(0, Math.sin(t * 4.5) * 0.5, Math.sin(t * 5.2) * 0.85);
        this.scytheProp.scale.setScalar(1.3);
        this.camera.position.set(0, 1.4, lerp(2.95, 2.45, Math.sin(sp * Math.PI)));
        this.camera.lookAt(0, 1.32, 0);
      } else if (t < 280.8) {
        // 04:40 EXACT: Vertical split wipe sliding left into black starry petals!
        const wp = (t - 279.2) / 1.6;
        this.setNotanStage(1, false, lerp(0.88, 0.04, easeInOut(wp)), 0);
        this.updatePetals(t, 'drift', 0.82);
        this.camera.position.set(0, 1.4, 3.2);
        this.camera.lookAt(0, 1.35, 0);
      } else {
        // 04:42 EXACT: Yukari white silhouette holding parasol with falling petals!
        const up = (t - 280.8) / 3.2;
        this.setNotanStage(0, false);
        this.updatePetals(t, 'drift', 0.85);
        const yukari = this.showFigure('yukari');
        yukari.root.position.set(lerp(-0.28, 0.22, up), 0, 0);
        yukari.root.rotation.y = Math.PI * 0.46;
        animateBreath(yukari, 2.8, 0.045);
        this.umbrellaProp.visible = true;
        this.umbrellaProp.position.set(yukari.root.position.x + 0.12, 1.25, 0.08);
        this.umbrellaProp.rotation.set(0.1, t * 0.9, -0.22);
        this.camera.position.set(0, 1.38, 3.25);
        this.camera.lookAt(0, 1.3, 0);
      }
      return { actIndex: 15, actTitle: 'ATO XV · CLÍMAX & PÉTALAS' };
    }

    // =========================================================================
    // ACT XVI (284.0 – 317.44s): Youmu blade -> Komachi scythe -> Dot -> 16-Orb Halo (04:56!)
    //   -> Rise -> Tumble -> 50/50 Split (05:06!) -> Yin-Yang (05:09!) -> Broom (05:12!) -> Apple (05:14!)
    // =========================================================================
    if (t < 287.8) {
      const bp = (t - 284.0) / 3.8;
      this.setNotanStage(0, false);
      this.katanaProp.visible = true;
      this.katanaProp.position.set(lerp(-1.25, -0.9, bp), 1.15, 0);
      this.katanaProp.rotation.set(0, 0, 0.04);
      this.reachingHandProp.visible = true;
      this.reachingHandProp.position.set(lerp(0.28, -0.15, bp), lerp(1.78, 1.54, bp), 0);
      this.reachingHandProp.rotation.set(0, 0, 0.42);
      this.camera.position.set(0, 1.4, 2.9);
      this.camera.lookAt(0, 1.32, 0);
      return { actIndex: 16, actTitle: 'ATO XVI · YIN-YANG FINAL' };
    }
    if (t < 292.0) {
      // 04:48–04:50 EXACT: Komachi holding giant curved scythe across shoulder!
      const kp = (t - 287.8) / 4.2;
      this.setNotanStage(0, false);
      const komachi = this.showFigure('komachi');
      komachi.root.position.set(lerp(-0.18, 0.22, kp), 0, 0);
      komachi.root.rotation.y = Math.PI * 0.46;
      komachi.rightArm.rotation.x = -1.25 + Math.sin(t * 3.0) * 0.12;
      this.scytheProp.visible = true;
      this.scytheProp.position.set(komachi.root.position.x - 0.12, 1.52, -0.05);
      this.scytheProp.rotation.set(0, 0, lerp(0.95, 1.45, kp));
      this.scytheProp.scale.setScalar(1.25);
      this.camera.position.set(0, 1.42, lerp(3.05, 2.55, kp));
      this.camera.lookAt(0, 1.34, 0);
      return { actIndex: 16, actTitle: 'ATO XVI · YIN-YANG FINAL' };
    }
    if (t < 295.0) {
      this.setNotanStage(0, false);
      this.moonOrb.visible = true;
      this.moonOrb.position.set(0, 1.35, -1.0);
      this.moonOrb.scale.setScalar(0.035 + this.beatEnergy * 0.025);
      this.camera.position.set(0, 1.35, 3.8);
      this.camera.lookAt(0, 1.35, 0);
      return { actIndex: 16, actTitle: 'ATO XVI · YIN-YANG FINAL' };
    }
    if (t < 297.8) {
      // 04:56 EXACT: Iconic 16-orb spinning perspective halo ring!
      const hp = (t - 295.0) / 2.8;
      this.setNotanStage(0, false);
      this.moonOrb.visible = true;
      this.moonOrb.position.set(0, 0.72, 0);
      this.moonOrb.scale.set(0.18 + hp * 0.08, 0.06, 0.18 + hp * 0.08);
      updateHaloOrbsRing(0.88, lerp(0.8, 1.65, easeOut(hp)), 0.42, 2.2, 0.55);
      this.camera.position.set(0, 1.45, 3.85);
      this.camera.lookAt(0, 1.12, 0);
      return { actIndex: 16, actTitle: 'ATO XVI · YIN-YANG FINAL' };
    }
    if (t < 301.2) {
      const rp = (t - 297.8) / 3.4;
      this.setNotanStage(0, false);
      const reimu = this.showFigure('reimu');
      reimu.root.position.set(0, lerp(-0.85, 0, easeOut(rp)), 0);
      reimu.root.rotation.y = lerp(0.3, -Math.PI * 0.45, easeInOut(rp));
      animateBreath(reimu, 3.0, 0.045);
      this.camera.position.set(0, 1.38, lerp(3.35, 2.85, rp));
      this.camera.lookAt(0, 1.3, 0);
      return { actIndex: 16, actTitle: 'ATO XVI · YIN-YANG FINAL' };
    }
    if (t < 304.8) {
      const tp = (t - 301.2) / 3.6;
      this.setNotanStage(0, true);
      const a = this.showFigure('reimu');
      a.root.position.set(lerp(-0.92, -0.58, tp), lerp(2.15, 1.32, tp), 0);
      a.root.rotation.set(0, Math.PI * 0.5, Math.PI + tp * 0.55);
      this.camera.position.set(0, 1.35, 3.9);
      this.camera.lookAt(0, 1.25, 0);
      return { actIndex: 16, actTitle: 'ATO XVI · YIN-YANG FINAL' };
    }
    if (t < 307.2) {
      // 05:06 EXACT: Crisp 50/50 vertical split line!
      const sp = (t - 304.8) / 2.4;
      this.setNotanStage(1, false, 0.5, 0);
      const a = this.showFigure('reimu');
      a.root.position.set(-0.62, lerp(1.9, 1.25, sp), 0);
      a.root.rotation.set(0, Math.PI * 0.5, Math.PI);
      const b = this.showFigure('marisa');
      b.root.position.set(0.65, 0, 0);
      b.root.rotation.y = -Math.PI * 0.5;
      animateBreath(b, 3.2, 0.045);
      this.camera.position.set(0, 1.35, 3.75);
      this.camera.lookAt(0, 1.25, 0);
      return { actIndex: 16, actTitle: 'ATO XVI · YIN-YANG FINAL' };
    }
    if (t < 311.2) {
      // 05:08–05:11 EXACT: Giant spinning Yin-Yang vortex!
      const yp = (t - 307.2) / 4.0;
      this.setNotanStage(0, true);
      this.yinYangGroup.visible = true;
      this.yinYangGroup.position.set(0, 1.35, 0);
      this.yinYangGroup.rotation.z = yp * Math.PI * 3.5;
      this.yinYangGroup.scale.setScalar(lerp(0.9, 1.48, easeOut(yp)));
      this.camera.position.set(0, 1.35, lerp(4.35, 3.85, yp));
      this.camera.lookAt(0, 1.35, 0);
      return { actIndex: 16, actTitle: 'ATO XVI · YIN-YANG FINAL' };
    }
    if (t < 313.2) {
      // 05:12 EXACT: Final broom rider silhouette streaking across black starry sky!
      const bp = (t - 311.2) / 2.0;
      this.setNotanStage(0, false);
      poseBroomRider(lerp(1.2, -1.2, bp), 1.58, 0.35);
      this.camera.position.set(0, 1.42, 6.8);
      this.camera.lookAt(0, 1.38, 0);
      return { actIndex: 16, actTitle: 'ATO XVI · YIN-YANG FINAL' };
    }
    // 313.2 – 317.44s (05:14 EXACT): Reimu/Kael profile LEFT facing RIGHT holding Apple -> blackout!
    const fp = (t - 313.2) / 4.24;
    this.setNotanStage(0, fp < 0.68);
    if (fp < 0.72) {
      const reimu = this.showFigure('reimu');
      reimu.root.position.set(-0.48, 0, 0);
      reimu.root.rotation.y = Math.PI * 0.5;
      reimu.rightArm.rotation.x = -1.25;
      reimu.rightElbow.rotation.x = -0.82;
      animateBreath(reimu, 2.2, 0.04);
      this.appleProp.visible = true;
      this.snapPropToHand(reimu, this.appleProp, 'right', 0.08, 0.02);
      this.appleProp.scale.setScalar(0.32);
    }
    this.camera.position.set(0, 1.38, 2.35);
    this.camera.lookAt(0, 1.34, 0);
    return { actIndex: 16, actTitle: 'ATO XVI · YIN-YANG FINAL' };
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
      compareMode: this.compareMode,
      compareOpacity: this.compareOpacity,
    });
  }

  private startLoop() {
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

      if (this.onFrameSync) {
        this.onFrameSync(t, this.wantPlaying && !this.audio.paused);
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
      if (!this.compareMode) {
        this.renderer.render(this.bgQuadScene, this.bgQuadCamera);
        this.renderer.clearDepth();
      }
      this.renderer.render(this.scene, this.camera);

      if (now - this.lastTelemetryAt > 90) {
        this.lastTelemetryAt = now;
        this.emitTelemetryNow();
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  public dispose() {
    this.isDisposed = true;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.timeoutId);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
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
    this.compareMat.dispose();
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
