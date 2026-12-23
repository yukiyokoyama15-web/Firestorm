import badAppleAudioUrl from '../../Bad Apple__ - 4K _ 60fps _ Lyrics [0n3jW9vlH70].mp3';
import lobbyGuitarUrl from '../../02 - Free Fire Lobby_ Electronic Guitar.mp3';
import booyahAudioUrl from '../../08 - Free Fire_ Booyah.mp3';
import battleBusUrl from '../../2-02 - Battle Bus.mp3';
import squadStandbyUrl from '../../Squad_Standby.mp3';
import { CharacterId, ElGatoOutfitId, EmoteId } from './types';

export type AnimStageTheme =
  | 'bad_apple'
  | 'neon_stage'
  | 'neon_city'
  | 'praia_sunset'
  | 'arena_gold'
  | 'estudio_branco'
  | 'chroma_green';

export type AnimCameraMode = 'locked' | 'free' | 'active_cam' | 'orbit360' | 'front' | 'closeup' | 'beat_dynamic';

export type AnimEntryStyle = 'pop' | 'slide_up' | 'spin_in' | 'fade';

export type AnimEasing = 'ease' | 'linear' | 'ease_in' | 'ease_out' | 'bounce' | 'step';

export type AnimGizmoMode = 'select' | 'translate' | 'rotate' | 'scale';

export type AnimSelectionKind = 'actor' | 'camera' | 'prop';

export interface AnimSelection {
  kind: AnimSelectionKind;
  id: string;
}

export type AnimPropType = 'cube' | 'sphere' | 'pillar' | 'ring' | 'spotlight';

export type AnimActionId =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'surf'
  | EmoteId
  | 'ult_goku'
  | 'ult_naruto'
  | 'ult_sasuke'
  | 'ult_kakashi'
  | 'ult_elgato';

export interface AnimMusicTrack {
  id: string;
  label: string;
  subtitle: string;
  url: string;
  badge: string;
  defaultDuration: number;
  bpm: number;
  accentHex: string;
}

export interface AnimActionSpec {
  id: AnimActionId;
  label: string;
  icon: string;
  category: 'movimento' | 'danca' | 'especial';
  emoteId?: EmoteId;
  cutsceneSkillId?: CharacterId;
  moveSpeed?: number;
  inAir?: boolean;
  surfing?: boolean;
}

export interface TransformKeyframe {
  id: string;
  time: number;
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scale: number;
  easing: AnimEasing;
  actionId?: AnimActionId;
}

export interface CameraKeyframe {
  id: string;
  time: number;
  posX: number;
  posY: number;
  posZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  fov: number;
  easing: AnimEasing;
}

export interface AnimCameraObject {
  id: string;
  name: string;
  color: string;
  keyframes: CameraKeyframe[];
}

export interface AnimPropObject {
  id: string;
  name: string;
  type: AnimPropType;
  color: string;
  emissive: number;
  intensity: number;
  visible: boolean;
  keyframes: TransformKeyframe[];
}

export interface AnimActorTrack {
  id: string;
  characterId: CharacterId;
  label: string;
  elGatoOutfit?: ElGatoOutfitId;
  actionId: AnimActionId;
  appearAt: number;
  disappearAt: number;
  entryStyle: AnimEntryStyle;
  x: number;
  y: number;
  z: number;
  rotationDeg: number;
  scale: number;
  color: string;
  spinSlowly?: boolean;
  visible?: boolean;
  keyframes: TransformKeyframe[];
}

export interface AnimCaptionTrack {
  id: string;
  text: string;
  startAt: number;
  endAt: number;
  color: string;
  position: 'top' | 'center' | 'bottom';
  size: 'sm' | 'md' | 'lg';
}

export interface AnimProject {
  id: string;
  name: string;
  duration: number;
  musicId: string;
  customMusicName?: string;
  theme: AnimStageTheme;
  cameraMode: AnimCameraMode;
  activeCameraId: string;
  lockedCamera?: {
    posX: number;
    posY: number;
    posZ: number;
    targetX: number;
    targetY: number;
    targetZ: number;
    fov: number;
  };
  autoBeatPulse: boolean;
  silhouetteBadApple: boolean;
  showMotionPaths: boolean;
  actors: AnimActorTrack[];
  cameras: AnimCameraObject[];
  props: AnimPropObject[];
  captions: AnimCaptionTrack[];
}

export const ANIM_EASING_OPTIONS: Array<{ id: AnimEasing; label: string }> = [
  { id: 'ease', label: 'Suave' },
  { id: 'linear', label: 'Linear' },
  { id: 'ease_in', label: 'Acelerar' },
  { id: 'ease_out', label: 'Frear' },
  { id: 'bounce', label: 'Quicar' },
  { id: 'step', label: 'Corte' },
];

export const ANIM_PROP_CATALOG: Array<{
  type: AnimPropType;
  label: string;
  color: string;
  emissive: number;
}> = [
  { type: 'spotlight', label: 'Holofote', color: '#fef08a', emissive: 0.9 },
  { type: 'ring', label: 'Portal / Anel', color: '#38bdf8', emissive: 0.8 },
  { type: 'pillar', label: 'Pilar Palco', color: '#a855f7', emissive: 0.35 },
  { type: 'cube', label: 'Bloco Neon', color: '#f43f5e', emissive: 0.45 },
  { type: 'sphere', label: 'Orbe Luz', color: '#22c55e', emissive: 0.7 },
];

export function applyEasing(t: number, easing: AnimEasing): number {
  const u = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'step':
      return u < 1 ? 0 : 1;
    case 'linear':
      return u;
    case 'ease_in':
      return u * u * u;
    case 'ease_out':
      return 1 - Math.pow(1 - u, 3);
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (u < 1 / d1) return n1 * u * u;
      if (u < 2 / d1) {
        const k = u - 1.5 / d1;
        return n1 * k * k + 0.75;
      }
      if (u < 2.5 / d1) {
        const k = u - 2.25 / d1;
        return n1 * k * k + 0.9375;
      }
      const k = u - 2.625 / d1;
      return n1 * k * k + 0.984375;
    }
    case 'ease':
    default:
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  }
}

