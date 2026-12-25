import fs from 'node:fs';
import path from 'node:path';

const SR = 44100;
const STEP_DUR = 0.25; // 120 BPM 8th-note grid
const TOTAL_STEPS = 384;
const TAIL_SECS = 3.2;
const TOTAL_SAMPLES = Math.ceil((TOTAL_STEPS * STEP_DUR + TAIL_SECS) * SR);

const dryL = new Float32Array(TOTAL_SAMPLES);
const dryR = new Float32Array(TOTAL_SAMPLES);
const wetSendL = new Float32Array(TOTAL_SAMPLES);
const wetSendR = new Float32Array(TOTAL_SAMPLES);

// Deterministic noise buffer (2.0s)
const noiseLen = SR * 2;
const noiseBuf = new Float32Array(noiseLen);
let seed = 20261225;
for (let i = 0; i < noiseLen; i++) {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  noiseBuf[i] = (seed / 4294967296) * 2 - 1;
}

function addSample(startSec: number, durSec: number, pan: number, wetMix: number, fn: (t: number) => number) {
  const s0 = Math.max(0, Math.floor(startSec * SR));
  const s1 = Math.min(TOTAL_SAMPLES - 1, Math.floor((startSec + durSec) * SR));
  const angle = (Math.max(-1, Math.min(1, pan)) + 1) * (Math.PI * 0.25);
  const gL = Math.cos(angle);
  const gR = Math.sin(angle);
  for (let i = s0; i <= s1; i++) {
    const t = i / SR - startSec;
    if (t < 0) continue;
    const v = fn(t);
    dryL[i] += v * gL;
    dryR[i] += v * gR;
    if (wetMix > 0) {
      wetSendL[i] += v * gL * wetMix;
      wetSendR[i] += v * gR * wetMix;
    }
  }
}

// Biquad bandpass/lowpass helper for per-voice synthesis
function synthBiquadTone(
  startSec: number,
  durSec: number,
  pan: number,
  wetMix: number,
  mode: 'lowpass' | 'bandpass' | 'highpass',
  cutoffStart: number,
  cutoffEnd: number,
  q: number,
  getRawSample: (t: number) => number,
  getEnv: (t: number) => number
) {
  const s0 = Math.max(0, Math.floor(startSec * SR));
  const s1 = Math.min(TOTAL_SAMPLES - 1, Math.floor((startSec + durSec) * SR));
  const angle = (Math.max(-1, Math.min(1, pan)) + 1) * (Math.PI * 0.25);
  const gL = Math.cos(angle);
  const gR = Math.sin(angle);

  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = s0; i <= s1; i++) {
    const t = i / SR - startSec;
    if (t < 0) continue;
    const frac = Math.min(1, t / Math.max(0.001, durSec));
    const fc = Math.max(40, Math.min(SR * 0.45, cutoffStart + (cutoffEnd - cutoffStart) * frac));
    const w0 = (2 * Math.PI * fc) / SR;
    const cosw = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Math.max(0.1, q));
    const a0 = 1 + alpha;
    let b0 = 0, b1 = 0, b2 = 0;
    if (mode === 'lowpass') {
      b0 = (1 - cosw) * 0.5;
      b1 = 1 - cosw;
      b2 = (1 - cosw) * 0.5;
    } else if (mode === 'highpass') {
      b0 = (1 + cosw) * 0.5;
      b1 = -(1 + cosw);
      b2 = (1 + cosw) * 0.5;
    } else {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
    }
    const a1 = -2 * cosw;
    const a2 = 1 - alpha;

    const x = getRawSample(t);
    const y = (b0 / a0) * x + (b1 / a0) * x1 + (b2 / a0) * x2 - (a1 / a0) * y1 - (a2 / a0) * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;

    const out = y * getEnv(t);
    dryL[i] += out * gL;
    dryR[i] += out * gR;
    if (wetMix > 0) {
      wetSendL[i] += out * gL * wetMix;
      wetSendR[i] += out * gR * wetMix;
    }
  }
}

