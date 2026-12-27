import { html } from 'htm/preact';
import { Icon } from './icons.js';
import { useState } from 'preact/hooks';
import { findPredator, loadGrubCards, maxAttackStrengthFor, attackCostFor, parseIntField } from '../engine.js';
import { monogram } from '../cardVisuals.js';
import { grubTruce } from '../rules.js';
import { biteOn, readTarget, startingStrength } from '../targets.js';
import { predatorImagePath } from '../predatorArt.js';
import { grubImagePath } from '../grubArt.js';

// Design mockup 6a, generalized to both Predators and Grubs: opens the
// moment a target is selected during an armed Attack, and is itself the
// confirm step (no separate strength screen after it) — or, with nothing
// armed, opens read-only as a reference card. The caller decides
// *whether* to render this at all (and passes a stable
// `key=${targetType}-${targetId}` so a target change remounts fresh
// rather than carrying over a stale attack-strength selection) — this
// component always has a real target once mounted, which keeps its hook
// order unconditional.
//
// Predators (findPredator) carry stages/species/return-attack/Loot Drop;
// Grubs (loadGrubCards, indexed by faceUp.cardId) are simpler — one
// health value, a defend/retaliation effect roll folded into `effect`
// (no separate return-attack number), and a Reward instead of a Loot
// Drop. The shared chrome (backdrop, header, strength picker, footer)
// is identical either way.
export function TargetDossier({ state, dispatch, pendingPick, setPendingPick, myPlayerId, targetType, targetId, committing, onClose }) {
  const isPredator = targetType === 'predator';
  const predator = isPredator ? state.predators.find((p) => p.name === targetId) : null;
  const deckSide = !isPredator ? state.grubDecks[targetId] : null;
  const grubCard = deckSide?.faceUp ? loadGrubCards()[deckSide.faceUp.cardId] : null;
  const found = isPredator ? !!predator : !!grubCard;

  const health = isPredator ? (predator?.health ?? 0) : (deckSide?.faceUp?.currentHealth ?? 0);
  const maxHealth = isPredator ? (predator?.maxHealth ?? 0) : parseIntField(grubCard?.health ?? null, 0);

  const target = readTarget(state, targetType, targetId);
  const { baseCap, maxAttackStrength } = committing ? maxAttackStrengthFor(state, pendingPick.playerId) : { baseCap: 0, maxAttackStrength: 0 };
  const minAttackStrength = health <= 0 ? 0 : 1;
  const [attackStrength, setAttackStrength] = useState(() => (committing && target ? startingStrength(state, pendingPick.playerId, target) : 0));
  if (!found) return null;

  const predatorData = isPredator ? findPredator(predator.name) : null;
  const stageData = isPredator ? predatorData.stages.find((s) => s.stage === predator.stage) : null;
  const player = committing ? state.players.find((p) => p.id === pendingPick.playerId) : null;
  const canAct = committing && (myPlayerId == null || myPlayerId === pendingPick.playerId);
  const cost = committing ? attackCostFor(state, pendingPick.playerId, attackStrength) : 0;
  const losing = committing ? Math.min(attackStrength, health) : 0;
  const bite = committing && isPredator ? biteOn(player, target) : 0;
  const truce = committing && !isPredator ? grubTruce(state, player) : null;
  const share = (n) => ({ width: `${maxHealth > 0 ? (n / maxHealth) * 100 : 0}%` });
  // Nothing here to press that would only be refused.
  const stopped = truce
    ? `No fighting Grubs while ${truce} lasts.`
    : committing && (cost > player.food || attackStrength > maxAttackStrength)
      ? `You need food to attack, and you have ${player.food}.`
      : null;

  const name = isPredator ? predator.name : (grubCard.name ?? 'Unnamed Grub');
  const subtitle = isPredator ? `${predatorData.species ?? ''} · ${predator.location}` : targetId === 'inside' ? 'Inside Grub' : 'Outside Grub';
  const effectSectionTitle = isPredator ? `Predator effect, stage ${predator.stage}` : 'Defend effect';
  const effectText = (isPredator ? stageData?.effect : grubCard.effect) || 'No special effect.';
  const rewardSectionTitle = isPredator ? 'Loot Drop' : 'Reward';
  const rewardText = (isPredator ? predatorData.lootDrop : grubCard.reward) ?? '—';

  function chooseAnotherTarget() {
    setPendingPick({ ...pendingPick, step: 'target', targetType: undefined, targetId: undefined });
  }

  function confirmAttack() {
    dispatch({ type: 'attack', playerId: pendingPick.playerId, targetType, targetId, attackStrength });
    setPendingPick(null);
  }

  return html`
    <div class="dossier-backdrop" onClick=${(e) => e.target === e.currentTarget && onClose()}>
      <div class=${`dossier-panel kind-${targetType}`}>
        <div class="dossier-header">
          <span class="dossier-eyebrow">${isPredator ? 'Predator' : 'Grub'}</span>
          <span class="dossier-title">${name}</span>
          <span class="dossier-subtitle">${subtitle}</span>
          <div class="dossier-spacer"></div>
          <button type="button" class="dossier-close" aria-label="Close" onClick=${onClose}><${Icon} name="close" size=${16} /></button>
        </div>

        <div class="dossier-body">
          <div class="dossier-portrait-col">
            <div class="dossier-portrait-plate">
              <div class="dossier-portrait-art">
                <span class="monogram">${monogram(name)}</span>
                ${isPredator &&
                predatorImagePath(predator.name, predator.stage) &&
                html`<img
                  class="dossier-portrait-img"
                  src=${predatorImagePath(predator.name, predator.stage)}
                  alt=${name}
                  onError=${(e) => { e.currentTarget.style.display = 'none'; }}
                />`}
                ${!isPredator &&
                grubImagePath(grubCard.name) &&
                html`<img
                  class="dossier-portrait-img"
                  src=${grubImagePath(grubCard.name)}
                  alt=${name}
                  onError=${(e) => { e.currentTarget.style.display = 'none'; }}
                />`}
              </div>
              <div class="dossier-portrait-label">${name}</div>
            </div>

            <div class="dossier-health-card">
              <div class="dossier-label">Health remaining</div>
              <div class="dossier-health-number">${health} of ${maxHealth}</div>
              <div class="dossier-health-bar">
                <span class="is-left" style=${share(health - losing)}></span>
                <span class="is-losing" style=${share(losing)}></span>
              </div>
            </div>

            ${isPredator &&
            !committing &&
            html`
              <div class="dossier-stat-row">
                <div class="dossier-stat">
                  <div class="dossier-label">Return</div>
                  <div class="dossier-stat-value">${stageData?.returnAttack ?? '?'}</div>
                </div>
              </div>
            `}
          </div>

          <div class="dossier-detail-col">
            ${isPredator &&
            !committing &&
            html`
              <div class="dossier-section">
                <span class="dossier-section-title">Return attack</span>
                <div class="dossier-flavor-text">
                  Whoever attacks ${name} takes ${stageData?.returnAttack ?? '?'} damage back, even if they beat it.
                </div>
              </div>
              <div class="dossier-divider"></div>
            `}

            <div class="dossier-section">
              <span class="dossier-section-title">${effectSectionTitle}</span>
              <div class="dossier-effect-card">
                <div class="dossier-flavor-text">${effectText}</div>
              </div>
            </div>

            <div class="dossier-divider"></div>

            <div class="dossier-section">
              <span class="dossier-section-title">${rewardSectionTitle}</span>
              <div class="dossier-flavor-text">${rewardText}</div>
            </div>

            ${committing &&
            html`
              <div class="dossier-divider"></div>
              <div class="dossier-section">
                <span class="dossier-section-title">${health <= 0 ? 'Nothing to fight, just take it' : 'Attack strength'}</span>
                <div class="dossier-strength-row">
                  ${Array.from({ length: Math.max(0, maxAttackStrength - minAttackStrength + 1) }, (_, i) => minAttackStrength + i).map((n) => {
                    const price = attackCostFor(state, pendingPick.playerId, n);
                    return html`
                      <button
                        key=${n}
                        type="button"
                        class=${`dossier-strength-box ${n === attackStrength ? 'selected' : ''} ${n > baseCap ? 'free' : ''}`}
                        aria-pressed=${n === attackStrength}
                        disabled=${price > player.food}
                        onClick=${() => setAttackStrength(n)}
                      >
                        <span class="dossier-strength-number">${n}</span>
                        <span class="dossier-strength-tag">${n > baseCap ? 'free point' : price === 0 ? 'free' : `costs ${price} food`}</span>
                      </button>
                    `;
                  })}
                </div>
                ${health > 0 &&
                html`<div class="dossier-outcome">
                  <span>${attackStrength >= health ? html`<b>Enough to beat it</b>` : html`It loses <b>${losing} health</b>`}</span>
                  ${isPredator &&
                  html`<span>${bite === 0 ? 'You dodge its return attack' : html`You lose <b>${bite === 1 ? '1 heart' : `${bite} hearts`}</b>${bite >= player.health ? '. That would finish you!' : ', even if you beat it'}`}</span>`}
                </div>`}
              </div>
            `}
          </div>
        </div>

        <div class="dossier-footer">
          ${committing
            ? html`
                <span class="dossier-footer-note">${stopped ?? 'Nothing is spent until you confirm.'}</span>
                <div class="dossier-spacer"></div>
                <button type="button" class="dossier-btn-secondary" onClick=${chooseAnotherTarget}>Choose another target</button>
                <button type="button" class="dossier-btn-confirm" disabled=${!canAct || !!stopped} onClick=${confirmAttack}>
                  ${health <= 0 ? 'Take it' : `Attack for ${attackStrength} (${cost} food)`}
                </button>
              `
            : html`
                <div class="dossier-spacer"></div>
                <button type="button" class="dossier-btn-secondary" onClick=${onClose}>Close</button>
              `}
        </div>
      </div>
    </div>
  `;
}