export function lerpAngleDeg(a: number, b: number, t: number): number {
  let diff = ((b - a + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return a + diff * t;
}

export interface EvaluatedTransform {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scale: number;
  actionId?: AnimActionId;
  activeKeyframeId?: string;
}

export function evaluateTransformKeyframes(
  keyframes: TransformKeyframe[],
  time: number,
  fallback: {
    x: number;
    y: number;
    z: number;
    rotX?: number;
    rotY: number;
    rotZ?: number;
    scale: number;
    actionId?: AnimActionId;
  }
): EvaluatedTransform {
  if (!keyframes || keyframes.length === 0) {
    return {
      x: fallback.x,
      y: fallback.y,
      z: fallback.z,
      rotX: fallback.rotX ?? 0,
      rotY: fallback.rotY,
      rotZ: fallback.rotZ ?? 0,
      scale: fallback.scale,
      actionId: fallback.actionId,
    };
  }
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  if (time <= sorted[0].time) {
    const k = sorted[0];
    return {
      x: k.x,
      y: k.y,
      z: k.z,
      rotX: k.rotX,
      rotY: k.rotY,
      rotZ: k.rotZ,
      scale: k.scale,
      actionId: k.actionId ?? fallback.actionId,
      activeKeyframeId: Math.abs(time - k.time) < 0.08 ? k.id : undefined,
    };
  }
  const last = sorted[sorted.length - 1];
  if (time >= last.time) {
    return {
      x: last.x,
      y: last.y,
      z: last.z,
      rotX: last.rotX,
      rotY: last.rotY,
      rotZ: last.rotZ,
      scale: last.scale,
      actionId: last.actionId ?? fallback.actionId,
      activeKeyframeId: Math.abs(time - last.time) < 0.08 ? last.id : undefined,
    };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (time >= a.time && time <= b.time) {
      const span = Math.max(0.0001, b.time - a.time);
      const u = applyEasing((time - a.time) / span, a.easing);
      const nearId = Math.abs(time - a.time) < 0.08 ? a.id : Math.abs(time - b.time) < 0.08 ? b.id : undefined;
      return {
        x: a.x + (b.x - a.x) * u,
        y: a.y + (b.y - a.y) * u,
        z: a.z + (b.z - a.z) * u,
        rotX: lerpAngleDeg(a.rotX, b.rotX, u),
        rotY: lerpAngleDeg(a.rotY, b.rotY, u),
        rotZ: lerpAngleDeg(a.rotZ, b.rotZ, u),
        scale: a.scale + (b.scale - a.scale) * u,
        actionId: a.actionId ?? fallback.actionId,
        activeKeyframeId: nearId,
      };
    }
  }

  return {
    x: last.x,
    y: last.y,
    z: last.z,
    rotX: last.rotX,
    rotY: last.rotY,
    rotZ: last.rotZ,
    scale: last.scale,
    actionId: last.actionId ?? fallback.actionId,
  };
}

export interface EvaluatedCamera {
  posX: number;
  posY: number;
  posZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  fov: number;
  activeKeyframeId?: string;
}

export function evaluateCameraKeyframes(keyframes: CameraKeyframe[], time: number): EvaluatedCamera {
  if (!keyframes || keyframes.length === 0) {
    return { posX: 0, posY: 2.2, posZ: 6.2, targetX: 0, targetY: 1.1, targetZ: 0, fov: 46 };
  }
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  if (time <= sorted[0].time) {
    const k = sorted[0];
    return {
      posX: k.posX,
      posY: k.posY,
      posZ: k.posZ,
      targetX: k.targetX,
      targetY: k.targetY,
      targetZ: k.targetZ,
      fov: k.fov,
      activeKeyframeId: Math.abs(time - k.time) < 0.08 ? k.id : undefined,
    };
  }
  const last = sorted[sorted.length - 1];
  if (time >= last.time) {
    return {
      posX: last.posX,
      posY: last.posY,
      posZ: last.posZ,
      targetX: last.targetX,
      targetY: last.targetY,
      targetZ: last.targetZ,
      fov: last.fov,
      activeKeyframeId: Math.abs(time - last.time) < 0.08 ? last.id : undefined,
    };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (time >= a.time && time <= b.time) {
      const span = Math.max(0.0001, b.time - a.time);
      const u = applyEasing((time - a.time) / span, a.easing);
      const nearId = Math.abs(time - a.time) < 0.08 ? a.id : Math.abs(time - b.time) < 0.08 ? b.id : undefined;
      return {
        posX: a.posX + (b.posX - a.posX) * u,
        posY: a.posY + (b.posY - a.posY) * u,
        posZ: a.posZ + (b.posZ - a.posZ) * u,
        targetX: a.targetX + (b.targetX - a.targetX) * u,
        targetY: a.targetY + (b.targetY - a.targetY) * u,
        targetZ: a.targetZ + (b.targetZ - a.targetZ) * u,
        fov: a.fov + (b.fov - a.fov) * u,
        activeKeyframeId: nearId,
      };
    }
  }
  return {
    posX: last.posX,
    posY: last.posY,
    posZ: last.posZ,
    targetX: last.targetX,
    targetY: last.targetY,
    targetZ: last.targetZ,
    fov: last.fov,
  };
}

export function upsertTransformKeyframe(
  keyframes: TransformKeyframe[],
  kf: Omit<TransformKeyframe, 'id'> & { id?: string }
): { keyframes: TransformKeyframe[]; keyframeId: string } {
  const existingIdx = keyframes.findIndex((k) => Math.abs(k.time - kf.time) < 0.06);
  if (existingIdx >= 0) {
    const existing = keyframes[existingIdx];
    const updated: TransformKeyframe = { ...kf, id: existing.id, time: existing.time };
    const next = [...keyframes];
    next[existingIdx] = updated;
    return { keyframes: next.sort((a, b) => a.time - b.time), keyframeId: updated.id };
  }
  const id = kf.id || `kf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const next = [...keyframes, { ...kf, id, time: Number(kf.time.toFixed(2)) }].sort((a, b) => a.time - b.time);
  return { keyframes: next, keyframeId: id };
}

export function upsertCameraKeyframe(
  keyframes: CameraKeyframe[],
  kf: Omit<CameraKeyframe, 'id'> & { id?: string }
): { keyframes: CameraKeyframe[]; keyframeId: string } {
  const existingIdx = keyframes.findIndex((k) => Math.abs(k.time - kf.time) < 0.06);
  if (existingIdx >= 0) {
    const existing = keyframes[existingIdx];
    const updated: CameraKeyframe = { ...kf, id: existing.id, time: existing.time };
    const next = [...keyframes];
    next[existingIdx] = updated;
    return { keyframes: next.sort((a, b) => a.time - b.time), keyframeId: updated.id };
  }
  const id = kf.id || `ckf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const next = [...keyframes, { ...kf, id, time: Number(kf.time.toFixed(2)) }].sort((a, b) => a.time - b.time);
  return { keyframes: next, keyframeId: id };
}

export const ANIM_MUSIC_TRACKS: AnimMusicTrack[] = [
  {
    id: 'bad_apple',
    label: 'Bad Apple!!',
    subtitle: 'Clássico P&B · 138 BPM',
    url: badAppleAudioUrl,
    badge: 'HIT',
    defaultDuration: 28,
    bpm: 138,
    accentHex: '#f8fafc',
  },
  {
    id: 'lobby_guitar',
    label: 'Lobby Guitar',
    subtitle: 'Guitarra Eletrônica',
    url: lobbyGuitarUrl,
    badge: 'FF',
    defaultDuration: 24,
    bpm: 118,
    accentHex: '#f59e0b',
  },
  {
    id: 'booyah',
    label: 'Booyah!',
    subtitle: 'Vitória Épica',
    url: booyahAudioUrl,
    badge: 'WIN',
    defaultDuration: 18,
    bpm: 128,
    accentHex: '#22c55e',
  },
  {
    id: 'battle_bus',
    label: 'Battle Bus',
    subtitle: 'Entrada Animada',
    url: battleBusUrl,
    badge: 'DROP',
    defaultDuration: 22,
    bpm: 124,
    accentHex: '#38bdf8',
  },
  {
    id: 'squad_standby',
    label: 'Squad Standby',
    subtitle: 'Tema de Squad',
    url: squadStandbyUrl,
    badge: 'SQUAD',
    defaultDuration: 20,
    bpm: 110,
    accentHex: '#a855f7',
  },
  {
    id: 'elgato_claude',
    label: 'El Gato: CLAUDEEE!!',
    subtitle: 'Áudio Meme da ULT',
    url: '/assets/audio/elgato_claude_ult.mp3',
    badge: 'MEME',
    defaultDuration: 8,
    bpm: 140,
    accentHex: '#f97316',
  },
  {
    id: 'none',
    label: 'Sem Música',
    subtitle: 'Modo Silencioso',
    url: '',
    badge: 'OFF',
    defaultDuration: 16,
    bpm: 120,
    accentHex: '#71717a',
  },
];

export const ANIM_ACTIONS: AnimActionSpec[] = [
  { id: 'booyah_dance', label: 'Dança Booyah', icon: '💃', category: 'danca', emoteId: 'booyah_dance' },
  { id: 'breakdance', label: 'Breakdance', icon: '🌀', category: 'danca', emoteId: 'breakdance' },
  { id: 'chicken_dance', label: 'Dança Galinha', icon: '🐔', category: 'danca', emoteId: 'chicken_dance' },
  { id: 'moonwalk', label: 'Moonwalk', icon: '🌙', category: 'danca', emoteId: 'moonwalk' },
  { id: 'wave', label: 'Acenar', icon: '👋', category: 'danca', emoteId: 'wave' },
  { id: 'applause', label: 'Aplaudir', icon: '👏', category: 'danca', emoteId: 'applause' },
  { id: 'flex', label: 'Flexionar', icon: '💪', category: 'danca', emoteId: 'flex' },
  { id: 'laugh', label: 'Rir', icon: '😂', category: 'danca', emoteId: 'laugh' },
  { id: 'salute', label: 'Continência', icon: '🫡', category: 'danca', emoteId: 'salute' },
  { id: 'spin_jump', label: 'Giro no Ar', icon: '🔄', category: 'danca', emoteId: 'spin_jump' },
  { id: 'kungfu', label: 'Kung Fu', icon: '🥋', category: 'danca', emoteId: 'kungfu' },
  { id: 'ninja_pose', label: 'Pose Ninja', icon: '🥷', category: 'danca', emoteId: 'ninja_pose' },
  { id: 'super_saiyan', label: 'Super Saiyajin', icon: '⚡', category: 'especial', emoteId: 'super_saiyan' },
  { id: 'ult_elgato', label: 'ULT El Gato', icon: '🔥', category: 'especial', cutsceneSkillId: 'elgato' },
  { id: 'ult_goku', label: 'Kamehameha', icon: '🔵', category: 'especial', cutsceneSkillId: 'goku' },
  { id: 'ult_naruto', label: 'Rasengan', icon: '🍥', category: 'especial', cutsceneSkillId: 'naruto' },
  { id: 'ult_sasuke', label: 'Chidori', icon: '🌩️', category: 'especial', cutsceneSkillId: 'sasuke' },
  { id: 'ult_kakashi', label: 'Raikiri', icon: '⚔️', category: 'especial', cutsceneSkillId: 'kakashi' },
  { id: 'idle', label: 'Parado', icon: '🧍', category: 'movimento', moveSpeed: 0 },
  { id: 'walk', label: 'Andar', icon: '🚶', category: 'movimento', moveSpeed: 3.4 },
  { id: 'run', label: 'Correr', icon: '🏃', category: 'movimento', moveSpeed: 7.5 },
  { id: 'jump', label: 'Pular', icon: '🦘', category: 'movimento', inAir: true, moveSpeed: 0.4 },
  { id: 'surf', label: 'Surfar', icon: '🏄', category: 'movimento', surfing: true, moveSpeed: 2.5 },
];

export const ANIM_STAGE_THEMES: Array<{
  id: AnimStageTheme;
  label: string;
  shortLabel: string;
  desc: string;
  bgHex: string;
  accentHex: string;
}> = [
  { id: 'bad_apple', label: 'Bad Apple P&B', shortLabel: 'Bad Apple', desc: 'Contraste preto e branco', bgHex: '#050505', accentHex: '#f8fafc' },
  { id: 'neon_stage', label: 'Palco Neon', shortLabel: 'Palco Neon', desc: 'Show gamer ciano e roxo', bgHex: '#09071a', accentHex: '#22d3ee' },
  { id: 'neon_city', label: 'Rua Neon', shortLabel: 'Rua Neon', desc: 'Cidade cyberpunk à noite', bgHex: '#070918', accentHex: '#f43f5e' },
  { id: 'praia_sunset', label: 'Praia Pôr do Sol', shortLabel: 'Praia', desc: 'Areia, mar e palmeiras', bgHex: '#431a2e', accentHex: '#fb923c' },
  { id: 'arena_gold', label: 'Arena Dourada', shortLabel: 'Arena Ouro', desc: 'Holofote de campeonato', bgHex: '#181108', accentHex: '#f59e0b' },
  { id: 'estudio_branco', label: 'Estúdio Branco', shortLabel: 'Estúdio', desc: 'Fundo branco limpo (TikTok)', bgHex: '#e5e7eb', accentHex: '#18181b' },
  { id: 'chroma_green', label: 'Fundo Verde', shortLabel: 'Chroma', desc: 'Chroma key pra editar fora', bgHex: '#00b140', accentHex: '#00d94f' },
];

export const ANIM_CAMERA_MODES: Array<{
  id: AnimCameraMode;
  label: string;
}> = [
  { id: 'locked', label: 'Travada (Parada)' },
  { id: 'free', label: 'Livre (Editor)' },
  { id: 'active_cam', label: 'Câmera Animada' },
  { id: 'orbit360', label: 'Girar 360°' },
  { id: 'beat_dynamic', label: 'Batida' },
  { id: 'front', label: 'Frente' },
  { id: 'closeup', label: 'Close' },
];

export const ANIM_ENTRY_STYLES: Array<{
  id: AnimEntryStyle;
  label: string;
}> = [
  { id: 'pop', label: 'Pop' },
  { id: 'slide_up', label: 'Subir' },
  { id: 'spin_in', label: 'Girar' },
  { id: 'fade', label: 'Fade' },
];

export const ACTOR_COLORS = [
  '#f59e0b',
  '#38bdf8',
  '#f43f5e',
  '#22c55e',
  '#a855f7',
  '#f97316',
  '#eab308',
  '#e2e8f0',
];

function mkKf(
  id: string,
  time: number,
  x: number,
  y: number,
  z: number,
  rotY: number,
  scale = 1,
  easing: AnimEasing = 'ease',
  actionId?: AnimActionId
): TransformKeyframe {
  return { id, time, x, y, z, rotX: 0, rotY, rotZ: 0, scale, easing, actionId };
}

function makeDefaultCamera(duration = 24): AnimCameraObject {
  return {
    id: 'cam_main',
    name: 'Câmera Principal',
    color: '#38bdf8',
    keyframes: [
      { id: 'ck1', time: 0, posX: 0, posY: 2.3, posZ: 6.4, targetX: 0, targetY: 1.15, targetZ: 0, fov: 46, easing: 'ease' },
      { id: 'ck2', time: Math.min(duration, 6), posX: -3.4, posY: 1.85, posZ: 4.5, targetX: 0, targetY: 1.25, targetZ: 0, fov: 40, easing: 'ease' },
      { id: 'ck3', time: Math.min(duration, 12), posX: 3.1, posY: 2.55, posZ: 4.2, targetX: 0.2, targetY: 1.15, targetZ: 0, fov: 42, easing: 'ease' },
      { id: 'ck4', time: duration, posX: 0, posY: 2.2, posZ: 6.2, targetX: 0, targetY: 1.15, targetZ: 0, fov: 46, easing: 'ease' },
    ],
  };
}

export const ANIM_PRESETS: AnimProject[] = [
  {
    id: 'preset_bad_apple_trio',
    name: 'Bad Apple Trio',
    duration: 24,
    musicId: 'bad_apple',
    theme: 'bad_apple',
    cameraMode: 'active_cam',
    activeCameraId: 'cam_main',
    autoBeatPulse: true,
    silhouetteBadApple: true,
    showMotionPaths: true,
    actors: [
      {
        id: 'ba_elgato',
        characterId: 'elgato',
        label: 'El Gato',
        elGatoOutfit: 'classic',
        actionId: 'booyah_dance',
        appearAt: 0,
        disappearAt: 24,
        entryStyle: 'pop',
        x: 0,
        y: 0,
        z: 0,
        rotationDeg: 0,
        scale: 1.05,
        color: '#38bdf8',
        visible: true,
        keyframes: [
          mkKf('k_eg_1', 0, 0, 0, 0, 0, 1.05, 'ease', 'booyah_dance'),
          mkKf('k_eg_2', 6, 0, 0, 0.85, 18, 1.12, 'bounce', 'moonwalk'),
          mkKf('k_eg_3', 11, -0.4, 0, 0.2, -12, 1.08, 'ease', 'ult_elgato'),
          mkKf('k_eg_4', 18, 0, 0, 0, 360, 1.05, 'ease', 'breakdance'),
        ],
      },
      {
        id: 'ba_kael',
        characterId: 'kael',
        label: 'Kael',
        actionId: 'breakdance',
        appearAt: 2.5,
        disappearAt: 24,
        entryStyle: 'spin_in',
        x: -2.1,
        y: 0,
        z: 0.4,
        rotationDeg: 18,
        scale: 1,
        color: '#f43f5e',
        visible: true,
        keyframes: [
          mkKf('k_kl_1', 2.5, -3.2, 0, -0.8, 40, 0.95, 'ease_out', 'run'),
          mkKf('k_kl_2', 5.5, -2.0, 0, 0.45, 22, 1.02, 'ease', 'breakdance'),
          mkKf('k_kl_3', 13, -1.65, 0.35, 0.65, 12, 1.05, 'bounce', 'spin_jump'),
          mkKf('k_kl_4', 19, -2.1, 0, 0.4, 18, 1, 'ease', 'booyah_dance'),
        ],
      },
      {
        id: 'ba_goku',
        characterId: 'goku',
        label: 'Goku',
        actionId: 'super_saiyan',
        appearAt: 5,
        disappearAt: 24,
        entryStyle: 'slide_up',
        x: 2.1,
        y: 0,
        z: 0.4,
        rotationDeg: -18,
        scale: 1,
        color: '#f59e0b',
        visible: true,
        keyframes: [
          mkKf('k_gk_1', 5, 2.3, 0, 0.4, -22, 1, 'ease', 'super_saiyan'),
          mkKf('k_gk_2', 11, 2.1, 0.45, 0.55, -28, 1.08, 'ease', 'ult_goku'),
          mkKf('k_gk_3', 18, 2.0, 0, 0.2, -16, 1, 'ease', 'kungfu'),
        ],
      },
      {
        id: 'ba_naruto',
        characterId: 'naruto',
        label: 'Naruto',
        actionId: 'moonwalk',
        appearAt: 9,
        disappearAt: 19,
        entryStyle: 'pop',
        x: -1.1,
        y: 0,
        z: -1.4,
        rotationDeg: 8,
        scale: 0.96,
        color: '#eab308',
        visible: true,
        keyframes: [
          mkKf('k_nr_1', 9, -2.2, 0, -1.5, 90, 0.96, 'linear', 'moonwalk'),
          mkKf('k_nr_2', 14.5, 1.2, 0, -1.5, -20, 1.0, 'ease', 'ult_naruto'),
          mkKf('k_nr_3', 18.5, 0.2, 0, -1.4, 0, 0.96, 'ease', 'ninja_pose'),
        ],
      },
    ],
    cameras: [
      {
        id: 'cam_main',
        name: 'Câmera Principal',
        color: '#38bdf8',
        keyframes: [
          { id: 'ba_c1', time: 0, posX: 0, posY: 2.1, posZ: 5.8, targetX: 0, targetY: 1.15, targetZ: 0, fov: 44, easing: 'ease' },
          { id: 'ba_c2', time: 3.5, posX: -2.2, posY: 1.5, posZ: 4.1, targetX: -0.3, targetY: 1.25, targetZ: 0, fov: 36, easing: 'ease' },
          { id: 'ba_c3', time: 7.5, posX: 3.4, posY: 2.4, posZ: 4.4, targetX: 0.4, targetY: 1.1, targetZ: 0.2, fov: 42, easing: 'ease' },
          { id: 'ba_c4', time: 12, posX: 0, posY: 1.35, posZ: 3.6, targetX: 0, targetY: 1.3, targetZ: 0, fov: 52, easing: 'bounce' },
          { id: 'ba_c5', time: 17.5, posX: -4.2, posY: 3.1, posZ: 4.6, targetX: 0, targetY: 1.0, targetZ: 0, fov: 46, easing: 'ease' },
          { id: 'ba_c6', time: 24, posX: 0, posY: 2.2, posZ: 6.2, targetX: 0, targetY: 1.15, targetZ: 0, fov: 45, easing: 'ease' },
        ],
      },
      {
        id: 'cam_close',
        name: 'Close Dramático',
        color: '#f43f5e',
        keyframes: [
          { id: 'bc_c1', time: 0, posX: 0.6, posY: 1.55, posZ: 2.7, targetX: 0, targetY: 1.35, targetZ: 0, fov: 34, easing: 'ease' },
          { id: 'bc_c2', time: 12, posX: -0.7, posY: 1.55, posZ: 2.9, targetX: 0, targetY: 1.35, targetZ: 0, fov: 36, easing: 'ease' },
        ],
      },
    ],
    props: [
      {
        id: 'prop_ring_1',
        name: 'Portal Bad Apple',
        type: 'ring',
        color: '#f8fafc',
        emissive: 0.9,
        intensity: 1,
        visible: true,
        keyframes: [
          mkKf('pr_1', 0, 0, 1.8, -2.5, 0, 1.0, 'ease'),
          mkKf('pr_2', 12, 0, 2.3, -2.2, 180, 1.35, 'ease'),
          mkKf('pr_3', 24, 0, 1.8, -2.5, 360, 1.0, 'ease'),
        ],
      },
      {
        id: 'prop_spot_1',
        name: 'Holofote Topo',
        type: 'spotlight',
        color: '#ffffff',
        emissive: 0.9,
        intensity: 2.2,
        visible: true,
        keyframes: [
          mkKf('ps_1', 0, -2.8, 4.3, 2.2, -30, 1, 'ease'),
          mkKf('ps_2', 12, 2.8, 4.5, 2.2, 30, 1, 'ease'),
          mkKf('ps_3', 24, -2.8, 4.3, 2.2, -30, 1, 'ease'),
        ],
      },
    ],
    captions: [
      { id: 'cap_ba_1', text: 'BAD APPLE 3D', startAt: 0.5, endAt: 4.5, color: '#f8fafc', position: 'top', size: 'lg' },
      { id: 'cap_ba_2', text: 'EL GATO + KAEL + GOKU', startAt: 5, endAt: 10.5, color: '#38bdf8', position: 'bottom', size: 'md' },
      { id: 'cap_ba_3', text: 'SOLTA A BATIDA!', startAt: 11, endAt: 17, color: '#facc15', position: 'top', size: 'lg' },
    ],
  },
  {
    id: 'preset_elgato_show',
    name: 'El Gato Show',
    duration: 16,
    musicId: 'elgato_claude',
    theme: 'neon_stage',
    cameraMode: 'active_cam',
    activeCameraId: 'cam_main',
    autoBeatPulse: true,
    silhouetteBadApple: false,
    showMotionPaths: true,
    actors: [
      {
        id: 'eg_main',
        characterId: 'elgato',
        label: 'El Gato Padrão',
        elGatoOutfit: 'classic',
        actionId: 'ult_elgato',
        appearAt: 0,
        disappearAt: 16,
        entryStyle: 'pop',
        x: 0,
        y: 0,
        z: 0,
        rotationDeg: 0,
        scale: 1.12,
        color: '#38bdf8',
        visible: true,
        keyframes: [
          mkKf('eg1', 0, 0, 0, 0, 0, 1.12, 'ease', 'wave'),
          mkKf('eg2', 3.4, 0, 0, 0.55, 0, 1.2, 'bounce', 'ult_elgato'),
          mkKf('eg3', 10, 0, 0, 0, 0, 1.12, 'ease', 'booyah_dance'),
        ],
      },
      {
        id: 'eg_empresario',
        characterId: 'elgato',
        label: 'El Empresário',
        elGatoOutfit: 'empresario',
        actionId: 'flex',
        appearAt: 2,
        disappearAt: 16,
        entryStyle: 'spin_in',
        x: -2.2,
        y: 0,
        z: 0.6,
        rotationDeg: 22,
        scale: 1,
        color: '#f59e0b',
        visible: true,
        keyframes: [
          mkKf('emp1', 2, -2.8, 0, -0.4, 30, 1, 'ease_out', 'walk'),
          mkKf('emp2', 4.5, -2.1, 0, 0.6, 22, 1.05, 'ease', 'flex'),
        ],
      },
      {
        id: 'eg_kael',
        characterId: 'kael',
        label: 'Kael',
        actionId: 'laugh',
        appearAt: 3.5,
        disappearAt: 16,
        entryStyle: 'slide_up',
        x: 2.2,
        y: 0,
        z: 0.6,
        rotationDeg: -22,
        scale: 1,
        color: '#f43f5e',
        visible: true,
        keyframes: [
          mkKf('ek1', 3.5, 2.2, 0, 0.6, -22, 1, 'bounce', 'laugh'),
          mkKf('ek2', 9, 2.0, 0, 0.5, -18, 1, 'ease', 'applause'),
        ],
      },
    ],
    cameras: [
      {
        id: 'cam_main',
        name: 'Câmera Show',
        color: '#38bdf8',
        keyframes: [
          { id: 'ec1', time: 0, posX: 0, posY: 1.8, posZ: 5.0, targetX: 0, targetY: 1.25, targetZ: 0, fov: 44, easing: 'ease' },
          { id: 'ec2', time: 3.3, posX: 0, posY: 1.45, posZ: 2.9, targetX: 0, targetY: 1.45, targetZ: 0.4, fov: 36, easing: 'bounce' },
          { id: 'ec3', time: 8, posX: -3.2, posY: 2.2, posZ: 5.2, targetX: 0, targetY: 1.1, targetZ: 0, fov: 48, easing: 'ease' },
          { id: 'ec4', time: 16, posX: 2.8, posY: 2.1, posZ: 5.4, targetX: 0, targetY: 1.15, targetZ: 0, fov: 46, easing: 'ease' },
        ],
      },
    ],
    props: [
      {
        id: 'prop_eg_spot',
        name: 'Holofote Ouro',
        type: 'spotlight',
        color: '#facc15',
        emissive: 0.9,
        intensity: 2.5,
        visible: true,
        keyframes: [
          mkKf('egs1', 0, 0, 4.4, 2.5, 0, 1, 'ease'),
          mkKf('egs2', 8, 2.5, 4.4, 2.2, 20, 1, 'ease'),
          mkKf('egs3', 16, -2.5, 4.4, 2.2, -20, 1, 'ease'),
        ],
      },
    ],
    captions: [
      { id: 'cap_eg_1', text: 'QUEM TÁ COMENDO 28 GIGAS?', startAt: 0.2, endAt: 3.2, color: '#e2e8f0', position: 'top', size: 'md' },
      { id: 'cap_eg_2', text: 'CRAUUDEEEEEEE!!', startAt: 3.4, endAt: 8.5, color: '#facc15', position: 'bottom', size: 'lg' },
    ],
  },
  {
    id: 'preset_anime_battle',
    name: 'Batalha Anime',
    duration: 18,
    musicId: 'battle_bus',
    theme: 'arena_gold',
    cameraMode: 'active_cam',
    activeCameraId: 'cam_main',
    autoBeatPulse: true,
    silhouetteBadApple: false,
    showMotionPaths: true,
    actors: [
      {
        id: 'ab_goku',
        characterId: 'goku',
        label: 'Goku',
        actionId: 'ult_goku',
        appearAt: 0,
        disappearAt: 18,
        entryStyle: 'pop',
        x: -1.6,
        y: 0,
        z: 0,
        rotationDeg: 25,
        scale: 1.04,
        color: '#f97316',
        visible: true,
        keyframes: [
          mkKf('abg1', 0, -2.4, 0, 0, 45, 1.04, 'ease', 'super_saiyan'),
          mkKf('abg2', 5, -1.6, 0.2, 0.2, 35, 1.1, 'bounce', 'ult_goku'),
        ],
      },
      {
        id: 'ab_naruto',
        characterId: 'naruto',
        label: 'Naruto',
        actionId: 'ult_naruto',
        appearAt: 1.5,
        disappearAt: 18,
        entryStyle: 'spin_in',
        x: 1.6,
        y: 0,
        z: 0,
        rotationDeg: -25,
        scale: 1.04,
        color: '#eab308',
        visible: true,
        keyframes: [
          mkKf('abn1', 1.5, 2.4, 0, 0, -45, 1.04, 'ease', 'ninja_pose'),
          mkKf('abn2', 5.5, 1.6, 0.2, 0.2, -35, 1.1, 'bounce', 'ult_naruto'),
        ],
      },
      {
        id: 'ab_sasuke',
        characterId: 'sasuke',
        label: 'Sasuke',
        actionId: 'ult_sasuke',
        appearAt: 4,
        disappearAt: 18,
        entryStyle: 'slide_up',
        x: -2.8,
        y: 0,
        z: -1.2,
        rotationDeg: 35,
        scale: 0.98,
        color: '#6366f1',
        visible: true,
        keyframes: [mkKf('abs1', 4, -2.8, 0, -1.2, 35, 0.98, 'ease', 'ult_sasuke')],
      },
      {
        id: 'ab_kakashi',
        characterId: 'kakashi',
        label: 'Kakashi',
        actionId: 'ult_kakashi',
        appearAt: 6,
        disappearAt: 18,
        entryStyle: 'slide_up',
        x: 2.8,
        y: 0,
        z: -1.2,
        rotationDeg: -35,
        scale: 0.98,
        color: '#22c55e',
        visible: true,
        keyframes: [mkKf('abk1', 6, 2.8, 0, -1.2, -35, 0.98, 'ease', 'ult_kakashi')],
      },
    ],
    cameras: [
      {
        id: 'cam_main',
        name: 'Câmera Épica',
        color: '#f59e0b',
        keyframes: [
          { id: 'ac1', time: 0, posX: -3.5, posY: 1.9, posZ: 5.2, targetX: 0, targetY: 1.2, targetZ: 0, fov: 46, easing: 'ease' },
          { id: 'ac2', time: 6, posX: 0, posY: 1.4, posZ: 4.1, targetX: 0, targetY: 1.2, targetZ: 0, fov: 50, easing: 'ease' },
          { id: 'ac3', time: 12, posX: 4.2, posY: 2.8, posZ: 4.8, targetX: 0, targetY: 1.1, targetZ: 0, fov: 44, easing: 'ease' },
          { id: 'ac4', time: 18, posX: 0, posY: 2.2, posZ: 6.4, targetX: 0, targetY: 1.15, targetZ: 0, fov: 46, easing: 'ease' },
        ],
      },
    ],
    props: [],
    captions: [
      { id: 'cap_ab_1', text: 'ESQUADRA ANIME 3D', startAt: 0.5, endAt: 5, color: '#fbbf24', position: 'top', size: 'lg' },
    ],
  },
  {
    id: 'preset_booyah_party',
    name: 'Festa Booyah',
    duration: 18,
    musicId: 'booyah',
    theme: 'praia_sunset',
    cameraMode: 'locked',
    activeCameraId: 'cam_main',
    autoBeatPulse: true,
    silhouetteBadApple: false,
    showMotionPaths: false,
    actors: [
      {
        id: 'bp_alok',
        characterId: 'alok',
        label: 'DJ Alok',
        actionId: 'booyah_dance',
        appearAt: 0,
        disappearAt: 18,
        entryStyle: 'pop',
        x: 0,
        y: 0,
        z: 0,
        rotationDeg: 0,
        scale: 1.05,
        color: '#38bdf8',
        visible: true,
        keyframes: [mkKf('bpa1', 0, 0, 0, 0, 0, 1.05, 'ease', 'booyah_dance')],
      },
      {
        id: 'bp_kelly',
        characterId: 'kelly',
        label: 'Kelly',
        actionId: 'chicken_dance',
        appearAt: 1.5,
        disappearAt: 18,
        entryStyle: 'spin_in',
        x: -1.9,
        y: 0,
        z: 0.5,
        rotationDeg: 15,
        scale: 1,
        color: '#facc15',
        visible: true,
        keyframes: [mkKf('bpk1', 1.5, -1.9, 0, 0.5, 15, 1, 'ease', 'chicken_dance')],
      },
      {
        id: 'bp_hayato',
        characterId: 'hayato',
        label: 'Hayato',
        actionId: 'ninja_pose',
        appearAt: 3,
        disappearAt: 18,
        entryStyle: 'slide_up',
        x: 1.9,
        y: 0,
        z: 0.5,
        rotationDeg: -15,
        scale: 1,
        color: '#60a5fa',
        visible: true,
        keyframes: [mkKf('bph1', 3, 1.9, 0, 0.5, -15, 1, 'ease', 'ninja_pose')],
      },
    ],
    cameras: [makeDefaultCamera(18)],
    props: [],
    captions: [
      { id: 'cap_bp_1', text: 'BOOYAH!!', startAt: 0.4, endAt: 6, color: '#4ade80', position: 'top', size: 'lg' },
    ],
  },
];

const STORAGE_KEY = 'fsr_anim_editor_project_v2';
const LEGACY_STORAGE_KEY = 'fsr_anim_editor_project_v1';

export function cloneProject(p: AnimProject): AnimProject {
  return {
    ...p,
    actors: p.actors.map((a) => ({
      ...a,
      keyframes: (a.keyframes || []).map((k) => ({ ...k })),
    })),
    cameras: (p.cameras || []).map((c) => ({
      ...c,
      keyframes: (c.keyframes || []).map((k) => ({ ...k })),
    })),
    props: (p.props || []).map((pr) => ({
      ...pr,
      keyframes: (pr.keyframes || []).map((k) => ({ ...k })),
    })),
    captions: p.captions.map((c) => ({ ...c })),
    lockedCamera: p.lockedCamera ? { ...p.lockedCamera } : undefined,
  };
}

export function normalizeProject(parsed: Partial<AnimProject>): AnimProject {
  const duration = Math.max(4, Math.min(180, typeof parsed.duration === 'number' ? parsed.duration : 24));
  const cameras: AnimCameraObject[] =
    Array.isArray(parsed.cameras) && parsed.cameras.length > 0
      ? parsed.cameras.map((c, idx) => ({
          id: c.id || `cam_${idx}`,
          name: c.name || `Câmera ${idx + 1}`,
          color: c.color || '#38bdf8',
          keyframes:
            Array.isArray(c.keyframes) && c.keyframes.length > 0
              ? c.keyframes.map((k, ki) => ({
                  id: k.id || `ckf_${idx}_${ki}`,
                  time: Number.isFinite(k.time) ? k.time : 0,
                  posX: Number.isFinite(k.posX) ? k.posX : 0,
                  posY: Number.isFinite(k.posY) ? k.posY : 2.2,
                  posZ: Number.isFinite(k.posZ) ? k.posZ : 6,
                  targetX: Number.isFinite(k.targetX) ? k.targetX : 0,
                  targetY: Number.isFinite(k.targetY) ? k.targetY : 1.15,
                  targetZ: Number.isFinite(k.targetZ) ? k.targetZ : 0,
                  fov: Number.isFinite(k.fov) ? k.fov : 46,
                  easing: k.easing || 'ease',
                }))
              : makeDefaultCamera(duration).keyframes,
        }))
      : [makeDefaultCamera(duration)];

  const activeCameraId = cameras.some((c) => c.id === parsed.activeCameraId)
    ? (parsed.activeCameraId as string)
    : cameras[0].id;

  return {
    id: parsed.id || 'custom_saved',
    name: parsed.name || 'Minha Animação',
    duration,
    musicId: parsed.musicId || 'bad_apple',
    customMusicName: parsed.customMusicName,
    theme:
      (parsed.theme as string) === 'sunset_island'
        ? 'praia_sunset'
        : parsed.theme || 'bad_apple',
    cameraMode: parsed.cameraMode || 'locked',
    lockedCamera:
      parsed.lockedCamera &&
      Number.isFinite(parsed.lockedCamera.posX) &&
      Number.isFinite(parsed.lockedCamera.posY) &&
      Number.isFinite(parsed.lockedCamera.posZ)
        ? {
            posX: parsed.lockedCamera.posX,
            posY: parsed.lockedCamera.posY,
            posZ: parsed.lockedCamera.posZ,
            targetX: Number.isFinite(parsed.lockedCamera.targetX) ? parsed.lockedCamera.targetX : 0,
            targetY: Number.isFinite(parsed.lockedCamera.targetY) ? parsed.lockedCamera.targetY : 1.15,
            targetZ: Number.isFinite(parsed.lockedCamera.targetZ) ? parsed.lockedCamera.targetZ : 0,
            fov: Number.isFinite(parsed.lockedCamera.fov) ? parsed.lockedCamera.fov : 46,
          }
        : undefined,
    activeCameraId,
    autoBeatPulse: parsed.autoBeatPulse ?? true,
    silhouetteBadApple: parsed.silhouetteBadApple ?? false,
    showMotionPaths: parsed.showMotionPaths ?? true,
    actors: Array.isArray(parsed.actors)
      ? parsed.actors.map((a, idx) => {
          const baseX = Number.isFinite(a.x) ? a.x : 0;
          const baseY = Number.isFinite(a.y) ? a.y : 0;
          const baseZ = Number.isFinite(a.z) ? a.z : 0;
          const baseRot = Number.isFinite(a.rotationDeg) ? a.rotationDeg : 0;
          const baseScale = Number.isFinite(a.scale) ? a.scale : 1;
          const appearAt = Number.isFinite(a.appearAt) ? a.appearAt : 0;
          const kfs =
            Array.isArray(a.keyframes) && a.keyframes.length > 0
              ? a.keyframes.map((k, ki) => ({
                  id: k.id || `kf_${idx}_${ki}`,
                  time: Number.isFinite(k.time) ? k.time : appearAt,
                  x: Number.isFinite(k.x) ? k.x : baseX,
                  y: Number.isFinite(k.y) ? k.y : baseY,
                  z: Number.isFinite(k.z) ? k.z : baseZ,
                  rotX: Number.isFinite(k.rotX) ? k.rotX : 0,
                  rotY: Number.isFinite(k.rotY) ? k.rotY : baseRot,
                  rotZ: Number.isFinite(k.rotZ) ? k.rotZ : 0,
                  scale: Number.isFinite(k.scale) ? k.scale : baseScale,
                  easing: k.easing || 'ease',
                  actionId: k.actionId,
                }))
              : [mkKf(`kf_${idx}_0`, appearAt, baseX, baseY, baseZ, baseRot, baseScale, 'ease', a.actionId)];
          return {
            id: a.id || `actor_${idx}`,
            characterId: a.characterId || 'kael',
            label: a.label || 'Personagem',
            elGatoOutfit: a.elGatoOutfit,
            actionId: a.actionId || 'booyah_dance',
            appearAt,
            disappearAt: Number.isFinite(a.disappearAt) ? a.disappearAt : duration,
            entryStyle: a.entryStyle || 'pop',
            x: baseX,
            y: baseY,
            z: baseZ,
            rotationDeg: baseRot,
            scale: baseScale,
            color: a.color || ACTOR_COLORS[idx % ACTOR_COLORS.length],
            spinSlowly: Boolean(a.spinSlowly),
            visible: a.visible ?? true,
            keyframes: kfs,
          };
        })
      : [],
    cameras,
    props: Array.isArray(parsed.props)
      ? parsed.props.map((pr, idx) => ({
          id: pr.id || `prop_${idx}`,
          name: pr.name || 'Objeto',
          type: pr.type || 'cube',
          color: pr.color || '#38bdf8',
          emissive: Number.isFinite(pr.emissive) ? pr.emissive : 0.5,
          intensity: Number.isFinite(pr.intensity) ? pr.intensity : 1,
          visible: pr.visible ?? true,
          keyframes:
            Array.isArray(pr.keyframes) && pr.keyframes.length > 0
              ? pr.keyframes
              : [mkKf(`pkf_${idx}_0`, 0, 0, 1, 0, 0, 1, 'ease')],
        }))
      : [],
    captions: Array.isArray(parsed.captions) ? parsed.captions : [],
  };
}

export function loadSavedAnimProject(): AnimProject {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return cloneProject(ANIM_PRESETS[0]);
    const parsed = JSON.parse(raw) as Partial<AnimProject>;
    if (!parsed || !Array.isArray(parsed.actors)) {
      return cloneProject(ANIM_PRESETS[0]);
    }
    return normalizeProject(parsed);
  } catch {
    return cloneProject(ANIM_PRESETS[0]);
  }
}

export function saveAnimProject(project: AnimProject): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
  } catch {
    // ignore storage quota errors
  }
}
