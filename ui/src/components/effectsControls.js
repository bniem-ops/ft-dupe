import { html } from 'htm/preact';
import { useEffects, setEffects, PACES } from '../effects.js';

const PACE_LABEL = { normal: '1×', fast: '2×', off: 'Off' };
const PACE_TITLE = { normal: 'Combat scenes: normal speed', fast: 'Combat scenes: double speed', off: 'Combat scenes: off' };

export function EffectsControls() {
  const { sound, pace } = useEffects();
  const nextPace = PACES[(PACES.indexOf(pace) + 1) % PACES.length];
  return html`
    <div class="fx-controls">
      <button
        type="button"
        class="fx-btn"
        title=${sound ? 'Mute sound' : 'Turn sound on'}
        aria-label=${sound ? 'Mute sound' : 'Turn sound on'}
        onClick=${() => setEffects({ sound: !sound })}
      >
        ${sound ? '🔊' : '🔇'}
      </button>
      <button type="button" class="fx-btn" title=${PACE_TITLE[pace]} aria-label=${PACE_TITLE[pace]} onClick=${() => setEffects({ pace: nextPace })}>
        ${PACE_LABEL[pace]}
      </button>
    </div>
  `;
}
