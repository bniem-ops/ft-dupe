// Along the bottom of the board on a computer: the weather, and the last
// thing that happened, which opens into the whole log.
import { html } from 'htm/preact';
import { Icon } from './icons.js';
import { useState } from 'preact/hooks';
import { seasonCardList } from '../engine.js';
import { SEASON_COLORS } from '../cardVisuals.js';

function Weather({ state }) {
  const { active } = state.weather;
  const card = active ? seasonCardList(active.season.toLowerCase(), state.config.eggspansion)[active.cardIndex] : null;
  return html`
    <div class="strip-weather" style=${{ borderTopColor: SEASON_COLORS[state.season] }}>
      <b>${card?.name ?? 'No weather'}</b>
      ${card?.effect && html`<span>${card.effect}</span>`}
    </div>
  `;
}

// `lines` is newest first.
export function BoardStrip({ state, lines }) {
  const [open, setOpen] = useState(false);
  return html`
    <div class="board-strip">
      ${open &&
      html`
        <section class="log-panel" aria-label="Log">
          <div class="log-panel-head"><h2>Log</h2><button type="button" class="panel-close" aria-label="Close" onClick=${() => setOpen(false)}><${Icon} name="close" size=${16} /></button></div>
          <div class="log-panel-lines">${lines.map((line, i) => html`<p key=${lines.length - i}>${line}</p>`)}</div>
        </section>
      `}
      <${Weather} state=${state} />
      <button type="button" class="strip-log" aria-expanded=${open} onClick=${() => setOpen(!open)}>
        <span class="strip-log-label">Log</span>
        <span class="strip-log-line">${lines[0] ?? 'Nothing has happened yet.'}</span>
        <i>${open ? 'close' : 'see all'}</i>
      </button>
    </div>
  `;
}
