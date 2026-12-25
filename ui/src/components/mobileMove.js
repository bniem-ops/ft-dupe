// "Where to?" on a phone: the map with a pin on each place, both Grubs, and
// a row for each place saying who is there and what can be done there.
import { html } from 'htm/preact';
import { OUTSIDE_LOCATIONS, activeWeatherEffect, activeWeatherName } from '../engine.js';
import { isSheltered } from '../dayEnd.js';
import { predatorImagePath } from '../predatorArt.js';
import { grubImagePath } from '../grubArt.js';
import { BOARD_ANCHORS, LOCATION_ANCHOR_KEY, boardImageForDifficulty } from './board.js';
import { Icon, Art, Screen, faceUpGrub } from './mobileParts.js';

export const ALL_LOCATIONS = ['Coop', ...OUTSIDE_LOCATIONS];

function whoIsThere(state, place, player, playerNames) {
  const predator = state.predators.find((p) => p.location === place);
  const names = state.players.filter((p) => p.alive && p.id !== player.id && p.location === place).map((p) => playerNames?.[p.id] ?? p.id);
  const foe = !predator ? null : !predator.revealed ? 'The boss, face down' : predator.defeated ? `Safe, ${predator.name} is beaten` : `${predator.name} ${predator.health}/${predator.maxHealth}`;
  return { predator, text: [foe, ...names].filter(Boolean).join(', ') || 'Nobody' };
}

// The weather keeping this player from going there, or null (actions.ts).
function shutBy(state, player, place) {
  const weather = activeWeatherEffect(state, player.id);
  const shut = weather?.blocksMoveToLocation === place || (weather?.forcesCoopLockdown && place !== 'Coop');
  return shut && !isSheltered(state, player, player.id) ? activeWeatherName(state, player.id) : null;
}

function Pin({ place, predator }) {
  if (place === 'Coop') return html`<${Icon} name="layEgg" size=${28} />`;
  if (!predator) return html`<${Icon} name="forage" size=${26} />`;
  if (!predator.revealed) return html`<span class="mp-pin-boss">?</span>`;
  if (predator.defeated) return html`<${Icon} name="check" size=${30} />`;
  return html`<${Art} src=${predatorImagePath(predator.name, predator.stage)} name=${predator.name} />`;
}

const pinKind = (predator) => (!predator ? '' : !predator.revealed ? 'is-boss' : predator.defeated ? 'is-safe' : 'is-foe');

// `player` is whoever is moving. `onPick(place)` gets the choice. Without
// `onBack` there's no way out: a Predator has thrown them out and they have
// to land somewhere.
export function MobileMove({ state, player, playerNames, title, sub, onPick, onBack }) {
  return html`
    <${Screen} title=${title} sub=${sub} onBack=${onBack} class="mp-move">
      <div class="mp-map">
        <div class="mp-map-board">
          <img src=${boardImageForDifficulty(state.config.difficulty)} alt="The valley, with the Coop in the middle" />
          ${ALL_LOCATIONS.map((place) => {
            const { predator } = whoIsThere(state, place, player, playerNames);
            const { x, y } = BOARD_ANCHORS[LOCATION_ANCHOR_KEY[place]];
            const here = place === player.location;
            return html`
              <button
                key=${place}
                type="button"
                class=${`mp-pin ${pinKind(predator)} ${here ? 'is-here' : ''}`}
                style=${{ left: `${x}%`, top: `${y}%` }}
                aria-label=${here ? `${place}, you are here` : `Move to ${place}`}
                disabled=${here || !!shutBy(state, player, place)}
                onClick=${() => onPick(place)}
              >
                <${Pin} place=${place} predator=${predator} />
              </button>
            `;
          })}
        </div>
      </div>
      <div class="mp-map-grubs">
        ${['inside', 'outside'].map((side) => {
          const grub = faceUpGrub(state.grubDecks[side]);
          return html`
            <div key=${side} class=${`mp-map-grub is-${side}`}>
              <${Art} src=${grub && grubImagePath(grub.name)} name=${grub?.name ?? '—'} />
              <span>
                <i>${side === 'inside' ? 'Grub in the Coop' : 'Grub outside'}</i>
                <b>${grub?.name ?? 'None left'}</b>
                ${grub && html`<span>${state.grubDecks[side].faceUp.currentHealth} health</span>`}
              </span>
            </div>
          `;
        })}
      </div>
      <div class="mp-rows">
        ${ALL_LOCATIONS.map((place) => {
          const here = place === player.location;
          const shut = shutBy(state, player, place);
          return html`
            <button key=${place} type="button" class="mp-row" disabled=${here || !!shut} onClick=${() => onPick(place)}>
              <span class="mp-row-text"><b>${place}</b><span>${whoIsThere(state, place, player, playerNames).text}</span></span>
              <strong>${here ? 'You are here' : shut ? `Shut: ${shut}` : place === 'Coop' ? 'Lay, heal' : 'Forage, eat'}</strong>
            </button>
          `;
        })}
      </div>
    <//>
  `;
}
