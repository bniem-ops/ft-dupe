// Sound and pacing preferences for the combat scene and the opening screens,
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
  const saved = { sound: true, pace: 'normal' };
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (typeof raw.sound === 'boolean') saved.sound = raw.sound;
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

function envelope(ac, out, t, peak, length, attack = 0.005) {
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(peak, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  gain.connect(out);
  return gain;
}

function tone(ac, out, { t, from, to = from, length, peak = 0.3, type = 'sine', attack }) {
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  osc.connect(envelope(ac, out, t, peak, length, attack));
  osc.start(t);
  osc.stop(t + length);
}

function noise(ac, out, { t, length, from, to = from, q = 1, peak = 0.3, type = 'bandpass', attack }) {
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
