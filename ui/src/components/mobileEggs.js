// Tap the eggs to swap, see what they buy. The phone's Egg Exchange, at the
// end of the day (mobileDayEnd.js) and on a snowy turn (mobilePlay.js).
import { html } from 'htm/preact';
import { useState } from 'preact/hooks';
import { exchangeYield } from './turnControls.js';
import { Icon } from './mobileParts.js';

const plural = (n) => `${n} egg${n === 1 ? '' : 's'}`;

function Egg({ swapped }) {
  return html`
    <svg aria-hidden="true" viewBox="0 0 100 130">
      <path class=${swapped ? 'is-swapped' : ''} d="M50 4C76 4 96 48 96 80C96 110 76 127 50 127C24 127 4 110 4 80C4 48 24 4 50 4Z" />
    </svg>
  `;
}

// `first` is how many start out swapped. `onSwap(n)` gets the answer.
export function EggSwap({ state, player, first = 0, withBonus = true, disabled = false, onSwap, children }) {
  const [swapped, setSwapped] = useState(() => Array.from({ length: player.eggs }, (_, i) => i < first));
  // Eggs can come or go while this is open, from a card played elsewhere.
  const eggs = Array.from({ length: player.eggs }, (_, i) => !!swapped[i]);
  const count = eggs.filter(Boolean).length;
  const { food, rate } = exchangeYield(state, player, count, { withBonus });
  return html`
    <div class="mp-scroll mp-eggs">
      <div class=${`mp-nest ${eggs.length > 8 ? 'is-full' : ''}`}>
        <div>
          ${eggs.map(
            (on, i) => html`
              <button key=${i} type="button" aria-pressed=${on} aria-label=${`Egg ${i + 1}, ${on ? 'swapping' : 'keeping'}`} onClick=${() => setSwapped(eggs.map((v, j) => (j === i ? !v : v)))}>
                <${Egg} swapped=${on} />
              </button>
            `,
          )}
        </div>
        <p>You keep ${eggs.length - count} of ${eggs.length}</p>
        ${eggs.length > 2 && html`<button type="button" class="mp-link" onClick=${() => setSwapped(eggs.map(() => count < eggs.length))}>${count < eggs.length ? 'Swap them all' : 'Keep them all'}</button>`}
      </div>
      <div class="mp-trade" role="status" aria-label=${`${plural(count)} for ${food} food`}>
        <span><${Icon} name="egg" size=${30} color="#f3e4cb" />${count}</span>
        <${Icon} name="arrow" size=${28} color="#e9bd74" />
        <span><${Icon} name="food" size=${32} color="#e0bd6a" />${food}</span>
      </div>
      ${rate > 1 && html`<p class="mp-small is-centered">Your eggs are worth ${rate} food each.</p>`}
      ${children}
    </div>
    <footer class="mp-foot">
      <button type="button" class="mp-main" disabled=${disabled} onClick=${() => onSwap(count)}>${count === 0 ? 'Keep all my eggs' : `Swap ${plural(count)} for food`}</button>
    </footer>
  `;
}