function tri(phase: number): number {
  const p = phase - Math.floor(phase);
  return 1 - 4 * Math.abs(Math.round(p - 0.25) - (p - 0.25));
}

function saw(phase: number): number {
  const p = phase - Math.floor(phase);
  return 2 * p - 1;
}

function adsr(t: number, atk: number, holdEnd: number, relEnd: number, peak: number): number {
  if (t <= 0) return 0;
  if (t < atk) return (t / Math.max(0.001, atk)) * peak;
  if (t < holdEnd) return peak * Math.pow(0.004, (t - atk) / Math.max(0.01, relEnd - atk));
  if (t < relEnd) return peak * Math.pow(0.002, (t - atk) / Math.max(0.01, relEnd - atk));
  return 0;
}

function padEnv(t: number, atk: number, sustainStart: number, relStart: number, endSec: number, peak: number): number {
  if (t <= 0 || t >= endSec) return 0;
  if (t < atk) return (t / atk) * peak;
  if (t < relStart) {
    const p = (t - atk) / Math.max(0.01, relStart - atk);
    return peak * (1 - 0.15 * p);
  }
  const p = (t - relStart) / Math.max(0.01, endSec - relStart);
  return peak * 0.85 * Math.max(0, 1 - p);
}

// Melodies & Chords exact match to src/game/audio.ts
const melodyA: Record<number, [number, number]> = {
  0: [523.25, 0.22], 2: [880.0, 0.22], 4: [880.0, 0.2], 6: [783.99, 0.22],
  8: [698.46, 0.34], 12: [783.99, 0.22], 14: [880.0, 0.24], 16: [932.33, 0.24],
  18: [1046.5, 0.24], 20: [1174.66, 0.28], 22: [1046.5, 0.24], 24: [880.0, 0.44],
  28: [783.99, 0.26], 32: [698.46, 0.22], 34: [880.0, 0.22], 36: [1046.5, 0.26],
  38: [932.33, 0.22], 40: [880.0, 0.28], 42: [783.99, 0.22], 44: [698.46, 0.32],
  48: [783.99, 0.22], 50: [880.0, 0.22], 52: [932.33, 0.24], 54: [783.99, 0.24],
  56: [698.46, 0.58], 60: [1046.5, 0.18], 62: [880.0, 0.18],
};

const melodyB: Record<number, [number, number]> = {
  0: [1046.5, 0.24], 2: [1046.5, 0.2], 4: [1174.66, 0.28], 6: [1046.5, 0.22],
  8: [880.0, 0.36], 12: [932.33, 0.22], 14: [1046.5, 0.22], 16: [1174.66, 0.26],
  18: [1318.51, 0.24], 20: [1396.91, 0.36], 22: [1318.51, 0.22], 24: [1174.66, 0.26],
  26: [1046.5, 0.24], 28: [932.33, 0.26], 30: [880.0, 0.22], 32: [932.33, 0.26],
  34: [1046.5, 0.22], 36: [932.33, 0.24], 38: [880.0, 0.24], 40: [783.99, 0.34],
  44: [698.46, 0.24], 46: [783.99, 0.24], 48: [880.0, 0.24], 50: [932.33, 0.24],
  52: [1046.5, 0.28], 54: [1174.66, 0.26], 56: [1396.91, 0.56], 60: [1046.5, 0.2], 62: [783.99, 0.2],
};

const melodyC: Record<number, [number, number]> = {
  0: [587.33, 0.34], 3: [698.46, 0.22], 5: [880.0, 0.32], 8: [783.99, 0.34],
  11: [659.25, 0.22], 13: [523.25, 0.32], 16: [587.33, 0.28], 18: [698.46, 0.24],
  20: [932.33, 0.36], 23: [880.0, 0.26], 26: [783.99, 0.3], 28: [698.46, 0.36],
  32: [783.99, 0.26], 34: [932.33, 0.26], 36: [1174.66, 0.34], 39: [1046.5, 0.26],
  42: [932.33, 0.28], 44: [880.0, 0.32], 48: [783.99, 0.28], 50: [932.33, 0.24],
  52: [1046.5, 0.32], 55: [1174.66, 0.28], 58: [1046.5, 0.42], 62: [932.33, 0.22],
};

