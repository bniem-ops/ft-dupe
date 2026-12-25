// Pieces shared by the phone screens (mobile*.js). Styles are in
// ui/mobile.css.
import { html } from 'htm/preact';
import { loadGrubCards } from '../engine.js';
import { monogram } from '../cardVisuals.js';

export const HEART = 'M12 20.5C5 15.5 2.5 12 2.5 8.4 2.5 5.6 4.6 3.8 7 3.8c2 0 3.8 1.2 5 3.2 1.2-2 3-3.2 5-3.2 2.4 0 4.5 1.8 4.5 4.6 0 3.6-2.5 7.1-9.5 12.1Z';
const BOWL = 'M3 12h18c0 5-3.5 8.5-9 8.5S3 17 3 12ZM8 8c0-1.5 1.5-1.5 1.5-3.5M13 8c0-1.5 1.5-1.5 1.5-3.5';
const PATHS = {
  food: 'M12 22V9M12 9c-2-1.5-2.5-4 0-7 2.5 3 2 5.5 0 7ZM12 14c-3 .3-5-1.2-5.3-4.3C9.7 9.7 12 11 12 14ZM12 14c3 .3 5-1.2 5.3-4.3C14.3 9.7 12 11 12 14ZM12 19c-3 .3-5-1.2-5.3-4.3C9.7 14.7 12 16 12 19ZM12 19c3 .3 5-1.2 5.3-4.3C14.3 14.7 12 16 12 19Z',
  egg: 'M12 2.5c3.8 0 7 6.3 7 11 0 4.5-3 8-7 8s-7-3.5-7-8c0-4.7 3.2-11 7-11Z',
  meal: BOWL,
  eat: BOWL,
  forage: 'M4 20C4 10 10 4 20 4c0 10-6 16-16 16ZM4 20 14 10',
  layEgg: 'M2.5 13h19c-.5 4.5-4 7.5-9.5 7.5S3 17.5 2.5 13ZM6 13c0-3 1.2-5.5 2.8-5.5S11.5 10 11.5 13M12 13c0-3.5 1.4-6.5 3.2-6.5S18.5 9.5 18.5 13',
  drawCard: 'M8 5.5 17.5 3l3.5 14-9.5 2.5ZM8 5.5 3.5 8 6 20l5.5-.5',
  move: 'M4 20c2-6 4-3 7-7s0-6 5-9M16 4l4.5-.5L20 8',
  brood: 'M4 11h16l-1.5 9h-13ZM8 11c0-4 1.8-7 4-7s4 3 4 7',
  claws: 'M5 21C5 13 7 7 11 3c-.5 5-.5 11-6 18ZM11 21c0-7 1.5-12 5-16 0 5-.5 11-5 16ZM17 21c0-5 1-8.5 3.5-11.5C20.5 14 20 18 17 21Z',
  flock: 'M8 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM1.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M15.5 5.5a3.6 3.6 0 0 1 0 7M17.5 14.5c2.7.6 4.5 2.5 5 5.5',
  sun: 'M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19',
  check: 'M4 12.5l5.5 5.5L20 6.5',
  back: 'M15 4 7 12l8 8',
  close: 'M5 5l14 14M19 5 5 19',
  arrow: 'M4 12h15M13 6l6 6-6 6',
};

export function Icon({ name, size = 20, color }) {
  return html`
    <svg aria-hidden="true" class="mp-icon" width=${size} height=${size} viewBox="0 0 24 24" style=${color ? { color } : undefined}>
      ${name === 'heart' || name === 'heal' ? html`<path d=${HEART} fill="currentColor" stroke="none" />` : html`<path d=${PATHS[name]} />`}
    </svg>
  `;
}

// A picture with initials behind it, in case the file is missing.
export function Art({ src, name, class: className = '' }) {
  return html`
    <span class=${`mp-art ${className}`}>
      <span class="monogram">${monogram(name)}</span>
      ${src && html`<img key=${src} src=${src} alt="" onError=${(e) => { e.currentTarget.style.display = 'none'; }} />`}
    </span>
  `;
}

export function Health({ value, max, losing = 0 }) {
  const width = (n) => ({ width: `${max > 0 ? (n / max) * 100 : 0}%` });
  return html`
    <span class="mp-health" role="img" aria-label=${`${value} of ${max} health`}>
      <span class="is-left" style=${width(value - losing)}></span>
      <span class="is-losing" style=${width(losing)}></span>
    </span>
  `;
}

// A screen that takes over the phone, with a way back.
export function Screen({ title, sub, onBack, icon = 'back', class: className = '', children }) {
  return html`
    <section class=${`mp-screen ${className}`} aria-label=${title}>
      <header class="mp-screen-head">
        ${onBack && html`<button type="button" class="mp-round" aria-label="Back to the table" onClick=${onBack}><${Icon} name=${icon} size=${22} /></button>`}
        <div>
          <h1>${title}</h1>
          ${sub && html`<p>${sub}</p>`}
        </div>
      </header>
      ${children}
    </section>
  `;
}

// A choice of one from a few: [{ id, label }].
export function Chips({ label, options, value, onPick }) {
  return html`
    <div class="mp-chips" role="group" aria-label=${label}>
      ${label && html`<span class="mp-chips-label">${label}</span>`}
      <div>
        ${options.map(
          (o) => html`<button key=${o.id} type="button" class="mp-chip" aria-pressed=${o.id === value} onClick=${() => onPick(o.id)}>${o.label}</button>`,
        )}
      </div>
    </div>
  `;
}

export const upTo = (max, min = 1) => Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => ({ id: min + i, label: String(min + i) }));

export const faceUpGrub = (deckSide) => (deckSide.faceUp ? loadGrubCards()[deckSide.faceUp.cardId] : null);
