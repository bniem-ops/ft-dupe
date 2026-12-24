// The quiet background sound behind the board: the season's birds and
// insects, with the current weather on top. Like the effects (effects.js),
// it's all made with Web Audio, so there are no audio files.
//
// A soundscape is { air, calls }. `air` is what never stops, by loudness;
// `calls` come and go, by how many seconds apart they are on average.
import { tone, noise } from './effects.js';

const SEASONS = {
  Spring: { air: { breeze: 0.5 }, calls: { songbird: 4, hen: 26 } },
  Summer: { air: { breeze: 0.3, insects: 0.6 }, calls: { songbird: 10, bee: 12, hen: 26 } },
  Fall: { air: { breeze: 0.9 }, calls: { leaves: 5, crow: 13, hen: 26 } },
};

// `alone` weather drives the season's animals into hiding.
const WEATHER = {
  Fair: { calls: { songbird: 6 } },
  Sunny: { air: { insects: 0.5 }, calls: { songbird: 7 } },
  'Heat Wave': { alone: true, air: { breeze: 0.2, insects: 1 }, calls: { bee: 9 } },
  Drought: { alone: true, air: { wind: 0.35, insects: 0.7 }, calls: { crow: 14 } },
  Freezing: { alone: true, air: { wind: 0.6 }, calls: { ice: 5 } },
  Snow: { alone: true, air: { breeze: 0.5, wind: 0.2 }, calls: { ice: 9 } },
  Hail: { alone: true, air: { rain: 0.5, wind: 0.4 }, calls: { hailstones: 1.5 } },
  'Ice Melts': { air: { breeze: 0.3 }, calls: { drip: 1.2, ice: 10 } },
  Nighttime: { alone: true, air: { breeze: 0.3 }, calls: { cricket: 1.6, owl: 14 } },
  'Daylight Savings': { alone: true, air: { breeze: 0.3 }, calls: { cricket: 2, owl: 18 } },
  Pollen: { air: { breeze: 0.6 }, calls: { bee: 6 } },
  'Bird Flu': { alone: true, air: { breeze: 0.6 }, calls: { crow: 9 } },
  'Lightning Storm': { alone: true, air: { rain: 0.9, wind: 0.4 }, calls: { thunder: 13 } },
  'Flash Flood': { alone: true, air: { rain: 1, stream: 0.8 }, calls: { drip: 2 } },
  'Pouring Rain': { alone: true, air: { rain: 1 }, calls: { drip: 1.5 } },
  Tornado: { alone: true, air: { wind: 1, breeze: 1, rumble: 0.8 }, calls: { leaves: 3 } },
  'Severe Wind': { alone: true, air: { wind: 0.9, breeze: 0.8 }, calls: { leaves: 3 } },
  'Dust Storm': { alone: true, air: { wind: 0.7, breeze: 1 }, calls: {} },
  Mudslide: { alone: true, air: { rain: 0.6, rumble: 0.7 }, calls: { drip: 2 } },
  Earthquake: { alone: true, air: { breeze: 0.4, rumble: 1 }, calls: { crow: 12 } },
  Fog: { alone: true, air: { breeze: 0.5 }, calls: { drip: 4, owl: 16 } },
};

export const SILENCE = { air: {}, calls: {} };

export function soundscape(season, weatherName) {
  const base = SEASONS[season] ?? SILENCE;
  const weather = WEATHER[weatherName];
  if (!weather) return base;
  if (weather.alone) return { air: weather.air, calls: weather.calls };
  return { air: { ...base.air, ...weather.air }, calls: { ...base.calls, ...weather.calls } };
}
export const WEATHER_WITH_AMBIENCE = Object.keys(WEATHER);

// Filtered noise. `sway` is [cycles per second, share of the loudness that
// comes and goes, how far the pitch wanders in Hz].
const AIR = {
  breeze: { type: 'lowpass', from: 420, q: 0.3, peak: 0.08, sway: [0.09, 0.5, 160] },
  wind: { type: 'bandpass', from: 520, q: 4, peak: 0.16, sway: [0.13, 0.6, 230] },
  rain: { type: 'bandpass', from: 4300, q: 0.35, peak: 0.035, sway: [0.07, 0.2, 300] },
  stream: { type: 'bandpass', from: 760, q: 1.2, peak: 0.05, sway: [0.6, 0.35, 180] },
  insects: { type: 'bandpass', from: 5600, q: 14, peak: 0.045, sway: [0.21, 0.7, 60] },
  rumble: { type: 'lowpass', from: 95, q: 0.7, peak: 0.3, sway: [0.17, 0.6, 25] },
};

const random = (min, max) => min + Math.random() * (max - min);