const chordsA = [
  { root: 174.61, fifth: 130.81, notes: [349.23, 440.0, 523.25, 659.25] },
  { root: 164.81, fifth: 130.81, notes: [349.23, 440.0, 523.25, 659.25] },
  { root: 116.54, fifth: 174.61, notes: [293.66, 349.23, 466.16, 587.33] },
  { root: 130.81, fifth: 196.0, notes: [392.0, 466.16, 523.25, 659.25] },
  { root: 146.83, fifth: 220.0, notes: [293.66, 349.23, 440.0, 523.25] },
  { root: 130.81, fifth: 174.61, notes: [349.23, 440.0, 523.25, 698.46] },
  { root: 130.81, fifth: 196.0, notes: [392.0, 466.16, 587.33, 659.25] },
  { root: 174.61, fifth: 130.81, notes: [349.23, 440.0, 523.25, 698.46] },
];

const chordsB = [
  { root: 174.61, fifth: 130.81, notes: [349.23, 440.0, 523.25, 698.46] },
  { root: 220.0, fifth: 164.81, notes: [329.63, 440.0, 523.25, 659.25] },
  { root: 116.54, fifth: 174.61, notes: [293.66, 349.23, 466.16, 587.33] },
  { root: 130.81, fifth: 196.0, notes: [392.0, 466.16, 523.25, 659.25] },
  { root: 146.83, fifth: 220.0, notes: [293.66, 349.23, 440.0, 659.25] },
  { root: 196.0, fifth: 146.83, notes: [349.23, 392.0, 466.16, 587.33] },
  { root: 130.81, fifth: 196.0, notes: [349.23, 466.16, 523.25, 659.25] },
  { root: 174.61, fifth: 130.81, notes: [349.23, 440.0, 523.25, 698.46] },
];

const chordsC = [
  { root: 146.83, fifth: 220.0, notes: [293.66, 349.23, 440.0, 523.25] },
  { root: 220.0, fifth: 164.81, notes: [329.63, 392.0, 440.0, 523.25] },
  { root: 116.54, fifth: 174.61, notes: [293.66, 349.23, 466.16, 587.33] },
  { root: 174.61, fifth: 130.81, notes: [349.23, 440.0, 523.25, 659.25] },
  { root: 196.0, fifth: 146.83, notes: [349.23, 392.0, 466.16, 587.33] },
  { root: 155.56, fifth: 233.08, notes: [311.13, 392.0, 466.16, 587.33] },
  { root: 130.81, fifth: 196.0, notes: [349.23, 392.0, 466.16, 587.33] },
  { root: 130.81, fifth: 196.0, notes: [329.63, 392.0, 466.16, 523.25] },
];

const brassMapA: Record<number, [number, number]> = {
  0: [349.23, 0.55], 8: [392.0, 0.45], 16: [466.16, 0.55], 24: [523.25, 0.45],
  28: [392.0, 0.35], 32: [440.0, 0.5], 40: [523.25, 0.5], 48: [466.16, 0.45],
  52: [392.0, 0.4], 56: [349.23, 0.85],
};

const brassMapB: Record<number, [number, number]> = {
  0: [523.25, 0.45], 6: [587.33, 0.35], 8: [440.0, 0.55], 16: [466.16, 0.45],
  20: [698.46, 0.55], 24: [587.33, 0.45], 32: [466.16, 0.45], 40: [392.0, 0.45],
  48: [440.0, 0.35], 52: [523.25, 0.35], 56: [698.46, 0.9],
};

console.log('Rendering 384-step Firestorm Christmas Symphony...');

