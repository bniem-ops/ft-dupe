import { html } from 'htm/preact';
import { useState } from 'preact/hooks';
import { DifficultySettings } from './createGame.js';
import { Nest } from './opening.js';

// The one settings step a solo player needs — no lobby to edit these in
// live (there's nobody else to wait for), so this stands in for it. No
// player-count field: solo is always 1.
export function SoloSetup({ name, onStart, onBack, error }) {
  const [eggspansion, setEggspansion] = useState(false);
  const [difficulty, setDifficulty] = useState(4);

  const [busy, setBusy] = useState(false);

  function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    onStart({ difficulty, eggspansion }).finally(() => setBusy(false));
  }

  return html`
    <div class="entry-screen">
      <form class="panel roost-card is-solo" onSubmit=${handleSubmit}>
        <header class="roost-header">
          <div class="roost-heading">
            <h1 class="roost-title">Solo roost</h1>
            <p class="roost-subtitle">Set the table before you sit down alone.</p>
          </div>
          <button type="button" class="btn-wood" onClick=${onBack}>Back</button>
        </header>
        ${error && html`<div class="error-banner">${error}</div>`}
        <div class="roost-body">
          <div class="solo-perch">
            <${Nest} seat=${0} />
            <span class="perch-name">${name}</span>
          </div>
          <div class="roost-settings">
            <${DifficultySettings}
              eggspansion=${eggspansion}
              difficulty=${difficulty}
              onChangeEggspansion=${setEggspansion}
              onChangeDifficulty=${setDifficulty}
            />
          </div>
        </div>
        <footer class="roost-footer">
          <button type="submit" class="btn-gold" disabled=${busy}>${busy ? 'Setting the table…' : 'Choose your bird'}</button>
        </footer>
      </form>
    </div>
  `;
}
