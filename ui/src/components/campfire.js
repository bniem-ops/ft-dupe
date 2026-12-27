// The Extra Action Token, as it is in the box: a lit campfire, and on the
// back the same fire put out. It flips when you use it. Styles in look.css.
import { html } from 'htm/preact';

export function Campfire({ lit, size = 34 }) {
  return html`
    <span class=${`campfire ${lit ? '' : 'is-out'}`} style=${`--fire: ${size}px`} aria-hidden="true">
      <svg viewBox="0 0 40 40"><use href="#campfire-lit" /></svg>
      <svg viewBox="0 0 40 40"><use href="#campfire-out" /></svg>
    </span>
  `;
}
