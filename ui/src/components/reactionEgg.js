// The quick reactions, drawn as little eggs. One drawing per key in
// ../reactions.js.
import { html } from 'htm/preact';
import { HEART } from './icons.js';

const Ink = ({ d, color = '#33200f' }) =>
  html`<path d=${d} fill="none" stroke=${color} stroke-width="6" stroke-linecap="round" stroke-linejoin="round" />`;

const FACES = {
  clap: () => html`<${Ink} d="M34 62v5M66 62v5M30 84c9 16 31 16 40 0" />`,
  laugh: () => html`<${Ink} d="M26 66l9-8 9 8M56 66l9-8 9 8" /><path fill="#7a241d" d="M29 80h42c-2 18-13 24-21 24S31 98 29 80Z" />`,
  gasp: () => html`<g fill="#33200f"><circle cx="34" cy="62" r="6" /><circle cx="66" cy="62" r="6" /><ellipse cx="50" cy="93" rx="10" ry="14" /></g>`,
  thanks: () => html`<path transform="translate(20 46) scale(2.5)" d=${HEART} fill="#c23a30" />`,
  luck: () => html`
    <g fill="#3f7a35"><circle cx="38" cy="66" r="13" /><circle cx="62" cy="66" r="13" /><circle cx="38" cy="88" r="13" /><circle cx="62" cy="88" r="13" /></g>
    <${Ink} d="M50 78c0 14 4 22 10 28" color="#3f7a35" />
  `,
  hurry: () => html`<circle cx="50" cy="78" r="27" fill="#fff8e8" stroke="#33200f" stroke-width="6" /><${Ink} d="M50 62v16l11 7" />`,
};

export function ReactionEgg({ name, size = 36 }) {
  return html`
    <svg class="reaction-egg" aria-hidden="true" height=${size} width=${Math.round((size * 100) / 130)} viewBox="0 0 100 130">
      <path fill="#ead8b8" d="M50 4C76 4 96 48 96 80C96 110 76 127 50 127C24 127 4 110 4 80C4 48 24 4 50 4Z" />
      <path fill="url(#egg-matte-light)" d="M50 4C76 4 96 48 96 80C96 110 76 127 50 127C24 127 4 110 4 80C4 48 24 4 50 4Z" />
      <${FACES[name]} />
    </svg>
  `;
}
