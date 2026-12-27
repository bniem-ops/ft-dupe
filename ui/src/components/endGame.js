import { html } from 'htm/preact';
import { Icon } from './icons.js';
import { useState } from 'preact/hooks';

// The way out of a game that isn't finished. Leaving only affects this
// device. Ending stops the game for the whole table, so the two are spelled
// out rather than left to a yes/no. Alone there's no difference, and it just
// asks once.
//
// `onEndForAll` is null during the chicken draft: there's no game to end yet.
export function EndGameDialog({ solo, code, onLeave, onQuit, onEndForAll, onClose }) {
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState(null);

  function endForAll() {
    setEnding(true);
    setError(null);
    onEndForAll().catch(() => {
      setError("Couldn't confirm that the game ended. Check your connection and try again.");
      setEnding(false);
    });
  }

  const close = () => !ending && onClose();

  return html`
    <div class="dossier-backdrop" onClick=${(e) => e.target === e.currentTarget && close()}>
      <div class="dossier-panel kind-howto end-game-panel" role="dialog" aria-modal="true" aria-label="End game">
        <div class="dossier-header">
          <span class="dossier-title">${onEndForAll || solo ? 'End this game?' : 'Leave this game?'}</span>
          <div class="dossier-spacer"></div>
          <button type="button" class="dossier-close" aria-label="Keep playing" disabled=${ending} onClick=${close}><${Icon} name="close" size=${16} /></button>
        </div>

        <div class="end-game-body">
          ${error && html`<div class="error-banner">${error}</div>`}
          ${solo
            ? html`
                <p class="dossier-flavor-text">You won't be able to come back to it. You can start a new game right away.</p>
                <button type="button" class="end-game-choice is-final" onClick=${onQuit}><b>End game</b></button>
              `
            : html`
                <button type="button" class="end-game-choice" disabled=${ending} onClick=${onLeave}>
                  <b>Leave on this device</b>
                  <span>
                    The game stays open and waits for you when it's your turn. To come back, join with code
                    ${' '}<strong>${code}</strong> on this device.
                  </span>
                </button>
                ${onEndForAll &&
                html`<button type="button" class="end-game-choice is-final" disabled=${ending} onClick=${endForAll}>
                  <b>${ending ? 'Ending…' : 'End it for everyone'}</b>
                  <span>The game stops on every device. Nobody can pick it up again.</span>
                </button>`}
              `}
          <button type="button" class="end-game-keep" disabled=${ending} onClick=${close}>Keep playing</button>
        </div>
      </div>
    </div>
  `;
}
