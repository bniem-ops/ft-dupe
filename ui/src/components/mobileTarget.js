// One Predator or Grub, full screen on a phone: what it does, and the attack
// itself when it's within reach. The computer version is targetDossier.js.
// Also the "pick a target" screen for cards and loot that hit something.
import { html } from 'htm/preact';
import { useState } from 'preact/hooks';
import { activeWeatherEffect, activeWeatherName, findPredator, maxAttackStrengthFor, attackCostFor, getOwnAndBorrowedAbilities, getActiveChickenAbilities, parseIntField, PREDATOR_LOOT } from '../engine.js';
import { isSheltered } from '../dayEnd.js';
import { predatorImagePath } from '../predatorArt.js';
import { grubImagePath } from '../grubArt.js';
import { cleanEffectText } from '../combatSteps.js';
import { splitLoot } from '../moments.js';
import { Icon, Art, Health, Screen, Chips, upTo, faceUpGrub } from './mobileParts.js';

// The weather keeping this player from fighting Grubs (Pollen), or null.
export function grubTruce(state, player) {
  const blocked = activeWeatherEffect(state, player.id)?.blocksGrubAttacks && !isSheltered(state, player, player.id);
  return blocked ? activeWeatherName(state, player.id) : null;
}

// The same few facts about either kind of target, or null if it's gone.
export function readTarget(state, type, id) {
  if (type === 'predator') {
    const predator = state.predators.find((p) => p.name === id);
    if (!predator) return null;
    const data = findPredator(predator.name);
    const stage = data.stages.find((s) => s.stage === predator.stage);
    const loot = splitLoot(data.lootDrop);
    return {
      name: predator.name,
      kind: `${predator.isBoss ? 'The boss. ' : ''}${data.species}, ${predator.location}`,
      art: predatorImagePath(predator.name, predator.stage),
      health: predator.health,
      maxHealth: predator.maxHealth,
      bite: Math.max(0, parseIntField(stage?.returnAttack ?? null, 0) - predator.returnAttackReductionToday),
      effect: stage?.effect ? cleanEffectText(stage.effect) : null,
      reward: loot.text ? `${loot.name}: ${loot.text}` : loot.name,
      closed: predator.cannotBeAttackedToday,
    };
  }
  const card = faceUpGrub(state.grubDecks[id]);
  if (!card) return null;
  return {
    name: card.name,
    kind: id === 'inside' ? 'Grub in the Coop' : 'Grub outside',
    art: grubImagePath(card.name),
    health: state.grubDecks[id].faceUp.currentHealth,
    maxHealth: parseIntField(card.health, 0),
    bite: null,
    effect: card.effect,
    reward: card.reward,
    closed: false,
  };
}

// What a Predator's return attack will cost this player, before its effect
// roll changes anything: the printed number less what they already have
// against it. It lands even when the Predator is beaten by the same blow.
function biteOn(player, target) {
  if ((player.pendingDodgeNextAttack || player.pendingReflectReturnAttack) && target.name !== 'Owl Coopone') return 0;
  const passive = getActiveChickenAbilities(player.chickenName, player.stage).reduce((sum, a) => sum + (a.returnAttackReduction ?? 0), 0);
  const loot = player.lootDrops.reduce((sum, name) => sum + (PREDATOR_LOOT[name]?.returnAttackReduction ?? 0), 0);
  return Math.max(0, target.bite - passive - loot - player.pendingIncomingDamageReduction);
}

function AttackControls({ state, dispatch, playerId, playerNames, targetType, targetId, target, onStrength, strength, onDone }) {
  const [companionId, setCompanionId] = useState('');
  const [companionStrength, setCompanionStrength] = useState(1);
  const player = state.players.find((p) => p.id === playerId);
  const { baseCap, maxAttackStrength } = maxAttackStrengthFor(state, playerId);
  const least = target.health <= 0 ? 0 : 1;
  const cost = attackCostFor(state, playerId, strength);
  const truce = targetType === 'grub' ? grubTruce(state, player) : null;
  const affordable = cost <= player.food && strength <= maxAttackStrength;

  const helpers = getOwnAndBorrowedAbilities(player).some((a) => a.joinsAttackAsSecond)
    ? state.players.filter((p) => p.id !== playerId && p.alive && p.location === player.location && p.food > 0)
    : [];
  const helper = helpers.find((p) => p.id === companionId);
  const helperMost = helper ? Math.max(1, Math.min(helper.food, maxAttackStrengthFor(state, helper.id).maxAttackStrength)) : 1;

  function confirm() {
    const shared = { playerId, targetType, targetId };
    dispatch(
      helper
        ? { type: 'attackWithCompanion', ...shared, companionId, primaryStrength: strength, companionStrength: Math.min(companionStrength, helperMost) }
        : { type: 'attack', ...shared, attackStrength: strength },
    );
    onDone();
  }

  const bite = target.bite === null ? 0 : biteOn(player, target);
  return html`
    <div class="mp-attack">
      <div class="mp-attack-ask">${target.health <= 0 ? 'Nothing to fight here. Just take it.' : 'How hard do you hit?'}</div>
      <div class="mp-strengths">
        ${upTo(maxAttackStrength, least).map(({ id: n }) => {
          const price = attackCostFor(state, playerId, n);
          return html`
            <button key=${n} type="button" aria-pressed=${n === strength} disabled=${price > player.food} onClick=${() => onStrength(n)}>
              <b>${n}</b><span>${n > baseCap ? 'free point' : price === 0 ? 'free' : `costs ${price} food`}</span>
            </button>
          `;
        })}
      </div>
      ${helpers.length > 0 &&
      html`<${Chips}
        label="Bring someone along"
        options=${[{ id: '', label: 'Just me' }, ...helpers.map((p) => ({ id: p.id, label: playerNames?.[p.id] ?? p.id }))]}
        value=${companionId}
        onPick=${setCompanionId}
      />`}
      ${helper &&
      html`<${Chips} label="Their strength, paid from their food" options=${upTo(helperMost)} value=${Math.min(companionStrength, helperMost)} onPick=${setCompanionStrength} />`}
      ${target.health > 0 &&
      html`<div class="mp-attack-result">
        <span><${Icon} name="claws" size=${22} color="var(--mp-claw)" />${strength >= target.health ? html`<b>Enough to beat it</b>` : html`<span>It loses <b>${strength} health</b></span>`}</span>
        ${target.bite !== null &&
        html`<span>
          <${Icon} name="heart" size=${22} color="var(--mp-heart)" />
          ${bite === 0 ? 'You dodge its bite' : html`<span>You lose <b>${bite === 1 ? '1 heart' : `${bite} hearts`}</b>${bite >= player.health ? '. That would finish you!' : ''}</span>`}
        </span>`}
      </div>`}
      <button type="button" class="mp-main" disabled=${!affordable || target.closed || !!truce} onClick=${confirm}>
        ${truce ? `No fighting grubs: ${truce}` : target.closed ? 'Can’t be attacked today' : !affordable ? 'You need food first' : target.health <= 0 ? 'Take it' : `Attack for ${strength}`}
      </button>
    </div>
  `;
}

