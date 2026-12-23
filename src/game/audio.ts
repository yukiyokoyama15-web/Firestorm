import lobbyThemeUrl from '../../02 - Free Fire Lobby_ Electronic Guitar.mp3';
import battleBusThemeUrl from '../../2-02 - Battle Bus.mp3';
import booyahThemeUrl from '../../08 - Free Fire_ Booyah.mp3';
import awmShotUrl from '../../awp-shoot-sound-effect-cs_go_NQCbb6C.mp3';
import reloadShotgunUrl from '../../recarregando-espingarda.mp3';
import { WeaponId } from './types';

export type FootstepSurface = 'grass' | 'concrete' | 'wood' | 'metal' | 'sand' | 'water';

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
  private battleBusWanted = false;
  private battleBusAudio: HTMLAudioElement | null = null;
  private booyahAudio: HTMLAudioElement | null = null;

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

    const buffer = this.announcerBuffers.get(line);
    if (ctx && buffer) {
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
    if (this.lobbyWanted && this.enabled) {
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
      this.stopBattleBusMusicLoop();
      this.stopBooyah();
      this.stopAnnouncer();
    } else {
      if (this.lobbyWanted) this.tryStartLobbyLoop();
      if (this.battleBusWanted) this.tryStartBattleBusLoop();
    }
  }

  public setLobbyMusic(wanted: boolean) {
    this.lobbyWanted = wanted;
    if (!wanted || !this.enabled) {
      this.stopLobbyMusicLoop();
      return;
    }
    this.tryStartLobbyLoop();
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
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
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
    }
  }

  public playReload() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (this.reloadBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.reloadBuffer;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.46, now);
      src.connect(gain).connect(ctx.destination);
      src.start(now);
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.setValueAtTime(780, now + 0.08);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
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

  public playEquip() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(560, now + 0.065);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2400;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.09, now + 0.02);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      noise.connect(filter).connect(nGain).connect(ctx.destination);
      noise.start(now + 0.02);
      noise.stop(now + 0.095);
    }
  }

  public playScopeToggle(aiming: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(aiming ? 680 : 1040, now);
    osc.frequency.exponentialRampToValueAtTime(aiming ? 1240 : 520, now + 0.06);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playCrouch() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.07);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playEmptyMag() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.032);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.042);
  }

  public playPlayerHit(isHeadshot: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(isHeadshot ? 210 : 145, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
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
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(98, now + 0.16);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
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
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      gain.gain.setValueAtTime(0.12, now + i * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.27);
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
    const distGain = distance <= 0.1 ? 1 : Math.pow(Math.max(0.05, 1 - distance / 36), 1.3);
    const now = ctx.currentTime;
    const out = this.getSpatialOutput(ctx, pan);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.12);
    gain.gain.setValueAtTime(0.09 * distGain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.15);

    if (this.noiseBuffer) {
      const puff = ctx.createBufferSource();
      puff.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1100;
      const pGain = ctx.createGain();
      pGain.gain.setValueAtTime(0.07 * distGain, now);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      puff.connect(filter).connect(pGain).connect(out);
      puff.start(now, Math.random() * 0.3, 0.11);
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

  public playDownedSfx() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.45);
    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playReviveSfx() {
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
}

export const gameAudio = new TacticalAudio();