export const CALLS = {
  songbird(ac, out, t) {
    const pitch = random(2300, 3400);
    const notes = Math.round(random(2, 6));
    for (let i = 0; i < notes; i++) {
      const f = pitch * random(0.85, 1.2);
      tone(ac, out, { t: t + i * 0.13, from: f, to: f * random(0.8, 1.3), length: random(0.06, 0.12), peak: 0.045, attack: 0.02 });
    }
  },
  hen(ac, out, t) {
    [0, 0.24, 0.42].slice(0, Math.round(random(1, 3))).forEach((d) => tone(ac, out, { t: t + d, from: 430, to: 560, length: 0.1, peak: 0.035, type: 'sawtooth', attack: 0.03 }));
  },
  bee(ac, out, t) {
    const f = random(170, 220);
    tone(ac, out, { t, from: f, to: f * 1.12, length: random(1.2, 2.2), peak: 0.022, type: 'sawtooth', attack: 0.6 });
  },
  crow(ac, out, t) {
    for (let i = 0; i < Math.round(random(2, 3)); i++) {
      tone(ac, out, { t: t + i * 0.42, from: 620, to: 470, length: 0.26, peak: 0.018, type: 'sawtooth', attack: 0.03 });
      noise(ac, out, { t: t + i * 0.42, length: 0.26, from: 1300, to: 950, q: 3, peak: 0.05, attack: 0.03 });
    }
  },
  leaves(ac, out, t) {
    noise(ac, out, { t, length: random(0.6, 1.4), from: 3200, to: 4800, q: 0.8, peak: 0.035, attack: 0.3 });
  },
  cricket(ac, out, t) {
    const f = random(4000, 4600);
    for (let i = 0; i < 3; i++) tone(ac, out, { t: t + i * 0.06, from: f, length: 0.045, peak: 0.03 });
  },
  owl(ac, out, t) {
    [0, 0.45, 0.68].forEach((d, i) => tone(ac, out, { t: t + d, from: 340, to: 310, length: i === 2 ? 0.55 : 0.2, peak: 0.05, attack: 0.06 }));
  },
  drip(ac, out, t) {
    const f = random(700, 1300);
    tone(ac, out, { t, from: f, to: f * 1.7, length: 0.07, peak: 0.035 });
  },
  ice(ac, out, t) {
    [random(2500, 3500), random(3500, 4700)].forEach((f, i) => tone(ac, out, { t: t + i * 0.08, from: f, length: 0.5, peak: 0.012 }));
  },
  hailstones(ac, out, t) {
    for (let i = 0; i < 5; i++) noise(ac, out, { t: t + random(0, 0.6), length: 0.03, from: random(1800, 3200), q: 6, peak: 0.12 });
  },
  thunder(ac, out, t) {
    noise(ac, out, { t, length: 3.4, from: 230, to: 60, q: 0.7, peak: 0.3, attack: 0.5 });
  },
};

const FADE_S = 1.6; // time constant: about 5 seconds to change over

export function createAmbience(ac, destination) {
  const out = ac.createGain();
  out.gain.value = 0;
  out.connect(destination);
  const playing = new Map(); // air name → { level, stop }
  let calls = {};

  // One stretch of noise, shared by every kind of air and looped.
  const hiss = ac.createBuffer(1, ac.sampleRate * 5, ac.sampleRate);
  const data = hiss.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  function startAir(name) {
    const { type, from, q, peak, sway } = AIR[name];
    const source = ac.createBufferSource();
    source.buffer = hiss;
    source.loop = true;
    const filter = ac.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = from;
    filter.Q.value = q;
    const swell = ac.createGain();
    swell.gain.value = peak * (1 - sway[1] / 2);
    const lfo = ac.createOscillator();
    lfo.frequency.value = sway[0];
    const swellBy = ac.createGain();
    swellBy.gain.value = (peak * sway[1]) / 2;
    const pitchBy = ac.createGain();
    pitchBy.gain.value = sway[2];
    lfo.connect(swellBy).connect(swell.gain);
    lfo.connect(pitchBy).connect(filter.frequency);
    const level = ac.createGain();
    level.gain.value = 0;
    source.connect(filter).connect(swell).connect(level).connect(out);
    source.start(0, Math.random() * 5);
    lfo.start();
    return {
      level,
      stop() {
        level.gain.setTargetAtTime(0, ac.currentTime, FADE_S);
        source.stop(ac.currentTime + FADE_S * 5);
        lfo.stop(ac.currentTime + FADE_S * 5);
      },
    };
  }

  return {
    play(scape) {
      calls = scape.calls;
      for (const [name, air] of playing) {
        if (scape.air[name]) continue;
        air.stop();
        playing.delete(name);
      }
      for (const [name, loudness] of Object.entries(scape.air)) {
        if (!playing.has(name)) playing.set(name, startAir(name));
        playing.get(name).level.gain.setTargetAtTime(loudness, ac.currentTime, FADE_S);
      }
    },
    setVolume(volume) {
      out.gain.setTargetAtTime(volume, ac.currentTime, 0.4);
    },
    // To be called regularly: lets each call sound at its own random moments.
    tick(seconds) {
      for (const [name, gap] of Object.entries(calls)) {
        if (Math.random() < seconds / gap) CALLS[name](ac, out, ac.currentTime + random(0.02, seconds));
      }
    },
  };
}
