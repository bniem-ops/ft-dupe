import { html } from 'htm/preact';
import { useEffect, useState } from 'preact/hooks';
import { dieSum, effectFor, rollNote } from '../combatSteps.js';
import { playSound, useEffects } from '../effects.js';
import { RollingDie } from './combatScene.js';

const TUMBLE_MS = 850;

function resultLine(option, effect, health, predatorName) {
  const hit = option.damageDealt > 0 && /dodges/i.test(effect) ? `Your Monocle still hits for ${option.damageDealt}` : option.damageDealt > 0 ? `Hit for ${option.damageDealt}` : 'Your attack does nothing';
  const back = option.damageTaken > 0 ? `take ${option.damageTaken} back` : 'take nothing back';
  const then = [option.defeated && `${predatorName} is defeated.`, option.damageTaken >= health && 'You would fall!'];
  return [`${hit}, ${back}.`, ...then.filter(Boolean)].join(' ');
}

// Fox's Staff: two dice for the Predator's effect, and the attack waits until
// its holder says which one counts. Everyone at the table sees it; only the
// holder can pick, and there's no backing out of dice already rolled.
export function RollPicker({ state, dispatch, playerNames, myPlayerId }) {
  const { factor } = useEffects();
  const [landed, setLanded] = useState(factor === 0);
  const [hidden, setHidden] = useState(false);
  const pick = state.pendingRollPick;
  const mine = myPlayerId == null || myPlayerId === pick.playerId;
  const holder = state.players.find((p) => p.id === pick.playerId);

  useEffect(() => {
    if (landed) return undefined;
    playSound('rattle');
    const timer = setTimeout(() => {
      playSound('land');
      setLanded(true);
    }, TUMBLE_MS * factor);
    return () => clearTimeout(timer);
  }, []);

  if (hidden) return null;
  const note = rollNote({ dice: pick.options.map((o) => o.die) });
  return html`
    <div class="dossier-backdrop" style=${{ '--pace': factor || 1 }}>
      <div class="foresight-panel roll-pick" role="dialog" aria-label="Fox’s Staff">
        <div class="dossier-header">
          <span class="dossier-eyebrow">Fox’s Staff</span>
          <span class="dossier-title">${mine ? 'Pick which roll counts' : `${playerNames?.[pick.playerId] ?? pick.playerId} is picking a roll`}</span>
          <div class="dossier-spacer"></div>
          ${!mine && html`<button type="button" class="fx-btn" onClick=${() => setHidden(true)}>Hide</button>`}
        </div>
        <div class="roll-pick-for">${pick.predatorName}’s effect${landed && note ? html`<span>${note}</span>` : ''}</div>
        <div class="roll-pick-options">
          ${pick.options.map(
            (option, i) => html`
              <div key=${i} class="roll-pick-option">
                <div class="roll-pick-die">
                  <${RollingDie} roll=${option.die.rolled} landed=${landed} factor=${factor || 1} size=${64} />
                  <span class="cs-sum">${landed ? dieSum(option.die) : ''}</span>
                </div>
                <div class="roll-pick-text" style=${{ visibility: landed ? 'visible' : 'hidden' }}>
                  <p>${effectFor(pick.effectText, option.die.roll) || 'No effect.'}</p>
                  <b>${resultLine(option, effectFor(pick.effectText, option.die.roll), holder.health, pick.predatorName)}</b>
                </div>
                ${mine &&
                html`<button type="button" class="dossier-btn-confirm" disabled=${!landed} onClick=${() => dispatch({ type: 'pickPredatorRoll', playerId: pick.playerId, index: i })}>
                  Keep the ${landed ? option.die.roll : '…'}
                </button>`}
              </div>
            `,
          )}
        </div>
      </div>
    </div>
  `;
}
