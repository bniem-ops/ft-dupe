// The game's die, at every size: the big one that tumbles in a fight and the
// small ones that say which numbers matter. Styles are in ui/look.css.
import { html } from 'htm/preact';

// Which of the nine grid cells hold a pip. The game's own dice print a
// chicken in place of the 6.
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8] };

const Hen = () => html`
  <svg class="die-hen" viewBox="4 0 64 64" aria-hidden="true">
    <path fill="#3b2c20" d="M9 40C16 45 25 42 30 34C34 27 35 23 37 19C39 12 45 9 50 12C56 14 57 20 56 24L63 28L56 31C56 38 58 44 53 51C48 58 40 60 32 59C18 58 10 50 9 40Z" />
    <path fill="#c23a30" d="M39 12C38 6 42 5 44 9C45 4 50 5 49 10C52 7 55 10 53 14ZM57 31c4 2 4 7 1 8c-3-1-4-5-1-8Z" />
    <circle cx="49" cy="20" r="2" fill="#fbf3e0" />
    <path d="M24 42c6 5 14 4 18-2" fill="none" stroke="#fbf3e0" stroke-width="2" stroke-linecap="round" />
  </svg>
`;

export function Die({ value, size = 76, class: className = '' }) {
  return html`
    <span class=${`die ${className}`} style=${{ '--die': `${size}px` }}>
      ${value === 6 ? html`<${Hen} />` : Array.from({ length: 9 }, (_, i) => html`<span key=${i} class=${PIPS[value].includes(i) ? 'die-pip' : ''}></span>`)}
    </span>
  `;
}

// The faces that count, from `from` to `to`.
export function DiceRange({ from, to = 6, size = 20 }) {
  return html`
    <span class="dice-range" role="img" aria-label=${from === to ? `Roll ${from}` : `Roll ${from} to ${to}`}>
      ${Array.from({ length: to - from + 1 }, (_, i) => html`<${Die} key=${i} value=${from + i} size=${size} />`)}
    </span>
  `;
}
