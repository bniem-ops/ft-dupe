// Every small picture in the game that isn't a painting, drawn as one set of
// lines. Add to PATHS instead of typing an emoji: emoji look different on
// every phone and computer, and can't take the color of the words beside them.
import { html } from 'htm/preact';

export const HEART = 'M12 20.5C5 15.5 2.5 12 2.5 8.4 2.5 5.6 4.6 3.8 7 3.8c2 0 3.8 1.2 5 3.2 1.2-2 3-3.2 5-3.2 2.4 0 4.5 1.8 4.5 4.6 0 3.6-2.5 7.1-9.5 12.1Z';
const BOWL = 'M3 12h18c0 5-3.5 8.5-9 8.5S3 17 3 12ZM8 8c0-1.5 1.5-1.5 1.5-3.5M13 8c0-1.5 1.5-1.5 1.5-3.5';
const PATHS = {
  food: 'M12 8c4 0 6.5 3 6.5 7S16 21.5 12 21.5 5.5 19 5.5 15 8 8 12 8ZM12 8v13.5M8.5 8.5C8.5 5.5 10 4 12 4s3.5 1.5 3.5 4.5M9.5 4.5 8 2M14.5 4.5 16 2M9 13h.1M15 13h.1M9 17.5h.1M15 17.5h.1M5.5 13 2.5 11.5M5.8 18 3 20M18.5 13l3-1.5M18.2 18l2.8 2',
  egg: 'M12 2.5c3.8 0 7 6.3 7 11 0 4.5-3 8-7 8s-7-3.5-7-8c0-4.7 3.2-11 7-11Z',
  meal: BOWL,
  eat: BOWL,
  forage: 'M4 20C4 10 10 4 20 4c0 10-6 16-16 16ZM4 20 14 10',
  layEgg: 'M2.5 13h19c-.5 4.5-4 7.5-9.5 7.5S3 17.5 2.5 13ZM6 13c0-3 1.2-5.5 2.8-5.5S11.5 10 11.5 13M12 13c0-3.5 1.4-6.5 3.2-6.5S18.5 9.5 18.5 13',
  drawCard: 'M8 5.5 17.5 3l3.5 14-9.5 2.5ZM8 5.5 3.5 8 6 20l5.5-.5',
  move: 'M4.5 18.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM9 20h1.5M13.5 20h2c4 0 4-4.5 1-4.5h-4c-3 0-3.5-3-1.5-4M17 12.5c-2.5-3-4-4.5-4-6.5a4 4 0 0 1 8 0c0 2-1.5 3.5-4 6.5ZM17 6h.1',
  brood: 'M2.5 15.5h19c-.8 3.5-4.2 5.5-9.5 5.5S3.3 19 2.5 15.5ZM5 15.5C5 11 8 10 10 10c2.5 0 3-2 3-3.5C13 4.5 14.2 3.5 15.5 3.5S18 4.5 18 6l2 1-2 1c0 3 1.5 4 1.5 7.5',
  claws: 'M3 21.5C4 13.5 6.5 7 11 2.5 10.5 10 8.5 16.5 3 21.5ZM9.5 21.5C10.5 13.5 13 7 17.5 2.5 17 10 15 16.5 9.5 21.5ZM16 21.5C16.7 15.5 18.5 10.5 22 7 21.7 13 20 18 16 21.5Z',
  flock: 'M8 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM1.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M15.5 5.5a3.6 3.6 0 0 1 0 7M17.5 14.5c2.7.6 4.5 2.5 5 5.5',
  coop: 'M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-6h4v6',
  pin: 'M12 21.5c-4-5-6.5-8-6.5-11.5a6.5 6.5 0 0 1 13 0c0 3.5-2.5 6.5-6.5 11.5ZM12 7.5a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6Z',
  die: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM8.5 8.5h.1M12 12h.1M15.5 15.5h.1',
  compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM15.5 8.5l-2 5-5 2 2-5Z',
  grave: 'M6 20v-9a6 6 0 0 1 12 0v9M3.5 20h17M12 9v6M9.5 11.5h5',
  crown: 'M4 18.5h16M4 15 3 6.5l5 4L12 4l4 6.5 5-4L20 15Z',
  sun: 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19',
  cloud: 'M7 18.5a4.5 4.5 0 0 1-.4-9A5.5 5.5 0 0 1 17 8.5a5 5 0 0 1 0 10ZM8 21.5h.1M12 21.5h.1M16 21.5h.1',
  react: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM8 14c2 3 6 3 8 0M9 9v.6M15 9v.6',
  sound: 'M4 9v6h4l5 4V5L8 9ZM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12',
  soundLow: 'M4 9v6h4l5 4V5L8 9ZM16.5 8.5a5 5 0 0 1 0 7',
  mute: 'M4 9v6h4l5 4V5L8 9ZM17 9.5l5 5M22 9.5l-5 5',
  help: 'M8.5 9a3.5 3.5 0 1 1 5.2 3c-1.2.7-1.7 1.4-1.7 2.7M12 18.5v.2',
  expand: 'M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6',
  copy: 'M8 8h12v12H8ZM16 8V4H4v12h4',
  check: 'M4 12.5l5.5 5.5L20 6.5',
  back: 'M15 4 7 12l8 8',
  close: 'M5 5l14 14M19 5 5 19',
  arrow: 'M4 12h15M13 6l6 6-6 6',
};

const isHeart = (name) => name === 'heart' || name === 'heal';
// Solid, so three claw marks look like claw marks and not three leaves.
const isSolid = (name) => name === 'claws';

export function Icon({ name, size = 20, color }) {
  return html`
    <svg aria-hidden="true" class="mp-icon" width=${size} height=${size} viewBox="0 0 24 24" style=${color ? { color } : undefined}>
      ${isHeart(name) ? html`<path d=${HEART} fill="currentColor" stroke="none" />` : html`<path d=${PATHS[name]} fill=${isSolid(name) ? 'currentColor' : undefined} stroke-width=${isSolid(name) ? 0.5 : undefined} />`}
    </svg>
  `;
}

// The same picture as text, for the pieces tableMoves.js builds by hand.
export const iconMarkup = (name) =>
  `<svg class="mp-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${isHeart(name) ? HEART : PATHS[name]}"${isHeart(name) ? ' fill="currentColor" stroke="none"' : isSolid(name) ? ' fill="currentColor"' : ''}/></svg>`;