for (let step = 0; step < TOTAL_STEPS; step++) {
  const time = step * STEP_DUR;
  const stage =
    step < 32 ? 1 :
    step < 64 ? 2 :
    step < 128 ? 3 :
    step < 192 ? 4 :
    step < 256 ? 5 : 6;
  const localStep = step % 64;
  const bar = Math.floor(localStep / 8);
  const isBridge = stage === 4;
  const isChorus = stage === 3 || stage === 6;

  const activeMelody = isBridge ? melodyC : isChorus ? melodyB : melodyA;
  const chord = (isBridge ? chordsC : isChorus ? chordsB : chordsA)[bar];

  const note = activeMelody[localStep];
  if (note) {
    const [freq, dur] = note;
    // 1. Grand Piano & Celesta
    const peak = stage === 1 ? 0.18 : 0.17;
    const cgVal = stage === 1 ? 0.12 : 0.24;
    addSample(time, dur + 0.28, -0.08, stage >= 2 ? 0.45 : 0.12, (t) => {
      const main = stage === 1 ? Math.sin(2 * Math.PI * freq * t) : tri(freq * t);
      const ov = Math.sin(2 * Math.PI * (freq * 2) * t) * cgVal;
      return (main + ov) * adsr(t, 0.012, dur, dur + 0.24, peak);
    });

    // 2. Glockenspiel sparkle (Stage 2+)
    if (stage >= 2 && (localStep % 4 === 2 || localStep === 0 || localStep === 56)) {
      const gPeak = stage >= 5 ? 0.075 : 0.055;
      addSample(time, 0.45, 0.36, 0.65, (t) =>
        Math.sin(2 * Math.PI * (freq * 2) * t) * adsr(t, 0.004, 0.1, 0.42, gPeak)
      );
    }

    // 3. Flute / Piccolo vibrato (Stage 3+)
    if (stage >= 3 && (localStep % 4 === 0 || localStep === 20 || localStep === 56)) {
      const harmFreq = stage === 6 ? freq * 2 : freq * 1.25;
      let phase = 0;
      let lastT = 0;
      addSample(time, dur + 0.32, -0.32, 0.6, (t) => {
        const dt = Math.max(0, t - lastT);
        lastT = t;
        const instFreq = harmFreq + Math.sin(2 * Math.PI * 5.6 * t) * 5.5;
        phase += instFreq * dt;
        return Math.sin(2 * Math.PI * phase) * adsr(t, 0.045, dur, dur + 0.28, 0.078);
      });
    }

    // 4. Expressive Oboe / Clarinet solo (Stage 4 & 6)
    if ((stage === 4 || stage === 6) && localStep % 2 === 0) {
      const oFreq = stage === 4 ? freq : freq * 0.5;
      synthBiquadTone(
        time,
        dur + 0.22,
        0.22,
        0.55,
        'bandpass',
        1450,
        1450,
        2.4,
        (t) => saw(oFreq * t),
        (t) => adsr(t, 0.04, dur, dur + 0.2, stage === 4 ? 0.12 : 0.075)
      );
    }

    // 5. Solo Violin Octave Lead (Stage 5 & 6)
    if (stage >= 5 && (localStep % 4 === 0 || dur >= 0.3)) {
      synthBiquadTone(
        time,
        dur + 0.34,
        -0.25,
        0.55,
        'lowpass',
        2400,
        2100,
        0.8,
        (t) => saw(freq * t) + saw(freq * 1.0045 * t),
        (t) => adsr(t, 0.07, dur, dur + 0.3, 0.046)
      );
    }
  }

  // 6. Acoustic Harp & Nylon Guitar cascades (Stage 2+)
  if (stage >= 2 && (stage >= 3 || localStep % 2 === 0)) {
    const harpNote = chord.notes[(localStep + bar) % chord.notes.length];
    const harpAmp = stage === 2 ? 0.095 : 0.11;
    synthBiquadTone(
      time,
      0.4,
      (localStep % 2 === 0 ? -0.45 : 0.45),
      0.5,
      'lowpass',
      2800,
      750,
      0.8,
      (t) => tri(harpNote * t),
      (t) => adsr(t, 0.008, 0.08, 0.38, harpAmp)
    );
  }

  // 7. Warm Vibraphone / Marimba tremolo (Stage 5 & 6)
  if (stage >= 5 && localStep % 2 === 1) {
    const vibeNote = chord.notes[(localStep * 3 + 1) % chord.notes.length] * 2;
    addSample(time, 0.48, 0.42, 0.6, (t) => {
      const env = adsr(t, 0.01, 0.1, 0.46, 0.068) + Math.sin(2 * Math.PI * 6.2 * t) * 0.018 * Math.exp(-t * 4);
      return Math.sin(2 * Math.PI * vibeNote * t) * Math.max(0, env);
    });
  }

  // 8. Strings Pad + Warm Organ + Angelic Formant Choir (Stage 2+, 3+, 4/6)
  if (stage >= 2 && localStep % 8 === 0) {
    const chordLen = 1.92;
    const voices = stage === 2 ? chord.notes.slice(0, 2) : chord.notes;
    voices.forEach((vf, idx) => {
      const padAmp = (stage === 2 ? 0.026 : 0.032) * (idx === 0 ? 1.15 : 0.9);
      const panPos = idx % 2 === 0 ? -0.35 : 0.35;
      synthBiquadTone(
        time,
        chordLen + 0.04,
        panPos,
        0.55,
        'lowpass',
        stage >= 3 ? 1650 : 1050,
        stage >= 3 ? 1500 : 950,
        0.8,
        (t) => saw(vf * t) + saw(vf * 1.0038 * t),
        (t) => padEnv(t, 0.32, 0.32, chordLen - 0.35, chordLen, padAmp)
      );
    });

    if (stage >= 3) {
      addSample(time, chordLen + 0.04, 0, 0.35, (t) =>
        (Math.sin(2 * Math.PI * chord.root * t) + Math.sin(2 * Math.PI * (chord.root * 1.5) * t)) *
        padEnv(t, 0.16, 0.16, chordLen - 0.25, chordLen, 0.045)
      );
    }

    if (stage === 4 || stage === 6) {
      const choirFreq = chord.notes[1];
      const choirAmp = stage === 6 ? 0.075 : 0.09;
      synthBiquadTone(
        time,
        chordLen + 0.05,
        -0.18,
        0.7,
        'bandpass',
        720,
        720,
        4.2,
        (t) => saw(choirFreq * t),
        (t) => padEnv(t, 0.45, 0.45, chordLen - 0.45, chordLen, choirAmp)
      );
      synthBiquadTone(
        time,
        chordLen + 0.05,
        0.18,
        0.7,
        'bandpass',
        1220,
        1220,
        5.0,
        (t) => saw(choirFreq * 1.002 * t),
        (t) => padEnv(t, 0.45, 0.45, chordLen - 0.45, chordLen, choirAmp * 0.8)
      );
    }
  }

  // 10. French Horn & Trumpet Brass Fanfares (Stage 3, 5, 6)
  const br = (isChorus ? brassMapB : brassMapA)[localStep];
  if ((stage === 3 || stage >= 5) && br) {
    const [bf, bdur] = br;
    const peak = stage === 6 ? 0.095 : 0.078;
    synthBiquadTone(
      time,
      bdur + 0.15,
      -0.28,
      0.55,
      'lowpass',
      420,
      stage === 6 ? 2250 : 1750,
      1.0,
      (t) => saw(bf * t) + tri(bf * (stage >= 6 ? 1.5 : 0.5) * t),
      (t) => adsr(t, 0.06, bdur * 0.65, bdur + 0.12, peak)
    );
  }

  // 11. Pizzicato Strings Pluck (Stage 2, 4, 5)
  if ((stage === 2 || stage === 4 || stage === 5) && localStep % 4 === 2) {
    const pizzFreq = chord.notes[bar % chord.notes.length] * 0.5;
    addSample(time, 0.18, 0.25, 0.2, (t) =>
      tri(pizzFreq * t) * adsr(t, 0.006, 0.04, 0.16, 0.08)
    );
  }

  // 12. Grand Cathedral Tubular Chimes (Stage 6 Finale!)
  if (stage === 6 && (localStep === 0 || localStep === 16 || localStep === 32 || localStep === 56)) {
    const chimeRoot = chord.notes[0] * 2;
    [1, 1.5, 2.02].forEach((ratio, ri) => {
      addSample(time, 1.6, ri === 1 ? -0.3 : 0.3, 0.85, (t) =>
        Math.sin(2 * Math.PI * (chimeRoot * ratio) * t) * adsr(t, 0.015, 0.25, 1.55, 0.095 / (ri + 1))
      );
    });
  }

  // 13. Cozy Piano Bass -> Bowed Cello & Walking Bass
  const isBassHit = stage <= 2 ? localStep % 8 === 0 : localStep % 4 === 0 || localStep % 8 === 6;
  if (isBassHit) {
    const bassNote =
      stage <= 2 ? chord.root * 0.5 :
      localStep % 8 === 0 ? chord.root * 0.5 :
      localStep % 8 === 4 ? chord.fifth * 0.5 : chord.root;
    const bassAmp = stage === 1 ? 0.12 : stage === 2 ? 0.15 : 0.21;
    const bassDur = stage >= 3 ? 0.45 : 0.72;
    synthBiquadTone(
      time,
      0.75,
      0,
      0.1,
      'lowpass',
      stage >= 3 ? 460 : 280,
      stage >= 3 ? 420 : 250,
      0.8,
      (t) => stage === 4 ? saw(bassNote * t) : stage >= 3 ? tri(bassNote * t) : Math.sin(2 * Math.PI * bassNote * t),
      (t) => adsr(t, 0.025, bassDur * 0.5, bassDur, bassAmp)
    );
  }

  // 14a. Sleigh Bells + Tambourine (Stage 2+)
  if (stage >= 2 && (localStep % 2 === 0 || (stage >= 3 && localStep % 4 === 3))) {
    const amp =
      (localStep % 4 === 0 ? 0.08 : localStep % 4 === 2 ? 0.105 : 0.045) *
      (stage >= 5 ? 1.15 : stage >= 3 ? 1.0 : 0.75);
    const nOffset = Math.floor(((step * 7919) % 1000) / 1000 * (noiseLen * 0.3));
    synthBiquadTone(
      time,
      0.13,
      localStep % 4 === 2 ? 0.48 : -0.48,
      0.25,
      'bandpass',
      localStep % 4 === 2 ? 7900 : 6300,
      localStep % 4 === 2 ? 7900 : 6300,
      3.8,
      (t) => noiseBuf[(nOffset + Math.floor(t * SR)) % noiseLen],
      (t) => adsr(t, 0.008, 0.03, 0.11, amp * 1.4)
    );
  }

  // 14b. Timpani Rolls (Stage 4 & 6)
  if ((stage === 4 || stage === 6) && (localStep === 0 || localStep === 56 || localStep === 60 || localStep === 62)) {
    const f0 = chord.root * 0.5 * 1.12;
    const f1 = chord.root * 0.5;
    let phase = 0;
    let lastT = 0;
    addSample(time, 0.5, -0.15, 0.35, (t) => {
      const dt = Math.max(0, t - lastT);
      lastT = t;
      const frac = Math.min(1, t / 0.25);
      const instF = f0 * Math.pow(f1 / f0, frac);
      phase += instF * dt;
      return Math.sin(2 * Math.PI * phase) * adsr(t, 0.015, 0.12, 0.48, 0.24);
    });
  }

  // 14c. Kick, Snare & Crash (Stage 3+)
  if (stage >= 3) {
    const kickBeat = stage === 4 ? localStep % 8 === 0 : localStep % 4 === 0 || (stage === 6 && localStep % 8 === 6);
    if (kickBeat) {
      let phase = 0;
      let lastT = 0;
      addSample(time, 0.2, 0, 0.04, (t) => {
        const dt = Math.max(0, t - lastT);
        lastT = t;
        const frac = Math.min(1, t / 0.12);
        const instF = 118 * Math.pow(44 / 118, frac);
        phase += instF * dt;
        return Math.sin(2 * Math.PI * phase) * adsr(t, 0.004, 0.05, 0.18, stage === 4 ? 0.16 : 0.23);
      });
    }

    if (stage !== 4 && (localStep % 4 === 2 || localStep === 63)) {
      const nOffset = Math.floor(((step * 3571) % 997) / 997 * (noiseLen * 0.2));
      synthBiquadTone(
        time,
        0.11,
        0.12,
        0.22,
        'bandpass',
        stage >= 5 ? 2500 : 2100,
        stage >= 5 ? 2500 : 2100,
        1.4,
        (t) => noiseBuf[(nOffset + Math.floor(t * SR)) % noiseLen],
        (t) => adsr(t, 0.004, 0.02, 0.1, 0.12)
      );
    }

    if (step === 64 || step === 128 || step === 192 || step === 256) {
      synthBiquadTone(
        time,
        1.5,
        0.2,
        0.6,
        'highpass',
        4600,
        4600,
        0.7,
        (t) => noiseBuf[Math.floor(t * SR) % noiseLen],
        (t) => adsr(t, 0.008, 0.2, 1.45, 0.19)
      );
    }
  }
}

