import { html } from 'htm/preact';
import { useEffects, setEffects, PACES } from '../effects.js';

const PACE_LABEL = { normal: '1×', fast: '2×', off: 'Off' };
const PACE_TITLE = { normal: 'Animations: normal speed', fast: 'Animations: double speed', off: 'Animations: off' };

// One button for three settings, so there's room for it on a phone. The middle
// one is for playing over a call, where background sound gets in the way.
const SOUND_LEVELS = [
  { icon: '🔊', title: 'Sound: everything', set: { sound: true, ambience: true } },
  { icon: '🔉', title: 'Sound: effects only, no background', set: { sound: true, ambience: false } },
  { icon: '🔇', title: 'Sound: off', set: { sound: false } },
];

export function EffectsControls() {
  const { sound, ambience, pace } = useEffects();
  const level = !sound ? 2 : ambience ? 0 : 1;
  const nextPace = PACES[(PACES.indexOf(pace) + 1) % PACES.length];
  return html`
    <div class="fx-controls">
      <button
        type="button"
        class="fx-btn"
        title=${SOUND_LEVELS[level].title}
        aria-label=${SOUND_LEVELS[level].title}
        onClick=${() => setEffects(SOUND_LEVELS[(level + 1) % SOUND_LEVELS.length].set)}
      >
        ${SOUND_LEVELS[level].icon}
      </button>
      <button type="button" class="fx-btn" title=${PACE_TITLE[pace]} aria-label=${PACE_TITLE[pace]} onClick=${() => setEffects({ pace: nextPace })}>
        ${PACE_LABEL[pace]}
      </button>
    </div>
  `;
}
