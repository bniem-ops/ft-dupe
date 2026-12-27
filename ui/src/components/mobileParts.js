// Pieces shared by the phone screens (mobile*.js). Styles are in
// ui/mobile.css.
import { html } from 'htm/preact';
import { monogram } from '../cardVisuals.js';

import { HEART, Icon } from './icons.js';

export { HEART, Icon };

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