// Gentle final fade-out in last 2.2s of reverb tail
const fadeStart = Math.floor((TOTAL_STEPS * STEP_DUR + 1.0) * SR);
for (let i = fadeStart; i < TOTAL_SAMPLES; i++) {
  const f = 1 - (i - fadeStart) / Math.max(1, TOTAL_SAMPLES - fadeStart);
  dryL[i] *= f;
  dryR[i] *= f;
  wetSendL[i] *= f;
  wetSendR[i] *= f;
}

// Stereo Ping-Pong Hall Delay + Lowpass Filter (280ms L, 370ms R, feedback 0.34)
const dL = Math.floor(0.28 * SR);
const dR = Math.floor(0.37 * SR);
const delayBufL = new Float32Array(TOTAL_SAMPLES);
const delayBufR = new Float32Array(TOTAL_SAMPLES);
let lpL = 0, lpR = 0;
const lpCoeff = 0.28; // warm hall high-cut

for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const prevL = i >= dL ? delayBufL[i - dL] : 0;
  const prevR = i >= dR ? delayBufR[i - dR] : 0;
  lpL += lpCoeff * (prevL - lpL);
  lpR += lpCoeff * (prevR - lpR);
  delayBufL[i] = wetSendL[i] + lpR * 0.34;
  delayBufR[i] = wetSendR[i] + lpL * 0.34;
}