export function MobileTarget({ state, dispatch, pendingPick, myPlayerId, playerNames, targetType, targetId, committing, onClose }) {
  const target = readTarget(state, targetType, targetId);
  const canAct = committing && (myPlayerId == null || myPlayerId === pendingPick.playerId);
  const [strength, setStrength] = useState(() => {
    if (!canAct || !target || target.health <= 0) return 0;
    const player = state.players.find((p) => p.id === pendingPick.playerId);
    const { maxAttackStrength } = maxAttackStrengthFor(state, player.id);
    const most = Math.min(maxAttackStrength, target.health);
    for (let n = most; n > 1; n--) if (attackCostFor(state, player.id, n) <= player.food) return n;
    return 1;
  });
  if (!target) return null;

  return html`
    <section class="mp-screen mp-target" aria-label=${target.name}>
      <div class="mp-target-art">
        <${Art} src=${target.art} name=${target.name} />
        <button type="button" class="mp-round" aria-label="Back to the table" onClick=${onClose}><${Icon} name="back" size=${22} /></button>
      </div>
      <div class="mp-target-body">
        <div class="mp-target-head">
          <h1>${target.name}</h1>
          <b>${target.health} of ${target.maxHealth}</b>
        </div>
        <${Health} value=${target.health} max=${target.maxHealth} losing=${canAct ? Math.min(strength, target.health) : 0} />
        <p class="mp-small">${target.kind}${!canAct && target.bite !== null ? `. Bites back for ${target.bite}` : ''}</p>
        ${target.effect && html`<p class="mp-prose">${targetType === 'grub' ? 'When you attack, roll. ' : ''}${target.effect}</p>`}
        <p class="mp-prose"><b>Beat it for</b> ${target.reward ?? 'nothing extra'}</p>
      </div>
      ${canAct &&
      html`<${AttackControls}
        state=${state}
        dispatch=${dispatch}
        playerId=${pendingPick.playerId}
        playerNames=${playerNames}
        targetType=${targetType}
        targetId=${targetId}
        target=${target}
        strength=${strength}
        onStrength=${setStrength}
        onDone=${onClose}
      />`}
    </section>
  `;
}

// For a card or loot that hits something: every target it could be used on.
// `pick` is the pendingPick of type 'cardTarget' that board.js handles on a
// computer.
export function MobileTargetPicker({ state, dispatch, pick, onClose }) {
  const player = state.players.find((p) => p.id === pick.playerId);
  const onlyPredatorsHere = pick.actionType === 'useGasMask';
  const targets = [
    ...state.predators
      .filter((p) => p.revealed && !p.defeated && (!onlyPredatorsHere || p.location === player.location))
      .map((p) => ({ type: 'predator', id: p.name })),
    ...(onlyPredatorsHere ? [] : ['inside', 'outside'].filter((side) => state.grubDecks[side].faceUp).map((side) => ({ type: 'grub', id: side }))),
  ];

  function choose({ type, id }) {
    dispatch({ type: pick.actionType, playerId: pick.playerId, [pick.handIndexField]: pick.handIndex, ...pick.extraParams, targetType: type, targetId: id });
    onClose();
  }

  return html`
    <${Screen} title="Use it on" sub="Tap a target." onBack=${onClose}>
      <div class="mp-rows">
        ${targets.length === 0 && html`<p class="mp-empty">Nothing to use it on right now.</p>`}
        ${targets.map((t) => {
          const facts = readTarget(state, t.type, t.id);
          return html`
            <button key=${t.id} type="button" class="mp-row" onClick=${() => choose(t)}>
              <${Art} src=${facts.art} name=${facts.name} />
              <span class="mp-row-text">
                <b>${facts.name}</b>
                <span>${facts.kind}</span>
                <${Health} value=${facts.health} max=${facts.maxHealth} />
              </span>
              <strong>${facts.health}/${facts.maxHealth}</strong>
            </button>
          `;
        })}
      </div>
    <//>
  `;
}
