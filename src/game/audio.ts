import lobbyThemeUrl from '../../02 - Free Fire Lobby_ Electronic Guitar.mp3';
import battleBusThemeUrl from '../../2-02 - Battle Bus.mp3';
import booyahThemeUrl from '../../08 - Free Fire_ Booyah.mp3';
import awmShotUrl from '../../awp-shoot-sound-effect-cs_go_NQCbb6C.mp3';
import reloadShotgunUrl from '../../recarregando-espingarda.mp3';
import { apiUrl } from './network';
import { CharacterId, WeaponId } from './types';

export type FootstepSurface = 'grass' | 'concrete' | 'wood' | 'metal' | 'sand' | 'water';
export type VoicePersona = CharacterId;
export type PlayerVoiceClip =
  | 'pain_1'
  | 'pain_2'
  | 'pain_heavy'
  | 'downed'
  | 'death'
  | 'jump'
  | 'bomb_fly'
  | 'kill_1'
  | 'kill_head'
  | 'booyah'
  | 'reload'
  | 'heal'
  | 'zone_cough'
  | 'squad_help'
  | 'revive_thanks'
  | 'christmas_cheer';

export type AnnouncerLine =
  | 'first_blood'
  | 'double_kill'
  | 'triple_kill'
  | 'quadra_kill'
  | 'penta_kill'
  | 'hexa_kill'
  | 'monster_kill'
  | 'ultra_kill'
  | 'headshot'
  | 'killing_spree'
  | 'rampage'
  | 'dominating'
  | 'unstoppable'
  | 'godlike'
  | 'legendary';

const ANNOUNCER_FILES: Record<AnnouncerLine, string> = {
  first_blood: '/sounds/announcer/first_blood.mp3',
  double_kill: '/sounds/announcer/double_kill.mp3',
  triple_kill: '/sounds/announcer/triple_kill.mp3',
  quadra_kill: '/sounds/announcer/quadra_kill.mp3',
  penta_kill: '/sounds/announcer/penta_kill.mp3',
  hexa_kill: '/sounds/announcer/hexa_kill.mp3',
  monster_kill: '/sounds/announcer/monster_kill.mp3',
  ultra_kill: '/sounds/announcer/ultra_kill.mp3',
  headshot: '/sounds/announcer/headshot.mp3',
  killing_spree: '/sounds/announcer/killing_spree.mp3',
  rampage: '/sounds/announcer/rampage.mp3',
  dominating: '/sounds/announcer/dominating.mp3',
  unstoppable: '/sounds/announcer/unstoppable.mp3',
  godlike: '/sounds/announcer/godlike.mp3',
  legendary: '/sounds/announcer/legendary.mp3',
};

class TacticalAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private awmBuffer: AudioBuffer | null = null;
  private reloadBuffer: AudioBuffer | null = null;
  private elgatoUltBuffer: AudioBuffer | null = null;
  private elgatoUltLoading: Promise<AudioBuffer | null> | null = null;
  private buffersPreloading = false;
  private announcerBuffers = new Map<AnnouncerLine, AudioBuffer>();
  private announcerLoading = new Map<AnnouncerLine, Promise<AudioBuffer | null>>();
  private announcerSource: AudioBufferSourceNode | null = null;
  private announcerHtmlAudio: HTMLAudioElement | null = null;
  private announcerPreloaded = false;
  private lastUiClickAt = 0;
  private currentPersona: VoicePersona = 'kael';
  private playerVoiceBuffers = new Map<string, AudioBuffer>();
  private playerVoiceLoading = new Map<string, Promise<AudioBuffer | null>>();
  private ttsUnavailable = false;
  private ttsCooldownUntil = 0;
  private ttsFetchQueue: Promise<unknown> = Promise.resolve();
  private preloadingPersonas = new Set<VoicePersona>();
  private playerVoiceCachedMiss = new Set<string>();
  private lastVoiceCooldown = new Map<string, number>();
  private activeVoiceStopFn: (() => void) | null = null;
  private activeVoiceUntilCtx = 0;
  private activeVoiceLastEndMs = 0;
  private announcerUntilMs = 0;
  private lastHeartbeatAt = 0;
  private lastWhizAt = 0;
  private lastBotVoiceAt = 0;
  public enabled = true;

  // Start Screen & Lobby Music (02 - Free Fire Lobby_ Electronic Guitar.mp3 loop)
  private lobbyWanted = false;
  private lobbyPlaying = false;
  private lobbyTimerId: number | null = null;
  private lobbyStep = 0;
  private lobbyNextNoteTime = 0;
  private lobbyGain: GainNode | null = null;
  private lobbyDelay: DelayNode | null = null;
  private lobbyThemeAudio: HTMLAudioElement | null = null;
  private christmasWanted = false;
  private christmasPlaying = false;
  private christmasTimerId: number | null = null;
  private christmasStep = 0;
  private christmasNextTime = 0;
  private christmasGain: GainNode | null = null;
  private christmasDelay: DelayNode | null = null;
  private christmasComp: DynamicsCompressorNode | null = null;
  private battleBusWanted = false;
  private battleBusAudio: HTMLAudioElement | null = null;
  private booyahAudio: HTMLAudioElement | null = null;
  private windNode: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  private ensureContext(allowCreate = true): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      if (!allowCreate) return null;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.buildNoiseBuffer();
      void this.preloadSfxBuffers();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private buildNoiseBuffer() {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 1.5;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private async preloadSfxBuffers() {
    if (!this.ctx || this.buffersPreloading) return;
    this.buffersPreloading = true;
    const decodeFromUrl = async (url: string): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        if (!this.ctx) return null;
        return await this.ctx.decodeAudioData(arr);
      } catch {
        return null;
      }
    };
    const [awm, reload] = await Promise.all([
      decodeFromUrl(awmShotUrl),
      decodeFromUrl(reloadShotgunUrl),
    ]);
    if (awm) this.awmBuffer = awm;
    if (reload) this.reloadBuffer = reload;
    void this.preloadAnnouncerSounds();
  }

  private loadAnnouncerLine(line: AnnouncerLine): Promise<AudioBuffer | null> {
    const cached = this.announcerBuffers.get(line);
    if (cached) return Promise.resolve(cached);
    const inFlight = this.announcerLoading.get(line);
    if (inFlight) return inFlight;

    const task = (async () => {
      try {
        const res = await fetch(ANNOUNCER_FILES[line]);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const ctx = this.ctx;
        if (!ctx) return null;
        const decoded = await ctx.decodeAudioData(arr);
        this.announcerBuffers.set(line, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.announcerLoading.delete(line);
      }
    })();

    this.announcerLoading.set(line, task);
    return task;
  }

  private async preloadAnnouncerSounds() {
    if (!this.ctx || this.announcerPreloaded) return;
    this.announcerPreloaded = true;
    const priorityLines: AnnouncerLine[] = [
      'first_blood',
      'double_kill',
      'triple_kill',
      'quadra_kill',
      'penta_kill',
      'hexa_kill',
      'ultra_kill',
      'monster_kill',
      'headshot',
      'killing_spree',
      'rampage',
      'dominating',
      'unstoppable',
      'godlike',
      'legendary',
    ];
    await Promise.all(priorityLines.map((line) => this.loadAnnouncerLine(line)));
  }

  public stopAnnouncer() {
    if (this.announcerSource) {
      try {
        this.announcerSource.stop();
        this.announcerSource.disconnect();
      } catch {
        // ignore if already stopped
      }
      this.announcerSource = null;
    }
    if (this.announcerHtmlAudio) {
      try {
        this.announcerHtmlAudio.pause();
        this.announcerHtmlAudio.currentTime = 0;
      } catch {
        // ignore seek error
      }
      this.announcerHtmlAudio = null;
    }
  }

  public playAnnouncer(line: AnnouncerLine, volume = 0.88) {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    this.stopAnnouncer();
    this.stopActivePlayerVoice();

    const buffer = this.announcerBuffers.get(line);
    if (ctx && buffer) {
      this.announcerUntilMs = performance.now() + buffer.duration * 1000 + 250;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      src.connect(gain).connect(ctx.destination);
      src.onended = () => {
        if (this.announcerSource === src) {
          this.announcerSource = null;
        }
      };
      this.announcerSource = src;
      src.start(ctx.currentTime + 0.03);
      return;
    }

    this.announcerUntilMs = performance.now() + 1900;
    if (ctx) {
      void this.loadAnnouncerLine(line);
    }

    const audio = new Audio(ANNOUNCER_FILES[line]);
    audio.volume = Math.min(1, Math.max(0, volume));
    audio.preload = 'auto';
    this.announcerHtmlAudio = audio;
    audio.onended = () => {
      if (this.announcerHtmlAudio === audio) {
        this.announcerHtmlAudio = null;
      }
      this.announcerUntilMs = Math.min(this.announcerUntilMs, performance.now() + 150);
    };
    audio.play().catch(() => {});
  }

  private ensureBooyahAudio(): HTMLAudioElement {
    if (!this.booyahAudio) {
      this.booyahAudio = new Audio(booyahThemeUrl);
      this.booyahAudio.loop = false;
      this.booyahAudio.volume = 0.62;
      this.booyahAudio.preload = 'auto';
    }
    return this.booyahAudio;
  }

  private ensureBattleBusAudio(): HTMLAudioElement {
    if (!this.battleBusAudio) {
      this.battleBusAudio = new Audio(battleBusThemeUrl);
      this.battleBusAudio.loop = true;
      this.battleBusAudio.volume = 0.52;
      this.battleBusAudio.preload = 'auto';
    }
    return this.battleBusAudio;
  }

  public unlock() {
    this.ensureContext();
    this.ensureBooyahAudio();
    if (this.christmasWanted && this.enabled) {
      this.tryStartChristmasLoop();
    } else if (this.lobbyWanted && this.enabled) {
      this.tryStartLobbyLoop();
    }
    if (this.battleBusWanted && this.enabled) {
      this.tryStartBattleBusLoop();
    }
  }

  public setEnabled(val: boolean) {
    this.enabled = val;
    if (!val) {
      this.stopLobbyMusicLoop();
      this.stopChristmasMusicLoop();
      this.stopBattleBusMusicLoop();
      this.stopAirborneWind();
      this.stopBooyah();
      this.stopAnnouncer();
    } else {
      if (this.christmasWanted) this.tryStartChristmasLoop();
      else if (this.lobbyWanted) this.tryStartLobbyLoop();
      if (this.battleBusWanted) this.tryStartBattleBusLoop();
    }
  }

  public setLobbyMusic(wanted: boolean) {
    this.lobbyWanted = wanted;
    if (!wanted || !this.enabled || this.christmasWanted) {
      this.stopLobbyMusicLoop();
      return;
    }
    this.tryStartLobbyLoop();
  }

  public setChristmasMusic(wanted: boolean) {
    this.christmasWanted = wanted;
    if (!wanted || !this.enabled) {
      this.stopChristmasMusicLoop();
      if (!wanted && this.lobbyWanted && this.enabled) {
        this.tryStartLobbyLoop();
      }
      return;
    }
    this.stopLobbyMusicLoop();
    this.tryStartChristmasLoop();
  }

  private tryStartChristmasLoop() {
    if (!this.enabled || !this.christmasWanted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (this.christmasPlaying) return;

    if (!this.christmasGain) {
      this.christmasComp = ctx.createDynamicsCompressor();
      this.christmasComp.threshold.value = -16;
      this.christmasComp.knee.value = 18;
      this.christmasComp.ratio.value = 3.5;
      this.christmasComp.attack.value = 0.008;
      this.christmasComp.release.value = 0.22;
      this.christmasComp.connect(ctx.destination);

      this.christmasGain = ctx.createGain();
      this.christmasGain.gain.value = 0.48;
      this.christmasGain.connect(this.christmasComp);

      // Warm holiday hall reverb/delay bus
      this.christmasDelay = ctx.createDelay(0.6);
      this.christmasDelay.delayTime.value = 0.28;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3200;
      const fb = ctx.createGain();
      fb.gain.value = 0.28;
      const wet = ctx.createGain();
      wet.gain.value = 0.24;
      this.christmasDelay.connect(lp);
      lp.connect(fb);
      fb.connect(this.christmasDelay);
      lp.connect(wet);
      wet.connect(this.christmasComp);
    }
    this.christmasGain.gain.cancelScheduledValues(ctx.currentTime);
    this.christmasGain.gain.setValueAtTime(0.01, ctx.currentTime);
    this.christmasGain.gain.linearRampToValueAtTime(0.48, ctx.currentTime + 0.55);

    this.christmasPlaying = true;
    this.christmasStep = 0; // Always starts with the calm normal intro!
    this.christmasNextTime = ctx.currentTime + 0.05;

    const stepDur = 60 / 120 / 2; // 120 BPM eighth-note festive pulse (250ms per step)
    this.christmasTimerId = window.setInterval(() => {
      if (!this.ctx || !this.christmasPlaying || !this.christmasWanted || !this.enabled) {
        this.stopChristmasMusicLoop();
        return;
      }
      if (this.ctx.state !== 'running') return;
      while (this.christmasNextTime < this.ctx.currentTime + 0.25) {
        this.scheduleChristmasStep(this.christmasStep, this.christmasNextTime);
        this.christmasNextTime += stepDur;
        // Intro (0..31 normal) -> Build (32..63) -> Chorus B (64..127) -> Snow Bridge C (128..191) -> Verse A Full (192..255) -> Grand Finale (256..383), then loop 64..383
        const nextStep = this.christmasStep + 1;
        this.christmasStep = nextStep >= 384 ? 64 : nextStep;
      }
    }, 65);
  }

  private stopChristmasMusicLoop() {
    this.christmasPlaying = false;
    if (this.christmasTimerId !== null) {
      window.clearInterval(this.christmasTimerId);
      this.christmasTimerId = null;
    }
    if (this.christmasGain && this.ctx) {
      try {
        this.christmasGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.christmasGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      } catch {
        // ignore
      }
    }
  }

  private scheduleChristmasStep(step: number, time: number) {
    if (!this.ctx || !this.christmasGain) return;
    const ctx = this.ctx;
    const dryOut = this.christmasGain;
    const wetOut = this.christmasDelay ?? this.christmasGain;

    // 384-step (48-bar, 96-second) Multi-Movement Holiday Symphony in F Major:
    // Stage 1 (0..31,    0-8s):   Normal calm Solo Celesta/Piano + gentle root bass
    // Stage 2 (32..63,   8-16s):  Adds Acoustic Harp, Pizzicato Strings, Glockenspiel & Sleigh Bells
    // Stage 3 (64..127,  16-32s): Theme B Festive Chorus — adds Flute, French Horn, Trumpet, Strings, Walking Bass, Organ & Drums
    // Stage 4 (128..191, 32-48s): Theme C Magical Snow Bridge — Oboe/Clarinet Lead, Expressive Cello, Angelic Choir & Timpani
    // Stage 5 (192..255, 48-64s): Theme A Triumphant Return — adds Vibraphone/Marimba groove & Tambourine
    // Stage 6 (256..383, 64-96s): Grand Orchestral Finale (Themes B + Coda) — adds Cathedral Tubular Bells & full 14+ instrument tutti!
    const stage =
      step < 32
        ? 1
        : step < 64
        ? 2
        : step < 128
        ? 3
        : step < 192
        ? 4
        : step < 256
        ? 5
        : 6;

    const localStep = step % 64;
    const bar = Math.floor(localStep / 8); // 0..7 within active 64-step movement
    const isBridge = stage === 4;
    const isChorus = stage === 3 || stage === 6;

    // --- MELODIES FOR 3 DISTINCT MOVEMENTS ---
    // Theme A: Warm Nostalgic Holiday Verse (F Major)
    const melodyA: Record<number, [number, number]> = {
      0: [523.25, 0.22], // C5
      2: [880.0, 0.22],  // A5
      4: [880.0, 0.2],   // A5
      6: [783.99, 0.22], // G5
      8: [698.46, 0.34], // F5
      12: [783.99, 0.22],
      14: [880.0, 0.24],
      16: [932.33, 0.24], // Bb5
      18: [1046.5, 0.24], // C6
      20: [1174.66, 0.28], // D6
      22: [1046.5, 0.24],
      24: [880.0, 0.44],  // A5
      28: [783.99, 0.26],
      32: [698.46, 0.22], // F5
      34: [880.0, 0.22],  // A5
      36: [1046.5, 0.26], // C6
      38: [932.33, 0.22], // Bb5
      40: [880.0, 0.28],  // A5
      42: [783.99, 0.22], // G5
      44: [698.46, 0.32], // F5
      48: [783.99, 0.22], // G5
      50: [880.0, 0.22],  // A5
      52: [932.33, 0.24], // Bb5
      54: [783.99, 0.24], // G5
      56: [698.46, 0.58], // F5
      60: [1046.5, 0.18],
      62: [880.0, 0.18],
    };

    // Theme B: Soaring Festive Joy Chorus
    const melodyB: Record<number, [number, number]> = {
      0: [1046.5, 0.24],  // C6
      2: [1046.5, 0.2],   // C6
      4: [1174.66, 0.28], // D6
      6: [1046.5, 0.22],  // C6
      8: [880.0, 0.36],   // A5
      12: [932.33, 0.22], // Bb5
      14: [1046.5, 0.22], // C6
      16: [1174.66, 0.26], // D6
      18: [1318.51, 0.24], // E6
      20: [1396.91, 0.36], // F6!
      22: [1318.51, 0.22], // E6
      24: [1174.66, 0.26], // D6
      26: [1046.5, 0.24],  // C6
      28: [932.33, 0.26],  // Bb5
      30: [880.0, 0.22],   // A5
      32: [932.33, 0.26],  // Bb5
      34: [1046.5, 0.22],  // C6
      36: [932.33, 0.24],  // Bb5
      38: [880.0, 0.24],   // A5
      40: [783.99, 0.34],  // G5
      44: [698.46, 0.24],  // F5
      46: [783.99, 0.24],  // G5
      48: [880.0, 0.24],   // A5
      50: [932.33, 0.24],  // Bb5
      52: [1046.5, 0.28],  // C6
      54: [1174.66, 0.26], // D6
      56: [1396.91, 0.56], // F6 resolve!
      60: [1046.5, 0.2],
      62: [783.99, 0.2],
    };

    // Theme C: Lyrical Winter Snowfall Bridge (Dm -> Am -> Bbmaj7 -> F -> Gm7 -> EbMaj7 -> C9)
    const melodyC: Record<number, [number, number]> = {
      0: [587.33, 0.34],  // D5
      3: [698.46, 0.22],  // F5
      5: [880.0, 0.32],   // A5
      8: [783.99, 0.34],  // G5
      11: [659.25, 0.22], // E5
      13: [523.25, 0.32], // C5
      16: [587.33, 0.28], // D5
      18: [698.46, 0.24], // F5
      20: [932.33, 0.36], // Bb5
      23: [880.0, 0.26],  // A5
      26: [783.99, 0.3],  // G5
      28: [698.46, 0.36], // F5
      32: [783.99, 0.26], // G5
      34: [932.33, 0.26], // Bb5
      36: [1174.66, 0.34], // D6
      39: [1046.5, 0.26], // C6
      42: [932.33, 0.28], // Bb5
      44: [880.0, 0.32],  // A5
      48: [783.99, 0.28], // G5
      50: [932.33, 0.24], // Bb5
      52: [1046.5, 0.32], // C6
      55: [1174.66, 0.28], // D6
      58: [1046.5, 0.42], // C6 swell into return
      62: [932.33, 0.22],
    };

    const activeMelody = isBridge ? melodyC : isChorus ? melodyB : melodyA;

    // --- CHORD PROGRESSIONS PER MOVEMENT ---
    const chordsA: Array<{ root: number; fifth: number; notes: number[] }> = [
      { root: 174.61, fifth: 130.81, notes: [349.23, 440.0, 523.25, 659.25] },   // Fmaj7
      { root: 164.81, fifth: 130.81, notes: [349.23, 440.0, 523.25, 659.25] },   // Fmaj7/E
      { root: 116.54, fifth: 174.61, notes: [293.66, 349.23, 466.16, 587.33] },  // Bbmaj7
      { root: 130.81, fifth: 196.0, notes: [392.0, 466.16, 523.25, 659.25] },    // Gm7/C9
      { root: 146.83, fifth: 220.0, notes: [293.66, 349.23, 440.0, 523.25] },    // Dm7
      { root: 130.81, fifth: 174.61, notes: [349.23, 440.0, 523.25, 698.46] },   // F/C
      { root: 130.81, fifth: 196.0, notes: [392.0, 466.16, 587.33, 659.25] },    // C9sus4
      { root: 174.61, fifth: 130.81, notes: [349.23, 440.0, 523.25, 698.46] },   // F
    ];
    const chordsB: Array<{ root: number; fifth: number; notes: number[] }> = [
      { root: 174.61, fifth: 130.81, notes: [349.23, 440.0, 523.25, 698.46] },   // F
      { root: 220.0, fifth: 164.81, notes: [329.63, 440.0, 523.25, 659.25] },    // Am7
      { root: 116.54, fifth: 174.61, notes: [293.66, 349.23, 466.16, 587.33] },  // Bbmaj7
      { root: 130.81, fifth: 196.0, notes: [392.0, 466.16, 523.25, 659.25] },    // C9
      { root: 146.83, fifth: 220.0, notes: [293.66, 349.23, 440.0, 659.25] },    // Dm9
      { root: 196.0, fifth: 146.83, notes: [349.23, 392.0, 466.16, 587.33] },    // Gm7
      { root: 130.81, fifth: 196.0, notes: [349.23, 466.16, 523.25, 659.25] },   // C11
      { root: 174.61, fifth: 130.81, notes: [349.23, 440.0, 523.25, 698.46] },   // F
    ];
    const chordsC: Array<{ root: number; fifth: number; notes: number[] }> = [
      { root: 146.83, fifth: 220.0, notes: [293.66, 349.23, 440.0, 523.25] },    // Dm7
      { root: 220.0, fifth: 164.81, notes: [329.63, 392.0, 440.0, 523.25] },     // Am7
      { root: 116.54, fifth: 174.61, notes: [293.66, 349.23, 466.16, 587.33] },  // Bbmaj7
      { root: 174.61, fifth: 130.81, notes: [349.23, 440.0, 523.25, 659.25] },   // Fmaj7
      { root: 196.0, fifth: 146.83, notes: [349.23, 392.0, 466.16, 587.33] },    // Gm7
      { root: 155.56, fifth: 233.08, notes: [311.13, 392.0, 466.16, 587.33] },   // Ebmaj7 (cinematic lift!)
      { root: 130.81, fifth: 196.0, notes: [349.23, 392.0, 466.16, 587.33] },    // C9sus4
      { root: 130.81, fifth: 196.0, notes: [329.63, 392.0, 466.16, 523.25] },    // C7
    ];
    const chord = (isBridge ? chordsC : isChorus ? chordsB : chordsA)[bar];

    // 1. GRAND PIANO & CELESTA (Core normal voice in Stage 1, enriches with harmonic overtones from Stage 2+)
    const note = activeMelody[localStep];
    if (note) {
      const [freq, dur] = note;
      const bell = ctx.createOscillator();
      const chime = ctx.createOscillator();
      const g = ctx.createGain();
      bell.type = stage === 1 ? 'sine' : 'triangle';
      chime.type = 'sine';
      bell.frequency.setValueAtTime(freq, time);
      chime.frequency.setValueAtTime(freq * 2, time);
      const cg = ctx.createGain();
      cg.gain.value = stage === 1 ? 0.12 : 0.24;
      const peak = stage === 1 ? 0.18 : 0.17;
      g.gain.setValueAtTime(0.001, time);
      g.gain.linearRampToValueAtTime(peak, time + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, time + dur + 0.24);
      bell.connect(g);
      chime.connect(cg).connect(g);
      g.connect(dryOut);
      if (stage >= 2) g.connect(wetOut);
      bell.start(time);
      chime.start(time);
      bell.stop(time + dur + 0.28);
      chime.stop(time + dur + 0.28);

      // 2. GLOCKENSPIEL SPARKLE (Stage 2+ adds crystalline high bell accents)
      if (stage >= 2 && (localStep % 4 === 2 || localStep === 0 || localStep === 56)) {
        const glock = ctx.createOscillator();
        const gg = ctx.createGain();
        glock.type = 'sine';
        glock.frequency.setValueAtTime(freq * 2, time);
        gg.gain.setValueAtTime(0.001, time);
        gg.gain.linearRampToValueAtTime(stage >= 5 ? 0.075 : 0.055, time + 0.004);
        gg.gain.exponentialRampToValueAtTime(0.001, time + 0.42);
        glock.connect(gg);
        gg.connect(dryOut);
        gg.connect(wetOut);
        glock.start(time);
        glock.stop(time + 0.45);
      }

      // 3. SWEET FLUTE / PICCOLO HARMONY (Stage 3+ vibrato woodwind octave/3rd harmony)
      if (stage >= 3 && (localStep % 4 === 0 || localStep === 20 || localStep === 56)) {
        const flute = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const fg = ctx.createGain();
        flute.type = 'sine';
        const harmFreq = stage === 6 ? freq * 2 : freq * 1.25;
        flute.frequency.setValueAtTime(harmFreq, time);
        lfo.frequency.value = 5.6;
        lfoGain.gain.value = 5.5;
        lfo.connect(lfoGain).connect(flute.frequency);
        fg.gain.setValueAtTime(0.001, time);
        fg.gain.linearRampToValueAtTime(0.078, time + 0.045);
        fg.gain.exponentialRampToValueAtTime(0.001, time + dur + 0.28);
        flute.connect(fg);
        fg.connect(wetOut);
        fg.connect(dryOut);
        lfo.start(time);
        flute.start(time);
        lfo.stop(time + dur + 0.32);
        flute.stop(time + dur + 0.32);
      }

      // 4. EXPRESSIVE OBOE / CLARINET SOLO (Stage 4 Snow Bridge & Stage 6 Finale duet!)
      if ((stage === 4 || stage === 6) && localStep % 2 === 0) {
        const oboe = ctx.createOscillator();
        const bp = ctx.createBiquadFilter();
        const og = ctx.createGain();
        oboe.type = 'sawtooth';
        oboe.frequency.setValueAtTime(stage === 4 ? freq : freq * 0.5, time);
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1450, time);
        bp.Q.value = 2.4;
        og.gain.setValueAtTime(0.001, time);
        og.gain.linearRampToValueAtTime(stage === 4 ? 0.095 : 0.055, time + 0.04);
        og.gain.exponentialRampToValueAtTime(0.001, time + dur + 0.2);
        oboe.connect(bp).connect(og);
        og.connect(dryOut);
        og.connect(wetOut);
        oboe.start(time);
        oboe.stop(time + dur + 0.22);
      }

      // 5. SOLO VIOLIN OCTAVE LEAD (Stage 5 & 6 expressive bowed strings)
      if (stage >= 5 && (localStep % 4 === 0 || dur >= 0.3)) {
        const v1 = ctx.createOscillator();
        const v2 = ctx.createOscillator();
        const vLp = ctx.createBiquadFilter();
        const vg = ctx.createGain();
        v1.type = 'sawtooth';
        v2.type = 'sawtooth';
        v1.frequency.setValueAtTime(freq, time);
        v2.frequency.setValueAtTime(freq * 1.0045, time);
        vLp.type = 'lowpass';
        vLp.frequency.value = 2400;
        vg.gain.setValueAtTime(0.001, time);
        vg.gain.linearRampToValueAtTime(0.042, time + 0.07);
        vg.gain.exponentialRampToValueAtTime(0.001, time + dur + 0.3);
        v1.connect(vLp);
        v2.connect(vLp);
        vLp.connect(vg);
        vg.connect(dryOut);
        vg.connect(wetOut);
        v1.start(time);
        v2.start(time);
        v1.stop(time + dur + 0.34);
        v2.stop(time + dur + 0.34);
      }
    }

    // 6. ACOUSTIC HARP & NYLON GUITAR ARPEGGIOS (Enters in Stage 2, blossoms into rolling cascades)
    if (stage >= 2 && (stage >= 3 || localStep % 2 === 0)) {
      const harpNote = chord.notes[(localStep + bar) % chord.notes.length];
      const harp = ctx.createOscillator();
      const harpBody = ctx.createBiquadFilter();
      const hg = ctx.createGain();
      harp.type = 'triangle';
      harp.frequency.setValueAtTime(harpNote, time);
      harpBody.type = 'lowpass';
      harpBody.frequency.setValueAtTime(2800, time);
      harpBody.frequency.exponentialRampToValueAtTime(750, time + 0.36);
      const harpAmp = stage === 2 ? 0.085 : 0.098;
      hg.gain.setValueAtTime(0.001, time);
      hg.gain.linearRampToValueAtTime(harpAmp, time + 0.008);
      hg.gain.exponentialRampToValueAtTime(0.001, time + 0.38);
      harp.connect(harpBody).connect(hg);
      hg.connect(dryOut);
      hg.connect(wetOut);
      harp.start(time);
      harp.stop(time + 0.4);
    }

    // 7. WARM VIBRAPHONE / MARIMBA GROOVE (Stage 5 & Stage 6 rhythmic jazz-mallet shimmer!)
    if (stage >= 5 && localStep % 2 === 1) {
      const vibeNote = chord.notes[(localStep * 3 + 1) % chord.notes.length] * 2;
      const vib = ctx.createOscillator();
      const trem = ctx.createOscillator();
      const tremGain = ctx.createGain();
      const vg = ctx.createGain();
      vib.type = 'sine';
      vib.frequency.setValueAtTime(vibeNote, time);
      trem.frequency.value = 6.2;
      tremGain.gain.value = 0.02;
      vg.gain.setValueAtTime(0.001, time);
      vg.gain.linearRampToValueAtTime(0.062, time + 0.01);
      vg.gain.exponentialRampToValueAtTime(0.001, time + 0.46);
      trem.connect(tremGain).connect(vg.gain);
      vib.connect(vg);
      vg.connect(dryOut);
      vg.connect(wetOut);
      trem.start(time);
      vib.start(time);
      trem.stop(time + 0.48);
      vib.stop(time + 0.48);
    }

    // 8. LUSH ORCHESTRAL STRINGS PAD + WARM HOLIDAY ORGAN (Stage 2+ Strings, Stage 3+ Organ warmth)
    if (stage >= 2 && localStep % 8 === 0) {
      const chordLen = 1.92;
      const voices = stage === 2 ? chord.notes.slice(0, 2) : chord.notes;
      voices.forEach((vf, idx) => {
        const oscA = ctx.createOscillator();
        const oscB = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const sg = ctx.createGain();
        oscA.type = 'sawtooth';
        oscB.type = 'sawtooth';
        oscA.frequency.setValueAtTime(vf, time);
        oscB.frequency.setValueAtTime(vf * 1.0038, time);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(stage >= 3 ? 1650 : 1050, time);
        const padAmp = (stage === 2 ? 0.024 : 0.03) * (idx === 0 ? 1.15 : 0.9);
        sg.gain.setValueAtTime(0.001, time);
        sg.gain.linearRampToValueAtTime(padAmp, time + 0.32);
        sg.gain.setValueAtTime(padAmp * 0.85, time + chordLen - 0.35);
        sg.gain.exponentialRampToValueAtTime(0.001, time + chordLen);
        oscA.connect(lp);
        oscB.connect(lp);
        lp.connect(sg);
        sg.connect(dryOut);
        sg.connect(wetOut);
        oscA.start(time);
        oscB.start(time);
        oscA.stop(time + chordLen + 0.04);
        oscB.stop(time + chordLen + 0.04);
      });

      // Warm Pipe/Hammond Organ undertone from Stage 3+
      if (stage >= 3) {
        const org = ctx.createOscillator();
        const org5 = ctx.createOscillator();
        const og = ctx.createGain();
        org.type = 'sine';
        org5.type = 'sine';
        org.frequency.setValueAtTime(chord.root, time);
        org5.frequency.setValueAtTime(chord.root * 1.5, time);
        og.gain.setValueAtTime(0.001, time);
        og.gain.linearRampToValueAtTime(0.045, time + 0.16);
        og.gain.setValueAtTime(0.04, time + chordLen - 0.25);
        og.gain.exponentialRampToValueAtTime(0.001, time + chordLen);
        org.connect(og);
        org5.connect(og);
        og.connect(dryOut);
        org.start(time);
        org5.start(time);
        org.stop(time + chordLen + 0.04);
        org5.stop(time + chordLen + 0.04);
      }

      // 9. ANGELIC FORMANT CHOIR "AAAH" (Enters in Stage 4 Snow Bridge & Stage 6 Grand Finale!)
      if (stage === 4 || stage === 6) {
        const choirFreq = chord.notes[1]; // Singing 3rd/5th of chord
        const cho = ctx.createOscillator();
        const f1 = ctx.createBiquadFilter();
        const f2 = ctx.createBiquadFilter();
        const cg = ctx.createGain();
        cho.type = 'sawtooth';
        cho.frequency.setValueAtTime(choirFreq, time);
        f1.type = 'bandpass';
        f1.frequency.value = 720; // warm 'Ah' vowel formant 1
        f1.Q.value = 4.2;
        f2.type = 'bandpass';
        f2.frequency.value = 1220; // warm 'Ah' vowel formant 2
        f2.Q.value = 5.0;
        cg.gain.setValueAtTime(0.001, time);
        cg.gain.linearRampToValueAtTime(stage === 6 ? 0.068 : 0.08, time + 0.45);
        cg.gain.setValueAtTime(0.055, time + chordLen - 0.45);
        cg.gain.exponentialRampToValueAtTime(0.001, time + chordLen);
        cho.connect(f1).connect(cg);
        cho.connect(f2).connect(cg);
        cg.connect(dryOut);
        cg.connect(wetOut);
        cho.start(time);
        cho.stop(time + chordLen + 0.05);
      }
    }

    // 10. FRENCH HORN & TRUMPET BRASS SECTION (Stage 3+ Fanfares!)
    const brassMapA: Record<number, [number, number]> = {
      0: [349.23, 0.55],
      8: [392.0, 0.45],
      16: [466.16, 0.55],
      24: [523.25, 0.45],
      28: [392.0, 0.35],
      32: [440.0, 0.5],
      40: [523.25, 0.5],
      48: [466.16, 0.45],
      52: [392.0, 0.4],
      56: [349.23, 0.85],
    };
    const brassMapB: Record<number, [number, number]> = {
      0: [523.25, 0.45],
      6: [587.33, 0.35],
      8: [440.0, 0.55],
      16: [466.16, 0.45],
      20: [698.46, 0.55],
      24: [587.33, 0.45],
      32: [466.16, 0.45],
      40: [392.0, 0.45],
      48: [440.0, 0.35],
      52: [523.25, 0.35],
      56: [698.46, 0.9],
    };
    const br = (isChorus ? brassMapB : brassMapA)[localStep];
    if ((stage === 3 || stage >= 5) && br) {
      const [bf, bdur] = br;
      const horn = ctx.createOscillator();
      const trumpet = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const bg = ctx.createGain();
      horn.type = 'sawtooth';
      trumpet.type = 'triangle';
      horn.frequency.setValueAtTime(bf, time);
      trumpet.frequency.setValueAtTime(bf * (stage >= 6 ? 1.5 : 0.5), time);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, time);
      filter.frequency.linearRampToValueAtTime(stage === 6 ? 2250 : 1750, time + 0.11);
      filter.frequency.exponentialRampToValueAtTime(920, time + bdur);
      bg.gain.setValueAtTime(0.001, time);
      bg.gain.linearRampToValueAtTime(stage === 6 ? 0.095 : 0.078, time + 0.06);
      bg.gain.exponentialRampToValueAtTime(0.001, time + bdur + 0.12);
      horn.connect(filter);
      trumpet.connect(filter);
      filter.connect(bg);
      bg.connect(dryOut);
      bg.connect(wetOut);
      horn.start(time);
      trumpet.start(time);
      horn.stop(time + bdur + 0.15);
      trumpet.stop(time + bdur + 0.15);
    }

    // 11. PIZZICATO STRINGS PLUCK (Stage 2, 4, 5 bouncy symphonic pulse!)
    if ((stage === 2 || stage === 4 || stage === 5) && localStep % 4 === 2) {
      const pizzFreq = chord.notes[bar % chord.notes.length] * 0.5;
      const pizz = ctx.createOscillator();
      const pg = ctx.createGain();
      pizz.type = 'triangle';
      pizz.frequency.setValueAtTime(pizzFreq, time);
      pg.gain.setValueAtTime(0.001, time);
      pg.gain.linearRampToValueAtTime(0.08, time + 0.006);
      pg.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
      pizz.connect(pg).connect(dryOut);
      pizz.start(time);
      pizz.stop(time + 0.18);
    }

    // 12. GRAND CATHEDRAL TUBULAR CHIMES (Stage 6 Finale!)
    if (stage === 6 && (localStep === 0 || localStep === 16 || localStep === 32 || localStep === 56)) {
      const chimeRoot = chord.notes[0] * 2;
      [1, 1.5, 2.02].forEach((ratio, ri) => {
        const osc = ctx.createOscillator();
        const tg = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(chimeRoot * ratio, time);
        tg.gain.setValueAtTime(0.001, time);
        tg.gain.linearRampToValueAtTime(0.095 / (ri + 1), time + 0.015);
        tg.gain.exponentialRampToValueAtTime(0.001, time + 1.55);
        osc.connect(tg);
        tg.connect(dryOut);
        tg.connect(wetOut);
        osc.start(time);
        osc.stop(time + 1.6);
      });
    }

    // 13. COZY PIANO BASS (Stage 1-2) -> BOWED CELLO & WALKING BASS (Stage 3-6)
    const isBassHit =
      stage <= 2 ? localStep % 8 === 0 : localStep % 4 === 0 || localStep % 8 === 6;
    if (isBassHit) {
      const bassNote =
        stage <= 2
          ? chord.root * 0.5
          : localStep % 8 === 0
          ? chord.root * 0.5
          : localStep % 8 === 4
          ? chord.fifth * 0.5
          : chord.root;
      const bass = ctx.createOscillator();
      const bLp = ctx.createBiquadFilter();
      const bg = ctx.createGain();
      bass.type = stage === 4 ? 'sawtooth' : stage >= 3 ? 'triangle' : 'sine';
      bass.frequency.setValueAtTime(bassNote, time);
      bLp.type = 'lowpass';
      bLp.frequency.value = stage >= 3 ? 460 : 280;
      bg.gain.setValueAtTime(0.001, time);
      bg.gain.linearRampToValueAtTime(stage === 1 ? 0.12 : stage === 2 ? 0.15 : 0.21, time + 0.025);
      bg.gain.exponentialRampToValueAtTime(0.001, time + (stage >= 3 ? 0.45 : 0.72));
      bass.connect(bLp).connect(bg).connect(dryOut);
      bass.start(time);
      bass.stop(time + 0.75);
    }

    // 14. ORCHESTRAL PERCUSSION: SLEIGH BELLS + TAMBOURINE + TIMPANI + DRUM KIT + CRASH!
    if (this.noiseBuffer && stage >= 2 && (localStep % 2 === 0 || (stage >= 3 && localStep % 4 === 3))) {
      const jingle = ctx.createBufferSource();
      jingle.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(localStep % 4 === 2 ? 7900 : 6300, time);
      hp.Q.value = 3.8;
      const jg = ctx.createGain();
      const amp =
        (localStep % 4 === 0 ? 0.08 : localStep % 4 === 2 ? 0.105 : 0.045) *
        (stage >= 5 ? 1.15 : stage >= 3 ? 1.0 : 0.75);
      jg.gain.setValueAtTime(0.001, time);
      jg.gain.linearRampToValueAtTime(amp, time + 0.008);
      jg.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
      jingle.connect(hp).connect(jg).connect(dryOut);
      jingle.start(time, Math.random() * 0.3, 0.13);
    }

    // Orchestral Timpani rolls in Snow Bridge (Stage 4) & Finale (Stage 6)
    if ((stage === 4 || stage === 6) && (localStep === 0 || localStep === 56 || localStep === 60 || localStep === 62)) {
      const timp = ctx.createOscillator();
      const tg = ctx.createGain();
      timp.type = 'sine';
      timp.frequency.setValueAtTime(chord.root * 0.5 * 1.12, time);
      timp.frequency.exponentialRampToValueAtTime(chord.root * 0.5, time + 0.25);
      tg.gain.setValueAtTime(0.001, time);
      tg.gain.linearRampToValueAtTime(0.24, time + 0.015);
      tg.gain.exponentialRampToValueAtTime(0.001, time + 0.48);
      timp.connect(tg).connect(dryOut);
      timp.start(time);
      timp.stop(time + 0.5);
    }

    if (stage >= 3) {
      // Warm Punchy Kick Drum (softer/sparse during lyrical Bridge Stage 4, full groove in 3, 5, 6)
      const kickBeat =
        stage === 4
          ? localStep % 8 === 0
          : localStep % 4 === 0 || (stage === 6 && localStep % 8 === 6);
      if (kickBeat) {
        const kick = ctx.createOscillator();
        const kg = ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(118, time);
        kick.frequency.exponentialRampToValueAtTime(44, time + 0.12);
        kg.gain.setValueAtTime(stage === 4 ? 0.16 : 0.23, time);
        kg.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
        kick.connect(kg).connect(dryOut);
        kick.start(time);
        kick.stop(time + 0.2);
      }

      // Snare / Jazz Brush + Tambourine shimmer on beat 2 & 4
      if (this.noiseBuffer && stage !== 4 && (localStep % 4 === 2 || localStep === 63)) {
        const sn = ctx.createBufferSource();
        sn.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = stage >= 5 ? 2500 : 2100;
        bp.Q.value = 1.4;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.088, time);
        sg.gain.exponentialRampToValueAtTime(0.001, time + 0.1);
        sn.connect(bp).connect(sg).connect(dryOut);
        sn.start(time, Math.random() * 0.2, 0.11);
      }

      // Crash Cymbal accent at major movement transitions (Stage 3, Stage 4, Stage 5, Stage 6)
      if (this.noiseBuffer && (step === 64 || step === 128 || step === 192 || step === 256)) {
        const crash = ctx.createBufferSource();
        crash.buffer = this.noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 4600;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.18, time);
        cg.gain.exponentialRampToValueAtTime(0.001, time + 1.45);
        crash.connect(hp).connect(cg);
        cg.connect(dryOut);
        cg.connect(wetOut);
        crash.start(time, 0, 1.5);
      }
    }
  }

  public setBattleBusMusic(wanted: boolean, reset = false) {
    this.battleBusWanted = wanted;
    if (!wanted || !this.enabled) {
      this.stopBattleBusMusicLoop(reset);
      return;
    }
    if (reset && this.battleBusAudio) {
      try {
        this.battleBusAudio.currentTime = 0;
      } catch {
        // ignore seek before metadata
      }
    }
    this.tryStartBattleBusLoop();
  }

  private tryStartBattleBusLoop() {
    if (!this.enabled || !this.battleBusWanted) return;
    const audio = this.ensureBattleBusAudio();
    if (audio.paused) {
      audio.play().catch(() => {});
    }
  }

  private stopBattleBusMusicLoop(reset = false) {
    if (this.battleBusAudio) {
      if (!this.battleBusAudio.paused) {
        this.battleBusAudio.pause();
      }
      if (reset) {
        try {
          this.battleBusAudio.currentTime = 0;
        } catch {
          // ignore
        }
      }
    }
  }

  private ensureLobbyBus(ctx: AudioContext): GainNode {
    if (!this.lobbyGain) {
      this.lobbyGain = ctx.createGain();
      this.lobbyGain.gain.value = 0.42;
      this.lobbyGain.connect(ctx.destination);

      // Subtle stereo-like slap delay for guitar atmosphere
      this.lobbyDelay = ctx.createDelay(0.5);
      this.lobbyDelay.delayTime.value = 0.21;
      const fb = ctx.createGain();
      fb.gain.value = 0.22;
      const wet = ctx.createGain();
      wet.gain.value = 0.24;
      this.lobbyDelay.connect(fb);
      fb.connect(this.lobbyDelay);
      this.lobbyDelay.connect(wet);
      wet.connect(this.lobbyGain);
    }
    return this.lobbyGain;
  }

  private tryStartLobbyLoop() {
    if (!this.enabled || !this.lobbyWanted) return;

    if (!this.lobbyThemeAudio) {
      this.lobbyThemeAudio = new Audio(lobbyThemeUrl);
      this.lobbyThemeAudio.loop = true;
      this.lobbyThemeAudio.volume = 0.48;
      this.lobbyThemeAudio.preload = 'auto';
    }

    if (this.lobbyThemeAudio.paused) {
      this.lobbyThemeAudio
        .play()
        .then(() => {
          this.lobbyPlaying = true;
        })
        .catch(() => {
          // Will start automatically on first user gesture via unlock()
          this.lobbyPlaying = false;
        });
    } else {
      this.lobbyPlaying = true;
    }
  }

  private beginLobbyScheduler() {
    if (!this.ctx || this.lobbyPlaying || !this.lobbyWanted || !this.enabled) return;
    const bus = this.ensureLobbyBus(this.ctx);
    bus.gain.cancelScheduledValues(this.ctx.currentTime);
    bus.gain.setValueAtTime(0.01, this.ctx.currentTime);
    bus.gain.linearRampToValueAtTime(0.42, this.ctx.currentTime + 0.35);

    this.lobbyPlaying = true;
    this.lobbyStep = 0;
    this.lobbyNextNoteTime = this.ctx.currentTime + 0.05;

    const stepDuration = 60 / 106 / 4; // 106 BPM 16th notes (~141.5ms)
    this.lobbyTimerId = window.setInterval(() => {
      if (!this.ctx || !this.lobbyPlaying || !this.lobbyWanted || !this.enabled) {
        this.stopLobbyMusicLoop();
        return;
      }
      if (this.ctx.state === 'suspended') return;

      while (this.lobbyNextNoteTime < this.ctx.currentTime + 0.18) {
        this.scheduleLobbyStep(this.lobbyStep, this.lobbyNextNoteTime);
        this.lobbyNextNoteTime += stepDuration;
        this.lobbyStep = (this.lobbyStep + 1) % 64;
      }
    }, 35);
  }

  private stopLobbyMusicLoop() {
    this.lobbyPlaying = false;
    if (this.lobbyThemeAudio && !this.lobbyThemeAudio.paused) {
      this.lobbyThemeAudio.pause();
    }
    if (this.lobbyTimerId !== null) {
      window.clearInterval(this.lobbyTimerId);
      this.lobbyTimerId = null;
    }
    if (this.ctx && this.lobbyGain) {
      try {
        const now = this.ctx.currentTime;
        this.lobbyGain.gain.cancelScheduledValues(now);
        this.lobbyGain.gain.setValueAtTime(this.lobbyGain.gain.value, now);
        this.lobbyGain.gain.linearRampToValueAtTime(0.0001, now + 0.12);
      } catch {
        // ignore if context closed
      }
    }
  }

  private scheduleLobbyStep(step: number, time: number) {
    if (!this.ctx || !this.lobbyGain) return;
    const bar = Math.floor(step / 16); // 0..3 -> Em, C, G, B7/D#
    const stepInBar = step % 16;

    // 1. Iconic Latin/Battle-Royale Guitar Riff (Em -> C -> G -> B7)
    // Frequencies in Hz for picked guitar arpeggio + lead accent
    const guitarBars: Array<(number | null)[]> = [
      // Bar 0: Em (E4, G4, B4, E5, B4, G4...)
      [329.63, null, 392.0, 493.88, null, 659.25, 493.88, null, 392.0, null, 493.88, null, 659.25, 587.33, 493.88, null],
      // Bar 1: C (C4, E4, G4, C5...)
      [261.63, null, 329.63, 392.0, null, 523.25, 392.0, null, 329.63, null, 392.0, null, 523.25, 493.88, 392.0, null],
      // Bar 2: G (G3, B3, D4, G4...)
      [196.0, null, 246.94, 293.66, null, 392.0, 293.66, null, 246.94, null, 293.66, null, 440.0, 392.0, 293.66, null],
      // Bar 3: B7/D (B3, D#4, F#4, B4, A4, F#4)
      [246.94, null, 311.13, 369.99, null, 493.88, 369.99, null, 440.0, null, 369.99, 311.13, 293.66, null, 311.13, null],
    ];

    const guitarFreq = guitarBars[bar][stepInBar];
    if (guitarFreq) {
      const isAccent = stepInBar === 0 || stepInBar === 5 || stepInBar === 12;
      this.playLobbyGuitarNote(guitarFreq, time, isAccent ? 0.36 : 0.24, isAccent ? 0.28 : 0.2);
    }

    // Harmony power strum on downbeat of each bar
    if (stepInBar === 0) {
      const chordRoots = [164.81, 130.81, 196.0, 123.47];
      this.playLobbyGuitarNote(chordRoots[bar], time, 0.55, 0.16);
    }

    // 2. Deep 808 Sub Bass
    const bassRoots = [82.41, 65.41, 98.0, 61.74]; // E2, C2, G2, B1
    if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10) {
      this.playLobbyBass(bassRoots[bar], time, stepInBar === 0 ? 0.42 : 0.24);
    }

    // 3. Punchy Electronic/Trap Kick
    if (stepInBar === 0 || stepInBar === 3 || stepInBar === 6 || stepInBar === 10 || (bar === 3 && stepInBar === 14)) {
      this.playLobbyKick(time);
    }

    // 4. Snare / Clap on 2 and 4 (steps 4 & 12)
    if (stepInBar === 4 || stepInBar === 12) {
      this.playLobbySnare(time);
    }

    // 5. Crisp Hi-Hat groove + Trap roll at end of Bar 1 & Bar 3
    const isRoll = (bar === 1 || bar === 3) && stepInBar >= 13;
    if (stepInBar % 2 === 0 || isRoll) {
      this.playLobbyHat(time, stepInBar % 4 === 2 ? 0.11 : 0.065);
    }
  }

  private playLobbyGuitarNote(freq: number, time: number, dur: number, level: number) {
    if (!this.ctx || !this.lobbyGain) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    // Blended saw + triangle gives authentic crisp plucked electric/nylon guitar harmonics
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.003, time);

    filter.type = 'lowpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(Math.min(4800, freq * 7), time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.7), time + dur);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.lobbyGain);
    if (this.lobbyDelay) {
      gain.connect(this.lobbyDelay);
    }

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.02);
    osc2.stop(time + dur + 0.02);
  }

  private playLobbyBass(freq: number, time: number, dur: number) {
    if (!this.ctx || !this.lobbyGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.value = 220;

    gain.gain.setValueAtTime(0.28, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filter).connect(gain).connect(this.lobbyGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playLobbyKick(time: number) {
    if (!this.ctx || !this.lobbyGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(132, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);
    gain.gain.setValueAtTime(0.42, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
    osc.connect(gain).connect(this.lobbyGain);
    osc.start(time);
    osc.stop(time + 0.17);
  }

  private playLobbySnare(time: number) {
    if (!this.ctx || !this.lobbyGain || !this.noiseBuffer) return;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    filter.Q.value = 0.8;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.22, time);
    nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    noise.connect(filter).connect(nGain).connect(this.lobbyGain);
    noise.start(time);
    noise.stop(time + 0.13);

    const osc = this.ctx.createOscillator();
    const oGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, time);
    osc.frequency.exponentialRampToValueAtTime(110, time + 0.07);
    oGain.gain.setValueAtTime(0.16, time);
    oGain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
    osc.connect(oGain).connect(this.lobbyGain);
    osc.start(time);
    osc.stop(time + 0.09);
  }

  private playLobbyHat(time: number, level: number) {
    if (!this.ctx || !this.lobbyGain || !this.noiseBuffer) return;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 7200;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
    noise.connect(filter).connect(gain).connect(this.lobbyGain);
    noise.start(time);
    noise.stop(time + 0.05);
  }

  private getSpatialOutput(ctx: AudioContext, pan = 0): AudioNode {
    if (Math.abs(pan) > 0.02 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      panner.connect(ctx.destination);
      return panner;
    }
    return ctx.destination;
  }

  public playGunshot(weaponId: WeaponId, distance = 0, pan = 0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const vol = Math.max(0.03, Math.min(1, 1 - distance / 95));
    const now = ctx.currentTime;
    const out = this.getSpatialOutput(ctx, pan);

    if (weaponId === 'katana') {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1800, now);
      filter.frequency.exponentialRampToValueAtTime(450, now + 0.14);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.28 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      src.connect(filter).connect(gain).connect(out);
      src.start(now);
      src.stop(now + 0.16);
      return;
    }

    if (weaponId === 'awm') {
      // Tamed/lowered AWM sample volume + deep intimidating sub-bass thunder layer
      if (this.awmBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.awmBuffer;

        // Slight dark presence filter so the snap isn't ear-piercing
        const tone = ctx.createBiquadFilter();
        tone.type = 'lowpass';
        tone.frequency.setValueAtTime(distance > 25 ? 2600 : 4200, now);

        const sampleGain = ctx.createGain();
        sampleGain.gain.setValueAtTime(0.32 * vol, now);
        sampleGain.gain.exponentialRampToValueAtTime(0.11 * vol, now + 0.95);
        sampleGain.gain.exponentialRampToValueAtTime(0.001, now + 2.4);

        src.connect(tone).connect(sampleGain).connect(out);
        src.start(now);
        src.stop(now + Math.min(this.awmBuffer.duration, 2.5));
      }

      // Scary low sub-bass drop ("som que dá medo")
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(72, now);
      sub.frequency.exponentialRampToValueAtTime(22, now + 0.58);
      subGain.gain.setValueAtTime((this.awmBuffer ? 0.25 : 0.36) * vol, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.64);
      sub.connect(subGain).connect(out);
      sub.start(now);
      sub.stop(now + 0.66);

      // Eerie metallic sniper canyon tail
      const boomNoise = ctx.createBufferSource();
      boomNoise.buffer = this.noiseBuffer;
      const boomFilter = ctx.createBiquadFilter();
      boomFilter.type = 'lowpass';
      boomFilter.frequency.setValueAtTime(640, now);
      boomFilter.frequency.exponentialRampToValueAtTime(85, now + 0.85);
      const boomGain = ctx.createGain();
      boomGain.gain.setValueAtTime((this.awmBuffer ? 0.18 : 0.3) * vol, now);
      boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
      boomNoise.connect(boomFilter).connect(boomGain).connect(out);
      boomNoise.start(now);
      boomNoise.stop(now + 0.92);
      return;
    }

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = weaponId === 'm1887' ? 'sawtooth' : 'triangle';

    const startFreq = weaponId === 'm1887' ? 110 : weaponId === 'mp40' ? 240 : 185;
    const dur = weaponId === 'm1887' ? 0.28 : 0.11;

    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + dur);

    oscGain.gain.setValueAtTime(0.32 * vol, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(oscGain).connect(out);
    osc.start(now);
    osc.stop(now + dur + 0.02);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const baseCrack = weaponId === 'mp40' ? 1600 : 1200;
    filter.frequency.setValueAtTime(distance > 35 ? baseCrack * 0.72 : baseCrack, now);
    filter.Q.value = 1.1;

    const nGain = ctx.createGain();
    const nDur = weaponId === 'm1887' ? 0.32 : 0.14;
    nGain.gain.setValueAtTime((weaponId === 'm1887' ? 0.55 : 0.38) * vol, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + nDur);

    noise.connect(filter).connect(nGain).connect(out);
    noise.start(now);
    noise.stop(now + nDur + 0.02);
  }

  public playHitmarker(isHeadshot: boolean, isKill: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isHeadshot ? 'sine' : 'triangle';

    if (isHeadshot) {
      // Crisp metallic headshot "CAPA!" ding + helmet crack
      osc.frequency.setValueAtTime(1480, now);
      osc.frequency.exponentialRampToValueAtTime(2280, now + 0.07);
      gain.gain.setValueAtTime(0.36, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    } else {
      osc.frequency.setValueAtTime(720, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.05);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    }

    if (isKill) {
      const kOsc = ctx.createOscillator();
      const kGain = ctx.createGain();
      kOsc.type = 'sine';
      kOsc.frequency.setValueAtTime(880, now + 0.04);
      kOsc.frequency.setValueAtTime(1320, now + 0.1);
      kGain.gain.setValueAtTime(0.24, now + 0.04);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      kOsc.connect(kGain).connect(ctx.destination);
      kOsc.start(now + 0.04);
      kOsc.stop(now + 0.28);
    }
  }

  public playCapa() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Punchy low impact + twin metallic "CAPA" shimmer
    const punch = ctx.createOscillator();
    const pGain = ctx.createGain();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(170, now);
    punch.frequency.exponentialRampToValueAtTime(52, now + 0.11);
    pGain.gain.setValueAtTime(0.3, now);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    punch.connect(pGain).connect(ctx.destination);
    punch.start(now);
    punch.stop(now + 0.14);

    [1567.98, 2349.32].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.035);
      g.gain.setValueAtTime(0.22, now + idx * 0.035);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.035 + 0.24);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + idx * 0.035);
      osc.stop(now + idx * 0.035 + 0.26);
    });
  }

  public playKillStreak(
    streak: number,
    isHeadshot: boolean,
    opts?: { isFirstBlood?: boolean; totalKills?: number }
  ): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const now = ctx.currentTime;

    // Escalating Free Fire-style kill banner chord stinger (balanced underneath voice announcer)
    const baseNotes =
      streak >= 5
        ? [587.33, 739.99, 880, 1174.66, 1479.98]
        : streak === 4
        ? [523.25, 659.25, 783.99, 1046.5]
        : streak === 3
        ? [493.88, 659.25, 880]
        : streak === 2
        ? [440, 587.33, 783.99]
        : [392, 587.33];

    baseNotes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = streak >= 3 ? 'sawtooth' : 'triangle';

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = isHeadshot ? 3800 : 2800;

      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);

      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.32);
    });

    // Sub impact boom on Double Kill+
    if (streak >= 2) {
      const sub = ctx.createOscillator();
      const sGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(115, now);
      sub.frequency.exponentialRampToValueAtTime(36, now + 0.22);
      sGain.gain.setValueAtTime(0.24, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      sub.connect(sGain).connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.27);
    }

    // Trigger female announcer callout
    let line: AnnouncerLine | null = null;
    if (streak === 2) {
      line = 'double_kill';
    } else if (streak === 3) {
      line = 'triple_kill';
    } else if (streak === 4) {
      line = 'quadra_kill';
    } else if (streak === 5) {
      line = 'penta_kill';
    } else if (streak === 6) {
      line = 'hexa_kill';
    } else if (streak === 7) {
      line = 'ultra_kill';
    } else if (streak >= 8) {
      line = 'monster_kill';
    } else if (opts?.isFirstBlood) {
      line = 'first_blood';
    } else if (opts?.totalKills === 3) {
      line = 'killing_spree';
    } else if (opts?.totalKills === 4) {
      line = 'rampage';
    } else if (opts?.totalKills === 5) {
      line = 'dominating';
    } else if (opts?.totalKills === 6) {
      line = 'unstoppable';
    } else if (opts?.totalKills === 7) {
      line = 'godlike';
    } else if (opts?.totalKills && opts.totalKills >= 8 && opts.totalKills % 2 === 0) {
      line = 'legendary';
    } else if (isHeadshot) {
      line = 'headshot';
    }

    if (line) {
      this.playAnnouncer(line);
      return true;
    }
    return false;
  }

  public playReload(weaponId?: WeaponId) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if ((!weaponId || weaponId === 'm1887') && this.reloadBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.reloadBuffer;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.46, now);
      src.connect(gain).connect(ctx.destination);
      src.start(now);
      return;
    }

    // Realistic 3-stage tactical rifle/SMG/pistol magazine & bolt foley
    const stageClick = (delay: number, freq: number, q: number, vol: number, dur: number) => {
      if (!this.noiseBuffer) return;
      const t = now + delay;
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(freq, t);
      bp.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      noise.connect(bp).connect(g).connect(ctx.destination);
      noise.start(t, Math.random() * 0.4, dur + 0.02);

      const ping = ctx.createOscillator();
      const pg = ctx.createGain();
      ping.type = 'triangle';
      ping.frequency.setValueAtTime(freq * 0.45, t);
      ping.frequency.exponentialRampToValueAtTime(freq * 0.22, t + dur * 0.8);
      pg.gain.setValueAtTime(vol * 0.45, t);
      pg.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.85);
      ping.connect(pg).connect(ctx.destination);
      ping.start(t);
      ping.stop(t + dur);
    };

    stageClick(0.0, 2200, 3.0, 0.16, 0.055); // Mag latch release
    stageClick(0.32, 1350, 2.2, 0.22, 0.075); // Fresh mag lock clack
    stageClick(0.72, 2650, 2.6, 0.20, 0.09); // Bolt pull & release snap
    if (Math.random() < 0.45) {
      this.playPlayerVoice('reload', { volume: 0.48, cooldownMs: 4200, skipFormantFallback: true });
    }
  }

  public playUiClick() {
    const perfNow = performance.now();
    if (perfNow - this.lastUiClickAt < 28) return;
    this.lastUiClickAt = perfNow;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Crisp Free Fire-style tactical UI tap (bright top ping + tight low snap)
    const ping = ctx.createOscillator();
    const pGain = ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(1460, now);
    ping.frequency.exponentialRampToValueAtTime(840, now + 0.045);
    pGain.gain.setValueAtTime(0.11, now);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    ping.connect(pGain).connect(ctx.destination);
    ping.start(now);
    ping.stop(now + 0.055);

    const snap = ctx.createOscillator();
    const sGain = ctx.createGain();
    snap.type = 'triangle';
    snap.frequency.setValueAtTime(360, now);
    snap.frequency.exponentialRampToValueAtTime(140, now + 0.032);
    sGain.gain.setValueAtTime(0.13, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    snap.connect(sGain).connect(ctx.destination);
    snap.start(now);
    snap.stop(now + 0.042);
  }

  public playEquip(weaponId?: WeaponId) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Tactical sling cloth brush + metallic bolt/safety click
    if (this.noiseBuffer) {
      const brush = ctx.createBufferSource();
      brush.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(950, now);
      bp.frequency.exponentialRampToValueAtTime(1900, now + 0.08);
      bp.Q.value = 1.0;
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.14, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      brush.connect(bp).connect(bg).connect(ctx.destination);
      brush.start(now, Math.random() * 0.4, 0.1);

      const clack = ctx.createBufferSource();
      clack.buffer = this.noiseBuffer;
      const cp = ctx.createBiquadFilter();
      cp.type = 'bandpass';
      cp.frequency.value = weaponId === 'katana' ? 3200 : 2300;
      cp.Q.value = weaponId === 'katana' ? 4.5 : 2.6;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.18, now + 0.045);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.105);
      clack.connect(cp).connect(cg).connect(ctx.destination);
      clack.start(now + 0.045, Math.random() * 0.4, 0.08);
    }

    const metal = ctx.createOscillator();
    const mGain = ctx.createGain();
    metal.type = 'triangle';
    metal.frequency.setValueAtTime(weaponId === 'katana' ? 1420 : 480, now + 0.045);
    metal.frequency.exponentialRampToValueAtTime(weaponId === 'katana' ? 2100 : 240, now + 0.095);
    mGain.gain.setValueAtTime(0.09, now + 0.045);
    mGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    metal.connect(mGain).connect(ctx.destination);
    metal.start(now + 0.045);
    metal.stop(now + 0.11);
  }

  public playScopeToggle(aiming: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Realistic mechanical optics mount & rail micro-click (zero tonal sci-fi beep)
    if (this.noiseBuffer) {
      const click = ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = aiming ? 2900 : 2100;
      bp.Q.value = 3.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.12, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      click.connect(bp).connect(g).connect(ctx.destination);
      click.start(now, Math.random() * 0.4, 0.045);
    }
    const tick = ctx.createOscillator();
    const tg = ctx.createGain();
    tick.type = 'triangle';
    tick.frequency.setValueAtTime(aiming ? 960 : 720, now);
    tick.frequency.exponentialRampToValueAtTime(aiming ? 1280 : 460, now + 0.028);
    tg.gain.setValueAtTime(0.055, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    tick.connect(tg).connect(ctx.destination);
    tick.start(now);
    tick.stop(now + 0.038);
  }

  public playCrouch() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    // Fabric/denim fold rustle + light knee pad shift
    const cloth = ctx.createBufferSource();
    cloth.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(780, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.11);
    bp.Q.value = 0.85;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    cloth.connect(bp).connect(gain).connect(ctx.destination);
    cloth.start(now, Math.random() * 0.4, 0.14);
  }

  public playEmptyMag() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Dry metallic firing-pin hammer strike
    if (this.noiseBuffer) {
      const snap = ctx.createBufferSource();
      snap.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.value = 3400;
      hp.Q.value = 3.8;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.15, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      snap.connect(hp).connect(ng).connect(ctx.destination);
      snap.start(now, Math.random() * 0.4, 0.04);
    }
    const pin = ctx.createOscillator();
    const pg = ctx.createGain();
    pin.type = 'triangle';
    pin.frequency.setValueAtTime(1650, now);
    pin.frequency.exponentialRampToValueAtTime(720, now + 0.022);
    pg.gain.setValueAtTime(0.075, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.026);
    pin.connect(pg).connect(ctx.destination);
    pin.start(now);
    pin.stop(now + 0.03);
  }

  public playPlayerHit(isHeadshot: boolean, hasArmor = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Realistic meaty body/flesh bullet thump (no robotic sawtooth beep!)
    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'sine';
    body.frequency.setValueAtTime(isHeadshot ? 165 : 112, now);
    body.frequency.exponentialRampToValueAtTime(34, now + 0.13);
    bGain.gain.setValueAtTime(0.36, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    body.connect(bGain).connect(ctx.destination);
    body.start(now);
    body.stop(now + 0.16);

    if (this.noiseBuffer) {
      // Flesh / fabric impact slap
      const slap = ctx.createBufferSource();
      slap.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isHeadshot ? 1650 : 620, now);
      bp.Q.value = hasArmor ? 2.4 : 1.1;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(hasArmor ? 0.28 : 0.24, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      slap.connect(bp).connect(sg).connect(ctx.destination);
      slap.start(now, Math.random() * 0.4, 0.11);
    }

    // 2. Ceramic Kevlar crack or Helmet metallic crunch
    if (hasArmor || isHeadshot) {
      const crack = ctx.createOscillator();
      const cg = ctx.createGain();
      crack.type = 'triangle';
      crack.frequency.setValueAtTime(isHeadshot ? 1850 : 920, now);
      crack.frequency.exponentialRampToValueAtTime(isHeadshot ? 520 : 280, now + 0.08);
      cg.gain.setValueAtTime(isHeadshot ? 0.24 : 0.15, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      crack.connect(cg).connect(ctx.destination);
      crack.start(now);
      crack.stop(now + 0.1);
    }

    // 3. Human pain reaction ("Ai!" / "Augh!" / "Aaaaugh!") — throttled so gunfire bursts never spam voices
    const clip: PlayerVoiceClip = isHeadshot
      ? 'pain_heavy'
      : Math.random() < 0.52
      ? 'pain_1'
      : 'pain_2';
    this.playPlayerVoice(clip, {
      volume: isHeadshot ? 0.92 : 0.78,
      cooldownMs: isHeadshot ? 1400 : 1900,
      delaySec: 0.035,
    });
  }

  public playWindRush(duration = 2.4) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.1);
  }

  public playZoneTick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Toxic gas hiss + subtle muffled chest thump + occasional coughing gasp
    if (this.noiseBuffer) {
      const hiss = ctx.createBufferSource();
      hiss.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.Q.value = 1.6;
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.08, now);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      hiss.connect(bp).connect(hg).connect(ctx.destination);
      hiss.start(now, Math.random() * 0.4, 0.24);
    }
    const pulse = ctx.createOscillator();
    const pg = ctx.createGain();
    pulse.type = 'sine';
    pulse.frequency.setValueAtTime(92, now);
    pulse.frequency.exponentialRampToValueAtTime(46, now + 0.16);
    pg.gain.setValueAtTime(0.11, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    pulse.connect(pg).connect(ctx.destination);
    pulse.start(now);
    pulse.stop(now + 0.19);
    if (Math.random() < 0.35) {
      this.playPlayerVoice('zone_cough', { volume: 0.65, cooldownMs: 3600 });
    }
  }

  public playPickup() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.09);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playChestOpen() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Heavy latch & lid creak
    const creak = ctx.createOscillator();
    const cGain = ctx.createGain();
    creak.type = 'sawtooth';
    creak.frequency.setValueAtTime(140, now);
    creak.frequency.exponentialRampToValueAtTime(320, now + 0.18);
    cGain.gain.setValueAtTime(0.18, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    creak.connect(cGain).connect(ctx.destination);
    creak.start(now);
    creak.stop(now + 0.24);

    // 2. Ascending magical treasure gold chord
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + 0.08 + idx * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });

    // 3. Shimmering coin cascade
    [0.18, 0.26, 0.34, 0.42].forEach((offset) => {
      const ping = ctx.createOscillator();
      const pGain = ctx.createGain();
      ping.type = 'sine';
      const t = now + offset;
      ping.frequency.setValueAtTime(1480 + Math.random() * 400, t);
      ping.frequency.exponentialRampToValueAtTime(2200, t + 0.07);
      pGain.gain.setValueAtTime(0.12, t);
      pGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      ping.connect(pGain).connect(ctx.destination);
      ping.start(t);
      ping.stop(t + 0.1);
    });
  }

  public playGlooDeploy() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.18);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playExplosion(distance = 0, pan = 0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const vol = Math.max(0.08, Math.min(1, 1 - distance / 110));
    const now = ctx.currentTime;
    const out = this.getSpatialOutput(ctx, pan);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(22, now + 0.75);
    oGain.gain.setValueAtTime(0.6 * vol, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
    osc.connect(oGain).connect(out);
    osc.start(now);
    osc.stop(now + 0.82);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(750, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 0.9);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.55 * vol, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    noise.connect(filter).connect(nGain).connect(out);
    noise.start(now);
    noise.stop(now + 1.0);
  }

  public playHeal() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Bandage/spray hiss + soft recovery harmonic
    if (this.noiseBuffer) {
      const wrap = ctx.createBufferSource();
      wrap.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600, now);
      bp.frequency.exponentialRampToValueAtTime(2800, now + 0.16);
      bp.Q.value = 1.6;
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.01, now);
      wg.gain.linearRampToValueAtTime(0.14, now + 0.03);
      wg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      wrap.connect(bp).connect(wg).connect(ctx.destination);
      wrap.start(now, Math.random() * 0.3, 0.24);
    }

    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.065);
      gain.gain.setValueAtTime(0.08, now + i * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.065 + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.065);
      osc.stop(now + i * 0.065 + 0.24);
    });

    this.playPlayerVoice('heal', {
      volume: 0.72,
      cooldownMs: 3200,
      delaySec: 0.06,
      skipFormantFallback: true,
    });
  }

  public playFootstep(opts?: {
    surface?: FootstepSurface;
    sprinting?: boolean;
    crouching?: boolean;
    landing?: boolean;
    distance?: number;
    pan?: number;
  }) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const distance = opts?.distance ?? 0;
    if (distance > 36) return;

    const surface: FootstepSurface = opts?.surface ?? 'grass';
    const isSelf = distance <= 0.1;
    const sprinting = Boolean(opts?.sprinting);
    const crouching = Boolean(opts?.crouching);
    const landing = Boolean(opts?.landing);

    const distGain = isSelf ? 1 : Math.pow(Math.max(0.04, 1 - distance / 36), 1.35);
    const postureGain = crouching ? 0.42 : landing ? 1.45 : sprinting ? 1.18 : 0.88;
    const vol = (isSelf ? 0.55 : 0.72) * distGain * postureGain;
    if (vol < 0.012) return;

    const now = ctx.currentTime;
    const out = this.getSpatialOutput(ctx, opts?.pan ?? 0);
    const jitter = 0.91 + Math.random() * 0.18;

    // 1. Tactical heel thump body (gives weight & presence to every step)
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    const baseThumpFreq =
      surface === 'concrete'
        ? 150
        : surface === 'metal'
        ? 210
        : surface === 'wood'
        ? 135
        : surface === 'sand'
        ? 88
        : 108;
    thump.type = surface === 'wood' || surface === 'metal' ? 'triangle' : 'sine';
    thump.frequency.setValueAtTime(baseThumpFreq * jitter, now);
    thump.frequency.exponentialRampToValueAtTime(Math.max(28, baseThumpFreq * 0.34), now + (landing ? 0.11 : 0.065));
    thumpGain.gain.setValueAtTime(0.24 * vol, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + (landing ? 0.125 : 0.075));
    thump.connect(thumpGain).connect(out);
    thump.start(now);
    thump.stop(now + 0.14);

    // 2. Surface grit / brush / sole tap layer
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    const nGain = ctx.createGain();

    if (surface === 'concrete') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1950 * jitter, now);
      filter.Q.value = 1.4;
      const d = landing ? 0.11 : 0.065;
      nGain.gain.setValueAtTime(0.24 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + d);
      noise.connect(filter).connect(nGain).connect(out);
      noise.start(now, Math.random() * 0.4, d + 0.02);
    } else if (surface === 'metal') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1650 * jitter, now);
      filter.Q.value = 3.2;
      const d = landing ? 0.14 : 0.085;
      nGain.gain.setValueAtTime(0.28 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + d);
      noise.connect(filter).connect(nGain).connect(out);
      noise.start(now, Math.random() * 0.4, d + 0.02);

      // Enhanced metallic clang / ring overtone
      const ring = ctx.createOscillator();
      const rGain = ctx.createGain();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime(780 * jitter, now);
      ring.frequency.exponentialRampToValueAtTime(420, now + 0.11);
      rGain.gain.setValueAtTime(0.16 * vol, now);
      rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      ring.connect(rGain).connect(out);
      ring.start(now);
      ring.stop(now + 0.13);
    } else if (surface === 'sand') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1350 * jitter, now);
      filter.Q.value = 0.7;
      const d = landing ? 0.16 : 0.105;
      nGain.gain.setValueAtTime(0.26 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + d);
      noise.connect(filter).connect(nGain).connect(out);
      noise.start(now, Math.random() * 0.4, d + 0.02);
    } else if (surface === 'wood') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(980 * jitter, now);
      filter.Q.value = 1.6;
      const d = landing ? 0.12 : 0.07;
      nGain.gain.setValueAtTime(0.2 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + d);
      noise.connect(filter).connect(nGain).connect(out);
      noise.start(now, Math.random() * 0.4, d + 0.02);
    } else if (surface === 'water') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(740 * jitter, now);
      filter.Q.value = 0.85;
      const d = landing ? 0.28 : 0.18;
      nGain.gain.setValueAtTime(0.38 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + d);
      noise.connect(filter).connect(nGain).connect(out);
      noise.start(now, Math.random() * 0.4, d + 0.03);

      // Water ripple splash plop layer
      const plop = ctx.createOscillator();
      const pGain = ctx.createGain();
      plop.type = 'sine';
      plop.frequency.setValueAtTime(320 * jitter, now);
      plop.frequency.exponentialRampToValueAtTime(140, now + 0.085);
      pGain.gain.setValueAtTime(0.18 * vol, now);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      plop.connect(pGain).connect(out);
      plop.start(now);
      plop.stop(now + 0.1);
    } else {
      // Enhanced Grass / soil crunch + leafy rustle
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1150 * jitter, now);
      filter.Q.value = 1.2;
      const d = landing ? 0.16 : 0.098;
      nGain.gain.setValueAtTime(0.28 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + d);
      noise.connect(filter).connect(nGain).connect(out);
      noise.start(now, Math.random() * 0.4, d + 0.02);

      // Leafy crackle micro-layer
      const leaf = ctx.createBufferSource();
      leaf.buffer = this.noiseBuffer;
      const lFilter = ctx.createBiquadFilter();
      lFilter.type = 'highpass';
      lFilter.frequency.value = 3200;
      const lGain = ctx.createGain();
      lGain.gain.setValueAtTime(0.12 * vol, now);
      lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      leaf.connect(lFilter).connect(lGain).connect(out);
      leaf.start(now, Math.random() * 0.5, 0.07);
    }

    // 3. Subtle toe-roll / tactical gear click when sprinting or enemy close
    if (sprinting || !isSelf) {
      const toeDelay = 0.028;
      const toe = ctx.createBufferSource();
      toe.buffer = this.noiseBuffer;
      const toeFilter = ctx.createBiquadFilter();
      toeFilter.type = 'highpass';
      toeFilter.frequency.value = surface === 'concrete' || surface === 'metal' ? 2400 : 1750;
      const toeGain = ctx.createGain();
      toeGain.gain.setValueAtTime(0.11 * vol, now + toeDelay);
      toeGain.gain.exponentialRampToValueAtTime(0.001, now + toeDelay + 0.045);
      toe.connect(toeFilter).connect(toeGain).connect(out);
      toe.start(now + toeDelay, Math.random() * 0.4, 0.06);
    }
  }

  public playLand(surface: FootstepSurface = 'grass', distance = 0, pan = 0) {
    this.playFootstep({ surface, landing: true, distance, pan });
  }

  public playJump(distance = 0, pan = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (distance > 36) return;
    const isSelf = distance <= 0.1;
    const distGain = isSelf ? 1 : Math.pow(Math.max(0.05, 1 - distance / 36), 1.3);
    const now = ctx.currentTime;
    const out = this.getSpatialOutput(ctx, pan);

    // Boot pushoff sole thump
    const thump = ctx.createOscillator();
    const gain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(96, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.09);
    gain.gain.setValueAtTime(0.18 * distGain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    thump.connect(gain).connect(out);
    thump.start(now);
    thump.stop(now + 0.11);

    // Tactical gear & cloth rustle push
    if (this.noiseBuffer) {
      const puff = ctx.createBufferSource();
      puff.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(750, now);
      filter.frequency.exponentialRampToValueAtTime(1450, now + 0.08);
      filter.Q.value = 1.1;
      const pGain = ctx.createGain();
      pGain.gain.setValueAtTime(0.11 * distGain, now);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      puff.connect(filter).connect(pGain).connect(out);
      puff.start(now, Math.random() * 0.35, 0.13);
    }

    // Occasional subtle exertion ("Hmph!") on ~24% of player jumps
    if (isSelf && Math.random() < 0.24) {
      this.playPlayerVoice('jump', { volume: 0.56, cooldownMs: 2400 });
    }
  }

  public stopBooyah() {
    if (this.booyahAudio) {
      if (!this.booyahAudio.paused) {
        this.booyahAudio.pause();
      }
      try {
        this.booyahAudio.currentTime = 0;
      } catch {
        // ignore if audio not yet seekable
      }
    }
  }

  private playBooyahSynth() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Celebratory Booyah brass/synth fanfare + bass drop
    const bass = ctx.createOscillator();
    const bGain = ctx.createGain();
    bass.type = 'sine';
    bass.frequency.setValueAtTime(130.81, now);
    bass.frequency.exponentialRampToValueAtTime(45, now + 0.55);
    bGain.gain.setValueAtTime(0.4, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    bass.connect(bGain).connect(ctx.destination);
    bass.start(now);
    bass.stop(now + 0.62);

    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx >= 3 ? 'sawtooth' : 'triangle';

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 3400;

      const t = now + idx * 0.095;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.68);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.7);
    });
  }

  public playBooyah(fullMusic = true) {
    if (!this.enabled) return;
    if (!fullMusic) {
      this.playBooyahSynth();
      return;
    }
    const audio = this.ensureBooyahAudio();
    try {
      audio.pause();
      audio.currentTime = 0;
    } catch {
      // ignore if audio not yet seekable
    }
    audio.play().catch(() => {
      this.playBooyahSynth();
    });
    this.playPlayerVoice('booyah', {
      volume: 1.0,
      cooldownMs: 1200,
      delaySec: 0.18,
      interrupt: true,
    });
  }

  public playDrumBeat() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.12);
    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playCountdownBeep(urgent = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = urgent ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(urgent ? 880 : 587.33, now);
    gain.gain.setValueAtTime(urgent ? 0.14 : 0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (urgent ? 0.14 : 0.09));
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playCakeOpen() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  public playEmoteSfx(emoteId?: string) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (emoteId === 'festa_estelar') {
      // Celebratory confetti pop + rising sparkling arpeggio chord
      const popOsc = ctx.createOscillator();
      const popGain = ctx.createGain();
      popOsc.type = 'triangle';
      popOsc.frequency.setValueAtTime(190, now);
      popOsc.frequency.exponentialRampToValueAtTime(62, now + 0.14);
      popGain.gain.setValueAtTime(0.24, now);
      popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      popOsc.connect(popGain).connect(ctx.destination);
      popOsc.start(now);
      popOsc.stop(now + 0.18);

      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1046.5, 1567.98];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = now + 0.06 + idx * 0.085;
        osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.14, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.36);
      });
      return;
    }

    if (emoteId === 'chicken_dance') {
      // Funny rhythmic chicken clucking / "cócócó"
      [0, 0.14, 0.28, 0.44, 0.72, 0.86, 1.0, 1.16, 1.5, 1.64, 1.8].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const t = now + offset;
        const startFreq = idx % 4 === 3 ? 680 : 520 + (idx % 2) * 60;
        osc.frequency.setValueAtTime(startFreq, t);
        osc.frequency.exponentialRampToValueAtTime(260, t + 0.08);
        gain.gain.setValueAtTime(0.18, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.11);
      });
      return;
    }

    if (emoteId === 'kungfu') {
      // Snappy martial arts whoosh + punch pop
      [0, 0.42].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        const t = now + offset;
        osc.frequency.setValueAtTime(340, t);
        osc.frequency.exponentialRampToValueAtTime(90, t + 0.16);
        gain.gain.setValueAtTime(0.16, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.2);
      });
      return;
    }

    if (emoteId === 'spin_jump') {
      // Rising acrobatic whoosh + heroic chime
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.45);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.5);
      return;
    }

    if (emoteId === 'applause') {
      // Rhythmic snappy claps
      [0, 0.16, 0.32, 0.48].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        const t = now + offset;
        osc.frequency.setValueAtTime(620, t);
        osc.frequency.exponentialRampToValueAtTime(180, t + 0.06);
        gain.gain.setValueAtTime(0.12, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.09);
      });
      return;
    }

    if (emoteId === 'flex' || emoteId === 'salute') {
      // Heroic power chord
      const notes = emoteId === 'flex' ? [196, 293.66, 392] : [392, 523.25, 659.25];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const t = now + idx * 0.04;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.36);
      });
      return;
    }

    if (emoteId === 'laugh') {
      // Playful bouncy staccato notes
      [440, 523.25, 440, 587.33, 440].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t = now + idx * 0.085;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.13, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.1);
      });
      return;
    }

    if (emoteId === 'breakdance') {
      // Funky vinyl scratch pulses + heavy kick drops
      [0, 0.22, 0.44, 0.88, 1.1, 1.32].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sawtooth' : 'sine';
        const t = now + offset;
        osc.frequency.setValueAtTime(idx % 2 === 0 ? 580 : 120, t);
        osc.frequency.exponentialRampToValueAtTime(idx % 2 === 0 ? 140 : 45, t + 0.14);
        gain.gain.setValueAtTime(0.16, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.18);
      });
      return;
    }

    if (emoteId === 'super_saiyan') {
      // Full 4.4s Goku-style Super Saiyan audio:
      // 1) Rising Ki aura hum + crackling flames (0 -> 2.3s)
      // 2) Explosive shockwave boom + roaring flame burst (2.3s)
      // 3) Formant-filtered "AAAAA" warrior scream with vibrato (2.25 -> 3.85s) -> clean fade out
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.85, now);
      master.gain.setValueAtTime(0.85, now + 3.85);
      master.gain.exponentialRampToValueAtTime(0.001, now + 4.45);
      master.connect(ctx.destination);

      // Filtered noise buffer for roaring Ki flames
      const noiseLen = Math.floor(ctx.sampleRate * 4.5);
      const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const flameNoise = ctx.createBufferSource();
      flameNoise.buffer = noiseBuf;
      const flameFilter = ctx.createBiquadFilter();
      flameFilter.type = 'bandpass';
      flameFilter.frequency.setValueAtTime(220, now);
      flameFilter.frequency.exponentialRampToValueAtTime(680, now + 2.3);
      flameFilter.frequency.exponentialRampToValueAtTime(1150, now + 2.55);
      flameFilter.frequency.exponentialRampToValueAtTime(340, now + 4.35);
      flameFilter.Q.value = 0.85;

      const flameGain = ctx.createGain();
      flameGain.gain.setValueAtTime(0.01, now);
      flameGain.gain.linearRampToValueAtTime(0.16, now + 2.15);
      flameGain.gain.linearRampToValueAtTime(0.32, now + 2.4);
      flameGain.gain.setValueAtTime(0.26, now + 3.75);
      flameGain.gain.exponentialRampToValueAtTime(0.001, now + 4.4);
      flameNoise.connect(flameFilter).connect(flameGain).connect(master);
      flameNoise.start(now);
      flameNoise.stop(now + 4.45);

      // Deep rising Ki sub rumble
      const sub = ctx.createOscillator();
      const sGain = ctx.createGain();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(52, now);
      sub.frequency.exponentialRampToValueAtTime(135, now + 2.25);
      sub.frequency.exponentialRampToValueAtTime(195, now + 2.55);
      sub.frequency.linearRampToValueAtTime(110, now + 4.2);
      const subLp = ctx.createBiquadFilter();
      subLp.type = 'lowpass';
      subLp.frequency.setValueAtTime(280, now);
      subLp.frequency.linearRampToValueAtTime(540, now + 2.4);
      sGain.gain.setValueAtTime(0.06, now);
      sGain.gain.linearRampToValueAtTime(0.22, now + 2.25);
      sGain.gain.linearRampToValueAtTime(0.28, now + 2.45);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 4.35);
      sub.connect(subLp).connect(sGain).connect(master);
      sub.start(now);
      sub.stop(now + 4.4);

      // Shockwave bass boom right at transformation climax (~2.3s)
      const boom = ctx.createOscillator();
      const bGain = ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(140, now + 2.28);
      boom.frequency.exponentialRampToValueAtTime(34, now + 2.95);
      bGain.gain.setValueAtTime(0.001, now + 2.26);
      bGain.gain.linearRampToValueAtTime(0.45, now + 2.3);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 3.05);
      boom.connect(bGain).connect(master);
      boom.start(now + 2.26);
      boom.stop(now + 3.1);

      // Electric golden aura shimmer rising before climax
      const surge = ctx.createOscillator();
      const suGain = ctx.createGain();
      surge.type = 'triangle';
      surge.frequency.setValueAtTime(220, now + 0.3);
      surge.frequency.exponentialRampToValueAtTime(980, now + 2.35);
      surge.frequency.exponentialRampToValueAtTime(1420, now + 3.5);
      suGain.gain.setValueAtTime(0.02, now + 0.3);
      suGain.gain.linearRampToValueAtTime(0.11, now + 2.25);
      suGain.gain.exponentialRampToValueAtTime(0.001, now + 3.9);
      surge.connect(suGain).connect(master);
      surge.start(now + 0.3);
      surge.stop(now + 3.95);

      // Formant-synthesized Goku-style "AAAAA!" scream at climax (2.25s -> 3.9s)
      const screamStart = now + 2.25;
      const screamEnd = now + 3.92;
      const vox1 = ctx.createOscillator();
      const vox2 = ctx.createOscillator();
      vox1.type = 'sawtooth';
      vox2.type = 'sawtooth';
      vox1.frequency.setValueAtTime(175, screamStart);
      vox1.frequency.exponentialRampToValueAtTime(335, screamStart + 0.28);
      vox1.frequency.linearRampToValueAtTime(365, screamStart + 1.05);
      vox1.frequency.exponentialRampToValueAtTime(270, screamEnd);

      vox2.frequency.setValueAtTime(177.5, screamStart);
      vox2.frequency.exponentialRampToValueAtTime(339, screamStart + 0.28);
      vox2.frequency.linearRampToValueAtTime(369, screamStart + 1.05);
      vox2.frequency.exponentialRampToValueAtTime(273, screamEnd);

      // Heroic vocal vibrato
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 6.2;
      lfoGain.gain.value = 11;
      lfo.connect(lfoGain);
      lfoGain.connect(vox1.frequency);
      lfoGain.connect(vox2.frequency);

      // Dual formant filters tuned to open shout vowel "A" (~730Hz & ~1120Hz)
      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(720, screamStart);
      f1.frequency.linearRampToValueAtTime(840, screamStart + 0.8);
      f1.Q.value = 3.2;

      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.setValueAtTime(1120, screamStart);
      f2.frequency.linearRampToValueAtTime(1320, screamStart + 0.8);
      f2.Q.value = 3.8;

      const voxGain = ctx.createGain();
      voxGain.gain.setValueAtTime(0.001, screamStart);
      voxGain.gain.linearRampToValueAtTime(0.32, screamStart + 0.14);
      voxGain.gain.setValueAtTime(0.28, screamEnd - 0.35);
      voxGain.gain.exponentialRampToValueAtTime(0.001, screamEnd);

      const voxMix = ctx.createGain();
      voxMix.gain.value = 0.65;
      vox1.connect(voxMix);
      vox2.connect(voxMix);
      voxMix.connect(f1).connect(voxGain);
      voxMix.connect(f2).connect(voxGain);
      voxGain.connect(master);

      lfo.start(screamStart);
      vox1.start(screamStart);
      vox2.start(screamStart);
      lfo.stop(screamEnd + 0.05);
      vox1.stop(screamEnd + 0.05);
      vox2.stop(screamEnd + 0.05);
      return;
    }

    if (emoteId === 'ninja_pose') {
      // Swift mystical wind chime + crisp shinobi blade swoosh
      [0, 0.18, 0.36].forEach((offset, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t = now + offset;
        osc.frequency.setValueAtTime(740 + i * 160, t);
        osc.frequency.exponentialRampToValueAtTime(1280, t + 0.18);
        gain.gain.setValueAtTime(0.13, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.24);
      });
      return;
    }

    if (emoteId === 'moonwalk') {
      // Smooth disco bass groove & hat snap
      [0, 0.25, 0.5, 0.75, 1.0].forEach((offset, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const t = now + offset;
        const freqs = [196, 220, 246.94, 261.63, 293.66];
        osc.frequency.setValueAtTime(freqs[i % freqs.length], t);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.22);
      });
      return;
    }

    const notes = emoteId === 'wave' ? [523.25, 659.25] : [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playStartLoadingSfx() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Futuristic tactical activation chime + upward power sweep
    const sweep = ctx.createOscillator();
    const sweepGain = ctx.createGain();
    sweep.type = 'triangle';
    sweep.frequency.setValueAtTime(190, now);
    sweep.frequency.exponentialRampToValueAtTime(640, now + 0.42);
    sweepGain.gain.setValueAtTime(0.18, now);
    sweepGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sweep.connect(sweepGain).connect(ctx.destination);
    sweep.start(now);
    sweep.stop(now + 0.5);

    const chimes = [523.25, 659.25, 783.99, 1046.5];
    chimes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.075;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  }

  public playBattleCrySfx() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. High-altitude wind rush during plane exit
    if (this.noiseBuffer) {
      const wind = ctx.createBufferSource();
      wind.buffer = this.noiseBuffer;
      wind.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(520, now);
      filter.frequency.exponentialRampToValueAtTime(1400, now + 1.4);
      filter.Q.value = 1.2;
      const wGain = ctx.createGain();
      wGain.gain.setValueAtTime(0.02, now);
      wGain.gain.linearRampToValueAtTime(0.24, now + 0.6);
      wGain.gain.exponentialRampToValueAtTime(0.001, now + 3.2);
      wind.connect(filter).connect(wGain).connect(ctx.destination);
      wind.start(now);
      wind.stop(now + 3.25);
    }

    // 2. Heroic drop-kick bass + rising battle horn fanfare at the shout moment
    const shoutAt = now + 0.95;
    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, shoutAt);
    sub.frequency.exponentialRampToValueAtTime(42, shoutAt + 0.65);
    subG.gain.setValueAtTime(0.36, shoutAt);
    subG.gain.exponentialRampToValueAtTime(0.001, shoutAt + 0.7);
    sub.connect(subG).connect(ctx.destination);
    sub.start(shoutAt);
    sub.stop(shoutAt + 0.72);

    const hornNotes = [293.66, 440, 587.33, 783.99];
    hornNotes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = i >= 2 ? 'sawtooth' : 'triangle';
      filter.type = 'lowpass';
      filter.frequency.value = 2800;
      const t = shoutAt + i * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
      osc.connect(filter).connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.88);
    });
  }

  public playZoneAlarm() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const delay = ctx.createDelay();
    delay.delayTime.value = 0.28;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.45;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.35;

    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wetGain);
    wetGain.connect(ctx.destination);

    [0, 0.4, 0.8].forEach((offset) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, t);
      osc.frequency.exponentialRampToValueAtTime(880, t + 0.2);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2200;

      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      gain.connect(delay);

      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  public playBusHorn(doubleHonk = true) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const blasts = doubleHonk
      ? [
          { start: 0, dur: 0.19 },
          { start: 0.25, dur: 0.44 },
        ]
      : [{ start: 0, dur: 0.36 }];

    blasts.forEach(({ start, dur }) => {
      const t = now + start;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1450, t);
      filter.Q.value = 1.4;

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.001, t);
      master.gain.linearRampToValueAtTime(0.24, t + 0.025);
      master.gain.setValueAtTime(0.22, t + Math.max(0.03, dur - 0.06));
      master.gain.exponentialRampToValueAtTime(0.001, t + dur);

      filter.connect(master).connect(ctx.destination);

      // Iconic dual-tone Fortnite Battle Bus brass horn (F4 + A4 + sub octave)
      [277.18, 349.23, 138.59].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 2 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(freq * 0.985, t);
        osc.frequency.linearRampToValueAtTime(freq, t + 0.035);
        const g = ctx.createGain();
        g.gain.value = idx === 2 ? 0.35 : 0.48;
        osc.connect(g).connect(filter);
        osc.start(t);
        osc.stop(t + dur + 0.03);
      });
    });
  }

  public playDownedSfx(
    isSquad = false,
    distance = 0,
    pan = 0,
    charId?: CharacterId
  ) {
    const ctx = this.ensureContext();
    if (!ctx || distance > 34) return;
    const now = ctx.currentTime;
    const out = this.getSpatialOutput(ctx, pan);
    const distAtten = distance <= 0.2 ? 1 : Math.pow(Math.max(0.05, 1 - distance / 34), 1.35);
    // Heavy knee-drop + gear collapse + strained downed cry
    const thud = ctx.createOscillator();
    const gain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(98, now);
    thud.frequency.exponentialRampToValueAtTime(32, now + 0.24);
    gain.gain.setValueAtTime(0.32 * distAtten, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    thud.connect(gain).connect(out);
    thud.start(now);
    thud.stop(now + 0.28);

    if (this.noiseBuffer) {
      const slide = ctx.createBufferSource();
      slide.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(520, now);
      bp.Q.value = 0.8;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.2 * distAtten, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      slide.connect(bp).connect(sg).connect(out);
      slide.start(now, Math.random() * 0.4, 0.25);
    }

    this.playPlayerVoice(isSquad ? 'squad_help' : 'downed', {
      persona: charId ? this.getPersonaForCharacter(charId) : undefined,
      volume: 0.92,
      distance,
      pan,
      cooldownMs: 1800,
      delaySec: 0.06,
      interrupt: distance <= 0.2,
    });
  }

  public playEnemyDownedSfx(distance: number, pan: number, charId?: CharacterId) {
    const ctx = this.ensureContext();
    if (!ctx || distance > 34) return;
    const now = ctx.currentTime;
    const out = this.getSpatialOutput(ctx, pan);
    const distAtten = distance <= 0.2 ? 1 : Math.pow(Math.max(0.05, 1 - distance / 34), 1.35);

    const thud = ctx.createOscillator();
    const gain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(92, now);
    thud.frequency.exponentialRampToValueAtTime(30, now + 0.22);
    gain.gain.setValueAtTime(0.28 * distAtten, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    thud.connect(gain).connect(out);
    thud.start(now);
    thud.stop(now + 0.25);

    this.playPlayerVoice(Math.random() < 0.5 ? 'pain_heavy' : 'pain_2', {
      persona: this.getPersonaForCharacter(charId),
      volume: 0.72,
      distance,
      pan,
      cooldownMs: 1600,
      delaySec: 0.04,
    });
  }

  public playReviveSfx(thankAlly = true) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392, 523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
    if (thankAlly) {
      this.playPlayerVoice('revive_thanks', {
        volume: 0.92,
        cooldownMs: 2500,
        delaySec: 0.22,
        interrupt: true,
      });
    }
  }

  public playSquadHelpPing() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [660, 880, 660].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.12);
    });
    this.playPlayerVoice('squad_help', {
      volume: 0.94,
      cooldownMs: 2800,
      delaySec: 0.12,
      interrupt: true,
    });
  }

  public playParachuteDeploy() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Crisp fabric canopy snap + upward air bloom
    const snap = ctx.createBufferSource();
    snap.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(320, now);
    bp.frequency.exponentialRampToValueAtTime(1180, now + 0.09);
    bp.frequency.exponentialRampToValueAtTime(280, now + 0.38);
    bp.Q.value = 0.95;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.02, now);
    g.gain.linearRampToValueAtTime(0.46, now + 0.055);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    snap.connect(bp).connect(g).connect(ctx.destination);
    snap.start(now, Math.random() * 0.3, 0.45);

    const punch = ctx.createOscillator();
    const pg = ctx.createGain();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(110, now);
    punch.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    pg.gain.setValueAtTime(0.3, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    punch.connect(pg).connect(ctx.destination);
    punch.start(now);
    punch.stop(now + 0.26);
  }

  public updateAirborneWind(active: boolean, fallSpeedAbs = 14, isParachute = false) {
    if (!active || !this.enabled) {
      this.stopAirborneWind();
      return;
    }
    const ctx = this.ensureContext(false);
    if (!ctx || !this.noiseBuffer) return;

    if (!this.windNode || !this.windFilter || !this.windGain) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 420;
      filter.Q.value = 0.7;
      const gain = ctx.createGain();
      gain.gain.value = 0.001;
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(ctx.currentTime);
      this.windNode = src;
      this.windFilter = filter;
      this.windGain = gain;
    }

    const norm = Math.min(1, Math.max(0.15, fallSpeedAbs / 22));
    const targetFreq = isParachute ? 310 + norm * 160 : 480 + norm * 620;
    const targetGain = isParachute ? 0.08 : 0.09 + norm * 0.14;
    this.windFilter.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.08);
    this.windGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.08);
  }

  public stopAirborneWind() {
    if (this.windNode) {
      try {
        this.windNode.stop();
        this.windNode.disconnect();
      } catch {
        // ignore
      }
      this.windNode = null;
    }
    this.windFilter = null;
    this.windGain = null;
  }

  public playChristmasChime() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [880, 1046.5, 1318.5, 1760].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playSnowballThrow() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const whoosh = ctx.createBufferSource();
    whoosh.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900, now);
    bp.frequency.exponentialRampToValueAtTime(2200, now + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    whoosh.connect(bp).connect(g).connect(ctx.destination);
    whoosh.start(now, Math.random() * 0.3, 0.16);
  }

  public playVendingBuy() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [784, 1046.5, 1318.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.05;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  public playFinisherStart() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(160, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.34);
    subGain.gain.setValueAtTime(0.32, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    sub.connect(subGain).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.38);

    const len = Math.floor(ctx.sampleRate * 0.24);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.22);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.24, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    noise.connect(filter).connect(ng).connect(ctx.destination);
    noise.start(now);
  }

  public playFinisherImpact(weaponId: WeaponId) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (weaponId === 'katana') {
      // Metallic katana slice + impact punch
      const len = Math.floor(ctx.sampleRate * 0.22);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'highpass';
      bp.frequency.setValueAtTime(1900, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.36, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      noise.connect(bp).connect(g).connect(ctx.destination);
      noise.start(now);

      const ring = ctx.createOscillator();
      const rg = ctx.createGain();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime(1480, now);
      ring.frequency.exponentialRampToValueAtTime(620, now + 0.28);
      rg.gain.setValueAtTime(0.22, now);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      ring.connect(rg).connect(ctx.destination);
      ring.start(now);
      ring.stop(now + 0.32);
    } else {
      this.playGunshot(weaponId, 0, 0);
    }
    this.playHitmarker(true, true);
  }

  public playWaterSplash(heavy = false, distance = 0, pan = 0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    if (distance > 50) return;
    const vol = (heavy ? 0.4 : 0.22) * (distance <= 0.1 ? 1 : Math.max(0.06, 1 - distance / 50));
    const now = ctx.currentTime;
    const out = this.getSpatialOutput(ctx, pan);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(heavy ? 620 : 880, now);
    bp.frequency.exponentialRampToValueAtTime(280, now + (heavy ? 0.38 : 0.2));
    bp.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.42 : 0.22));
    src.connect(bp).connect(gain).connect(out);
    src.start(now, Math.random() * 0.4, heavy ? 0.45 : 0.25);
  }

  public playJetpackThrust() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    src.connect(lp).connect(gain).connect(ctx.destination);
    src.start(now, Math.random() * 0.5, 0.12);
  }

  public playKuramaRoar() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Deep Kaiju Nine-Tails Fox Roar: multi-oscillator growl + filtered roar noise + sub-bass tremor
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.01, now);
    master.gain.linearRampToValueAtTime(0.55, now + 0.22);
    master.gain.setValueAtTime(0.5, now + 1.1);
    master.gain.exponentialRampToValueAtTime(0.001, now + 2.4);
    master.connect(ctx.destination);

    [54, 81, 118].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sawtooth' : idx === 1 ? 'square' : 'sawtooth';
      osc.frequency.setValueAtTime(freq * 1.35, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.62, now + 2.2);

      const lfo = ctx.createOscillator();
      lfo.frequency.value = 18 + idx * 7;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 12;
      lfo.connect(lfoGain).connect(osc.frequency);
      lfo.start(now);
      lfo.stop(now + 2.35);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(750, now);
      lp.frequency.exponentialRampToValueAtTime(220, now + 2.2);

      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.45 : 0.25;
      osc.connect(lp).connect(g).connect(master);
      osc.start(now);
      osc.stop(now + 2.4);
    });

    if (this.noiseBuffer) {
      const breath = ctx.createBufferSource();
      breath.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420, now);
      bp.frequency.linearRampToValueAtTime(880, now + 0.35);
      bp.frequency.exponentialRampToValueAtTime(190, now + 2.2);
      bp.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.42, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 2.25);
      breath.connect(bp).connect(ng).connect(master);
      breath.start(now, 0, 2.3);
    }
  }

  public playKamehameha(stage: 'charge' | 'fire') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (stage === 'charge') {
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc2.type = 'triangle';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.95);
      osc2.frequency.setValueAtTime(360, now);
      osc2.frequency.exponentialRampToValueAtTime(1120, now + 0.95);
      gain.gain.setValueAtTime(0.02, now);
      gain.gain.linearRampToValueAtTime(0.28, now + 0.85);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
      osc.connect(gain).connect(ctx.destination);
      osc2.connect(gain);
      osc.start(now);
      osc2.start(now);
      osc.stop(now + 1.06);
      osc2.stop(now + 1.06);
    } else {
      // Massive beam blast!
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(160, now);
      sub.frequency.exponentialRampToValueAtTime(42, now + 1.05);
      sg.gain.setValueAtTime(0.42, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
      sub.connect(sg).connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 1.12);

      if (this.noiseBuffer) {
        const beamNoise = ctx.createBufferSource();
        beamNoise.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1250, now);
        bp.frequency.exponentialRampToValueAtTime(420, now + 1.0);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.36, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
        beamNoise.connect(bp).connect(ng).connect(ctx.destination);
        beamNoise.start(now, 0, 1.08);
      }
    }
  }

  public playNinjaSkillSfx(kind: 'rasengan' | 'chidori') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (kind === 'chidori') {
      // Chirping lightning burst ("Thousand Birds")
      for (let i = 0; i < 6; i++) {
        const t = now + i * 0.08;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1400 + Math.random() * 1400, t);
        osc.frequency.exponentialRampToValueAtTime(520, t + 0.07);
        g.gain.setValueAtTime(0.14, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
        osc.connect(g).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.08);
      }
    } else {
      // Swirling wind chakra Rasengan whine -> impact
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.65);
      osc.frequency.exponentialRampToValueAtTime(110, now + 1.05);
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.12);
    }
  }

  public playElGatoUlt() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const url = `${(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}assets/audio/elgato_claude_ult.mp3`;

    // Dramatic sub-bass fury awakening punch underneath the real shout
    if (ctx) {
      const now = ctx.currentTime;
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(115, now);
      sub.frequency.exponentialRampToValueAtTime(42, now + 0.95);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(280, now);
      sg.gain.setValueAtTime(0.24, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
      sub.connect(lp).connect(sg).connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 1.05);
    }

    const playDecoded = (buf: AudioBuffer) => {
      if (!this.ctx) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(1.15, this.ctx.currentTime);
      src.connect(g).connect(this.ctx.destination);
      src.start(0);
    };

    if (this.elgatoUltBuffer && ctx) {
      playDecoded(this.elgatoUltBuffer);
      return;
    }

    // Immediate HTML5 playback so first press of Q has zero delay while decoding for future hits
    try {
      const audioEl = new Audio(url);
      audioEl.volume = 1.0;
      void audioEl.play().catch(() => {});
    } catch {
      // ignore fallback errors
    }

    if (ctx && !this.elgatoUltLoading) {
      this.elgatoUltLoading = fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((ab) => (ab && this.ctx ? this.ctx.decodeAudioData(ab) : null))
        .then((decoded) => {
          if (decoded) this.elgatoUltBuffer = decoded;
          return decoded;
        })
        .catch(() => null);
    }
  }

  private getVoiceProfile(persona: VoicePersona): {
    pitch: number;
    f1Shift: number;
    f2Shift: number;
    breath: number;
    rate: number;
    speechPitch: number;
  } {
    switch (persona) {
      case 'kael':
        // Bright, light, non-deep young fighter voice
        return { pitch: 1.18, f1Shift: 1.05, f2Shift: 1.1, breath: 0.9, rate: 1.06, speechPitch: 1.18 };
      case 'valk':
        return { pitch: 1.25, f1Shift: 1.08, f2Shift: 1.12, breath: 0.95, rate: 1.09, speechPitch: 1.22 };
      case 'krono':
        return { pitch: 0.78, f1Shift: 0.92, f2Shift: 0.9, breath: 1.1, rate: 0.94, speechPitch: 0.8 };
      case 'alok':
        return { pitch: 0.96, f1Shift: 0.98, f2Shift: 0.99, breath: 0.85, rate: 1.02, speechPitch: 0.96 };
      case 'kelly':
        return { pitch: 1.56, f1Shift: 1.18, f2Shift: 1.2, breath: 0.9, rate: 1.1, speechPitch: 1.38 };
      case 'hayato':
        return { pitch: 0.89, f1Shift: 0.95, f2Shift: 0.98, breath: 1.05, rate: 0.98, speechPitch: 0.9 };
      case 'wukong':
        return { pitch: 0.92, f1Shift: 0.96, f2Shift: 0.93, breath: 1.45, rate: 1.05, speechPitch: 0.93 };
      case 'rino':
        return { pitch: 1.12, f1Shift: 1.03, f2Shift: 1.06, breath: 0.95, rate: 1.04, speechPitch: 1.1 };
      case 'goku':
        return { pitch: 1.28, f1Shift: 1.08, f2Shift: 1.1, breath: 1.0, rate: 1.08, speechPitch: 1.24 };
      case 'naruto':
        return { pitch: 1.34, f1Shift: 1.1, f2Shift: 1.14, breath: 1.15, rate: 1.11, speechPitch: 1.28 };
      case 'sasuke':
        return { pitch: 0.99, f1Shift: 0.99, f2Shift: 1.02, breath: 0.9, rate: 0.97, speechPitch: 0.99 };
      case 'kakashi':
        return { pitch: 0.83, f1Shift: 0.94, f2Shift: 0.92, breath: 1.0, rate: 0.93, speechPitch: 0.85 };
      case 'elgato':
        return { pitch: 1.09, f1Shift: 1.02, f2Shift: 1.05, breath: 1.05, rate: 1.1, speechPitch: 1.09 };
      case 'boli':
        return { pitch: 1.24, f1Shift: 1.07, f2Shift: 1.12, breath: 0.92, rate: 1.12, speechPitch: 1.22 };
      case 'hana':
        return { pitch: 1.58, f1Shift: 1.18, f2Shift: 1.22, breath: 0.88, rate: 1.11, speechPitch: 1.42 };
    }
  }

  public getPersonaForCharacter(charId?: CharacterId): VoicePersona {
    if (!charId) return 'kael';
    return charId;
  }

  public setPlayerPersona(charId: CharacterId) {
    this.currentPersona = this.getPersonaForCharacter(charId);
    this.preloadPlayerVoices(this.currentPersona);
  }

  public preloadPlayerVoices(persona: VoicePersona = this.currentPersona) {
    if (this.ttsUnavailable || !this.enabled || this.preloadingPersonas.has(persona)) return;
    const ctx = this.ensureContext(false);
    if (!ctx) return;
    this.preloadingPersonas.add(persona);

    // Fetch ONLY clips already generated & cached on disk (0 Gemini API calls on startup)
    void (async () => {
      try {
        const res = await fetch(
          apiUrl(`/api/audio/player-voice-cached?persona=${encodeURIComponent(persona)}`)
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          cachedClips?: PlayerVoiceClip[];
          retryAfterSec?: number;
          ttsAvailable?: boolean;
        };
        if (data.ttsAvailable === false) {
          this.ttsUnavailable = true;
        }
        if (typeof data.retryAfterSec === 'number' && data.retryAfterSec > 0) {
          this.ttsCooldownUntil = Math.max(
            this.ttsCooldownUntil,
            Date.now() + data.retryAfterSec * 1000
          );
        }
        const clips = Array.isArray(data.cachedClips) ? data.cachedClips : [];
        for (const clip of clips) {
          void this.loadPlayerVoiceClip(persona, clip, true);
        }
      } catch {
        // Ignore transient network errors; local formant synth handles playback
      } finally {
        this.preloadingPersonas.delete(persona);
      }
    })();
  }

  private loadPlayerVoiceClip(
    persona: VoicePersona,
    clip: PlayerVoiceClip,
    cachedOnly = false
  ): Promise<AudioBuffer | null> {
    const key = `${persona}_${clip}`;
    const cached = this.playerVoiceBuffers.get(key);
    if (cached) return Promise.resolve(cached);
    if (cachedOnly && this.playerVoiceCachedMiss.has(key)) {
      return Promise.resolve(null);
    }
    if (!cachedOnly && (this.ttsUnavailable || Date.now() < this.ttsCooldownUntil)) {
      return Promise.resolve(null);
    }
    const inFlight = this.playerVoiceLoading.get(key);
    if (inFlight) return inFlight;

    const runFetch = async (): Promise<AudioBuffer | null> => {
      try {
        if (!cachedOnly && (this.ttsUnavailable || Date.now() < this.ttsCooldownUntil)) {
          return null;
        }
        const query = `clip=${encodeURIComponent(clip)}&persona=${encodeURIComponent(persona)}${
          cachedOnly ? '&cachedOnly=1' : ''
        }`;
        const res = await fetch(apiUrl(`/api/audio/player-voice?${query}`));
        if (res.status === 204) {
          this.playerVoiceCachedMiss.add(key);
          return null;
        }
        if (res.status === 429) {
          const retryHdr = Number(res.headers.get('Retry-After') || '0');
          let retrySec = Number.isFinite(retryHdr) && retryHdr > 0 ? retryHdr : 60;
          try {
            const body = (await res.json()) as { retryAfterSec?: number };
            if (typeof body.retryAfterSec === 'number' && body.retryAfterSec > 0) {
              retrySec = body.retryAfterSec;
            }
          } catch {
            // ignore JSON parse failure
          }
          this.ttsCooldownUntil = Math.max(this.ttsCooldownUntil, Date.now() + retrySec * 1000);
          return null;
        }
        if (res.status === 503) {
          this.ttsUnavailable = true;
          return null;
        }
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const ctx = this.ctx;
        if (!ctx) return null;
        const decoded = await ctx.decodeAudioData(arr);
        this.playerVoiceBuffers.set(key, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.playerVoiceLoading.delete(key);
      }
    };

    const task = cachedOnly
      ? runFetch()
      : (this.ttsFetchQueue = this.ttsFetchQueue.then(runFetch, runFetch)) as Promise<AudioBuffer | null>;

    this.playerVoiceLoading.set(key, task);
    return task;
  }

  private stopActivePlayerVoice() {
    if (this.activeVoiceStopFn) {
      try {
        this.activeVoiceStopFn();
      } catch {
        // ignore stop failure
      }
      this.activeVoiceStopFn = null;
    }
    this.activeVoiceUntilCtx = 0;
  }

  /**
   * Instant 0ms multi-formant vocal tract synthesizer (glottal pulse + aspirated breath + F1/F2 vowel resonators).
   * Sounds genuinely vocal ("Ai!", "Aargh!", "Hmph!", "Ugh!") before or without external TTS audio files.
   */
  private playFormantCry(
    clip: PlayerVoiceClip,
    persona: VoicePersona,
    vol = 0.8,
    pan = 0,
    delaySec = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const out = this.getSpatialOutput(ctx, pan);

    const vp = this.getVoiceProfile(persona);
    const pitchJitter = 0.96 + Math.random() * 0.08;
    const pMult = vp.pitch * pitchJitter;

    if (clip === 'booyah' || clip === 'squad_help' || clip === 'revive_thanks' || clip === 'christmas_cheer') {
      // Multi-syllable expressive PT-BR cadences
      const master = ctx.createGain();
      master.gain.setValueAtTime(1, now);
      master.connect(out);

      const syllables =
        clip === 'booyah'
          ? [
              { offset: 0.0, dur: 0.17, f0A: 185 * pMult, f0B: 245 * pMult, f1A: 480, f1B: 540, f2A: 920, f2B: 1080 },
              { offset: 0.18, dur: 0.38, f0A: 255 * pMult, f0B: 315 * pMult, f1A: 780, f1B: 840, f2A: 1260, f2B: 1420 },
            ]
          : clip === 'squad_help'
          ? [
              { offset: 0.0, dur: 0.2, f0A: 205 * pMult, f0B: 235 * pMult, f1A: 720, f1B: 520, f2A: 1220, f2B: 1650 },
              { offset: 0.24, dur: 0.18, f0A: 220 * pMult, f0B: 190 * pMult, f1A: 640, f1B: 420, f2A: 1320, f2B: 1850 },
              { offset: 0.45, dur: 0.36, f0A: 215 * pMult, f0B: 265 * pMult, f1A: 740, f1B: 480, f2A: 1260, f2B: 2040 },
            ]
          : clip === 'revive_thanks'
          ? [
              { offset: 0.0, dur: 0.16, f0A: 175 * pMult, f0B: 195 * pMult, f1A: 540, f1B: 380, f2A: 1020, f2B: 1450 },
              { offset: 0.19, dur: 0.18, f0A: 198 * pMult, f0B: 218 * pMult, f1A: 680, f1B: 720, f2A: 1180, f2B: 1360 },
              { offset: 0.41, dur: 0.28, f0A: 210 * pMult, f0B: 162 * pMult, f1A: 740, f1B: 520, f2A: 1200, f2B: 1080 },
            ]
          : [
              { offset: 0.0, dur: 0.18, f0A: 188 * pMult, f0B: 222 * pMult, f1A: 620, f1B: 420, f2A: 1450, f2B: 2050 },
              { offset: 0.22, dur: 0.2, f0A: 204 * pMult, f0B: 238 * pMult, f1A: 720, f1B: 760, f2A: 1260, f2B: 1440 },
              { offset: 0.46, dur: 0.28, f0A: 225 * pMult, f0B: 190 * pMult, f1A: 660, f1B: 440, f2A: 1180, f2B: 1520 },
            ];
      const stoppers: Array<() => void> = [];
      for (const syl of syllables) {
        const t = now + syl.offset;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.25 * vol, t + 0.02);
        g.gain.setValueAtTime(0.21 * vol, t + syl.dur * 0.48);
        g.gain.exponentialRampToValueAtTime(0.001, t + syl.dur);
        g.connect(master);

        const glottis = ctx.createOscillator();
        glottis.type = 'sawtooth';
        glottis.frequency.setValueAtTime(syl.f0A, t);
        glottis.frequency.exponentialRampToValueAtTime(Math.max(45, syl.f0B), t + syl.dur);

        const f1 = ctx.createBiquadFilter();
        f1.type = 'bandpass';
        f1.frequency.setValueAtTime(syl.f1A, t);
        f1.frequency.exponentialRampToValueAtTime(syl.f1B, t + syl.dur);
        f1.Q.value = 5.2;

        const f2 = ctx.createBiquadFilter();
        f2.type = 'bandpass';
        f2.frequency.setValueAtTime(syl.f2A, t);
        f2.frequency.exponentialRampToValueAtTime(syl.f2B, t + syl.dur);
        f2.Q.value = 7.0;

        glottis.connect(f1).connect(g);
        glottis.connect(f2).connect(g);
        glottis.start(t);
        glottis.stop(t + syl.dur + 0.02);
        stoppers.push(() => {
          try {
            glottis.stop();
          } catch {
            // ignore
          }
        });
      }

      const totalDur = clip === 'booyah' ? 0.6 : 0.86;
      this.activeVoiceUntilCtx = now + totalDur;
      this.activeVoiceLastEndMs = performance.now() + (delaySec + totalDur) * 1000;
      this.activeVoiceStopFn = () => {
        for (const fn of stoppers) fn();
        try {
          master.disconnect();
        } catch {
          // ignore
        }
      };
      return;
    }

    let dur = 0.22;
    let f0Start = 185 * pMult;
    let f0End = 132 * pMult;
    let f1Start = 760;
    let f1End = 340;
    let f2Start = 1240;
    let f2End = 2120;
    let breathAmt = 0.14;

    if (clip === 'pain_1') {
      // Crisp "Ai!" (/a/ -> /i/)
      dur = 0.19;
      f0Start = 210 * pMult;
      f0End = 148 * pMult;
      f1Start = 780;
      f1End = 330;
      f2Start = 1260;
      f2End = 2200;
      breathAmt = 0.16;
    } else if (clip === 'pain_2') {
      // Short grunt "Augh!" (/a/ -> /u/)
      dur = 0.23;
      f0Start = 188 * pMult;
      f0End = 112 * pMult;
      f1Start = 720;
      f1End = 420;
      f2Start = 1140;
      f2End = 820;
      breathAmt = 0.22;
    } else if (clip === 'pain_heavy') {
      // Heavy grunt "Aaaaugh!"
      dur = 0.34;
      f0Start = 222 * pMult;
      f0End = 98 * pMult;
      f1Start = 760;
      f1End = 410;
      f2Start = 1180;
      f2End = 780;
      breathAmt = 0.26;
    } else if (clip === 'death') {
      // Trailing "Aaaargh..." groan
      dur = 0.56;
      f0Start = 175 * pMult;
      f0End = 74 * pMult;
      f1Start = 710;
      f1End = 430;
      f2Start = 1120;
      f2End = 820;
      breathAmt = 0.28;
    } else if (clip === 'downed') {
      // Strained "Augh..." fall groan
      dur = 0.38;
      f0Start = 176 * pMult;
      f0End = 92 * pMult;
      f1Start = 660;
      f1End = 400;
      f2Start = 1100;
      f2End = 790;
      breathAmt = 0.24;
    } else if (clip === 'jump') {
      // Short athletic "Hmph!"
      dur = 0.1;
      f0Start = 165 * pMult;
      f0End = 118 * pMult;
      f1Start = 360;
      f1End = 290;
      f2Start = 980;
      f2End = 780;
      breathAmt = 0.26;
    } else if (clip === 'bomb_fly') {
      // Short sharp "Augh!" impact grunt (no "eitaaa")
      dur = 0.27;
      f0Start = 205 * pMult;
      f0End = 104 * pMult;
      f1Start = 750;
      f1End = 410;
      f2Start = 1170;
      f2End = 780;
      breathAmt = 0.26;
    } else if (clip === 'zone_cough') {
      dur = 0.18;
      f0Start = 148 * pMult;
      f0End = 92 * pMult;
      f1Start = 580;
      f1End = 420;
      f2Start = 1200;
      f2End = 900;
      breathAmt = 0.42;
    } else if (clip === 'heal') {
      dur = 0.32;
      f0Start = 152 * pMult;
      f0End = 122 * pMult;
      f1Start = 720;
      f1End = 620;
      f2Start = 1180;
      f2End = 1080;
      breathAmt = 0.35;
    } else {
      // kill_1 / kill_head ("Boa!" / "Capa!")
      dur = 0.24;
      f0Start = 175 * pMult;
      f0End = 225 * pMult;
      f1Start = 680;
      f1End = 760;
      f2Start = 1050;
      f2End = 1320;
      breathAmt = 0.14;
    }

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, now);
    master.gain.linearRampToValueAtTime(0.26 * vol, now + 0.018);
    master.gain.setValueAtTime(0.22 * vol, now + dur * 0.45);
    master.gain.exponentialRampToValueAtTime(0.001, now + dur);
    master.connect(out);

    // Glottal source (warm sawtooth + natural sub-harmonic)
    const glottis = ctx.createOscillator();
    glottis.type = 'sawtooth';
    glottis.frequency.setValueAtTime(f0Start, now);
    glottis.frequency.exponentialRampToValueAtTime(Math.max(45, f0End), now + dur);

    // Vocal formant F1 & F2 filters (shifted uniquely per character)
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(f1Start * vp.f1Shift, now);
    f1.frequency.exponentialRampToValueAtTime(Math.max(120, f1End * vp.f1Shift), now + dur);
    f1.Q.value = 5.2;

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(f2Start * vp.f2Shift, now);
    f2.frequency.exponentialRampToValueAtTime(Math.max(240, f2End * vp.f2Shift), now + dur);
    f2.Q.value = 7.0;

    const f1Gain = ctx.createGain();
    f1Gain.gain.value = 1.15;
    const f2Gain = ctx.createGain();
    f2Gain.gain.value = 0.65;

    glottis.connect(f1).connect(f1Gain).connect(master);
    glottis.connect(f2).connect(f2Gain).connect(master);
    glottis.start(now);
    glottis.stop(now + dur + 0.02);

    // Aspirated vocal breath turbulence
    let air: AudioBufferSourceNode | null = null;
    if (this.noiseBuffer) {
      air = ctx.createBufferSource();
      air.buffer = this.noiseBuffer;
      const airBp = ctx.createBiquadFilter();
      airBp.type = 'bandpass';
      airBp.frequency.setValueAtTime(1750 * vp.f2Shift, now);
      airBp.Q.value = 1.3;
      const airGain = ctx.createGain();
      airGain.gain.value = breathAmt * vp.breath;
      air.connect(airBp).connect(airGain).connect(master);
      air.start(now, Math.random() * 0.4, dur + 0.03);
    }

    this.activeVoiceUntilCtx = now + dur;
    this.activeVoiceLastEndMs = performance.now() + (delaySec + dur) * 1000;
    this.activeVoiceStopFn = () => {
      try {
        glottis.stop();
      } catch {
        // ignore
      }
      try {
        air?.stop();
      } catch {
        // ignore
      }
      try {
        master.disconnect();
      } catch {
        // ignore
      }
    };
  }

  public playPlayerVoice(
    clip: PlayerVoiceClip,
    opts?: {
      persona?: VoicePersona;
      volume?: number;
      pan?: number;
      distance?: number;
      cooldownMs?: number;
      delaySec?: number;
      skipFormantFallback?: boolean;
      interrupt?: boolean;
    }
  ) {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const distance = opts?.distance ?? 0;
    if (distance > 34) return;
    const isSelf = distance <= 0.2;
    const distAtten = isSelf ? 1 : Math.pow(Math.max(0.05, 1 - distance / 34), 1.35);
    const vol = (opts?.volume ?? 0.85) * distAtten;
    if (vol < 0.02) return;

    const priority =
      Boolean(opts?.interrupt) || clip === 'death' || clip === 'downed' || clip === 'bomb_fly' || clip === 'booyah';
    const nowMs = performance.now();

    // Strict Single-Voice Lock: NEVER overlap two voices or talk over the announcer
    if (nowMs < this.announcerUntilMs) {
      if (!isSelf || !priority) return;
    }
    if (ctx.currentTime < this.activeVoiceUntilCtx) {
      if (priority && isSelf) {
        this.stopActivePlayerVoice();
      } else {
        return;
      }
    }
    const minPauseMs = isSelf ? 650 : 1400;
    if (!priority && nowMs < this.activeVoiceLastEndMs + minPauseMs) {
      return;
    }

    const cooldownKey = isSelf ? `self_${clip.split('_')[0]}` : `bot_${clip.split('_')[0]}`;
    const cd = opts?.cooldownMs ?? 1200;
    const prevAt = this.lastVoiceCooldown.get(cooldownKey) ?? 0;
    if (nowMs - prevAt < cd) return;
    this.lastVoiceCooldown.set(cooldownKey, nowMs);

    const persona = opts?.persona ?? this.currentPersona;
    const delaySec = opts?.delaySec ?? 0;
    const pan = opts?.pan ?? 0;
    const key = `${persona}_${clip}`;
    const buf = this.playerVoiceBuffers.get(key);

    if (buf) {
      const vp = this.getVoiceProfile(persona);
      const startAt = ctx.currentTime + delaySec;
      const rate = vp.rate * (0.97 + Math.random() * 0.06);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.min(1.2, vol), startAt);
      const out = this.getSpatialOutput(ctx, pan);
      src.connect(gain).connect(out);
      src.start(startAt);

      const durSec = buf.duration / rate;
      this.activeVoiceUntilCtx = startAt + durSec;
      this.activeVoiceLastEndMs = nowMs + (delaySec + durSec) * 1000;
      this.activeVoiceStopFn = () => {
        try {
          src.stop();
          src.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      };
      return;
    }

    // Fetch cached-only for distant bots; lazy-generate at most 1 at a time for local player if not cooling down
    if (isSelf) {
      if (!this.ttsUnavailable && Date.now() >= this.ttsCooldownUntil) {
        void this.loadPlayerVoiceClip(persona, clip, false);
      }
    } else {
      void this.loadPlayerVoiceClip(persona, clip, true);
    }

    if (clip === 'booyah' && isSelf && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const vp = this.getVoiceProfile(persona);
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance('Boyahh!');
        utter.lang = 'pt-BR';
        utter.rate = Math.min(1.3, vp.rate * 1.04);
        utter.pitch = vp.speechPitch;
        utter.volume = Math.min(1, Math.max(0.25, vol));
        const voices = window.speechSynthesis.getVoices();
        const ptVoice = voices.find((v) => v.lang.toLowerCase().startsWith('pt'));
        if (ptVoice) utter.voice = ptVoice;
        const speakFn = () => {
          if (!this.enabled) return;
          try {
            window.speechSynthesis.speak(utter);
          } catch {
            // ignore speech fallback errors
          }
        };
        if (delaySec > 0.02) {
          window.setTimeout(speakFn, Math.round(delaySec * 1000));
        } else {
          speakFn();
        }
        this.activeVoiceLastEndMs = nowMs + (delaySec + 0.9) * 1000;
        return;
      } catch {
        // fall back to formant synth below
      }
    }

    if (!opts?.skipFormantFallback) {
      this.playFormantCry(clip, persona, vol, pan, delaySec);
    }
  }

  public playPlayerDeath(isExplosion = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Heavy fatal thump + cloth impact + real death groan
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isExplosion ? 105 : 88, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.35);
    sg.gain.setValueAtTime(0.42, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    sub.connect(sg).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.4);

    this.playPlayerVoice(isExplosion ? 'pain_heavy' : 'death', {
      volume: 1.0,
      cooldownMs: 250,
      delaySec: 0.05,
    });
  }

  public playBombLaunchVoice(distance = 0, pan = 0, charId?: CharacterId) {
    this.playPlayerVoice(Math.random() < 0.48 ? 'pain_1' : 'bomb_fly', {
      persona: charId ? this.getPersonaForCharacter(charId) : undefined,
      volume: distance <= 0.2 ? 0.92 : 0.72,
      distance,
      pan,
      cooldownMs: 900,
      delaySec: 0.04,
      interrupt: distance <= 0.2,
    });
  }

  public playRagdollImpact(intensity = 0.75, inWater = false, distance = 0, pan = 0) {
    const ctx = this.ensureContext();
    if (!ctx || distance > 38) return;
    const distGain = distance <= 0.2 ? 1 : Math.pow(Math.max(0.05, 1 - distance / 38), 1.4);
    const vol = Math.min(1.1, Math.max(0.15, intensity)) * distGain;
    if (vol < 0.025) return;

    if (inWater) {
      this.playWaterSplash(intensity > 0.8);
      return;
    }

    const now = ctx.currentTime;
    const out = this.getSpatialOutput(ctx, pan);

    // Heavy limp torso/limb thud on dirt/concrete
    const thud = ctx.createOscillator();
    const tGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(84 + Math.random() * 18, now);
    thud.frequency.exponentialRampToValueAtTime(26, now + 0.14);
    tGain.gain.setValueAtTime(0.32 * vol, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    thud.connect(tGain).connect(out);
    thud.start(now);
    thud.stop(now + 0.18);

    if (this.noiseBuffer) {
      const slap = ctx.createBufferSource();
      slap.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420 + Math.random() * 180, now);
      bp.Q.value = 0.95;
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.24 * vol, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      slap.connect(bp).connect(sGain).connect(out);
      slap.start(now, Math.random() * 0.4, 0.15);
    }
  }

  public playBulletWhiz(distance = 2.0, pan = 0) {
    const perfNow = performance.now();
    if (perfNow - this.lastWhizAt < 110) return;
    this.lastWhizAt = perfNow;

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || distance > 7.5) return;
    const vol = Math.max(0.05, (1 - distance / 7.5) * 0.34);
    const now = ctx.currentTime;
    const out = this.getSpatialOutput(ctx, pan);

    // Supersonic Doppler air snap
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3400, now);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.11);
    bp.Q.value = 2.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.02, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.022);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    src.connect(bp).connect(g).connect(out);
    src.start(now, Math.random() * 0.4, 0.14);
  }

  public playBotVoiceReaction(
    kind: 'pain' | 'headshot' | 'death',
    distance: number,
    pan: number,
    charId?: CharacterId
  ) {
    const perfNow = performance.now();
    if (perfNow - this.lastBotVoiceAt < 2600) return;
    if (kind === 'pain' && Math.random() > 0.35) return;
    this.lastBotVoiceAt = perfNow;

    const persona = this.getPersonaForCharacter(charId);
    const clip: PlayerVoiceClip =
      kind === 'death' ? 'death' : kind === 'headshot' ? 'pain_heavy' : Math.random() < 0.6 ? 'pain_1' : 'pain_2';
    this.playPlayerVoice(clip, {
      persona,
      volume: kind === 'death' ? 0.72 : 0.56,
      distance,
      pan,
      cooldownMs: 2200,
    });
  }

  public playLowHpHeartbeat(hpRatio: number) {
    const perfNow = performance.now();
    if (perfNow - this.lastHeartbeatAt < 820) return;
    this.lastHeartbeatAt = perfNow;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = Math.min(0.26, Math.max(0.06, (0.45 - hpRatio) * 0.58));

    [0, 0.22].forEach((offset, idx) => {
      const t = now + offset;
      const thump = ctx.createOscillator();
      const g = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(idx === 0 ? 64 : 56, t);
      thump.frequency.exponentialRampToValueAtTime(28, t + 0.12);
      g.gain.setValueAtTime(vol * (idx === 0 ? 1 : 0.72), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      thump.connect(g).connect(ctx.destination);
      thump.start(t);
      thump.stop(t + 0.16);
    });
  }

  public playC4Plant() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Tactile Velcro/magnetic slap + sharp arming beep
    const thud = ctx.createOscillator();
    const tg = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(160, now);
    thud.frequency.exponentialRampToValueAtTime(52, now + 0.08);
    tg.gain.setValueAtTime(0.32, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    thud.connect(tg).connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.1);

    const beep = ctx.createOscillator();
    const bg = ctx.createGain();
    beep.type = 'square';
    beep.frequency.setValueAtTime(1750, now + 0.07);
    bg.gain.setValueAtTime(0.11, now + 0.07);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    beep.connect(bg).connect(ctx.destination);
    beep.start(now + 0.07);
    beep.stop(now + 0.17);
  }

  public playC4DetonateTrigger() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.09, 0.18].forEach((off, idx) => {
      const t = now + off;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 2 ? 2650 : 2100, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.075);
    });
  }

  public playPartBreak(distance = 0, pan = 0) {
    const ctx = this.ensureContext();
    if (!ctx || distance > 85) return;
    const now = ctx.currentTime;
    const distGain = distance <= 1 ? 1 : Math.pow(Math.max(0.06, 1 - distance / 85), 1.3);
    const out = this.getSpatialOutput(ctx, pan);

    const len = Math.floor(ctx.sampleRate * 0.24);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.5);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(320 + Math.random() * 240, now);
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.45 * distGain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(bp).connect(g).connect(out);
    src.start(now);
  }

  public playBuildingCollapseRumble(intensity = 1.0, distance = 0, pan = 0) {
    const ctx = this.ensureContext();
    if (!ctx || distance > 220) return;
    const now = ctx.currentTime;
    const distGain = distance <= 5 ? 1 : Math.pow(Math.max(0.08, 1 - distance / 220), 1.15);
    const vol = Math.min(1.15, 0.52 + intensity * 0.42) * distGain;
    const out = this.getSpatialOutput(ctx, pan);

    // Deep earthquake sub-rumble
    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(52, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 2.4);
    const subLp = ctx.createBiquadFilter();
    subLp.type = 'lowpass';
    subLp.frequency.setValueAtTime(115, now);
    subG.gain.setValueAtTime(0.02, now);
    subG.gain.linearRampToValueAtTime(vol * 0.58, now + 0.14);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 2.65);
    sub.connect(subLp).connect(subG).connect(out);
    sub.start(now);
    sub.stop(now + 2.75);

    // Cascading concrete & steel debris wash
    const dur = 2.6;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const flutter = 0.72 + 0.28 * Math.sin(t * 48) * Math.sin(t * 17);
      const env = t < 0.08 ? t / 0.08 : Math.pow(1 - (t - 0.08) / 0.92, 1.35);
      data[i] = (Math.random() * 2 - 1) * env * flutter;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(980, now);
    lp.frequency.exponentialRampToValueAtTime(190, now + dur);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.72, now);
    noise.connect(lp).connect(ng).connect(out);
    noise.start(now);
  }
}

export const gameAudio = new TacticalAudio();