// Mix dry + wet + gentle mastering compressor/limiter to 16-bit PCM WAV
const outL = new Float32Array(TOTAL_SAMPLES);
const outR = new Float32Array(TOTAL_SAMPLES);
let maxPeak = 0.001;
for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const l = dryL[i] * 0.85 + delayBufL[i] * 0.26;
  const r = dryR[i] * 0.85 + delayBufR[i] * 0.26;
  outL[i] = l;
  outR[i] = r;
  const ap = Math.max(Math.abs(l), Math.abs(r));
  if (ap > maxPeak) maxPeak = ap;
}

// Soft-knee gentle normalization to -1 dBFS (~0.89)
const normGain = Math.min(2.2, 0.88 / maxPeak);
const pcm = Buffer.alloc(TOTAL_SAMPLES * 4);
for (let i = 0; i < TOTAL_SAMPLES; i++) {
  const l = Math.tanh(outL[i] * normGain * 1.15) * 0.92;
  const r = Math.tanh(outR[i] * normGain * 1.15) * 0.92;
  pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(l * 32767))), i * 4);
  pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(r * 32767))), i * 4 + 2);
}

const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + pcm.length, 4);
header.write('WAVE', 8);
header.write('fmt ', 12);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20); // PCM
header.writeUInt16LE(2, 22); // Stereo
header.writeUInt32LE(SR, 24);
header.writeUInt32LE(SR * 4, 28);
header.writeUInt16LE(4, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(pcm.length, 40);

const tmpWav = path.resolve('/tmp/firestorm-natal-sinfonia.wav');
fs.writeFileSync(tmpWav, Buffer.concat([header, pcm]));
console.log(`WAV written: ${tmpWav} (${(TOTAL_SAMPLES / SR).toFixed(2)}s, peak norm ${normGain.toFixed(2)}x)`);
