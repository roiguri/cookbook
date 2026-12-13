/**
 * Lightweight zero-dependency Web Audio API kitchen chimes for Cookbook mini-games.
 *
 * - Respects `gameProgressStore.isMuted()` automatically
 * - Lazily unlocks AudioContext on user gesture
 * - Safe no-op in jsdom / unsupported browsers / locked audio contexts
 */

import { gameProgressStore } from './game_progress.js';

let audioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(ctx, { freq, endFreq, duration = 0.12, type = 'sine', gain = 0.12, delay = 0 }) {
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (typeof endFreq === 'number') {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }

  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.exponentialRampToValueAtTime(gain, now + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

const EFFECTS = {
  tap(ctx) {
    playTone(ctx, { freq: 520, endFreq: 640, duration: 0.06, type: 'triangle', gain: 0.08 });
  },
  start(ctx) {
    // Bright, cheerful 2-note ascending kitchen bell when beginning a round
    playTone(ctx, { freq: 659.25, duration: 0.11, type: 'triangle', gain: 0.11, delay: 0 });
    playTone(ctx, { freq: 880.0, duration: 0.18, type: 'sine', gain: 0.12, delay: 0.075 });
  },
  pop(ctx) {
    playTone(ctx, { freq: 380, endFreq: 760, duration: 0.09, type: 'sine', gain: 0.11 });
  },
  slice(ctx) {
    playTone(ctx, { freq: 920, endFreq: 320, duration: 0.08, type: 'triangle', gain: 0.1 });
  },
  flip(ctx) {
    playTone(ctx, { freq: 320, endFreq: 540, duration: 0.1, type: 'triangle', gain: 0.09 });
  },
  ding(ctx) {
    playTone(ctx, { freq: 880, duration: 0.18, type: 'sine', gain: 0.11 });
    playTone(ctx, { freq: 1320, duration: 0.22, type: 'sine', gain: 0.07, delay: 0.04 });
  },
  golden(ctx) {
    // Sparkling treasure arpeggio (G5 -> B5 -> D6 -> G6) for golden bonus items
    playTone(ctx, { freq: 783.99, duration: 0.12, type: 'triangle', gain: 0.12, delay: 0 });
    playTone(ctx, { freq: 987.77, duration: 0.13, type: 'triangle', gain: 0.12, delay: 0.055 });
    playTone(ctx, { freq: 1174.66, duration: 0.15, type: 'sine', gain: 0.13, delay: 0.11 });
    playTone(ctx, { freq: 1567.98, duration: 0.3, type: 'sine', gain: 0.14, delay: 0.165 });
    playTone(ctx, { freq: 2349.32, duration: 0.22, type: 'sine', gain: 0.06, delay: 0.2 });
  },
  error(ctx) {
    playTone(ctx, { freq: 240, endFreq: 155, duration: 0.18, type: 'sawtooth', gain: 0.08 });
  },
  win(ctx) {
    // Warm C-major ascending kitchen chime
    playTone(ctx, { freq: 523.25, duration: 0.14, type: 'triangle', gain: 0.12, delay: 0 });
    playTone(ctx, { freq: 659.25, duration: 0.14, type: 'triangle', gain: 0.12, delay: 0.09 });
    playTone(ctx, { freq: 783.99, duration: 0.16, type: 'triangle', gain: 0.12, delay: 0.18 });
    playTone(ctx, { freq: 1046.5, duration: 0.28, type: 'sine', gain: 0.13, delay: 0.27 });
  },
  newBest(ctx) {
    // Sparkling arpeggio for new high score / best time
    playTone(ctx, { freq: 587.33, duration: 0.12, type: 'triangle', gain: 0.12, delay: 0 });
    playTone(ctx, { freq: 739.99, duration: 0.12, type: 'triangle', gain: 0.12, delay: 0.08 });
    playTone(ctx, { freq: 880.0, duration: 0.12, type: 'triangle', gain: 0.12, delay: 0.16 });
    playTone(ctx, { freq: 1174.66, duration: 0.28, type: 'sine', gain: 0.14, delay: 0.24 });
  },
  gameover(ctx) {
    playTone(ctx, {
      freq: 349.23,
      endFreq: 293.66,
      duration: 0.18,
      type: 'triangle',
      gain: 0.1,
      delay: 0,
    });
    playTone(ctx, {
      freq: 293.66,
      endFreq: 220.0,
      duration: 0.28,
      type: 'triangle',
      gain: 0.1,
      delay: 0.16,
    });
  },
};

export function playGameSound(effectName, store = gameProgressStore) {
  try {
    if (store && typeof store.isMuted === 'function' && store.isMuted()) return false;
    const fn = EFFECTS[effectName];
    if (!fn) return false;
    const ctx = getAudioContext();
    if (!ctx) return false;
    fn(ctx);
    return true;
  } catch {
    return false;
  }
}

export function playMusicalNote(freqHz, durationSec = 0.22, store = gameProgressStore) {
  try {
    if (store && typeof store.isMuted === 'function' && store.isMuted()) return false;
    if (typeof freqHz !== 'number' || !Number.isFinite(freqHz) || freqHz <= 0) return false;
    const ctx = getAudioContext();
    if (!ctx) return false;
    // Warm marimba-like tone: fundamental triangle + gentle octave sine shimmer
    playTone(ctx, { freq: freqHz, duration: durationSec, type: 'triangle', gain: 0.13 });
    playTone(ctx, { freq: freqHz * 2, duration: durationSec * 0.65, type: 'sine', gain: 0.04 });
    return true;
  } catch {
    return false;
  }
}

export function resetGameAudioForTests() {
  audioCtx = null;
}
