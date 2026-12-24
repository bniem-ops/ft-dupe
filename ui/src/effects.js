// Sound and pacing preferences for the full-screen scenes and the opening screens,
// plus the sounds themselves. Per device (localStorage), never synced: one player muting
// their phone shouldn't mute the table.
//
// Sounds are synthesized with the browser's own Web Audio, so there are no
// audio files to download, license or credit.
import { useState, useEffect } from 'preact/hooks';

const STORAGE_KEY = 'flockEffects';
export const PACES = ['normal', 'fast', 'off'];
const PACE_FACTOR = { normal: 1, fast: 0.5, off: 0 };

function load() {
  const saved = { sound: true, ambience: true, pace: 'normal' };
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (typeof raw.sound === 'boolean') saved.sound = raw.sound;
    if (typeof raw.ambience === 'boolean') saved.ambience = raw.ambience;
    if (PACES.includes(raw.pace)) saved.pace = raw.pace;
  } catch {
    // Unreadable or blocked storage: the defaults are fine.
  }
  return saved;
}

let prefs = load();
const listeners = new Set();

export function setEffects(patch) {
  prefs = { ...prefs, ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Still applies for this visit.
  }
  listeners.forEach((notify) => notify(prefs));
}

export function useEffects() {
  const [current, setCurrent] = useState(prefs);
  useEffect(() => {
    listeners.add(setCurrent);
    return () => listeners.delete(setCurrent);
  }, []);
  return { ...current, factor: PACE_FACTOR[current.pace] };
}

// Browsers keep audio suspended until the person has touched the page.
let ctx = null;
function unlock() {
  const Ctor = window.AudioContext ?? window.webkitAudioContext;
  if (!Ctor) return;
  if (!ctx) ctx = new Ctor();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

// For sound that keeps going (ambience.js). Null until it's allowed to play.
export function audioContext() {
  return ctx?.state === 'running' ? ctx : null;
}

function envelope(ac, out, t, peak, length, attack = 0.005) {
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(peak, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  gain.connect(out);
  return gain;
}

export function tone(ac, out, { t, from, to = from, length, peak = 0.3, type = 'sine', attack }) {
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  osc.connect(envelope(ac, out, t, peak, length, attack));
  osc.start(t);
  osc.stop(t + length);
}

export function noise(ac, out, { t, length, from, to = from, q = 1, peak = 0.3, type = 'bandpass', attack }) {
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * length), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = ac.createBufferSource();
  source.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + length);
  source.connect(filter).connect(envelope(ac, out, t, peak, length, attack));
  source.start(t);
}

