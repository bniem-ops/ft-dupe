// Plays the background sound for as long as the board is on screen. Shows
// nothing.
import { useEffect, useRef } from 'preact/hooks';
import { audioContext, useEffects } from '../effects.js';
import { createAmbience, soundscape, SILENCE } from '../ambience.js';

const TICK_S = 0.5;

// Kept between games: a browser only allows so many of these.
let ambience = null;

// `hushed` turns it down while a full-screen scene makes its own sounds.
export function Ambience({ season, weather, hushed }) {
  const { sound, ambience: wanted } = useEffects();
  const settings = useRef();
  settings.current = { key: `${season}|${weather}`, on: sound && wanted, season, weather, hushed };

  useEffect(() => {
    let playing = null;
    let volume = null;
    // Checked on every tick rather than on change, because the browser may
    // only allow sound some time after the board first appears.
    const timer = setInterval(() => {
      const ac = audioContext();
      if (!ac) return;
      ambience ??= createAmbience(ac, ac.destination);
      const { key, on, season, weather, hushed } = settings.current;
      const audible = on && !document.hidden;
      const next = audible ? key : 'silence';
      if (next !== playing) {
        playing = next;
        ambience.play(audible ? soundscape(season, weather) : SILENCE);
      }
      const nextVolume = !audible ? 0 : hushed ? 0.25 : 1;
      if (nextVolume !== volume) {
        volume = nextVolume;
        ambience.setVolume(volume);
      }
      ambience.tick(TICK_S);
    }, TICK_S * 1000);
    return () => {
      clearInterval(timer);
      ambience?.play(SILENCE);
      ambience?.setVolume(0);
    };
  }, []);
  return null;
}
