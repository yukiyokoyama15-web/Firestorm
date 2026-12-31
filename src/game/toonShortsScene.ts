import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  TOON_EPISODES,
  ToonActSpec,
  ToonBadgeKind,
  ToonCaptionCue,
  ToonCharId,
  ToonEpisodeSpec,
  ToonShortCode,
} from './toonShortsData';
import { ToonCharacter3D } from './toonCharacter3D';
import { apiUrl } from './network';

export interface ToonShortsTelemetry {
  code: ToonShortCode;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  isMuted: boolean;
  showSubtitles: boolean;
  actIndex: number;
  actTitle: string;
  phaseLabel: string;
  recordingState: 'idle' | 'recording' | 'ready' | 'unsupported';
  recordingProgress: number;
  resolutionLabel: string;
  videoBlobUrl: string | null;
  videoMimeType: string;
  pendingDownload: boolean;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _dummy = new THREE.Object3D();

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function invLerp(a: number, b: number, v: number): number {
  return clamp01((v - a) / Math.max(0.0001, b - a));
}

function easeOutCubic(t: number): number {
  const k = 1 - clamp01(t);
  return 1 - k * k * k;
}

function easeInOutCubic(t: number): number {
  const k = clamp01(t);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function makeRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------- Procedural Canvas Textures ----------

function makeGrassTex(maxAniso: number, base = '#4d8f3c'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 8; i += 2) ctx.fillRect(0, i * 64, 512, 64);
  let seed = 731;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 2400; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    ctx.fillStyle = `rgb(${55 + Math.floor(rand() * 45)},${115 + Math.floor(rand() * 68)},${35 + Math.floor(rand() * 32)})`;
    ctx.fillRect(x, y, 2, 4 + rand() * 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeWoodPlankTex(maxAniso: number, tint = '#8f5a30'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3b2412';
  ctx.fillRect(0, 0, 512, 512);
  const rows = 8;
  const h = 512 / rows;
  let seed = 211;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const baseCol = new THREE.Color(tint);
  for (let r = 0; r < rows; r++) {
    const shade = 0.88 + rand() * 0.24;
    const cr = Math.min(255, Math.round(baseCol.r * 255 * shade));
    const cg = Math.min(255, Math.round(baseCol.g * 255 * shade));
    const cb = Math.min(255, Math.round(baseCol.b * 255 * shade));
    ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
    ctx.fillRect(0, r * h + 2, 512, h - 4);
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let g = 0; g < 16; g++) {
      ctx.fillRect(rand() * 440, r * h + 4 + rand() * (h - 10), 40 + rand() * 80, 2);
    }
    // nails
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.arc(20, r * h + h * 0.5, 3, 0, Math.PI * 2);
    ctx.arc(492, r * h + h * 0.5, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeSoilStrataTex(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#4f8f3b');
  grad.addColorStop(0.09, '#49311d');
  grad.addColorStop(0.32, '#6f4a2a');
  grad.addColorStop(0.65, '#8c5e35');
  grad.addColorStop(1.0, '#4d4640');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  let seed = 919;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = `rgba(${40 + rand() * 75},${30 + rand() * 50},${18 + rand() * 35},0.5)`;
    ctx.beginPath();
    ctx.ellipse(rand() * 512, 42 + rand() * 460, 3 + rand() * 8, 2 + rand() * 4, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeClockFaceTex(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(0, 0, 512, 512);
  ctx.translate(256, 256);
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(0, 0, 236, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 198, 0, Math.PI * 2);
  ctx.stroke();

  const romans = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  ctx.fillStyle = '#1e1b4b';
  ctx.font = '900 42px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.fillText(romans[i], Math.cos(a) * 162, Math.sin(a) * 162);
    ctx.fillRect(Math.cos(a) * 204 - 5, Math.sin(a) * 204 - 5, 10, 10);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeCobbleTex(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 512, 512);
  let seed = 404;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 0; y < 512; y += 36) {
    const off = (Math.floor(y / 36) % 2) * 22;
    for (let x = -24; x < 536; x += 48) {
      const shade = 75 + Math.floor(rand() * 38);
      ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 12})`;
      makeRoundedRectPath(ctx, x + off + 2, y + 2, 42, 30, 8);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = maxAniso;
  return tex;
}

// ---------- Expressive Multi-Voice Audio & Music Mixer ----------

const FALLBACK_VOICE_TUNING: Record<ToonCharId | 'narrator', { rate: number; pitch: number; preferFemale?: boolean }> = {
  kael: { rate: 1.15, pitch: 1.08 },
  mira: { rate: 1.18, pitch: 1.24, preferFemale: true },
  elgato: { rate: 1.08, pitch: 0.88 },
  prof: { rate: 1.06, pitch: 0.94 },
  narrator: { rate: 1.05, pitch: 0.86 },
};

class ToonShortsAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private voiceAnalyser: AnalyserNode | null = null;
  private voiceWaveBuf: Uint8Array<ArrayBuffer> | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;

  private isMuted = false;
  private disposed = false;
  private lastBeat = -1;
  private lastCueSpoken = '';
  private activeCueId = '';
  private narrationGen = 0;

  private readonly voiceBuffers = new Map<string, AudioBuffer>();
  private readonly voiceFetchState = new Map<string, 'loading' | 'failed'>();
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private voiceCooldownUntil = 0;
  private isSpeaking = false;
  private speechFallbackActive = false;

  public ensureContext(): AudioContext | null {
    if (typeof window === 'undefined' || this.disposed) return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : 0.9;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.24;
      this.musicGain.connect(this.masterGain);

      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = 1.0;
      this.voiceGain.connect(this.masterGain);

      try {
        this.voiceAnalyser = this.ctx.createAnalyser();
        this.voiceAnalyser.fftSize = 256;
        this.voiceAnalyser.smoothingTimeConstant = 0.55;
        this.voiceGain.connect(this.voiceAnalyser);
        this.voiceWaveBuf = new Uint8Array(new ArrayBuffer(this.voiceAnalyser.frequencyBinCount));
      } catch {
        this.voiceAnalyser = null;
        this.voiceWaveBuf = null;
      }

      try {
        this.streamDest = this.ctx.createMediaStreamDestination();
        this.masterGain.connect(this.streamDest);
      } catch {
        this.streamDest = null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public getAudioStream(): MediaStream | null {
    this.ensureContext();
    return this.streamDest ? this.streamDest.stream : null;
  }

  public isCurrentlySpeaking(): boolean {
    return this.isSpeaking && !this.isMuted;
  }

  public getSpeechLevel(time: number): number {
    if (!this.isSpeaking || this.isMuted) return 0;
    if (this.activeVoiceSource && this.voiceAnalyser && this.voiceWaveBuf) {
      this.voiceAnalyser.getByteTimeDomainData(this.voiceWaveBuf);
      let sumSq = 0;
      for (let i = 0; i < this.voiceWaveBuf.length; i++) {
        const d = (this.voiceWaveBuf[i] - 128) / 128;
        sumSq += d * d;
      }
      const rms = Math.sqrt(sumSq / this.voiceWaveBuf.length);
      return Math.min(1, Math.max(0.18, rms * 4.8));
    }
    // Natural rhythmic syllable envelope for Web Speech fallback
    return this.speechFallbackActive ? 0.35 + Math.abs(Math.sin(time * 16)) * 0.6 : 0;
  }

  private updateDucking() {
    if (!this.musicGain || !this.ctx) return;
    const target = this.isSpeaking ? 0.08 : 0.24;
    this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.04);
    }
    if (muted) this.stopSpeech();
  }

  public stopSpeech() {
    this.narrationGen++;
    this.isSpeaking = false;
    this.speechFallbackActive = false;
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.onended = null;
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch {
        // ignore stop error
      }
      this.activeVoiceSource = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    this.updateDucking();
  }

  public resetCueTracking() {
    this.lastCueSpoken = '';
    this.activeCueId = '';
    this.lastBeat = -1;
    this.stopSpeech();
  }

  private async fetchVoiceClip(cueId: string): Promise<AudioBuffer | null> {
    const cached = this.voiceBuffers.get(cueId);
    if (cached) return cached;
    if (this.disposed || Date.now() < this.voiceCooldownUntil) return null;
    if (this.voiceFetchState.get(cueId) === 'loading') return null;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    this.voiceFetchState.set(cueId, 'loading');
    try {
      const resp = await fetch(apiUrl(`/api/audio/toon-shorts-voice?cue=${encodeURIComponent(cueId)}`));
      if (resp.status === 429) {
        const retrySec = Number(resp.headers.get('Retry-After') || '30');
        this.voiceCooldownUntil = Date.now() + Math.max(10, retrySec) * 1000;
        this.voiceFetchState.delete(cueId);
        return null;
      }
      if (!resp.ok) {
        this.voiceFetchState.set(cueId, 'failed');
        return null;
      }
      const arr = await resp.arrayBuffer();
      if (this.disposed || arr.byteLength <= 44) {
        this.voiceFetchState.set(cueId, 'failed');
        return null;
      }
      const decoded = await ctx.decodeAudioData(arr.slice(0));
      if (this.disposed) return null;
      this.voiceBuffers.set(cueId, decoded);
      this.voiceFetchState.delete(cueId);
      return decoded;
    } catch {
      this.voiceFetchState.set(cueId, 'failed');
      return null;
    }
  }

  private prefetchAhead(ep: ToonEpisodeSpec, cueIdx: number) {
    const nextCue = ep.cues[cueIdx + 1];
    if (!nextCue || this.voiceBuffers.has(nextCue.id) || this.voiceFetchState.has(nextCue.id)) return;
    if (Date.now() < this.voiceCooldownUntil) return;
    void this.fetchVoiceClip(nextCue.id);
  }

  private playVoiceBuffer(cue: ToonCaptionCue, buf: AudioBuffer, expectedGen: number) {
    if (this.disposed || this.isMuted || !this.ctx || !this.voiceGain) return;
    if (expectedGen !== this.narrationGen || this.activeCueId !== cue.id) return;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.onended = null;
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch {
        // ignore
      }
      this.activeVoiceSource = null;
    }

    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const slotDur = Math.max(1.6, cue.end - cue.start - 0.14);
      src.playbackRate.value = buf.duration > slotDur ? Math.min(1.28, buf.duration / slotDur) : 1.0;
      src.connect(this.voiceGain);
      this.activeVoiceSource = src;
      this.isSpeaking = true;
      this.speechFallbackActive = false;
      this.updateDucking();
      const myGen = this.narrationGen;
      src.onended = () => {
        if (myGen !== this.narrationGen) return;
        this.activeVoiceSource = null;
        this.isSpeaking = false;
        this.updateDucking();
      };
      src.start(this.ctx.currentTime + 0.015);
    } catch {
      this.isSpeaking = false;
      this.updateDucking();
    }
  }

  private speakFallback(cue: ToonCaptionCue, expectedGen: number) {
    if (this.disposed || this.isMuted) return;
    if (expectedGen !== this.narrationGen || this.activeCueId !== cue.id) return;
    if (this.activeVoiceSource) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    try {
      window.speechSynthesis.cancel();
      const tuning = FALLBACK_VOICE_TUNING[cue.speaker || 'narrator'];
      const utter = new SpeechSynthesisUtterance(cue.narration);
      utter.lang = 'pt-BR';
      utter.rate = tuning.rate;
      utter.pitch = tuning.pitch;
      const voices = window.speechSynthesis.getVoices();
      const ptVoices = voices.filter((v) => /pt[-_]BR/i.test(v.lang));
      const pool = ptVoices.length ? ptVoices : voices.filter((v) => /^pt/i.test(v.lang));
      const preferred = tuning.preferFemale
        ? pool.find((v) => /female|luciana|maria|francisca|fernanda|heloisa|thalita/i.test(v.name))
        : pool.find((v) => /male|daniel|felipe|lucas|antonio|ricardo|google/i.test(v.name));
      if (preferred || pool[0]) utter.voice = preferred || pool[0];

      this.isSpeaking = true;
      this.speechFallbackActive = true;
      this.updateDucking();
      const myGen = this.narrationGen;
      const done = () => {
        if (myGen !== this.narrationGen) return;
        this.isSpeaking = false;
        this.speechFallbackActive = false;
        this.updateDucking();
      };
      utter.onend = done;
      utter.onerror = done;
      window.speechSynthesis.speak(utter);
    } catch {
      this.isSpeaking = false;
      this.speechFallbackActive = false;
      this.updateDucking();
    }
  }

  public prefetchEpisodeStart(ep: ToonEpisodeSpec) {
    if (ep.cues[0]) void this.fetchVoiceClip(ep.cues[0].id);
    if (ep.cues[1]) void this.fetchVoiceClip(ep.cues[1].id);
  }

  public updatePlayback(ep: ToonEpisodeSpec, time: number, cue: ToonCaptionCue, cueIdx: number) {
    if (this.isMuted) return;
    const ctx = this.ensureContext();

    // Dynamic emotional soundtrack tailored per genre
    if (ctx && this.musicGain) {
      const bpm = ep.category === 'historia' ? 96 : ep.category === 'curiosidade' ? 124 : 118;
      const beat = Math.floor((time * bpm) / 60);
      if (beat !== this.lastBeat) {
        this.lastBeat = beat;
        const scale =
          ep.category === 'historia'
            ? [293.66, 349.23, 440.0, 392.0, 329.63, 261.63, 293.66, 220.0]
            : ep.category === 'curiosidade'
            ? [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.0, 783.99]
            : [392.0, 493.88, 587.33, 659.25, 587.33, 493.88, 440.0, 523.25];
        const freq = scale[beat % scale.length];
        this.playMusicTone(ep.category === 'historia' ? 'triangle' : 'sine', freq, 0.22, 0.19);
        if (beat % 2 === 0) {
          this.playMusicTone('sine', freq * 0.5, 0.28, 0.17);
        }
        if (ep.category !== 'historia' && beat % 4 === 2) {
          this.playMusicTone('triangle', freq * 1.5, 0.14, 0.1);
        }
      }
    }

    // Cue transition SFX + real expressive character voice!
    if (cue.id !== this.lastCueSpoken) {
      this.lastCueSpoken = cue.id;
      this.activeCueId = cue.id;
      this.stopSpeech();
      const myGen = this.narrationGen;
      const cueKind: ToonBadgeKind | undefined = cue.badge?.kind;

      if (cueKind === 'error') {
        this.playSfx('sawtooth', 190, 0.16, 0.14);
        window.setTimeout(() => this.playSfx('sawtooth', 120, 0.24, 0.15), 110);
      } else if (cueKind === 'fix' || cueKind === 'win') {
        this.playSfx('triangle', 523.25, 0.14, 0.14);
        window.setTimeout(() => this.playSfx('triangle', 659.25, 0.16, 0.14), 75);
        window.setTimeout(() => this.playSfx('triangle', 783.99, 0.22, 0.15), 150);
        if (cueKind === 'win') {
          window.setTimeout(() => this.playSfx('sine', 1046.5, 0.28, 0.12), 230);
        }
      } else if (cueKind === 'twist') {
        this.playSfx('sawtooth', 220, 0.26, 0.11);
        window.setTimeout(() => this.playSfx('triangle', 440, 0.34, 0.14), 90);
        window.setTimeout(() => this.playSfx('sine', 659.25, 0.38, 0.12), 180);
      } else if (cueKind === 'hook') {
        this.playSfx('triangle', 340, 0.14, 0.13);
        window.setTimeout(() => this.playSfx('sine', 680, 0.24, 0.13), 80);
      } else {
        this.playSfx('sine', 480, 0.1, 0.08);
      }

      // Immediately play cached expressive server voice, or fetch & fall back cleanly
      const cached = this.voiceBuffers.get(cue.id);
      if (cached) {
        this.playVoiceBuffer(cue, cached, myGen);
      } else {
        void this.fetchVoiceClip(cue.id).then((buf) => {
          if (myGen !== this.narrationGen || this.activeCueId !== cue.id || this.disposed || this.isMuted) return;
          if (buf) this.playVoiceBuffer(cue, buf, myGen);
          else this.speakFallback(cue, myGen);
        });
      }
      this.prefetchAhead(ep, cueIdx);
    }
  }

  private playMusicTone(type: OscillatorType, freq: number, dur: number, vol: number) {
    if (!this.ctx || !this.musicGain || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {
      // ignore
    }
  }

  private playSfx(type: OscillatorType, freq: number, dur: number, vol: number) {
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {
      // ignore
    }
  }

  public dispose() {
    this.disposed = true;
    this.stopSpeech();
    this.voiceBuffers.clear();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.musicGain = null;
      this.voiceGain = null;
      this.voiceAnalyser = null;
      this.voiceWaveBuf = null;
      this.streamDest = null;
    }
  }
}

// ---------- Reusable Gear Geometry Builder ----------

function createBrassGear(radius: number, teeth: number, thickness: number, mat: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  const innerR = radius * 0.82;
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.25) / teeth) * Math.PI * 2;
    const a2 = ((i + 0.5) / teeth) * Math.PI * 2;
    const a3 = ((i + 0.75) / teeth) * Math.PI * 2;
    if (i === 0) shape.moveTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
    else shape.lineTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
    shape.lineTo(Math.cos(a1) * radius, Math.sin(a1) * radius);
    shape.lineTo(Math.cos(a2) * radius, Math.sin(a2) * radius);
    shape.lineTo(Math.cos(a3) * innerR, Math.sin(a3) * innerR);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, radius * 0.3, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.center();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ---------- Main Toon 3D Shorts Theater ----------

export class ToonShortsTheater {
  private readonly container: HTMLElement;
  private readonly onTelemetry: (t: ToonShortsTelemetry) => void;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pmremEnv: THREE.WebGLRenderTarget;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly compositeCanvas: HTMLCanvasElement;
  private readonly compositeCtx: CanvasRenderingContext2D;
  private readonly outWidth = 720;
  private readonly outHeight = 1280;
  private readonly audio = new ToonShortsAudio();

  private episode: ToonEpisodeSpec;
  private currentTime = 0;
  private isPlaying = false;
  private isMuted = false;
  private showSubtitles = true;
  private disposed = false;
  private frameId = 0;
  private lastTickMs = 0;
  private lastEmitMs = 0;

  private lastCueVisualId = '';
  private shakeIntensity = 0;
  private emotionFlash = 0;
  private emotionFlashColor = '#fde047';
  private baseKeyColor = new THREE.Color('#fff3c4');
  private confettiMesh: THREE.InstancedMesh | null = null;
  private bubblesMesh: THREE.InstancedMesh | null = null;

  private dioramaRoot = new THREE.Group();
  private ownedTextures: THREE.Texture[] = [];
  private sprites: Record<string, ToonCharacter3D> = {};
  private animatedRefs: Record<string, THREE.Object3D | THREE.Object3D[]> = {};

  private recorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private videoBlobUrl: string | null = null;
  private videoMimeType = 'video/webm';
  private recordingState: 'idle' | 'recording' | 'ready' | 'unsupported' = 'idle';
  private pendingDownload = false;

  constructor(
    container: HTMLElement,
    initialCode: ToonShortCode,
    onTelemetry: (t: ToonShortsTelemetry) => void
  ) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.episode = TOON_EPISODES[initialCode];
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.outWidth, this.outHeight, false);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.compositeCanvas = document.createElement('canvas');
    this.compositeCanvas.width = this.outWidth;
    this.compositeCanvas.height = this.outHeight;
    this.compositeCanvas.className = 'w-full h-full object-contain block';
    this.compositeCtx = this.compositeCanvas.getContext('2d')!;
    container.innerHTML = '';
    container.appendChild(this.compositeCanvas);

    this.scene = new THREE.Scene();
    const pmremGen = new THREE.PMREMGenerator(this.renderer);
    this.pmremEnv = pmremGen.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.pmremEnv.texture;
    pmremGen.dispose();

    this.camera = new THREE.PerspectiveCamera(42, this.outWidth / this.outHeight, 0.1, 120);
    this.camera.position.set(0, 5.5, 13);

    this.hemiLight = new THREE.HemisphereLight(0xcceeff, 0x4d3c2b, 0.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff4d6, 1.9);
    this.keyLight.position.set(8, 13, 9);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    const d = 11;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.72);
    this.rimLight.position.set(-9, 6, -8);
    this.scene.add(this.rimLight);

    this.scene.add(this.dioramaRoot);
    this.buildActiveEpisodeScene();
    this.audio.prefetchEpisodeStart(this.episode);
    this.updateScene(0);
    this.renderFrame();
    this.emitTelemetry(true);
  }

  public switchEpisode(code: ToonShortCode) {
    if (this.episode.code === code) return;
    this.stopRecording(false);
    if (this.videoBlobUrl) {
      URL.revokeObjectURL(this.videoBlobUrl);
      this.videoBlobUrl = null;
    }
    this.recordingState = 'idle';
    this.pendingDownload = false;
    this.episode = TOON_EPISODES[code];
    this.currentTime = 0;
    this.lastCueVisualId = '';
    this.shakeIntensity = 0;
    this.emotionFlash = 0;
    this.audio.resetCueTracking();
    this.clearDiorama();
    this.buildActiveEpisodeScene();
    this.audio.prefetchEpisodeStart(this.episode);
    this.updateScene(0);
    this.renderFrame();
    this.emitTelemetry(true);
    if (this.isPlaying) {
      this.lastTickMs = performance.now();
    }
  }

  private clearDiorama() {
    Object.values(this.sprites).forEach((s) => s.dispose());
    this.sprites = {};
    this.animatedRefs = {};
    this.confettiMesh = null;
    this.bubblesMesh = null;
    this.dioramaRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => m?.dispose());
      }
    });
    this.ownedTextures.forEach((t) => t.dispose());
    this.ownedTextures = [];
    this.dioramaRoot.clear();
  }

  private buildActiveEpisodeScene() {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    if (this.episode.code === '2') this.buildTreehouseDiorama(maxAniso);
    else if (this.episode.code === '3') this.buildOceanCuriosityDiorama(maxAniso);
    else if (this.episode.code === '4') this.buildClockIslandDiorama(maxAniso);
    else this.buildBunkerDiorama(maxAniso);
    this.baseKeyColor.copy(this.keyLight.color);

    // Colorful 3D celebration confetti burst pool
    const confGeo = new THREE.BoxGeometry(0.2, 0.04, 0.14);
    const confMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const conf = new THREE.InstancedMesh(confGeo, confMat, 42);
    const confPalette = ['#facc15', '#4ade80', '#38bdf8', '#f472b6', '#fb923c', '#a78bfa'];
    for (let i = 0; i < 42; i++) {
      _colorA.set(confPalette[i % confPalette.length]);
      conf.setColorAt(i, _colorA);
    }
    if (conf.instanceColor) conf.instanceColor.needsUpdate = true;
    conf.visible = false;
    this.dioramaRoot.add(conf);
    this.confettiMesh = conf;

    // Glossy 3D rising bubbles pool for ocean/underwater scenes
    if (this.episode.code === '3') {
      const bubGeo = new THREE.SphereGeometry(0.14, 10, 8);
      const bubMat = new THREE.MeshBasicMaterial({
        color: '#bae6fd',
        transparent: true,
        opacity: 0.65,
      });
      const bub = new THREE.InstancedMesh(bubGeo, bubMat, 28);
      bub.visible = false;
      this.dioramaRoot.add(bub);
      this.bubblesMesh = bub;
    }
  }

  // ==================== EPISODE 2: CASA NA ÁRVORE 3D ====================

  private buildTreehouseDiorama(maxAniso: number) {
    this.scene.background = new THREE.Color('#7dd3fc');
    this.scene.fog = new THREE.Fog('#93d5f7', 18, 48);
    this.hemiLight.color.set('#bae6fd');
    this.hemiLight.groundColor.set('#3f6212');
    this.hemiLight.intensity = 0.9;
    this.keyLight.color.set('#fff3c4');
    this.keyLight.intensity = 2.0;

    const grassTex = makeGrassTex(maxAniso, '#4c913d');
    const woodTex = makeWoodPlankTex(maxAniso, '#a46434');
    const darkWoodTex = makeWoodPlankTex(maxAniso, '#6b3e1f');
    this.ownedTextures.push(grassTex, woodTex, darkWoodTex);

    // Natural forest meadow mound extending wide
    const ground = new THREE.Mesh(
      new THREE.CylinderGeometry(16, 17, 1.4, 32),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.92, metalness: 0.0 })
    );
    ground.position.y = -0.7;
    ground.receiveShadow = true;
    this.dioramaRoot.add(ground);

    // Distant pine tree ring (InstancedMesh)
    const pineGeo = new THREE.ConeGeometry(1.1, 3.8, 7);
    const pineMat = new THREE.MeshStandardMaterial({ color: '#2e6f31', roughness: 0.88 });
    const pines = new THREE.InstancedMesh(pineGeo, pineMat, 18);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = 8.6 + (i % 3) * 1.4;
      const sc = 0.75 + (i % 4) * 0.16;
      _dummy.position.set(Math.cos(a) * r, 1.6 * sc, Math.sin(a) * r);
      _dummy.scale.setScalar(sc);
      _dummy.rotation.y = a;
      _dummy.updateMatrix();
      pines.setMatrixAt(i, _dummy.matrix);
    }
    pines.computeBoundingSphere();
    this.dioramaRoot.add(pines);

    // Hero Giant Oak Tree
    const barkMat = new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.95 });
    const treeGroup = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.45, 7.6, 12), barkMat);
    trunk.position.y = 3.8;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    treeGroup.add(trunk);

    // Spreading roots grounded into grass
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const root = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.2, 8), barkMat);
      root.position.set(Math.cos(a) * 1.25, 0.45, Math.sin(a) * 1.25);
      root.rotation.z = Math.cos(a) * 0.95;
      root.rotation.x = -Math.sin(a) * 0.95;
      treeGroup.add(root);
    }

    // Lush layered foliage canopy
    const leafMatA = new THREE.MeshStandardMaterial({ color: '#2f853c', roughness: 0.85 });
    const leafMatB = new THREE.MeshStandardMaterial({ color: '#4caf50', roughness: 0.82 });
    const canopyCoords: Array<[number, number, number, number]> = [
      [0, 7.4, 0, 2.5],
      [-2.1, 6.7, 0.5, 1.8],
      [2.1, 6.8, -0.4, 1.9],
      [0.3, 6.5, -1.8, 1.7],
      [-0.8, 8.2, -0.6, 1.7],
      [1.0, 8.1, 0.7, 1.6],
    ];
    canopyCoords.forEach(([x, y, z, r], i) => {
      const ball = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), i % 2 === 0 ? leafMatA : leafMatB);
      ball.position.set(x, y, z);
      ball.castShadow = true;
      treeGroup.add(ball);
    });
    this.dioramaRoot.add(treeGroup);

    // Act I: BAD wobbly crooked plank platform (error!)
    const badDeckGroup = new THREE.Group();
    const badPlank = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.24, 3.0),
      new THREE.MeshStandardMaterial({ map: darkWoodTex, roughness: 0.86 })
    );
    badPlank.position.set(0, 3.2, 1.3);
    badDeckGroup.add(badPlank);
    // Red warning X
    const errMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
    const err1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.24, 0.14), errMat);
    err1.rotation.z = Math.PI / 4;
    err1.position.set(0, 4.1, 2.9);
    const err2 = err1.clone();
    err2.rotation.z = -Math.PI / 4;
    badDeckGroup.add(err1, err2);
    this.dioramaRoot.add(badDeckGroup);

    // Act II: Steel collar brackets + X-diagonal struts + sturdy wood deck
    const steelMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.82, roughness: 0.3 });
    const strutGroup = new THREE.Group();
    const collar = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.14, 10, 20), steelMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 2.05;
    strutGroup.add(collar);
    for (const sx of [-1.25, 1.25]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.25, 0.22), new THREE.MeshStandardMaterial({ map: darkWoodTex, roughness: 0.78 }));
      beam.position.set(sx * 0.7, 2.55, 0.9);
      beam.rotation.z = sx > 0 ? -0.58 : 0.58;
      beam.rotation.x = 0.35;
      beam.castShadow = true;
      strutGroup.add(beam);
    }
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.28, 3.8),
      new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.75 })
    );
    deck.position.set(0, 3.25, 0.5);
    deck.castShadow = true;
    deck.receiveShadow = true;
    strutGroup.add(deck);
    // Wooden deck railing posts
    for (const rx of [-2.15, -1.05, 1.05, 2.15]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.75, 0.14), new THREE.MeshStandardMaterial({ map: darkWoodTex, roughness: 0.8 }));
      post.position.set(rx, 3.75, 2.25);
      strutGroup.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.12, 0.14), new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.76 }));
    rail.position.set(0, 4.12, 2.25);
    strutGroup.add(rail);
    this.dioramaRoot.add(strutGroup);

    // Act III: Walls with panoramic glass windows
    const wallGroup = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.76 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: '#bae6fd', roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.52 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.1, 0.18), wallMat);
    backWall.position.set(0, 4.44, -1.1);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.1, 2.4), wallMat);
    leftWall.position.set(-1.82, 4.44, 0.05);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.1, 2.4), wallMat);
    rightWall.position.set(1.82, 4.44, 0.05);
    const frontLeft = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.1, 0.18), wallMat);
    frontLeft.position.set(-1.35, 4.44, 1.2);
    const frontRight = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.1, 0.18), wallMat);
    frontRight.position.set(1.35, 4.44, 1.2);
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 0.1), glassMat);
    winFrame.position.set(-1.84, 4.55, 0.1);
    winFrame.rotation.y = Math.PI / 2;
    const winR = winFrame.clone();
    winR.position.x = 1.84;
    // Door arch frame
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.45, 0.2), new THREE.MeshStandardMaterial({ map: darkWoodTex, roughness: 0.8 }));
    lintel.position.set(0, 5.26, 1.2);
    wallGroup.add(backWall, leftWall, rightWall, frontLeft, frontRight, winFrame, winR, lintel);
    this.dioramaRoot.add(wallGroup);

    // Act IV: Dual-slope pitched roof + glowing skylight
    const roofGroup = new THREE.Group();
    const roofMat = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.65, metalness: 0.08 });
    const leftSlope = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.22, 3.3), roofMat);
    leftSlope.position.set(-1.05, 6.08, 0.08);
    leftSlope.rotation.z = 0.56;
    leftSlope.castShadow = true;
    const rightSlope = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.22, 3.3), roofMat);
    rightSlope.position.set(1.05, 6.08, 0.08);
    rightSlope.rotation.z = -0.56;
    rightSlope.castShadow = true;
    const skylight = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.14, 1.1),
      new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#fde047', emissiveIntensity: 0.65, roughness: 0.15 })
    );
    skylight.position.set(0, 6.72, 0.2);
    roofGroup.add(leftSlope, rightSlope, skylight);
    this.dioramaRoot.add(roofGroup);

    // Act IV Error: flat leaky roof
    const flatRoof = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.18, 2.8), new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.7 }));
    flatRoof.position.set(0, 5.58, 0.05);
    this.dioramaRoot.add(flatRoof);

    // Act V: Sturdy stair ladder + warm fairy lantern string lights
    const stairGroup = new THREE.Group();
    for (const sx of [-0.45, 0.45]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.85, 0.18), new THREE.MeshStandardMaterial({ map: darkWoodTex, roughness: 0.78 }));
      side.position.set(2.35 + sx, 1.65, 2.1);
      side.rotation.x = -0.35;
      side.rotation.z = 0.22;
      stairGroup.add(side);
    }
    for (let s = 0; s < 8; s++) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.1, 0.24), new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.74 }));
      const k = s / 7;
      rung.position.set(2.65 - k * 0.6, 0.35 + k * 2.85, 2.7 - k * 1.15);
      stairGroup.add(rung);
    }
    // Glowing warm lanterns along balcony
    for (let i = 0; i < 5; i++) {
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 10),
        new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: 1.5, roughness: 0.2 })
      );
      lamp.position.set(-1.8 + i * 0.9, 4.95 - Math.abs(i - 2) * 0.06, 2.25);
      stairGroup.add(lamp);
    }
    const warmLight = new THREE.PointLight('#fbbf24', 1.6, 8);
    warmLight.position.set(0, 4.8, 2.0);
    stairGroup.add(warmLight);
    this.dioramaRoot.add(stairGroup);

    // Act VI: Zip-line cable + golden celebration banner
    const zipGroup = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 2.4, 8), new THREE.MeshStandardMaterial({ map: darkWoodTex, roughness: 0.85 }));
    pole.position.set(-5.2, 1.2, 2.5);
    zipGroup.add(pole);
    const cableCurve = new THREE.LineCurve3(new THREE.Vector3(-1.8, 4.0, 2.0), new THREE.Vector3(-5.2, 2.2, 2.5));
    const cable = new THREE.Mesh(
      new THREE.TubeGeometry(cableCurve, 6, 0.035, 6, false),
      steelMat
    );
    zipGroup.add(cable);
    this.dioramaRoot.add(zipGroup);

    // Round Chibi 3D Toon Characters with 2D-style ink outlines!
    const kael = new ToonCharacter3D('kael', 2.48);
    kael.root.position.set(-2.1, 0, 3.0);
    this.dioramaRoot.add(kael.root);

    const mira = new ToonCharacter3D('mira', 2.38);
    mira.root.position.set(2.0, 0, 3.1);
    this.dioramaRoot.add(mira.root);

    this.sprites = { kael, mira };
    this.animatedRefs = { badDeckGroup, strutGroup, wallGroup, roofGroup, flatRoof, stairGroup, zipGroup };
  }

  // ==================== EPISODE 3: 3 SEGREDOS DO OCEANO & CÉU ====================

  private buildOceanCuriosityDiorama(maxAniso: number) {
    this.scene.background = new THREE.Color('#38bdf8');
    this.scene.fog = new THREE.Fog('#5dc5f8', 18, 52);
    this.hemiLight.color.set('#e0f2fe');
    this.hemiLight.groundColor.set('#0284c7');
    this.hemiLight.intensity = 0.95;

    const grassTex = makeGrassTex(maxAniso, '#52a347');
    this.ownedTextures.push(grassTex);

    // Cutaway coastal mountain + sandy beach + deep ocean block
    const oceanMat = new THREE.MeshPhysicalMaterial({
      color: '#0284c7',
      roughness: 0.14,
      metalness: 0.1,
      transparent: true,
      opacity: 0.8,
    });
    const sea = new THREE.Mesh(new THREE.BoxGeometry(16, 4.2, 10), oceanMat);
    sea.position.set(2.4, -2.2, 0);
    this.dioramaRoot.add(sea);

    const mountain = new THREE.Mesh(
      new THREE.ConeGeometry(4.8, 5.6, 8),
      new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.92 })
    );
    mountain.position.set(-4.0, 2.2, -1.2);
    mountain.castShadow = true;
    this.dioramaRoot.add(mountain);

    const snowCap = new THREE.Mesh(
      new THREE.ConeGeometry(1.7, 2.0, 8),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.65 })
    );
    snowCap.position.set(-4.0, 4.1, -1.2);
    this.dioramaRoot.add(snowCap);

    const island = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 1.4, 7.6),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.9 })
    );
    island.position.set(-3.4, -0.5, 0.8);
    island.receiveShadow = true;
    this.dioramaRoot.add(island);

    // Act I: Sunlight Beam + Crystal Prism + Rainbow Dispersion Shafts!
    const prismGroup = new THREE.Group();
    const prism = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 0.7, 3),
      new THREE.MeshPhysicalMaterial({
        color: '#e0f2fe',
        roughness: 0.05,
        metalness: 0.1,
        transparent: true,
        opacity: 0.78,
      })
    );
    prism.position.set(0, 3.6, 0.6);
    prism.rotation.z = Math.PI / 2;
    prismGroup.add(prism);

    const sunBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.28, 4.5, 10),
      new THREE.MeshBasicMaterial({ color: '#fef9c3', transparent: true, opacity: 0.85 })
    );
    sunBeam.position.set(-2.3, 4.8, 0.6);
    sunBeam.rotation.z = 1.05;
    prismGroup.add(sunBeam);

    const rainbowColors = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#38bdf8', '#6366f1', '#a855f7'];
    rainbowColors.forEach((hex, idx) => {
      const ray = new THREE.Mesh(
        new THREE.BoxGeometry(5.6, 0.16, 0.16),
        new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.9 })
      );
      const spread = (idx - 3) * 0.12;
      ray.position.set(2.5, 3.55 + spread * 4.2, 0.6);
      ray.rotation.z = spread;
      prismGroup.add(ray);
    });
    this.dioramaRoot.add(prismGroup);

    // Act II: Mineral salt crystal droplets rolling down river + fluffy evaporating cloud
    const saltDrops: THREE.Mesh[] = [];
    const saltGeo = new THREE.OctahedronGeometry(0.22, 0);
    const saltMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: '#e0f2fe', emissiveIntensity: 0.5, roughness: 0.2 });
    for (let i = 0; i < 12; i++) {
      const drop = new THREE.Mesh(saltGeo, saltMat);
      this.dioramaRoot.add(drop);
      saltDrops.push(drop);
    }

    const cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 });
    for (const [cx, cy, cz, cr] of [[-0.6, 0, 0, 0.85], [0.4, 0.2, 0.1, 1.05], [1.3, -0.05, -0.1, 0.8]] as const) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(cr, 12, 10), cloudMat);
      puff.position.set(cx, cy, cz);
      cloudGroup.add(puff);
    }
    cloudGroup.position.set(2.6, 5.2, -0.4);
    this.dioramaRoot.add(cloudGroup);

    // Act III: Deep Sea Bathysphere Submarine + Bioluminescent Anglerfish + Bubbles
    const deepGroup = new THREE.Group();
    const subBody = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.85, 1.8, 10, 16),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.32, metalness: 0.45 })
    );
    subBody.rotation.z = Math.PI / 2;
    const subGlass = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 14, 12),
      new THREE.MeshStandardMaterial({ color: '#7dd3fc', emissive: '#0284c7', emissiveIntensity: 0.55, roughness: 0.08 })
    );
    subGlass.position.set(1.1, 0.1, 0);
    const subFin = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.75, 0.18),
      new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.45 })
    );
    subFin.position.set(-1.35, 0.5, 0);
    const subLight = new THREE.PointLight('#38bdf8', 2.4, 10);
    subLight.position.set(1.8, 0, 0.5);
    deepGroup.add(subBody, subGlass, subFin, subLight);
    deepGroup.position.set(-0.4, -2.1, 1.6);
    this.dioramaRoot.add(deepGroup);

    const angler = new THREE.Group();
    const fishBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 12, 10),
      new THREE.MeshStandardMaterial({ color: '#312e81', roughness: 0.65 })
    );
    const fishGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 10),
      new THREE.MeshBasicMaterial({ color: '#67e8f9' })
    );
    fishGlow.position.set(-0.7, 0.75, 0);
    const fishLight = new THREE.PointLight('#22d3ee', 2.2, 6);
    fishLight.position.set(-0.7, 0.75, 0);
    angler.add(fishBody, fishGlow, fishLight);
    angler.position.set(2.5, -2.0, 2.0);
    this.dioramaRoot.add(angler);

    // Round Chibi 3D Toon Explorer Characters
    const prof = new ToonCharacter3D('prof', 2.48);
    prof.root.position.set(-2.3, 0.2, 3.0);
    this.dioramaRoot.add(prof.root);

    const mira = new ToonCharacter3D('mira', 2.38);
    mira.root.position.set(-0.4, 0.2, 3.2);
    this.dioramaRoot.add(mira.root);

    this.sprites = { prof, mira };
    this.animatedRefs = { prismGroup, saltDrops, cloudGroup, deepGroup, angler, sea };
  }

  // ==================== EPISODE 4: O MISTÉRIO DA ILHA RELÓGIO ====================

  private buildClockIslandDiorama(maxAniso: number) {
    this.scene.background = new THREE.Color('#1e1b4b');
    this.scene.fog = new THREE.Fog('#252059', 16, 46);
    this.hemiLight.color.set('#a5b4fc');
    this.hemiLight.groundColor.set('#312e81');
    this.hemiLight.intensity = 0.75;
    this.keyLight.color.set('#fde68a');
    this.keyLight.intensity = 1.6;

    const cobbleTex = makeCobbleTex(maxAniso);
    const clockTex = makeClockFaceTex(maxAniso);
    this.ownedTextures.push(cobbleTex, clockTex);

    // Circular cobblestone plaza
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(9.5, 10.2, 1.2, 28),
      new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.85, metalness: 0.08 })
    );
    plaza.position.y = -0.6;
    plaza.receiveShadow = true;
    this.dioramaRoot.add(plaza);

    // Starfield (InstancedMesh)
    const starGeo = new THREE.OctahedronGeometry(0.11, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });
    const stars = new THREE.InstancedMesh(starGeo, starMat, 70);
    for (let i = 0; i < 70; i++) {
      const a = (i * 1.7) % (Math.PI * 2);
      const r = 9 + (i % 7) * 1.8;
      _dummy.position.set(Math.cos(a) * r, 4.5 + (i % 9) * 1.4, Math.sin(a) * r - 4);
      _dummy.scale.setScalar(0.5 + (i % 3) * 0.45);
      _dummy.updateMatrix();
      stars.setMatrixAt(i, _dummy.matrix);
    }
    stars.computeBoundingSphere();
    this.dioramaRoot.add(stars);

    // Grand Clock Tower
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.88 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', metalness: 0.85, roughness: 0.25 });
    const tower = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.8, 3.8), stoneMat);
    base.position.y = 1.4;
    base.castShadow = true;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(3.1, 4.8, 3.1), stoneMat);
    shaft.position.y = 5.2;
    shaft.castShadow = true;
    const spire = new THREE.Mesh(
      new THREE.ConeGeometry(2.55, 3.4, 4),
      new THREE.MeshStandardMaterial({ color: '#312e81', roughness: 0.55, metalness: 0.2 })
    );
    spire.position.y = 9.2;
    spire.rotation.y = Math.PI / 4;

    const dial = new THREE.Mesh(
      new THREE.CircleGeometry(1.28, 32),
      new THREE.MeshStandardMaterial({ map: clockTex, emissive: '#fde68a', emissiveMap: clockTex, emissiveIntensity: 0.35 })
    );
    dial.position.set(0, 6.2, 1.58);

    // Clock hands pivoted cleanly from center!
    const hourHand = new THREE.Group();
    hourHand.position.set(0, 6.2, 1.63);
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.06), brassMat);
    hBar.position.y = 0.34;
    hourHand.add(hBar);

    const minuteHand = new THREE.Group();
    minuteHand.position.set(0, 6.2, 1.66);
    const mBar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.02, 0.06), brassMat);
    mBar.position.y = 0.48;
    minuteHand.add(mBar);

    // Giant interlocking brass gears on sides
    const gearL = createBrassGear(1.35, 10, 0.24, brassMat);
    gearL.position.set(-2.35, 4.2, 0.4);
    const gearR = createBrassGear(1.05, 8, 0.24, brassMat);
    gearR.position.set(2.2, 3.6, 0.5);

    tower.add(base, shaft, spire, dial, hourHand, minuteHand, gearL, gearR);
    tower.position.set(0, 0, -2.5);
    this.dioramaRoot.add(tower);

    // Ancient stone arch doorway + golden portal beam (opens in Act IV-V!)
    const portalBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.0, 1.5, 13, 20, 1, true),
      new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.48, side: THREE.DoubleSide })
    );
    portalBeam.position.set(0, 6.5, -0.5);
    const portalGlow = new THREE.PointLight('#fbbf24', 0, 14);
    portalGlow.position.set(0, 2.2, -0.2);
    this.dioramaRoot.add(portalBeam, portalGlow);

    // Floating lanterns
    const lanterns: THREE.Mesh[] = [];
    const lanternMat = new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#f97316', emissiveIntensity: 1.6 });
    for (let i = 0; i < 8; i++) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.34, 8), lanternMat);
      const a = (i / 8) * Math.PI * 2;
      l.position.set(Math.cos(a) * 4.4, 2.6 + (i % 3) * 0.8, Math.sin(a) * 3.8);
      this.dioramaRoot.add(l);
      lanterns.push(l);
    }

    // Round Chibi 3D Toon Hero & El Gato
    const kael = new ToonCharacter3D('kael', 2.48);
    kael.root.position.set(-1.5, 0, 2.8);
    this.dioramaRoot.add(kael.root);

    const elgato = new ToonCharacter3D('elgato', 2.35);
    elgato.root.position.set(1.8, 0, 2.5);
    this.dioramaRoot.add(elgato.root);

    this.sprites = { kael, elgato };
    this.animatedRefs = { hourHand, minuteHand, gearL, gearR, portalBeam, portalGlow, lanterns };
  }

  // ==================== EPISODE 5: BUNKER SUBTERRÂNEO SECRETO ====================

  private buildBunkerDiorama(maxAniso: number) {
    this.scene.background = new THREE.Color('#7dd3fc');
    this.scene.fog = new THREE.Fog('#9fd7fa', 18, 48);
    this.hemiLight.color.set('#e0f2fe');
    this.hemiLight.groundColor.set('#4a3728');
    this.hemiLight.intensity = 0.88;
    this.keyLight.color.set('#fff5d6');
    this.keyLight.intensity = 1.9;

    const grassTex = makeGrassTex(maxAniso, '#4f943c');
    const soilTex = makeSoilStrataTex(maxAniso);
    const woodTex = makeWoodPlankTex(maxAniso, '#a46b3b');
    this.ownedTextures.push(grassTex, soilTex, woodTex);

    // Cutaway Earth Block (front face open like viral cross-section Shorts!)
    const soilMat = new THREE.MeshStandardMaterial({ map: soilTex, roughness: 0.94 });
    const leftEarth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.4, 4.4), soilMat);
    leftEarth.position.set(-4.1, -2.2, 0);
    const rightEarth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.4, 4.4), soilMat);
    rightEarth.position.set(4.1, -2.2, 0);
    const backEarth = new THREE.Mesh(new THREE.BoxGeometry(5.2, 4.4, 0.9), soilMat);
    backEarth.position.set(0, -2.2, -1.75);
    const bottomEarth = new THREE.Mesh(new THREE.BoxGeometry(11.4, 1.0, 4.4), soilMat);
    bottomEarth.position.set(0, -4.9, 0);
    this.dioramaRoot.add(leftEarth, rightEarth, backEarth, bottomEarth);

    // Lush lawn top surface (left & right around secret hatch opening)
    const lawnMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.9 });
    const lawnL = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.3, 4.6), lawnMat);
    lawnL.position.set(-3.15, 0.08, 0);
    lawnL.receiveShadow = true;
    const lawnR = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.3, 4.6), lawnMat);
    lawnR.position.set(3.25, 0.08, 0);
    lawnR.receiveShadow = true;
    this.dioramaRoot.add(lawnL, lawnR);

    // Act I: Obvious Metal Hatch Error vs Camouflaged Grass Trapdoor
    const badHatch = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.16, 1.75),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.85, roughness: 0.2 })
    );
    badHatch.position.set(0.1, 0.22, 0.2);
    this.dioramaRoot.add(badHatch);

    const grassTrapdoor = new THREE.Group();
    grassTrapdoor.position.set(-0.75, 0.18, 0.2);
    const trapMesh = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.18, 1.8), lawnMat);
    trapMesh.position.set(0.86, 0, 0);
    grassTrapdoor.add(trapMesh);
    this.dioramaRoot.add(grassTrapdoor);

    // Act II: Flooding Mud Error vs Concrete Shell + Gravel Drain
    const floodWater = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 2.2, 3.2),
      new THREE.MeshStandardMaterial({ color: '#854d0e', transparent: true, opacity: 0.78, roughness: 0.25 })
    );
    floodWater.position.set(0, -3.1, 0.3);
    this.dioramaRoot.add(floodWater);

    const concreteBox = new THREE.Group();
    const concMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.8 });
    const cLeft = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.4, 3.6), concMat);
    cLeft.position.set(-2.4, -2.1, -0.05);
    const cRight = cLeft.clone();
    cRight.position.x = 2.4;
    const cFloor = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.3, 3.6), concMat);
    cFloor.position.set(0, -3.85, -0.05);
    const gravel = new THREE.Mesh(
      new THREE.BoxGeometry(5.0, 0.45, 3.4),
      new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.96 })
    );
    gravel.position.set(0, -4.22, -0.05);
    concreteBox.add(cLeft, cRight, cFloor, gravel);
    this.dioramaRoot.add(concreteBox);

    // Act III: Air ventilation pipe hidden inside surface boulder
    const ventGroup = new THREE.Group();
    const pipeMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', metalness: 0.45, roughness: 0.35 });
    const ventPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 2.8, 12), pipeMat);
    ventPipe.position.set(2.85, -0.6, -0.6);
    const boulder = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.75, 0),
      new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.92 })
    );
    boulder.position.set(2.85, 0.65, -0.6);
    ventGroup.add(ventPipe, boulder);
    this.dioramaRoot.add(ventGroup);

    // Act IV: Steel vertical access ladder
    const ladderGroup = new THREE.Group();
    const railMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.78, roughness: 0.32 });
    const l1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.9, 0.1), railMat);
    l1.position.set(-0.35, -1.8, -0.8);
    const l2 = l1.clone();
    l2.position.x = 0.35;
    ladderGroup.add(l1, l2);
    for (let r = 0; r < 9; r++) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.08, 0.08), railMat);
      rung.position.set(0, -3.5 + r * 0.42, -0.8);
      ladderGroup.add(rung);
    }
    this.dioramaRoot.add(ladderGroup);

    // Act V: Cozy Interior (Wood floor, gamer PC desk, bed, warm amber lamp)
    const interiorGroup = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.16, 3.3), new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.7 }));
    floor.position.set(0, -3.65, 0);
    // Cozy Bed
    const bedBase = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.4, 1.0), new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.8 }));
    bedBase.position.set(-1.45, -3.38, -0.65);
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.25, 0.92), new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.85 }));
    mattress.position.set(-1.45, -3.12, -0.65);
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.75), new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.9 }));
    pillow.position.set(-1.92, -2.96, -0.65);
    // Gamer Desk + Glowing Cyan Monitor
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.75, 0.78), new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45 }));
    desk.position.set(1.45, -3.22, -0.78);
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.52, 0.08),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#06b6d4', emissiveIntensity: 1.3 })
    );
    screen.position.set(1.45, -2.52, -0.95);
    const roomLamp = new THREE.PointLight('#fbbf24', 2.4, 8);
    roomLamp.position.set(0, -1.2, 0.4);
    const lampBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 10),
      new THREE.MeshBasicMaterial({ color: '#fef08a' })
    );
    lampBulb.position.set(0, -0.75, 0);
    interiorGroup.add(floor, bedBase, mattress, pillow, desk, screen, roomLamp, lampBulb);
    this.dioramaRoot.add(interiorGroup);

    // Act VI: Retractable Brass Periscope popping above lawn!
    const periscope = new THREE.Group();
    const brassMat = new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.8, roughness: 0.25 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 10), brassMat);
    shaft.position.y = 1.1;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.26, 0.26), brassMat);
    head.position.set(0.16, 2.15, 0);
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.1, 10),
      new THREE.MeshBasicMaterial({ color: '#38bdf8' })
    );
    lens.position.set(0.4, 2.15, 0);
    lens.rotation.y = Math.PI / 2;
    periscope.add(shaft, head, lens);
    periscope.position.set(-1.6, -1.5, -0.2);
    this.dioramaRoot.add(periscope);

    // Round Chibi 3D Toon Builders
    const kael = new ToonCharacter3D('kael', 2.25);
    kael.root.position.set(-2.3, 0.22, 1.3);
    this.dioramaRoot.add(kael.root);

    const mira = new ToonCharacter3D('mira', 2.18);
    mira.root.position.set(2.2, 0.22, 1.4);
    this.dioramaRoot.add(mira.root);

    this.sprites = { kael, mira };
    this.animatedRefs = { badHatch, grassTrapdoor, floodWater, concreteBox, ventGroup, ladderGroup, interiorGroup, periscope };
  }

  // ==================== FRAME-BY-FRAME ANIMATION ====================

  private updateScene(t: number) {
    const cue = this.getCurrentCue(t);
    const activeChar: ToonCharId | null = cue.speaker && cue.speaker !== 'narrator' ? cue.speaker : null;

    // Trigger juicy emotional punch/shake & lighting flash whenever a new cue lands!
    if (cue.id !== this.lastCueVisualId) {
      this.lastCueVisualId = cue.id;
      const kind = cue.badge?.kind;
      if (kind === 'error') {
        this.shakeIntensity = 0.28;
        this.emotionFlash = 0.34;
        this.emotionFlashColor = '#ef4444';
      } else if (kind === 'twist') {
        this.shakeIntensity = 0.24;
        this.emotionFlash = 0.36;
        this.emotionFlashColor = '#a855f7';
      } else if (kind === 'hook') {
        this.shakeIntensity = 0.16;
        this.emotionFlash = 0.24;
        this.emotionFlashColor = '#f97316';
      } else if (kind === 'win') {
        this.shakeIntensity = 0.12;
        this.emotionFlash = 0.28;
        this.emotionFlashColor = '#fde047';
      }
      if (activeChar && this.sprites[activeChar]) {
        this.sprites[activeChar].triggerPop(0.2);
      } else {
        Object.values(this.sprites).forEach((s) => s.triggerPop(0.12));
      }
    }

    // Decay screen shake & emotional lighting tint
    this.shakeIntensity = Math.max(0, this.shakeIntensity - 0.018);
    this.emotionFlash = Math.max(0, this.emotionFlash - 0.022);
    _colorA.set(this.emotionFlashColor);
    this.keyLight.color.copy(this.baseKeyColor).lerp(_colorA, this.emotionFlash * 0.55);
    this.rimLight.color.set(this.emotionFlash > 0.08 ? this.emotionFlashColor : '#93c5fd');

    // Sync lip-sync strictly to real character audio (or gentle animated mouth when muted during playback)
    const speakingChar: ToonCharId | null = !this.isPlaying
      ? null
      : this.isMuted
      ? activeChar
      : this.audio.isCurrentlySpeaking()
      ? activeChar
      : null;
    const speechLevel = this.isPlaying ? (this.isMuted ? 0.45 + 0.35 * Math.abs(Math.sin(t * 14)) : this.audio.getSpeechLevel(t)) : 0;

    if (this.episode.code === '2') this.animateTreehouse(t, speakingChar, speechLevel);
    else if (this.episode.code === '3') this.animateOceanCuriosity(t, speakingChar, speechLevel);
    else if (this.episode.code === '4') this.animateClockIsland(t, speakingChar, speechLevel);
    else this.animateBunker(t, speakingChar, speechLevel);

    // Apply snappy emotional camera shake on top of scene choreography
    if (this.shakeIntensity > 0.005) {
      this.camera.position.x += Math.sin(t * 58) * this.shakeIntensity;
      this.camera.position.y += Math.cos(t * 47) * this.shakeIntensity * 0.7;
    }

    // Celebration confetti in final act of episodes 2, 4, 5!
    if (this.confettiMesh) {
      const celebrate =
        (this.episode.code === '2' && t >= 44.5) ||
        (this.episode.code === '4' && t >= 46.5) ||
        (this.episode.code === '5' && t >= 45.0);
      this.confettiMesh.visible = celebrate;
      if (celebrate) {
        const yBase = this.episode.code === '2' ? 6.8 : this.episode.code === '5' ? 1.8 : 6.2;
        for (let i = 0; i < 42; i++) {
          const p = (t * 0.45 + i / 42) % 1;
          const ang = i * 2.39 + t * 0.6;
          const rad = 1.4 + (i % 6) * 0.65;
          _dummy.position.set(
            Math.cos(ang) * rad,
            yBase - p * 6.5,
            Math.sin(ang) * rad + (this.episode.code === '2' ? 1.6 : 1.0)
          );
          _dummy.rotation.set(t * 3 + i, t * 2.2 + i, i * 0.4);
          _dummy.scale.setScalar(1.0);
          _dummy.updateMatrix();
          this.confettiMesh.setMatrixAt(i, _dummy.matrix);
        }
        this.confettiMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // Rising glowing underwater bubbles in episode 3 deep act!
    if (this.bubblesMesh) {
      const deep = this.episode.code === '3' && t >= 35.5;
      this.bubblesMesh.visible = deep;
      if (deep) {
        for (let i = 0; i < 28; i++) {
          const p = (t * 0.35 + i / 28) % 1;
          _dummy.position.set(
            -4.2 + (i % 7) * 1.45 + Math.sin(t * 2 + i) * 0.25,
            -4.4 + p * 6.0,
            1.2 + ((i * 3) % 5) * 0.65
          );
          _dummy.scale.setScalar(0.5 + (i % 4) * 0.28);
          _dummy.rotation.set(0, 0, 0);
          _dummy.updateMatrix();
          this.bubblesMesh.setMatrixAt(i, _dummy.matrix);
        }
        this.bubblesMesh.instanceMatrix.needsUpdate = true;
      }
    }

    Object.values(this.sprites).forEach((s) => s.faceCamera(this.camera));
  }

  private animateTreehouse(t: number, speakingChar: ToonCharId | null, speechLevel: number) {
    const { badDeckGroup, strutGroup, wallGroup, roofGroup, flatRoof, stairGroup, zipGroup } = this.animatedRefs as Record<string, THREE.Object3D>;
    badDeckGroup.visible = t < 8.5;
    if (badDeckGroup.visible) {
      badDeckGroup.rotation.z = Math.sin(t * 9) * 0.14 - invLerp(3.5, 8.2, t) * 0.35;
    }

    strutGroup.visible = t >= 8.5;
    if (strutGroup.visible) strutGroup.scale.setScalar(easeOutBack(invLerp(8.5, 9.5, t)));

    wallGroup.visible = t >= 17.5;
    if (wallGroup.visible) wallGroup.scale.y = Math.max(0.05, easeOutCubic(invLerp(17.5, 19.2, t)));

    flatRoof.visible = t >= 26.5 && t < 31.0;
    roofGroup.visible = t >= 31.0;
    if (roofGroup.visible) roofGroup.position.y = (1 - easeOutBack(invLerp(31.0, 32.0, t))) * 2.5;

    stairGroup.visible = t >= 35.5;
    if (stairGroup.visible) stairGroup.scale.setScalar(easeOutBack(invLerp(35.5, 36.8, t)));

    zipGroup.visible = t >= 44.5;

    // Rounded 3D Toon Characters choreography!
    const kael = this.sprites.kael;
    const mira = this.sprites.mira;
    if (t < 8.5) {
      kael.root.position.set(-2.2, 0, 3.0);
      kael.update({ pose: 'point', emotion: 'alert', speaking: speakingChar === 'kael', speechLevel, flipX: false, time: t, holding: 'hammer' });
      mira.root.position.set(2.1, 0, 3.1);
      mira.update({ pose: 'panic', emotion: 'sweat', speaking: speakingChar === 'mira', speechLevel, flipX: true, time: t });
    } else if (t < 35.5) {
      kael.root.position.set(-2.1, 0, 3.0);
      kael.update({ pose: 'hammer', emotion: 'idea', speaking: speakingChar === 'kael', speechLevel, flipX: false, time: t, holding: 'hammer' });
      mira.root.position.set(2.1, 0, 3.1);
      mira.update({ pose: t > 22 && t < 26.5 ? 'think' : 'point', emotion: t > 26.5 && t < 31 ? 'angry' : 'question', speaking: speakingChar === 'mira', speechLevel, flipX: true, time: t });
    } else if (t < 44.5) {
      kael.root.position.set(2.35, 3.4, 1.5);
      kael.update({ pose: 'wave', emotion: 'sparkle', speaking: speakingChar === 'kael', speechLevel, flipX: false, time: t });
      mira.root.position.set(-2.0, 0, 3.2);
      mira.update({ pose: 'look', emotion: 'sparkle', speaking: speakingChar === 'mira', speechLevel, flipX: false, time: t });
    } else {
      kael.root.position.set(-1.0, 3.4, 2.0);
      kael.update({ pose: 'celebrate', emotion: 'sparkle', speaking: speakingChar === 'kael', speechLevel, flipX: false, time: t });
      mira.root.position.set(1.1, 3.4, 2.0);
      mira.update({ pose: 'celebrate', emotion: 'heart', speaking: speakingChar === 'mira', speechLevel, flipX: true, time: t });
    }

    // Dynamic Shorts camera framing
    if (t < 8.5) {
      _vecB.set(Math.sin(t * 0.4) * 3.2, 4.6, 12.6);
      _vecC.set(0, 3.3, 0.8);
    } else if (t < 26.5) {
      const k = easeInOutCubic(invLerp(8.5, 26.5, t));
      _vecB.set(THREE.MathUtils.lerp(-5.2, 5.2, k), 5.6, 12.2);
      _vecC.set(0, 3.4, 0.4);
    } else if (t < 44.5) {
      const k = easeInOutCubic(invLerp(26.5, 44.5, t));
      _vecB.set(THREE.MathUtils.lerp(5.2, -3.5, k), 6.2, 12.8);
      _vecC.set(0.2, 4.0, 0.8);
    } else {
      const ang = THREE.MathUtils.lerp(-0.4, 0.4, invLerp(44.5, this.episode.duration, t));
      _vecB.set(Math.sin(ang) * 13.0, 5.4, Math.cos(ang) * 13.0);
      _vecC.set(0, 3.8, 0.5);
    }
    this.camera.position.lerp(_vecB, this.isSoftwareGl ? 0.5 : 0.14);
    this.camera.lookAt(_vecC);
  }

  private animateOceanCuriosity(t: number, speakingChar: ToonCharId | null, speechLevel: number) {
    const { prismGroup, saltDrops, cloudGroup, deepGroup, angler } = this.animatedRefs as {
      prismGroup: THREE.Object3D;
      saltDrops: THREE.Mesh[];
      cloudGroup: THREE.Object3D;
      deepGroup: THREE.Object3D;
      angler: THREE.Object3D;
    };

    const underwater = t >= 36.0;
    _colorA.set(underwater ? '#0b1930' : '#38bdf8');
    (this.scene.background as THREE.Color).lerp(_colorA, 0.12);
    if (this.scene.fog) {
      _colorB.set(underwater ? '#0c2340' : '#5dc5f8');
      this.scene.fog.color.lerp(_colorB, 0.12);
    }

    prismGroup.visible = t < 20.0;
    prismGroup.rotation.y = Math.sin(t * 1.4) * 0.12;

    saltDrops.forEach((drop, idx) => {
      drop.visible = t >= 18.0 && t < 38.0;
      const p = (t * 0.42 + idx / saltDrops.length) % 1;
      drop.position.set(-4.2 + p * 7.2, Math.max(-0.5, 3.5 - p * 4.4) + Math.sin(t * 6 + idx) * 0.15, 0.9);
      drop.rotation.x = t * 3 + idx;
    });

    cloudGroup.position.y = 5.1 + Math.sin(t * 1.6) * 0.25;
    deepGroup.visible = t >= 34.0;
    deepGroup.position.y = -2.1 + Math.sin(t * 2.2) * 0.28;
    angler.visible = t >= 36.0;
    angler.position.x = 2.6 + Math.sin(t * 1.5) * 0.6;
    angler.position.y = -1.9 + Math.cos(t * 2.0) * 0.35;

    const prof = this.sprites.prof;
    const mira = this.sprites.mira;
    if (!underwater) {
      prof.root.position.set(-2.3, 0.2, 3.0);
      mira.root.position.set(-0.2, 0.2, 3.2);
      prof.update({ pose: t < 18 ? 'point' : 'think', emotion: 'idea', speaking: speakingChar === 'prof', speechLevel, flipX: false, time: t, holding: 'magnifying' });
      mira.update({ pose: t < 18 ? 'wave' : 'look', emotion: t < 18 ? 'sparkle' : 'question', speaking: speakingChar === 'mira', speechLevel, flipX: true, time: t });
    } else {
      prof.root.position.set(-1.6, -2.6, 4.0);
      mira.root.position.set(1.2, -2.7, 4.2);
      prof.update({ pose: 'dive', emotion: 'alert', speaking: speakingChar === 'prof', speechLevel, flipX: false, time: t });
      mira.update({ pose: 'celebrate', emotion: 'sparkle', speaking: speakingChar === 'mira', speechLevel, flipX: true, time: t });
    }

    if (t < 18.0) {
      _vecB.set(THREE.MathUtils.lerp(-2.5, 2.2, invLerp(0, 18, t)), 4.6, 12.6);
      _vecC.set(0, 2.8, 0.5);
    } else if (t < 36.0) {
      _vecB.set(THREE.MathUtils.lerp(2.2, -1.0, invLerp(18, 36, t)), 4.8, 12.4);
      _vecC.set(0.2, 1.8, 0.5);
    } else {
      const k = easeInOutCubic(invLerp(36, 42, t));
      _vecB.set(Math.sin(t * 0.4) * 2.2, THREE.MathUtils.lerp(4.2, -1.2, k), 11.8);
      _vecC.set(0.6, -2.0, 1.5);
    }
    this.camera.position.lerp(_vecB, this.isSoftwareGl ? 0.5 : 0.12);
    this.camera.lookAt(_vecC);
  }

  private animateClockIsland(t: number, speakingChar: ToonCharId | null, speechLevel: number) {
    const { hourHand, minuteHand, gearL, gearR, portalBeam, portalGlow, lanterns } = this.animatedRefs as {
      hourHand: THREE.Object3D;
      minuteHand: THREE.Object3D;
      gearL: THREE.Object3D;
      gearR: THREE.Object3D;
      portalBeam: THREE.Mesh;
      portalGlow: THREE.PointLight;
      lanterns: THREE.Mesh[];
    };

    const twistProgress = invLerp(35.0, 48.0, t);
    _colorA.set('#1e1b4b');
    _colorB.set('#7c2d12');
    (this.scene.background as THREE.Color).copy(_colorA).lerp(_colorB, twistProgress);
    if (this.scene.fog) {
      this.scene.fog.color.copy(this.scene.background as THREE.Color);
    }

    // Hands freeze at 03:00 until Act IV, then spin dramatically BACKWARDS!
    const rewind = t >= 35.0 ? Math.pow(t - 35.0, 1.45) * 3.8 : 0;
    hourHand.rotation.z = -Math.PI / 2 + rewind * 0.35;
    minuteHand.rotation.z = rewind * 2.1;

    const gearSpeed = t >= 23.0 && t < 35.0 ? 0 : t >= 35.0 ? -2.8 : 0.6;
    gearL.rotation.z += gearSpeed * 0.018;
    gearR.rotation.z -= gearSpeed * 0.022;

    const portalOpen = easeOutCubic(invLerp(38.0, 45.0, t));
    portalBeam.visible = portalOpen > 0.02;
    portalBeam.scale.set(portalOpen, 1, portalOpen);
    portalGlow.intensity = portalOpen * 4.5;

    lanterns.forEach((l, i) => {
      l.position.y = (t < 11.5 ? 2.6 : 2.6 + Math.sin(t * 1.4 + i) * 0.4) + (t >= 35.0 ? (t - 35.0) * 0.25 : 0);
    });

    const kael = this.sprites.kael;
    const elgato = this.sprites.elgato;
    elgato.root.visible = t >= 11.5;

    if (t < 11.5) {
      kael.root.position.set(0, 0, 2.8);
      kael.update({ pose: 'look', emotion: 'question', speaking: speakingChar === 'kael', speechLevel, flipX: false, time: t, holding: 'lantern' });
    } else if (t < 35.0) {
      kael.root.position.set(-1.5, 0, 2.8);
      elgato.root.position.set(1.6, 0, 2.6);
      kael.update({ pose: 'think', emotion: t >= 23 ? 'alert' : 'none', speaking: speakingChar === 'kael', speechLevel, flipX: false, time: t });
      elgato.update({ pose: 'point', emotion: 'idea', speaking: speakingChar === 'elgato', speechLevel, flipX: true, time: t, holding: 'gear' });
    } else {
      kael.root.position.set(-1.7, 0, 2.8);
      elgato.root.position.set(1.7, 0, 2.8);
      kael.update({ pose: 'celebrate', emotion: 'sparkle', speaking: speakingChar === 'kael', speechLevel, flipX: false, time: t });
      elgato.update({ pose: 'celebrate', emotion: 'sparkle', speaking: speakingChar === 'elgato', speechLevel, flipX: true, time: t, holding: 'gear' });
    }

    const ang = THREE.MathUtils.lerp(-0.45, 0.45, invLerp(0, this.episode.duration, t));
    _vecB.set(Math.sin(ang) * 10.5, t < 23 ? 3.8 : 5.4, Math.cos(ang) * 13.0);
    _vecC.set(0, 4.0, -1.5);
    this.camera.position.lerp(_vecB, this.isSoftwareGl ? 0.5 : 0.1);
    this.camera.lookAt(_vecC);
  }

  private animateBunker(t: number, speakingChar: ToonCharId | null, speechLevel: number) {
    const { badHatch, grassTrapdoor, floodWater, concreteBox, ventGroup, ladderGroup, interiorGroup, periscope } =
      this.animatedRefs as Record<string, THREE.Object3D>;

    badHatch.visible = t < 9.0;
    grassTrapdoor.visible = t >= 9.0;
    grassTrapdoor.rotation.z = t >= 27.0 && t < 36.0 ? Math.sin(t * 2) * 0.4 + 0.85 : 0.05;

    floodWater.visible = t >= 9.0 && t < 13.5;
    if (floodWater.visible) floodWater.scale.y = 0.2 + invLerp(9.0, 12.8, t) * 0.9;

    concreteBox.visible = t >= 13.5;
    ventGroup.visible = t >= 18.0;
    ladderGroup.visible = t >= 27.0;
    interiorGroup.visible = t >= 36.0;
    if (interiorGroup.visible) interiorGroup.scale.setScalar(easeOutBack(invLerp(36.0, 37.5, t)));

    periscope.visible = t >= 45.0;
    if (periscope.visible) {
      periscope.position.y = THREE.MathUtils.lerp(-2.2, 0.05, easeOutBack(invLerp(45.0, 46.8, t)));
      periscope.rotation.y = Math.sin(t * 2.2) * 0.8;
    }

    const kael = this.sprites.kael;
    const mira = this.sprites.mira;
    if (t < 27.0) {
      kael.root.position.set(-2.3, 0.22, 1.3);
      mira.root.position.set(2.2, 0.22, 1.4);
      kael.update({ pose: t < 9 ? 'point' : 'hammer', emotion: t >= 9 && t < 13.5 ? 'sweat' : 'idea', speaking: speakingChar === 'kael', speechLevel, flipX: false, time: t, holding: 'hammer' });
      mira.update({ pose: t >= 18 && t < 22.5 ? 'panic' : 'think', emotion: t >= 18 && t < 22.5 ? 'alert' : 'question', speaking: speakingChar === 'mira', speechLevel, flipX: true, time: t });
    } else if (t < 36.0) {
      kael.root.position.set(-1.3, -3.55, 1.2);
      mira.root.position.set(1.4, -3.55, 1.2);
      kael.update({ pose: 'hammer', emotion: 'idea', speaking: speakingChar === 'kael', speechLevel, flipX: false, time: t, holding: 'hammer' });
      mira.update({ pose: 'wave', emotion: 'sparkle', speaking: speakingChar === 'mira', speechLevel, flipX: true, time: t });
    } else {
      kael.root.position.set(-0.8, -3.55, 1.2);
      mira.root.position.set(0.8, -3.55, 1.2);
      kael.update({ pose: 'celebrate', emotion: 'sparkle', speaking: speakingChar === 'kael', speechLevel, flipX: false, time: t });
      mira.update({ pose: 'celebrate', emotion: 'heart', speaking: speakingChar === 'mira', speechLevel, flipX: true, time: t });
    }

    if (t < 9.0) {
      _vecB.set(0, 5.2, 11.4);
      _vecC.set(0, -0.4, 0);
    } else if (t < 36.0) {
      const k = easeInOutCubic(invLerp(9, 36, t));
      _vecB.set(THREE.MathUtils.lerp(-2.5, 2.8, k), 1.4, 12.2);
      _vecC.set(0, -1.6, 0);
    } else {
      const ang = THREE.MathUtils.lerp(-0.32, 0.32, invLerp(36, this.episode.duration, t));
      _vecB.set(Math.sin(ang) * 11.6, t >= 45 ? 1.8 : -0.8, 12.0);
      _vecC.set(0, -1.8, 0);
    }
    this.camera.position.lerp(_vecB, this.isSoftwareGl ? 0.5 : 0.14);
    this.camera.lookAt(_vecC);
  }

  private getCurrentAct(t: number): ToonActSpec {
    return (
      this.episode.acts.find((a) => t >= a.start && t < a.end) ||
      this.episode.acts[this.episode.acts.length - 1]
    );
  }

  private getCurrentCue(t: number) {
    return (
      this.episode.cues.find((c) => t >= c.start && t < c.end) ||
      this.episode.cues[this.episode.cues.length - 1]
    );
  }

  private renderFrame() {
    this.renderer.render(this.scene, this.camera);

    const ctx = this.compositeCtx;
    const W = this.outWidth;
    const H = this.outHeight;

    ctx.drawImage(this.renderer.domElement, 0, 0, W, H);

    // Subtle top/bottom vertical vignette for ultra-readable Shorts captions
    const topGrad = ctx.createLinearGradient(0, 0, 0, H * 0.22);
    topGrad.addColorStop(0, 'rgba(9,9,11,0.62)');
    topGrad.addColorStop(1, 'rgba(9,9,11,0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, H * 0.22);

    const botGrad = ctx.createLinearGradient(0, H * 0.72, 0, H);
    botGrad.addColorStop(0, 'rgba(9,9,11,0)');
    botGrad.addColorStop(1, 'rgba(9,9,11,0.78)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, H * 0.72, W, H * 0.28);

    // Top progress bar
    const prog = clamp01(this.currentTime / this.episode.duration);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(20, 18, W - 40, 7);
    const barGrad = ctx.createLinearGradient(20, 0, W - 20, 0);
    barGrad.addColorStop(0, this.episode.accentHex);
    barGrad.addColorStop(1, this.episode.secondaryHex);
    ctx.fillStyle = barGrad;
    ctx.fillRect(20, 18, (W - 40) * prog, 7);

    // Top-left episode pill (Code + Category + Step)
    const act = this.getCurrentAct(this.currentTime);
    ctx.save();
    makeRoundedRectPath(ctx, 22, 38, W - 44, 42, 12);
    ctx.fillStyle = 'rgba(9,9,11,0.78)';
    ctx.fill();
    ctx.strokeStyle = this.episode.accentHex;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = this.episode.accentHex;
    ctx.font = `900 ${Math.round(W * 0.029)}px system-ui, -apple-system, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(`CÓDIGO #${this.episode.code} · TOON 3D · ${this.episode.categoryLabel}`, 38, 59);

    ctx.fillStyle = '#f4f4f5';
    ctx.textAlign = 'right';
    ctx.fillText(act.stepTag, W - 38, 59);
    ctx.restore();

    if (!this.showSubtitles) return;

    const cue = this.getCurrentCue(this.currentTime);
    const popScale = easeOutBack(invLerp(cue.start, cue.start + 0.24, this.currentTime));

    // Punchy Hook / Error / Fix / Twist / Win Stamp
    if (cue.badge) {
      ctx.save();
      ctx.translate(W / 2, H * 0.165);
      ctx.scale(popScale, popScale);
      const kind = cue.badge.kind;
      const bg =
        kind === 'error'
          ? '#dc2626'
          : kind === 'fix'
          ? '#16a34a'
          : kind === 'twist'
          ? '#7c3aed'
          : kind === 'win'
          ? '#eab308'
          : kind === 'hook'
          ? '#ea580c'
          : '#0284c7';
      const fg = kind === 'win' ? '#09090b' : '#ffffff';
      const bw = W * 0.8;
      const bh = cue.badge.detail ? Math.round(W * 0.16) : Math.round(W * 0.11);
      makeRoundedRectPath(ctx, -bw / 2, -bh / 2, bw, bh, 18);
      ctx.fillStyle = bg;
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 18;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(W * 0.056)}px system-ui, -apple-system, sans-serif`;
      ctx.fillText(cue.badge.label, 0, cue.badge.detail ? -bh * 0.18 : 0);
      if (cue.badge.detail) {
        ctx.font = `800 ${Math.round(W * 0.032)}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = kind === 'win' ? '#1e293b' : 'rgba(255,255,255,0.92)';
        ctx.fillText(cue.badge.detail, 0, bh * 0.22);
      }
      ctx.restore();
    }

    // Subtle emotional edge flash on HOOK / ERROR / TWIST / WIN beats!
    if (this.emotionFlash > 0.02) {
      ctx.save();
      ctx.strokeStyle = this.emotionFlashColor;
      ctx.globalAlpha = Math.min(0.45, this.emotionFlash * 0.9);
      ctx.lineWidth = 24;
      ctx.strokeRect(0, 0, W, H);
      ctx.restore();
    }

    // Speaker tag pill above subtitle
    if (cue.speaker) {
      const spLabel =
        cue.speaker === 'kael'
          ? 'KAEL 3D'
          : cue.speaker === 'mira'
          ? 'MIRA 3D'
          : cue.speaker === 'elgato'
          ? 'EL GATO 3D'
          : cue.speaker === 'prof'
          ? 'PROF. 3D'
          : 'NARRADOR';
      ctx.save();
      ctx.font = `900 ${Math.round(W * 0.03)}px system-ui, -apple-system, sans-serif`;
      const tw = ctx.measureText(spLabel).width + 36;
      makeRoundedRectPath(ctx, (W - tw) / 2, H * 0.745, tw, 36, 18);
      ctx.fillStyle = this.episode.accentHex;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#09090b';
      ctx.stroke();
      ctx.fillStyle = '#09090b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(spLabel, W / 2, H * 0.745 + 18);
      ctx.restore();
    }

    // Bold viral Shorts bottom subtitles
    ctx.save();
    ctx.font = `900 ${Math.round(W * 0.062)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = wrapTextLines(ctx, cue.text, W * 0.86);
    const lineH = W * 0.076;
    const baseY = H * 0.86 - ((lines.length - 1) * lineH) / 2;
    lines.forEach((ln, idx) => {
      const ly = baseY + idx * lineH;
      ctx.lineWidth = Math.max(6, Math.round(W * 0.015));
      ctx.strokeStyle = '#09090b';
      ctx.lineJoin = 'round';
      ctx.strokeText(ln, W / 2, ly);
      ctx.fillStyle = cue.badge?.kind === 'error' ? '#fde047' : '#ffffff';
      ctx.fillText(ln, W / 2, ly);
    });
    ctx.restore();
  }

  private scheduleNextFrame() {
    if (this.disposed || !this.isPlaying) return;
    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(() => this.tick(), 80);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick() {
    if (this.disposed || !this.isPlaying) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastTickMs) / 1000);
    this.lastTickMs = now;
    this.currentTime = Math.min(this.episode.duration, this.currentTime + dt);

    const cue = this.getCurrentCue(this.currentTime);
    const cueIdx = this.episode.cues.findIndex((c) => c.id === cue.id);
    this.audio.updatePlayback(this.episode, this.currentTime, cue, cueIdx >= 0 ? cueIdx : 0);
    this.updateScene(this.currentTime);
    this.renderFrame();

    if (this.currentTime >= this.episode.duration) {
      this.isPlaying = false;
      this.audio.stopSpeech();
      if (this.recordingState === 'recording') {
        this.stopRecording(true);
      }
      this.emitTelemetry(true);
      return;
    }

    if (now - this.lastEmitMs > 120) {
      this.emitTelemetry(false);
    }
    this.scheduleNextFrame();
  }

  public async play(fromUserGesture = false) {
    if (this.disposed) return;
    if (fromUserGesture) this.audio.ensureContext();
    if (this.currentTime >= this.episode.duration - 0.1) {
      this.currentTime = 0;
      this.audio.resetCueTracking();
    }
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.lastTickMs = performance.now();
    this.emitTelemetry(true);
    this.scheduleNextFrame();
  }

  public pause() {
    this.isPlaying = false;
    this.audio.stopSpeech();
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
      this.frameId = 0;
    }
    this.emitTelemetry(true);
  }

  public togglePlayPause() {
    if (this.isPlaying) this.pause();
    else void this.play(true);
  }

  public restart() {
    this.currentTime = 0;
    this.audio.resetCueTracking();
    this.updateScene(0);
    this.renderFrame();
    this.isPlaying = false;
    void this.play(true);
  }

  public seek(sec: number) {
    this.currentTime = Math.max(0, Math.min(this.episode.duration, sec));
    this.audio.resetCueTracking();
    this.updateScene(this.currentTime);
    this.renderFrame();
    this.emitTelemetry(true);
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    this.audio.setMuted(muted);
    this.emitTelemetry(true);
  }

  public setShowSubtitles(show: boolean) {
    this.showSubtitles = show;
    this.renderFrame();
    this.emitTelemetry(true);
  }

  public downloadHighResSnapshot() {
    this.renderFrame();
    const url = this.compositeCanvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `toon3d-codigo-${this.episode.code}.png`;
    a.click();
  }

  public requestHighResDownload() {
    if (typeof MediaRecorder === 'undefined' || !this.compositeCanvas.captureStream) {
      this.recordingState = 'unsupported';
      this.emitTelemetry(true);
      return;
    }
    this.stopRecording(false);
    if (this.videoBlobUrl) {
      URL.revokeObjectURL(this.videoBlobUrl);
      this.videoBlobUrl = null;
    }
    this.recordedChunks = [];
    this.pendingDownload = true;

    const canvasStream = this.compositeCanvas.captureStream(30);
    const audioStream = this.audio.getAudioStream();
    const tracks = [...canvasStream.getVideoTracks()];
    if (audioStream) tracks.push(...audioStream.getAudioTracks());
    const combined = new MediaStream(tracks);

    const mimeCandidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const supportedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
    this.videoMimeType = supportedMime || 'video/webm';

    try {
      this.recorder = supportedMime
        ? new MediaRecorder(combined, { mimeType: supportedMime, videoBitsPerSecond: 3_500_000 })
        : new MediaRecorder(combined);
      this.recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) this.recordedChunks.push(ev.data);
      };
      this.recorder.onstop = () => {
        if (this.recordedChunks.length > 0 && this.recordingState === 'recording') {
          const blob = new Blob(this.recordedChunks, { type: this.videoMimeType });
          this.videoBlobUrl = URL.createObjectURL(blob);
          this.recordingState = 'ready';
          if (this.pendingDownload) {
            this.triggerFileDownload();
            this.pendingDownload = false;
          }
          this.emitTelemetry(true);
        }
      };
      this.recordingState = 'recording';
      this.recorder.start(250);
      this.restart();
    } catch {
      this.recordingState = 'unsupported';
      this.pendingDownload = false;
      this.emitTelemetry(true);
    }
  }

  private stopRecording(finalize: boolean) {
    if (this.recorder && this.recorder.state === 'recording') {
      if (!finalize) this.recordingState = 'idle';
      try {
        this.recorder.stop();
      } catch {
        // ignore
      }
    }
  }

  public triggerFileDownload(): boolean {
    if (!this.videoBlobUrl) return false;
    const a = document.createElement('a');
    a.href = this.videoBlobUrl;
    a.download = `firestorm-toon3d-codigo-${this.episode.code}.webm`;
    a.click();
    return true;
  }

  private emitTelemetry(force: boolean) {
    const now = performance.now();
    if (!force && now - this.lastEmitMs < 110) return;
    this.lastEmitMs = now;
    const act = this.getCurrentAct(this.currentTime);
    const prog = Math.round(clamp01(this.currentTime / this.episode.duration) * 100);
    this.onTelemetry({
      code: this.episode.code,
      currentTime: this.currentTime,
      duration: this.episode.duration,
      isPlaying: this.isPlaying,
      isMuted: this.isMuted,
      showSubtitles: this.showSubtitles,
      actIndex: act.id,
      actTitle: act.title,
      phaseLabel: act.stepTag,
      recordingState: this.recordingState,
      recordingProgress: this.recordingState === 'recording' ? prog : 0,
      resolutionLabel: '720×1280 Toon 3D',
      videoBlobUrl: this.videoBlobUrl,
      videoMimeType: this.videoMimeType,
      pendingDownload: this.pendingDownload,
    });
  }

  public dispose() {
    this.disposed = true;
    this.isPlaying = false;
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
      this.frameId = 0;
    }
    this.stopRecording(false);
    if (this.videoBlobUrl) {
      URL.revokeObjectURL(this.videoBlobUrl);
      this.videoBlobUrl = null;
    }
    this.audio.dispose();
    this.clearDiorama();
    this.pmremEnv.dispose();
    this.renderer.dispose();
  }
}