// Each takes (audio context, output, start time), so they can also be
// rendered offline for checking.
export const SOUNDS = {
  cluck(ac, out, t) {
    tone(ac, out, { t, from: 520, to: 780, length: 0.07, peak: 0.16, type: 'sawtooth' });
    tone(ac, out, { t: t + 0.11, from: 560, to: 820, length: 0.07, peak: 0.16, type: 'sawtooth' });
    tone(ac, out, { t: t + 0.22, from: 700, to: 1150, length: 0.16, peak: 0.2, type: 'sawtooth' });
  },
  rattle(ac, out, t) {
    // Knocks that spread out as the die slows down.
    let at = 0;
    for (let gap = 0.05; at < 0.75; gap *= 1.17) {
      noise(ac, out, { t: t + at, length: 0.035, from: 1900 + Math.random() * 900, q: 5, peak: 1.3 });
      at += gap;
    }
  },
  land(ac, out, t) {
    noise(ac, out, { t, length: 0.08, from: 1300, q: 2, peak: 0.6 });
    tone(ac, out, { t, from: 240, to: 110, length: 0.13, peak: 0.4 });
  },
  whoosh(ac, out, t) {
    noise(ac, out, { t, length: 0.28, from: 500, to: 2600, q: 1.4, peak: 1, attack: 0.12 });
  },
  hit(ac, out, t) {
    tone(ac, out, { t, from: 190, to: 48, length: 0.28, peak: 0.6 });
    noise(ac, out, { t, length: 0.12, from: 2400, to: 500, q: 0.7, peak: 0.45 });
  },
  claw(ac, out, t) {
    for (let i = 0; i < 3; i++) noise(ac, out, { t: t + i * 0.05, length: 0.1, from: 4200, to: 1500, q: 2, peak: 0.45 });
    tone(ac, out, { t, from: 150, to: 55, length: 0.25, peak: 0.6 });
  },
  // --- At the table: turn cue and reactions ---
  yourTurn(ac, out, t) {
    // Two raps on the table, then a small rising bell.
    [0, 0.13].forEach((d) => {
      tone(ac, out, { t: t + d, from: 210, to: 120, length: 0.09, peak: 0.5 });
      noise(ac, out, { t: t + d, length: 0.04, from: 1100, q: 2, peak: 0.5 });
    });
    [659, 988].forEach((f, i) => tone(ac, out, { t: t + 0.32 + i * 0.13, from: f, length: i ? 0.9 : 0.35, peak: 0.2, type: 'triangle' }));
  },
  clap(ac, out, t) {
    for (let i = 0; i < 9; i++) noise(ac, out, { t: t + i * 0.085 + Math.random() * 0.04, length: 0.045, from: 1200 + Math.random() * 900, q: 1.2, peak: 0.45 });
  },
  gasp(ac, out, t) {
    noise(ac, out, { t, length: 0.32, from: 900, to: 3200, q: 2.5, peak: 0.6, attack: 0.2 });
    tone(ac, out, { t: t + 0.05, from: 380, to: 760, length: 0.25, peak: 0.08, attack: 0.1 });
  },
  tick(ac, out, t) {
    [0, 0.32, 0.64, 0.96].forEach((d, i) => noise(ac, out, { t: t + d, length: 0.035, from: i % 2 ? 1500 : 2200, q: 9, peak: 1.2 }));
  },
  // --- Opening screens ---
  pop(ac, out, t) {
    tone(ac, out, { t, from: 300, to: 620, length: 0.1, peak: 0.28 });
    noise(ac, out, { t: t + 0.07, length: 0.05, from: 1500, q: 2, peak: 0.25 });
  },
  crack(ac, out, t) {
    [0, 0.09, 0.15].forEach((d) => noise(ac, out, { t: t + d, length: 0.03, from: 3200, to: 2100, q: 3, peak: 0.8 }));
  },
  peep(ac, out, t) {
    tone(ac, out, { t, from: 2300, to: 3100, length: 0.09, peak: 0.1 });
    tone(ac, out, { t: t + 0.14, from: 2500, to: 3300, length: 0.11, peak: 0.1 });
  },
  page(ac, out, t) {
    noise(ac, out, { t, length: 0.26, from: 2200, to: 5200, q: 0.8, peak: 0.28, attack: 0.09 });
  },
  deal(ac, out, t) {
    noise(ac, out, { t, length: 0.09, from: 3600, to: 1400, q: 0.9, peak: 0.4 });
  },
  stamp(ac, out, t) {
    tone(ac, out, { t, from: 150, to: 60, length: 0.18, peak: 0.6 });
    noise(ac, out, { t, length: 0.07, from: 900, q: 1, peak: 0.6 });
  },
  doorShut(ac, out, t) {
    noise(ac, out, { t, length: 0.45, from: 260, to: 480, q: 2, peak: 0.6, attack: 0.2 });
    tone(ac, out, { t: t + 0.36, from: 120, to: 48, length: 0.26, peak: 0.6 });
    noise(ac, out, { t: t + 0.36, length: 0.09, from: 700, q: 1, peak: 0.6 });
  },
  doorOpen(ac, out, t) {
    tone(ac, out, { t, from: 210, to: 330, length: 0.4, peak: 0.05, type: 'sawtooth', attack: 0.1 });
    noise(ac, out, { t: t + 0.05, length: 0.5, from: 480, to: 240, q: 2, peak: 0.45, attack: 0.15 });
  },
  // --- Small actions --- (short and quiet: these play all game long)
  step(ac, out, t) {
    noise(ac, out, { t, length: 0.04, from: 700 + Math.random() * 300, q: 1.5, peak: 0.32 });
    tone(ac, out, { t, from: 170, to: 110, length: 0.05, peak: 0.12 });
  },
  egg(ac, out, t) {
    // A hollow knock, then the straw settling.
    tone(ac, out, { t, from: 620 + Math.random() * 120, to: 330, length: 0.09, peak: 0.26 });
    noise(ac, out, { t: t + 0.03, length: 0.12, from: 3800, to: 2400, q: 0.8, peak: 0.1 });
  },
  grain(ac, out, t) {
    [0, 0.025, 0.06].forEach((d) => noise(ac, out, { t: t + d, length: 0.02, from: 3000 + Math.random() * 1800, q: 5, peak: 0.95 }));
  },
  peck(ac, out, t) {
    noise(ac, out, { t, length: 0.025, from: 1900 + Math.random() * 500, q: 4, peak: 0.6 });
    tone(ac, out, { t, from: 420, to: 260, length: 0.04, peak: 0.12 });
  },
  mend(ac, out, t) {
    tone(ac, out, { t, from: 587, length: 0.16, peak: 0.12 });
    tone(ac, out, { t: t + 0.08, from: 784, length: 0.24, peak: 0.12 });
  },
  ouch(ac, out, t) {
    tone(ac, out, { t, from: 230, to: 90, length: 0.14, peak: 0.32 });
    noise(ac, out, { t, length: 0.06, from: 1200, q: 1, peak: 0.25 });
  },
  // --- Big moments ---
  levelUp(ac, out, t) {
    [392, 494, 587, 784, 988].forEach((f, i) => tone(ac, out, { t: t + i * 0.075, from: f, length: i === 4 ? 0.8 : 0.2, peak: 0.2, type: 'triangle' }));
    noise(ac, out, { t, length: 0.7, from: 3000, to: 7500, q: 2, peak: 0.14, attack: 0.2 });
  },
  chime(ac, out, t) {
    [1047, 1319, 1568, 2093].forEach((f, i) => tone(ac, out, { t: t + i * 0.07, from: f, length: 0.55, peak: 0.1 }));
  },
  drum(ac, out, t) {
    tone(ac, out, { t, from: 95, to: 38, length: 0.4, peak: 0.75 });
    noise(ac, out, { t, length: 0.06, from: 320, q: 1, peak: 0.4 });
  },
  bossRoar(ac, out, t) {
    tone(ac, out, { t, from: 130, to: 41, length: 1.3, peak: 0.3, type: 'sawtooth', attack: 0.03 });
    tone(ac, out, { t, from: 138, to: 44, length: 1.3, peak: 0.25, type: 'sawtooth', attack: 0.03 });
    noise(ac, out, { t, length: 1.1, from: 900, to: 180, q: 0.8, peak: 0.7, attack: 0.03 });
  },
  rain(ac, out, t) {
    noise(ac, out, { t, length: 2.6, from: 5200, to: 3800, q: 0.4, peak: 0.16, attack: 0.5 });
    for (let i = 0; i < 14; i++) noise(ac, out, { t: t + 0.2 + Math.random() * 2, length: 0.03, from: 1800 + Math.random() * 1500, q: 6, peak: 0.4 });
  },
  thunder(ac, out, t) {
    noise(ac, out, { t, length: 0.14, from: 3500, to: 900, q: 0.6, peak: 0.6 });
    noise(ac, out, { t: t + 0.08, length: 2.2, from: 260, to: 60, q: 0.7, peak: 1, attack: 0.05 });
    tone(ac, out, { t: t + 0.08, from: 70, to: 32, length: 1.6, peak: 0.4 });
  },
  wind(ac, out, t) {
    noise(ac, out, { t, length: 1.4, from: 350, to: 1100, q: 3, peak: 0.6, attack: 0.6 });
    noise(ac, out, { t: t + 0.9, length: 1.5, from: 1000, to: 300, q: 3, peak: 0.5, attack: 0.4 });
  },
  night(ac, out, t) {
    // Crickets.
    for (let c = 0; c < 4; c++) for (let i = 0; i < 3; i++) tone(ac, out, { t: t + c * 0.5 + i * 0.06, from: 4300, length: 0.045, peak: 0.07 });
    tone(ac, out, { t, from: 330, to: 262, length: 1.4, peak: 0.12, attack: 0.3 });
  },
  fanfare(ac, out, t) {
    [[392, 0], [392, 0.16], [392, 0.32], [523, 0.48], [494, 0.86], [523, 1.02], [659, 1.18], [784, 1.36]].forEach(([f, d]) => {
      const length = d === 1.36 ? 1.5 : d === 0.48 ? 0.42 : 0.2;
      tone(ac, out, { t: t + d, from: f, length, peak: 0.2, type: 'triangle' });
      tone(ac, out, { t: t + d, from: f / 2, length, peak: 0.12, type: 'triangle' });
    });
    [523, 659].forEach((f) => tone(ac, out, { t: t + 1.36, from: f, length: 1.5, peak: 0.12, type: 'triangle' }));
  },
  heal(ac, out, t) {
    [523, 659, 784].forEach((f, i) => tone(ac, out, { t: t + i * 0.09, from: f, length: 0.25, peak: 0.2 }));
  },
  victory(ac, out, t) {
    [392, 523, 659, 784].forEach((f, i) => tone(ac, out, { t: t + i * 0.11, from: f, length: i === 3 ? 0.7 : 0.2, peak: 0.24, type: 'triangle' }));
    tone(ac, out, { t: t + 0.33, from: 523, length: 0.7, peak: 0.14, type: 'triangle' });
  },
  fall(ac, out, t) {
    [392, 349, 294, 220].forEach((f, i) => tone(ac, out, { t: t + i * 0.2, from: f, to: f * 0.96, length: i === 3 ? 0.8 : 0.24, peak: 0.24, type: 'triangle' }));
  },
};

export function playSound(name) {
  if (!prefs.sound || !ctx || ctx.state !== 'running') return;
  SOUNDS[name]?.(ctx, ctx.destination, ctx.currentTime + 0.01);
}
